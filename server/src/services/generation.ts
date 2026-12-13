import { Prisma, type WorkSchedule } from '@prisma/client';
import { prisma } from '../prisma.js';
import { mulberry32, seedOf, EXPENSES_STREAM, INDOOR_STREAM, TEMPERATURE_STREAM } from '../lib/random.js';
import { allLeafIds, leafIdsOf } from './tree.js';
import { EXPENSE_LIMITS, periodK } from './reference.js';

/** Сезонний коефіцієнт для теплової енергії: січень ... грудень. Травень-вересень поза опалювальним сезоном. */
export const HEAT_COEF = [1.0, 0.9, 0.7, 0.4, 0, 0, 0, 0, 0, 0.45, 0.75, 0.95];

/** Сезонний профіль виробітку СЕС відносно липня. */
export const SOLAR_COEF = [0.25, 0.36, 0.63, 0.8, 0.94, 0.99, 1, 0.91, 0.69, 0.47, 0.26, 0.18];

/** Середня місячна температура повітря, Дніпро, °C. */
export const DNIPRO_TEMP = [-3.6, -2.9, 2.3, 10.2, 16.4, 20.4, 22.6, 21.7, 15.9, 9.0, 2.6, -1.6];

/** Легка сезонність електроенергії: +10 % у січні, -10 % у липні. */
const electricityCoef = (monthIdx: number) => 1 + 0.1 * Math.cos((2 * Math.PI * monthIdx) / 12);

/** Утилізоване тепло йде на гарячу воду і підігрів складу, тому має той самий профіль, що й опалення. */
export function seasonCoef(resourceCode: string | null, monthIdx: number): number {
  if (resourceCode === 'HEAT' || resourceCode === 'HEAT_RECOVERY') return HEAT_COEF[monthIdx];
  if (resourceCode === 'SOLAR') return SOLAR_COEF[monthIdx];
  if (resourceCode === 'ELECTRICITY') return electricityCoef(monthIdx);
  return 1;
}

function roundFor(max: number, v: number): number {
  const digits = max >= 1000 ? 0 : max >= 100 ? 1 : 2;
  const p = 10 ** digits;
  return Math.round(v * p) / p;
}

/* ---------- Чисті функції: однакові для кнопки «Згенерувати дані» і для scripts/make-lr2-data.ts ---------- */

export interface LinkSpec {
  unitId: number;
  resourceId: number;
  code: string | null;
  min: number;
  max: number;
  /** З якого місяця підрозділ обліковує ресурс (null - завжди) */
  activeFrom: { year: number; month: number } | null;
}

/** Чи місяць раніше за початок обліку ресурсу. */
export const beforeActive = (from: LinkSpec['activeFrom'], year: number, month: number) =>
  from != null && (year < from.year || (year === from.year && month < from.month));

/**
 * Обсяги ресурсу підрозділу за рік. Seed залежить від (підрозділ, ресурс, рік).
 * Випадкове число береться для кожного місяця, навіть пропущеного (ручне значення, перерва,
 * місяць до activeFrom), щоб пропуски не зсували послідовність для решти місяців.
 */
export function consumptionYear(link: LinkSpec, year: number, skip: (month: number) => boolean = () => false) {
  const rnd = mulberry32(seedOf(link.unitId, link.resourceId, year));
  const out: { month: number; value: number }[] = [];
  for (let m = 0; m < 12; m++) {
    const r = rnd();
    if (beforeActive(link.activeFrom, year, m + 1) || skip(m + 1)) continue;
    const k = seasonCoef(link.code, m);
    const value = k === 0 ? 0 : roundFor(link.max * k, (link.min + r * (link.max - link.min)) * k);
    out.push({ month: m + 1, value });
  }
  return out;
}

export const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Відпрацьовані дні за графіком: будні або всі дні місяця. Святкові не віднімаються. */
export function scheduleDays(schedule: WorkSchedule, year: number, month: number): number {
  const total = daysInMonth(year, month);
  if (schedule === 'ALL_DAYS') return total;
  let n = 0;
  for (let d = 1; d <= total; d++) {
    const wd = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
    if (wd !== 0 && wd !== 6) n++;
  }
  return n;
}

/**
 * Загальні витрати підрозділу за рік, грн: межі × коефіцієнт періоду цін.
 * У місяці перерви (0 днів) витрати є (оренда, зарплата), але на 40 % менші.
 */
