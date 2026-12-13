import type { ChartData, Override } from '../api';
import { fmtNum } from '../format';

export const overrideKey = (series: string, x: number) => `${series}|${x}`;

const avgNonZero = (values: (number | null)[]) => {
  const k = values.filter((v): v is number => v != null && v !== 0);
  return k.length ? k.reduce((a, b) => a + b, 0) / k.length : null;
};
const sum = (values: (number | null)[]) => {
  const k = values.filter((v): v is number => v != null);
  return k.length ? k.reduce((a, b) => a + b, 0) : null;
};
const shares = (values: (number | null)[]) => {
  const total = values.reduce<number>((s, v) => s + (v != null && v > 0 ? v : 0), 0);
  return values.map((v) => (total > 0 && v != null && v > 0 ? (v / total) * 100 : null));
};

/** Точки графіка, які показуються як розрив: нуль і порожнє значення (крім кругової діаграми). */
const asPoint = (v: number | null, pie: boolean) => (v == null || (!pie && v === 0) ? null : v);

/**
 * Застосовує зміни експерта до даних графіка: ряди, таблицю під графіком і підсумкову колонку.
 * Повертає нові дані; вихідні не змінюються (і в БД теж нічого не змінюється).
 */
export function applyOverrides(data: ChartData, overrides: Override[] | null | undefined): ChartData {
  if (!overrides?.length) return data;
  const pie = data.kind === 'pie';
  const byKey = new Map(overrides.map((o) => [overrideKey(o.series, o.x), o]));
  const series = data.series.map((s) => ({
    ...s,
    data: s.data.map((v, x) => {
      const o = byKey.get(overrideKey(s.key, x));
      return o ? asPoint(o.value, pie) : v;
    }),
  }));
  let rows = data.table.rows;
  if (pie) {
    const values = rows.map((r, x) => {
      const o = byKey.get(overrideKey('balance', x));
      return o ? o.value : r.cells[0];
    });
    const sh = shares(values);
    rows = rows.map((r, x) => ({ ...r, cells: [values[x]], extra: sh[x] }));
    return { ...data, series, shares: sh, table: { ...data.table, rows } };
  }
  rows = rows.map((r) => {
    const cells = r.cells.map((v, x) => {
      const o = byKey.get(overrideKey(r.key, x));
      return o ? o.value : v;
    });
    if (r.extra === undefined) return { ...r, cells };
    return { ...r, cells, extra: data.type === 'CONSUMPTION_MONTHLY' ? avgNonZero(cells) : sum(cells) };
  });
  return { ...data, series, table: { ...data.table, rows } };
}

/** Назва ряду і точки для підписів: «2025, Лют», «Склад, 2024». */
export function pointLabel(data: ChartData, o: Pick<Override, 'series' | 'x'>) {
  const s = data.series.find((x) => x.key === o.series);
  const cat = data.categories[o.x] ?? '';
  if (data.kind === 'pie') return cat;
  return data.series.length > 1 ? `${s?.name ?? o.series}, ${cat}` : cat;
}

/** «Значення змінено в режимі експерта: 2025, Лют: 23 521 → 30 000; 2024, Бер: видалено (було 29 029).» */
export function describeOverrides(data: ChartData, overrides: Override[] | null | undefined): string | null {
  if (!overrides?.length) return null;
  const d = data.table.digits;
  const parts = overrides.map((o) =>
    o.value == null
      ? `${pointLabel(data, o)}: видалено (було ${fmtNum(o.original, d)})`
      : `${pointLabel(data, o)}: ${fmtNum(o.original, d)} → ${fmtNum(o.value, d)}`,
  );
  return `Значення змінено в режимі експерта: ${parts.join('; ')}.`;
}
