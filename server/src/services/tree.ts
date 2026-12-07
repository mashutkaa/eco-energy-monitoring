import { Prisma } from '@prisma/client';
import { prisma } from '../prisma.js';

/**
 * Листові одиниці піддерева (рекурсивний запит WITH RECURSIVE).
 * Якщо одиниця сама не має дочірніх, повертається вона ж.
 */
export async function leafIdsOf(unitId: number): Promise<number[]> {
  const rows = await prisma.$queryRaw<{ id: number }[]>(Prisma.sql`
    WITH RECURSIVE sub AS (
      SELECT id FROM "Unit" WHERE id = ${unitId}
      UNION ALL
      SELECT u.id FROM "Unit" u JOIN sub s ON u."parentId" = s.id
    )
    SELECT s.id FROM sub s
    WHERE NOT EXISTS (SELECT 1 FROM "Unit" c WHERE c."parentId" = s.id)
    ORDER BY s.id
  `);
  return rows.map((r) => Number(r.id));
}

/** Усі листові одиниці (без дочірніх). */
export async function allLeafIds(): Promise<number[]> {
  const rows = await prisma.unit.findMany({
    where: { children: { none: {} } },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  return rows.map((r) => r.id);
}

/** Чи є `ancestorId` предком (або самою) одиниці `unitId`. Потрібно, щоб не утворити цикл. */
export async function isInSubtree(ancestorId: number, unitId: number): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ id: number }[]>(Prisma.sql`
    WITH RECURSIVE sub AS (
      SELECT id FROM "Unit" WHERE id = ${ancestorId}
      UNION ALL
      SELECT u.id FROM "Unit" u JOIN sub s ON u."parentId" = s.id
    )
    SELECT id FROM sub WHERE id = ${unitId}
  `);
  return rows.length > 0;
}
