import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Prisma, UnitType } from '@prisma/client';
import { prisma } from '../src/prisma.js';

const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), 'data');

const RESOURCES = [
  { code: 'ELECTRICITY', name: 'Електроенергія', unit: 'кВт·год', price: 8.2 },
  { code: 'HEAT', name: 'Теплова енергія', unit: 'Гкал', price: 3400 },
  { code: 'GAS', name: 'Природний газ', unit: 'м³', price: 19.5 },
  { code: 'COLD_WATER', name: 'Холодна вода', unit: 'м³', price: 36 },
  { code: 'SEWAGE', name: 'Водовідведення', unit: 'м³', price: 30 },
  { code: 'DIESEL', name: 'Дизельне паливо', unit: 'л', price: 56 },
  { code: 'PETROL', name: 'Бензин', unit: 'л', price: 58 },
  { code: 'LUBRICANTS', name: 'Мастильні матеріали', unit: 'л', price: 180 },
  { code: 'SOLID_WASTE', name: 'Тверді побутові відходи', unit: 'м³', price: 520 },
  { code: 'PRODUCTION', name: 'Обсяги виробництва продукції', unit: 'тис. грн', price: null },
] as const;

/** Періоди дії тарифів і коефіцієнт відносно останнього періоду (умовні значення). */
const PERIODS = [
  { from: '2016-01-01', to: '2018-12-31', k: 0.4 },
  { from: '2019-01-01', to: '2021-12-31', k: 0.55 },
  { from: '2022-01-01', to: '2023-12-31', k: 0.86 },
  { from: '2024-01-01', to: '2026-12-31', k: 1 },
];

const UNITS: { id: number; name: string; type: UnitType; parentId: number | null }[] = [
  { id: 1, name: 'ТОВ «Дніпровський хлібокомбінат №5»', type: 'ENTERPRISE', parentId: null },
  { id: 2, name: 'Адміністративно-побутовий корпус', type: 'DIVISION', parentId: 1 },
  { id: 3, name: 'Виробництво', type: 'DIVISION', parentId: 1 },
  { id: 4, name: 'Хлібопекарський цех', type: 'DIVISION', parentId: 3 },
  { id: 5, name: 'Склад борошна і сировини', type: 'DIVISION', parentId: 3 },
  { id: 6, name: 'Відділ збуту', type: 'DIVISION', parentId: 1 },
  { id: 7, name: 'Експедиція', type: 'DIVISION', parentId: 6 },
  { id: 8, name: 'Автогараж', type: 'DIVISION', parentId: 6 },
];

/** Межі генерації на місяць: [код одиниці, код ресурсу, мін, макс]. Для тепла - межі січня. */
const LIMITS: [number, string, number, number][] = [
  [2, 'ELECTRICITY', 3150, 5250],
  [2, 'HEAT', 40, 66],
  [2, 'COLD_WATER', 270, 450],
  [2, 'SEWAGE', 276, 460],
  [2, 'SOLID_WASTE', 6, 10],
  [4, 'ELECTRICITY', 19530, 32550],
  [4, 'GAS', 28500, 47500],
  [4, 'COLD_WATER', 630, 1050],
  [4, 'SEWAGE', 587, 978],
  [4, 'SOLID_WASTE', 13, 22],
  [4, 'PRODUCTION', 4875, 8125],
  [5, 'ELECTRICITY', 2205, 3675],
  [5, 'HEAT', 14, 24],
  [7, 'ELECTRICITY', 2835, 4725],
  [7, 'HEAT', 18, 30],
  [7, 'SOLID_WASTE', 5, 8],
  [8, 'ELECTRICITY', 3780, 6300],
  [8, 'DIESEL', 2400, 4000],
  [8, 'PETROL', 450, 750],
  [8, 'LUBRICANTS', 34, 56],
];

/**
 * Значення, внесені вручну під час виконання ЛР1 (рис. 9-10 звіту): хлібопекарський цех, 2025 рік.
 * [код одиниці, код ресурсу, рік, місяць]. У фікстурі вони вже є, тут лише позначаються isManual.
 */
const MANUAL: [number, string, number, number][] = [
  [4, 'ELECTRICITY', 2025, 1],
  [4, 'GAS', 2025, 2],
  [4, 'PRODUCTION', 2025, 3],
];

const date = (s: string) => new Date(`${s}T00:00:00Z`);

/** Рядки CSV-фікстури без коментарів і заголовка, поділені на клітинки. */
function readData(name: string): string[][] {
  return readFileSync(resolve(dataDir, name), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#'))
    .slice(1)
    .map((l) => l.split(';'));
}

async function main() {
  console.log('Очищення таблиць...');
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Consumption", "UnitResource", "Tariff", "Temperature", "Unit", "Resource", "Enterprise" RESTART IDENTITY CASCADE',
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

  const resIds = new Map<string, number>();
  for (const [i, r] of RESOURCES.entries()) {
    const created = await prisma.resource.create({
      data: {
        code: r.code,
        name: r.name,
        unit: r.unit,
        kind: r.code === 'PRODUCTION' ? 'PRODUCTION' : 'CONSUMPTION',
        sortOrder: (i + 1) * 10,
      },
    });
    resIds.set(r.code, created.id);
    if (r.price != null) {
      await prisma.tariff.createMany({
        data: PERIODS.map((p) => ({
          resourceId: created.id,
          validFrom: date(p.from),
          validTo: date(p.to),
          price: Math.round(r.price * p.k * 100) / 100,
        })),
      });
    }
  }

  await prisma.unitResource.createMany({
    data: LIMITS.map(([unitId, code, min, max]) => ({ unitId, resourceId: resIds.get(code)!, minMonthly: min, maxMonthly: max })),
  });

  // Первинна інформація за 2016-2025 береться з фікстури, а не генерується: так база
  // після seed точно збігається з таблицями звіту ЛР1. Кнопка «Згенерувати дані» в застосунку
  // працює окремо (детермінований генератор services/generation.ts).
  console.log('Завантаження споживання за 2016-2025 з prisma/data...');
  const manual = new Set(MANUAL.map(([u, code, y, m]) => `${u}|${resIds.get(code)}|${y}|${m}`));
  const consumption: Prisma.ConsumptionCreateManyInput[] = [];
  for (const [year, unitId, code, ...months] of readData('consumption-2016-2025.csv')) {
    const resourceId = resIds.get(code);
    if (resourceId == null) throw new Error(`Невідомий ресурс у фікстурі: ${code}`);
    months.forEach((v, i) => {
      if (v === '') return;
      const key = `${unitId}|${resourceId}|${year}|${i + 1}`;
      consumption.push({ unitId: Number(unitId), resourceId, year: Number(year), month: i + 1, value: v, isManual: manual.has(key) });
    });
  }
  await prisma.consumption.createMany({ data: consumption });

  const temperature: Prisma.TemperatureCreateManyInput[] = [];
  for (const [year, ...months] of readData('temperature-2016-2025.csv')) {
    months.forEach((v, i) => v !== '' && temperature.push({ year: Number(year), month: i + 1, value: v }));
  }
  await prisma.temperature.createMany({ data: temperature });

  const units = new Set(consumption.map((c) => c.unitId)).size;
  const manualCount = consumption.filter((c) => c.isManual).length;
  console.log(`Готово: ${consumption.length} помісячних значень для ${units} підрозділів (${manualCount} внесено вручну), температура: ${temperature.length} міс.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
