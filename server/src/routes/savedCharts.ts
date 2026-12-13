import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/http.js';
import { parseId } from '../lib/validation.js';
import { prisma } from '../prisma.js';
import { CHART_TYPES } from '../services/charts.js';
import { chartParams } from './charts.js';

/**
 * Збережені графіки (ЛР3): параметри побудови, зміни експерта і коментарі.
 * Зміни експерта зберігаються лише в SavedChart.overrides; Consumption та інші дані не змінюються.
 */
export const savedChartsRouter = Router();

const override = z.object({
  /** Ключ ряду (рік, ресурс, підрозділ) */
  series: z.string().min(1),
  /** Номер точки на осі X */
  x: z.number().int().min(0),
  /** Нове значення; null - точку видалено */
  value: z.number().finite().nullable(),
  original: z.number().finite().nullable(),
});

const body = z.object({
  type: z.enum(CHART_TYPES),
  title: z.string().trim().min(1, 'Вкажіть назву графіка').max(300),
  params: chartParams,
  overrides: z.array(override).max(500).nullable().optional(),
});

const withMeta = <T extends { comments: { text: string; createdAt: Date }[]; overrides: unknown; _count?: { figures: number } }>(c: T) => ({
  ...c,
  overrides: Array.isArray(c.overrides) && c.overrides.length ? c.overrides : null,
  lastComment: c.comments[0] ?? null,
});

savedChartsRouter.get('/', async (_req, res) => {
  const charts = await prisma.savedChart.findMany({
    orderBy: { id: 'asc' },
    include: { comments: { orderBy: { createdAt: 'desc' }, take: 1 }, _count: { select: { figures: true } } },
  });
  res.json(charts.map(withMeta));
});

savedChartsRouter.get('/:id', async (req, res) => {
  const c = await prisma.savedChart.findUnique({
    where: { id: parseId(req.params.id) },
    include: { comments: { orderBy: { createdAt: 'desc' } }, _count: { select: { figures: true } } },
  });
  if (!c) throw notFound('Графік');
  res.json(withMeta(c));
});

savedChartsRouter.post('/', async (req, res) => {
  const b = body.parse(req.body);
  const c = await prisma.savedChart.create({
    data: { type: b.type, title: b.title, params: b.params, overrides: b.overrides?.length ? b.overrides : undefined },
    include: { comments: true },
  });
  res.status(201).json(withMeta(c));
});

savedChartsRouter.put('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const b = body.partial().parse(req.body);
  const exists = await prisma.savedChart.findUnique({ where: { id } });
  if (!exists) throw notFound('Графік');
  const c = await prisma.savedChart.update({
    where: { id },
    data: {
      type: b.type,
      title: b.title,
      params: b.params,
      // [] або null - зміни скинуто
      overrides: b.overrides === undefined ? undefined : b.overrides?.length ? b.overrides : Prisma.DbNull,
    },
    include: { comments: { orderBy: { createdAt: 'desc' } } },
  });
  res.json(withMeta(c));
});

savedChartsRouter.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const exists = await prisma.savedChart.findUnique({ where: { id }, include: { figures: true } });
  if (!exists) throw notFound('Графік');
  await prisma.$transaction(async (tx) => {
    await tx.savedChart.delete({ where: { id } });
    // Рисунки звітів, з яких видалено графік, перенумеровуються без пропусків
    for (const reportId of new Set(exists.figures.map((f) => f.reportId))) await renumber(tx, reportId);
  });
  res.status(204).end();
});

savedChartsRouter.post('/:id/comments', async (req, res) => {
  const chartId = parseId(req.params.id);
  const { text } = z.object({ text: z.string().trim().min(1, 'Напишіть експертну оцінку').max(5000) }).parse(req.body);
  if (!(await prisma.savedChart.findUnique({ where: { id: chartId } }))) throw notFound('Графік');
  res.status(201).json(await prisma.expertComment.create({ data: { chartId, text } }));
});

savedChartsRouter.delete('/:id/comments/:commentId', async (req, res) => {
  const chartId = parseId(req.params.id);
  const id = parseId(req.params.commentId);
  const c = await prisma.expertComment.findUnique({ where: { id } });
  if (!c || c.chartId !== chartId) throw new HttpError(404, 'Коментар не знайдено');
  await prisma.expertComment.delete({ where: { id } });
  res.status(204).end();
});

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** Позиції рисунків 1..N без пропусків. Спершу зсув у від'ємні, щоб не порушити унікальність (reportId, position). */
export async function renumber(tx: Tx, reportId: number) {
  const figures = await tx.reportFigure.findMany({ where: { reportId }, orderBy: { position: 'asc' } });
  for (const [i, f] of figures.entries()) await tx.reportFigure.update({ where: { id: f.id }, data: { position: -(i + 1) } });
  for (const [i, f] of figures.entries()) await tx.reportFigure.update({ where: { id: f.id }, data: { position: i + 1 } });
}
