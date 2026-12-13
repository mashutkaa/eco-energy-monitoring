export type UnitType = 'ENTERPRISE' | 'DIVISION' | 'BUILDING' | 'EQUIPMENT';
export type ResourceKind = 'CONSUMPTION' | 'PRODUCTION' | 'GENERATION';
export type WorkSchedule = 'WEEKDAYS' | 'ALL_DAYS';
export type Mode = 'volume' | 'cost';

export interface Enterprise {
  id: number;
  fullName: string;
  shortName: string;
  edrpou: string;
  address: string;
  kved: string;
  employees: number | null;
  employeesYear: number | null;
  sources: string;
}

export interface Unit {
  id: number;
  name: string;
  type: UnitType;
  parentId: number | null;
  enterpriseId: number;
  hasChildren: boolean;
}

export interface Resource {
  id: number;
  code: string | null;
  name: string;
  unit: string;
  kind: ResourceKind;
  sortOrder: number;
  /** кВт·год на одиницю ресурсу (ЛР2) */
  energyKwhFactor: number | null;
  /** кг CO2 на одиницю ресурсу (ЛР2) */
  co2Factor: number | null;
}

export interface Tariff {
  id: number;
  resourceId: number;
  validFrom: string;
  validTo: string;
  price: number;
}

export interface UnitResourceRow {
  resourceId: number;
  name: string;
  unit: string;
  kind: ResourceKind;
  tracked: boolean;
  minMonthly: number | null;
  maxMonthly: number | null;
}

export interface TableRow {
  resourceId: number | null;
  code: string | null;
  name: string;
  unit: string;
  kind: ResourceKind | 'TEMPERATURE';
  months: (number | null)[];
  total: number | null;
  manual: boolean[];
  noTariff: boolean[];
  isCost: boolean;
}

export interface TableResponse {
  unit: { id: number; name: string; isLeaf: boolean };
  year: number;
  mode: Mode;
  hasData: boolean;
  rows: TableRow[];
}

export interface SummaryItem {
  code: string;
  label: string;
  unit: string;
  tracked: boolean;
  value: number | null;
  previous: number | null;
}

export interface ManualValue {
  unitId: number;
  resourceId: number;
  year: number;
  month: number;
  value: number;
}

/* ---------------- ЛР2: енергетичні індикатори ---------------- */

export interface Message {
  level: 'info' | 'warn';
  text: string;
}

export interface CalcState {
  calculatedAt: string | null;
  /** Дані змінювались після останнього розрахунку */
  dirty: boolean;
  /** Розрахунок виконується зараз */
  running: boolean;
}

export interface ResourceRef {
  id: number;
  code: string | null;
  name: string;
  unit: string;
}

export type CellStatus = 'ok' | 'zero' | 'no_days' | 'no_data' | 'inactive';

export interface DailyCell {
  volume: number | null;
  days: number | null;
  daily: number | null;
  status: CellStatus;
}

export interface DailySummary {
  year: number;
  avg: number | null;
  months: number;
  min: { value: number; month: number } | null;
  max: { value: number; month: number } | null;
  unevenness: number | null;
  divisorMonth: number | null;
  partial: boolean;
}

export interface DailyView {
  unit: { id: number; name: string; isLeaf: boolean };
  resources: ResourceRef[];
  resource: ResourceRef | null;
  rows: { year: number; months: DailyCell[] }[];
  summary: DailySummary[];
  messages: Message[];
}

export interface IndicatorRow {
  key: string;
  label: string;
  unit: string;
  months: (number | null)[];
  total: number | null;
  totalKind: 'sum' | 'avg' | 'ratio';
  digits: number;
}

export interface BuildingsView {
  unit: { id: number; name: string };
  year: number;
  buildings: {
    unit: { id: number; name: string; heatedArea: number | null; litArea: number | null; staffCount: number | null };
    rows: IndicatorRow[];
  }[];
  messages: Message[];
}

export interface StatItem {
  key: string;
  label: string;
  unit: string;
  value: number | null;
  previous: number | null;
  delta: 'pp' | 'pct';
  digits: number;
}

export interface EnterpriseView {
  unit: { id: number; name: string };
  year: number;
  available: { id: number; name: string }[];
  stats: StatItem[];
  rows: IndicatorRow[];
  messages: Message[];
}

export interface InputUnit {
  id: number;
  name: string;
  parentId: number | null;
  isLeaf: boolean;
  heatedArea: number | null;
  litArea: number | null;
  staffCount: number | null;
  workSchedule: WorkSchedule;
}

export type SeriesKind = 'days' | 'expenses' | 'indoor';

export interface SeriesResponse {
  unitId: number;
  kind: SeriesKind;
  isLeaf: boolean;
  years: number[];
  values: { year: number; month: number; value: number; manual: boolean }[];
}

/* ---------------- ЛР3: графіки і звіти ---------------- */

