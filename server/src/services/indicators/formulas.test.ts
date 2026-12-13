import { describe, expect, it } from 'vitest';
import {
  absoluteMax,
  co2Tonnes,
  dailyAverage,
  dailyMeanTemp,
  degreeDays,
  heatPerDegreeDay,
  monthlyDegreeDays,
  ownGenerationShare,
  percent,
  weightedSum,
  yearStats,
} from './formulas.js';

describe('градусо-дні (методичка, с. 24)', () => {
  it('табл. 2.1 дає 61 градусо-день за тиждень', () => {
    // Tmax і Tmin з табл. 2.1: понеділок ... неділя
    const week: [number, number][] = [
      [8.5, 6.5],
      [7.5, 6.5],
      [8, 6],
      [5.5, 7],
      [5, 7],
      [6, 7.5],
      [6.5, 7.5],
    ];
    const days = week.map(([tMax, tMin]) => ({ tAvg: dailyMeanTemp(tMax, tMin), k: 1 }));
    expect(days.map((d) => d.tAvg)).toEqual([7.5, 7, 7, 6.25, 6, 6.75, 7]);
    expect(days.map((d) => degreeDays([d]))).toEqual([8, 8.5, 8.5, 9.25, 9.5, 8.75, 8.5]);
    expect(degreeDays(days)).toBe(61);
  });

  it('теплі дні (вище 15,5 °C) не додають градусо-днів', () => {
    expect(degreeDays([{ tAvg: 18 }, { tAvg: 15.5 }, { tAvg: 14.5 }])).toBe(1);
  });

  it('місяць за середньою температурою: (15,5 - Tср) × днів, влітку 0', () => {
    expect(monthlyDegreeDays(-4.5, 31)).toBe(620);
    expect(monthlyDegreeDays(21, 31)).toBe(0);
    expect(monthlyDegreeDays(null, 31)).toBeNull();
  });
});

describe('середньодобове споживання', () => {
  it('обсяг / відпрацьовані дні', () => {
    expect(dailyAverage(3100, 31)).toBe(100);
  });

  it('0 днів або немає даних - порожньо, а не нуль', () => {
    expect(dailyAverage(500, 0)).toBeNull();
    expect(dailyAverage(null, 22)).toBeNull();
  });
});

describe('підсумки року', () => {
  it('середньорічне з одним нульовим місяцем ділиться на 11', () => {
    const daily = [10, 12, 14, 16, 18, 20, 0, 22, 24, 26, 28, 30];
    const s = yearStats(daily);
    expect(s.months).toBe(11);
    expect(s.avg).toBeCloseTo((10 + 12 + 14 + 16 + 18 + 20 + 22 + 24 + 26 + 28 + 30) / 11);
    expect(s.zero).toEqual([7]);
  });

  it('мінімум не бере нуль', () => {
    const s = yearStats([5, 0, 0, 3, 4, 6, 7, 8, 9, 10, 11, 12]);
    expect(s.min).toEqual({ month: 4, value: 3 });
    expect(s.max).toEqual({ month: 12, value: 12 });
    expect(s.unevenness).toBe(4);
  });

  it('нерівномірність з перервою ділить на найменше відоме і повертає місяць', () => {
    // березень - перерва (немає даних), найменше відоме значення в листопаді
    const s = yearStats([20, 18, null, 15, 14, 13, 12, 13, 14, 15, 8, 19]);
    expect(s.partial).toBe(true);
    expect(s.missing).toEqual([3]);
    expect(s.divisorMonth).toBe(11);
    expect(s.unevenness).toBe(20 / 8);
    expect(s.months).toBe(11);
  });

  it('рік без жодного значення', () => {
    const s = yearStats(Array(12).fill(null));
    expect(s.avg).toBeNull();
    expect(s.unevenness).toBeNull();
    expect(s.missing).toHaveLength(12);
  });

  it('абсолютний максимум за період', () => {
    expect(
      absoluteMax([
        { year: 2020, max: { month: 1, value: 10 } },
        { year: 2021, max: { month: 2, value: 15 } },
        { year: 2022, max: null },
      ]),
    ).toEqual({ year: 2021, month: 2, value: 15 });
  });
});

describe('частки', () => {
  it('власна генерація: власна / (куплена + власна)', () => {
    expect(ownGenerationShare(900, 100)).toBe(10);
    expect(ownGenerationShare(1000, null)).toBe(0);
    expect(ownGenerationShare(null, 50)).toBe(100);
    expect(ownGenerationShare(null, null)).toBeNull();
  });

  it('енергетична складова у витратах: енергія / загальні витрати × 100', () => {
    expect(percent(250, 1000)).toBe(25);
    expect(percent(250, 0)).toBeNull();
  });
});

describe('енергія, викиди і тепло на градусо-день', () => {
  it('сума обсяг × коефіцієнт пропускає ресурси без коефіцієнта', () => {
    expect(weightedSum([{ volume: 100, factor: 1 }, { volume: 10, factor: 9.31 }, { volume: 50, factor: null }])).toBeCloseTo(193.1);
  });

  it('CO2 у тоннах', () => {
    expect(co2Tonnes([{ volume: 10_000, factor: 0.316 }, { volume: 10, factor: 381 }])).toBeCloseTo(6.97);
  });

  it('тепло на м² на градусо-день', () => {
    expect(heatPerDegreeDay(60, 1200, 500)).toBeCloseTo(0.0001);
    expect(heatPerDegreeDay(60, 1200, 0)).toBeNull();
  });
});
