import { useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { ChartParams, ChartType, SavedChart } from '../../api';
import { FormError, PageHeader, Skeleton } from '../../components/ui';
import { useChartData, useSavedChart } from '../../hooks/useCharts';
import { useUnits } from '../../hooks/useUnits';
import { errorText } from '../../api';
import { YEARS } from '../consumption/ConsumptionFilters';
import { ChartPanel } from './ChartPanel';

const TABS = [
  { id: 'consumption', label: 'Обсяги споживання' },
  { id: 'weather', label: 'Енергоспоживання і погода' },
  { id: 'costs', label: 'Грошові витрати' },
  { id: 'balance', label: 'Енергобаланс' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const CONSUMPTION_MODES = [
  { id: 'monthly', label: 'По місяцях', type: 'CONSUMPTION_MONTHLY' },
  { id: 'yearly', label: 'По роках', type: 'CONSUMPTION_YEARLY' },
  { id: 'units', label: 'По підрозділах', type: 'CONSUMPTION_BY_UNIT' },
] as const;
const COST_MODES = [
  { id: 'resource', label: 'По ресурсах', type: 'COSTS_BY_RESOURCE' },
  { id: 'unit', label: 'По підрозділах', type: 'COSTS_BY_UNIT' },
] as const;

const ASC_YEARS = [...YEARS].sort((a, b) => a - b);

/** Адреса сторінки «Графіки» для збереженого графіка: вкладка, режим і параметри. */
export function chartUrl(c: Pick<SavedChart, 'id' | 'type' | 'params'>) {
  const p = new URLSearchParams();
  const tab: Record<ChartType, [Tab, string?]> = {
    CONSUMPTION_MONTHLY: ['consumption', 'monthly'],
    CONSUMPTION_YEARLY: ['consumption', 'yearly'],
    CONSUMPTION_BY_UNIT: ['consumption', 'units'],
    ENERGY_WEATHER: ['weather'],
    COSTS_BY_RESOURCE: ['costs', 'resource'],
    COSTS_BY_UNIT: ['costs', 'unit'],
    ENERGY_BALANCE: ['balance'],
  };
  const [t, mode] = tab[c.type];
  p.set('tab', t);
  if (mode) p.set('mode', mode);
  const { unitId, resourceId, from, to, year, by, units, production } = c.params;
  p.set('unit', String(unitId));
  if (resourceId != null) p.set('resource', String(resourceId));
  if (from != null) p.set('from', String(from));
  if (to != null) p.set('to', String(to));
  if (year != null) p.set('year', String(year));
  if (by) p.set('by', by);
  if (units) p.set('units', units);
  if (production) p.set('production', '1');
  p.set('chart', String(c.id));
  return `/charts?${p}`;
}

/** ЛР3: графічні методи аналізу. Агрегація даних - на сервері, тут лише фільтри й відображення. */
export function ChartsPage() {
  const { query: units, root, options } = useUnits();
  const [sp, setSp] = useSearchParams();
  const tab = (TABS.find((t) => t.id === sp.get('tab'))?.id ?? 'consumption') as Tab;
  const mode = sp.get('mode');
  const consumptionMode = CONSUMPTION_MODES.find((m) => m.id === mode) ?? CONSUMPTION_MODES[0];
  const costMode = COST_MODES.find((m) => m.id === mode) ?? COST_MODES[0];
  const type: ChartType =
    tab === 'consumption' ? consumptionMode.type : tab === 'weather' ? 'ENERGY_WEATHER' : tab === 'costs' ? costMode.type : 'ENERGY_BALANCE';

  const unitParam = Number(sp.get('unit'));
  const unitId = units.data?.some((u) => u.id === unitParam) ? unitParam : (root?.id ?? null);
  const num = (k: string, def: number) => {
    const v = Number(sp.get(k));
    return ASC_YEARS.includes(v) ? v : def;
  };
  const from = num('from', tab === 'weather' ? 2024 : ASC_YEARS[0]);
  const to = Math.max(from, num('to', ASC_YEARS[ASC_YEARS.length - 1]));
  const year = num('year', ASC_YEARS[ASC_YEARS.length - 1]);
  const rp = sp.get('resource');
  const resourceId: ChartParams['resourceId'] = rp === 'all' || rp === 'energy' ? rp : Number(rp) || undefined;
  const by = sp.get('by') === 'resource' ? 'resource' : 'unit';
  const unitsMode = sp.get('units') === 'cost' ? 'cost' : 'natural';
  const production = sp.get('production') === '1';

  const params: ChartParams | null = useMemo(() => {
    if (unitId == null) return null;
    switch (type) {
      case 'CONSUMPTION_MONTHLY':
        return { unitId, resourceId: typeof resourceId === 'number' ? resourceId : undefined, from, to };
      case 'CONSUMPTION_YEARLY':
        return { unitId, resourceId: resourceId === 'energy' ? 'all' : resourceId, from, to };
      case 'CONSUMPTION_BY_UNIT':
        return { unitId, resourceId: typeof resourceId === 'number' ? resourceId : undefined, year };
      case 'ENERGY_WEATHER':
        return { unitId, from, to, production };
      case 'COSTS_BY_RESOURCE':
        return { unitId, resourceId: typeof resourceId === 'number' ? resourceId : 'all', from, to };
      case 'COSTS_BY_UNIT':
        return { unitId, resourceId: typeof resourceId === 'number' ? resourceId : 'energy', from, to };
      case 'ENERGY_BALANCE':
        return { unitId, year, by, units: unitsMode };
    }
  }, [type, unitId, resourceId, from, to, year, by, unitsMode, production]);

  const savedId = Number(sp.get('chart')) || null;
  const saved = useSavedChart(savedId);
  // Перелік ресурсів одиниці приходить разом з даними графіка
  const resources = useChartData(type, params).data?.resources ?? [];

  /** Зміна фільтра будує новий (незбережений) графік. */
  const update = (patch: Record<string, string | number | null>, keepChart = false) =>
    setSp(
      (p) => {
        const next = new URLSearchParams(p);
        for (const [k, v] of Object.entries(patch)) {
          if (v == null) next.delete(k);
          else next.set(k, String(v));
        }
        if (!keepChart) next.delete('chart');
        return next;
      },
      { replace: !keepChart },
    );

  const resourceChoices: { value: string; label: string }[] =
    type === 'CONSUMPTION_YEARLY'
      ? [{ value: 'all', label: 'Усі енергоресурси, МВт·год' }]
      : type === 'COSTS_BY_RESOURCE'
        ? [{ value: 'all', label: 'Усі ресурси' }]
        : type === 'COSTS_BY_UNIT'
          ? [{ value: 'energy', label: 'Усі енергоресурси' }]
          : [];
  const showResource = type !== 'ENERGY_WEATHER' && type !== 'ENERGY_BALANCE';
  const showRange = type !== 'CONSUMPTION_BY_UNIT' && type !== 'ENERGY_BALANCE';
  const resourceValue = resourceId != null ? String(resourceId) : (resourceChoices[0]?.value ?? String(resources.find((r) => r.name === 'Електроенергія')?.id ?? resources[0]?.id ?? ''));

  // Графік, щойно збережений на цій сторінці, не перемонтовує панель (лишаються режим експерта і повідомлення)
  const savedHere = useRef<number | null>(null);
  const panelKey = `${type}|${JSON.stringify(params)}|${savedId == null || savedId === savedHere.current ? 'here' : savedId}`;

  return (
    <div className="page page-wide">
      <PageHeader title="Графіки" sub="Графічний аналіз обсягів споживання, витрат і енергобалансу; режим експерта і експертна оцінка" />

      <div className="tabs" role="tablist" aria-label="Види графіків">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'tab active' : 'tab'}
            onClick={() => update({ tab: t.id, mode: null, resource: null, from: null, to: null })}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="filters">
        <label className="inline-field">
          Підрозділ
          <select className="input" value={unitId ?? ''} disabled={!units.data} onChange={(e) => update({ unit: Number(e.target.value), resource: null })}>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        {showResource && (
          <label className="inline-field">
            Ресурс
            <select className="input" value={resourceValue} onChange={(e) => update({ resource: e.target.value })}>
              {resourceChoices.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
              {resources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {showRange ? (
          <div className="inline-field" role="group" aria-label="Роки">
            Роки
            <select className="input" value={from} aria-label="З року" onChange={(e) => update({ from: Number(e.target.value), to: Math.max(Number(e.target.value), to) })}>
              {ASC_YEARS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <span className="muted">-</span>
            <select className="input" value={to} aria-label="По рік" onChange={(e) => update({ to: Number(e.target.value), from: Math.min(from, Number(e.target.value)) })}>
              {ASC_YEARS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <label className="inline-field">
            Рік
            <select className="input" value={year} onChange={(e) => update({ year: Number(e.target.value) })}>
              {[...YEARS].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
        )}
        {tab === 'consumption' && (
          <Segmented items={CONSUMPTION_MODES} value={consumptionMode.id} onChange={(id) => update({ mode: id })} label="Режим" />
        )}
        {tab === 'costs' && <Segmented items={COST_MODES} value={costMode.id} onChange={(id) => update({ mode: id, resource: null })} label="Розріз" />}
        {tab === 'balance' && (
          <>
            <Segmented
              items={[
                { id: 'unit', label: 'По підрозділах' },
                { id: 'resource', label: 'По ресурсах' },
              ]}
              value={by}
              onChange={(id) => update({ by: id })}
              label="Розріз"
            />
            <Segmented
              items={[
                { id: 'natural', label: 'Натуральні, МВт·год' },
                { id: 'cost', label: 'Вартісні, тис. грн' },
              ]}
              value={unitsMode}
              onChange={(id) => update({ units: id })}
              label="Одиниці"
            />
          </>
        )}
        {tab === 'weather' && (
          <label className="check">
            <input type="checkbox" checked={production} onChange={(e) => update({ production: e.target.checked ? '1' : null })} />
            Обсяги виробництва продукції
          </label>
        )}
      </div>

      <FormError message={units.isError ? errorText(units.error) : saved.isError ? errorText(saved.error) : null} />

      {params == null || (savedId != null && saved.isPending) ? (
        <section className="card">
          <Skeleton width="100%" height={440} />
        </section>
      ) : (
        <ChartPanel
          key={panelKey}
          type={type}
          params={params}
          saved={savedId != null ? (saved.data ?? null) : null}
          savedLoading={savedId != null && saved.isPending}
          onSaved={(id) => {
            savedHere.current = id;
            update({ chart: id }, true);
          }}
        />
      )}
    </div>
  );
}

function Segmented<T extends string>({ items, value, onChange, label }: { items: readonly { id: T; label: string }[]; value: T; onChange: (id: T) => void; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {items.map((m) => (
        <button key={m.id} type="button" className={value === m.id ? 'seg active' : 'seg'} aria-pressed={value === m.id} onClick={() => onChange(m.id)}>
          {m.label}
        </button>
      ))}
    </div>
  );
}
