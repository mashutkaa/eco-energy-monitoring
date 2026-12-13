/**
 * ЛР3: дані для графіків. Чисті функції над Dataset (той самий набір даних, що й для індикаторів ЛР2),
 * без Prisma. Кожна функція повертає ряди для графіка, таблицю значень під ним і сервісні повідомлення.
 *
 * Правило методички (с. 29): місяці з нульовим споживанням і місяці без даних на графіку - розриви,
 * тому в рядах вони null. У таблиці під графіком нуль лишається нулем, порожня клітинка - немає даних.
 */
import { ENERGY_COST_CODES } from './indicators/compute.js';
import { calendarDays, type Dataset, type DResource } from './indicators/dataset.js';
import { known, monthlyDegreeDays, sumKnown, yearStats, type Num } from './indicators/formulas.js';

export const CHART_TYPES = [
  'CONSUMPTION_MONTHLY',
  'CONSUMPTION_YEARLY',
  'CONSUMPTION_BY_UNIT',
  'ENERGY_WEATHER',
  'COSTS_BY_RESOURCE',
  'COSTS_BY_UNIT',
  'ENERGY_BALANCE',
] as const;
export type ChartType = (typeof CHART_TYPES)[number];

export interface ChartParams {
  unitId: number;
  /** Конкретний ресурс; 'all' - усі ресурси; 'energy' - усі енергоресурси */
  resourceId?: number | 'all' | 'energy';
  from?: number;
  to?: number;
  year?: number;
  /** Енергобаланс: розріз і одиниці */
  by?: 'unit' | 'resource';
  units?: 'natural' | 'cost';
  /** Енергоспоживання і погода: третя лінія з обсягами виробництва */
  production?: boolean;
}

export interface Message {
  level: 'info' | 'warn';
  text: string;
}

export interface ChartSeries {
  key: string;
  name: string;
  type: 'line' | 'bar';
  data: Num[];
  /** Номер осі Y (0 - ліва, 1 і 2 - праві) */
  yAxis: number;
  /** Позначити мінімум і максимум ряду (markPoint) */
  marks?: boolean;
}

export interface TableRow {
  key: string;
  label: string;
  cells: Num[];
  /** Остання колонка: середнє за рік, сума або частка */
  extra?: Num;
}

export interface ChartData {
  type: ChartType;
  kind: 'line' | 'bar' | 'pie';
  title: string;
  categories: string[];
  axes: { name: string; unit: string; digits: number }[];
  series: ChartSeries[];
  /** Для кругової діаграми: частки секторів, % (у сумі 100) */
  shares?: Num[];
  table: { head: string; columns: string[]; extraLabel?: string; unit: string; digits: number; rows: TableRow[] };
  messages: Message[];
  params: ChartParams;
  /** Ресурси, які обліковує обрана одиниця (для перемикача «Ресурс») */
  resources?: { id: number; name: string; unit: string; kind: string }[];
}

export const MONTHS_SHORT = ['Січ', 'Лют', 'Бер', 'Кві', 'Тра', 'Чер', 'Лип', 'Сер', 'Вер', 'Жов', 'Лис', 'Гру'];

/** Назва ресурсу в середині речення: лише перша літера мала («виробництво електроенергії (СЕС)»). */
const lower = (s: string) => s.charAt(0).toLocaleLowerCase('uk') + s.slice(1);
const MONTHS_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const MONTHS_UK = ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень'];
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/* ---------------- Чисті допоміжні функції (покриті тестами) ---------------- */

/** Нулі й відсутні значення на графіку - розриви. */
export const gap = (v: Num): Num => (v == null || v === 0 ? null : v);

/** Середнє ненульових відомих значень (як середньорічне в ЛР2). */
export const avgNonZero = (values: Num[]): Num => yearStats(values).avg;

/** Частки секторів, %; сума відомих часток дорівнює 100. Нулі й порожні сектори - null. */
export function shares(values: Num[]): Num[] {
  const total = values.reduce<number>((s, v) => s + (v != null && v > 0 ? v : 0), 0);
  if (total <= 0) return values.map(() => null);
  return values.map((v) => (v != null && v > 0 ? (v / total) * 100 : null));
}

/**
 * Пари сусідніх місяців, де споживання змінилось у протилежний бік до градусо-днів
 * (у сезон, коли обидва значення відомі й ненульові). Приклад методички: «грудень-січень».
 */
