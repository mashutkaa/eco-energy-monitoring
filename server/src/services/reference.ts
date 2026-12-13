/**
 * Довідкові дані підприємства: seed, разовий скрипт scripts/make-lr2-data.ts і генератор (межі витрат, коефіцієнт періоду).
 * Усі значення умовні («введені дані» звітів ЛР1 і ЛР2) і редагуються в інтерфейсі.
 *
 * Порядок RESOURCES задає їхні id у базі (seed очищує таблиці з RESTART IDENTITY):
 * нові ресурси ЛР2 додано в кінець, щоб id ресурсів ЛР1 не змінились.
 */
import type { ResourceKind, UnitType, WorkSchedule } from '@prisma/client';

export interface ResourceDef {
  code: string;
  name: string;
  unit: string;
  kind: ResourceKind;
  sortOrder: number;
  /** Тариф останнього періоду, грн за одиницю (null - без тарифу) */
  price: number | null;
  /** кВт·год на одиницю ресурсу */
  kwh: number | null;
  /** кг CO2 на одиницю ресурсу */
  co2: number | null;
}

/*
 * Коефіцієнти CO2:
 *   електроенергія 0,316 кг/кВт·год і теплова енергія 381 кг/Гкал - загальнодержавні зважені коефіцієнти
 *   викидів парникових газів від споживання кінцевої енергії (постанова КМУ № 156 від 05.02.2026);
 *   газ, дизель, бензин - IPCC 2006 (56,1; 74,1; 69,3 т CO2/ТДж) і нижча теплота згоряння;
 *   СЕС і утилізоване тепло - 0 (відновлюване джерело і вторинне тепло без додаткового палива).
 * Вода, водовідведення, ТПВ і мастильні матеріали не є енергоресурсами: коефіцієнтів немає.
 */
export const RESOURCES: ResourceDef[] = [
  { code: 'ELECTRICITY', name: 'Електроенергія', unit: 'кВт·год', kind: 'CONSUMPTION', sortOrder: 10, price: 8.2, kwh: 1, co2: 0.316 },
  { code: 'HEAT', name: 'Теплова енергія', unit: 'Гкал', kind: 'CONSUMPTION', sortOrder: 20, price: 3400, kwh: 1163, co2: 381 },
  { code: 'GAS', name: 'Природний газ', unit: 'м³', kind: 'CONSUMPTION', sortOrder: 30, price: 19.5, kwh: 9.31, co2: 1.88 },
  { code: 'COLD_WATER', name: 'Холодна вода', unit: 'м³', kind: 'CONSUMPTION', sortOrder: 40, price: 36, kwh: null, co2: null },
  { code: 'SEWAGE', name: 'Водовідведення', unit: 'м³', kind: 'CONSUMPTION', sortOrder: 50, price: 30, kwh: null, co2: null },
  { code: 'DIESEL', name: 'Дизельне паливо', unit: 'л', kind: 'CONSUMPTION', sortOrder: 60, price: 56, kwh: 10, co2: 2.68 },
  { code: 'PETROL', name: 'Бензин', unit: 'л', kind: 'CONSUMPTION', sortOrder: 70, price: 58, kwh: 8.9, co2: 2.3 },
  { code: 'LUBRICANTS', name: 'Мастильні матеріали', unit: 'л', kind: 'CONSUMPTION', sortOrder: 80, price: 180, kwh: null, co2: null },
  { code: 'SOLID_WASTE', name: 'Тверді побутові відходи', unit: 'м³', kind: 'CONSUMPTION', sortOrder: 90, price: 520, kwh: null, co2: null },
  { code: 'PRODUCTION', name: 'Обсяги виробництва продукції', unit: 'тис. грн', kind: 'PRODUCTION', sortOrder: 100, price: null, kwh: null, co2: null },
  // ЛР2: власна генерація (п. 2 і 3 переліку ресурсів ЛР1)
  { code: 'SOLAR', name: 'Виробництво електроенергії (СЕС)', unit: 'кВт·год', kind: 'GENERATION', sortOrder: 15, price: null, kwh: 1, co2: 0 },
  {
    code: 'HEAT_RECOVERY',
    name: 'Виробництво теплової енергії на власні потреби',
    unit: 'Гкал',
    kind: 'GENERATION',
    sortOrder: 25,
    price: null,
    kwh: 1163,
    co2: 0,
  },
];

/** id ресурсу в базі після seed: позиція в RESOURCES + 1. */
export const resourceIdOf = (code: string) => {
  const i = RESOURCES.findIndex((r) => r.code === code);
  if (i < 0) throw new Error(`Невідомий ресурс ${code}`);
  return i + 1;
};

