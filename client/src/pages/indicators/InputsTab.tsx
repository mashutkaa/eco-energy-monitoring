import { useMemo, useState } from 'react';
import { ListTree, Save } from 'lucide-react';
import { errorText, type InputUnit, type SeriesKind, type WorkSchedule } from '../../api';
import { useInputUnits, useSaveInputUnits, useSaveSeries, useSeries } from '../../hooks/useIndicators';
import { fmtNum, MONTHS_LONG, MONTHS_SHORT, parseNum } from '../../format';
import { Button, EmptyState, ErrorState, FormError, Skeleton } from '../../components/ui';
import { TableSkeleton } from './shared';

const SCHEDULE_LABEL: Record<WorkSchedule, string> = { WEEKDAYS: 'П’ятиденка (пн-пт)', ALL_DAYS: 'Щодня' };

const SERIES: { kind: SeriesKind; label: string; unit: string }[] = [
  { kind: 'days', label: 'Відпрацьовані дні', unit: 'днів' },
  { kind: 'expenses', label: 'Загальні витрати', unit: 'грн' },
  { kind: 'indoor', label: 'Температура в приміщенні', unit: '°C' },
];

const toInput = (v: number | null | undefined) => (v == null ? '' : String(v).replace('.', ','));

/**
 * Вкладка 4: редагування вхідних даних ЛР2. Після збереження індикатори не перераховуються самі:
 * над вкладками з'являється «Дані змінено після останнього розрахунку» з кнопкою «Перерахувати».
 */
