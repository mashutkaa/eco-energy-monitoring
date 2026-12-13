/**
 * Розрахунок усіх індикаторів ЛР2 за набором даних (п. 2-5 ходу роботи). Чиста функція:
 * на вході Dataset, на виході рядки для IndicatorResult і Co2Emission.
 */
import { Dataset } from './dataset.js';
import {
  co2Tonnes,
  dailyAverage,
  heatPerDegreeDay,
  monthlyDegreeDays,
  ownGenerationShare,
  percent,
  ratio,
  specific,
  sumKnown,
  weightedSum,
  yearStats,
  type Num,
} from './formulas.js';
import { calendarDays } from './dataset.js';

export interface ResultRow {
  code: string;
  unitId: number;
  resourceId: number | null;
  year: number;
  /** null - річне значення */
  month: number | null;
  value: Num;
  extra?: Record<string, unknown>;
}

export interface Co2Row {
  unitId: number;
  year: number;
  month: number;
  tonnes: number;
}

/** Енергоресурси для енергетичної складової у витратах (разом із собівартістю власної генерації). */
export const ENERGY_COST_CODES = ['ELECTRICITY', 'HEAT', 'GAS', 'DIESEL', 'PETROL'];

/** Ресурс входить у спожиту енергію для питомої енергоємності: куплені енергоресурси і власна електроенергія СЕС.
 *  Утилізоване тепло не додається: це тепло печей, газ для яких уже враховано. */
export const countsAsConsumedEnergy = (r: { kind: string; code: string | null; kwh: number | null }) =>
  r.kwh != null && (r.kind === 'CONSUMPTION' || r.code === 'SOLAR');

/** Множник для тепла на м²·ГД: значення зберігається в ккал/(м²·ГД), бо в Гкал воно дуже мале (1 Гкал = 10⁶ ккал). */
export const HEAT_DD_SCALE = 1_000_000;

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

