import { Router } from 'express';
import { z } from 'zod';
import type { Tariff } from '@prisma/client';
import { prisma } from '../prisma.js';
import { HttpError, notFound } from '../lib/http.js';
import { decimalInput, fromDbDate, isoDate, parseId, toDbDate } from '../lib/validation.js';

const body = z
  .object({
    resourceId: z.number().int().positive(),
    validFrom: isoDate,
    validTo: isoDate,
    price: decimalInput.refine((v) => v > 0, 'Тариф має бути більшим за нуль'),
  })
  .refine((x) => x.validFrom <= x.validTo, { message: 'Дата «Діє з» не може бути пізнішою за «Діє до»', path: ['validTo'] });

const ua = (d: Date) => fromDbDate(d).split('-').reverse().join('.');

const serialize = (t: Tariff) => ({
  id: t.id,
  resourceId: t.resourceId,
  validFrom: fromDbDate(t.validFrom),
  validTo: fromDbDate(t.validTo),
  price: Number(t.price),
});

/** Тарифи одного ресурсу не можуть перетинатися за періодом дії. */
async function ensureNoOverlap(resourceId: number, from: string, to: string, exceptId?: number) {
  const clash = await prisma.tariff.findFirst({
    where: {
      resourceId,
      validFrom: { lte: toDbDate(to) },
      validTo: { gte: toDbDate(from) },
      NOT: exceptId ? { id: exceptId } : undefined,
    },
    orderBy: { validFrom: 'asc' },
  });
  if (clash) {
    throw new HttpError(
      409,
      `Період перетинається з тарифом №${clash.id} (${ua(clash.validFrom)}-${ua(clash.validTo)}). Змініть дати.`,
    );
  }
}

async function ensureResource(resourceId: number) {
  const r = await prisma.resource.findUnique({ where: { id: resourceId } });
  if (!r) throw new HttpError(400, 'Ресурс не знайдено');
  if (r.kind === 'PRODUCTION') throw new HttpError(400, 'Для обсягів виробництва продукції тариф не задається');
}

export const tariffsRouter = Router();

tariffsRouter.get('/', async (req, res) => {
  const resourceId = req.query.resourceId ? parseId(req.query.resourceId) : undefined;
  const list = await prisma.tariff.findMany({
    where: resourceId ? { resourceId } : undefined,
    orderBy: [{ resourceId: 'asc' }, { validFrom: 'desc' }],
  });
  res.json(list.map(serialize));
});

tariffsRouter.get('/:id', async (req, res) => {
  const t = await prisma.tariff.findUnique({ where: { id: parseId(req.params.id) } });
  if (!t) throw notFound('Тариф');
  res.json(serialize(t));
});

tariffsRouter.post('/', async (req, res) => {
  const data = body.parse(req.body);
  await ensureResource(data.resourceId);
  await ensureNoOverlap(data.resourceId, data.validFrom, data.validTo);
  const t = await prisma.tariff.create({
    data: { resourceId: data.resourceId, validFrom: toDbDate(data.validFrom), validTo: toDbDate(data.validTo), price: data.price },
  });
  res.status(201).json(serialize(t));
});

tariffsRouter.put('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const data = body.parse(req.body);
  await ensureResource(data.resourceId);
  await ensureNoOverlap(data.resourceId, data.validFrom, data.validTo, id);
  const t = await prisma.tariff.update({
    where: { id },
    data: { resourceId: data.resourceId, validFrom: toDbDate(data.validFrom), validTo: toDbDate(data.validTo), price: data.price },
  });
  res.json(serialize(t));
});

tariffsRouter.delete('/:id', async (req, res) => {
  await prisma.tariff.delete({ where: { id: parseId(req.params.id) } });
  res.status(204).end();
});
