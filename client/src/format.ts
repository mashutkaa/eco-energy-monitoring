import type { UnitType } from './api';

const LOCALE = 'uk-UA';
const cache = new Map<string, Intl.NumberFormat>();

function nf(min: number, max: number) {
  const key = `${min}-${max}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: min, maximumFractionDigits: max });
    cache.set(key, f);
  }
  return f;
}

/** Кількість знаків після коми залежно від величини: великі обсяги без дробової частини. */
export function fmtNum(v: number | null | undefined, digits?: number): string {
  if (v == null) return '';
  if (digits != null) return nf(digits, digits).format(v);
  const a = Math.abs(v);
  if (a >= 1000) return nf(0, 0).format(v);
  if (a >= 100) return nf(0, 1).format(v);
  return nf(0, 2).format(v);
}

export const fmtMoney = (v: number) => nf(2, 2).format(v);
export const fmtInt = (v: number) => nf(0, 0).format(v);

export function fmtPercentDelta(cur: number, prev: number): string {
  const p = ((cur - prev) / prev) * 100;
  const sign = p > 0 ? '+' : p < 0 ? '-' : '';
  return `${sign}${nf(1, 1).format(Math.abs(p))} %`;
}

const dateFmt = new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
export const fmtDate = (iso: string) => dateFmt.format(new Date(`${iso}T00:00:00Z`));

const monthFmt = new Intl.DateTimeFormat(LOCALE, { month: 'short', timeZone: 'UTC' });
const monthLongFmt = new Intl.DateTimeFormat(LOCALE, { month: 'long', timeZone: 'UTC' });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const MONTHS_SHORT = Array.from({ length: 12 }, (_, i) => cap(monthFmt.format(new Date(Date.UTC(2024, i, 1))).replace('.', '')));
export const MONTHS_LONG = Array.from({ length: 12 }, (_, i) => cap(monthLongFmt.format(new Date(Date.UTC(2024, i, 1)))));

/** Розбір числа, введеного користувачем: пробіли як роздільник тисяч, кома як десятковий. */
export function parseNum(s: string): number | null {
  const t = s.replace(/\s/g, '').replace(',', '.');
  if (t === '' || !/^-?\d*\.?\d+$|^-?\d+\.$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export const UNIT_TYPE_LABEL: Record<UnitType, string> = {
  ENTERPRISE: 'Підприємство',
  DIVISION: 'Підрозділ',
  BUILDING: 'Будівля',
  EQUIPMENT: 'Обладнання',
};

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const dateTimeFmt = new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const fmtDateTime = (iso: string) => dateTimeFmt.format(new Date(iso));

/** Знаки після коми для ряду значень: однакові в межах рядка, залежно від найбільшого значення. */
export function digitsFor(values: (number | null)[]): number {
  const max = Math.max(0, ...values.map((v) => Math.abs(v ?? 0)));
  if (max >= 1000) return 0;
  if (max >= 100) return 1;
  if (max >= 1) return 2;
  if (max >= 0.01) return 4;
  return 6;
}

/** Назва місяця з малої літери (1-й місяць має індекс 0). */
export const monthLower = (i: number) => MONTHS_LONG[i].toLowerCase();
