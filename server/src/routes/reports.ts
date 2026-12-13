import { Router } from 'express';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/http.js';
import { parseId } from '../lib/validation.js';
import { prisma } from '../prisma.js';
import { buildDocx, buildXlsx, exportFileName, type ExportFigure } from '../services/reportExport.js';
import { renumber } from './savedCharts.js';

/** Звіти з рисунків (ЛР3): порядок рисунків задає їх номер, експорт у Word і Excel. */
export const reportsRouter = Router();

async function loadReport(id: number) {
  const r = await prisma.report.findUnique({
    where: { id },
    include: {
      figures: {
        orderBy: { position: 'asc' },
        include: { chart: { include: { comments: { orderBy: { createdAt: 'desc' } } } } },
      },
    },
  });
  if (!r) throw notFound('Звіт');
  return {
    ...r,
    figures: r.figures.map((f) => ({
      id: f.id,
      position: f.position,
      chart: {
        ...f.chart,
        overrides: Array.isArray(f.chart.overrides) && f.chart.overrides.length ? f.chart.overrides : null,
        lastComment: f.chart.comments[0] ?? null,
      },
    })),
  };
}

reportsRouter.get('/', async (_req, res) => {
  const reports = await prisma.report.findMany({ orderBy: { id: 'asc' }, include: { _count: { select: { figures: true } } } });
  res.json(reports);
});

reportsRouter.get('/:id', async (req, res) => {
  res.json(await loadReport(parseId(req.params.id)));
});

const titleBody = z.object({ title: z.string().trim().min(1, 'Вкажіть назву звіту').max(300) });

reportsRouter.post('/', async (req, res) => {
  const { title } = titleBody.parse(req.body);
  res.status(201).json(await prisma.report.create({ data: { title } }));
});

reportsRouter.put('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const { title } = titleBody.parse(req.body);
  if (!(await prisma.report.findUnique({ where: { id } }))) throw notFound('Звіт');
  res.json(await prisma.report.update({ where: { id }, data: { title } }));
});

reportsRouter.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!(await prisma.report.findUnique({ where: { id } }))) throw notFound('Звіт');
  await prisma.report.delete({ where: { id } });
  res.status(204).end();
});

/** Додати графік до звіту наступним рисунком. */
reportsRouter.post('/:id/figures', async (req, res) => {
  const reportId = parseId(req.params.id);
  const { chartId } = z.object({ chartId: z.number().int().positive() }).parse(req.body);
  const [report, chart] = await Promise.all([prisma.report.findUnique({ where: { id: reportId } }), prisma.savedChart.findUnique({ where: { id: chartId } })]);
  if (!report) throw notFound('Звіт');
  if (!chart) throw notFound('Графік');
  const last = await prisma.reportFigure.aggregate({ where: { reportId }, _max: { position: true } });
  await prisma.reportFigure.create({ data: { reportId, chartId, position: (last._max.position ?? 0) + 1 } });
  res.status(201).json(await loadReport(reportId));
});

/** Перемістити рисунок угору або вниз: обмін позиціями з сусіднім. */
reportsRouter.post('/:id/figures/:figureId/move', async (req, res) => {
  const reportId = parseId(req.params.id);
  const figureId = parseId(req.params.figureId);
  const { dir } = z.object({ dir: z.enum(['up', 'down']) }).parse(req.body);
  await prisma.$transaction(async (tx) => {
    const figures = await tx.reportFigure.findMany({ where: { reportId }, orderBy: { position: 'asc' } });
    const i = figures.findIndex((f) => f.id === figureId);
    if (i < 0) throw new HttpError(404, 'Рисунок не знайдено');
    const j = dir === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= figures.length) return;
    const [a, b] = [figures[i], figures[j]];
    await tx.reportFigure.update({ where: { id: a.id }, data: { position: -1 } });
    await tx.reportFigure.update({ where: { id: b.id }, data: { position: a.position } });
    await tx.reportFigure.update({ where: { id: a.id }, data: { position: b.position } });
  });
  res.json(await loadReport(reportId));
});

reportsRouter.delete('/:id/figures/:figureId', async (req, res) => {
  const reportId = parseId(req.params.id);
  const figureId = parseId(req.params.figureId);
  const f = await prisma.reportFigure.findUnique({ where: { id: figureId } });
  if (!f || f.reportId !== reportId) throw new HttpError(404, 'Рисунок не знайдено');
  await prisma.$transaction(async (tx) => {
    await tx.reportFigure.delete({ where: { id: figureId } });
    await renumber(tx, reportId);
  });
  res.json(await loadReport(reportId));
});

/* ---------------- Експорт ---------------- */

const cell = z.object({ value: z.number().nullable(), changed: z.boolean().optional(), original: z.number().nullable().optional() });
const exportBody = z.object({
  figures: z
    .array(
      z.object({
        figureId: z.number().int().positive(),
        /** PNG графіка: data:image/png;base64,... */
        image: z.string().startsWith('data:image/png;base64,', 'Очікується зображення PNG'),
        width: z.number().int().positive(),
        height: z.number().int().positive(),
        /** «Значення змінено в режимі експерта: ...» - текст будує клієнт з назв рядів і точок */
        note: z.string().max(5000).nullable().optional(),
        table: z.object({
          head: z.string(),
          columns: z.array(z.string()),
          extraLabel: z.string().optional(),
          unit: z.string(),
          digits: z.number().int().min(0).max(6),
          rows: z.array(z.object({ label: z.string(), cells: z.array(cell), extra: z.number().nullable().optional() })),
        }),
      }),
    )
    .max(100),
});

/** POST /api/reports/:id/export?format=docx|xlsx: клієнт надсилає PNG графіків і таблиці, сервер збирає файл. */
reportsRouter.post('/:id/export', async (req, res) => {
  const id = parseId(req.params.id);
  const { format } = z.object({ format: z.enum(['docx', 'xlsx']) }).parse(req.query);
  const body = exportBody.parse(req.body);
  const report = await loadReport(id);
  const byId = new Map(body.figures.map((f) => [f.figureId, f]));
  const figures: ExportFigure[] = report.figures.map((f, i) => {
    const sent = byId.get(f.id);
    if (!sent) throw new HttpError(400, `Немає зображення для рисунка ${i + 1}`);
    return {
      number: i + 1,
      title: f.chart.title,
      comment: f.chart.lastComment?.text ?? null,
      note: sent.note ?? null,
      image: Buffer.from(sent.image.slice('data:image/png;base64,'.length), 'base64'),
      width: sent.width,
      height: sent.height,
      table: sent.table,
    };
  });
  const date = new Date();
  const buffer = format === 'docx' ? await buildDocx(report.title, date, figures) : await buildXlsx(report.title, date, figures);
  res.setHeader(
    'Content-Type',
    format === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.setHeader('Content-Disposition', `attachment; filename="${exportFileName(date, format)}"`);
  res.send(buffer);
});
