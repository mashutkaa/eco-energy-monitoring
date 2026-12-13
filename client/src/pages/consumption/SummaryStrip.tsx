import type { SummaryItem } from '../../api';
import { fmtNum, fmtPercentDelta } from '../../format';
import { FormError, Skeleton } from '../../components/ui';

/** Чотири підсумки за рік над таблицею: електроенергія, газ, тепло і витрати з динамікою до попереднього року. */
export function SummaryStrip({ items, year, loading, error }: { items?: SummaryItem[]; year: number; loading: boolean; error: string | null }) {
  if (error) {
    return (
      <div className="stats">
        <div className="stat">
          <FormError message={`Підсумки недоступні: ${error}`} />
        </div>
      </div>
    );
  }
  const labels = ['Електроенергія', 'Природний газ', 'Теплова енергія', 'Витрати за рік'];
  return (
    <div className="stats" aria-busy={loading || undefined}>
      {(loading || !items ? labels.map((label) => ({ label }) as Partial<SummaryItem>) : items).map((it, i) => (
        <div className="stat" key={i}>
          <span className="stat-label">{it.label}</span>
          {loading || !items ? (
            <>
              <Skeleton width="60%" height={26} />
              <Skeleton width="40%" height={12} />
            </>
          ) : (
            <StatValue item={it as SummaryItem} year={year} />
          )}
        </div>
      ))}
    </div>
  );
}

function StatValue({ item, year }: { item: SummaryItem; year: number }) {
  if (!item.tracked) {
    return (
      <>
        <span className="stat-value">-</span>
        <span className="stat-delta">Підрозділ не обліковує</span>
      </>
    );
  }
  const isCost = item.code === 'COST';
  const scale = (v: number) => (isCost ? v / 1000 : v);
  const value = item.value == null ? null : scale(item.value);
  const delta =
    item.value == null
      ? 'Немає даних за рік'
      : item.previous == null || item.previous === 0
        ? `Немає даних за ${year - 1} рік`
        : `${fmtPercentDelta(item.value, item.previous)} до ${year - 1} року`;
  return (
    <>
      <span className="stat-value">
        {value == null ? '-' : fmtNum(value, isCost || item.code === 'HEAT' ? 1 : 0)}{' '}
        <span className="stat-unit">{isCost ? 'тис. грн' : item.unit}</span>
      </span>
      <span className="stat-delta">{delta}</span>
    </>
  );
}
