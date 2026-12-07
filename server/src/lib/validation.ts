import { z } from 'zod';
import { HttpError } from './http.js';

const FIELD_NAMES: Record<string, string> = {
  unitId: 'Підрозділ',
  resourceId: 'Ресурс',
  year: 'Рік',
  month: 'Місяць',
  value: 'Значення',
  mode: 'Режим',
  years: 'Роки',
  items: 'Перелік',
};

/** Українські повідомлення для типових помилок, для яких у схемах не задано власний текст. */
z.setErrorMap((issue, ctx) => {
  const key = issue.path.find((p): p is string => typeof p === 'string' && p in FIELD_NAMES);
  const field = key ? `«${FIELD_NAMES[key]}»: ` : '';
  switch (issue.code) {
    case z.ZodIssueCode.invalid_type:
      return { message: issue.received === 'undefined' ? `${field}обов'язкове поле` : `${field}некоректне значення` };
    case z.ZodIssueCode.invalid_enum_value:
      return { message: `${field}допустимі значення: ${issue.options.join(', ')}` };
    case z.ZodIssueCode.too_small:
      return { message: `${field}значення замале` };
    case z.ZodIssueCode.too_big:
      return { message: `${field}значення завелике` };
    case z.ZodIssueCode.invalid_string:
      return { message: `${field}некоректний формат` };
    default:
      return { message: ctx.defaultError === 'Required' ? `${field}обов'язкове поле` : `${field}некоректне значення` };
  }
});

export const idParam = z.coerce.number().int().positive();

export function parseId(raw: unknown): number {
  const r = idParam.safeParse(raw);
  if (!r.success) throw new HttpError(400, 'Некоректний ідентифікатор');
  return r.data;
}

/** Число, яке може прийти рядком з комою як десятковим роздільником. */
export const decimalInput = z.preprocess(
  (v) => (typeof v === 'string' ? Number(v.replace(/\s/g, '').replace(',', '.')) : v),
  z.number({ invalid_type_error: 'Очікується число' }).finite('Очікується число'),
);

export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата має бути у форматі РРРР-ММ-ДД')
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), 'Некоректна дата');

export const toDbDate = (s: string) => new Date(`${s}T00:00:00Z`);
export const fromDbDate = (d: Date) => d.toISOString().slice(0, 10);
