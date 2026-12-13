import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../lib/http.js';
import { prisma } from '../prisma.js';
import { buildChart, CHART_TYPES, type ChartParams, type ChartType } from '../services/charts.js';
import { loadDataset } from '../services/indicators/load.js';

const year = z.coerce.number().int().min(2000, 'Рік поза допустимим діапазоном').max(2100, 'Рік поза допустимим діапазоном');
const resource = z.union([z.literal('all'), z.literal('energy'), z.coerce.number().int().positive()]);

/** Параметри побудови графіка; той самий формат зберігається в SavedChart.params. */
export const chartParams = z.object({
  unitId: z.coerce.number().int().positive({ message: 'Оберіть підрозділ' }),
  resourceId: resource.optional(),
  from: year.optional(),
  to: year.optional(),
  year: year.optional(),
  by: z.enum(['unit', 'resource']).optional(),
  units: z.enum(['natural', 'cost']).optional(),
  production: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .transform((v) => v === true || v === 'true' || v === '1')
    .optional(),
});

/** Адреси маршрутів: /api/charts/consumption-monthly → CONSUMPTION_MONTHLY */
const typeOf = (slug: string): ChartType => {
  const t = slug.toUpperCase().replace(/-/g, '_');
  if (!(CHART_TYPES as readonly string[]).includes(t)) throw new HttpError(404, 'Невідомий тип графіка');
  return t as ChartType;
};

export const chartsRouter = Router();

/** GET /api/charts/<тип>?unitId&resourceId&from&to&year&by&units&production */
chartsRouter.get('/:type', async (req, res) => {
  const type = typeOf(req.params.type);
  const params = chartParams.parse(req.query) as ChartParams;
  const unit = await prisma.unit.findUnique({ where: { id: params.unitId } });
  if (!unit) throw new HttpError(404, 'Структурну одиницю не знайдено');
  res.json(buildChart(await loadDataset(), type, params));
});
