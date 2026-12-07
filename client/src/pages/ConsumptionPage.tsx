import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Database, Pencil, RefreshCw, Save } from 'lucide-react';
import { api, errorText, type Mode, type SummaryItem, type TableResponse, type TableRow, type Unit } from '../api';
import { fmtNum, fmtPercentDelta, MONTHS_LONG, MONTHS_SHORT, parseNum } from '../format';
import { Button, EmptyState, ErrorState, FormError, PageHeader, Skeleton } from '../components/ui';

const YEARS = Array.from({ length: 10 }, (_, i) => 2025 - i);

/** Одиниці у порядку дерева з відступами для списку «Підрозділ». */
function unitOptions(units: Unit[]) {
  const out: { id: number; label: string }[] = [];
  const walk = (parentId: number | null, depth: number) => {
    for (const u of units.filter((x) => x.parentId === parentId)) {
      out.push({ id: u.id, label: depth === 0 ? 'Усе підприємство' : `${'   '.repeat(depth - 1)}${u.name}` });
      walk(u.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

const cellKey = (resourceId: number, monthIdx: number) => `${resourceId}|${monthIdx}`;
const toInput = (v: number | null) => (v == null ? '' : String(v).replace('.', ','));

export function ConsumptionPage() {
  const qc = useQueryClient();
  const units = useQuery({ queryKey: ['units'], queryFn: api.units });
  const root = units.data?.find((u) => u.parentId === null);
  const [selectedUnit, setSelectedUnit] = useState<number | null>(null);
  const unitId = selectedUnit ?? root?.id ?? null;
  const [year, setYear] = useState(2025);
  const [mode, setMode] = useState<Mode>('volume');

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});

  const table = useQuery({
    queryKey: ['table', unitId, year, mode],
    queryFn: () => api.table(unitId!, year, mode),
    enabled: unitId != null,
  });
  const summary = useQuery({
    queryKey: ['summary', unitId, year],
    queryFn: () => api.summary(unitId!, year),
    enabled: unitId != null,
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['table'] });
    qc.invalidateQueries({ queryKey: ['summary'] });
  };

  const generate = useMutation({
    mutationFn: () => api.generate({ years: [year], unitIds: unitId === root?.id ? undefined : [unitId!] }),
    onSettled: refresh,
  });

  const options = useMemo(() => unitOptions(units.data ?? []), [units.data]);
  const isLeaf = table.data?.unit.isLeaf ?? false;

  // Зміни ручного введення: лише ті, що відрізняються від збережених значень
  const changes = useMemo(() => {
    if (!editing || !table.data) return { items: [], invalid: 0 };
    let invalid = 0;
    const items: { resourceId: number; month: number; value: number }[] = [];
    for (const row of table.data.rows) {
      if (row.resourceId == null) continue;
      row.months.forEach((orig, i) => {
        const raw = draft[cellKey(row.resourceId!, i)];
        if (raw === undefined) return;
        const v = parseNum(raw);
        if (v == null || v < 0) {
          if (raw.trim() !== '' || orig != null) invalid++;
          return;
        }
        if (v !== orig) items.push({ resourceId: row.resourceId!, month: i + 1, value: v });
      });
    }
    return { items, invalid };
  }, [draft, editing, table.data]);

  const saveManual = useMutation({
    mutationFn: () => api.saveManual(changes.items.map((c) => ({ ...c, unitId: unitId!, year }))),
    onSuccess: () => {
      setEditing(false);
      setDraft({});
      refresh();
    },
  });

  const startEdit = () => {
    setMode('volume');
    setDraft({});
    saveManual.reset();
    setEditing(true);
  };
  const cancelEdit = () => {
    setEditing(false);
    setDraft({});
    saveManual.reset();
  };

  const busy = generate.isPending;
  const loading = busy || table.isPending || units.isPending;
  // У режимі ручного введення таблиця показується і для порожнього року, щоб дані можна було внести з нуля
  const showEmpty = !loading && !editing && table.data && !table.data.hasData;

  return (
    <div className="page page-wide">
      <PageHeader
        title="Споживання ресурсів"
        sub="Первинна інформація по підрозділах, помісячно за обраний рік"
        actions={
          <>
            <Button icon={RefreshCw} loading={busy} disabled={editing || unitId == null} onClick={() => generate.mutate()}>
              {busy ? 'Генерація...' : 'Згенерувати дані'}
            </Button>
            <Button
              variant="primary"
              icon={Pencil}
              disabled={busy || editing || !isLeaf || !table.data}
              onClick={startEdit}
              title={!isLeaf ? 'Оберіть листовий підрозділ: дані проміжних одиниць підсумовуються автоматично' : undefined}
            >
              Внести вручну
            </Button>
          </>
        }
      />

      <div className="filters">
        <label className="inline-field">
          Підрозділ
          <select
            className="input"
            value={unitId ?? ''}
            disabled={editing || !units.data}
            onChange={(e) => setSelectedUnit(Number(e.target.value))}
          >
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          Рік
          <select className="input" value={year} disabled={editing} onChange={(e) => setYear(Number(e.target.value))}>
            {YEARS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <div className="segmented" role="group" aria-label="Показники">
          <button type="button" className={mode === 'volume' ? 'seg active' : 'seg'} aria-pressed={mode === 'volume'} disabled={editing} onClick={() => setMode('volume')}>
            Обсяги
          </button>
          <button type="button" className={mode === 'cost' ? 'seg active' : 'seg'} aria-pressed={mode === 'cost'} disabled={editing} onClick={() => setMode('cost')}>
            Витрати, грн
          </button>
        </div>
      </div>

      {generate.isError && <FormError message={`Не вдалося згенерувати дані: ${errorText(generate.error)}`} />}

      <SummaryStrip
        items={summary.data?.items}
        year={year}
        loading={loading || summary.isPending}
        error={units.isError ? errorText(units.error) : summary.isError ? errorText(summary.error) : null}
      />

      <section className="card">
        {editing && (
          <div className="edit-bar">
            <span>
              Ручне введення. Змінено значень: {changes.items.length}
              {changes.invalid > 0 && <span className="edit-bar-err"> · некоректних: {changes.invalid}</span>}
            </span>
            <div className="edit-bar-actions">
              <Button size="sm" onClick={cancelEdit} disabled={saveManual.isPending}>
                Скасувати
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon={Save}
                loading={saveManual.isPending}
                disabled={!changes.items.length || changes.invalid > 0}
                onClick={() => saveManual.mutate()}
              >
                Зберегти
              </Button>
            </div>
            {saveManual.isError && <FormError message={errorText(saveManual.error)} />}
          </div>
        )}
        <div className="card-head">
          <h2>{table.data ? `${unitId === root?.id ? 'Усе підприємство' : table.data.unit.name}, ${year}` : 'Таблиця споживання'}</h2>
          <span className="caption">
            Таблиця 1.7 ·{' '}
            {editing ? 'введення обсягів у натуральних одиницях' : mode === 'cost' ? 'грошові витрати, грн' : 'обсяги у натуральних одиницях'}
            {table.data && !isLeaf && ' · сума по листових підрозділах'}
          </span>
        </div>
        {units.isError ? (
          <ErrorState message={errorText(units.error)} onRetry={() => units.refetch()} />
        ) : table.isError ? (
          <ErrorState message={errorText(table.error)} onRetry={() => table.refetch()} />
        ) : loading || !table.data ? (
          <TableSkeleton />
        ) : showEmpty ? (
          <EmptyState
            icon={Database}
            title="Даних за цей рік ще немає"
            text="Згенеруйте помісячні обсяги в межах, заданих для підрозділів, або внесіть їх вручну."
            action={
              <Button variant="primary" icon={RefreshCw} loading={busy} onClick={() => generate.mutate()}>
                Згенерувати дані
              </Button>
            }
          />
        ) : (
          <ConsumptionTable
            data={table.data}
            editing={editing}
            draft={draft}
            onDraft={(k, v) => setDraft((d) => ({ ...d, [k]: v }))}
          />
        )}
      </section>
      <p className="footnote">
        Обсяги згенеровано в межах, заданих для підрозділу на сторінці «Підприємство». Для проміжних одиниць і всього підприємства значення
        підсумовуються по листових підрозділах. Витрати рахуються за тарифом, чинним на 1-ше число місяця. Значення, внесені вручну, позначено
        кольором.
      </p>
    </div>
  );
}

/* ---------------- Підсумки ---------------- */

function SummaryStrip({ items, year, loading, error }: { items?: SummaryItem[]; year: number; loading: boolean; error: string | null }) {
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

/* ---------------- Таблиця 1.7 ---------------- */

function TableSkeleton() {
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

function ConsumptionTable({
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