export type ChartType =
  | 'CONSUMPTION_MONTHLY'
  | 'CONSUMPTION_YEARLY'
  | 'CONSUMPTION_BY_UNIT'
  | 'ENERGY_WEATHER'
  | 'COSTS_BY_RESOURCE'
  | 'COSTS_BY_UNIT'
  | 'ENERGY_BALANCE';

export interface ChartParams {
  unitId: number;
  resourceId?: number | 'all' | 'energy';
  from?: number;
  to?: number;
  year?: number;
  by?: 'unit' | 'resource';
  units?: 'natural' | 'cost';
  production?: boolean;
}

export interface ChartSeries {
  key: string;
  name: string;
  type: 'line' | 'bar';
  data: (number | null)[];
  yAxis: number;
  marks?: boolean;
}

export interface ChartTableRow {
  key: string;
  label: string;
  cells: (number | null)[];
  extra?: number | null;
}

export interface ChartData {
  type: ChartType;
  kind: 'line' | 'bar' | 'pie';
  title: string;
  categories: string[];
  axes: { name: string; unit: string; digits: number }[];
  series: ChartSeries[];
  shares?: (number | null)[];
  table: { head: string; columns: string[]; extraLabel?: string; unit: string; digits: number; rows: ChartTableRow[] };
  messages: Message[];
  params: ChartParams;
  resources?: { id: number; name: string; unit: string; kind: ResourceKind }[];
}

/** Зміна експерта: точка x ряду series; value null - точку видалено. Дані в БД не змінюються. */
export interface Override {
  series: string;
  x: number;
  value: number | null;
  original: number | null;
}

export interface ExpertComment {
  id: number;
  chartId: number;
  text: string;
  createdAt: string;
}

export interface SavedChart {
  id: number;
  type: ChartType;
  title: string;
  params: ChartParams;
  overrides: Override[] | null;
  createdAt: string;
  updatedAt: string;
  comments: ExpertComment[];
  lastComment: ExpertComment | null;
  _count?: { figures: number };
}

export interface ReportSummary {
  id: number;
  title: string;
  createdAt: string;
  updatedAt: string;
  _count: { figures: number };
}

export interface ReportFigure {
  id: number;
  position: number;
  chart: SavedChart;
}

export interface Report {
  id: number;
  title: string;
  createdAt: string;
  updatedAt: string;
  figures: ReportFigure[];
}

export interface ExportFigure {
  figureId: number;
  image: string;
  width: number;
  height: number;
  note: string | null;
  table: {
    head: string;
    columns: string[];
    extraLabel?: string;
    unit: string;
    digits: number;
    rows: { label: string; cells: { value: number | null; changed?: boolean; original?: number | null }[]; extra?: number | null }[];
  };
}

const CHART_SLUG: Record<ChartType, string> = {
  CONSUMPTION_MONTHLY: 'consumption-monthly',
  CONSUMPTION_YEARLY: 'consumption-yearly',
  CONSUMPTION_BY_UNIT: 'consumption-by-unit',
  ENERGY_WEATHER: 'energy-weather',
  COSTS_BY_RESOURCE: 'costs-by-resource',
  COSTS_BY_UNIT: 'costs-by-unit',
  ENERGY_BALANCE: 'energy-balance',
};

const query = (p: object) =>
  new URLSearchParams(Object.entries(p).flatMap(([k, v]) => (v === undefined || v === null ? [] : [[k, String(v)]]))).toString();

