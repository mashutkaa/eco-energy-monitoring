import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { HttpError } from '../lib/http.js';
import { decimalInput } from '../lib/validation.js';
import { daysInMonth } from '../services/generation.js';

/**
 * Вхідні дані ЛР2: площі, працівники і графік підрозділів, відпрацьовані дні, загальні витрати
 * і температура в приміщенні. Після збереження індикатори не перераховуються автоматично:
 * сторінка показує «Дані змінено після останнього розрахунку» і кнопку «Перерахувати».
 */
export const inputsRouter = Router();

const nullableNumber = z.union([decimalInput, z.null()]);

const unitsBody = z
  .array(
    z.object({
      id: z.number().int().positive(),
      heatedArea: nullableNumber.refine((v) => v == null || v >= 0, 'Площа не може бути від’ємною'),
      litArea: nullableNumber.refine((v) => v == null || v >= 0, 'Площа не може бути від’ємною'),
      staffCount: z.number().int().min(0, 'Кількість працівників не може бути від’ємною').nullable(),
      workSchedule: z.enum(['WEEKDAYS', 'ALL_DAYS']),
    }),
  )
  .min(1, 'Немає змін для збереження');

inputsRouter.get('/units', async (_req, res) => {
  const units = await prisma.unit.findMany({ orderBy: { id: 'asc' }, include: { _count: { select: { children: true } } } });
  res.json(
    units.map((u) => ({
      id: u.id,
      name: u.name,
      parentId: u.parentId,
      isLeaf: u._count.children === 0,
      heatedArea: u.heatedArea == null ? null : Number(u.heatedArea),
      litArea: u.litArea == null ? null : Number(u.litArea),
      staffCount: u.staffCount,
      workSchedule: u.workSchedule,
    })),
  );
});

inputsRouter.put('/units', async (req, res) => {
  const items = unitsBody.parse(req.body);
  await prisma.$transaction(items.map(({ id, ...data }) => prisma.unit.update({ where: { id }, data })));
  res.json({ ok: true, saved: items.length });
});

const KINDS = ['days', 'expenses', 'indoor'] as const;
type Kind = (typeof KINDS)[number];
const seriesQuery = z.object({
  unitId: z.coerce.number().int().positive({ message: 'Оберіть підрозділ' }),
  kind: z.enum(KINDS),
});
const seriesBody = z.object({
  unitId: z.number().int().positive(),
  kind: z.enum(KINDS),
  items: z
    .array(
      z.object({
        year: z.number().int().min(2000).max(2100),
        month: z.number().int().min(1, 'Місяць 1-12').max(12, 'Місяць 1-12'),
        value: decimalInput,
      }),
    )
    .min(1, 'Немає змін для збереження')
    .max(2000),
});

async function readSeries(unitId: number, kind: Kind) {
  const select = { year: true, month: true } as const;
  if (kind === 'days') {
    const rows = await prisma.workingDays.findMany({ where: { unitId }, select: { ...select, days: true, isManual: true } });
    return rows.map((r) => ({ year: r.year, month: r.month, value: r.days, manual: r.isManual }));
  }
  if (kind === 'expenses') {
    const rows = await prisma.unitExpenses.findMany({ where: { unitId }, select: { ...select, amount: true, isManual: true } });
    return rows.map((r) => ({ year: r.year, month: r.month, value: Number(r.amount), manual: r.isManual }));
  }
  const rows = await prisma.indoorTemperature.findMany({ where: { unitId }, select: { ...select, value: true } });
  return rows.map((r) => ({ year: r.year, month: r.month, value: Number(r.value), manual: false }));
}

/** Помісячний ряд рік × місяць для обраного підрозділу. */
inputsRouter.get('/series', async (req, res) => {
  const q = seriesQuery.parse(req.query);
  const unit = await prisma.unit.findUnique({ where: { id: q.unitId }, include: { _count: { select: { children: true } } } });
  if (!unit) throw new HttpError(404, 'Структурну одиницю не знайдено');
  const years = await prisma.consumption.findMany({ distinct: ['year'], select: { year: true }, orderBy: { year: 'asc' } });
  res.json({
    unitId: unit.id,
    kind: q.kind,
    isLeaf: unit._count.children === 0,
    years: years.map((y) => y.year),
    values: await readSeries(unit.id, q.kind),
  });
});

/** Збереження ряду. Дні та витрати позначаються як внесені вручну, тож генерація їх не перезапише. */
inputsRouter.put('/series', async (req, res) => {
  const body = seriesBody.parse(req.body);
  const unit = await prisma.unit.findUnique({ where: { id: body.unitId }, include: { _count: { select: { children: true } } } });
  if (!unit) throw new HttpError(404, 'Структурну одиницю не знайдено');
  if (unit._count.children > 0) {
    throw new HttpError(409, `«${unit.name}» має дочірні одиниці: вхідні дані вносяться лише для листових підрозділів`);
  }
  for (const i of body.items) {
    if (body.kind === 'days') {
      if (!Number.isInteger(i.value) || i.value < 0) throw new HttpError(400, 'Кількість днів має бути цілим невід’ємним числом');
      const max = daysInMonth(i.year, i.month);
      if (i.value > max) throw new HttpError(400, `У місяці ${String(i.month).padStart(2, '0')}.${i.year} лише ${max} днів`);
    }
    if (body.kind === 'expenses' && i.value < 0) throw new HttpError(400, 'Витрати не можуть бути від’ємними');
    if (body.kind === 'indoor' && (i.value < -20 || i.value > 40)) throw new HttpError(400, 'Температура в приміщенні поза допустимим діапазоном (-20...40 °C)');
  }
  const unitId = body.unitId;
  await prisma.$transaction(
    body.items.map((i) => {
      const where = { unitId_year_month: { unitId, year: i.year, month: i.month } };
      const ids = { unitId, year: i.year, month: i.month };
      if (body.kind === 'days') {
        return prisma.workingDays.upsert({ where, create: { ...ids, days: i.value, isManual: true }, update: { days: i.value, isManual: true } });
      }
      if (body.kind === 'expenses') {
        return prisma.unitExpenses.upsert({ where, create: { ...ids, amount: i.value, isManual: true }, update: { amount: i.value, isManual: true } });
      }
      return prisma.indoorTemperature.upsert({ where, create: { ...ids, value: i.value }, update: { value: i.value } });
    }),
  );
  res.json({ ok: true, saved: body.items.length });
});