export function expensesYear(unitId: number, year: number, days: number[], limits: [number, number]): number[] {
  const rnd = mulberry32(seedOf(EXPENSES_STREAM, unitId, year));
  const k = periodK(year);
  return days.map((d) => {
    const r = rnd();
    return Math.round((limits[0] + r * (limits[1] - limits[0])) * k * (d === 0 ? 0.6 : 1));
  });
}

/** Температура в приміщенні: жовтень-квітень 18-21 °C, травень-вересень 22-26 °C. */
export function indoorYear(unitId: number, year: number): number[] {
  const rnd = mulberry32(seedOf(INDOOR_STREAM, unitId, year));
  return Array.from({ length: 12 }, (_, m) => {
    const r = rnd();
    const [lo, hi] = m >= 4 && m <= 8 ? [22, 26] : [18, 21];
    return Math.round((lo + r * (hi - lo)) * 10) / 10;
  });
}

/** Температура довкілля: середні для Дніпра ± 1,5 °C. */
export function temperatureYear(year: number): number[] {
  const rnd = mulberry32(seedOf(TEMPERATURE_STREAM, year));
  return DNIPRO_TEMP.map((t) => Math.round((t + (rnd() * 3 - 1.5)) * 10) / 10);
}

/** Дата activeFrom з бази у вигляді року і місяця. */
export const activeFromOf = (d: Date | null) => (d ? { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 } : null);

/* ---------------- Генерація в базі ---------------- */

export interface GenerateOptions {
  years: number[];
  unitIds?: number[];
  overwriteManual?: boolean;
}

export interface GenerateResult {
  units: number;
  rows: number;
  keptManual: number;
  temperatureMonths: number;
}

const key = (...p: number[]) => p.join('|');

/**
 * Генерує для листових одиниць за обрані роки:
 *  - відпрацьовані дні за графіком роботи;
 *  - загальні витрати в межах EXPENSE_LIMITS (для підрозділів, для яких межі задано);
 *  - температуру в приміщенні для підрозділів з опалювальною площею (лише відсутні місяці);
 *  - помісячні обсяги ресурсів у межах [minMonthly, maxMonthly] з урахуванням сезонності;
 *  - температуру довкілля для всього підприємства.
 * Значення, внесені вручну (isManual), не перезаписуються, якщо не передано overwriteManual.
 * У місяці з 0 відпрацьованих днів і до activeFrom записів споживання не створюється.
 * Генератор детермінований, тому повторна генерація з тими самими межами дає ті самі числа.
 */
