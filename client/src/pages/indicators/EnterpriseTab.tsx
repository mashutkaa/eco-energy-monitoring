import { Factory } from 'lucide-react';
import { errorText, type StatItem } from '../../api';
import { fmtNum, fmtPercentDelta } from '../../format';
import { Button, EmptyState, ErrorState, Skeleton } from '../../components/ui';
import { useEnterpriseIndicators } from '../../hooks/useIndicators';
import { IndicatorTable, Messages, MessagesSkeleton, TableSkeleton } from './shared';

const HINTS = {
  energy_intensity: 'Сума (обсяг ресурсу × кВт·год на одиницю) / обсяги виробництва продукції, тис. грн',
  energy_cost_share: 'Витрати на електроенергію, тепло, газ, дизель, бензин і собівартість власної генерації / загальні витрати',
  co2: 'Сума (обсяг ресурсу × кг CO2 на одиницю) / 1000',
};

const LABELS = ['Енергоємність продукції', 'Енергія у витратах', 'Власна генерація електроенергії', 'Викиди CO2'];

/** Вкладка 3: індикатори підприємства, власна генерація і викиди CO2. */
export function EnterpriseTab({
  unitId,
  rootId,
  year,
  busy,
  onUnit,
}: {
  unitId: number;
  rootId?: number;
  year: number;
  busy: boolean;
  onUnit: (id: number) => void;
}) {
  const q = useEnterpriseIndicators(unitId, year);
  const data = q.data;
  const loading = busy || q.isPending;
  const notApplicable = data && !data.available.some((u) => u.id === unitId);
  const title = (id: number, name: string) => (id === rootId ? 'усе підприємство' : name);

  return (
    <>
      {!notApplicable && (
        <div className="stats" aria-busy={loading || undefined}>
          {(loading || !data ? LABELS.map((label) => ({ label }) as Partial<StatItem>) : data.stats).map((it, i) => (
            <div className="stat" key={i}>
              <span className="stat-label">{it.label}</span>
              {loading || !data ? (
                <>
                  <Skeleton width="60%" height={26} />
                  <Skeleton width="40%" height={12} />
                </>
              ) : (
                <Stat item={it as StatItem} year={year} />
              )}
            </div>
          ))}
        </div>
      )}
      {loading ? <MessagesSkeleton /> : <Messages items={data?.messages} />}
      <section className="card">
        <div className="card-head">
          <div className="card-head-text">
            <h2>{data ? `Індикатори: ${title(data.unit.id, data.unit.name)}, ${year}` : 'Індикатори підприємства'}</h2>
            <span className="caption">Питома енергоємність, енергетична складова у витратах, власна генерація, викиди CO2</span>
          </div>
        </div>
        {q.isError ? (
          <ErrorState message={errorText(q.error)} onRetry={() => q.refetch()} />
        ) : loading || !data ? (
          <TableSkeleton rows={8} />
        ) : notApplicable ? (
          <EmptyState
            icon={Factory}
            title="Немає обсягів виробництва"
            text="Індикатори підприємства рахуються для одиниць, у яких обліковуються обсяги виробництва продукції."
            action={
              <div className="state-actions">
                {data.available.map((u) => (
                  <Button key={u.id} size="sm" onClick={() => onUnit(u.id)}>
                    {title(u.id, u.name)}
                  </Button>
                ))}
              </div>
            }
          />
        ) : (
          <IndicatorTable rows={data.rows} hints={HINTS} />
        )}
      </section>
      <p className="footnote">
        Енергоємність = сума (обсяг ресурсу × кВт·год на одиницю) / обсяги виробництва продукції; враховано електроенергію з мережі й власної СЕС,
        тепло з мережі, газ, дизель і бензин. Рекуперована теплота не додається: її вже враховано в газі, з якого вона отримана. Енергетична
        складова = витрати на електроенергію, тепло, газ, дизель, бензин і собівартість власної генерації / загальні витрати. Викиди CO2 = сума
        (обсяг × кг CO2 на одиницю) / 1000; коефіцієнти задано на сторінці «Ресурси і тарифи».
      </p>
    </>
  );
}

function Stat({ item, year }: { item: StatItem; year: number }) {
  const delta =
    item.value == null
      ? 'Немає даних за рік'
      : item.previous == null || (item.previous === 0 && item.delta === 'pct')
        ? `Немає даних за ${year - 1} рік`
        : item.delta === 'pp'
          ? `${item.value > item.previous ? '+' : item.value < item.previous ? '-' : ''}${fmtNum(Math.abs(item.value - item.previous), 1)} п. п. до ${year - 1} року`
          : `${fmtPercentDelta(item.value, item.previous)} до ${year - 1} року`;
  return (
    <>
      <span className="stat-value">
        {item.value == null ? '-' : fmtNum(item.value, item.digits)} <span className="stat-unit">{item.unit}</span>
      </span>
      <span className="stat-delta">{delta}</span>
    </>
  );
}
