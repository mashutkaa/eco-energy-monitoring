import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { Coins, Plus, Trash2 } from 'lucide-react';
import { api, errorText, type Resource, type ResourceKind, type Tariff } from '../api';
import { fmtDate, fmtMoney, parseNum, todayIso } from '../format';
import { Button, Card, CardHeader, EmptyState, ErrorState, FormError, PageHeader, Skeleton } from '../components/ui';

export function ResourcesPage() {
  const resources = useQuery({ queryKey: ['resources'], queryFn: api.resources });
  const [selected, setSelected] = useState<number | null>(null);
  const tariffable = (resources.data ?? []).filter((r) => r.kind === 'CONSUMPTION');
  const resourceId = selected != null && tariffable.some((r) => r.id === selected) ? selected : (tariffable[0]?.id ?? null);

  return (
    <div className="page">
      <PageHeader
        title="Ресурси і тарифи"
        sub="Довідники ресурсів і тарифів з періодом дії. Витрати рахуються за тарифом, чинним на 1-ше число місяця споживання."
      />
      <div className="split">
        <ResourcesCard query={resources} />
        <TariffsCard resources={tariffable} resourceId={resourceId} onSelect={setSelected} loading={resources.isPending} />
      </div>
    </div>
  );
}

function ResourcesCard({ query }: { query: UseQueryResult<Resource[]> }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('');
  const [kind, setKind] = useState<ResourceKind>('CONSUMPTION');
  const create = useMutation({
    mutationFn: api.createResource,
    onSuccess: () => {
      setName('');
      setUnit('');
      setKind('CONSUMPTION');
      qc.invalidateQueries({ queryKey: ['resources'] });
      qc.invalidateQueries({ queryKey: ['unit-resources'] });
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !unit.trim()) return;
    create.mutate({ name: name.trim(), unit: unit.trim(), kind });
  };

  return (
    <Card className="split-narrow">
      <CardHeader title="Ресурси" aside={<span className="caption">Таблиця «Ресурс»</span>} />
      {query.isError ? (
        <ErrorState message={errorText(query.error)} onRetry={() => query.refetch()} />
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Код</th>
                <th>Назва</th>
                <th>Одиниці</th>
              </tr>
            </thead>
            <tbody>
              {query.isPending
                ? Array.from({ length: 10 }, (_, i) => (
                    <tr key={i}>
                      <td>
                        <Skeleton width={20} />
                      </td>
                      <td>
                        <Skeleton width={170} />
                      </td>
                      <td>
                        <Skeleton width={50} />
                      </td>
                    </tr>
                  ))
                : query.data.map((r) => (
                    <tr key={r.id}>
                      <td className="num muted">{r.id}</td>
                      <td className="strong wrap">
                        {r.name}
                        {r.kind === 'PRODUCTION' && <span className="cell-note">без тарифу</span>}
                      </td>
                      <td className="muted">{r.unit}</td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      )}
      <form className="add-form" onSubmit={submit}>
        <label className="field grow-2">
          Назва
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Напр., Вугілля" />
        </label>
        <label className="field grow-1">
          Одиниці
          <input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="т" />
        </label>
        <label className="field grow-2">
          Вид
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as ResourceKind)}>
            <option value="CONSUMPTION">Споживаний ресурс</option>
            <option value="PRODUCTION">Обсяги виробництва</option>
          </select>
        </label>
        <Button type="submit" variant="primary" icon={Plus} loading={create.isPending} disabled={!name.trim() || !unit.trim()}>
          Додати
        </Button>
        <FormError message={create.isError ? errorText(create.error) : null} />
      </form>
    </Card>
  );
}

function tariffState(t: Tariff, today: string) {
  if (t.validFrom <= today && today <= t.validTo) return 'active';
  if (t.validTo < today) return 'archive';
  return 'future';
}

function TariffsCard({
  resources,
  resourceId,
  onSelect,
  loading,
}: {
  resources: Resource[];
  resourceId: number | null;
  onSelect: (id: number) => void;
  loading: boolean;
}) {
  const qc = useQueryClient();
  const resource = resources.find((r) => r.id === resourceId);
  const q = useQuery({
    queryKey: ['tariffs', resourceId],
    queryFn: () => api.tariffs(resourceId!),
    enabled: resourceId != null,
  });
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [price, setPrice] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const onChanged = () => {
    qc.invalidateQueries({ queryKey: ['tariffs', resourceId] });
    qc.invalidateQueries({ queryKey: ['table'] });
    qc.invalidateQueries({ queryKey: ['summary'] });
  };
  const create = useMutation({
    mutationFn: api.createTariff,
    onSuccess: () => {
      setFrom('');
      setTo('');
      setPrice('');
      onChanged();
    },
  });
  const remove = useMutation({ mutationFn: api.deleteTariff, onSuccess: onChanged });

  const per = resource ? `грн/${resource.unit}` : 'грн';
  const today = todayIso();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = parseNum(price);
    if (!from || !to) return setLocalError('Вкажіть обидві дати');
    if (from > to) return setLocalError('Дата «Діє з» не може бути пізнішою за «Діє до»');
    if (value == null || value <= 0) return setLocalError('Тариф має бути додатним числом');
    setLocalError(null);
    create.mutate({ resourceId: resourceId!, validFrom: from, validTo: to, price: value });
  };
  const resetErrors = () => {
    setLocalError(null);
    create.reset();
  };

  return (
    <Card className="split-wide">
      <CardHeader
        title="Тарифи"
        aside={
          <label className="inline-field">
            Ресурс
            <select
              className="input"
              value={resourceId ?? ''}
              disabled={loading || !resources.length}
              onChange={(e) => {
                onSelect(Number(e.target.value));
                resetErrors();
              }}
            >
              {resources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        }
      />
      {q.isError ? (
        <ErrorState message={errorText(q.error)} onRetry={() => q.refetch()} />
      ) : q.data && q.data.length === 0 ? (
        <EmptyState icon={Coins} title="Тарифів ще немає" text="Додайте перший тариф з періодом дії. Без тарифу витрати показуються як «немає тарифу»." />
      ) : (
        <div className="table-scroll">
          <table className="table num-table">
            <thead>
              <tr>
                <th>Код</th>
                <th>Діє з</th>
                <th>Діє до</th>
                <th className="right">Тариф</th>
                <th>Стан</th>
                <th>
                  <span className="sr-only">Дії</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {!q.data
                ? Array.from({ length: 4 }, (_, i) => (
                    <tr key={i}>
                      {[20, 80, 80, 90, 70, 20].map((w, j) => (
                        <td key={j}>
                          <Skeleton width={w} />
                        </td>
                      ))}
                    </tr>
                  ))
                : q.data.map((t) => {
                    const state = tariffState(t, today);
                    return (
                      <tr key={t.id}>
                        <td className="muted">{t.id}</td>
                        <td>{fmtDate(t.validFrom)}</td>
                        <td>{fmtDate(t.validTo)}</td>
                        <td className="right strong">
                          {fmtMoney(t.price)} <span className="unit-suffix">{per}</span>
                        </td>
                        <td>
                          {state === 'active' ? (
                            <span className="status-active">
                              <span className="dot" aria-hidden />
                              Чинний
                            </span>
                          ) : (
                            <span className="muted">{state === 'archive' ? 'Архівний' : 'Майбутній'}</span>
                          )}
                        </td>
                        <td className="cell-actions">
                          <button
                            type="button"
                            className="icon-btn danger"
                            aria-label={`Видалити тариф №${t.id}`}
                            title="Видалити"
                            disabled={remove.isPending}
                            onClick={() => {
                              if (window.confirm(`Видалити тариф №${t.id}? Витрати за цей період не будуть розраховані.`)) remove.mutate(t.id);
                            }}
                          >
                            <Trash2 size={16} strokeWidth={1.75} aria-hidden />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>
      )}
      <form className="add-form" onSubmit={submit}>
        <label className="field grow-1">
          Діє з
          <input className="input" type="date" value={from} onChange={(e) => (setFrom(e.target.value), resetErrors())} />
        </label>
        <label className="field grow-1">
          Діє до
          <input className="input" type="date" value={to} onChange={(e) => (setTo(e.target.value), resetErrors())} />
        </label>
        <label className="field grow-1">
          Тариф, {per}
          <input className="input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0,00" />
        </label>
        <Button type="submit" variant="primary" icon={Plus} loading={create.isPending} disabled={resourceId == null || !from || !to || !price}>
          Додати тариф
        </Button>
        <FormError message={localError ?? (create.isError ? errorText(create.error) : remove.isError ? errorText(remove.error) : null)} />
      </form>
    </Card>
  );
}
