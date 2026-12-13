/**
 * Дані для розрахунку індикаторів у пам'яті: звичайні масиви без Prisma.
 * Заповнюються з бази в load.ts, у тестах - вручну. Для проміжних одиниць обсяги
 * підсумовуються по листових підрозділах піддерева.
 */
import type { Num } from './formulas.js';

export interface DUnit {
  id: number;
  name: string;
  parentId: number | null;
  heatedArea: number | null;
  litArea: number | null;
  staffCount: number | null;
}

export interface DResource {
  id: number;
  code: string | null;
  name: string;
  unit: string;
  kind: 'CONSUMPTION' | 'PRODUCTION' | 'GENERATION';
  sortOrder: number;
  kwh: number | null;
  co2: number | null;
}

export interface DTariff {
  resourceId: number;
  /** Дати у мілісекундах UTC */
  from: number;
  to: number;
  price: number;
}

export interface RawData {
  years: number[];
  units: DUnit[];
  resources: DResource[];
  links: { unitId: number; resourceId: number; activeFrom: { year: number; month: number } | null }[];
  consumption: { unitId: number; resourceId: number; year: number; month: number; value: number }[];
  workingDays: { unitId: number; year: number; month: number; days: number }[];
  expenses: { unitId: number; year: number; month: number; amount: number }[];
  outdoor: { year: number; month: number; value: number }[];
  indoor: { unitId: number; year: number; month: number; value: number }[];
  tariffs: DTariff[];
}

const k = (...p: (number | string)[]) => p.join('|');
export const calendarDays = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

export class Dataset {
  readonly units: DUnit[];
  readonly resources: DResource[];
  readonly years: number[];
  private readonly unitById: Map<number, DUnit>;
  private readonly children = new Map<number | null, DUnit[]>();
  private readonly leaves = new Map<number, number[]>();
  private readonly vol = new Map<string, number>();
  private readonly days = new Map<string, number>();
  private readonly exp = new Map<string, number>();
  private readonly out = new Map<string, number>();
  private readonly ind = new Map<string, number>();
  private readonly linked = new Map<number, Set<number>>();
  private readonly activeFrom = new Map<string, { year: number; month: number }>();

  constructor(readonly raw: RawData) {
    this.units = raw.units;
    this.resources = [...raw.resources].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    this.years = raw.years;
    this.unitById = new Map(raw.units.map((u) => [u.id, u]));
    for (const u of raw.units) this.children.set(u.parentId, [...(this.children.get(u.parentId) ?? []), u]);
    for (const c of raw.consumption) this.vol.set(k(c.unitId, c.resourceId, c.year, c.month), c.value);
    for (const d of raw.workingDays) this.days.set(k(d.unitId, d.year, d.month), d.days);
    for (const e of raw.expenses) this.exp.set(k(e.unitId, e.year, e.month), e.amount);
    for (const t of raw.outdoor) this.out.set(k(t.year, t.month), t.value);
    for (const t of raw.indoor) this.ind.set(k(t.unitId, t.year, t.month), t.value);
    for (const l of raw.links) {
      if (!this.linked.has(l.unitId)) this.linked.set(l.unitId, new Set());
      this.linked.get(l.unitId)!.add(l.resourceId);
      if (l.activeFrom) this.activeFrom.set(k(l.unitId, l.resourceId), l.activeFrom);
    }
    for (const c of raw.consumption) {
      if (!this.linked.has(c.unitId)) this.linked.set(c.unitId, new Set());
      this.linked.get(c.unitId)!.add(c.resourceId);
    }
  }

  unit(id: number) {
    return this.unitById.get(id);
  }

  resource(code: string) {
    return this.resources.find((r) => r.code === code);
  }

  get root() {
    return this.units.find((u) => u.parentId === null)!;
  }

  isLeaf(unitId: number) {
    return !(this.children.get(unitId)?.length);
  }

  /** Листові одиниці піддерева (сама одиниця, якщо дочірніх немає). */
  leavesOf(unitId: number): number[] {
    const cached = this.leaves.get(unitId);
    if (cached) return cached;
    const kids = this.children.get(unitId) ?? [];
    const res = kids.length ? kids.flatMap((c) => this.leavesOf(c.id)) : [unitId];
    this.leaves.set(unitId, res);
    return res;
  }

  /** Ресурси, які обліковує піддерево (зв'язок UnitResource або наявні дані), у порядку довідника. */
  resourcesOf(unitId: number): DResource[] {
    const ids = new Set(this.leavesOf(unitId).flatMap((l) => [...(this.linked.get(l) ?? [])]));
    return this.resources.filter((r) => ids.has(r.id));
  }

  hasResource(unitId: number, code: string) {
    const r = this.resource(code);
    return r != null && this.resourcesOf(unitId).some((x) => x.id === r.id);
  }

  /** Початок обліку ресурсу в піддереві (найраніший серед листків), якщо задано. */
  activeFromOf(unitId: number, resourceId: number) {
    const dates = this.leavesOf(unitId)
      .map((l) => this.activeFrom.get(k(l, resourceId)))
      .filter((d): d is { year: number; month: number } => d != null);
    return dates.sort((a, b) => a.year - b.year || a.month - b.month)[0] ?? null;
  }

  /** Обсяг ресурсу за місяць: сума по листках; порожньо, якщо записів немає ні в кого. */
  volume(unitId: number, resourceId: number, year: number, month: number): Num {
    let sum: Num = null;
    for (const l of this.leavesOf(unitId)) {
      const v = this.vol.get(k(l, resourceId, year, month));
      if (v != null) sum = (sum ?? 0) + v;
    }
    return sum;
  }

  volumeByCode(unitId: number, code: string, year: number, month: number): Num {
    const r = this.resource(code);
    return r ? this.volume(unitId, r.id, year, month) : null;
  }

  /** Відпрацьовані дні: для листка - з WorkingDays, для проміжних одиниць - календарні дні місяця. */
  workingDays(unitId: number, year: number, month: number): Num {
    if (!this.isLeaf(unitId)) return calendarDays(year, month);
    return this.days.get(k(unitId, year, month)) ?? null;
  }

  /** Листкові підрозділи піддерева, які в цьому місяці не працювали (0 днів). */
  stoppedLeaves(unitId: number, year: number, month: number): number[] {
    return this.leavesOf(unitId).filter((l) => this.days.get(k(l, year, month)) === 0);
  }

  /** Загальні витрати піддерева за місяць, грн. */
  expenses(unitId: number, year: number, month: number): Num {
    let sum: Num = null;
    for (const l of this.leavesOf(unitId)) {
      const v = this.exp.get(k(l, year, month));
      if (v != null) sum = (sum ?? 0) + v;
    }
    return sum;
  }

  outdoorTemp(year: number, month: number): Num {
    return this.out.get(k(year, month)) ?? null;
  }

  indoorTemp(unitId: number, year: number, month: number): Num {
    return this.ind.get(k(unitId, year, month)) ?? null;
  }

  /** Тариф, чинний на 1-ше число місяця. */
  tariff(resourceId: number, year: number, month: number): Num {
    const d = Date.UTC(year, month - 1, 1);
    return this.raw.tariffs.find((t) => t.resourceId === resourceId && t.from <= d && d <= t.to)?.price ?? null;
  }

  /** Витрати на ресурс за місяць, грн: обсяг × тариф. */
  cost(unitId: number, resourceId: number, year: number, month: number): Num {
    const v = this.volume(unitId, resourceId, year, month);
    const p = this.tariff(resourceId, year, month);
    return v == null || p == null ? null : v * p;
  }
}