export function compute(ds: Dataset): { results: ResultRow[]; co2: Co2Row[] } {
  const results: ResultRow[] = [];
  const push = (code: string, unitId: number, resourceId: number | null, year: number, month: number | null, value: Num, extra?: Record<string, unknown>) => {
    results.push({ code, unitId, resourceId, year, month, value, extra });
  };

  /** Помісячні значення і річне за двома рядами: f(місяць) і річний підсумок. */
  const series = (code: string, unitId: number, resourceId: number | null, year: number, monthly: (m: number) => Num, annual: Num) => {
    for (const m of MONTHS) {
      const v = monthly(m);
      if (v != null) push(code, unitId, resourceId, year, m, v);
    }
    if (annual != null) push(code, unitId, resourceId, year, null, annual);
  };

  const sumYear = (f: (m: number) => Num) => sumKnown(MONTHS.map(f));

  // 2. Середньодобове споживання для кожного підрозділу і ресурсу
  for (const unit of ds.units) {
    for (const r of ds.resourcesOf(unit.id)) {
      for (const year of ds.years) {
        const daily = MONTHS.map((m) => dailyAverage(ds.volume(unit.id, r.id, year, m), ds.workingDays(unit.id, year, m)));
        if (daily.every((v) => v == null)) continue;
        daily.forEach((v, i) => v != null && push('daily_avg', unit.id, r.id, year, i + 1, v));
        const s = yearStats(daily);
        push('year_avg', unit.id, r.id, year, null, s.avg, { months: s.months, missing: s.missing, zero: s.zero });
        push('min_daily', unit.id, r.id, year, null, s.min?.value ?? null, { month: s.min?.month ?? null });
        push('max_daily', unit.id, r.id, year, null, s.max?.value ?? null, { month: s.max?.month ?? null });
        push('unevenness', unit.id, r.id, year, null, s.unevenness, { divisorMonth: s.divisorMonth, partial: s.partial });
      }
    }
  }

  // 3. Питоме енергоспоживання будівель (листові підрозділи з площею)
  const heat = ds.resource('HEAT');
  const el = ds.resource('ELECTRICITY');
  const water = ds.resource('COLD_WATER');
  for (const unit of ds.units.filter((u) => ds.isLeaf(u.id) && (u.heatedArea || u.litArea))) {
    for (const year of ds.years) {
      if (unit.heatedArea) {
        const dd = (m: number) => monthlyDegreeDays(ds.outdoorTemp(year, m), calendarDays(year, m));
        series('degree_days', unit.id, null, year, dd, sumYear(dd));
        if (heat && ds.hasResource(unit.id, 'HEAT')) {
          const h = (m: number) => ds.volume(unit.id, heat.id, year, m);
          series('specific_heat', unit.id, heat.id, year, (m) => specific(h(m), unit.heatedArea), specific(sumYear(h), unit.heatedArea));
          const hdd = (m: number) => scale(heatPerDegreeDay(h(m), unit.heatedArea, dd(m)));
          series('specific_heat_dd', unit.id, heat.id, year, hdd, scale(heatPerDegreeDay(sumYear(h), unit.heatedArea, sumYear(dd))));
        }
      }
      if (unit.litArea && el && ds.hasResource(unit.id, 'ELECTRICITY')) {
        const e = (m: number) => ds.volume(unit.id, el.id, year, m);
        series('specific_el', unit.id, el.id, year, (m) => specific(e(m), unit.litArea), specific(sumYear(e), unit.litArea));
      }
      if (unit.staffCount && water && ds.hasResource(unit.id, 'COLD_WATER')) {
        const w = (m: number) => ds.volume(unit.id, water.id, year, m);
        series('water_per_person', unit.id, water.id, year, (m) => specific(w(m), unit.staffCount), specific(sumYear(w), unit.staffCount));
      }
    }
  }

  // 5. Викиди CO2 листових підрозділів
  const co2: Co2Row[] = [];
  const co2Of = (unitId: number, year: number, m: number) =>
    co2Tonnes(ds.resourcesOf(unitId).map((r) => ({ volume: ds.volume(unitId, r.id, year, m), factor: r.co2 })));
  for (const unit of ds.units.filter((u) => ds.isLeaf(u.id))) {
    for (const year of ds.years) {
      for (const m of MONTHS) {
        const t = co2Of(unit.id, year, m);
        if (t != null) co2.push({ unitId: unit.id, year, month: m, tonnes: t });
      }
    }
  }
  // Викиди всіх одиниць (для проміжних - сума по листках) і помісячно, і за рік
  for (const unit of ds.units) {
    for (const year of ds.years) {
      const t = (m: number) => co2Of(unit.id, year, m);
      series('co2', unit.id, null, year, t, sumYear(t));
    }
  }

  // 4-5. Індикатори підприємства: одиниці, у піддереві яких обліковуються обсяги виробництва продукції
  const product = ds.resource('PRODUCTION');
  const solar = ds.resource('SOLAR');
  const recovery = ds.resource('HEAT_RECOVERY');
  const gas = ds.resource('GAS');
  const enterpriseUnits = product ? ds.units.filter((u) => ds.hasResource(u.id, 'PRODUCTION')) : [];
  for (const unit of enterpriseUnits) {
    const res = ds.resourcesOf(unit.id);
    for (const year of ds.years) {
      const prod = (m: number) => ds.volume(unit.id, product!.id, year, m);
      const v = (code: string | undefined, m: number) => (code ? ds.volumeByCode(unit.id, code, year, m) : null);

      // Питома енергоємність продукції, кВт·год / тис. грн
      const energy = (m: number) =>
        weightedSum(res.filter(countsAsConsumedEnergy).map((r) => ({ volume: ds.volume(unit.id, r.id, year, m), factor: r.kwh })));
      series('energy_intensity', unit.id, null, year, (m) => ratio(energy(m), prod(m)), ratio(sumYear(energy), sumYear(prod)));
      if (el && ds.hasResource(unit.id, 'ELECTRICITY')) {
        const elAll = (m: number) => sumKnown([v('ELECTRICITY', m), v(solar?.code ?? undefined, m)]);
        series('energy_intensity', unit.id, el.id, year, (m) => ratio(elAll(m), prod(m)), ratio(sumYear(elAll), sumYear(prod)));
      }
      if (gas && ds.hasResource(unit.id, 'GAS')) {
        const g = (m: number) => v('GAS', m);
        series('energy_intensity', unit.id, gas.id, year, (m) => ratio(g(m), prod(m)), ratio(sumYear(g), sumYear(prod)));
      }

      // Енергетична складова у витратах, %
      const energyCost = (m: number) =>
        sumKnown(res.filter((r) => ENERGY_COST_CODES.includes(r.code ?? '') || r.kind === 'GENERATION').map((r) => ds.cost(unit.id, r.id, year, m)));
      const expenses = (m: number) => ds.expenses(unit.id, year, m);
      series('energy_cost_share', unit.id, null, year, (m) => percent(energyCost(m), expenses(m)), percent(sumYear(energyCost), sumYear(expenses)));

      // Власна генерація, %
      if (el && ds.hasResource(unit.id, 'ELECTRICITY')) {
        const own = (m: number) => (solar ? v('SOLAR', m) : null);
        const grid = (m: number) => v('ELECTRICITY', m);
        series('own_generation_el', unit.id, solar?.id ?? null, year, (m) => ownGenerationShare(grid(m), own(m)), ownGenerationShare(sumYear(grid), sumYear(own)));
      }
      // Частка тепла - лише там, де тепло ще й купується (для цеху тепла з мережі немає)
      if (heat && ds.hasResource(unit.id, 'HEAT')) {
        const own = (m: number) => (recovery ? v('HEAT_RECOVERY', m) : null);
        const bought = (m: number) => v('HEAT', m);
        series(
          'own_generation_heat',
          unit.id,
          recovery?.id ?? null,
          year,
          (m) => ownGenerationShare(bought(m), own(m)),
          ownGenerationShare(sumYear(bought), sumYear(own)),
        );
      }

      // Питомі викиди CO2, кг / тис. грн продукції
      const kg = (m: number) => {
        const t = co2Of(unit.id, year, m);
        return t == null ? null : t * 1000;
      };
      series('co2_per_product', unit.id, null, year, (m) => ratio(kg(m), prod(m)), ratio(sumYear(kg), sumYear(prod)));
    }
  }

  return { results, co2 };
}

const scale = (v: Num) => (v == null ? null : v * HEAT_DD_SCALE);
