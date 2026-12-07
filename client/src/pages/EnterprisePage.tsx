import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, CornerDownRight, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { api, errorText, type Enterprise, type Unit, type UnitResourceRow, type UnitType } from '../api';
import { fmtInt, parseNum, UNIT_TYPE_LABEL } from '../format';
import { Button, Card, CardHeader, ErrorState, FormError, PageHeader, Skeleton } from '../components/ui';

export function EnterprisePage() {
  return (
    <div className="page">
      <PageHeader title="Підприємство" sub="Паспорт, структурні одиниці та межі генерації обсягів споживання" />
      <PassportCard />
      <UnitsCard />
      <LimitsCard />
    </div>
  );
}

/* ---------------- Паспорт ---------------- */

function PassportCard() {
  const q = useQuery({ queryKey: ['enterprise'], queryFn: api.enterprise });
  const [editing, setEditing] = useState(false);

  return (
    <Card>
      <CardHeader
        title="Паспорт підприємства"
        aside={
          q.data && !editing ? (
            <Button size="sm" icon={Pencil} onClick={() => setEditing(true)}>
              Редагувати
            </Button>
          ) : null
        }
      />
      <div className="card-body">
        {q.isPending ? (
          <dl className="passport">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i}>
                <Skeleton width={90} height={10} />
                <Skeleton width="80%" height={14} />
              </div>
            ))}
          </dl>
        ) : q.isError ? (
          <ErrorState message={errorText(q.error)} onRetry={() => q.refetch()} />
        ) : editing ? (
          <PassportForm data={q.data} onDone={() => setEditing(false)} />
        ) : (
          <dl className="passport">
            <div>
              <dt>Назва</dt>
              <dd>{q.data.fullName}</dd>
            </div>
            <div>
              <dt>Код ЄДРПОУ</dt>
              <dd className="num">{q.data.edrpou}</dd>
            </div>
            <div>
              <dt>Адреса</dt>
              <dd>{q.data.address}</dd>
            </div>
            <div>
              <dt>Сфера діяльності</dt>
              <dd>КВЕД {q.data.kved}</dd>
            </div>
            <div>
              <dt>Кількість працівників</dt>
              <dd>
                {q.data.employees != null ? fmtInt(q.data.employees) : 'не вказано'}
                {q.data.employeesYear ? ` (${q.data.employeesYear} рік)` : ''}
              </dd>
            </div>
            <div>
              <dt>Джерела інформації</dt>
              <dd>{q.data.sources || 'не вказано'}</dd>
            </div>
          </dl>
        )}
      </div>
    </Card>
  );
}

function PassportForm({ data, onDone }: { data: Enterprise; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    fullName: data.fullName,
    shortName: data.shortName,
    edrpou: data.edrpou,
    address: data.address,
    kved: data.kved,
    employees: data.employees != null ? String(data.employees) : '',
    employeesYear: data.employeesYear != null ? String(data.employeesYear) : '',
    sources: data.sources,
  });
  const [localError, setLocalError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (body: Omit<Enterprise, 'id'>) => api.updateEnterprise(data.id, body),
    onSuccess: (e) => {
      qc.setQueryData(['enterprise'], e);
      onDone();
    },
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const employees = f.employees.trim() ? parseNum(f.employees) : null;
    const employeesYear = f.employeesYear.trim() ? parseNum(f.employeesYear) : null;
    if ((f.employees.trim() && employees == null) || (f.employeesYear.trim() && employeesYear == null)) {
      setLocalError('Кількість працівників і рік мають бути числами');
      return;
    }
    setLocalError(null);
    save.mutate({ ...f, employees, employeesYear });
  };

  return (
    <form className="form-grid" onSubmit={submit}>
      <label className="field span-2">
        Повна назва
        <input className="input" value={f.fullName} onChange={set('fullName')} required />
      </label>
      <label className="field">
        Коротка назва
        <input className="input" value={f.shortName} onChange={set('shortName')} required />
      </label>
      <label className="field">
        Код ЄДРПОУ
        <input className="input" value={f.edrpou} onChange={set('edrpou')} inputMode="numeric" maxLength={8} required />
      </label>
      <label className="field span-2">
        Адреса
        <input className="input" value={f.address} onChange={set('address')} required />
      </label>
      <label className="field span-2">
        Сфера діяльності (КВЕД)
        <input className="input" value={f.kved} onChange={set('kved')} required />
      </label>
      <label className="field">
        Кількість працівників
        <input className="input" value={f.employees} onChange={set('employees')} inputMode="numeric" />
      </label>
      <label className="field">
        Рік
        <input className="input" value={f.employeesYear} onChange={set('employeesYear')} inputMode="numeric" />
      </label>
      <label className="field span-2">
        Джерела інформації
        <input className="input" value={f.sources} onChange={set('sources')} />
      </label>
      <div className="form-actions span-2">
        <FormError message={localError ?? (save.isError ? errorText(save.error) : null)} />
        <Button type="button" onClick={onDone} disabled={save.isPending}>
          Скасувати
        </Button>
        <Button type="submit" variant="primary" icon={Save} loading={save.isPending}>
          Зберегти
        </Button>
      </div>
    </form>
  );
}

