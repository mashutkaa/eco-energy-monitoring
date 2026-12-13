import type { TableResponse, TableRow } from '../../api';
import { fmtNum, MONTHS_LONG, MONTHS_SHORT, parseNum } from '../../format';
import { Skeleton } from '../../components/ui';
import { cellKey } from '../../hooks/useConsumptionTable';

const toInput = (v: number | null) => (v == null ? '' : String(v).replace('.', ','));

export function TableSkeleton() {
  return (
    <div className="table-scroll">
      <table className="table data-table">
        <thead>
          <tr>
            <th className="sticky-col">Ресурс</th>
            {MONTHS_SHORT.map((m) => (
              <th key={m} className="right">
                {m}
              </th>
            ))}
            <th className="right total-col">За рік</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 9 }, (_, r) => (
            <tr key={r}>
              <td className="sticky-col">
                <Skeleton width={150} />
              </td>
              {Array.from({ length: 13 }, (_, c) => (
                <td key={c} className="right">
                  <Skeleton width={44} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Однакова кількість знаків після коми в межах рядка: залежить від найбільшого місячного значення. */
function rowDigits(row: TableRow): number {
  if (row.kind === 'TEMPERATURE') return 1;
  if (row.isCost) return 0;
  const max = Math.max(0, ...row.months.map((v) => Math.abs(v ?? 0)));
  return max >= 1000 ? 0 : max >= 100 ? 1 : 2;
}

function formatCell(row: TableRow, v: number | null) {
  if (v == null) return '';
  return fmtNum(v, rowDigits(row));
}

/** Табл. 1.7: ресурси за місяцями і за рік. У режимі ручного введення клітинки стають полями. */
export function ConsumptionTable({
  data,
  editing,
  draft,
  onDraft,
}: {
  data: TableResponse;
  editing: boolean;
  draft: Record<string, string>;
  onDraft: (key: string, value: string) => void;
}) {
  return (
    <div className="table-scroll">
      <table className="table data-table">
        <thead>
          <tr>
            <th className="sticky-col">Ресурс</th>
            {MONTHS_SHORT.map((m, i) => (
              <th key={m} className="right" title={MONTHS_LONG[i]}>
                {m}
              </th>
            ))}
            <th className="right total-col">За рік</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row) => {
            const editable = editing && row.resourceId != null;
            return (
              <tr key={row.resourceId ?? row.code}>
                <th scope="row" className="sticky-col row-head">
                  <span className="row-name">{row.name}</span>
                  <span className="row-unit">{row.unit}</span>
                </th>
                {row.months.map((v, i) => {
                  if (editable) {
                    const k = cellKey(row.resourceId!, i);
                    const raw = draft[k] ?? toInput(v);
                    const parsed = parseNum(raw);
                    const changed = draft[k] !== undefined && parsed !== v;
                    const invalid = draft[k] !== undefined && raw.trim() !== '' && (parsed == null || parsed < 0);
                    return (
                      <td key={i} className="right">
                        <input
                          className={['cell-input', changed && 'changed', (row.manual[i] || changed) && 'manual', invalid && 'invalid']
                            .filter(Boolean)
                            .join(' ')}
                          inputMode="decimal"
                          value={raw}
                          aria-label={`${row.name}, ${MONTHS_LONG[i]}`}
                          aria-invalid={invalid || undefined}
                          onChange={(e) => onDraft(k, e.target.value)}
                        />
                      </td>
                    );
                  }
                  if (row.noTariff[i]) {
                    return (
                      <td key={i} className="right">
                        <span className="no-tariff">немає тарифу</span>
                      </td>
                    );
                  }
                  return (
                    <td key={i} className="right">
                      {row.manual[i] ? (
                        <span className="manual-value" title="Внесено вручну">
                          {formatCell(row, v)}
                        </span>
                      ) : (
                        formatCell(row, v)
                      )}
                    </td>
                  );
                })}
                <td className="right total-col">
                  {row.total == null ? '' : formatCell(row, row.total)}
                  {row.kind === 'TEMPERATURE' && row.total != null && <span className="row-unit"> сер.</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
