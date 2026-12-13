import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../lib/http.js';
import { calculate, calculationState, isRunning } from '../services/indicators/calculate.js';
import { buildingsView, dailyView, enterpriseView } from '../services/indicators/views.js';

const year = z.coerce.number().int().min(2000, 'Рік поза допустимим діапазоном').max(2100, 'Рік поза допустимим діапазоном');
const viewQuery = z.object({
  unitId: z.coerce.number().int().positive({ message: 'Оберіть підрозділ' }),
  year,
  resourceId: z.coerce.number().int().positive().optional(),
});

export const indicatorsRouter = Router();

/** Час останнього розрахунку, чи змінювались дані після нього і чи йде розрахунок зараз. */
indicatorsRouter.get('/meta', async (_req, res) => {
  res.json(await calculationState());
});

/** Перерахунок усіх індикаторів. DEMO_DELAY_MS - затримка для демонстрації спінера (за замовчуванням 0). */
indicatorsRouter.post('/calculate', async (_req, res) => {
  if (isRunning()) throw new HttpError(409, 'Розрахунок уже виконується');
  const r = await calculate({ demoDelayMs: Number(process.env.DEMO_DELAY_MS ?? 0) });
  res.json({ indicators: r.indicators, co2: r.co2, calculatedAt: r.calculatedAt.toISOString() });
});

indicatorsRouter.get('/daily', async (req, res) => {
  const q = viewQuery.parse(req.query);
  res.json(await dailyView(q.unitId, q.resourceId, q.year));
});

indicatorsRouter.get('/buildings', async (req, res) => {
  const q = viewQuery.parse(req.query);
  res.json(await buildingsView(q.unitId, q.year));
});

indicatorsRouter.get('/enterprise', async (req, res) => {
  const q = viewQuery.parse(req.query);
  res.json(await enterpriseView(q.unitId, q.year));
});
