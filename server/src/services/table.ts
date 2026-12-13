import { Prisma, type Resource, type Tariff } from '@prisma/client';
import { prisma } from '../prisma.js';
import { notFound } from '../lib/http.js';
import { leafIdsOf } from './tree.js';

export type Mode = 'volume' | 'cost';

export interface TableRow {
  /** null для рядка температури */
  resourceId: number | null;
  code: string | null;
  name: string;
  unit: string;
  kind: 'CONSUMPTION' | 'PRODUCTION' | 'GENERATION' | 'TEMPERATURE';
  months: (number | null)[];
  total: number | null;
  manual: boolean[];
  /** true, якщо обсяг є, але тарифу на 1-ше число місяця немає (лише в режимі витрат) */
  noTariff: boolean[];
  /** Чи показано в рядку гроші (грн), а не натуральні одиниці */
  isCost: boolean;
}

export interface TableResponse {
  unit: { id: number; name: string; isLeaf: boolean };
  year: number;
  mode: Mode;
  hasData: boolean;
  rows: TableRow[];
}

const round = (v: number, d = 3) => Math.round(v * 10 ** d) / 10 ** d;
const monthStart = (year: number, month: number) => new Date(Date.UTC(year, month - 1, 1));

/** Тариф, чинний на 1-ше число місяця: validFrom <= дата <= validTo. */
export function tariffFor(tariffs: Tariff[], year: number, month: number): number | null {
  const d = monthStart(year, month).getTime();
  const t = tariffs.find((x) => x.validFrom.getTime() <= d && d <= x.validTo.getTime());
  return t ? Number(t.price) : null;
}

interface Aggregate {
  resource: Resource;
  months: (number | null)[];
  manual: boolean[];
}

/** Рядок агрегату з бази: сума обсягів ресурсу за місяць по листових одиницях. */
interface MonthSum {
  resourceId: number;
  month: number;
  total: Prisma.Decimal;
  manual: boolean;
}

/**
 * Помісячні суми обсягів по всіх листових одиницях для кожного ресурсу.
 * Підсумовує PostgreSQL (GROUP BY), тож із бази приходить не більше 12 рядків на ресурс,
 * скільки б підрозділів не було в піддереві.
 */
async function aggregate(leafIds: number[], year: number) {
  const [links, rows] = await Promise.all([
    prisma.unitResource.findMany({ where: { unitId: { in: leafIds } }, select: { resourceId: true } }),
    prisma.$queryRaw<MonthSum[]>(Prisma.sql`
      SELECT "resourceId", month, SUM(value) AS total, BOOL_OR("isManual") AS manual
      FROM "Consumption"
      WHERE "unitId" IN (${Prisma.join(leafIds)}) AND year = ${year}
      GROUP BY "resourceId", month
    `),
  ]);
  const resourceIds = new Set<number>([...links.map((l) => l.resourceId), ...rows.map((r) => r.resourceId)]);
  const resources = await prisma.resource.findMany({
    where: { id: { in: [...resourceIds] } },
    include: { tariffs: true },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });
  const byId = new Map<number, Aggregate & { tariffs: Tariff[] }>();
  for (const r of resources) {
    const { tariffs, ...resource } = r;
    byId.set(r.id, { resource, tariffs, months: Array(12).fill(null), manual: Array(12).fill(false) });
  }
  for (const row of rows) {
    const a = byId.get(row.resourceId)!;
    a.months[row.month - 1] = Number(row.total);
    a.manual[row.month - 1] = row.manual;
  }
  return { list: [...byId.values()], hasData: rows.length > 0, tracked: new Set(links.map((l) => l.resourceId)) };
}

function costMonths(a: Aggregate & { tariffs: Tariff[] }, year: number) {
  const noTariff = Array(12).fill(false) as boolean[];
  const months = a.months.map((v, i) => {
    if (v == null) return null;
    const price = tariffFor(a.tariffs, year, i + 1);
    if (price == null) {
      noTariff[i] = true;
      return null;
    }
    return round(v * price, 2);
  });
  return { months, noTariff };
}

const sumOrNull = (vals: (number | null)[]) => {
  const known = vals.filter((v): v is number => v != null);
  return known.length ? known.reduce((p, q) => p + q, 0) : null;
};

