import { useState, type ReactNode } from "react";
import type { SwitchItem } from "../model";
import { domainOf, isOn, isUnavailable } from "../model";
import { describeDays, formatRemaining, type Power, type Weekday } from "../automations/casa";
import type { AutomationsApi, ScheduleItem } from "../automations/useAutomations";
import { BackIcon, ClockIcon, PlugIcon, PowerIcon, TimerIcon, TrashIcon, TvIcon } from "./icons";
import { DaysPicker, DurationWheel, Row, Segmented, Sheet, TimeWheel, Toggle, useNow } from "./ui";

type View = { name: "main" } | { name: "countdown" } | { name: "schedules" } | { name: "schedule"; item?: ScheduleItem };

interface Props {
  item: SwitchItem;
  auto: AutomationsApi;
  onToggle: (entityId: string, on: boolean) => void;
  onError: (message: string) => void;
  onClose: () => void;
}

const QUICK = [
  { label: "15 min", h: 0, m: 15 },
  { label: "30 min", h: 0, m: 30 },
  { label: "1 h", h: 1, m: 0 },
  { label: "2 h", h: 2, m: 0 },
];

export function DeviceSheet({ item, auto, onToggle, onError, onClose }: Props) {
  const [view, setView] = useState<View>({ name: "main" });
  const [busy, setBusy] = useState(false);
  const id = item.entity.entity_id;
  const on = isOn(item.entity);
  const offline = isUnavailable(item.entity);
  const countdown = auto.activeCountdown(id);
  const schedules = auto.schedulesFor(id);
  const now = useNow(1000, Boolean(countdown));
  const Icon = domainOf(id) === "media_player" ? TvIcon : PlugIcon;

  const guard = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    try {
      await fn();
      after?.();
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const back = (
    <button type="button" className="nav-btn" onClick={() => setView(view.name === "schedule" ? { name: "schedules" } : { name: "main" })}>
      <BackIcon width={20} height={20} />
      Atrás
    </button>
  );
  const close = (
    <button type="button" className="nav-btn nav-btn--end" onClick={onClose}>
      Listo
    </button>
  );

  /* ---------- Cuenta atrás ---------- */
  if (view.name === "countdown") {
    return <CountdownView item={item} on={on} busy={busy} countdownAt={countdown?.meta.at} countdownAction={countdown?.meta.action}
      now={now} back={back} onClose={onClose}
      onCancel={() => countdown && guard(() => auto.remove(countdown.configId))}
      onStart={(ms) => guard(() => auto.startCountdown(id, on ? "off" : "on", ms), () => setView({ name: "main" }))} />;
  }

  /* ---------- Lista de horarios ---------- */
  if (view.name === "schedules") {
    return (
      <Sheet title="Horarios" onClose={onClose} left={back} right={close}>
        <p className="sheet__subtitle">{item.name}</p>
        {schedules.length === 0 ? (
          <div className="empty-state">
            <ClockIcon width={40} height={40} />
            <p>Sin horarios</p>
            <span>Programa que se encienda o apague solo a una hora, los días que quieras.</span>
          </div>
        ) : (
          <div className="list glass">
            {schedules.map((s) => (
              <Row
                key={s.configId}
                title={s.meta.time}
                detail={`${s.meta.action === "on" ? "Encender" : "Apagar"} · ${describeDays(s.meta.days)}`}
                onClick={() => setView({ name: "schedule", item: s })}
                trailing={<Toggle label={`Activar horario ${s.meta.time}`} checked={s.enabled} onChange={(v) => auto.setEnabled(s, v)} />}
              />
            ))}
          </div>
        )}
        <button type="button" className="btn btn--primary" onClick={() => setView({ name: "schedule" })}>
          Agregar horario
        </button>
      </Sheet>
    );
  }

  /* ---------- Crear / editar horario ---------- */
  if (view.name === "schedule") {
    return (
      <ScheduleEditor
        key={view.item?.configId ?? "new"}
        initial={view.item}
        busy={busy}
        back={back}
        onClose={onClose}
        onSave={(action, time, days) =>
          guard(
            () => auto.save({ kind: "schedule", entity: id, action, time, days }, view.item?.configId),
            () => setView({ name: "schedules" }),
          )
        }
        onDelete={view.item ? () => guard(() => auto.remove(view.item!.configId), () => setView({ name: "schedules" })) : undefined}
      />
    );
  }

  /* ---------- Vista principal ---------- */
  return (
    <Sheet title={item.name} onClose={onClose} right={close}>
      <div className="device">
        <button
          type="button"
          className={`device__power glass ${on ? "device__power--on" : ""}`}
          aria-pressed={on}
          aria-label={on ? "Apagar" : "Encender"}
          disabled={offline}
          onClick={() => onToggle(id, !on)}
        >
          <PowerIcon width={64} height={64} strokeWidth={1.6} />
        </button>
        <p className="device__state">
          <Icon width={16} height={16} />
          {offline ? "Sin conexión" : on ? "Encendido" : "Apagado"}
        </p>
        {countdown && (
          <button type="button" className="pill glass" onClick={() => setView({ name: "countdown" })}>
            <TimerIcon width={15} height={15} />
            {countdown.meta.action === "on" ? "Se enciende" : "Se apaga"} en{" "}
            {formatRemaining(new Date(countdown.meta.at).getTime() - now)}
          </button>
        )}
      </div>

      <div className="device__actions">
        <button type="button" className="action-btn" disabled={offline} onClick={() => onToggle(id, !on)}>
          <span className="action-btn__icon glass">
            <PowerIcon width={22} height={22} />
          </span>
          Interruptor
        </button>
        <button type="button" className="action-btn" onClick={() => setView({ name: "countdown" })}>
          <span className={`action-btn__icon glass ${countdown ? "action-btn__icon--on" : ""}`}>
            <TimerIcon width={22} height={22} />
          </span>
          Cuenta atrás
        </button>
        <button type="button" className="action-btn" onClick={() => setView({ name: "schedules" })}>
          <span className={`action-btn__icon glass ${schedules.length ? "action-btn__icon--on" : ""}`}>
            <ClockIcon width={22} height={22} />
          </span>
          Horario{schedules.length > 0 ? ` (${schedules.length})` : ""}
        </button>
      </div>
    </Sheet>
  );
}

/* ---------- Subvistas ---------- */

interface CountdownViewProps {
  item: SwitchItem;
  on: boolean;
  busy: boolean;
  countdownAt?: string;
  countdownAction?: Power;
  now: number;
  back: ReactNode;
  onClose: () => void;
  onCancel: () => void;
  onStart: (ms: number) => void;
}

function CountdownView({ item, on, busy, countdownAt, countdownAction, now, back, onClose, onCancel, onStart }: CountdownViewProps) {
  const [hours, setHours] = useState(0);
  const [minutes, setMinutes] = useState(30);
  const [wheelKey, setWheelKey] = useState(0);
  const action: Power = on ? "off" : "on";
  const total = (hours * 60 + minutes) * 60 * 1000;

  if (countdownAt) {
    return (
      <Sheet title="Cuenta atrás" onClose={onClose} left={back}>
        <p className="sheet__subtitle">{item.name}</p>
        <div className="countdown">
          <span className="countdown__label">{countdownAction === "on" ? "Se encenderá en" : "Se apagará en"}</span>
          <span className="countdown__value">{formatRemaining(new Date(countdownAt).getTime() - now)}</span>
          <span className="countdown__at">
            a las {new Date(countdownAt).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}
          </span>
        </div>
        <button type="button" className="btn btn--danger" disabled={busy} onClick={onCancel}>
          Cancelar cuenta atrás
        </button>
      </Sheet>
    );
  }

  return (
    <Sheet
      title="Cuenta atrás"
      onClose={onClose}
      left={back}
      right={
        <button type="button" className="nav-btn nav-btn--end nav-btn--bold" disabled={busy || total === 0} onClick={() => onStart(total)}>
          Iniciar
        </button>
      }
    >
      <p className="sheet__subtitle">
        {item.name} se <b>{action === "on" ? "encenderá" : "apagará"}</b> en
      </p>
      <DurationWheel
        key={wheelKey}
        hours={hours}
        minutes={minutes}
        onChange={(h, m) => {
          setHours(h);
          setMinutes(m);
        }}
      />
      <div className="chips chips--center">
        {QUICK.map((q) => (
          <button
            key={q.label}
            type="button"
            className={`chip glass ${hours === q.h && minutes === q.m ? "chip--on" : ""}`}
            onClick={() => {
              setHours(q.h);
              setMinutes(q.m);
              setWheelKey((k) => k + 1);
            }}
          >
            {q.label}
          </button>
        ))}
      </div>
      <button type="button" className="btn btn--primary" disabled={busy || total === 0} onClick={() => onStart(total)}>
        {busy ? "Guardando…" : "Iniciar cuenta atrás"}
      </button>
      <p className="hint">Se guarda en Home Assistant: funciona aunque cierres la app o apagues el teléfono.</p>
    </Sheet>
  );
}

interface ScheduleEditorProps {
  initial?: ScheduleItem;
  busy: boolean;
  back: ReactNode;
  onClose: () => void;
  onSave: (action: Power, time: string, days: Weekday[]) => void;
  onDelete?: () => void;
}

function ScheduleEditor({ initial, busy, back, onClose, onSave, onDelete }: ScheduleEditorProps) {
  const [time, setTime] = useState(initial?.meta.time ?? "20:00");
  const [action, setAction] = useState<Power>(initial?.meta.action ?? "on");
  const [days, setDays] = useState<Weekday[]>(initial?.meta.days ?? []);

  return (
    <Sheet
      title={initial ? "Editar horario" : "Nuevo horario"}
      onClose={onClose}
      left={back}
      right={
        <button type="button" className="nav-btn nav-btn--end nav-btn--bold" disabled={busy} onClick={() => onSave(action, time, days)}>
          Guardar
        </button>
      }
    >
      <TimeWheel value={time} onChange={setTime} />
      <Segmented
        label="Acción"
        value={action}
        onChange={setAction}
        options={[
          { value: "on", label: "Encender" },
          { value: "off", label: "Apagar" },
        ]}
      />
      <h3 className="section-title">Repetir</h3>
      <DaysPicker value={days} onChange={setDays} />
      <button type="button" className="btn btn--primary" disabled={busy} onClick={() => onSave(action, time, days)}>
        {busy ? "Guardando…" : "Guardar"}
      </button>
      {onDelete && (
        <button type="button" className="btn btn--danger" disabled={busy} onClick={onDelete}>
          <TrashIcon width={18} height={18} />
          Eliminar horario
        </button>
      )}
    </Sheet>
  );
}
