/** Piezas de interfaz con estilo iOS (Liquid Glass) reutilizadas en toda la app. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ALL_DAYS, WEEKDAYS, type Weekday } from "../automations/casa";
import { ChevronIcon, MinusIcon, PlusIcon } from "./icons";

/* ---------- Hoja deslizable (sheet) ---------- */

interface SheetProps {
  title: string;
  onClose: () => void;
  left?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  tall?: boolean;
}

export function Sheet({ title, onClose, left, right, children, tall }: SheetProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className={`sheet glass glass--thick ${tall ? "sheet--tall" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet__grabber" aria-hidden="true" />
        <header className="sheet__bar">
          <div className="sheet__side">{left}</div>
          <h2 className="sheet__title">{title}</h2>
          <div className="sheet__side sheet__side--end">{right}</div>
        </header>
        <div className="sheet__body">{children}</div>
      </div>
    </div>
  );
}

/* ---------- Interruptor iOS ---------- */

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}

export function Toggle({ checked, onChange, label, disabled }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`toggle ${checked ? "toggle--on" : ""}`}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
    >
      <span className="toggle__knob" />
    </button>
  );
}

/* ---------- Rueda de selección (picker iOS) ---------- */

const ITEM_HEIGHT = 40;

interface WheelProps {
  values: number[];
  value: number;
  onChange: (value: number) => void;
  format: (value: number) => string;
  label: string;
}

export function Wheel({ values, value, onChange, format, label }: WheelProps) {
  const ref = useRef<HTMLDivElement>(null);
  const settle = useRef<number | undefined>(undefined);
  const initial = useRef(value);

  // Solo al montar: después manda el scroll del usuario.
  useLayoutEffect(() => {
    const index = Math.max(0, values.indexOf(initial.current));
    if (ref.current) ref.current.scrollTop = index * ITEM_HEIGHT;
  }, [values]);
  useEffect(() => () => window.clearTimeout(settle.current), []);

  const onScroll = () => {
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      const index = Math.min(values.length - 1, Math.max(0, Math.round(el.scrollTop / ITEM_HEIGHT)));
      if (values[index] !== value) onChange(values[index]);
    }, 90);
  };

  const pick = (index: number) => ref.current?.scrollTo({ top: index * ITEM_HEIGHT, behavior: "smooth" });

  return (
    <div
      ref={ref}
      className="wheel"
      role="listbox"
      aria-label={label}
      tabIndex={0}
      onScroll={onScroll}
      onKeyDown={(e) => {
        const i = values.indexOf(value);
        if (e.key === "ArrowDown" && i < values.length - 1) {
          e.preventDefault();
          pick(i + 1);
        }
        if (e.key === "ArrowUp" && i > 0) {
          e.preventDefault();
          pick(i - 1);
        }
      }}
    >
      {values.map((v, i) => (
        <div
          key={v}
          role="option"
          aria-selected={v === value}
          className={`wheel__item ${v === value ? "wheel__item--on" : ""}`}
          onClick={() => pick(i)}
        >
          {format(v)}
        </div>
      ))}
    </div>
  );
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const HOURS = range(24);
const MINUTES = range(60);
const pad = (n: number) => String(n).padStart(2, "0");

/** Selector de hora "HH:MM" con dos ruedas. */
export function TimeWheel({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [h, m] = value.split(":").map(Number);
  return (
    <div className="wheels">
      <div className="wheels__band" aria-hidden="true" />
      <Wheel label="Hora" values={HOURS} value={h} format={pad} onChange={(nh) => onChange(`${pad(nh)}:${pad(m)}`)} />
      <span className="wheels__sep">:</span>
      <Wheel label="Minutos" values={MINUTES} value={m} format={pad} onChange={(nm) => onChange(`${pad(h)}:${pad(nm)}`)} />
    </div>
  );
}

/** Selector de duración: horas y minutos. */
export function DurationWheel({
  hours,
  minutes,
  onChange,
}: {
  hours: number;
  minutes: number;
  onChange: (hours: number, minutes: number) => void;
}) {
  return (
    <div className="wheels">
      <div className="wheels__band" aria-hidden="true" />
      <Wheel label="Horas" values={HOURS} value={hours} format={(v) => `${v} h`} onChange={(v) => onChange(v, minutes)} />
      <Wheel label="Minutos" values={MINUTES} value={minutes} format={(v) => `${v} min`} onChange={(v) => onChange(hours, v)} />
    </div>
  );
}

/* ---------- Controles segmentados, días, stepper ---------- */

interface SegmentedProps<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}

export function Segmented<T extends string>({ options, value, onChange, label }: SegmentedProps<T>) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={`segmented__item ${value === o.value ? "segmented__item--on" : ""}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function DaysPicker({ value, onChange }: { value: Weekday[]; onChange: (days: Weekday[]) => void }) {
  const every = value.length === 0 || value.length === 7;
  const toggle = (d: Weekday) => {
    const current = every ? ALL_DAYS : value;
    const next = current.includes(d) ? current.filter((x) => x !== d) : [...current, d];
    if (next.length === 0) return; // al menos un día
    onChange(next.length === 7 ? [] : next);
  };
  return (
    <div className="days">
      <div className="days__row" role="group" aria-label="Días">
        {WEEKDAYS.map((d) => {
          const on = every || value.includes(d.key);
          return (
            <button
              key={d.key}
              type="button"
              aria-pressed={on}
              aria-label={d.long}
              className={`day ${on ? "day--on" : ""}`}
              onClick={() => toggle(d.key)}
            >
              {d.short}
            </button>
          );
        })}
      </div>
      <button type="button" className="link-btn" onClick={() => onChange([])} disabled={every}>
        Todos los días
      </button>
    </div>
  );
}

interface StepperProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  label: string;
  onChange: (value: number) => void;
}

export function Stepper({ value, min, max, step = 1, unit, label, onChange }: StepperProps) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" className="round-btn" aria-label="Menos" disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        <MinusIcon />
      </button>
      <span className="stepper__value">
        {value}
        {unit}
      </span>
      <button type="button" className="round-btn" aria-label="Más" disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        <PlusIcon />
      </button>
    </div>
  );
}

/* ---------- Filas de lista ---------- */

interface RowProps {
  icon?: ReactNode;
  tone?: string;
  title: string;
  detail?: string;
  onClick?: () => void;
  trailing?: ReactNode;
}

export function Row({ icon, tone, title, detail, onClick, trailing }: RowProps) {
  const content = (
    <>
      {icon && <span className={`row__icon ${tone ? `tone-${tone}` : ""}`}>{icon}</span>}
      <span className="row__text">
        <span className="row__title">{title}</span>
        {detail && <span className="row__detail">{detail}</span>}
      </span>
      {trailing ?? (onClick && <ChevronIcon className="row__chevron" width={18} height={18} />)}
    </>
  );
  return onClick ? (
    <button type="button" className="row" onClick={onClick}>
      {content}
    </button>
  ) : (
    <div className="row">{content}</div>
  );
}

/** Reloj que avanza cada `ms` mientras `enabled` sea verdadero (para cuentas atrás en pantalla). */
export function useNow(ms: number, enabled: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms, enabled]);
  return now;
}