export function weatherAnomalies(consumption: Num[], degreeDays: Num[]): { from: number; to: number; dc: number; dd: number }[] {
  const out: { from: number; to: number; dc: number; dd: number }[] = [];
  for (let i = 1; i < consumption.length; i++) {
    const [c0, c1, d0, d1] = [consumption[i - 1], consumption[i], degreeDays[i - 1], degreeDays[i]];
    if (!c0 || !c1 || !d0 || !d1) continue;
    const dc = c1 - c0;
    const dd = d1 - d0;
    if (dc !== 0 && dd !== 0 && Math.sign(dc) !== Math.sign(dd)) out.push({ from: i - 1, to: i, dc, dd });
  }
  return out;
}

/** «травень-вересень», «березень, листопад»: послідовні номери стискаються в діапазони. */
function monthRanges(months: number[], names = MONTHS_UK): string {
  const parts: string[] = [];
  let i = 0;
  while (i < months.length) {
    let j = i;
    while (j + 1 < months.length && months[j + 1] === months[j] + 1) j++;
    parts.push(j === i ? names[months[i] - 1] : `${names[months[i] - 1]}-${names[months[j] - 1]}`);
    i = j + 1;
  }
  return parts.join(', ');
}

const fmt = (v: number, digits = 1) => v.toLocaleString('uk-UA', { minimumFractionDigits: 0, maximumFractionDigits: digits });
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const yearsLabel = (from: number, to: number) => (from === to ? `${from}` : `${from}-${to}`);

/* ---------------- Вибір одиниць, ресурсів і років ---------------- */

function context(ds: Dataset, p: ChartParams) {
  const unit = ds.unit(p.unitId) ?? ds.root;
  const first = ds.years[0];
  const last = ds.years[ds.years.length - 1];
  const from = Math.max(first, Math.min(p.from ?? first, last));
  const to = Math.min(last, Math.max(p.to ?? last, from));
  const year = p.year && ds.years.includes(p.year) ? p.year : last;
  const unitName = unit.parentId == null ? 'підприємство' : unit.name;
  return { unit, from, to, year, years: range(from, to), unitName };
}

/** Ресурси, які обліковує одиниця (без обсягів виробництва). */
const consumed = (ds: Dataset, unitId: number) => ds.resourcesOf(unitId).filter((r) => r.kind !== 'PRODUCTION');
const energyResources = (ds: Dataset, unitId: number) =>
  consumed(ds, unitId).filter((r) => ENERGY_COST_CODES.includes(r.code ?? '') || r.kind === 'GENERATION');

function pickResource(ds: Dataset, unitId: number, id: ChartParams['resourceId']): DResource | undefined {
  const list = consumed(ds, unitId);
  return list.find((r) => r.id === id) ?? list.find((r) => r.code === 'ELECTRICITY') ?? list[0];
}

/** Листові підрозділи гілки, що обліковують ресурс. */
const leavesWith = (ds: Dataset, unitId: number, resourceId: number) =>
  ds.leavesOf(unitId).filter((l) => ds.resourcesOf(l).some((r) => r.id === resourceId));

const yearSum = (ds: Dataset, unitId: number, resourceId: number, year: number) =>
  sumKnown(MONTHS.map((m) => ds.volume(unitId, resourceId, year, m)));

/** Витрати за рік; null, якщо є місяць з обсягом, але без тарифу. */
function yearCost(ds: Dataset, unitId: number, resourceId: number, year: number, noTariff: Map<string, number[]>, label: string): Num {
  let sum: Num = null;
  for (const m of MONTHS) {
    const v = ds.volume(unitId, resourceId, year, m);
    if (v == null) continue;
    const c = ds.cost(unitId, resourceId, year, m);
    if (c == null) {
      const key = `${label}|${year}`;
      noTariff.set(key, [...(noTariff.get(key) ?? []), m]);
      return null;
    }
    sum = (sum ?? 0) + c;
  }
  return sum;
}

function noTariffMessages(noTariff: Map<string, number[]>): Message[] {
  return [...noTariff].map(([key, months]) => {
    const [label, year] = key.split('|');
    return { level: 'warn', text: `Немає тарифу: ${label}, ${monthRanges(months)} ${year}. Витрати за ${year} рік на графіку пропущено.` };
  });
}

