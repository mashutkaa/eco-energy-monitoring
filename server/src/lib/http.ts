import type { ErrorRequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';

/** Помилка з HTTP-статусом і повідомленням українською для інтерфейсу. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new HttpError(404, `${what} не знайдено`);

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    res.status(400).json({ error: first?.message ?? 'Некоректні дані', issues: err.issues });
    return;
  }
  if (err instanceof Prisma.PrismaClientInitializationError || (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P1001')) {
    res.status(503).json({ error: 'База даних недоступна. Перевірте, чи запущено PostgreSQL (docker compose up -d) і чи виконано міграції.' });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({ error: 'Запис з такими даними вже існує' });
      return;
    }
    if (err.code === 'P2003') {
      res.status(409).json({ error: 'Запис використовується в інших таблицях, тому його не можна видалити' });
      return;
    }
    if (err.code === 'P2021') {
      res.status(503).json({ error: 'Таблиці не створено. Виконайте npm run db:migrate і npm run db:seed.' });
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({ error: 'Запис не знайдено' });
      return;
    }
  }
  console.error(err);
  res.status(500).json({ error: 'Внутрішня помилка сервера' });
};