export async function buildTable(unitId: number, year: number, mode: Mode): Promise<TableResponse> {
  const unit = await prisma.unit.findUnique({ where: { id: unitId }, include: { _count: { select: { children: true } } } });
  if (!unit) throw notFound('Структурну одиницю');
  const leafIds = await leafIdsOf(unitId);
  const { list, hasData } = await aggregate(leafIds, year);

  const rows: TableRow[] = list.map((a) => {
    // Для власної генерації витрати - собівартість виробленої енергії (тариф ресурсу виду GENERATION)
    const isCost = mode === 'cost' && a.resource.kind !== 'PRODUCTION';
    const { months, noTariff } = isCost
      ? costMonths(a, year)
      : { months: a.months.map((v) => (v == null ? null : round(v))), noTariff: Array(12).fill(false) };
    const total = sumOrNull(months);
    return {
      resourceId: a.resource.id,
      code: a.resource.code,
      name: a.resource.name,
      unit: isCost ? 'грн' : a.resource.unit,
      kind: a.resource.kind,
      months,
      total: total == null ? null : round(total, isCost ? 2 : 3),
      manual: a.manual,
      noTariff,
      isCost,
    };
  });

  const temps = await prisma.temperature.findMany({ where: { year }, orderBy: { month: 'asc' } });
  const tMonths: (number | null)[] = Array(12).fill(null);
  for (const t of temps) tMonths[t.month - 1] = Number(t.value);
  const tKnown = tMonths.filter((v): v is number => v != null);
  rows.push({
    resourceId: null,
    code: 'TEMPERATURE',
    name: 'Температура довкілля',
    unit: '°C',
    kind: 'TEMPERATURE',
    months: tMonths,
    total: tKnown.length ? round(tKnown.reduce((p, q) => p + q, 0) / tKnown.length, 1) : null,
    manual: Array(12).fill(false),
    noTariff: Array(12).fill(false),
    isCost: false,
  });

  return {
    unit: { id: unit.id, name: unit.name, isLeaf: unit._count.children === 0 },
    year,
    mode,
    hasData,
    rows,
  };
}

export interface SummaryItem {
  code: string;
  label: string;
  unit: string;
  tracked: boolean;
  value: number | null;
  previous: number | null;
}

/** Чотири підсумки за рік: електроенергія, газ, тепло (обсяги) і витрати, грн. */
export async function buildSummary(unitId: number, year: number): Promise<{ year: number; items: SummaryItem[] }> {
  const unit = await prisma.unit.findUnique({ where: { id: unitId } });
  if (!unit) throw notFound('Структурну одиницю');
  const leafIds = await leafIdsOf(unitId);
  const [cur, prev] = await Promise.all([aggregate(leafIds, year), aggregate(leafIds, year - 1)]);

  const volume = (agg: typeof cur, code: string) => {
    const a = agg.list.find((x) => x.resource.code === code);
    return a ? sumOrNull(a.months) : null;
  };
  const cost = (agg: typeof cur, y: number) => {
    if (!agg.hasData) return null;
    let s = 0;
    for (const a of agg.list) {
      if (a.resource.kind === 'PRODUCTION') continue;
      s += sumOrNull(costMonths(a, y).months) ?? 0;
    }
    return round(s, 2);
  };

  const all = [...cur.list, ...prev.list];
  const item = (code: string, label: string): SummaryItem => {
    const res = all.find((a) => a.resource.code === code)?.resource;
    const tracked = cur.list.some((a) => a.resource.code === code && cur.tracked.has(a.resource.id));
    return {
      code,
      label,
      unit: res?.unit ?? '',
      tracked: tracked || volume(cur, code) != null,
      value: volume(cur, code),
      previous: volume(prev, code),
    };
  };

  return {
    year,
    items: [
      item('ELECTRICITY', 'Електроенергія'),
      item('GAS', 'Природний газ'),
      item('HEAT', 'Теплова енергія'),
      { code: 'COST', label: 'Витрати за рік', unit: 'грн', tracked: true, value: cost(cur, year), previous: cost(prev, year - 1) },
    ],
  };
}