/** Середній тариф за рік: витрати / обсяг (зважений за обсягом), грн за одиницю. */
function avgTariff(ds: Dataset, unitId: number, r: DResource, year: number): Num {
  let cost = 0;
  let vol = 0;
  for (const m of MONTHS) {
    const v = ds.volume(unitId, r.id, year, m);
    const p = ds.tariff(r.id, year, m);
    if (v == null || p == null || v === 0) continue;
    cost += v * p;
    vol += v;
  }
  if (vol > 0) return cost / vol;
  const prices = MONTHS.map((m) => ds.tariff(r.id, year, m)).filter(known);
  return prices.length ? prices.reduce((a, b) => a + b, 0) / prices.length : null;
}

const digitsFor = (values: Num[]) => {
  const max = Math.max(0, ...values.map((v) => Math.abs(v ?? 0)));
  return max >= 1000 ? 0 : max >= 100 ? 1 : max >= 1 ? 2 : 3;
};

/* ---------------- 3.1 Обсяги споживання ---------------- */

export function consumptionMonthly(ds: Dataset, p: ChartParams): ChartData {
  const { unit, from, to, years, unitName } = context(ds, p);
  const r = pickResource(ds, unit.id, p.resourceId);
  const messages: Message[] = [];
  const rows: TableRow[] = [];
  const series: ChartSeries[] = [];
  const zeroMonths = new Set<number>();
  const missing: string[] = [];
  if (r) {
    for (const y of years) {
      const raw = MONTHS.map((m) => ds.volume(unit.id, r.id, y, m));
      raw.forEach((v, i) => v === 0 && zeroMonths.add(i + 1));
      const active = ds.activeFromOf(unit.id, r.id);
      const miss = MONTHS.filter((m, i) => raw[i] == null && !(active && (y < active.year || (y === active.year && m < active.month))));
      if (miss.length && miss.length < 12) missing.push(`${monthRanges(miss)} ${y}`);
      if (raw.every((v) => v == null)) continue;
      series.push({ key: String(y), name: String(y), type: 'line', data: raw.map(gap), yAxis: 0, marks: true });
      rows.push({ key: String(y), label: String(y), cells: raw, extra: avgNonZero(raw) });
    }
    if (zeroMonths.size) {
      const season = ['HEAT', 'HEAT_RECOVERY'].includes(r.code ?? '') ? ' (поза опалювальним сезоном)' : '';
      messages.push({ level: 'info', text: `Нульове споживання${season}: ${monthRanges([...zeroMonths].sort((a, b) => a - b))}. На графіку - розриви, у середньому за рік ці місяці не враховано.` });
    }
    if (missing.length) messages.push({ level: 'warn', text: `Немає даних (перерва в роботі): ${missing.join('; ')}. На графіку - розрив.` });
    const active = ds.activeFromOf(unit.id, r.id);
    if (active && active.year >= from) messages.push({ level: 'info', text: `${r.name}: облік з ${MONTHS_GEN[active.month - 1]} ${active.year} року.` });
  }
  const all = rows.flatMap((x) => x.cells);
  const digits = digitsFor(all);
  return {
    type: 'CONSUMPTION_MONTHLY',
    kind: 'line',
    title: r ? `Обсяги споживання: ${lower(r.name)}, ${unitName}, ${yearsLabel(from, to)}` : 'Обсяги споживання',
    categories: MONTHS_SHORT,
    axes: [{ name: r?.name ?? '', unit: r?.unit ?? '', digits }],
    series,
    table: { head: 'Рік', columns: MONTHS_SHORT, extraLabel: 'Середнє за рік', unit: r?.unit ?? '', digits, rows },
    messages,
    params: { unitId: unit.id, resourceId: r?.id, from, to },
  };
}

