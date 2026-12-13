import { describe, expect, it } from 'vitest';
import { avgNonZero, consumptionMonthly, costsByResource, energyBalance, gap, shares, weatherAnomalies, OWN_GENERATION } from './charts.js';
import { Dataset, type RawData } from './indicators/dataset.js';

/** Підприємство з двома листками: склад (тепло, електроенергія) і цех (електроенергія, газ, СЕС). */
function dataset(): Dataset {
  const r = (id: number, code: string, kind: 'CONSUMPTION' | 'PRODUCTION' | 'GENERATION', kwh: number | null, unit = 'од.') => ({
    id,
    code,
    name: code,
    unit,
    kind,
    sortOrder: id,
    kwh,
    co2: null,
  });
  const year = (unitId: number, resourceId: number, y: number, values: (number | null)[]) =>
    values.flatMap((value, i) => (value == null ? [] : [{ unitId, resourceId, year: y, month: i + 1, value }]));
  const raw: RawData = {
    years: [2024, 2025],
    units: [
      { id: 1, name: 'Підприємство', parentId: null, heatedArea: null, litArea: null, staffCount: null },
      { id: 2, name: 'Склад', parentId: 1, heatedArea: 100, litArea: 100, staffCount: 5 },
      { id: 3, name: 'Цех', parentId: 1, heatedArea: null, litArea: 200, staffCount: 20 },
    ],
    resources: [r(1, 'ELECTRICITY', 'CONSUMPTION', 1, 'кВт·год'), r(2, 'HEAT', 'CONSUMPTION', 1163, 'Гкал'), r(3, 'GAS', 'CONSUMPTION', 10, 'м³'), r(4, 'COLD_WATER', 'CONSUMPTION', null, 'м³'), r(5, 'SOLAR', 'GENERATION', 1, 'кВт·год')],
    links: [
      { unitId: 2, resourceId: 1, activeFrom: null },
      { unitId: 2, resourceId: 2, activeFrom: null },
      { unitId: 3, resourceId: 1, activeFrom: null },
      { unitId: 3, resourceId: 3, activeFrom: null },
      { unitId: 3, resourceId: 4, activeFrom: null },
      { unitId: 3, resourceId: 5, activeFrom: null },
    ],
    consumption: [
      // тепло складу: влітку нулі, у березні 2025 перерва (немає записів)
      ...year(2, 2, 2025, [10, 8, null, 4, 0, 0, 0, 0, 0, 5, 7, 9]),
      ...year(2, 1, 2025, Array(12).fill(1000)),
      ...year(3, 1, 2025, Array(12).fill(3000)),
      ...year(3, 3, 2025, Array(12).fill(100)),
      ...year(3, 4, 2025, Array(12).fill(50)),
      ...year(3, 5, 2025, Array(12).fill(1000)),
      ...year(2, 1, 2024, Array(12).fill(500)),
    ],
    workingDays: [],
    expenses: [],
    outdoor: [],
    indoor: [],
    tariffs: [
      // тариф на електроенергію лише з 2025 року: 2024 - «немає тарифу»
      { resourceId: 1, from: Date.UTC(2025, 0, 1), to: Date.UTC(2025, 11, 31), price: 2 },
      { resourceId: 2, from: Date.UTC(2024, 0, 1), to: Date.UTC(2025, 11, 31), price: 1000 },
      { resourceId: 3, from: Date.UTC(2024, 0, 1), to: Date.UTC(2025, 11, 31), price: 10 },
      { resourceId: 5, from: Date.UTC(2024, 0, 1), to: Date.UTC(2025, 11, 31), price: 1 },
    ],
  };
  return new Dataset(raw);
}

describe('чисті функції графіків', () => {
  it('нулі й відсутні значення - розриви (null), а не нуль', () => {
    expect([5, 0, null, 2].map(gap)).toEqual([5, null, null, 2]);
  });

  it('середнє за рік - лише ненульові відомі місяці', () => {
    expect(avgNonZero([10, 0, null, 20])).toBe(15);
    expect(avgNonZero([0, null])).toBeNull();
  });

  it('частки енергобалансу в сумі 100 %, порожні сектори - null', () => {
    const s = shares([30, 0, null, 70, 50]);
    expect(s[1]).toBeNull();
    expect(s[2]).toBeNull();
    expect(s.reduce<number>((a, b) => a + (b ?? 0), 0)).toBeCloseTo(100);
    expect(s[0]).toBeCloseTo(20);
  });

  it('аномалії: споживання і градусо-дні змінились у протилежні боки', () => {
    // грудень → січень: ГД ростуть, а тепло падає
    expect(weatherAnomalies([8, 9, 7], [400, 500, 600])).toEqual([{ from: 1, to: 2, dc: -2, dd: 100 }]);
    // влітку (нулі) пари не розглядаються
    expect(weatherAnomalies([5, 0, 0, 6], [100, 0, 0, 200])).toEqual([]);
  });
});

describe('побудова графіків', () => {
  const ds = dataset();

  it('обсяги по місяцях: розриви влітку і в місяць перерви, середнє без нулів', () => {
    const c = consumptionMonthly(ds, { unitId: 2, resourceId: 2, from: 2025, to: 2025 });
    expect(c.series[0].data).toEqual([10, 8, null, 4, null, null, null, null, null, 5, 7, 9]);
    // у таблиці нуль лишається нулем, а місяць без даних порожній
    expect(c.table.rows[0].cells.slice(2, 6)).toEqual([null, 4, 0, 0]);
    expect(c.table.rows[0].extra).toBeCloseTo((10 + 8 + 4 + 5 + 7 + 9) / 6);
    expect(c.messages.map((m) => m.text).join(' ')).toContain('поза опалювальним сезоном');
  });

  it('витрати: рік без тарифу - розрив і повідомлення «Немає тарифу», а не нуль', () => {
    const c = costsByResource(ds, { unitId: 2, resourceId: 1, from: 2024, to: 2025 });
    expect(c.series[0].data).toEqual([null, 24]);
    expect(c.messages.some((m) => m.text.startsWith('Немає тарифу: ELECTRICITY, січень 2024'))).toBe(true);
  });

  it('енергобаланс по ресурсах: власна генерація окремим сектором, ресурси без коефіцієнта не входять', () => {
    const c = energyBalance(ds, { unitId: 3, year: 2025, by: 'resource', units: 'natural' });
    expect(c.categories).toEqual(['ELECTRICITY', 'GAS', OWN_GENERATION]);
    // МВт·год: 36 000 кВт·год, 1200 м³ × 10, 12 000 кВт·год
    expect(c.series[0].data).toEqual([36, 12, 12]);
    expect(c.shares!.reduce<number>((a, b) => a + (b ?? 0), 0)).toBeCloseTo(100);
    expect(c.messages.some((m) => m.text.includes('cOLD_WATER'))).toBe(true);
  });

  it('енергобаланс по підрозділах у вартісних одиницях: частки в сумі 100 %', () => {
    const c = energyBalance(ds, { unitId: 1, year: 2025, by: 'unit', units: 'cost' });
    expect(c.categories).toEqual(['Склад', 'Цех']);
    expect(c.shares!.reduce<number>((a, b) => a + (b ?? 0), 0)).toBeCloseTo(100);
  });
});
