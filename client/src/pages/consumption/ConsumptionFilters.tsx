import type { Mode } from '../../api';

export const YEARS = Array.from({ length: 10 }, (_, i) => 2025 - i);

interface Props {
  options: { id: number; label: string }[];
  unitId: number | null;
  onUnit: (id: number) => void;
  year: number;
  onYear: (year: number) => void;
  mode: Mode;
  onMode: (mode: Mode) => void;
  disabled: boolean;
}

/** Фільтри над таблицею: підрозділ, рік і що показувати (обсяги чи витрати). */
export function ConsumptionFilters({ options, unitId, onUnit, year, onYear, mode, onMode, disabled }: Props) {
  return (
    <div className="filters">
      <label className="inline-field">
        Підрозділ
        <select className="input" value={unitId ?? ''} disabled={disabled || !options.length} onChange={(e) => onUnit(Number(e.target.value))}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className="inline-field">
        Рік
        <select className="input" value={year} disabled={disabled} onChange={(e) => onYear(Number(e.target.value))}>
          {YEARS.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </label>
      <div className="segmented" role="group" aria-label="Показники">
        <button type="button" className={mode === 'volume' ? 'seg active' : 'seg'} aria-pressed={mode === 'volume'} disabled={disabled} onClick={() => onMode('volume')}>
          Обсяги
        </button>
        <button type="button" className={mode === 'cost' ? 'seg active' : 'seg'} aria-pressed={mode === 'cost'} disabled={disabled} onClick={() => onMode('cost')}>
          Витрати, грн
        </button>
      </div>
    </div>
  );
}
