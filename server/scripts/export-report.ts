/**
 * Експорт первинної інформації для звіту (не пункт меню застосунку):
 *   docs/report/zvedena-2016-2025.csv    - річні обсяги ресурсів по підприємству за 10 років і витрати, грн;
 *   docs/report/tabl-1-7-2016-2025.csv   - табл. 1.7 помісячно за кожен рік для підприємства і кожного листового підрозділу.
 * Ці два файли ЛР1 перезаписуються лише з прапорцем --lr1 (npm run report:export -- --lr1).
 *
 * ЛР2 (пишуться завжди):
 *   docs/report/lr2-daily-2016-2025.csv      - середньодобове споживання (рис. 2.1): обсяг, дні, середньодобове;
 *   docs/report/lr2-daily-summary.csv        - підсумки року: середнє, мін./макс. з місяцем, нерівномірність;
 *   docs/report/lr2-buildings-2016-2025.csv  - питоме енергоспоживання будівель і градусо-дні;
 *   docs/report/lr2-enterprise-2016-2025.csv - індикатори підприємства і викиди CO2;
 *   docs/report/lr2-co2-2016-2025.csv        - викиди CO2 по листових підрозділах (таблиця Co2Emission);
 *   docs/report/lr2-inputs-2016-2025.csv     - вхідні дані: дні, витрати, температура в приміщенні.
 * Формат: UTF-8 з BOM, роздільник «;», десяткова кома - відкривається в Excel з українськими налаштуваннями.
 */
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prisma } from '../src/prisma.js';
import { buildSummary, buildTable, type TableRow } from '../src/services/table.js';
import { buildingsView, dailyView, enterpriseView, type IndicatorRow, MONTHS_UK } from '../src/services/indicators/views.js';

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
  if (process.argv.includes('--lr1')) await exportLr1();
  else console.log('Файли ЛР1 не змінено (для перезапису: --lr1)');
  await exportLr2();
}

