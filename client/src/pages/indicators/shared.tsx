import { Info, TriangleAlert } from 'lucide-react';
import type { IndicatorRow, Message } from '../../api';
import { digitsFor, fmtNum, MONTHS_LONG, MONTHS_SHORT } from '../../format';
import { ICON, Skeleton } from '../../components/ui';

/** Сервісні повідомлення: компактний список з іконками, без яскравих плашок. */
export function Messages({ items }: { items?: Message[] }) {
  if (!items?.length) return null;
  return (
    <ul className="messages" aria-label="Сервісні повідомлення">
      {items.map((m, i) => {
        const Icon = m.level === 'warn' ? TriangleAlert : Info;
        return (
          <li key={i} className={m.level === 'warn' ? 'message warn' : 'message'}>
            <Icon {...ICON} size={16} aria-hidden />
            <span>{m.text}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function MessagesSkeleton() {
  return (
    <ul className="messages" aria-hidden>
      {[520, 440].map((w, i) => (
        <li key={i} className="message">
          <Skeleton width={16} height={16} />
          <Skeleton width={w} />
        </li>
      ))}
    </ul>
  );
}

export function TableSkeleton({ rows = 6, cols = 13, first = 220 }: { rows?: number; cols?: number; first?: number }) {
  return (
    <div className="table-scroll">
      <table className="table data-table">
        <thead>
          <tr>
            <th className="sticky-col">
              <Skeleton width={80} />
            </th>
            {Array.from({ length: cols }, (_, c) => (
              <th key={c} className="right">
                <Skeleton width={36} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, r) => (
            <tr key={r}>
              <td className="sticky-col">
                <Skeleton width={first - 60} />
              </td>
              {Array.from({ length: cols }, (_, c) => (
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

const TOTAL_LABEL: Record<IndicatorRow['totalKind'], string> = { sum: 'сума', avg: 'сер.', ratio: 'за рік' };

/** Таблиця індикаторів: рядки - показники, колонки - місяці і значення за рік. */
export function IndicatorTable({ rows, hints }: { rows: IndicatorRow[]; hints?: Record<string, string> }) {
  return (
    <div className="table-scroll">
      <table className="table data-table">
        <thead>
          <tr>
            <th className="sticky-col">Показник</th>
            {MONTHS_SHORT.map((m, i) => (
              <th key={m} className="right" title={MONTHS_LONG[i]}>
                {m}
              </th>
            ))}
            <th className="right total-col">За рік</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const d = row.digits ?? digitsFor([...row.months, row.total]);
            return (
              <tr key={row.key}>
                <th scope="row" className="sticky-col row-head" title={hints?.[row.key]}>
                  <span className="row-name">{row.label}</span>
                  <span className="row-unit">{row.unit}</span>
                </th>
                {row.months.map((v, i) => (
                  <td key={i} className={v == null ? 'right cell-empty' : 'right'}>
                    {fmtNum(v, d)}
                  </td>
                ))}
                <td className="right total-col">
                  {fmtNum(row.total, d)}
                  {row.total != null && row.totalKind !== 'ratio' && <span className="row-unit"> {TOTAL_LABEL[row.totalKind]}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