export async function generate(opts: GenerateOptions): Promise<GenerateResult> {
  const years = [...new Set(opts.years)].sort();
  const wholeEnterprise = !opts.unitIds || opts.unitIds.length === 0;
  const keepManual = !opts.overwriteManual;

  let leafIds: number[];
  if (wholeEnterprise) {
    leafIds = await allLeafIds();
  } else {
    const sets = await Promise.all(opts.unitIds!.map((id) => leafIdsOf(id)));
    leafIds = [...new Set(sets.flat())];
  }
  const scope = { unitId: { in: leafIds }, year: { in: years } };

  const [units, links, manualRows, manualDays, manualExpenses, indoor] = await Promise.all([
    prisma.unit.findMany({ where: { id: { in: leafIds } }, select: { id: true, workSchedule: true, heatedArea: true } }),
    prisma.unitResource.findMany({ where: { unitId: { in: leafIds } }, include: { resource: { select: { code: true } } } }),
    keepManual
      ? prisma.consumption.findMany({ where: { ...scope, isManual: true }, select: { unitId: true, resourceId: true, year: true, month: true } })
      : [],
    keepManual ? prisma.workingDays.findMany({ where: { ...scope, isManual: true } }) : [],
    keepManual ? prisma.unitExpenses.findMany({ where: { ...scope, isManual: true }, select: { unitId: true, year: true, month: true } }) : [],
    prisma.indoorTemperature.findMany({ where: scope, select: { unitId: true, year: true, month: true } }),
  ]);

  // 1. Відпрацьовані дні: ручні (зокрема перерви) лишаються, решта за графіком
  const days = new Map(manualDays.map((d) => [key(d.unitId, d.year, d.month), d.days]));
  const newDays: Prisma.WorkingDaysCreateManyInput[] = [];
  for (const u of units) {
    for (const year of years) {
      for (let month = 1; month <= 12; month++) {
        if (days.has(key(u.id, year, month))) continue;
        const d = scheduleDays(u.workSchedule, year, month);
        days.set(key(u.id, year, month), d);
        newDays.push({ unitId: u.id, year, month, days: d });
      }
    }
  }
  const daysOf = (unitId: number, year: number, month: number) => days.get(key(unitId, year, month)) ?? 0;

  // 2. Загальні витрати
  const manualExp = new Set(manualExpenses.map((e) => key(e.unitId, e.year, e.month)));
  const expenseUnits = units.filter((u) => EXPENSE_LIMITS[u.id]);
  const newExpenses: Prisma.UnitExpensesCreateManyInput[] = [];
  for (const u of expenseUnits) {
    for (const year of years) {
      const monthDays = Array.from({ length: 12 }, (_, m) => daysOf(u.id, year, m + 1));
      expensesYear(u.id, year, monthDays, EXPENSE_LIMITS[u.id]).forEach((amount, m) => {
        if (!manualExp.has(key(u.id, year, m + 1))) newExpenses.push({ unitId: u.id, year, month: m + 1, amount });
      });
    }
  }

  // 3. Температура в приміщенні: лише відсутні місяці, щоб не затерти введені значення
  const hasIndoor = new Set(indoor.map((t) => key(t.unitId, t.year, t.month)));
  const newIndoor: Prisma.IndoorTemperatureCreateManyInput[] = [];
  for (const u of units) {
    if (u.heatedArea == null) continue;
    for (const year of years) {
      indoorYear(u.id, year).forEach((value, m) => {
        if (!hasIndoor.has(key(u.id, year, m + 1))) newIndoor.push({ unitId: u.id, year, month: m + 1, value });
      });
    }
  }

  // 4. Споживання
  const manualKeys = new Set(manualRows.map((m) => key(m.unitId, m.resourceId, m.year, m.month)));
  const data: Prisma.ConsumptionCreateManyInput[] = [];
  for (const link of links) {
    const spec: LinkSpec = {
      unitId: link.unitId,
      resourceId: link.resourceId,
      code: link.resource.code,
      min: Number(link.minMonthly),
      max: Number(link.maxMonthly),
      activeFrom: activeFromOf(link.activeFrom),
    };
    for (const year of years) {
      const skip = (month: number) =>
        manualKeys.has(key(link.unitId, link.resourceId, year, month)) || daysOf(link.unitId, year, month) === 0;
      for (const { month, value } of consumptionYear(spec, year, skip)) {
        data.push({ unitId: link.unitId, resourceId: link.resourceId, year, month, value });
      }
    }
  }

  // 5. Температура довкілля: одна на все підприємство. При генерації для окремих підрозділів
  // заповнюються лише відсутні місяці, щоб не змінювати вже показані дані.
  const existingTemp = wholeEnterprise
    ? []
    : await prisma.temperature.findMany({ where: { year: { in: years } }, select: { year: true, month: true } });
  const tempKeys = new Set(existingTemp.map((t) => key(t.year, t.month)));
  const temps: Prisma.TemperatureCreateManyInput[] = [];
  for (const year of years) {
    temperatureYear(year).forEach((value, m) => {
      if (!tempKeys.has(key(year, m + 1))) temps.push({ year, month: m + 1, value });
    });
  }

  const onlyAuto = keepManual ? { isManual: false } : {};
  await prisma.$transaction(
    async (tx) => {
      await tx.workingDays.deleteMany({ where: { ...scope, ...onlyAuto } });
      await tx.workingDays.createMany({ data: newDays });
      await tx.unitExpenses.deleteMany({ where: { ...scope, ...onlyAuto, unitId: { in: expenseUnits.map((u) => u.id) } } });
      await tx.unitExpenses.createMany({ data: newExpenses });
      await tx.indoorTemperature.createMany({ data: newIndoor });
      await tx.consumption.deleteMany({ where: { ...scope, ...onlyAuto } });
      for (let i = 0; i < data.length; i += 5000) {
        await tx.consumption.createMany({ data: data.slice(i, i + 5000) });
      }
      if (wholeEnterprise) await tx.temperature.deleteMany({ where: { year: { in: years } } });
      if (temps.length) await tx.temperature.createMany({ data: temps });
    },
    { timeout: 60_000 },
  );

  return { units: leafIds.length, rows: data.length, keptManual: manualKeys.size, temperatureMonths: temps.length };
}
