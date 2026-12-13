import { describe, expect, it } from 'vitest';
import { consumptionYear, expensesYear, scheduleDays, type LinkSpec } from './generation.js';

const solar: LinkSpec = { unitId: 4, resourceId: 11, code: 'SOLAR', min: 6600, max: 7400, activeFrom: { year: 2023, month: 4 } };

describe('генерація', () => {
  it('activeFrom: до дати записів немає, ні значень, ні нулів', () => {
    const y2022 = consumptionYear(solar, 2022);
    const y2023 = consumptionYear(solar, 2023);
    expect(y2022).toEqual([]);
    expect(y2023.map((v) => v.month)).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('пропущені місяці не зсувають послідовність для решти', () => {
    const always = { ...solar, activeFrom: null };
    const full = consumptionYear(always, 2023);
    expect(consumptionYear(solar, 2023)).toEqual(full.filter((v) => v.month >= 4));
    expect(consumptionYear(always, 2023, (m) => m === 7)).toEqual(full.filter((v) => v.month !== 7));
  });

  it('однаковий seed дає однакові числа, пік СЕС у липні в межах', () => {
    expect(consumptionYear(solar, 2024)).toEqual(consumptionYear(solar, 2024));
    const july = consumptionYear(solar, 2024).find((v) => v.month === 7)!.value;
    expect(july).toBeGreaterThanOrEqual(6600);
    expect(july).toBeLessThanOrEqual(7400);
  });

  it('відпрацьовані дні: будні або всі дні місяця', () => {
    expect(scheduleDays('ALL_DAYS', 2024, 2)).toBe(29);
    expect(scheduleDays('WEEKDAYS', 2025, 1)).toBe(23);
  });

  it('витрати в місяць перерви на 40 % менші', () => {
    const days = Array(12).fill(22);
    const normal = expensesYear(5, 2018, days, [350_000, 500_000]);
    const withBreak = expensesYear(5, 2018, days.map((d, i) => (i === 2 ? 0 : d)), [350_000, 500_000]);
    // округлення до гривні: різниця не більше 1 грн
    expect(Math.abs(withBreak[2] - normal[2] * 0.6)).toBeLessThanOrEqual(1);
    expect(withBreak[1]).toBe(normal[1]);
  });
});
