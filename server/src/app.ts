import express from 'express';
import { errorHandler } from './lib/http.js';
import { consumptionRouter } from './routes/consumption.js';
import { enterpriseRouter } from './routes/enterprise.js';
import { indicatorsRouter } from './routes/indicators.js';
import { inputsRouter } from './routes/inputs.js';
import { resourcesRouter } from './routes/resources.js';
import { tariffsRouter } from './routes/tariffs.js';
import { unitsRouter } from './routes/units.js';

export function createApp() {
  const app = express();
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
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Маршрут API не знайдено' });
  });

  app.use(errorHandler);
  return app;
}
