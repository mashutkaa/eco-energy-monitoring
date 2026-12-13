import { Trash2 } from 'lucide-react';
import type { Unit } from '../../api';
import { UNIT_TYPE_LABEL } from '../../format';
import { Skeleton } from '../../components/ui';
import type { TreeNode } from '../../hooks/useUnits';

interface Props {
  tree: TreeNode[];
  byId: Map<number, Unit>;
  loading: boolean;
  deleting: boolean;
  onDelete: (unit: Unit) => void;
}

/** Таблиця «Підприємство»: код, назва, тип і код верхнього рівня. Видаляти можна лише листові одиниці. */
export function UnitsTable({ tree, byId, loading, deleting, onDelete }: Props) {
  return (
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
          {loading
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
                          disabled={deleting}
                          onClick={() => onDelete(unit)}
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
  );
}