export function InputsTab({ unitId, unitName }: { unitId: number; unitName: string }) {
  const [kind, setKind] = useState<SeriesKind>('days');
  return (
    <>
      <UnitsCard />
      <section className="card">
        <div className="card-head">
          <div className="card-head-text">
            <h2>Помісячні вхідні дані: {unitName}</h2>
            <span className="caption">
              Рядки - роки, колонки - місяці. 0 відпрацьованих днів означає, що підрозділ не працював. Збережені дні й витрати генерація не перезаписує.
            </span>
          </div>
          <div className="segmented" role="group" aria-label="Вид даних">
            {SERIES.map((s) => (
              <button key={s.kind} type="button" className={kind === s.kind ? 'seg active' : 'seg'} aria-pressed={kind === s.kind} onClick={() => setKind(s.kind)}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <SeriesEditor key={`${unitId}-${kind}`} unitId={unitId} kind={kind} />
      </section>
    </>
  );
}

/* ---------- Паспорт підрозділів ---------- */

type UnitDraft = Partial<Record<'heatedArea' | 'litArea' | 'staffCount', string>> & { workSchedule?: WorkSchedule };

function UnitsCard() {
  const q = useInputUnits();
  const [draft, setDraft] = useState<Record<number, UnitDraft>>({});
  const leaves = useMemo(() => (q.data ?? []).filter((u) => u.isLeaf), [q.data]);

  const { items, invalid } = useMemo(() => {
    let invalid = 0;
    const items: Omit<InputUnit, 'name' | 'parentId' | 'isLeaf'>[] = [];
    for (const u of leaves) {
      const d = draft[u.id];
      if (!d) continue;
      const num = (key: 'heatedArea' | 'litArea' | 'staffCount') => {
        const raw = d[key];
        if (raw === undefined) return u[key];
        if (raw.trim() === '') return null;
        const v = parseNum(raw);
        if (v == null || v < 0 || (key === 'staffCount' && !Number.isInteger(v))) {
          invalid++;
          return u[key];
        }
        return v;
      };
      const next = { id: u.id, heatedArea: num('heatedArea'), litArea: num('litArea'), staffCount: num('staffCount'), workSchedule: d.workSchedule ?? u.workSchedule };
      if (next.heatedArea !== u.heatedArea || next.litArea !== u.litArea || next.staffCount !== u.staffCount || next.workSchedule !== u.workSchedule) items.push(next);
    }
    return { items, invalid };
  }, [draft, leaves]);

  const saveUnits = useSaveInputUnits();
  const save = { ...saveUnits, mutate: () => saveUnits.mutate(items, { onSuccess: () => setDraft({}) }) };
  const set = (id: number, patch: UnitDraft) => setDraft((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
  const staffTotal = leaves.reduce((s, u) => s + (u.staffCount ?? 0), 0);

  return (
    <section className="card">
      <div className="card-head">
        <div className="card-head-text">
          <h2>Площі, працівники і графік роботи</h2>
          <span className="caption">Листові підрозділи · рис. 2.2, таблиця «Підприємство»</span>
        </div>
        {q.data && <span className="caption">Разом працівників: {staffTotal}</span>}
      </div>
      {q.isError ? (
        <ErrorState message={errorText(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Код</th>
                <th>Підрозділ</th>
                <th className="right">Опалювальна площа, м²</th>
                <th className="right">Освітлювальна площа, м²</th>
                <th className="right">Працівників</th>
                <th>Графік роботи</th>
              </tr>
            </thead>
            <tbody>
              {q.isPending
                ? Array.from({ length: 5 }, (_, i) => (
                    <tr key={i}>
                      {[20, 220, 90, 90, 60, 150].map((w, j) => (
                        <td key={j}>
                          <Skeleton width={w} />
                        </td>
                      ))}
                    </tr>
                  ))
                : leaves.map((u) => {
                    const d = draft[u.id] ?? {};
                    const field = (key: 'heatedArea' | 'litArea' | 'staffCount', label: string) => {
                      const raw = d[key] ?? toInput(u[key]);
                      const v = parseNum(raw);
                      const bad = raw.trim() !== '' && (v == null || v < 0 || (key === 'staffCount' && !Number.isInteger(v)));
                      return (
                        <td className="right">
                          <input
                            className={['cell-input', d[key] !== undefined && 'changed', bad && 'invalid'].filter(Boolean).join(' ')}
                            inputMode="decimal"
                            value={raw}
                            placeholder="немає"
                            aria-label={`${u.name}: ${label}`}
                            aria-invalid={bad || undefined}
                            onChange={(e) => set(u.id, { [key]: e.target.value })}
                          />
                        </td>
                      );
                    };
                    return (
                      <tr key={u.id}>
                        <td className="num muted">{u.id}</td>
                        <td className="strong wrap">{u.name}</td>
                        {field('heatedArea', 'опалювальна площа')}
                        {field('litArea', 'освітлювальна площа')}
                        {field('staffCount', 'кількість працівників')}
                        <td>
                          <select
                            className="input input-compact"
                            value={d.workSchedule ?? u.workSchedule}
                            aria-label={`${u.name}: графік роботи`}
                            onChange={(e) => set(u.id, { workSchedule: e.target.value as WorkSchedule })}
                          >
                            {Object.entries(SCHEDULE_LABEL).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>
      )}
      <div className="card-foot">
        <FormError message={invalid ? `Некоректних значень: ${invalid}` : save.isError ? errorText(save.error) : null} />
        <span className="caption">Порожня площа означає, що підрозділ не опалюється або не має освітлювальної площі. Зміна графіка не змінює вже збережених днів.</span>
        <Button size="sm" variant="primary" icon={Save} loading={save.isPending} disabled={!items.length || invalid > 0} onClick={() => save.mutate()}>
          Зберегти
        </Button>
      </div>
    </section>
  );
}

/* ---------- Ряд рік × місяць ---------- */

function SeriesEditor({ unitId, kind }: { unitId: number; kind: SeriesKind }) {
  const meta = SERIES.find((s) => s.kind === kind)!;
  const q = useSeries(unitId, kind);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const values = useMemo(() => new Map((q.data?.values ?? []).map((v) => [`${v.year}|${v.month}`, v.value])), [q.data]);

  const valid = (v: number | null) => v != null && (kind === 'indoor' || v >= 0) && (kind !== 'days' || Number.isInteger(v));
  const { items, invalid } = useMemo(() => {
    let invalid = 0;
    const items: { year: number; month: number; value: number }[] = [];
    for (const [k, raw] of Object.entries(draft)) {
      const [year, month] = k.split('|').map(Number);
      const v = parseNum(raw);
      if (!valid(v)) {
        if (raw.trim() !== '' || values.has(k)) invalid++;
        continue;
      }
      if (v !== values.get(k)) items.push({ year, month, value: v! });
    }
    return { items, invalid };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, values, kind]);

  const saveSeries = useSaveSeries(unitId, kind);
  const save = { ...saveSeries, mutate: () => saveSeries.mutate(items, { onSuccess: () => setDraft({}) }) };

  if (q.isError) return <ErrorState message={errorText(q.error)} onRetry={() => q.refetch()} />;
  if (q.isPending) return <TableSkeleton rows={10} cols={12} first={120} />;
  if (!q.data.isLeaf) {
    return (
      <EmptyState
        icon={ListTree}
        title="Оберіть листовий підрозділ"
        text="Вхідні дані вносяться для листових підрозділів. Для проміжних одиниць і підприємства витрати підсумовуються, а дні беруться календарні."
      />
    );
  }
  const years = [...q.data.years].reverse();

  return (
    <>
      {(items.length > 0 || invalid > 0) && (
        <div className="edit-bar">
          <span>
            Змінено значень: {items.length}
            {invalid > 0 && <span className="edit-bar-err"> · некоректних: {invalid}</span>}
          </span>
          <div className="edit-bar-actions">
            <Button size="sm" onClick={() => setDraft({})} disabled={save.isPending}>
              Скасувати
            </Button>
            <Button size="sm" variant="primary" icon={Save} loading={save.isPending} disabled={!items.length || invalid > 0} onClick={() => save.mutate()}>
              Зберегти
            </Button>
          </div>
          {save.isError && <FormError message={errorText(save.error)} />}
        </div>
      )}
      <div className="table-scroll">
        <table className="table data-table">
          <thead>
            <tr>
              <th className="sticky-col sticky-narrow">
                Рік <span className="row-unit">· {meta.unit}</span>
              </th>
              {MONTHS_SHORT.map((m, i) => (
                <th key={m} className="right" title={MONTHS_LONG[i]}>
                  {m}
                </th>
              ))}
              {kind !== 'indoor' && <th className="right total-col">{kind === 'days' ? 'Разом' : 'За рік'}</th>}
            </tr>
          </thead>
          <tbody>
            {years.map((year) => {
              let total = 0;
              return (
                <tr key={year}>
                  <th scope="row" className="sticky-col sticky-narrow row-head">
                    <span className="row-name">{year}</span>
                  </th>
                  {MONTHS_SHORT.map((_, i) => {
                    const k = `${year}|${i + 1}`;
                    const orig = values.get(k);
                    const raw = draft[k] ?? toInput(orig);
                    const v = parseNum(raw);
                    total += valid(v) ? v! : 0;
                    const changed = draft[k] !== undefined && v !== orig;
                    const bad = draft[k] !== undefined && raw.trim() !== '' && !valid(v);
                    const zero = kind === 'days' && v === 0;
                    return (
                      <td key={i} className="right">
                        <input
                          className={['cell-input', kind === 'expenses' && 'cell-input-wide', changed && 'changed', bad && 'invalid', zero && 'zero-days']
                            .filter(Boolean)
                            .join(' ')}
                          inputMode="decimal"
                          value={raw}
                          aria-label={`${meta.label}, ${MONTHS_LONG[i]} ${year}`}
                          aria-invalid={bad || undefined}
                          title={zero ? 'Підрозділ не працював' : undefined}
                          onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))}
                        />
                      </td>
                    );
                  })}
                  {kind !== 'indoor' && <td className="right total-col">{fmtNum(total, 0)}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
