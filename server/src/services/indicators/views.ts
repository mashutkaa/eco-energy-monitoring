/**
 * Дані для вкладок сторінки «Індикатори»: збережені результати з IndicatorResult, вихідні обсяги,
 * дні й температури з бази та сервісні повідомлення, побудовані з цих даних.
 */
import type { IndicatorResult } from '@prisma/client';
import { prisma } from '../../prisma.js';
import { notFound } from '../../lib/http.js';
import { HEAT_DD_SCALE } from './compute.js';
import { calendarDays, type Dataset } from './dataset.js';
import { absoluteMax, known, type Num } from './formulas.js';
import { loadDataset } from './load.js';

export interface Message {
  level: 'info' | 'warn';
  text: string;
}

export const MONTHS_UK = ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень'];
const MONTHS_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const fmt = (v: number, digits = 1) => v.toLocaleString('uk-UA', { minimumFractionDigits: 0, maximumFractionDigits: digits });
const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};

/** «травень-вересень», «березень, листопад»: послідовні місяці стискаються в діапазони. */
export function monthList(months: number[]): string {
  const parts: string[] = [];
  let i = 0;
  while (i < months.length) {
    let j = i;
    while (j + 1 < months.length && months[j + 1] === months[j] + 1) j++;
    const a = MONTHS_UK[months[i] - 1];
    const b = MONTHS_UK[months[j] - 1];
    parts.push(j === i ? a : j === i + 1 ? `${a}, ${b}` : `${a}-${b}`);
    i = j + 1;
  }
  return parts.join(', ');
}

const val = (r: IndicatorResult | undefined): Num => (r?.value == null ? null : Number(r.value));
const extraOf = <T>(r: IndicatorResult | undefined) => (r?.extra ?? {}) as T;
const HEATING_CODES = ['HEAT', 'HEAT_RECOVERY'];

function unitOrThrow(ds: Dataset, unitId: number) {
  const unit = ds.unit(unitId);
  if (!unit) throw notFound('Структурну одиницю');
  return unit;
}

/** Збережені результати як функція (код, ресурс, рік, місяць) → запис. */
async function resultsFor(unitIds: number[], codes: string[], years?: number[]) {
  const rows = await prisma.indicatorResult.findMany({
    where: { unitId: { in: unitIds }, code: { in: codes }, ...(years ? { year: { in: years } } : {}) },
  });
  const map = new Map(rows.map((r) => [`${r.code}|${r.unitId}|${r.resourceId}|${r.year}|${r.month}`, r]));
  return (code: string, unitId: number, resourceId: number | null, year: number, month: number | null) =>
    map.get(`${code}|${unitId}|${resourceId}|${year}|${month}`);
}

/* ---------------- 1. Середньодобове споживання ---------------- */

export type CellStatus = 'ok' | 'zero' | 'no_days' | 'no_data' | 'inactive';

export interface DailyCell {
  volume: Num;
  days: Num;
  daily: Num;
  status: CellStatus;
}

export interface DailySummary {
  year: number;
  avg: Num;
  months: number;
  min: { value: number; month: number } | null;
  max: { value: number; month: number } | null;
  unevenness: Num;
  divisorMonth: number | null;
  partial: boolean;
}

