import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, errorText } from '../../api';
import { Card, CardHeader, ErrorState, Skeleton } from '../../components/ui';
import { useUnits } from '../../hooks/useUnits';
import { LimitsForm } from './LimitsForm';

/** Ресурси листового підрозділу та межі генерації: вибір підрозділу і форма меж. */
export function LimitsCard() {
  const { query: units, leaves } = useUnits();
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
        <LimitsForm key={`${unitId}-${q.dataUpdatedAt}`} unitId={unitId} rows={q.data} />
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
