import { useState } from 'react';
import { Database, Pencil, RefreshCw } from 'lucide-react';
import { errorText, type Mode } from '../../api';
import { Button, EmptyState, ErrorState, FormError, PageHeader } from '../../components/ui';
import { useConsumptionTable } from '../../hooks/useConsumptionTable';
import { useUnits } from '../../hooks/useUnits';
import { ConsumptionFilters } from './ConsumptionFilters';
import { ConsumptionTable, TableSkeleton } from './ConsumptionTable';
import { EditBar } from './EditBar';
import { SummaryStrip } from './SummaryStrip';

export function ConsumptionPage() {
  const { query: units, root, options } = useUnits();
  const [selectedUnit, setSelectedUnit] = useState<number | null>(null);
  const unitId = selectedUnit ?? root?.id ?? null;
  const [year, setYear] = useState(2025);
  const [mode, setMode] = useState<Mode>('volume');

  const c = useConsumptionTable({ unitId, isRoot: unitId === root?.id, year, mode });
  const { table, summary, generate, editing } = c;

  const isLeaf = table.data?.unit.isLeaf ?? false;
  const busy = generate.isPending;
  const loading = busy || table.isPending || units.isPending;
  // У режимі ручного введення таблиця показується і для порожнього року, щоб дані можна було внести з нуля
  const showEmpty = !loading && !editing && table.data && !table.data.hasData;

  const startEdit = () => {
    setMode('volume');
    c.startEdit();
  };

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

      <ConsumptionFilters
        options={options}
        unitId={unitId}
        onUnit={setSelectedUnit}
        year={year}
        onYear={setYear}
        mode={mode}
        onMode={setMode}
        disabled={editing}
      />

      {generate.isError && <FormError message={`Не вдалося згенерувати дані: ${errorText(generate.error)}`} />}

      <SummaryStrip
        items={summary.data?.items}
        year={year}
        loading={loading || summary.isPending}
        error={units.isError ? errorText(units.error) : summary.isError ? errorText(summary.error) : null}
      />

      <section className="card">
        {editing && (
          <EditBar
            changed={c.changes.items.length}
            invalid={c.changes.invalid}
            saving={c.saveManual.isPending}
            error={c.saveManual.isError ? errorText(c.saveManual.error) : null}
            onCancel={c.cancelEdit}
            onSave={() => c.saveManual.mutate()}
          />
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
          <ConsumptionTable data={table.data} editing={editing} draft={c.draft} onDraft={c.setCell} />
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
