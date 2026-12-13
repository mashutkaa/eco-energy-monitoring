import { Fragment } from 'react';
import { Gauge } from 'lucide-react';
import { errorText, type DailyCell, type DailySummary } from '../../api';
import { useDailyIndicators } from '../../hooks/useIndicators';
import { digitsFor, fmtNum, MONTHS_LONG, MONTHS_SHORT, monthLower } from '../../format';
import { EmptyState, ErrorState } from '../../components/ui';
import { Messages, MessagesSkeleton, TableSkeleton } from './shared';

const STATUS_TITLE: Record<DailyCell['status'], string | undefined> = {
  ok: undefined,
  zero: 'Споживання нульове: місяць не враховано в середньому',
  no_days: 'немає даних: підрозділ не працював (0 відпрацьованих днів)',
  no_data: 'немає даних',
  inactive: 'облік ресурсу ще не вели',
};

/** Вкладка 1: середньодобове споживання (рис. 2.1) і підсумки року (с. 23). */
export function DailyTab({
  unitId,
  year,
  busy,
  resourceId,
  onResource,
}: {
  unitId: number;
  year: number;
  busy: boolean;
  resourceId: number | undefined;
  onResource: (id: number) => void;
}) {
  const q = useDailyIndicators(unitId, year, resourceId);
  const data = q.data;
  const loading = busy || q.isPending;
  // Обраний ресурс скидається, якщо в нового підрозділу його немає
  const resourceValid = data?.resources.some((r) => r.id === resourceId);
  const current = data?.resource;

  return (
    <>
      {loading ? <MessagesSkeleton /> : <Messages items={data?.messages} />}
      <section className="card">
        <div className="card-head">
          <div className="card-head-text">
            <h2>{current ? `Середньодобове споживання: ${current.name.toLowerCase()}` : 'Середньодобове споживання'}</h2>
            <span className="caption">
              Рис. 2.1 · обсяг за місяць, відпрацьовані дні і середньодобове значення{current ? `, ${current.unit}/добу` : ''}
              {data && !data.unit.isLeaf && ' · сума по листових підрозділах, поділена на календарні дні'}
            </span>
          </div>
          <label className="inline-field">
            Ресурс
            <select
              className="input"
              value={(resourceValid ? resourceId : current?.id) ?? ''}
              disabled={!data?.resources.length}
              onChange={(e) => onResource(Number(e.target.value))}
            >
              {data?.resources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {q.isError ? (
          <ErrorState message={errorText(q.error)} onRetry={() => q.refetch()} />
        ) : loading || !data ? (
          <TableSkeleton rows={10} cols={18} first={120} />
        ) : !current || !data.rows.length ? (
          <EmptyState icon={Gauge} title="Немає розрахованих значень" text="Підрозділ не обліковує ресурсів або індикатори ще не розраховано." />
        ) : (
          <DailyGrid years={data.rows} selectedYear={year} />
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <div className="card-head-text">
            <h2>Підсумки за рік</h2>
            <span className="caption">Нулі й місяці без даних не враховуються; коефіцієнт нерівномірності = макс. / мін.</span>
          </div>
        </div>
        {loading || !data ? (
          <TableSkeleton rows={10} cols={5} first={120} />
        ) : current && data.summary.length ? (
          <SummaryTable rows={data.summary} unit={current.unit} selectedYear={year} />
        ) : null}
      </section>
    </>
  );
}

function DailyGrid({ years, selectedYear }: { years: { year: number; months: DailyCell[] }[]; selectedYear: number }) {
  const all = years.flatMap((y) => y.months);
  const dv = digitsFor(all.map((c) => c.volume));
  const dd = digitsFor(all.map((c) => c.daily));
  return (
    <div className="table-scroll">
      <table className="table data-table daily-table">
        <thead>
          <tr>
            <th className="sticky-col" rowSpan={2}>
              Рік
            </th>
            {MONTHS_SHORT.map((m, i) => (
              <th key={m} colSpan={3} className="month-group" title={MONTHS_LONG[i]}>
                {MONTHS_LONG[i]}
              </th>
            ))}
          </tr>
          <tr>
            {MONTHS_SHORT.map((m) => (
              <Fragment key={m}>
                <th className="right sub month-start">обсяг</th>
                <th className="right sub">дні</th>
                <th className="right sub">сер./добу</th>
              </Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {years.map(({ year, months }) => (
            <tr key={year} className={year === selectedYear ? 'row-selected' : undefined}>
              <th scope="row" className="sticky-col row-head">
                <span className="row-name">{year}</span>
              </th>
              {months.map((c, i) => {
                const empty = c.status === 'no_days' || c.status === 'no_data';
                const cls = empty ? 'cell-missing' : c.status === 'zero' ? 'cell-zero' : c.status === 'inactive' ? 'cell-inactive' : undefined;
                const title = STATUS_TITLE[c.status] && `${MONTHS_LONG[i]} ${year}: ${STATUS_TITLE[c.status]}`;
                return (
                  <Fragment key={i}>
                    <td className={['right month-start', cls].filter(Boolean).join(' ')} title={title}>
                      {fmtNum(c.volume, dv)}
                    </td>
                    <td className={['right muted', cls].filter(Boolean).join(' ')} title={title}>
                      {c.days == null ? '' : c.days}
                    </td>
                    <td className={['right strong', cls].filter(Boolean).join(' ')} title={title}>
                      {empty ? <span className="no-data">немає даних</span> : fmtNum(c.daily, dd)}
                    </td>
                  </Fragment>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SummaryTable({ rows, unit, selectedYear }: { rows: DailySummary[]; unit: string; selectedYear: number }) {
  const d = digitsFor(rows.flatMap((r) => [r.avg, r.min?.value ?? null, r.max?.value ?? null]));
  const mv = (x: { value: number; month: number } | null) =>
    x ? (
      <>
        {fmtNum(x.value, d)} <span className="row-unit">/ {monthLower(x.month - 1)}</span>
      </>
    ) : (
      ''
    );
  return (
    <div className="table-scroll">
      <table className="table data-table">
        <thead>
          <tr>
            <th className="sticky-col">Рік</th>
            <th className="right">Середнє за рік, {unit}/добу</th>
            <th className="right">Місяців у розрахунку</th>
            <th className="right">Мін. значення / місяць</th>
            <th className="right">Макс. значення / місяць</th>
            <th className="right">Коефіцієнт нерівномірності</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.year} className={r.year === selectedYear ? 'row-selected' : undefined}>
              <th scope="row" className="sticky-col row-head">
                <span className="row-name">{r.year}</span>
              </th>
              <td className="right strong">{fmtNum(r.avg, d)}</td>
              <td className="right">{r.months}</td>
              <td className="right">{mv(r.min)}</td>
              <td className="right">{mv(r.max)}</td>
              <td className="right strong" title={r.partial && r.divisorMonth ? `Відносно найменшого відомого значення (${monthLower(r.divisorMonth - 1)})` : undefined}>
                {fmtNum(r.unevenness, 2)}
                {r.partial && r.unevenness != null && <span className="row-unit"> *</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.some((r) => r.partial) && (
        <p className="table-note">* У році є перерви або відсутні дані: коефіцієнт розраховано відносно найменшого з відомих значень.</p>
      )}
    </div>
  );
}