export function consumptionYearly(ds: Dataset, p: ChartParams): ChartData {
  const { unit, from, to, years, unitName } = context(ds, p);
  const messages: Message[] = [];
  const cats = years.map(String);
  if (p.resourceId === 'all') {
    // Різні ресурси мають різні одиниці: на одному графіку - в МВт·год через коефіцієнт переведення
    const list = consumed(ds, unit.id);
    const withKwh = list.filter((r) => r.kwh != null);
    const without = list.filter((r) => r.kwh == null);
    const rows = withKwh.map((r) => ({
      key: String(r.id),
      label: r.name,
      cells: years.map((y) => {
        const v = yearSum(ds, unit.id, r.id, y);
        return v == null ? null : (v * r.kwh!) / 1000;
      }),
    }));
    if (without.length) {
      messages.push({ level: 'info', text: `Без коефіцієнта переведення в кВт·год, тому не показано: ${without.map((r) => lower(r.name)).join(', ')}.` });
    }
    const digits = digitsFor(rows.flatMap((r) => r.cells));
    return {
      type: 'CONSUMPTION_YEARLY',
      kind: 'bar',
      title: `Обсяги споживання енергоресурсів по роках, ${unitName}, ${yearsLabel(from, to)}, МВт·год`,
      categories: cats,
      axes: [{ name: 'Енергія', unit: 'МВт·год', digits }],
      series: rows.map((r) => ({ key: r.key, name: r.label, type: 'bar', data: r.cells.map(gap), yAxis: 0 })),
      table: { head: 'Ресурс', columns: cats, extraLabel: 'Разом', unit: 'МВт·год', digits, rows: rows.map((r) => ({ ...r, extra: sumKnown(r.cells) })) },
      messages,
      params: { unitId: unit.id, resourceId: 'all', from, to },
    };
  }
  const r = pickResource(ds, unit.id, p.resourceId);
  const cells = r ? years.map((y) => yearSum(ds, unit.id, r.id, y)) : [];
  const digits = digitsFor(cells);
  return {
    type: 'CONSUMPTION_YEARLY',
    kind: 'bar',
    title: r ? `Обсяги споживання по роках: ${lower(r.name)}, ${unitName}, ${yearsLabel(from, to)}` : 'Обсяги споживання по роках',
    categories: cats,
    axes: [{ name: r?.name ?? '', unit: r?.unit ?? '', digits }],
    series: r ? [{ key: String(r.id), name: r.name, type: 'bar', data: cells.map(gap), yAxis: 0 }] : [],
    table: { head: 'Ресурс', columns: cats, extraLabel: 'Разом', unit: r?.unit ?? '', digits, rows: r ? [{ key: String(r.id), label: r.name, cells, extra: sumKnown(cells) }] : [] },
    messages,
    params: { unitId: unit.id, resourceId: r?.id, from, to },
  };
}

export function consumptionByUnit(ds: Dataset, p: ChartParams): ChartData {
  const { unit, year, unitName } = context(ds, p);
  const r = pickResource(ds, unit.id, p.resourceId);
  const leaves = r ? leavesWith(ds, unit.id, r.id) : [];
  const rows: TableRow[] = leaves.map((l) => {
    const cells = MONTHS.map((m) => ds.volume(l, r!.id, year, m));
    return { key: String(l), label: ds.unit(l)!.name, cells, extra: sumKnown(cells) };
  });
  const messages: Message[] = [];
  for (const row of rows) {
    const stopped = MONTHS.filter((m) => ds.workingDays(Number(row.key), year, m) === 0);
    if (stopped.length) messages.push({ level: 'warn', text: `«${row.label}» не працював: ${monthRanges(stopped)} ${year}. На графіку - розрив.` });
  }
  const digits = digitsFor(rows.flatMap((x) => x.cells));
  return {
    type: 'CONSUMPTION_BY_UNIT',
    kind: 'line',
    title: r ? `Обсяги споживання по підрозділах: ${lower(r.name)}, ${unitName}, ${year}` : 'Обсяги споживання по підрозділах',
    categories: MONTHS_SHORT,
    axes: [{ name: r?.name ?? '', unit: r?.unit ?? '', digits }],
    series: rows.map((x) => ({ key: x.key, name: x.label, type: 'line', data: x.cells.map(gap), yAxis: 0, marks: false })),
    table: { head: 'Підрозділ', columns: MONTHS_SHORT, extraLabel: 'Разом', unit: r?.unit ?? '', digits, rows },
    messages,
    params: { unitId: unit.id, resourceId: r?.id, year },
  };
}

/* ---------------- 3.2 Енергоспоживання і погода ---------------- */