export async function dailyView(unitId: number, resourceId: number | undefined, year: number) {
  const ds = await loadDataset();
  const unit = unitOrThrow(ds, unitId);
  const isLeaf = ds.isLeaf(unitId);
  // Обсяги виробництва - не енергоресурс, середньодобове для них не показується
  const resources = ds.resourcesOf(unitId).filter((r) => r.kind !== 'PRODUCTION');
  const resource = resources.find((r) => r.id === resourceId) ?? resources.find((r) => r.code === 'ELECTRICITY') ?? resources[0];
  const base = {
    unit: { id: unit.id, name: unit.name, isLeaf },
    resources: resources.map((r) => ({ id: r.id, code: r.code, name: r.name, unit: r.unit })),
  };
  if (!resource) return { ...base, resource: null, rows: [], summary: [], messages: [] as Message[] };

  const get = await resultsFor([unitId], ['daily_avg', 'year_avg', 'min_daily', 'max_daily', 'unevenness']);
  const active = ds.activeFromOf(unitId, resource.id);
  const rows = ds.years.map((y) => ({
    year: y,
    months: Array.from({ length: 12 }, (_, i): DailyCell => {
      const m = i + 1;
      const volume = ds.volume(unitId, resource.id, y, m);
      const days = ds.workingDays(unitId, y, m);
      const daily = val(get('daily_avg', unitId, resource.id, y, m));
      let status: CellStatus = 'ok';
      if (daily == null) {
        if (active && (y < active.year || (y === active.year && m < active.month))) status = 'inactive';
        else if (days === 0) status = 'no_days';
        else status = 'no_data';
      } else if (daily === 0) status = 'zero';
      return { volume, days, daily, status };
    }),
  }));

  const summary: DailySummary[] = ds.years.map((y) => {
    const min = get('min_daily', unitId, resource.id, y, null);
    const max = get('max_daily', unitId, resource.id, y, null);
    const un = get('unevenness', unitId, resource.id, y, null);
    const avg = get('year_avg', unitId, resource.id, y, null);
    const minMonth = extraOf<{ month: number | null }>(min).month;
    const maxMonth = extraOf<{ month: number | null }>(max).month;
    return {
      year: y,
      avg: val(avg),
      months: extraOf<{ months?: number }>(avg).months ?? 0,
      min: val(min) != null && minMonth ? { value: val(min)!, month: minMonth } : null,
      max: val(max) != null && maxMonth ? { value: val(max)!, month: maxMonth } : null,
      unevenness: val(un),
      divisorMonth: extraOf<{ divisorMonth?: number | null }>(un).divisorMonth ?? null,
      partial: Boolean(extraOf<{ partial?: boolean }>(un).partial),
    };
  });

  // Сервісні повідомлення: спершу обраний рік, потім весь період
  const messages: Message[] = [];
  const row = rows.find((r) => r.year === year);
  const sum = summary.find((s) => s.year === year);
  const perDay = `${resource.unit}/добу`;
  if (row && sum) {
    const months = (status: CellStatus) => row.months.map((c, i) => (c.status === status ? i + 1 : 0)).filter(Boolean);

    if (isLeaf) {
      for (const m of months('no_days')) {
        messages.push({
          level: 'warn',
          text: `${cap(MONTHS_UK[m - 1])} ${year}: «${unit.name}» не працював (0 відпрацьованих днів). Місяць не враховано в середньорічному значенні.`,
        });
      }
    } else {
      for (let m = 1; m <= 12; m++) {
        const stopped = ds.stoppedLeaves(unitId, year, m).filter((l) => ds.resourcesOf(l).some((r) => r.id === resource.id));
        for (const l of stopped) {
          messages.push({
            level: 'warn',
            text: `${cap(MONTHS_UK[m - 1])} ${year}: «${ds.unit(l)!.name}» не працював (0 відпрацьованих днів). Обсяг за місяць підсумовано по інших підрозділах.`,
          });
        }
      }
    }
    const noData = months('no_data');
    if (noData.length) {
      messages.push({ level: 'warn', text: `${cap(monthList(noData))} ${year}: немає даних. Місяці не враховано в середньорічному значенні.` });
    }
    const inactive = months('inactive');
    if (inactive.length && active) {
      messages.push({
        level: 'info',
        text: `${resource.name}: облік з ${MONTHS_GEN[active.month - 1]} ${active.year} року, за ${monthList(inactive)} ${year} даних немає.`,
      });
    }
    const zero = months('zero');
    if (zero.length) {
      const why = HEATING_CODES.includes(resource.code ?? '') ? ' (поза опалювальним сезоном)' : '';
      messages.push({
        level: 'info',
        text: `${resource.name}: ${monthList(zero)} без споживання${why}. Середньорічне значення розраховано за ${sum.months} ${plural(sum.months, 'місяць', 'місяці', 'місяців')}.`,
      });
    } else if (sum.months > 0 && sum.months < 12) {
      messages.push({ level: 'info', text: `${year}: середньорічне значення розраховано за ${sum.months} ${plural(sum.months, 'місяць', 'місяці', 'місяців')}.` });
    }
    if (sum.partial && sum.divisorMonth) {
      messages.push({
        level: 'info',
        text: `${year}: коефіцієнт нерівномірності розраховано відносно найменшого відомого значення (${MONTHS_UK[sum.divisorMonth - 1]}).`,
      });
    }
  }

  const first = ds.years[0];
  const last = ds.years[ds.years.length - 1];
  const gaps = rows.flatMap((r) => r.months.map((c, i) => ({ year: r.year, month: i + 1, c })).filter((x) => x.c.status === 'no_days' || x.c.status === 'no_data'));
  if (gaps.length) {
    const byYear = new Map<number, number[]>();
    for (const g of gaps) byYear.set(g.year, [...(byYear.get(g.year) ?? []), g.month]);
    const list = [...byYear].map(([y, ms]) => `${monthList(ms)} ${y}`).join('; ');
    messages.push({ level: 'info', text: `Місяці без значень (перерви в роботі або немає даних) за ${first}-${last} роки: ${list}.` });
  }
  const abs = absoluteMax(summary.map((s) => ({ year: s.year, max: s.max })));
  if (abs) {
    messages.push({
      level: 'info',
      text: `Максимальне середньодобове споживання за ${first}-${last} роки: ${MONTHS_UK[abs.month - 1]} ${abs.year}, ${fmt(abs.value, abs.value >= 100 ? 1 : 2)} ${perDay}.`,
    });
  }

  return { ...base, resource: { id: resource.id, code: resource.code, name: resource.name, unit: resource.unit }, rows, summary, messages };
}

