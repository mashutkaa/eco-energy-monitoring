import { useState } from 'react';
import { errorText } from '../../api';
import { Card, CardHeader, ErrorState, FormError } from '../../components/ui';
import { useUnitActions, useUnits } from '../../hooks/useUnits';
import { AddUnitForm } from './AddUnitForm';
import { UnitsTable } from './UnitsTable';
import { UnitTree } from './UnitTree';

/** Структурні одиниці: дерево ієрархії, таблиця «Підприємство» і форма додавання. */
export function UnitsCard() {
  const { query: q, tree, byId } = useUnits();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { create, remove } = useUnitActions({ onDeleted: () => setDeleteError(null) });

  return (
    <Card>
      <CardHeader title="Структурні одиниці" aside={<span className="caption">Таблиця «Підприємство»{q.data ? ` · ${q.data.length} записів` : ''}</span>} />
      {q.isError ? (
        <ErrorState message={errorText(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <div className="units-layout">
          <UnitTree tree={tree} loading={q.isPending} />
          <div className="units-table">
            <UnitsTable
              tree={tree}
              byId={byId}
              loading={q.isPending}
              deleting={remove.isPending}
              onDelete={(unit) => {
                if (window.confirm(`Видалити «${unit.name}»? Разом з одиницею буде видалено її дані споживання.`)) {
                  remove.mutate(unit.id, { onError: (e) => setDeleteError(errorText(e)) });
                }
              }}
            />
            {deleteError && (
              <div className="inline-error">
                <FormError message={deleteError} />
              </div>
            )}
            <AddUnitForm
              units={q.data}
              saving={create.isPending}
              error={create.isError ? errorText(create.error) : null}
              onSubmit={(body, onSuccess) => create.mutate(body, { onSuccess })}
            />
          </div>
        </div>
      )}
    </Card>
  );
}
