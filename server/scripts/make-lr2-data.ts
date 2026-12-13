/**
 * Разовий скрипт: генерує вхідні дані ЛР2 і записує їх у server/prisma/data/, звідки їх читає seed.
 *   generation-2023-2025.csv          - власна генерація (СЕС з 04.2023, утилізоване тепло з 10.2024);
 *   working-days-2016-2025.csv        - відпрацьовані дні за графіком, 0 у місяці перерви;
 *   expenses-2016-2025.csv            - загальні витрати підрозділів, грн;
 *   indoor-temperature-2016-2025.csv  - температура в приміщенні (підрозділи з опалювальною площею).
 * Використовує ті самі чисті функції, що й кнопка «Згенерувати дані» (services/generation.ts),
 * тому для СЕС і утилізованого тепла генерація в застосунку дає ті самі числа, що у файлі.
 * Бази даних не потребує. Запуск: npx tsx scripts/make-lr2-data.ts
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { consumptionYear, expensesYear, indoorYear, scheduleDays, type LinkSpec } from '../src/services/generation.js';
import { BREAKS, EXPENSE_LIMITS, LIMITS, resourceIdOf, UNITS, YEARS } from '../src/services/reference.js';

const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), '../prisma/data');
const MONTH_COLS = Array.from({ length: 12 }, (_, i) => `m${i + 1}`);
const LAST_YEAR = YEARS[YEARS.length - 1];

function write(name: string, title: string, header: string[], rows: (string | number)[][]) {
  const lines = [`# ${title}`, header.join(';'), ...rows.map((r) => r.join(';'))];
  writeFileSync(resolve(dataDir, name), lines.join('\n') + '\n', 'utf8');
  console.log(`${name}: ${rows.length} рядків`);
}

const leaves = UNITS.filter((u) => u.workSchedule);
const isBreak = (unitId: number, year: number, month: number) =>
  BREAKS.some((b) => b.unitId === unitId && b.year === year && b.month === month);

// Відпрацьовані дні
const days = new Map<string, number[]>();
for (const u of leaves) {
  for (const year of YEARS) {
    days.set(`${u.id}|${year}`, Array.from({ length: 12 }, (_, m) => (isBreak(u.id, year, m + 1) ? 0 : scheduleDays(u.workSchedule!, year, m + 1))));
  }
}
const daysOf = (unitId: number, year: number) => days.get(`${unitId}|${year}`)!;

write(
  'working-days-2016-2025.csv',
  'Відпрацьовані дні листових підрозділів (графік: будні або всі дні; 0 - перерва в роботі)',
  ['year', 'unitId', ...MONTH_COLS],
  YEARS.flatMap((year) => leaves.map((u) => [year, u.id, ...daysOf(u.id, year)])),
);

write(
  'expenses-2016-2025.csv',
  'Загальні витрати листових підрозділів, грн (межі × коефіцієнт періоду цін; у місяць перерви на 40 % менші)',
  ['year', 'unitId', ...MONTH_COLS],
  YEARS.flatMap((year) => leaves.filter((u) => EXPENSE_LIMITS[u.id]).map((u) => [year, u.id, ...expensesYear(u.id, year, daysOf(u.id, year), EXPENSE_LIMITS[u.id])])),
);

write(
  'indoor-temperature-2016-2025.csv',
  'Середньомісячна температура в приміщенні, °C (підрозділи з опалювальною площею)',
  ['year', 'unitId', ...MONTH_COLS],
  YEARS.flatMap((year) => leaves.filter((u) => u.heatedArea).map((u) => [year, u.id, ...indoorYear(u.id, year)])),
);

// Власна генерація: лише ресурси з датою початку обліку
const generationRows: (string | number)[][] = [];
for (const [unitId, code, min, max, from] of LIMITS) {
  if (!from) continue;
  const activeFrom = { year: Number(from.slice(0, 4)), month: Number(from.slice(5, 7)) };
  const link: LinkSpec = { unitId, resourceId: resourceIdOf(code), code, min, max, activeFrom };
  for (let year = activeFrom.year; year <= LAST_YEAR; year++) {
    const values = consumptionYear(link, year, (month) => daysOf(unitId, year)[month - 1] === 0);
    const byMonth = new Map(values.map((v) => [v.month, v.value]));
    generationRows.push([year, unitId, code, ...MONTH_COLS.map((_, m) => byMonth.get(m + 1) ?? '')]);
  }
}
write(
  'generation-2023-2025.csv',
  'Власна генерація хлібопекарського цеху: СЕС 50 кВт з 01.04.2023, утилізоване тепло печей з 01.10.2024 (до початку - порожньо)',
  ['year', 'unitId', 'resource', ...MONTH_COLS],
  generationRows.sort((a, b) => Number(a[0]) - Number(b[0])),
);