export function energyWeather(ds: Dataset, p: ChartParams): ChartData {
  const { unit, from, to, years, unitName } = context(ds, p);
  // Тепло для будівель з опалювальною площею, газ - для цеху без тепла з мережі
  const r = ds.hasResource(unit.id, 'HEAT') ? ds.resource('HEAT') : ds.hasResource(unit.id, 'GAS') ? ds.resource('GAS') : undefined;
  const prod = ds.resource('PRODUCTION');
  const points = years.flatMap((y) => MONTHS.map((m) => ({ y, m })));
  const cats = points.map(({ y, m }) => (years.length > 1 ? `${MONTHS_SHORT[m - 1]} ${y}` : MONTHS_SHORT[m - 1]));
  const vol = points.map(({ y, m }) => (r ? ds.volume(unit.id, r.id, y, m) : null));
  const dd = points.map(({ y, m }) => monthlyDegreeDays(ds.outdoorTemp(y, m), calendarDays(y, m)));
  const withProd = Boolean(p.production && prod && ds.hasResource(unit.id, 'PRODUCTION'));
  const pr = points.map(({ y, m }) => (withProd ? ds.volume(unit.id, prod!.id, y, m) : null));

  const series: ChartSeries[] = [];
  const rows: TableRow[] = [];
  const vd = digitsFor(vol);
  if (r) {
    series.push({ key: 'resource', name: r.name, type: 'line', data: vol.map(gap), yAxis: 0 });
    rows.push({ key: 'resource', label: `${r.name}, ${r.unit}`, cells: vol });
  }
  series.push({ key: 'dd', name: 'Градусо-дні', type: 'line', data: dd.map(gap), yAxis: 1 });
  rows.push({ key: 'dd', label: 'Градусо-дні, ГД', cells: dd });
  const axes = [
    { name: r?.name ?? '', unit: r?.unit ?? '', digits: vd },
    { name: 'Градусо-дні', unit: 'ГД', digits: 0 },
  ];
  if (withProd) {
    series.push({ key: 'production', name: prod!.name, type: 'line', data: pr.map(gap), yAxis: 2 });
    rows.push({ key: 'production', label: `${prod!.name}, ${prod!.unit}`, cells: pr });
    axes.push({ name: 'Продукція', unit: prod!.unit, digits: 0 });
  }

  const messages: Message[] = [
    { level: 'info', text: 'Градусо-дні: Д = max(0; 15,5 - Tср) × днів у місяці за середньомісячною температурою (як у ЛР2).' },
  ];
  if (!r) messages.push({ level: 'warn', text: `«${unit.name}» не обліковує ні тепла, ні газу: графік енергоспоживання і погоди не будується.` });
  const anomalies = weatherAnomalies(vol, dd);
  if (r && anomalies.length) {
    const label = (i: number) => (years.length > 1 ? `${MONTHS_UK[points[i].m - 1]} ${points[i].y}` : MONTHS_UK[points[i].m - 1]);
    const list = anomalies.map((a) => `${label(a.from)} - ${label(a.to)} (градусо-дні ${a.dd > 0 ? '+' : '-'}${fmt(Math.abs(a.dd), 0)}, споживання ${a.dc > 0 ? '+' : '-'}${fmt(Math.abs((a.dc / vol[a.from]!) * 100), 0)} %)`);
    messages.push({ level: 'warn', text: `Аномалії: споживання змінилось у протилежний бік до градусо-днів: ${list.join('; ')}.` });
  } else if (r) {
    messages.push({ level: 'info', text: 'Аномалій немає: у сезон споживання змінюється в той самий бік, що й градусо-дні.' });
  }
  return {
    type: 'ENERGY_WEATHER',
    kind: 'line',
    title: r ? `Енергоспоживання і погода: ${lower(r.name)} і градусо-дні, ${unitName}, ${yearsLabel(from, to)}` : 'Енергоспоживання і погода',
    categories: cats,
    axes,
    series,
    table: { head: 'Показник', columns: cats, unit: '', digits: vd, rows },
    messages,
    params: { unitId: unit.id, from, to, production: withProd },
  };
}

/* ---------------- 3.3 Грошові витрати (лише по роках) ---------------- */

const TARIFF_SERIES = 'tariff';

export function costsByResource(ds: Dataset, p: ChartParams): ChartData {
  const { unit, from, to, years, unitName } = context(ds, p);
  const single = typeof p.resourceId === 'number' ? consumed(ds, unit.id).find((r) => r.id === p.resourceId) : undefined;
  const list = single ? [single] : consumed(ds, unit.id);
  const noTariff = new Map<string, number[]>();
  const rows: TableRow[] = list.map((r) => {
    const cells = years.map((y) => {
      const c = yearCost(ds, unit.id, r.id, y, noTariff, r.name);
      return c == null ? null : c / 1000;
    });
    return { key: String(r.id), label: r.name, cells, extra: sumKnown(cells) };
  });
  return costsChart(ds, 'COSTS_BY_RESOURCE', `Грошові витрати по ресурсах, ${unitName}, ${yearsLabel(from, to)}, тис. грн`, years, rows, single, unit.id, noTariff, {
    unitId: unit.id,
    resourceId: single?.id ?? 'all',
    from,
    to,
  });
}