/* ---------------- Загальний формат рядка таблиці індикаторів ---------------- */

export interface IndicatorRow {
  key: string;
  label: string;
  unit: string;
  months: Num[];
  total: Num;
  /** Що означає «За рік»: сума, середнє або відношення річних сум */
  totalKind: 'sum' | 'avg' | 'ratio';
  digits: number;
}

const avgKnown = (vals: Num[]) => {
  const k = vals.filter(known);
  return k.length ? k.reduce((a, b) => a + b, 0) / k.length : null;
};

/* ---------------- 2. Будівлі ---------------- */

export async function buildingsView(unitId: number, year: number) {
  const ds = await loadDataset();
  const unit = unitOrThrow(ds, unitId);
  const buildings = ds.leavesOf(unitId).map((id) => ds.unit(id)!).filter((u) => u.heatedArea || u.litArea);
  const get = await resultsFor(
    buildings.map((b) => b.id),
    ['degree_days', 'specific_heat', 'specific_heat_dd', 'specific_el', 'water_per_person'],
    [year],
  );
  const heat = ds.resource('HEAT');
  const el = ds.resource('ELECTRICITY');
  const water = ds.resource('COLD_WATER');
  const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

  const stored = (key: string, label: string, u: string, digits: number, totalKind: IndicatorRow['totalKind'], unitIdB: number, resourceId: number | null): IndicatorRow => ({
    key,
    label,
    unit: u,
    months: MONTHS.map((m) => val(get(key, unitIdB, resourceId, year, m))),
    total: val(get(key, unitIdB, resourceId, year, null)),
    totalKind,
    digits,
  });

  const items = buildings.map((b) => {
    const outdoor = MONTHS.map((m) => ds.outdoorTemp(year, m));
    const rows: IndicatorRow[] = [{ key: 'outdoor', label: 'Температура довкілля', unit: '°C', months: outdoor, total: avgKnown(outdoor), totalKind: 'avg', digits: 1 }];
    if (b.heatedArea) {
      const indoor = MONTHS.map((m) => ds.indoorTemp(b.id, year, m));
      rows.push({ key: 'indoor', label: 'Температура в приміщенні', unit: '°C', months: indoor, total: avgKnown(indoor), totalKind: 'avg', digits: 1 });
      rows.push(stored('degree_days', 'Градусо-дні', 'ГД', 0, 'sum', b.id, null));
      if (heat && ds.hasResource(b.id, 'HEAT')) {
        const vol = MONTHS.map((m) => ds.volume(b.id, heat.id, year, m));
        rows.push({ key: 'heat', label: 'Теплова енергія', unit: 'Гкал', months: vol, total: sumOrNull(vol), totalKind: 'sum', digits: 2 });
        rows.push(stored('specific_heat', 'Тепло на м² опалювальної площі', 'Гкал/м²', 4, 'ratio', b.id, heat.id));
        rows.push(stored('specific_heat_dd', 'Тепло на м² на градусо-день', 'ккал/(м²·ГД)', 1, 'ratio', b.id, heat.id));
      }
    }
    if (b.litArea && el && ds.hasResource(b.id, 'ELECTRICITY')) {
      rows.push(stored('specific_el', 'Електроенергія на м² освітлювальної площі', 'кВт·год/м²', 2, 'ratio', b.id, el.id));
    }
    if (b.staffCount && water && ds.hasResource(b.id, 'COLD_WATER')) {
      rows.push(stored('water_per_person', 'Холодна вода на одного працівника', 'м³/люд.', 2, 'ratio', b.id, water.id));
    }
    return {
      unit: { id: b.id, name: b.name, heatedArea: b.heatedArea, litArea: b.litArea, staffCount: b.staffCount, calendarDays: MONTHS.map((m) => calendarDays(year, m)) },
      rows,
    };
  });

  const messages: Message[] = [
    { level: 'info', text: 'Кондиціювання на підприємстві не використовується, індикатор для кондиціювання не розраховується.' },
  ];
  for (const b of buildings.filter((x) => !x.heatedArea)) {
    messages.push({
      level: 'info',
      text: `«${b.name}»: опалювальної площі немає (тепло з мережі не купується), питоме теплоспоживання не розраховується.`,
    });
  }
  if (!buildings.length) {
    messages.push({ level: 'warn', text: `«${unit.name}»: площі не задано, питоме енергоспоживання не розраховується. Площі вносяться на вкладці «Вхідні дані».` });
  }
  return { unit: { id: unit.id, name: unit.name }, year, buildings: items, messages, heatDdScale: HEAT_DD_SCALE };
}

