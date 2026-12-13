import type { ChartData, Override } from '../../api';
import { fmtNum } from '../../format';
import { overrideKey } from '../../lib/overrides';

interface Props {
  data: ChartData;
  overrides: Override[];
  /** Режим експерта: клітинки клікабельні */
  onCell?: (series: string, x: number) => void;
  selected?: { series: string; x: number } | null;
}

/** Таблиця значень, з яких побудовано графік (рис. 3.1): змінені експертом клітинки виділені. */
export function ChartTable({ data, overrides, onCell, selected }: Props) {
  const t = data.table;
  const pie = data.kind === 'pie';
  const changed = new Map(overrides.map((o) => [overrideKey(o.series, o.x), o]));
  const extraDigits = t.extraLabel?.includes('%') ? 1 : t.digits;
  return (
    <div className="table-scroll">
      <table className="table data-table chart-table">
        <thead>
          <tr>
            <th className="sticky-col">
              {t.head}
              {t.unit && !pie && <span className="row-unit"> · {t.unit}</span>}
            </th>
            {t.columns.map((c) => (
              <th key={c} className="right">
                {c}
              </th>
            ))}
            {t.extraLabel && <th className="right total-col">{t.extraLabel}</th>}
          </tr>
        </thead>
        <tbody>
          {t.rows.map((r, ri) => (
            <tr key={r.key}>
              <th scope="row" className="sticky-col row-head">
                <span className="row-name">{r.label}</span>
              </th>
              {r.cells.map((v, x) => {
                // Для кругової діаграми точка - рядок таблиці
                const series = pie ? 'balance' : r.key;
                const px = pie ? ri : x;
                const o = changed.get(overrideKey(series, px));
                const isSel = selected?.series === series && selected.x === px;
                const cls = ['right', o && 'cell-changed', isSel && 'cell-selected', v == null && !o && 'cell-empty'].filter(Boolean).join(' ');
                const content = o && o.value == null ? <span className="cell-deleted">видалено</span> : fmtNum(v, t.digits);
                const title = o ? `Змінено експертом, було: ${fmtNum(o.original, t.digits) || 'немає даних'}` : undefined;
                return (
                  <td key={x} className={cls} title={title}>
                    {onCell ? (
                      <button type="button" className="cell-button" onClick={() => onCell(series, px)} aria-label={`Змінити: ${r.label}, ${t.columns[x]}`}>
                        {content || <span className="muted">-</span>}
                      </button>
                    ) : (
                      content
                    )}
                  </td>
                );
              })}
              {t.extraLabel && <td className="right total-col">{fmtNum(r.extra ?? null, extraDigits)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
