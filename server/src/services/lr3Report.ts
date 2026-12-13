/**
 * Демо-звіт ЛР3 у файлі prisma/data/lr3-report.json: збережені графіки, експертні коментарі і звіти.
 * seed завантажує файл у БД, `npm run report:save` записує поточний стан БД назад у файл.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Prisma, type ChartType, type PrismaClient } from '@prisma/client';

export interface Lr3ReportFile {
  reports: { title: string; charts: number[] }[];
  charts: {
    ref: number;
    type: ChartType;
    title: string;
    params: Prisma.JsonObject;
    overrides: Prisma.JsonArray | null;
    comments: { text: string; createdAt: string }[];
  }[];
}

export const readLr3Report = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as Lr3ReportFile;

/** Записати графіки і звіти з файлу в порожні таблиці; повертає кількість графіків, коментарів і звітів. */
export async function loadLr3Report(db: PrismaClient, file: Lr3ReportFile) {
  const ids = new Map<number, number>();
  let comments = 0;
  for (const c of file.charts) {
    const chart = await db.savedChart.create({
      data: {
        type: c.type,
        title: c.title,
        params: c.params,
        overrides: c.overrides?.length ? c.overrides : Prisma.DbNull,
        comments: { create: c.comments.map((m) => ({ text: m.text, createdAt: new Date(m.createdAt) })) },
      },
    });
    ids.set(c.ref, chart.id);
    comments += c.comments.length;
  }
  for (const r of file.reports) {
    await db.report.create({
      data: {
        title: r.title,
        figures: {
          create: r.charts.map((ref, i) => {
            const chartId = ids.get(ref);
            if (chartId == null) throw new Error(`Звіт «${r.title}»: немає графіка з ref ${ref}`);
            return { chartId, position: i + 1 };
          }),
        },
      },
    });
  }
  return { charts: file.charts.length, comments, reports: file.reports.length };
}

/** jsonb у Postgres переставляє ключі: впорядковуємо, щоб файл не змінювався без потреби */
const PARAM_KEYS = ['unitId', 'resourceId', 'from', 'to', 'year', 'by', 'units', 'production'];
const OVERRIDE_KEYS = ['series', 'x', 'value', 'original'];
function ordered<T extends Prisma.JsonObject>(o: T, keys: string[]): T {
  const rest = Object.keys(o).filter((k) => !keys.includes(k)).sort();
  return Object.fromEntries([...keys, ...rest].filter((k) => k in o).map((k) => [k, o[k]])) as T;
}

/** Поточні графіки, коментарі і звіти з БД у форматі файлу (ref - порядковий номер графіка). */
export async function dumpLr3Report(db: PrismaClient): Promise<Lr3ReportFile> {
  const charts = await db.savedChart.findMany({ orderBy: { id: 'asc' }, include: { comments: { orderBy: { createdAt: 'asc' } } } });
  const ref = new Map(charts.map((c, i) => [c.id, i + 1]));
  const reports = await db.report.findMany({ orderBy: { id: 'asc' }, include: { figures: { orderBy: { position: 'asc' } } } });
  return {
    reports: reports.map((r) => ({ title: r.title, charts: r.figures.map((f) => ref.get(f.chartId)!) })),
    charts: charts.map((c) => ({
      ref: ref.get(c.id)!,
      type: c.type,
      title: c.title,
      params: ordered(c.params as Prisma.JsonObject, PARAM_KEYS),
      overrides: c.overrides == null ? null : (c.overrides as Prisma.JsonObject[]).map((o) => ordered(o, OVERRIDE_KEYS)),
      comments: c.comments.map((m) => ({ text: m.text, createdAt: m.createdAt.toISOString() })),
    })),
  };
}

export const writeLr3Report = (path: string, file: Lr3ReportFile) => writeFileSync(path, JSON.stringify(file, null, 2) + '\n');