export function costsByUnit(ds: Dataset, p: ChartParams): ChartData {
  const { unit, from, to, years, unitName } = context(ds, p);
  const single = typeof p.resourceId === 'number' ? consumed(ds, unit.id).find((r) => r.id === p.resourceId) : undefined;
  const noTariff = new Map<string, number[]>();
  const leaves = single ? leavesWith(ds, unit.id, single.id) : ds.leavesOf(unit.id).filter((l) => energyResources(ds, l).length);
  const rows: TableRow[] = leaves.map((l) => {
    const res = single ? [single] : energyResources(ds, l);
    const cells = years.map((y) => {
      const parts = res.map((r) => yearCost(ds, l, r.id, y, noTariff, r.name));
      const total = sumKnown(parts);
      return total == null ? null : total / 1000;
    });
    return { key: String(l), label: ds.unit(l)!.name, cells, extra: sumKnown(cells) };
  });
  const what = single ? lower(single.name) : 'усі енергоресурси';
  const chart = costsChart(ds, 'COSTS_BY_UNIT', `Грошові витрати по підрозділах: ${what}, ${unitName}, ${yearsLabel(from, to)}, тис. грн`, years, rows, single, unit.id, noTariff, {
    unitId: unit.id,
    resourceId: single?.id ?? 'energy',
    from,
    to,
  });
  if (!single) {
    chart.messages.unshift({ level: 'info', text: 'Енергоресурси: електроенергія, теплова енергія, природний газ, дизельне паливо, бензин і собівартість власної генерації.' });
  }
  return chart;
}

function costsChart(
  ds: Dataset,
  type: ChartType,
  title: string,
  years: number[],
  rows: TableRow[],
  single: DResource | undefined,
  unitId: number,
  noTariff: Map<string, number[]>,
  params: ChartParams,
): ChartData {
  const cats = years.map(String);
  const series: ChartSeries[] = rows.map((r) => ({ key: r.key, name: r.label, type: 'bar', data: r.cells.map(gap), yAxis: 0 }));
  const axes = [{ name: 'Витрати', unit: 'тис. грн', digits: 1 }];
  const tableRows = [...rows];
  const messages = noTariffMessages(noTariff);
  if (single) {
    // Другий ряд: середній тариф за рік, щоб було видно внесок зміни тарифів у ріст витрат
    const tariff = years.map((y) => avgTariff(ds, unitId, single, y));
    series.push({ key: TARIFF_SERIES, name: `Середній тариф, грн/${single.unit}`, type: 'line', data: tariff, yAxis: 1 });
    axes.push({ name: 'Тариф', unit: `грн/${single.unit}`, digits: 2 });
    tableRows.push({ key: TARIFF_SERIES, label: `Середній тариф, грн/${single.unit}`, cells: tariff });
    const first = tariff.find(known);
    const last = [...tariff].reverse().find(known);
    const c0 = rows[0]?.cells.find(known);
    const c1 = rows[0] ? [...rows[0].cells].reverse().find(known) : undefined;
    if (first && last && c0 && c1) {
      messages.push({
        level: 'info',
        text: `За ${years[0]}-${years[years.length - 1]} тариф змінився в ${fmt(last / first, 2)} раза, витрати - в ${fmt(c1 / c0, 2)} раза.`,
      });
    }
  }
  return {
    type,
    kind: 'bar',
    title,
    categories: cats,
    axes,
    series,
    table: { head: type === 'COSTS_BY_UNIT' ? 'Підрозділ' : 'Ресурс', columns: cats, extraLabel: 'Разом', unit: 'тис. грн', digits: 1, rows: tableRows },
    messages,
    params,
  };
}

/* ---------------- 3.4 Енергобаланс ---------------- */

export const OWN_GENERATION = 'Власна генерація';

