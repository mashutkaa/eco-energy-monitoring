import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { HttpError } from '../lib/http.js';
import { decimalInput } from '../lib/validation.js';
import { generate } from '../services/generation.js';
import { buildSummary, buildTable } from '../services/table.js';

export const YEAR_MIN = 2016;
export const YEAR_MAX = 2025;

const year = z.coerce
  .number({ invalid_type_error: 'Вкажіть рік' })
  .int()
  .min(2000, 'Рік поза допустимим діапазоном')
  .max(2100, 'Рік поза допустимим діапазоном');

const tableQuery = z.object({
  unitId: z.coerce.number().int().positive({ message: 'Оберіть підрозділ' }),
  year,
  mode: z.enum(['volume', 'cost']).default('volume'),
});

const generateBody = z.object({
  years: z.array(year).min(1, 'Вкажіть хоча б один рік').max(50),
  unitIds: z.array(z.number().int().positive()).optional(),
  overwriteManual: z.boolean().optional(),
});

const manualBody = z
  .array(
    z.object({
      unitId: z.number().int().positive(),
      resourceId: z.number().int().positive(),
      year,
      month: z.number().int().min(1, 'Місяць 1-12').max(12, 'Місяць 1-12'),
      value: decimalInput.refine((v) => v >= 0, 'Обсяг не може бути від’ємним'),
    }),
  )
  .min(1, 'Немає значень для збереження')
  .max(5000);

export const consumptionRouter = Router();

consumptionRouter.get('/table', async (req, res) => {
  const q = tableQuery.parse(req.query);
  res.json(await buildTable(q.unitId, q.year, q.mode));
});

consumptionRouter.get('/summary', async (req, res) => {
  const q = tableQuery.omit({ mode: true }).parse(req.query);
  res.json(await buildSummary(q.unitId, q.year));
});

consumptionRouter.get('/years', (_req, res) => {
  res.json({ min: YEAR_MIN, max: YEAR_MAX });
});

consumptionRouter.post('/generate', async (req, res) => {
  const body = generateBody.parse(req.body);
  res.json(await generate(body));
});

/** Ручне введення: значення зберігаються з isManual = true. */
consumptionRouter.put('/', async (req, res) => {
  const items = manualBody.parse(req.body);
  const unitIds = [...new Set(items.map((i) => i.unitId))];
  const units = await prisma.unit.findMany({
    where: { id: { in: unitIds } },
    include: { _count: { select: { children: true } } },
  });
  if (units.length !== unitIds.length) throw new HttpError(400, 'Структурну одиницю не знайдено');
  const nonLeaf = units.find((u) => u._count.children > 0);
  if (nonLeaf) {
    throw new HttpError(409, `«${nonLeaf.name}» має дочірні одиниці: вручну дані вносяться лише для листових підрозділів`);
  }
  await prisma.$transaction(
    items.map((i) =>
      prisma.consumption.upsert({
        where: { unitId_resourceId_year_month: { unitId: i.unitId, resourceId: i.resourceId, year: i.year, month: i.month } },
        create: { ...i, isManual: true },
        update: { value: i.value, isManual: true },
      }),
    ),
  );
  res.json({ ok: true, saved: items.length });
});
