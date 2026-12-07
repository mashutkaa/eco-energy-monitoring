import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { HttpError, notFound } from '../lib/http.js';
import { decimalInput, parseId } from '../lib/validation.js';
import { isInSubtree } from '../services/tree.js';

const unitType = z.enum(['ENTERPRISE', 'DIVISION', 'BUILDING', 'EQUIPMENT'], {
  errorMap: () => ({ message: 'Оберіть тип структурної одиниці' }),
});

const createBody = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву структурної одиниці'),
  type: unitType.exclude(['ENTERPRISE'], { errorMap: () => ({ message: 'Підприємство може бути лише одне' }) }),
  parentId: z.number({ required_error: 'Оберіть одиницю верхнього рівня' }).int().positive(),
});

const updateBody = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву структурної одиниці'),
  type: unitType,
  parentId: z.number().int().positive().nullable(),
});

const resourcesBody = z.object({
  items: z.array(
    z
      .object({ resourceId: z.number().int().positive(), minMonthly: decimalInput, maxMonthly: decimalInput })
      .refine((x) => x.minMonthly >= 0 && x.maxMonthly >= 0, 'Межі не можуть бути від’ємними')
      .refine((x) => x.minMonthly <= x.maxMonthly, 'Мінімум не може бути більшим за максимум'),
  ),
});

export const unitsRouter = Router();

async function serialize() {
  const units = await prisma.unit.findMany({
    orderBy: { id: 'asc' },
    include: { _count: { select: { children: true } } },
  });
  return units.map(({ _count, ...u }) => ({ ...u, hasChildren: _count.children > 0 }));
}

unitsRouter.get('/', async (_req, res) => {
  res.json(await serialize());
});

unitsRouter.get('/:id', async (req, res) => {
  const u = await prisma.unit.findUnique({ where: { id: parseId(req.params.id) } });
  if (!u) throw notFound('Структурну одиницю');
  res.json(u);
});

unitsRouter.post('/', async (req, res) => {
  const data = createBody.parse(req.body);
  const parent = await prisma.unit.findUnique({ where: { id: data.parentId } });
  if (!parent) throw new HttpError(400, 'Одиницю верхнього рівня не знайдено');
  if (parent.type === 'EQUIPMENT') throw new HttpError(400, 'Обладнання не може мати дочірніх одиниць');
  // Нова одиниця робить батьківську проміжною: її власні межі генерації і дані більше не використовуються.
  const unit = await prisma.unit.create({ data: { ...data, enterpriseId: parent.enterpriseId } });
  res.status(201).json(unit);
});

unitsRouter.put('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const data = updateBody.parse(req.body);
  const unit = await prisma.unit.findUnique({ where: { id } });
  if (!unit) throw notFound('Структурну одиницю');
  if ((unit.parentId === null) !== (data.parentId === null)) {
    throw new HttpError(400, 'Кореневою може бути лише одиниця типу «Підприємство»');
  }
  if (data.parentId !== null && (await isInSubtree(id, data.parentId))) {
    throw new HttpError(409, 'Одиниця не може підпорядковуватися самій собі або своїй дочірній одиниці');
  }
  res.json(await prisma.unit.update({ where: { id }, data }));
});

unitsRouter.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const unit = await prisma.unit.findUnique({ where: { id }, include: { _count: { select: { children: true } } } });
  if (!unit) throw notFound('Структурну одиницю');
  if (unit._count.children > 0) {
    throw new HttpError(409, 'Не можна видалити одиницю, у якої є дочірні. Спершу видаліть або перенесіть їх.');
  }
  if (unit.parentId === null) throw new HttpError(409, 'Кореневу одиницю підприємства видаляти не можна');
  await prisma.unit.delete({ where: { id } });
  res.status(204).end();
});

/** Ресурси підрозділу: усі ресурси з ознакою обліку і межами генерації. */
unitsRouter.get('/:id/resources', async (req, res) => {
  const id = parseId(req.params.id);
  const unit = await prisma.unit.findUnique({ where: { id } });
  if (!unit) throw notFound('Структурну одиницю');
  const [resources, links] = await Promise.all([
    prisma.resource.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] }),
    prisma.unitResource.findMany({ where: { unitId: id } }),
  ]);
  const byRes = new Map(links.map((l) => [l.resourceId, l]));
  res.json(
    resources.map((r) => {
      const l = byRes.get(r.id);
      return {
        resourceId: r.id,
        name: r.name,
        unit: r.unit,
        kind: r.kind,
        tracked: Boolean(l),
        minMonthly: l ? Number(l.minMonthly) : null,
        maxMonthly: l ? Number(l.maxMonthly) : null,
      };
    }),
  );
});

/** Повністю замінює перелік ресурсів підрозділу та межі генерації. */
unitsRouter.put('/:id/resources', async (req, res) => {
  const id = parseId(req.params.id);
  const { items } = resourcesBody.parse(req.body);
  const unit = await prisma.unit.findUnique({ where: { id }, include: { _count: { select: { children: true } } } });
  if (!unit) throw notFound('Структурну одиницю');
  if (unit._count.children > 0) {
    throw new HttpError(409, 'Межі задаються лише для листових одиниць. Дані проміжних одиниць підсумовуються.');
  }
  await prisma.$transaction([
    prisma.unitResource.deleteMany({ where: { unitId: id } }),
    prisma.unitResource.createMany({
      data: items.map((i) => ({ unitId: id, resourceId: i.resourceId, minMonthly: i.minMonthly, maxMonthly: i.maxMonthly })),
    }),
  ]);
  res.json({ ok: true, count: items.length });
});
