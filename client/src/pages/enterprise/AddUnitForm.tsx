import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import type { Unit, UnitType } from '../../api';
import { Button, FormError } from '../../components/ui';

interface Props {
  units: Unit[] | undefined;
  saving: boolean;
  error: string | null;
  /** onSuccess викликається після збереження: поле «Назва» очищується, тип і батько лишаються */
  onSubmit: (body: { name: string; type: UnitType; parentId: number }, onSuccess: () => void) => void;
}

/** Форма додавання структурної одиниці. Батьком може бути будь-яка одиниця, крім обладнання. */
export function AddUnitForm({ units, saving, error, onSubmit }: Props) {
  const [name, setName] = useState('');
  const [type, setType] = useState<UnitType>('DIVISION');
  const [parentId, setParentId] = useState<number | ''>('');

  const parentOptions = (units ?? []).filter((u) => u.type !== 'EQUIPMENT');
  const effectiveParent: number | null = parentId !== '' ? parentId : parentOptions.length ? parentOptions[0].id : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || effectiveParent == null) return;
    onSubmit({ name: name.trim(), type, parentId: effectiveParent }, () => setName(''));
  };

  return (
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
        <select className="input" value={effectiveParent ?? ''} onChange={(e) => setParentId(Number(e.target.value))} disabled={!units}>
          {parentOptions.map((u) => (
            <option key={u.id} value={u.id}>
              {u.id} · {u.name}
            </option>
          ))}
        </select>
      </label>
      <Button type="submit" variant="primary" icon={Plus} loading={saving} disabled={!name.trim() || !units}>
        Додати
      </Button>
      <FormError message={error} />
    </form>
  );
}
