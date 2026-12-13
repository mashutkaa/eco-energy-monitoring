import { Save } from 'lucide-react';
import { Button, FormError } from '../../components/ui';

interface Props {
  changed: number;
  invalid: number;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: () => void;
}

/** Панель ручного введення над таблицею: лічильник змін, «Скасувати» і «Зберегти». */
export function EditBar({ changed, invalid, saving, error, onCancel, onSave }: Props) {
  return (
    <div className="edit-bar">
      <span>
        Ручне введення. Змінено значень: {changed}
        {invalid > 0 && <span className="edit-bar-err"> · некоректних: {invalid}</span>}
      </span>
      <div className="edit-bar-actions">
        <Button size="sm" onClick={onCancel} disabled={saving}>
          Скасувати
        </Button>
        <Button size="sm" variant="primary" icon={Save} loading={saving} disabled={!changed || invalid > 0} onClick={onSave}>
          Зберегти
        </Button>
      </div>
      {error && <FormError message={error} />}
    </div>
  );
}
