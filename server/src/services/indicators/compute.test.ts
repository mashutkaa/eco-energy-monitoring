import { describe, expect, it } from 'vitest';
import { compute } from './compute.js';
import { Dataset, type RawData } from './dataset.js';

/** Маленьке підприємство на простих числах: цех (листок) з електроенергією, СЕС, газом і продукцією. */
function dataset(): Dataset {
  const r = (id: number, code: string, kind: 'CONSUMPTION' | 'PRODUCTION' | 'GENERATION', kwh: number | null, co2: number | null) => ({
    id,
    code,
    name: code,
    unit: '',
    kind,
    sortOrder: id,
    kwh,
    co2,
  });
  const raw: RawData = {
    years: [2024],
    units: [
      { id: 1, name: 'Підприємство', parentId: null, heatedArea: null, litArea: null, staffCount: null },
      { id: 2, name: 'Цех', parentId: 1, heatedArea: null, litArea: 100, staffCount: 10 },
    ],
    resources: [r(1, 'ELECTRICITY', 'CONSUMPTION', 1, 0.5), r(2, 'SOLAR', 'GENERATION', 1, 0), r(3, 'GAS', 'CONSUMPTION', 10, 2), r(4, 'PRODUCTION', 'PRODUCTION', null, null)],
    links: [1, 2, 3, 4].map((resourceId) => ({ unitId: 2, resourceId, activeFrom: null })),
    consumption: [
      { unitId: 2, resourceId: 1, year: 2024, month: 1, value: 900 },
      { unitId: 2, resourceId: 2, year: 2024, month: 1, value: 100 },
      { unitId: 2, resourceId: 3, year: 2024, month: 1, value: 100 },
      { unitId: 2, resourceId: 4, year: 2024, month: 1, value: 20 },
    ],
    workingDays: [{ unitId: 2, year: 2024, month: 1, days: 30 }],
    expenses: [{ unitId: 2, year: 2024, month: 1, amount: 10_000 }],
    outdoor: [],
    indoor: [],
    // електроенергія 2 грн, СЕС 1 грн, газ 10 грн
    tariffs: [
      { resourceId: 1, from: Date.UTC(2024, 0, 1), to: Date.UTC(2024, 11, 31), price: 2 },
      { resourceId: 2, from: Date.UTC(2024, 0, 1), to: Date.UTC(2024, 11, 31), price: 1 },
      { resourceId: 3, from: Date.UTC(2024, 0, 1), to: Date.UTC(2024, 11, 31), price: 10 },
    ],
  };
  return new Dataset(raw);
}

const pick = (rows: ReturnType<typeof compute>['results'], code: string, unitId: number, month: number | null, resourceId: number | null = null) =>
  rows.find((r) => r.code === code && r.unitId === unitId && r.month === month && r.resourceId === resourceId)?.value;

describe('індикатори підприємства на простих числах', () => {
  const { results, co2 } = compute(dataset());

  it('частка власної генерації електроенергії: 100 / (900 + 100) = 10 %', () => {
    expect(pick(results, 'own_generation_el', 2, 1, 2)).toBe(10);
  });

  it('енергетична складова у витратах: (900·2 + 100·1 + 100·10) / 10 000 = 29 %', () => {
    expect(pick(results, 'energy_cost_share', 2, 1)).toBeCloseTo(29);
  });

  it('енергоємність продукції: (900 + 100 + 100·10) кВт·год / 20 тис. грн = 100', () => {
    expect(pick(results, 'energy_intensity', 2, 1)).toBe(100);
    expect(pick(results, 'energy_intensity', 2, 1, 1)).toBe(50);
    expect(pick(results, 'energy_intensity', 2, 1, 3)).toBe(5);
  });

  it('CO2: (900·0,5 + 100·2) / 1000 = 0,65 т, питомі 650 кг / 20 тис. грн = 32,5', () => {
    expect(co2).toEqual([{ unitId: 2, year: 2024, month: 1, tonnes: 0.65 }]);
    expect(pick(results, 'co2_per_product', 2, 1)).toBeCloseTo(32.5);
  });

  it('для підприємства значення підсумовуються по цеху, середньодобове - на календарні дні', () => {
    expect(pick(results, 'own_generation_el', 1, 1, 2)).toBe(10);
    expect(pick(results, 'daily_avg', 2, 1, 1)).toBe(30);
    expect(pick(results, 'daily_avg', 1, 1, 1)).toBeCloseTo(900 / 31);
  });

  it('питоме споживання електроенергії на м² освітлювальної площі', () => {
    expect(pick(results, 'specific_el', 2, 1, 1)).toBe(9);
  });
});