/** Періоди дії тарифів і коефіцієнт відносно останнього періоду (умовні значення). Ним же індексуються загальні витрати. */
export const PERIODS = [
  { from: '2016-01-01', to: '2018-12-31', k: 0.4 },
  { from: '2019-01-01', to: '2021-12-31', k: 0.55 },
  { from: '2022-01-01', to: '2023-12-31', k: 0.86 },
  { from: '2024-01-01', to: '2026-12-31', k: 1 },
];

export const periodK = (year: number) => {
  const p = PERIODS.find((x) => Number(x.from.slice(0, 4)) <= year && year <= Number(x.to.slice(0, 4)));
  return p ? p.k : year < 2016 ? PERIODS[0].k : PERIODS[PERIODS.length - 1].k;
};

/** Тарифи власної генерації - собівартість виробленої одиниці, діють з початку генерації. */
export const GENERATION_TARIFFS = [
  { code: 'SOLAR', from: '2023-04-01', to: '2026-12-31', price: 2.5 },
  { code: 'HEAT_RECOVERY', from: '2024-10-01', to: '2026-12-31', price: 650 },
];

export interface UnitDef {
  id: number;
  name: string;
  type: UnitType;
  parentId: number | null;
  heatedArea?: number;
  litArea?: number;
  staffCount?: number;
  workSchedule?: WorkSchedule;
}

/** Структура підприємства. Площі, працівники і графік (ЛР2) задано для листових підрозділів. */
export const UNITS: UnitDef[] = [
  { id: 1, name: 'ТОВ «Дніпровський хлібокомбінат №5»', type: 'ENTERPRISE', parentId: null },
  { id: 2, name: 'Адміністративно-побутовий корпус', type: 'DIVISION', parentId: 1, heatedArea: 1200, litArea: 1200, staffCount: 35, workSchedule: 'WEEKDAYS' },
  { id: 3, name: 'Виробництво', type: 'DIVISION', parentId: 1 },
  { id: 4, name: 'Хлібопекарський цех', type: 'DIVISION', parentId: 3, litArea: 2400, staffCount: 110, workSchedule: 'ALL_DAYS' },
  { id: 5, name: 'Склад борошна і сировини', type: 'DIVISION', parentId: 3, heatedArea: 1800, litArea: 1800, staffCount: 12, workSchedule: 'WEEKDAYS' },
  { id: 6, name: 'Відділ збуту', type: 'DIVISION', parentId: 1 },
  { id: 7, name: 'Експедиція', type: 'DIVISION', parentId: 6, heatedArea: 900, litArea: 900, staffCount: 20, workSchedule: 'ALL_DAYS' },
  { id: 8, name: 'Автогараж', type: 'DIVISION', parentId: 6, litArea: 600, staffCount: 19, workSchedule: 'ALL_DAYS' },
];

/**
 * Межі генерації на місяць: [код одиниці, код ресурсу, мін, макс, activeFrom].
 * Для тепла і утилізованого тепла межі задано для січня, для СЕС - для липня (пікові місяці).
 */
export const LIMITS: [number, string, number, number, string?][] = [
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
  [4, 'SOLAR', 6600, 7400, '2023-04-01'],
  [4, 'HEAT_RECOVERY', 10, 14, '2024-10-01'],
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

/** Загальні витрати підрозділу на місяць у цінах 2024-2026 рр., грн: [мін, макс]. Множаться на periodK(рік). */
export const EXPENSE_LIMITS: Record<number, [number, number]> = {
  2: [900_000, 1_300_000],
  4: [3_800_000, 5_200_000],
  5: [350_000, 500_000],
  7: [400_000, 600_000],
  8: [500_000, 800_000],
};

/** Перерви в роботі: 0 відпрацьованих днів, записів споживання немає (ремонт складу, простій автогаража). */
export const BREAKS: { unitId: number; year: number; month: number; reason: string }[] = [
  { unitId: 5, year: 2018, month: 3, reason: 'ремонт' },
  { unitId: 8, year: 2020, month: 7, reason: 'простій' },
];

/**
 * Значення, внесені вручну під час виконання ЛР1 (рис. 9-10 звіту): хлібопекарський цех, 2025 рік.
 * [код одиниці, код ресурсу, рік, місяць]. У фікстурі вони вже є, seed лише позначає isManual.
 */
export const MANUAL_LR1: [number, string, number, number][] = [
  [4, 'ELECTRICITY', 2025, 1],
  [4, 'GAS', 2025, 2],
  [4, 'PRODUCTION', 2025, 3],
];

export const YEARS = Array.from({ length: 10 }, (_, i) => 2016 + i);
