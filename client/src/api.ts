export type UnitType = 'ENTERPRISE' | 'DIVISION' | 'BUILDING' | 'EQUIPMENT';
export type ResourceKind = 'CONSUMPTION' | 'PRODUCTION';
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
  kind: 'CONSUMPTION' | 'PRODUCTION' | 'TEMPERATURE';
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
};

export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Невідома помилка');
