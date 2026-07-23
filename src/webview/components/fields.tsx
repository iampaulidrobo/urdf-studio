import { Vec3 } from '../../shared/types';

export function TextField({
  label,
  value,
  onChange
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}): JSX.Element {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function NumberField({
  label,
  value,
  step = 0.01,
  onChange
}: {
  label: string;
  value: number;
  step?: number;
  onChange: (v: number) => void;
}): JSX.Element {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input
        type="number"
        step={step}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => {
          const parsed = parseFloat(e.target.value);
          onChange(Number.isNaN(parsed) ? 0 : parsed);
        }}
      />
    </label>
  );
}

export function Vec3Field({
  label,
  value,
  step = 0.01,
  onChange
}: {
  label: string;
  value: Vec3;
  step?: number;
  onChange: (v: Vec3) => void;
}): JSX.Element {
  const setAt = (index: number, next: number): void => {
    const copy = [...value] as Vec3;
    copy[index] = next;
    onChange(copy);
  };
  return (
    <div className="field field-vec">
      <span className="field-label">{label}</span>
      <div className="vec-inputs">
        {[0, 1, 2].map((i) => (
          <input
            key={i}
            type="number"
            step={step}
            value={Number.isFinite(value[i]) ? value[i] : 0}
            onChange={(e) => {
              const parsed = parseFloat(e.target.value);
              setAt(i, Number.isNaN(parsed) ? 0 : parsed);
            }}
          />
        ))}
      </div>
    </div>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
}): JSX.Element {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ColorField({
  label,
  rgba,
  onChange
}: {
  label: string;
  rgba: [number, number, number, number];
  onChange: (rgba: [number, number, number, number]) => void;
}): JSX.Element {
  const toHex = (): string => {
    const c = (v: number) =>
      Math.max(0, Math.min(255, Math.round(v * 255)))
        .toString(16)
        .padStart(2, '0');
    return `#${c(rgba[0])}${c(rgba[1])}${c(rgba[2])}`;
  };
  const fromHex = (hex: string): void => {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    onChange([r, g, b, rgba[3]]);
  };
  return (
    <div className="field field-color">
      <span className="field-label">{label}</span>
      <div className="color-inputs">
        <input type="color" value={toHex()} onChange={(e) => fromHex(e.target.value)} />
        <input
          type="number"
          step={0.05}
          min={0}
          max={1}
          title="alpha"
          value={rgba[3]}
          onChange={(e) => {
            const a = parseFloat(e.target.value);
            onChange([rgba[0], rgba[1], rgba[2], Number.isNaN(a) ? 1 : a]);
          }}
        />
      </div>
    </div>
  );
}