/* ---------------- Структурні одиниці ---------------- */

interface TreeNode {
  unit: Unit;
  depth: number;
}

function buildTree(units: Unit[]): TreeNode[] {
  const out: TreeNode[] = [];
  const walk = (parentId: number | null, depth: number) => {
    for (const u of units.filter((x) => x.parentId === parentId)) {
      out.push({ unit: u, depth });
      walk(u.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

function UnitsCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['units'], queryFn: api.units });
  const tree = useMemo(() => buildTree(q.data ?? []), [q.data]);
  const byId = useMemo(() => new Map((q.data ?? []).map((u) => [u.id, u])), [q.data]);

  const [name, setName] = useState('');
  const [type, setType] = useState<UnitType>('DIVISION');
  const [parentId, setParentId] = useState<number | ''>('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['units'] });
    qc.invalidateQueries({ queryKey: ['unit-resources'] });
    qc.invalidateQueries({ queryKey: ['table'] });
    qc.invalidateQueries({ queryKey: ['summary'] });
  };

  const create = useMutation({
    mutationFn: api.createUnit,
    onSuccess: () => {
      setName('');
      invalidate();
    },
  });
  const remove = useMutation({
    mutationFn: api.deleteUnit,
    onSuccess: () => {
      setDeleteError(null);
      invalidate();
    },
    onError: (e) => setDeleteError(errorText(e)),
  });

  const parentOptions = (q.data ?? []).filter((u) => u.type !== 'EQUIPMENT');
  const effectiveParent: number | null = parentId !== '' ? parentId : parentOptions.length ? parentOptions[0].id : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || effectiveParent == null) return;
    create.mutate({ name: name.trim(), type, parentId: effectiveParent });
  };

  return (
    <Card>
      <CardHeader title="Структурні одиниці" aside={<span className="caption">Таблиця «Підприємство»{q.data ? ` · ${q.data.length} записів` : ''}</span>} />
      {q.isError ? (
        <ErrorState message={errorText(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <div className="units-layout">
          <div className="tree" aria-label="Ієрархія структурних одиниць">
            <span className="caption">Ієрархія</span>
            {q.isPending
              ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} width={`${70 - i * 6}%`} height={14} className="tree-sk" />)
              : (
                <ul>
                  {tree.map(({ unit, depth }) => (
                    <li key={unit.id} style={{ paddingLeft: depth * 22 }} className={depth === 0 ? 'tree-root' : undefined}>
                      {depth === 0 ? (
                        <Building2 size={16} strokeWidth={1.75} className="accent" aria-hidden />
                      ) : (
                        <CornerDownRight size={14} strokeWidth={1.75} className="faint" aria-hidden />
                      )}
                      <span>{unit.name}</span>
                    </li>
                  ))}
                </ul>
              )}
          </div>
          <div className="units-table">
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Код</th>
                    <th>Назва структурної одиниці</th>
                    <th>Тип</th>
                    <th>Код верхнього рівня</th>
                    <th>
                      <span className="sr-only">Дії</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {q.isPending
                    ? Array.from({ length: 6 }, (_, i) => (
                        <tr key={i}>
                          {[24, 200, 80, 140, 20].map((w, j) => (
                            <td key={j}>
                              <Skeleton width={w} />
                            </td>
                          ))}
                        </tr>
                      ))
                    : tree.map(({ unit }) => {
                        const parent = unit.parentId ? byId.get(unit.parentId) : null;
                        const removable = unit.parentId !== null && !unit.hasChildren;
                        return (
                          <tr key={unit.id}>
                            <td className="num muted">{unit.id}</td>
                            <td className="strong wrap">{unit.name}</td>
                            <td>{UNIT_TYPE_LABEL[unit.type]}</td>
                            <td className="num wrap">{parent ? `${parent.id} · ${parent.name}` : '0'}</td>
                            <td className="cell-actions">
                              {removable && (
                                <button
                                  type="button"
                                  className="icon-btn danger"
                                  aria-label={`Видалити «${unit.name}»`}
                                  title="Видалити"
                                  disabled={remove.isPending}
                                  onClick={() => {
                                    if (window.confirm(`Видалити «${unit.name}»? Разом з одиницею буде видалено її дані споживання.`)) {
                                      remove.mutate(unit.id);
                                    }
                                  }}
                                >
                                  <Trash2 size={16} strokeWidth={1.75} aria-hidden />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                </tbody>
              </table>
            </div>
            {deleteError && (
              <div className="inline-error">
                <FormError message={deleteError} />
              </div>
            )}
            <form className="add-form" onSubmit={submit}>
              <label className="field grow-2">
                Назва
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Напр., Кондитерський цех" />
              </label>
              <label className="field grow-1">
                Тип
                <select className="input" value={type} onChange={(e) => setType(e.target.value as UnitType)}>
                  <option value="DIVISION">Підрозділ</option>
                  <option value="BUILDING">Будівля</option>
                  <option value="EQUIPMENT">Обладнання</option>
                </select>
              </label>
              <label className="field grow-1">
                Підпорядковується
                <select className="input" value={effectiveParent ?? ''} onChange={(e) => setParentId(Number(e.target.value))} disabled={!q.data}>
                  {parentOptions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.id} · {u.name}
                    </option>
                  ))}
                </select>
              </label>
              <Button type="submit" variant="primary" icon={Plus} loading={create.isPending} disabled={!name.trim() || !q.data}>
                Додати
              </Button>
              <FormError message={create.isError ? errorText(create.error) : null} />
            </form>
          </div>
        </div>
      )}
    </Card>
  );
}

/* ---------------- Ресурси підрозділу і межі ---------------- */

function LimitsCard() {
  const units = useQuery({ queryKey: ['units'], queryFn: api.units });
  const leaves = useMemo(() => (units.data ?? []).filter((u) => !u.hasChildren && u.parentId !== null), [units.data]);
  const [selected, setSelected] = useState<number | null>(null);
  const unitId = selected != null && leaves.some((u) => u.id === selected) ? selected : (leaves[0]?.id ?? null);

  const q = useQuery({
    queryKey: ['unit-resources', unitId],
    queryFn: () => api.unitResources(unitId!),
    enabled: unitId != null,
  });

  return (
    <Card>
      <CardHeader
        title="Ресурси підрозділу і межі генерації"
        sub="Помісячні обсяги генеруються випадково між мінімумом і максимумом. Для теплової енергії межі задаються для січня."
        aside={
          <label className="inline-field">
            Підрозділ
            <select className="input" value={unitId ?? ''} onChange={(e) => setSelected(Number(e.target.value))} disabled={!leaves.length}>
              {leaves.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
        }
      />
      {units.isError || q.isError ? (
        <ErrorState message={errorText(units.error ?? q.error)} onRetry={() => (units.isError ? units.refetch() : q.refetch())} />
      ) : !q.data || unitId == null ? (
        <LimitsSkeleton />
      ) : (
        <LimitsEditor key={`${unitId}-${q.dataUpdatedAt}`} unitId={unitId} rows={q.data} />
      )}
    </Card>
  );
}

function LimitsSkeleton() {
  return (
    <div className="table-scroll">
      <table className="table">
        <tbody>
          {Array.from({ length: 8 }, (_, i) => (
            <tr key={i}>
              <td>
                <Skeleton width={18} height={18} />
              </td>
              <td>
                <Skeleton width={180} />
              </td>
              <td>
                <Skeleton width={50} />
              </td>
              <td>
                <Skeleton width={110} height={30} />
              </td>
              <td>
                <Skeleton width={110} height={30} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface DraftRow {
  tracked: boolean;
  min: string;
  max: string;
}

const toInput = (v: number | null) => (v == null ? '' : String(v).replace('.', ','));

function LimitsEditor({ unitId, rows }: { unitId: number; rows: UnitResourceRow[] }) {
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
      qc.invalidateQueries({ queryKey: ['table'] });
      qc.invalidateQueries({ queryKey: ['summary'] });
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

