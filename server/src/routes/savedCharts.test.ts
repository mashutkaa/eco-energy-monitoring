/**
 * Інтеграційний тест з базою: збереження графіка зі змінами експерта не змінює вихідних даних.
 * Потрібна запущена БД (npm run db:up); без DATABASE_URL тест пропускається.
 */
import 'dotenv/config';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { prisma } from '../prisma.js';

const fingerprint = async () => {
  const [row] = await prisma.$queryRaw<{ consumption: string; indicators: string }[]>`
    SELECT
      md5(coalesce((SELECT string_agg(concat_ws(',', "unitId", "resourceId", year, month, value, "isManual"), ';' ORDER BY id) FROM "Consumption"), '')) AS consumption,
      md5(coalesce((SELECT string_agg(concat_ws(',', code, "unitId", "resourceId", year, month, value), ';' ORDER BY id) FROM "IndicatorResult"), '')) AS indicators`;
  return row;
};

describe.skipIf(!process.env.DATABASE_URL)('збережений графік зі змінами експерта', () => {
  let server: Server;
  let base = '';
  beforeAll(async () => {
    server = createApp().listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });
  afterAll(async () => {
    server.close();
    await prisma.$disconnect();
  });

  it('зберігається з overrides, а Consumption і IndicatorResult лишаються як були', async () => {
    const unit = await prisma.unit.findFirstOrThrow({ where: { children: { none: {} } }, orderBy: { id: 'asc' } });
    const before = await fingerprint();
    const res = await fetch(`${base}/saved-charts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'CONSUMPTION_MONTHLY',
        title: 'Тест: зміни експерта',
        params: { unitId: unit.id, resourceId: 1, from: 2025, to: 2025 },
        overrides: [
          { series: '2025', x: 0, value: 999999, original: 1 },
          { series: '2025', x: 1, value: null, original: 2 },
        ],
      }),
    });
    expect(res.status).toBe(201);
    const chart = (await res.json()) as { id: number; overrides: unknown[] };
    try {
      expect(chart.overrides).toHaveLength(2);
      const put = await fetch(`${base}/saved-charts/${chart.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ overrides: [{ series: '2025', x: 2, value: 0, original: 3 }] }),
      });
      expect(put.status).toBe(200);
      expect(await fingerprint()).toEqual(before);
    } finally {
      await prisma.savedChart.delete({ where: { id: chart.id } });
    }
  });
});
