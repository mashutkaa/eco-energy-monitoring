/**
 * Експорт первинної інформації для звіту (не пункт меню застосунку):
 *   docs/report/zvedena-2016-2025.csv    - річні обсяги ресурсів по підприємству за 10 років і витрати, грн;
 *   docs/report/tabl-1-7-2016-2025.csv   - табл. 1.7 помісячно за кожен рік для підприємства і кожного листового підрозділу.
 * Формат: UTF-8 з BOM, роздільник «;», десяткова кома - відкривається в Excel з українськими налаштуваннями.
 */
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prisma } from '../src/prisma.js';
import { buildSummary, buildTable, type TableRow } from '../src/services/table.js';

const outDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/report');
const YEARS = Array.from({ length: 10 }, (_, i) => 2016 + i);
const MONTHS = ['Січ', 'Лют', 'Бер', 'Кві', 'Тра', 'Чер', 'Лип', 'Сер', 'Вер', 'Жов', 'Лис', 'Гру'];

const num = (v: number | null, digits = 2) =>
  v == null ? '' : v.toLocaleString('uk-UA', { minimumFractionDigits: 0, maximumFractionDigits: digits, useGrouping: false });
const cell = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const line = (cells: string[]) => cells.map(cell).join(';');
const write = (name: string, lines: string[]) => writeFileSync(resolve(outDir, name), '﻿' + lines.join('\r\n') + '\r\n', 'utf8');
const digits = (r: TableRow) => (r.kind === 'TEMPERATURE' ? 1 : r.isCost ? 2 : 3);

async function main() {
  mkdirSync(outDir, { recursive: true });
  const root = await prisma.unit.findFirstOrThrow({ where: { parentId: null } });
  const leaves = await prisma.unit.findMany({ where: { children: { none: {} } }, orderBy: { id: 'asc' } });
  const units = [root, ...leaves];

  // 1. Зведена таблиця за 10 років по підприємству
  const byYear = new Map<number, TableRow[]>();
  const costByYear = new Map<number, number | null>();
  for (const y of YEARS) {
    byYear.set(y, (await buildTable(root.id, y, 'volume')).rows);
    costByYear.set(y, (await buildSummary(root.id, y)).items.find((i) => i.code === 'COST')?.value ?? null);
  }
  const names = byYear.get(YEARS.at(-1)!)!;
  const summary = [line(['Ресурс', 'Одиниці', ...YEARS.map(String)])];
  for (const r of names) {
    summary.push(
      line([
        r.name,
        r.kind === 'TEMPERATURE' ? '°C (середня)' : r.unit,
        ...YEARS.map((y) => num(byYear.get(y)!.find((x) => x.name === r.name)?.total ?? null, digits(r))),
      ]),
    );
  }
  summary.push(line(['Витрати на ресурси', 'грн', ...YEARS.map((y) => num(costByYear.get(y) ?? null, 2))]));
  write('zvedena-2016-2025.csv', summary);

  // 2. Табл. 1.7 помісячно: підприємство і листові підрозділи, обсяги і витрати
  const detail = [line(['Рік', 'Код', 'Структурна одиниця', 'Показник', 'Ресурс', 'Одиниці', ...MONTHS, 'За рік'])];
  for (const y of YEARS) {
    for (const u of units) {
      for (const mode of ['volume', 'cost'] as const) {
        const t = await buildTable(u.id, y, mode);
        for (const r of t.rows) {
          if (mode === 'cost' && !r.isCost) continue;
          detail.push(
            line([
              String(y),
              String(u.id),
              u.parentId == null ? 'Усе підприємство' : u.name,
              mode === 'cost' ? 'Витрати' : 'Обсяг',
              r.name,
              r.unit,
              ...r.months.map((v, i) => (r.noTariff[i] ? 'немає тарифу' : num(v, digits(r)))),
              num(r.total, digits(r)),
            ]),
          );
        }
      }
    }
  }
  write('tabl-1-7-2016-2025.csv', detail);
  console.log(`Експорт збережено в ${outDir}: ${summary.length - 1} рядків зведення, ${detail.length - 1} рядків табл. 1.7`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
