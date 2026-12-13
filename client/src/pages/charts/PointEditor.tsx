import { useState, type FormEvent } from 'react';
import { Check, RotateCcw, Trash2, X } from 'lucide-react';
import { fmtNum, parseNum } from '../../format';
import { Button, FormError } from '../../components/ui';

interface Props {
  label: string;
  unit: string;
  digits: number;
  original: number | null;
  current: number | null;
  /** Точку вже змінено або видалено */
  overridden: boolean;
  onApply: (value: number | null) => void;
  onRevert: () => void;
  onClose: () => void;
}

/** Маленька форма режиму експерта: змінити значення точки або видалити її. У БД нічого не змінюється. */
export function PointEditor({ label, unit, digits, original, current, overridden, onApply, onRevert, onClose }: Props) {
  const [raw, setRaw] = useState(current == null ? '' : String(current).replace('.', ','));
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = parseNum(raw);
    if (v == null) return setError('Введіть число');
    if (v < 0) return setError('Значення не може бути від’ємним');
    onApply(v);
  };
  return (
    <form className="point-editor" onSubmit={submit} aria-label="Зміна точки графіка">
      <div className="point-editor-head">
        <span className="strong">{label}</span>
        <span className="muted">
          Вихідне значення: {original == null ? 'немає даних' : `${fmtNum(original, digits)} ${unit}`}
        </span>
        <button type="button" className="icon-btn" aria-label="Закрити" title="Закрити" onClick={onClose}>
          <X size={16} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      <div className="point-editor-row">
        <label className="inline-field">
          Нове значення{unit ? `, ${unit}` : ''}
          <input
            className="input input-compact"
            inputMode="decimal"
            autoFocus
            value={raw}
            onChange={(e) => {
              setRaw(e.target.value);
              setError(null);
            }}
          />
        </label>
        <Button size="sm" variant="primary" type="submit" icon={Check}>
          Застосувати
        </Button>
        <Button size="sm" type="button" icon={Trash2} onClick={() => onApply(null)}>
          Видалити точку
        </Button>
        {overridden && (
          <Button size="sm" type="button" variant="ghost" icon={RotateCcw} onClick={onRevert}>
            Повернути вихідне
          </Button>
        )}
      </div>
      <FormError message={error} />
    </form>
  );
}
