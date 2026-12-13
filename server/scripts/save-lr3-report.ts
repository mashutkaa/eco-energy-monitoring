/**
 * npm run report:save - записати збережені графіки, експертні коментарі і звіти з БД
 * у prisma/data/lr3-report.json, щоб `npm run db:reset` їх відновлював.
 */
import 'dotenv/config';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prisma } from '../src/prisma.js';
import { dumpLr3Report, writeLr3Report } from '../src/services/lr3Report.js';

const path = resolve(dirname(fileURLToPath(import.meta.url)), '../prisma/data/lr3-report.json');

async function main() {
  const file = await dumpLr3Report(prisma);
  writeLr3Report(path, file);
  const comments = file.charts.reduce((s, c) => s + c.comments.length, 0);
  console.log(`Записано у prisma/data/lr3-report.json: ${file.charts.length} графіків, ${comments} коментарів, ${file.reports.length} звітів.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
