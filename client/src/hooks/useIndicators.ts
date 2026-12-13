import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, type InputUnit, type SeriesKind } from '../api';

/** Стан розрахунку застаріває після будь-якої зміни даних, тому перевіряється при кожному відкритті сторінки. */
export function invalidateCalcState(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ['calc-state'] });
}

/**
 * Час останнього розрахунку, чи змінились дані після нього і чи йде розрахунок зараз.
 * Поки розрахунок іде (зокрема запущений з іншої вкладки), стан опитується щосекунди.
 */
export function useCalcState() {
  return useQuery({
    queryKey: ['calc-state'],
    queryFn: api.calcState,
    staleTime: 0,
    refetchInterval: (q) => (q.state.data?.running ? 1000 : false),
  });
}

/** Перерахунок усіх індикаторів; після нього оновлюються всі вкладки. */
export function useRecalculate() {
  const qc = useQueryClient();
  const state = useCalcState();
  const mutation = useMutation({
    mutationKey: ['calculate'],
    mutationFn: api.calculate,
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['indicators'] });
      invalidateCalcState(qc);
    },
  });
  // Після завершення розрахунку, запущеного не з цієї вкладки, теж треба оновити таблиці
  const busy = mutation.isPending || Boolean(state.data?.running);
  return { state, mutation, busy };
}

export function useDailyIndicators(unitId: number | null, year: number, resourceId: number | undefined) {
  return useQuery({
    queryKey: ['indicators', 'daily', unitId, year, resourceId],
    queryFn: () => api.daily(unitId!, year, resourceId),
    enabled: unitId != null,
  });
}

export function useBuildingIndicators(unitId: number | null, year: number) {
  return useQuery({
    queryKey: ['indicators', 'buildings', unitId, year],
    queryFn: () => api.buildings(unitId!, year),
    enabled: unitId != null,
  });
}

export function useEnterpriseIndicators(unitId: number | null, year: number) {
  return useQuery({
    queryKey: ['indicators', 'enterprise', unitId, year],
    queryFn: () => api.enterpriseIndicators(unitId!, year),
    enabled: unitId != null,
  });
}

/* ---------------- Вхідні дані ---------------- */

export function useInputUnits() {
  return useQuery({ queryKey: ['input-units'], queryFn: api.inputUnits });
}

export function useSaveInputUnits() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (items: Omit<InputUnit, 'name' | 'parentId' | 'isLeaf'>[]) => api.saveInputUnits(items),
    // Чекаємо на оновлені дані, щоб чернетка не змінилась на старі значення
    onSuccess: () => {
      invalidateCalcState(qc);
      return qc.invalidateQueries({ queryKey: ['input-units'] });
    },
  });
}

export function useSeries(unitId: number | null, kind: SeriesKind) {
  return useQuery({
    queryKey: ['series', unitId, kind],
    queryFn: () => api.series(unitId!, kind),
    enabled: unitId != null,
  });
}

export function useSaveSeries(unitId: number | null, kind: SeriesKind) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (items: { year: number; month: number; value: number }[]) => api.saveSeries(unitId!, kind, items),
    onSuccess: () => {
      invalidateCalcState(qc);
      return qc.invalidateQueries({ queryKey: ['series', unitId, kind] });
    },
  });
}
