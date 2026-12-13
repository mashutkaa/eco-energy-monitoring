/**
 * Детермінований генератор псевдовипадкових чисел (mulberry32).
 * Однаковий seed завжди дає однакову послідовність, тому згенеровані дані відтворювані.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seed з набору цілих чисел (хеш FNV-1a): наприклад, (підрозділ, ресурс, рік). */
export function seedOf(...parts: number[]): number {
  let h = 0x811c9dc5;
  for (const p of parts) {
    let v = p >>> 0;
    for (let i = 0; i < 4; i++) {
      h ^= v & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
      v >>>= 8;
    }
  }
  return h;
}

/** Окремий потік для температури, щоб її seed не збігався з seed споживання. */
export const TEMPERATURE_STREAM = 9001;

/** Потоки ЛР2: загальні витрати і температура в приміщенні мають власні seed. */
export const EXPENSES_STREAM = 9002;
export const INDOOR_STREAM = 9003;