const sumOrNull = (vals: Num[]) => {
  const k = vals.filter(known);
  return k.length ? k.reduce((a, b) => a + b, 0) : null;
};

/* ---------------- 3. Підприємство ---------------- */

export interface StatItem {
  key: string;
  label: string;
  unit: string;
  value: Num;
  previous: Num;
  /** pp - зміна в процентних пунктах, pct - у відсотках */
  delta: 'pp' | 'pct';
  digits: number;
}

export async function enterpriseView(unitId: number, year: number) {
  const ds = await loadDataset();
  const unit = unitOrThrow(ds, unitId);
  const available = ds.units.filter((u) => ds.hasResource(u.id, 'PRODUCTION')).map((u) => ({ id: u.id, name: u.name }));
  if (!available.some((u) => u.id === unitId)) {
    return {
      unit: { id: unit.id, name: unit.name },
      year,
      available,
      stats: [] as StatItem[],
      rows: [] as IndicatorRow[],
      messages: [
        {
          level: 'info',
          text: `Індикатори підприємства розраховуються для одиниць з обсягами виробництва продукції: ${available.map((u) => `«${u.name}»`).join(', ')}.`,
        },
      ] as Message[],
    };
  }

  const get = await resultsFor([unitId], ['energy_intensity', 'energy_cost_share', 'own_generation_el', 'own_generation_heat', 'co2', 'co2_per_product'], [year, year - 1]);
  const el = ds.resource('ELECTRICITY');
  const gas = ds.resource('GAS');
  const solar = ds.resource('SOLAR');
  const recovery = ds.resource('HEAT_RECOVERY');
  const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
  const row = (key: string, resourceId: number | null, label: string, u: string, digits: number): IndicatorRow | null => {
    const months = MONTHS.map((m) => val(get(key, unitId, resourceId, year, m)));
    const total = val(get(key, unitId, resourceId, year, null));
    if (total == null && months.every((v) => v == null)) return null;
    return { key: resourceId ? `${key}_${resourceId}` : key, label, unit: u, months, total, totalKind: key === 'co2' ? 'sum' : 'ratio', digits };
  };

  const rows = [
    row('energy_intensity', null, 'Питома енергоємність продукції', 'кВт·год/тис. грн', 1),
    el ? row('energy_intensity', el.id, 'Електроенергія на одиницю продукції', 'кВт·год/тис. грн', 1) : null,
    gas ? row('energy_intensity', gas.id, 'Природний газ на одиницю продукції', 'м³/тис. грн', 2) : null,
    row('energy_cost_share', null, 'Енергетична складова у витратах', '%', 1),
    row('own_generation_el', solar?.id ?? null, 'Власна генерація електроенергії', '%', 1),
    row('own_generation_heat', recovery?.id ?? null, 'Власна генерація тепла', '%', 1),
    row('co2', null, 'Викиди CO2', 'т', 2),
    row('co2_per_product', null, 'Питомі викиди CO2', 'кг/тис. грн', 2),
  ].filter((r): r is IndicatorRow => r != null);

  const stat = (key: string, resourceId: number | null, label: string, u: string, delta: StatItem['delta'], digits: number): StatItem => ({
    key,
    label,
    unit: u,
    value: val(get(key, unitId, resourceId, year, null)),
    previous: val(get(key, unitId, resourceId, year - 1, null)),
    delta,
    digits,
  });
  const stats = [
    stat('energy_intensity', null, 'Енергоємність продукції', 'кВт·год/тис. грн', 'pct', 1),
    stat('energy_cost_share', null, 'Енергія у витратах', '%', 'pp', 1),
    stat('own_generation_el', solar?.id ?? null, 'Власна генерація електроенергії', '%', 'pp', 1),
    stat('co2', null, 'Викиди CO2', 'т', 'pct', 1),
  ];

  // Сервісні повідомлення про власну генерацію - з дат перших записів
  const messages: Message[] = [];
  const firstRecord = (resourceId: number) => {
    for (const y of ds.years) for (const m of MONTHS) if (ds.volume(unitId, resourceId, y, m) != null) return { year: y, month: m };
    return null;
  };
  const parts: string[] = [];
  const s = solar && ds.hasResource(unitId, 'SOLAR') ? firstRecord(solar.id) : null;
  const h = recovery && ds.hasResource(unitId, 'HEAT_RECOVERY') ? firstRecord(recovery.id) : null;
  if (s) parts.push(`електроенергії з ${MONTHS_GEN[s.month - 1]} ${s.year} року («${solar!.name}»)`);
  if (h) parts.push(`тепла з ${MONTHS_GEN[h.month - 1]} ${h.year} року («${recovery!.name}»)`);
  if (parts.length) messages.push({ level: 'info', text: `Власна генерація ${parts.join(', ')}.` });
  if (s && year < s.year) messages.push({ level: 'info', text: `У ${year} році власної генерації ще не було: частка власної генерації 0 %.` });
  if (h && !ds.hasResource(unitId, 'HEAT')) {
    messages.push({
      level: 'info',
      text: `«${unit.name}» не купує тепло з мережі, тому частку власної генерації тепла показано для одиниць, що його купують: ${available
        .filter((u) => ds.hasResource(u.id, 'HEAT'))
        .map((u) => (u.id === ds.root.id ? 'усе підприємство' : `«${u.name}»`))
        .join(', ')}.`,
    });
  }
  const missingExpenses = MONTHS.filter((m) => ds.expenses(unitId, year, m) == null);
  if (missingExpenses.length) {
    messages.push({ level: 'warn', text: `${cap(monthList(missingExpenses))} ${year}: немає загальних витрат, енергетичну складову за ці місяці не розраховано.` });
  }

  return { unit: { id: unit.id, name: unit.name }, year, available, stats, rows, messages };
}
