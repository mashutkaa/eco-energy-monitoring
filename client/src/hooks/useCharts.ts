import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type ChartParams, type ChartType, type Override } from '../api';

/** Дані графіка з сервера (агрегація там же). Попередній графік лишається на екрані, поки вантажиться новий. */
export function useChartData(type: ChartType, params: ChartParams | null) {
  return useQuery({
    queryKey: ['chart', type, params],
    queryFn: () => api.chart(type, params!),
    enabled: params != null,
    placeholderData: keepPreviousData,
  });
}

export function useSavedChart(id: number | null) {
  return useQuery({ queryKey: ['saved-chart', id], queryFn: () => api.savedChart(id!), enabled: id != null });
}

export function useSavedCharts() {
  return useQuery({ queryKey: ['saved-charts'], queryFn: api.savedCharts });
}

/** Зберегти графік: новий або оновити наявний (параметри, назва, зміни експерта). */
export function useSaveChart() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { id: number | null; type: ChartType; title: string; params: ChartParams; overrides: Override[] | null }) =>
      b.id == null ? api.createChart(b) : api.updateChart(b.id, { type: b.type, title: b.title, params: b.params, overrides: b.overrides }),
    onSuccess: (c) => {
      qc.setQueryData(['saved-chart', c.id], c);
      qc.invalidateQueries({ queryKey: ['saved-charts'] });
      qc.invalidateQueries({ queryKey: ['report'] });
    },
  });
}

export function useComments(chartId: number | null) {
  const qc = useQueryClient();
  const refresh = () => {
    // Графік міг щойно зберегтися разом з першим коментарем: оновлюємо всі збережені графіки
    qc.invalidateQueries({ queryKey: ['saved-chart'] });
    qc.invalidateQueries({ queryKey: ['saved-charts'] });
    qc.invalidateQueries({ queryKey: ['report'] });
  };
  const add = useMutation({ mutationFn: (b: { chartId: number; text: string }) => api.addComment(b.chartId, b.text), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (id: number) => api.deleteComment(chartId!, id), onSuccess: refresh });
  return { add, remove };
}

export function useReports() {
  return useQuery({ queryKey: ['reports'], queryFn: api.reports });
}

export function useReport(id: number | null) {
  return useQuery({ queryKey: ['report', id], queryFn: () => api.report(id!), enabled: id != null });
}

/** Додати графік до звіту: до першого звіту, а якщо звітів немає - до нового «Звіт». */
export function useAddToReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (chartId: number) => {
      const reports = await api.reports();
      const target = reports[0] ?? (await api.createReport('Звіт'));
      return api.addFigure(target.id, chartId);
    },
    onSuccess: (r) => {
      qc.setQueryData(['report', r.id], r);
      qc.invalidateQueries({ queryKey: ['reports'] });
      qc.invalidateQueries({ queryKey: ['saved-charts'] });
    },
  });
}

export function useReportActions(reportId: number | null) {
  const qc = useQueryClient();
  const set = (r: Awaited<ReturnType<typeof api.report>>) => {
    qc.setQueryData(['report', r.id], r);
    qc.invalidateQueries({ queryKey: ['reports'] });
  };
  return {
    move: useMutation({ mutationFn: (b: { figureId: number; dir: 'up' | 'down' }) => api.moveFigure(reportId!, b.figureId, b.dir), onSuccess: set }),
    remove: useMutation({ mutationFn: (figureId: number) => api.removeFigure(reportId!, figureId), onSuccess: set }),
    rename: useMutation({
      mutationFn: (title: string) => api.renameReport(reportId!, title),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['report', reportId] });
        qc.invalidateQueries({ queryKey: ['reports'] });
      },
    }),
    renameChart: useMutation({
      mutationFn: (b: { chartId: number; title: string }) => api.updateChart(b.chartId, { title: b.title }),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['report', reportId] });
        qc.invalidateQueries({ queryKey: ['saved-charts'] });
      },
    }),
  };
}
