import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, type Unit } from '../api';

export interface TreeNode {
  unit: Unit;
  depth: number;
}

/** Одиниці в порядку обходу дерева (батько перед дочірніми) з глибиною вкладеності. */
export function buildTree(units: Unit[]): TreeNode[] {
  const out: TreeNode[] = [];
  const walk = (parentId: number | null, depth: number) => {
    for (const u of units.filter((x) => x.parentId === parentId)) {
      out.push({ unit: u, depth });
      walk(u.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** Пункти списку «Підрозділ»: корінь як «Усе підприємство», решта з відступами за глибиною. */
export function unitOptions(tree: TreeNode[]) {
  return tree.map(({ unit, depth }) => ({
    id: unit.id,
    label: depth === 0 ? 'Усе підприємство' : `${'   '.repeat(depth - 1)}${unit.name}`,
  }));
}

/** Після зміни структури, меж або споживання оновлюються всі залежні дані, зокрема стан розрахунку індикаторів. */
export function invalidateConsumption(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ['table'] });
  qc.invalidateQueries({ queryKey: ['summary'] });
  qc.invalidateQueries({ queryKey: ['calc-state'] });
  qc.invalidateQueries({ queryKey: ['input-units'] });
  qc.invalidateQueries({ queryKey: ['series'] });
}

/** Структурні одиниці підприємства і похідні від них дерево, корінь та листові підрозділи. */
export function useUnits() {
  const query = useQuery({ queryKey: ['units'], queryFn: api.units });
  const units = query.data;
  const derived = useMemo(() => {
    const list = units ?? [];
    const tree = buildTree(list);
    return {
      tree,
      byId: new Map(list.map((u) => [u.id, u])),
      root: list.find((u) => u.parentId === null),
      /** Листові підрозділи: тільки для них задаються межі та вносяться дані вручну */
      leaves: list.filter((u) => !u.hasChildren && u.parentId !== null),
      options: unitOptions(tree),
    };
  }, [units]);
  return { query, ...derived };
}

/** Додавання і видалення структурних одиниць. */
export function useUnitActions({ onCreated, onDeleted }: { onCreated?: () => void; onDeleted?: () => void } = {}) {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['units'] });
    qc.invalidateQueries({ queryKey: ['unit-resources'] });
    invalidateConsumption(qc);
  };
  const create = useMutation({
    mutationFn: api.createUnit,
    onSuccess: () => {
      onCreated?.();
      invalidate();
    },
  });
  const remove = useMutation({
    mutationFn: api.deleteUnit,
    onSuccess: () => {
      onDeleted?.();
      invalidate();
    },
  });
  return { create, remove };
}
