import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Save } from 'lucide-react';
import { api, errorText, type Enterprise } from '../../api';
import { fmtInt, parseNum } from '../../format';
import { Button, Card, CardHeader, ErrorState, FormError, Skeleton } from '../../components/ui';

/** Паспорт підприємства: перегляд і форма редагування. */
export function PassportCard() {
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
