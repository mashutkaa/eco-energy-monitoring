/**
 * Формули енергетичних індикаторів ЛР2 (методичка, с. 21-27). Чисті функції без доступу до бази,
 * перевірені тестами у formulas.test.ts.
 */

export type Num = number | null;

export const known = (v: Num | undefined): v is number => v != null && Number.isFinite(v);

/** Частка a/b; порожньо, якщо котрогось значення немає або знаменник не додатний. */
export function ratio(a: Num, b: Num): Num {
  if (!known(a) || !known(b) || b <= 0) return null;
  return a / b;
}

/** Частка у відсотках. */
export const percent = (a: Num, b: Num): Num => {
  const r = ratio(a, b);
  return r == null ? null : r * 100;
};

/** Сума відомих значень; порожньо, якщо відомих немає. */
export function sumKnown(values: Num[]): Num {
  const k = values.filter(known);
  return k.length ? k.reduce((p, q) => p + q, 0) : null;
}

/**
 * Середньодобове споживання за місяць P = обсяг / відпрацьовані дні.
 * Якщо днів 0 (підрозділ не працював) або даних немає, значення порожнє, а не нуль.
 */
export function dailyAverage(volume: Num, days: Num): Num {
  if (!known(volume) || !known(days) || days <= 0) return null;
  return volume / days;
}

export interface MonthValue {
  /** Номер місяця 1-12 */
  month: number;
  value: number;
}

export interface YearStats {
  /** Середньодобове за рік: сума ненульових P / кількість місяців, у яких було споживання */
  avg: Num;
  /** Кількість місяців, за якими пораховано середнє */
  months: number;
  /** Найменше ненульове P і його місяць */
  min: MonthValue | null;
  max: MonthValue | null;
  /** Коефіцієнт нерівномірності max / min */
  unevenness: Num;
  /** Місяць, на значення якого ділили при розрахунку коефіцієнта */
  divisorMonth: number | null;
  /** У році є перерви або немає даних: ділили на найменше з відомих значень */
  partial: boolean;
  /** Місяці без даних (перерви, 0 відпрацьованих днів, немає записів) */
  missing: number[];
  /** Місяці з нульовим споживанням (наприклад, тепло поза опалювальним сезоном) */
  zero: number[];
}

/**
 * Підсумки року за 12 помісячними значеннями середньодобового споживання.
 * Нулі й порожні місяці не враховуються ні в середньому, ні в мінімумі:
 * один місяць без споживання - середнє ділиться на 11.
 */
export function yearStats(daily: Num[]): YearStats {
  const missing: number[] = [];
  const zero: number[] = [];
  const positive: MonthValue[] = [];
  daily.forEach((v, i) => {
    if (!known(v)) missing.push(i + 1);
    else if (v === 0) zero.push(i + 1);
    else positive.push({ month: i + 1, value: v });
  });
  const partial = missing.length > 0;
  if (!positive.length) {
    return { avg: null, months: 0, min: null, max: null, unevenness: null, divisorMonth: null, partial, missing, zero };
  }
  const min = positive.reduce((a, b) => (b.value < a.value ? b : a));
  const max = positive.reduce((a, b) => (b.value > a.value ? b : a));
  return {
    avg: positive.reduce((s, x) => s + x.value, 0) / positive.length,
    months: positive.length,
    min,
    max,
    unevenness: max.value / min.value,
    divisorMonth: min.month,
    partial,
    missing,
    zero,
  };
}

/** Абсолютний максимум за весь період серед річних максимумів. */
export function absoluteMax(byYear: { year: number; max: MonthValue | null }[]): { year: number; month: number; value: number } | null {
  let best: { year: number; month: number; value: number } | null = null;
  for (const y of byYear) {
    if (y.max && (!best || y.max.value > best.value)) best = { year: y.year, month: y.max.month, value: y.max.value };
  }
  return best;
}

/** Базове значення середньодобової зовнішньої температури T0, °C. */
export const DD_BASE = 15.5;

/** Середньодобова зовнішня температура Tср = (Tmax + Tmin) / 2. */
export const dailyMeanTemp = (tMax: number, tMin: number) => (tMax + tMin) / 2;

/**
 * Градусо-дні за методичкою: Д = (T0 - Tср) · K, де K - кількість діб з такою різницею температур.
 * Для набору діб - сума по днях; дні, тепліші за T0, не додають градусо-днів.
 */
export function degreeDays(days: { tAvg: number; k?: number }[], base = DD_BASE): number {
  return days.reduce((s, d) => s + Math.max(0, base - d.tAvg) * (d.k ?? 1), 0);
}

/**
 * Градусо-дні за місяць за середньомісячною температурою: Д = max(0, 15,5 - Tср) × днів у місяці.
 * Спрощення формули методички: добових температур у базі немає.
 */
export function monthlyDegreeDays(avgTemp: Num, calendarDays: number, base = DD_BASE): Num {
  if (!known(avgTemp)) return null;
  return degreeDays([{ tAvg: avgTemp, k: calendarDays }], base);
}

/** Питоме споживання на площу або на людину: обсяг / база. */
export const specific = (volume: Num, base: Num): Num => ratio(volume, base);

/** Питоме теплоспоживання на градусо-день: тепло / (площа · ГД). */
export function heatPerDegreeDay(heat: Num, area: Num, dd: Num): Num {
  if (!known(area) || area <= 0 || !known(dd)) return null;
  return ratio(heat, area * dd);
}

/** Сума добутків обсяг × коефіцієнт (кВт·год, кг CO2, грн); позиції без коефіцієнта пропускаються. */
export function weightedSum(items: { volume: Num; factor: Num }[]): Num {
  return sumKnown(items.map((i) => (known(i.volume) && known(i.factor) ? i.volume * i.factor : null)));
}

/** Викиди CO2, т: сума (обсяг × кг CO2 на одиницю) / 1000. */
export function co2Tonnes(items: { volume: Num; factor: Num }[]): Num {
  const kg = weightedSum(items);
  return kg == null ? null : kg / 1000;
}

/**
 * Частка власної генерації, %: власна / (куплена + власна).
 * Якщо власної генерації немає, а куплена є, частка 0 %. Якщо немає ні того, ні іншого - порожньо.
 */
export function ownGenerationShare(bought: Num, own: Num): Num {
  if (!known(bought) && !known(own)) return null;
  const b = known(bought) ? bought : 0;
  const o = known(own) ? own : 0;
  return percent(o, b + o);
}
