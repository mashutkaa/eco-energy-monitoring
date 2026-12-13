import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { api, errorText, type UnitResourceRow } from '../../api';
import { parseNum } from '../../format';
import { Button, FormError } from '../../components/ui';
import { invalidateConsumption } from '../../hooks/useUnits';

interface DraftRow {
  tracked: boolean;
  min: string;
  max: string;
}

const toInput = (v: number | null) => (v == null ? '' : String(v).replace('.', ','));

/** Таблиця ресурсів підрозділу: облік (так/ні) і мінімум та максимум за місяць з перевіркою перед збереженням. */
export function LimitsForm({ unitId, rows }: { unitId: number; rows: UnitResourceRow[] }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Record<number, DraftRow>>(() =>
    Object.fromEntries(rows.map((r) => [r.resourceId, { tracked: r.tracked, min: toInput(r.minMonthly), max: toInput(r.maxMonthly) }])),
  );
  const [saved, setSaved] = useState(false);

  const problems = useMemo(() => {
    const p: Record<number, string> = {};
    for (const r of rows) {
      const d = draft[r.resourceId];
      if (!d.tracked) continue;
      const min = parseNum(d.min);
      const max = parseNum(d.max);
      if (min == null || max == null) p[r.resourceId] = `«${r.name}»: вкажіть мінімум і максимум`;
      else if (min < 0 || max < 0) p[r.resourceId] = `«${r.name}»: межі не можуть бути від’ємними`;
      else if (min > max) p[r.resourceId] = `«${r.name}»: мінімум більший за максимум`;
    }
    return p;
  }, [draft, rows]);
  const firstProblem = Object.values(problems)[0];

  const save = useMutation({
    mutationFn: () =>
      api.saveUnitResources(
        unitId,
        rows
          .filter((r) => draft[r.resourceId].tracked)
          .map((r) => ({
            resourceId: r.resourceId,
            minMonthly: parseNum(draft[r.resourceId].min)!,
            maxMonthly: parseNum(draft[r.resourceId].max)!,
          })),
      ),
    onSuccess: () => {
      setSaved(true);
      qc.invalidateQueries({ queryKey: ['unit-resources', unitId] });
      invalidateConsumption(qc);
    },
  });

  const update = (id: number, patch: Partial<DraftRow>) => {
    setSaved(false);
    setDraft((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
  };

  return (
    <>
      <div className="table-scroll">
        <table className="table">
          <thead>
            <tr>
              <th className="w-check">Облік</th>
              <th>Ресурс</th>
              <th>Одиниці</th>
              <th className="right w-num">Мін. за місяць</th>
              <th className="right w-num">Макс. за місяць</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const d = draft[r.resourceId];
              const bad = Boolean(problems[r.resourceId]);
              return (
                <tr key={r.resourceId}>
                  <td>
                    <input
                      type="checkbox"
                      className="check"
                      checked={d.tracked}
                      onChange={(e) => update(r.resourceId, { tracked: e.target.checked })}
                      aria-label={`Облік ресурсу «${r.name}»`}
                    />
                  </td>
                  <td className="strong">{r.name}</td>
                  <td className="muted">{r.unit}</td>
                  <td>
                    <input
                      className={`input input-num${bad ? ' invalid' : ''}`}
                      inputMode="decimal"
                      value={d.min}
                      disabled={!d.tracked}
                      placeholder={d.tracked ? '0' : ''}
                      onChange={(e) => update(r.resourceId, { min: e.target.value })}
                      aria-label={`Мінімум за місяць, ${r.name}`}
                      aria-invalid={bad || undefined}
                    />
                  </td>
                  <td>
                    <input
                      className={`input input-num${bad ? ' invalid' : ''}`}
                      inputMode="decimal"
                      value={d.max}
                      disabled={!d.tracked}
                      placeholder={d.tracked ? '0' : ''}
                      onChange={(e) => update(r.resourceId, { max: e.target.value })}
                      aria-label={`Максимум за місяць, ${r.name}`}
                      aria-invalid={bad || undefined}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="card-foot">
        <FormError message={firstProblem ?? (save.isError ? errorText(save.error) : null)} />
        {saved && !save.isPending && (
          <span role="status" className="ok-text">
            Межі збережено. Нові значення застосуються під час наступної генерації.
          </span>
        )}
        <Button variant="primary" icon={Save} loading={save.isPending} disabled={Boolean(firstProblem)} onClick={() => save.mutate()}>
          Зберегти межі
        </Button>
      </div>
    </>
  );
}
