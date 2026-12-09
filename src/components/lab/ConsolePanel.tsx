import type { ReactNode } from 'react';

export function ControlSection({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className="cn-sec">
      <div className="cn-sec-head">
        <h4>{title}</h4>
        {note ? <span>{note}</span> : null}
      </div>
      <div className="cn-sec-body">{children}</div>
    </section>
  );
}

export function Readout({
  label,
  value,
  unit,
  tone,
}: {
  label: string;
  value: string | number;
  unit?: string;
  tone?: 'red' | 'blue' | 'green' | 'amber';
}) {
  return (
    <div className={`rd${tone ? ` ${tone}` : ''}`}>
      <span>{label}</span>
      <b>
        {value}
        {unit ? <small>{unit}</small> : null}
      </b>
    </div>
  );
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="tg">
      <span className="tg-copy">
        <b>{label}</b>
        {hint ? <small>{hint}</small> : null}
      </span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}

export function TickSlider({
  value,
  min = 0,
  max = 100,
  step = 1,
  label,
  unit,
  formatValue,
  onChange,
}: {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  label: string;
  unit?: string;
  formatValue?: (value: number) => string;
  onChange: (value: number) => void;
}) {
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) && max >= safeMin ? max : safeMin + 100;
  const safeValue = Number.isFinite(value) ? Math.max(safeMin, Math.min(safeMax, value)) : safeMin;
  const display = formatValue ? formatValue(safeValue) : String(safeValue);
  return (
    <label className="ts">
      <span className="ts-head">
        <span>{label}</span>
        <b>
          {display}
          {unit ? <small>{unit}</small> : null}
        </b>
      </span>
      <input
        type="range"
        min={safeMin}
        max={safeMax}
        step={step}
        value={safeValue}
        onChange={(event) => {
          const next = Number(event.target.value);
          if (Number.isFinite(next)) onChange(Math.max(safeMin, Math.min(safeMax, next)));
        }}
      />
    </label>
  );
}

export function PresetPills({
  items,
  active,
  onSelect,
}: {
  items: readonly { key: string; label: string }[];
  active: string;
  onSelect: (key: string) => void;
}) {
  return (
    <div className="pills">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          className={active === item.key ? 'on' : undefined}
          onClick={() => onSelect(item.key)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function Swatches({
  items,
  active,
  onSelect,
}: {
  items: readonly { key: string; color: string; label: string }[];
  active: string;
  onSelect: (key: string) => void;
}) {
  return (
    <div className="swatches">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          className={active === item.key ? 'on' : undefined}
          onClick={() => onSelect(item.key)}
          title={item.label}
        >
          <i style={{ background: item.color }} />
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}

export function ConsolePanel({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <aside className="cn" aria-label="控制台">
      <header className="cn-head">
        <div>
          <span>控制台 / CONSOLE</span>
          <h3>{title}</h3>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
      </header>
      <div className="cn-scroll">{children}</div>
      {footer ? <footer className="cn-foot">{footer}</footer> : null}
    </aside>
  );
}
