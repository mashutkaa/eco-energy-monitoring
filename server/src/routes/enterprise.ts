import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { notFound } from '../lib/http.js';
import { parseId } from '../lib/validation.js';

const body = z.object({
  fullName: z.string().trim().min(1, 'Вкажіть повну назву'),
  shortName: z.string().trim().min(1, 'Вкажіть коротку назву'),
  edrpou: z.string().trim().regex(/^\d{8}$/, 'Код ЄДРПОУ має містити 8 цифр'),
  address: z.string().trim().min(1, 'Вкажіть адресу'),
  kved: z.string().trim().min(1, 'Вкажіть вид діяльності за КВЕД'),
  employees: z.number().int().nonnegative().nullable().optional(),
  employeesYear: z.number().int().min(1990).max(2100).nullable().optional(),
  sources: z.string().trim().default(''),
});

export const enterpriseRouter = Router();

/** Паспорт підприємства (у ЛР1 підприємство одне, тож повертається перше). */
enterpriseRouter.get('/', async (_req, res) => {
  const e = await prisma.enterprise.findFirst({ orderBy: { id: 'asc' } });
  if (!e) throw notFound('Підприємство');
  res.json(e);
});

enterpriseRouter.get('/:id', async (req, res) => {
  const e = await prisma.enterprise.findUnique({ where: { id: parseId(req.params.id) } });
  if (!e) throw notFound('Підприємство');
  res.json(e);
});

enterpriseRouter.post('/', async (req, res) => {
  const data = body.parse(req.body);
  const e = await prisma.$transaction(async (tx) => {
    const created = await tx.enterprise.create({ data });
    await tx.unit.create({ data: { name: data.shortName, type: 'ENTERPRISE', enterpriseId: created.id } });
    return created;
  });
  res.status(201).json(e);
});

enterpriseRouter.put('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const data = body.parse(req.body);
  const e = await prisma.enterprise.update({ where: { id }, data });
  res.json(e);
});
