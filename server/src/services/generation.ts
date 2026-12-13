import { Prisma } from '@prisma/client';
import { prisma } from '../prisma.js';
import { mulberry32, seedOf, TEMPERATURE_STREAM } from '../lib/random.js';
import { allLeafIds, leafIdsOf } from './tree.js';

/** Сезонний коефіцієнт для теплової енергії: січень ... грудень. Травень-вересень поза опалювальним сезоном. */
export const HEAT_COEF = [1.0, 0.9, 0.7, 0.4, 0, 0, 0, 0, 0, 0.45, 0.75, 0.95];

/** Середня місячна температура повітря, Дніпро, °C. */
export const DNIPRO_TEMP = [-3.6, -2.9, 2.3, 10.2, 16.4, 20.4, 22.6, 21.7, 15.9, 9.0, 2.6, -1.6];

/** Легка сезонність електроенергії: +10 % у січні, -10 % у липні. */
const electricityCoef = (monthIdx: number) => 1 + 0.1 * Math.cos((2 * Math.PI * monthIdx) / 12);

export function seasonCoef(resourceCode: string | null, monthIdx: number): number {
  if (resourceCode === 'HEAT') return HEAT_COEF[monthIdx];
  if (resourceCode === 'ELECTRICITY') return electricityCoef(monthIdx);
  return 1;
}

function roundFor(max: number, v: number): number {
  const digits = max >= 1000 ? 0 : max >= 100 ? 1 : 2;
  const p = 10 ** digits;
  return Math.round(v * p) / p;
}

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

/**
 * Генерує помісячні обсяги для листових одиниць у межах [minMonthly, maxMonthly]
 * з урахуванням сезонності, а також температуру довкілля для всього підприємства.
 *
 * Генератор детермінований: seed залежить від (підрозділ, ресурс, рік), а для температури від року.
 * Повторна генерація з тими самими межами дає ті самі числа. Випадкове число береться
 * для кожного місяця, навіть пропущеного (ручне значення, нуль поза опалювальним сезоном),
 * щоб пропуски не зсували послідовність для решти місяців.
 */
export async function generate(opts: GenerateOptions): Promise<GenerateResult> {
  const years = [...new Set(opts.years)].sort();
  const wholeEnterprise = !opts.unitIds || opts.unitIds.length === 0;

  let leafIds: number[];
  if (wholeEnterprise) {
    leafIds = await allLeafIds();
  } else {
    const sets = await Promise.all(opts.unitIds!.map((id) => leafIdsOf(id)));
    leafIds = [...new Set(sets.flat())];
  }

  const links = await prisma.unitResource.findMany({
    where: { unitId: { in: leafIds } },
    include: { resource: { select: { code: true } } },
  });

  const manual = opts.overwriteManual
    ? []
    : await prisma.consumption.findMany({
        where: { unitId: { in: leafIds }, year: { in: years }, isManual: true },
        select: { unitId: true, resourceId: true, year: true, month: true },
      });
  const manualKeys = new Set(manual.map((m) => `${m.unitId}|${m.resourceId}|${m.year}|${m.month}`));

  const data: Prisma.ConsumptionCreateManyInput[] = [];
  for (const link of links) {
    const min = Number(link.minMonthly);
    const max = Number(link.maxMonthly);
    for (const year of years) {
      const rnd = mulberry32(seedOf(link.unitId, link.resourceId, year));
      for (let m = 0; m < 12; m++) {
        const r = rnd();
        if (manualKeys.has(`${link.unitId}|${link.resourceId}|${year}|${m + 1}`)) continue;
        const k = seasonCoef(link.resource.code, m);
        const value = k === 0 ? 0 : roundFor(max * k, (min + r * (max - min)) * k);
        data.push({ unitId: link.unitId, resourceId: link.resourceId, year, month: m + 1, value });
      }
    }
  }

  // Температура: одна на все підприємство. При генерації для окремих підрозділів
  // заповнюються лише відсутні місяці, щоб не змінювати вже показані дані.
  const existingTemp = wholeEnterprise
    ? []
    : await prisma.temperature.findMany({ where: { year: { in: years } }, select: { year: true, month: true } });
  const tempKeys = new Set(existingTemp.map((t) => `${t.year}|${t.month}`));
  const temps: Prisma.TemperatureCreateManyInput[] = [];
  for (const year of years) {
    const rnd = mulberry32(seedOf(TEMPERATURE_STREAM, year));
    for (let m = 0; m < 12; m++) {
      const r = rnd();
      if (tempKeys.has(`${year}|${m + 1}`)) continue;
      const value = Math.round((DNIPRO_TEMP[m] + (r * 3 - 1.5)) * 10) / 10;
      temps.push({ year, month: m + 1, value });
    }
  }

  await prisma.$transaction(
    async (tx) => {
      await tx.consumption.deleteMany({
        where: {
          unitId: { in: leafIds },
          year: { in: years },
          ...(opts.overwriteManual ? {} : { isManual: false }),
        },
      });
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
