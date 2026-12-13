import express from 'express';
import { errorHandler } from './lib/http.js';
import { consumptionRouter } from './routes/consumption.js';
import { enterpriseRouter } from './routes/enterprise.js';
import { chartsRouter } from './routes/charts.js';
import { indicatorsRouter } from './routes/indicators.js';
import { inputsRouter } from './routes/inputs.js';
import { reportsRouter } from './routes/reports.js';
import { savedChartsRouter } from './routes/savedCharts.js';
import { resourcesRouter } from './routes/resources.js';
import { tariffsRouter } from './routes/tariffs.js';
import { unitsRouter } from './routes/units.js';

export function createApp() {
  const app = express();
  // Експорт звіту передає PNG графіків: окремий ліміт лише для цього маршруту
  app.use('/api/reports/:id/export', express.json({ limit: '60mb' }));
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });
  app.use('/api/enterprise', enterpriseRouter);
  app.use('/api/units', unitsRouter);
  app.use('/api/resources', resourcesRouter);
  app.use('/api/tariffs', tariffsRouter);
  app.use('/api/consumption', consumptionRouter);
  app.use('/api/indicators', indicatorsRouter);
  app.use('/api/inputs', inputsRouter);
  app.use('/api/charts', chartsRouter);
  app.use('/api/saved-charts', savedChartsRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Маршрут API не знайдено' });
  });

  app.use(errorHandler);
  return app;
}