/** Завантаження файлу (звіт Word/Excel): відповідь - двійкові дані з іменем у Content-Disposition. */
async function download(url: string, body: unknown): Promise<{ blob: Blob; name: string }> {
  let res: Response;
  try {
    res = await fetch(`/api${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'Сервер недоступний. Перевірте, чи запущено бекенд.');
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data && typeof data.error === 'string' ? data.error : `Помилка ${res.status}`);
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'Zvit';
  return { blob: await res.blob(), name };
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${url}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Сервер недоступний. Перевірте, чи запущено бекенд.');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      data && typeof data.error === 'string'
        ? data.error
        : res.status >= 500
          ? 'Сервер API не відповідає. Перевірте, чи запущено бекенд (npm run dev).'
          : `Помилка ${res.status}`;
    throw new ApiError(res.status, message);
  }
  return data as T;
}

export const api = {
  enterprise: () => request<Enterprise>('GET', '/enterprise'),
  updateEnterprise: (id: number, body: Omit<Enterprise, 'id'>) => request<Enterprise>('PUT', `/enterprise/${id}`, body),

  units: () => request<Unit[]>('GET', '/units'),
  createUnit: (body: { name: string; type: UnitType; parentId: number }) => request<Unit>('POST', '/units', body),
  deleteUnit: (id: number) => request<void>('DELETE', `/units/${id}`),
  unitResources: (id: number) => request<UnitResourceRow[]>('GET', `/units/${id}/resources`),
  saveUnitResources: (id: number, items: { resourceId: number; minMonthly: number; maxMonthly: number }[]) =>
    request<{ ok: true }>('PUT', `/units/${id}/resources`, { items }),

  resources: () => request<Resource[]>('GET', '/resources'),
  createResource: (body: { name: string; unit: string; kind: ResourceKind }) => request<Resource>('POST', '/resources', body),
  updateResource: (r: Resource) =>
    request<Resource>('PUT', `/resources/${r.id}`, {
      name: r.name,
      unit: r.unit,
      kind: r.kind,
      sortOrder: r.sortOrder,
      energyKwhFactor: r.energyKwhFactor,
      co2Factor: r.co2Factor,
    }),

  tariffs: (resourceId: number) => request<Tariff[]>('GET', `/tariffs?resourceId=${resourceId}`),
  createTariff: (body: { resourceId: number; validFrom: string; validTo: string; price: number }) =>
    request<Tariff>('POST', '/tariffs', body),
  deleteTariff: (id: number) => request<void>('DELETE', `/tariffs/${id}`),

  table: (unitId: number, year: number, mode: Mode) =>
    request<TableResponse>('GET', `/consumption/table?unitId=${unitId}&year=${year}&mode=${mode}`),
  summary: (unitId: number, year: number) =>
    request<{ year: number; items: SummaryItem[] }>('GET', `/consumption/summary?unitId=${unitId}&year=${year}`),
  generate: (body: { years: number[]; unitIds?: number[]; overwriteManual?: boolean }) =>
    request<{ units: number; rows: number; keptManual: number }>('POST', '/consumption/generate', body),
  saveManual: (items: ManualValue[]) => request<{ ok: true; saved: number }>('PUT', '/consumption', items),

  calcState: () => request<CalcState>('GET', '/indicators/meta'),
  calculate: () => request<{ indicators: number; co2: number; calculatedAt: string }>('POST', '/indicators/calculate'),
  daily: (unitId: number, year: number, resourceId?: number) =>
    request<DailyView>('GET', `/indicators/daily?unitId=${unitId}&year=${year}${resourceId ? `&resourceId=${resourceId}` : ''}`),
  buildings: (unitId: number, year: number) => request<BuildingsView>('GET', `/indicators/buildings?unitId=${unitId}&year=${year}`),
  enterpriseIndicators: (unitId: number, year: number) => request<EnterpriseView>('GET', `/indicators/enterprise?unitId=${unitId}&year=${year}`),

  inputUnits: () => request<InputUnit[]>('GET', '/inputs/units'),
  saveInputUnits: (items: Omit<InputUnit, 'name' | 'parentId' | 'isLeaf'>[]) => request<{ ok: true }>('PUT', '/inputs/units', items),
  series: (unitId: number, kind: SeriesKind) => request<SeriesResponse>('GET', `/inputs/series?unitId=${unitId}&kind=${kind}`),
  saveSeries: (unitId: number, kind: SeriesKind, items: { year: number; month: number; value: number }[]) =>
    request<{ ok: true; saved: number }>('PUT', '/inputs/series', { unitId, kind, items }),

  chart: (type: ChartType, params: ChartParams) => request<ChartData>('GET', `/charts/${CHART_SLUG[type]}?${query(params)}`),
  savedCharts: () => request<SavedChart[]>('GET', '/saved-charts'),
  savedChart: (id: number) => request<SavedChart>('GET', `/saved-charts/${id}`),
  createChart: (body: { type: ChartType; title: string; params: ChartParams; overrides: Override[] | null }) =>
    request<SavedChart>('POST', '/saved-charts', body),
  updateChart: (id: number, body: Partial<{ type: ChartType; title: string; params: ChartParams; overrides: Override[] | null }>) =>
    request<SavedChart>('PUT', `/saved-charts/${id}`, body),
  deleteChart: (id: number) => request<void>('DELETE', `/saved-charts/${id}`),
  addComment: (chartId: number, text: string) => request<ExpertComment>('POST', `/saved-charts/${chartId}/comments`, { text }),
  deleteComment: (chartId: number, id: number) => request<void>('DELETE', `/saved-charts/${chartId}/comments/${id}`),

  reports: () => request<ReportSummary[]>('GET', '/reports'),
  report: (id: number) => request<Report>('GET', `/reports/${id}`),
  createReport: (title: string) => request<ReportSummary>('POST', '/reports', { title }),
  renameReport: (id: number, title: string) => request<ReportSummary>('PUT', `/reports/${id}`, { title }),
  addFigure: (reportId: number, chartId: number) => request<Report>('POST', `/reports/${reportId}/figures`, { chartId }),
  moveFigure: (reportId: number, figureId: number, dir: 'up' | 'down') => request<Report>('POST', `/reports/${reportId}/figures/${figureId}/move`, { dir }),
  removeFigure: (reportId: number, figureId: number) => request<Report>('DELETE', `/reports/${reportId}/figures/${figureId}`),
  exportReport: (reportId: number, format: 'docx' | 'xlsx', figures: ExportFigure[]) => download(`/reports/${reportId}/export?format=${format}`, { figures }),
};

export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Невідома помилка');
