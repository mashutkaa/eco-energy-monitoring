import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Mode } from '../api';
import { parseNum } from '../format';
import { invalidateConsumption } from './useUnits';

export const cellKey = (resourceId: number, monthIdx: number) => `${resourceId}|${monthIdx}`;

interface Params {
  unitId: number | null;
  /** Для кореня генерація йде по всьому підприємству (unitIds не передаються) */
  isRoot: boolean;
  year: number;
  mode: Mode;
}

/**
 * Дані сторінки «Споживання»: табл. 1.7, підсумки за рік, генерація і ручне введення.
 * Чернетка ручного введення зберігає лише змінені клітинки (ключ cellKey).
 */
export function useConsumptionTable({ unitId, isRoot, year, mode }: Params) {
  const qc = useQueryClient();
  const refresh = () => invalidateConsumption(qc);

  const table = useQuery({
    queryKey: ['table', unitId, year, mode],
    queryFn: () => api.table(unitId!, year, mode),
    enabled: unitId != null,
  });
  const summary = useQuery({
    queryKey: ['summary', unitId, year],
    queryFn: () => api.summary(unitId!, year),
    enabled: unitId != null,
  });

  const generate = useMutation({
    mutationFn: () => api.generate({ years: [year], unitIds: isRoot ? undefined : [unitId!] }),
    onSettled: refresh,
  });

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});

  // Зміни ручного введення: лише ті, що відрізняються від збережених значень
  const changes = useMemo(() => {
    if (!editing || !table.data) return { items: [], invalid: 0 };
    let invalid = 0;
    const items: { resourceId: number; month: number; value: number }[] = [];
    for (const row of table.data.rows) {
      if (row.resourceId == null) continue;
      row.months.forEach((orig, i) => {
        const raw = draft[cellKey(row.resourceId!, i)];
        if (raw === undefined) return;
        const v = parseNum(raw);
        if (v == null || v < 0) {
          if (raw.trim() !== '' || orig != null) invalid++;
          return;
        }
        if (v !== orig) items.push({ resourceId: row.resourceId!, month: i + 1, value: v });
      });
    }
    return { items, invalid };
  }, [draft, editing, table.data]);

  const saveManual = useMutation({
    mutationFn: () => api.saveManual(changes.items.map((c) => ({ ...c, unitId: unitId!, year }))),
    onSuccess: () => {
      setEditing(false);
      setDraft({});
      refresh();
    },
  });

  const startEdit = () => {
    setDraft({});
    saveManual.reset();
    setEditing(true);
  };
  const cancelEdit = () => {
    setEditing(false);
    setDraft({});
    saveManual.reset();
  };
  const setCell = (key: string, value: string) => setDraft((d) => ({ ...d, [key]: value }));

  return { table, summary, generate, editing, draft, changes, saveManual, startEdit, cancelEdit, setCell };
}