async function exportLr1() {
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

const unitLabel = (u: { name: string; parentId: number | null }) => (u.parentId == null ? 'Усе підприємство' : u.name);
const indicatorLines = (prefix: string[], rows: IndicatorRow[]) =>
  rows.map((r) => line([...prefix, r.label, r.unit, ...r.months.map((v) => num(v, r.digits)), num(r.total, r.digits)]));

async function exportLr2() {
  const units = await prisma.unit.findMany({ orderBy: { id: 'asc' } });
  const years = (await prisma.consumption.findMany({ distinct: ['year'], select: { year: true }, orderBy: { year: 'asc' } })).map((y) => y.year);
  const last = years.at(-1)!;
  const files: [string, number][] = [];
  const put = (name: string, lines: string[]) => {
    write(name, lines);
    files.push([name, lines.length - 1]);
  };

  // 1. Середньодобове споживання і підсумки року
  const daily = [line(['Код', 'Структурна одиниця', 'Ресурс', 'Одиниці', 'Рік', 'Показник', ...MONTHS])];
  const summary = [
    line(['Код', 'Структурна одиниця', 'Ресурс', 'Рік', 'Середнє за рік, од./добу', 'Місяців у розрахунку', 'Мін.', 'Місяць мін.', 'Макс.', 'Місяць макс.', 'Нерівномірність', 'Неповний рік (дільник - найменше відоме)']),
  ];
  const messages = [line(['Код', 'Структурна одиниця', 'Ресурс', 'Рік', 'Рівень', 'Повідомлення'])];
  for (const u of units) {
    const first = await dailyView(u.id, undefined, last);
    for (const r of first.resources) {
      const v = r.id === first.resource?.id ? first : await dailyView(u.id, r.id, last);
      for (const row of v.rows) {
        const base = [String(u.id), unitLabel(u), r.name, r.unit, String(row.year)];
        daily.push(line([...base, 'Обсяг', ...row.months.map((c) => num(c.volume, 3))]));
        daily.push(line([...base, 'Відпрацьовані дні', ...row.months.map((c) => (c.days == null ? '' : String(c.days)))]));
        daily.push(
          line([...base, `Середньодобове, ${r.unit}/добу`, ...row.months.map((c) => (c.status === 'no_days' || c.status === 'no_data' ? 'немає даних' : num(c.daily, 4)))]),
        );
      }
      for (const s of v.summary) {
        summary.push(
          line([
            String(u.id),
            unitLabel(u),
            r.name,
            String(s.year),
            num(s.avg, 4),
            String(s.months),
            num(s.min?.value ?? null, 4),
            s.min ? MONTHS_UK[s.min.month - 1] : '',
            num(s.max?.value ?? null, 4),
            s.max ? MONTHS_UK[s.max.month - 1] : '',
            num(s.unevenness, 3),
            s.partial && s.divisorMonth ? MONTHS_UK[s.divisorMonth - 1] : '',
          ]),
        );
      }
      for (const m of v.messages) messages.push(line([String(u.id), unitLabel(u), r.name, String(last), m.level === 'warn' ? 'увага' : 'інфо', m.text]));
    }
  }
  put('lr2-daily-2016-2025.csv', daily);
  put('lr2-daily-summary.csv', summary);
  put(`lr2-messages-${last}.csv`, messages);

  // 2. Будівлі і 3. Підприємство
  const root = units.find((u) => u.parentId == null)!;
  const buildings = [line(['Рік', 'Код', 'Будівля', 'Показник', 'Одиниці', ...MONTHS, 'За рік'])];
  const enterprise = [line(['Рік', 'Код', 'Структурна одиниця', 'Показник', 'Одиниці', ...MONTHS, 'За рік'])];
  for (const y of years) {
    for (const b of (await buildingsView(root.id, y)).buildings) buildings.push(...indicatorLines([String(y), String(b.unit.id), b.unit.name], b.rows));
    const first = await enterpriseView(root.id, y);
    for (const a of first.available) {
      const v = a.id === root.id ? first : await enterpriseView(a.id, y);
      enterprise.push(...indicatorLines([String(y), String(a.id), a.id === root.id ? 'Усе підприємство' : a.name], v.rows));
    }
  }
  put('lr2-buildings-2016-2025.csv', buildings);
  put('lr2-enterprise-2016-2025.csv', enterprise);

  // 4. CO2 по листових підрозділах
  const co2 = await prisma.co2Emission.findMany({ include: { unit: true }, orderBy: [{ year: 'asc' }, { unitId: 'asc' }, { month: 'asc' }] });
  const co2Lines = [line(['Рік', 'Код', 'Структурна одиниця', ...MONTHS, 'За рік, т'])];
  const co2Keys = [...new Set(co2.map((c) => `${c.year}|${c.unitId}`))];
  for (const k of co2Keys) {
    const [y, id] = k.split('|').map(Number);
    const rows = co2.filter((c) => c.year === y && c.unitId === id);
    const months = Array.from({ length: 12 }, (_, i) => rows.find((c) => c.month === i + 1)?.tonnes);
    const total = rows.reduce((s, c) => s + Number(c.tonnes), 0);
    co2Lines.push(line([String(y), String(id), rows[0].unit.name, ...months.map((v) => num(v == null ? null : Number(v), 4)), num(total, 4)]));
  }
  put('lr2-co2-2016-2025.csv', co2Lines);

  // 5. Вхідні дані
  const inputs = [line(['Рік', 'Код', 'Структурна одиниця', 'Показник', ...MONTHS])];
  const [days, expenses, indoor] = await Promise.all([prisma.workingDays.findMany(), prisma.unitExpenses.findMany(), prisma.indoorTemperature.findMany()]);
  const series: [string, { unitId: number; year: number; month: number; v: number }[], number][] = [
    ['Відпрацьовані дні', days.map((d) => ({ ...d, v: d.days })), 0],
    ['Загальні витрати, грн', expenses.map((d) => ({ ...d, v: Number(d.amount) })), 2],
    ['Температура в приміщенні, °C', indoor.map((d) => ({ ...d, v: Number(d.value) })), 1],
  ];
  for (const y of years) {
    for (const u of units) {
      for (const [label, rows, d] of series) {
        const own = rows.filter((r) => r.unitId === u.id && r.year === y);
        if (!own.length) continue;
        inputs.push(line([String(y), String(u.id), u.name, label, ...Array.from({ length: 12 }, (_, i) => num(own.find((r) => r.month === i + 1)?.v ?? null, d))]));
      }
    }
  }
  put('lr2-inputs-2016-2025.csv', inputs);
  console.log(`ЛР2: ${files.map(([n, c]) => `${n} (${c})`).join(', ')}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
