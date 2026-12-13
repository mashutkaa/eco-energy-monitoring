import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Prisma } from '@prisma/client';
import { prisma } from '../src/prisma.js';
import { calculate } from '../src/services/indicators/calculate.js';
import { loadLr3Report, readLr3Report } from '../src/services/lr3Report.js';
import { BREAKS, GENERATION_TARIFFS, LIMITS, MANUAL_LR1, PERIODS, RESOURCES, UNITS } from '../src/services/reference.js';

const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), 'data');
const date = (s: string) => new Date(`${s}T00:00:00Z`);

/** Рядки CSV-фікстури без коментарів і заголовка, поділені на клітинки. */
function readData(name: string): string[][] {
  return readFileSync(resolve(dataDir, name), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#'))
    .slice(1)
    .map((l) => l.split(';'));
}

/** Помісячні значення з широкого формату (year;unitId;m1..m12) у довгий; порожні клітинки пропускаються. */
function readMonthly(name: string) {
  const out: { year: number; unitId: number; month: number; value: string }[] = [];
  for (const [year, unitId, ...months] of readData(name)) {
    months.forEach((v, i) => v !== '' && out.push({ year: Number(year), unitId: Number(unitId), month: i + 1, value: v }));
  }
  return out;
}

async function main() {
  console.log('Очищення таблиць...');
  await prisma.$executeRawUnsafe(
    `TRUNCATE "ReportFigure", "Report", "ExpertComment", "SavedChart", "IndicatorResult", "Co2Emission", "IndoorTemperature", "UnitExpenses", "WorkingDays",
      "Consumption", "UnitResource", "Tariff", "Temperature", "Unit", "Resource", "Enterprise" RESTART IDENTITY CASCADE`,
  );

  const enterprise = await prisma.enterprise.create({
    data: {
      fullName: 'Товариство з обмеженою відповідальністю «Дніпровський хлібокомбінат №5»',
      shortName: 'ТОВ «Дніпровський хлібокомбінат №5»',
      edrpou: '39223296',
      address: '49023, Дніпропетровська обл., м. Дніпро, вул. Конотопська, 141',
      kved: '10.71 Виробництво хліба та хлібобулочних виробів; виробництво борошняних кондитерських виробів, тортів і тістечок нетривалого зберігання',
      employees: 196,
      employeesYear: 2024,
      sources: 'ЄДР (prozorro.gov.ua), EMIS',
    },
  });

  // Ієрархія створюється по черзі, щоб батьківська одиниця існувала раніше за дочірню.
  for (const u of UNITS) {
    await prisma.unit.create({ data: { ...u, enterpriseId: enterprise.id } });
  }
  await prisma.$executeRawUnsafe(`SELECT setval(pg_get_serial_sequence('"Unit"', 'id'), (SELECT MAX(id) FROM "Unit"))`);

  // Ресурси створюються в порядку RESOURCES: id = позиція + 1 (на це спирається scripts/make-lr2-data.ts)
  const resIds = new Map<string, number>();
  for (const r of RESOURCES) {
    const created = await prisma.resource.create({
      data: { code: r.code, name: r.name, unit: r.unit, kind: r.kind, sortOrder: r.sortOrder, energyKwhFactor: r.kwh, co2Factor: r.co2 },
    });
    resIds.set(r.code, created.id);
    if (r.price != null) {
      await prisma.tariff.createMany({
        data: PERIODS.map((p) => ({ resourceId: created.id, validFrom: date(p.from), validTo: date(p.to), price: Math.round(r.price! * p.k * 100) / 100 })),
      });
    }
  }
  await prisma.tariff.createMany({
    data: GENERATION_TARIFFS.map((t) => ({ resourceId: resIds.get(t.code)!, validFrom: date(t.from), validTo: date(t.to), price: t.price })),
  });

  await prisma.unitResource.createMany({
    data: LIMITS.map(([unitId, code, min, max, from]) => ({
      unitId,
      resourceId: resIds.get(code)!,
      minMonthly: min,
      maxMonthly: max,
      activeFrom: from ? date(from) : null,
    })),
  });

  // Первинна інформація береться з файлів prisma/data, а не генерується: так база після seed
  // точно збігається з таблицями звітів. Кнопка «Згенерувати дані» працює окремо (services/generation.ts).
  console.log('Завантаження даних з prisma/data...');
  const manual = new Set(MANUAL_LR1.map(([u, code, y, m]) => `${u}|${resIds.get(code)}|${y}|${m}`));
  const consumption: Prisma.ConsumptionCreateManyInput[] = [];
  for (const file of ['consumption-2016-2025.csv', 'generation-2023-2025.csv']) {
    for (const [year, unitId, code, ...months] of readData(file)) {
      const resourceId = resIds.get(code);
      if (resourceId == null) throw new Error(`Невідомий ресурс у ${file}: ${code}`);
      months.forEach((v, i) => {
        if (v === '') return;
        const isManual = manual.has(`${unitId}|${resourceId}|${year}|${i + 1}`);
        consumption.push({ unitId: Number(unitId), resourceId, year: Number(year), month: i + 1, value: v, isManual });
      });
    }
  }
  await prisma.consumption.createMany({ data: consumption });

  const temperature: Prisma.TemperatureCreateManyInput[] = [];
  for (const [year, ...months] of readData('temperature-2016-2025.csv')) {
    months.forEach((v, i) => v !== '' && temperature.push({ year: Number(year), month: i + 1, value: v }));
  }
  await prisma.temperature.createMany({ data: temperature });

  // ЛР2: відпрацьовані дні (перерви позначено як внесені вручну, щоб генерація їх не перезаписала),
  // загальні витрати і температура в приміщенні
  const isBreak = (d: { unitId: number; year: number; month: number }) =>
    BREAKS.some((b) => b.unitId === d.unitId && b.year === d.year && b.month === d.month);
  const days = readMonthly('working-days-2016-2025.csv');
  await prisma.workingDays.createMany({ data: days.map(({ value, ...d }) => ({ ...d, days: Number(value), isManual: isBreak(d) })) });
  const expenses = readMonthly('expenses-2016-2025.csv');
  await prisma.unitExpenses.createMany({ data: expenses.map(({ value, ...e }) => ({ ...e, amount: value })) });
  const indoor = readMonthly('indoor-temperature-2016-2025.csv');
  await prisma.indoorTemperature.createMany({ data: indoor });

  const manualCount = consumption.filter((c) => c.isManual).length;
  console.log(
    `Споживання: ${consumption.length} помісячних значень (${manualCount} внесено вручну), температура: ${temperature.length} міс., ` +
      `відпрацьовані дні: ${days.length}, витрати: ${expenses.length}, температура в приміщенні: ${indoor.length}.`,
  );

  console.log('Розрахунок енергетичних індикаторів...');
  const result = await calculate();
  console.log(`Готово: ${result.indicators} значень індикаторів, ${result.co2} записів викидів CO2.`);

  console.log('Демо-звіт ЛР3 з prisma/data/lr3-report.json...');
  const lr3 = await loadLr3Report(prisma, readLr3Report(resolve(dataDir, 'lr3-report.json')));
  console.log(`Збережені графіки: ${lr3.charts}, експертні коментарі: ${lr3.comments}, звіти: ${lr3.reports}.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
