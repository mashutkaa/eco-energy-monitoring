import { useSearchParams } from 'react-router-dom';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { errorText } from '../../api';
import { fmtDateTime } from '../../format';
import { Button, FormError, ICON, PageHeader, Skeleton } from '../../components/ui';
import { useRecalculate } from '../../hooks/useIndicators';
import { useUnits } from '../../hooks/useUnits';
import { YEARS } from '../consumption/ConsumptionFilters';
import { BuildingsTab } from './BuildingsTab';
import { DailyTab } from './DailyTab';
import { EnterpriseTab } from './EnterpriseTab';
import { InputsTab } from './InputsTab';

const TABS = [
  { id: 'daily', label: 'Середньодобове споживання' },
  { id: 'buildings', label: 'Будівлі' },
  { id: 'enterprise', label: 'Підприємство' },
  { id: 'inputs', label: 'Вхідні дані' },
] as const;
type TabId = (typeof TABS)[number]['id'];

/**
 * ЛР2: енергетичні індикатори. Фільтри зберігаються в адресі сторінки (?tab=&unit=&year=&resource=),
 * тож будь-який стан можна відкрити посиланням.
 */
export function IndicatorsPage() {
  const { query: units, root, options } = useUnits();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'daily') as TabId;
  const unitParam = Number(params.get('unit'));
  const unitId = units.data?.some((u) => u.id === unitParam) ? unitParam : (root?.id ?? null);
  const yearParam = Number(params.get('year'));
  const year = YEARS.includes(yearParam) ? yearParam : 2025;
  const resourceId = Number(params.get('resource')) || undefined;
  const unitName = unitId === root?.id ? 'усе підприємство' : (units.data?.find((u) => u.id === unitId)?.name ?? '');

  const update = (patch: Record<string, string | number | null>) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        for (const [k, v] of Object.entries(patch)) {
          if (v == null) next.delete(k);
          else next.set(k, String(v));
        }
        return next;
      },
      { replace: true },
    );

  const { state, mutation: calc, busy } = useRecalculate();

  return (
    <div className="page page-wide">
      <PageHeader
        title="Енергетичні індикатори"
        sub="Середньодобове споживання, питоме енергоспоживання будівель, індикатори підприємства і викиди CO2"
        actions={
          <div className="calc-status">
            {state.data?.dirty && (
              <span className="calc-dirty" role="status">
                <TriangleAlert {...ICON} size={16} aria-hidden />
                Дані змінено після останнього розрахунку
              </span>
            )}
            <span className="calc-time" aria-live="polite">
              {state.isPending ? (
                <Skeleton width={180} />
              ) : busy ? (
                'Розрахунок індикаторів...'
              ) : state.data?.calculatedAt ? (
                <>Розраховано: {fmtDateTime(state.data.calculatedAt)}</>
              ) : (
                'Ще не розраховано'
              )}
            </span>
            <Button icon={RefreshCw} variant={state.data?.dirty ? 'primary' : 'default'} loading={busy} onClick={() => calc.mutate()}>
              {busy ? 'Перерахунок...' : 'Перерахувати'}
            </Button>
          </div>
        }
      />

      <div className="filters">
        <label className="inline-field">
          Підрозділ
          <select className="input" value={unitId ?? ''} disabled={!units.data} onChange={(e) => update({ unit: Number(e.target.value) })}>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          Рік
          <select className="input" value={year} onChange={(e) => update({ year: Number(e.target.value) })}>
            {YEARS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="tabs" role="tablist" aria-label="Розділи індикаторів">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            className={tab === t.id ? 'tab active' : 'tab'}
            onClick={() => update({ tab: t.id === 'daily' ? null : t.id })}
          >
            {t.label}
          </button>
        ))}
      </div>

      {calc.isError && <FormError message={`Не вдалося перерахувати: ${errorText(calc.error)}`} />}
      {units.isError && <FormError message={errorText(units.error)} />}

      <div className="tab-panel" role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {unitId == null ? (
          <Skeleton width="100%" height={240} />
        ) : tab === 'daily' ? (
          <DailyTab unitId={unitId} year={year} busy={busy} resourceId={resourceId} onResource={(id) => update({ resource: id })} />
        ) : tab === 'buildings' ? (
          <BuildingsTab unitId={unitId} year={year} busy={busy} />
        ) : tab === 'enterprise' ? (
          <EnterpriseTab unitId={unitId} rootId={root?.id} year={year} busy={busy} onUnit={(id) => update({ unit: id })} />
        ) : (
          <InputsTab unitId={unitId} unitName={unitName} />
        )}
      </div>
    </div>
  );
}
