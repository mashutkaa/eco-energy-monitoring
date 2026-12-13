import { Building2, CornerDownRight } from 'lucide-react';
import { Skeleton } from '../../components/ui';
import type { TreeNode } from '../../hooks/useUnits';

/** Ієрархія структурних одиниць з відступами за рівнем вкладеності. */
export function UnitTree({ tree, loading }: { tree: TreeNode[]; loading: boolean }) {
  return (
    <div className="tree" aria-label="Ієрархія структурних одиниць">
      <span className="caption">Ієрархія</span>
      {loading ? (
        Array.from({ length: 6 }, (_, i) => <Skeleton key={i} width={`${70 - i * 6}%`} height={14} className="tree-sk" />)
      ) : (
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
  );
}
