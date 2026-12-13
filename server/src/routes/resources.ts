import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { HttpError, notFound } from '../lib/http.js';
import { decimalInput, parseId } from '../lib/validation.js';

const factor = z
  .union([decimalInput, z.null()])
  .refine((v) => v == null || v >= 0, 'Коефіцієнт не може бути від’ємним')
  .optional();

const body = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву ресурсу'),
  unit: z.string().trim().min(1, 'Вкажіть одиниці виміру'),
  kind: z.enum(['CONSUMPTION', 'PRODUCTION', 'GENERATION']).default('CONSUMPTION'),
  sortOrder: z.number().int().optional(),
  /** кВт·год на одиницю ресурсу (ЛР2) */
  energyKwhFactor: factor,
  /** кг CO2 на одиницю ресурсу (ЛР2) */
  co2Factor: factor,
});

/** Коефіцієнти Decimal віддаються числами. */
const toJson = <T extends { energyKwhFactor: unknown; co2Factor: unknown }>(r: T) => ({
  ...r,
  energyKwhFactor: r.energyKwhFactor == null ? null : Number(r.energyKwhFactor),
  co2Factor: r.co2Factor == null ? null : Number(r.co2Factor),
});

export const resourcesRouter = Router();

resourcesRouter.get('/', async (_req, res) => {
  res.json((await prisma.resource.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] })).map(toJson));
});

resourcesRouter.get('/:id', async (req, res) => {
  const r = await prisma.resource.findUnique({ where: { id: parseId(req.params.id) } });
  if (!r) throw notFound('Ресурс');
  res.json(toJson(r));
});

async function ensureUniqueName(name: string, exceptId?: number) {
  const same = await prisma.resource.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, NOT: exceptId ? { id: exceptId } : undefined } });
  if (same) throw new HttpError(409, `Ресурс «${same.name}» уже є в довіднику`);
}

resourcesRouter.post('/', async (req, res) => {
  const data = body.parse(req.body);
  await ensureUniqueName(data.name);
  const max = await prisma.resource.aggregate({ _max: { sortOrder: true } });
  const r = await prisma.resource.create({ data: { ...data, sortOrder: data.sortOrder ?? (max._max.sortOrder ?? 0) + 10 } });
  res.status(201).json(toJson(r));
});

resourcesRouter.put('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const data = body.parse(req.body);
  await ensureUniqueName(data.name, id);
  res.json(toJson(await prisma.resource.update({ where: { id }, data })));
});

resourcesRouter.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const [tariffs, links, rows] = await Promise.all([
    prisma.tariff.count({ where: { resourceId: id } }),
    prisma.unitResource.count({ where: { resourceId: id } }),
    prisma.consumption.count({ where: { resourceId: id } }),
  ]);
  if (tariffs || links || rows) {
    throw new HttpError(409, 'Ресурс використовується (тарифи, підрозділи або дані споживання), тому його не можна видалити');
  }
  await prisma.resource.delete({ where: { id } });
  res.status(204).end();
});