export function energyBalance(ds: Dataset, p: ChartParams): ChartData {
  const { unit, year, unitName } = context(ds, p);
  const by = p.by ?? 'unit';
  const units = p.units ?? 'natural';
  const messages: Message[] = [];
  const noTariff = new Map<string, number[]>();
  // Значення ресурсу за рік: МВт·год через кВт·год на одиницю або тис. грн
  const valueOf = (unitId: number, r: DResource): Num => {
    if (units === 'cost') {
      const c = yearCost(ds, unitId, r.id, year, noTariff, r.name);
      return c == null ? null : c / 1000;
    }
    const v = yearSum(ds, unitId, r.id, year);
    return v == null || r.kwh == null ? null : (v * r.kwh) / 1000;
  };
  const energy = (unitId: number) => energyResources(ds, unitId).filter((r) => units === 'cost' || r.kwh != null);

  let items: { key: string; label: string; value: Num }[];
  if (by === 'unit') {
    items = ds
      .leavesOf(unit.id)
      .map((l) => ({ key: String(l), label: ds.unit(l)!.name, value: sumKnown(energy(l).map((r) => valueOf(l, r))) }))
      .filter((x) => x.value != null);
  } else {
    const list = energy(unit.id);
    const bought = list.filter((r) => r.kind !== 'GENERATION');
    const own = list.filter((r) => r.kind === 'GENERATION');
    items = bought.map((r) => ({ key: String(r.id), label: r.name, value: valueOf(unit.id, r) }));
    const ownValue = sumKnown(own.map((r) => valueOf(unit.id, r)));
    if (own.length) items.push({ key: 'own', label: OWN_GENERATION, value: ownValue });
    if (own.length && ownValue != null) {
      messages.push({ level: 'info', text: `${OWN_GENERATION}: ${own.map((r) => lower(r.name)).join(', ')}.` });
    }
  }
  if (units === 'natural') {
    const skipped = consumed(ds, unit.id).filter((r) => r.kwh == null);
    if (skipped.length) {
      messages.push({ level: 'info', text: `Без коефіцієнта переведення в кВт·год, тому не входять: ${skipped.map((r) => lower(r.name)).join(', ')}.` });
    }
  } else {
    messages.push({ level: 'info', text: 'Вартісні одиниці: витрати на енергоресурси за тарифами, чинними на 1-ше число кожного місяця.' });
  }
  messages.push(...noTariffMessages(noTariff));
  const values = items.map((x) => x.value);
  const sh = shares(values);
  const u = units === 'cost' ? 'тис. грн' : 'МВт·год';
  const digits = 1;
  return {
    type: 'ENERGY_BALANCE',
    kind: 'pie',
    title: `Енергобаланс ${by === 'unit' ? 'по підрозділах' : 'по ресурсах'}, ${unitName}, ${year}, ${units === 'cost' ? 'вартісні одиниці' : 'натуральні одиниці'}`,
    categories: items.map((x) => x.label),
    axes: [{ name: units === 'cost' ? 'Витрати' : 'Енергія', unit: u, digits }],
    series: [{ key: 'balance', name: units === 'cost' ? 'Витрати' : 'Енергія', type: 'bar', data: values, yAxis: 0 }],
    shares: sh,
    table: {
      head: by === 'unit' ? 'Підрозділ' : 'Ресурс',
      columns: [u],
      extraLabel: 'Частка, %',
      unit: u,
      digits,
      rows: items.map((x, i) => ({ key: x.key, label: x.label, cells: [x.value], extra: sh[i] })),
    },
    messages,
    params: { unitId: unit.id, year, by, units },
  };
}

/* ---------------- Диспетчер ---------------- */

export const BUILDERS: Record<ChartType, (ds: Dataset, p: ChartParams) => ChartData> = {
  CONSUMPTION_MONTHLY: consumptionMonthly,
  CONSUMPTION_YEARLY: consumptionYearly,
  CONSUMPTION_BY_UNIT: consumptionByUnit,
  ENERGY_WEATHER: energyWeather,
  COSTS_BY_RESOURCE: costsByResource,
  COSTS_BY_UNIT: costsByUnit,
  ENERGY_BALANCE: energyBalance,
};

export function buildChart(ds: Dataset, type: ChartType, p: ChartParams): ChartData {
  const data = BUILDERS[type](ds, p);
  const resources = consumed(ds, data.params.unitId).map((r) => ({ id: r.id, name: r.name, unit: r.unit, kind: r.kind }));
  return { ...data, resources };
}
