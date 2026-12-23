import { useState } from "react";
import {
  describeAction,
  describeTrigger,
  type Action,
  type Power,
  type RuleMeta,
  type Trigger,
} from "../automations/casa";
import type { AutomationItem, AutomationsApi } from "../automations/useAutomations";
import { HVAC_MODES, label } from "../labels";
import { triggerLook, type DeviceOption } from "./AutomationsView";
import { BackIcon, BoltIcon, CheckIcon, ClockIcon, PencilIcon, PlayIcon, PlusIcon, PowerIcon, SnowIcon, SunIcon, ThermoIcon, TrashIcon } from "./icons";
import { DaysPicker, Row, Segmented, Sheet, Stepper, TimeWheel, Toggle } from "./ui";

type Sub =
  | null
  | { kind: "trigger-type" }
  | { kind: "trigger"; index: number | null; value: Trigger }
  | { kind: "action-type" }
  | { kind: "action"; index: number | null; value: Action }
  | { kind: "window" };

interface Props {
  initial: RuleMeta;
  item?: AutomationItem;
  devices: DeviceOption[];
  tempSources: DeviceOption[];
  hvacModes: (entityId: string) => string[];
  auto: AutomationsApi;
  names: (entityId: string) => string;
  onError: (message: string) => void;
  onClose: () => void;
}

const modeLabel = (m: string) => label(HVAC_MODES, m);

export function AutomationEditor({ initial, item, devices, tempSources, hvacModes, auto, names, onError, onClose }: Props) {
  const [rule, setRule] = useState<RuleMeta>(initial);
  const [sub, setSub] = useState<Sub>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const configId = item?.configId ?? null;
  const switches = devices.filter((d) => d.domain !== "climate");
  const acs = devices.filter((d) => d.domain === "climate");

  const run = async (fn: () => Promise<unknown>, closeAfter = true) => {
    setBusy(true);
    try {
      await fn();
      if (closeAfter) onClose();
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (!rule.name.trim()) return setProblem("Ponle un nombre a la automatización.");
    if (rule.triggers.length === 0) return setProblem("Agrega al menos una condición en «Si».");
    if (rule.actions.length === 0) return setProblem("Agrega al menos una tarea en «Entonces».");
    if (rule.actions.some((a) => a.type === "power" && a.entities.length === 0))
      return setProblem("Elige al menos un dispositivo en cada tarea.");
    setProblem(null);
    void run(() => auto.save({ ...rule, name: rule.name.trim() }, configId));
  };

  const putTrigger = (index: number | null, value: Trigger) =>
    setRule((r) => ({ ...r, triggers: index === null ? [...r.triggers, value] : r.triggers.map((t, i) => (i === index ? value : t)) }));
  const putAction = (index: number | null, value: Action) =>
    setRule((r) => ({ ...r, actions: index === null ? [...r.actions, value] : r.actions.map((a, i) => (i === index ? value : a)) }));

  const cancel = (
    <button type="button" className="nav-btn" onClick={onClose}>
      Cancelar
    </button>
  );

  return (
    <>
      <Sheet
        tall
        title={configId ? "Editar" : "Nueva automatización"}
        onClose={onClose}
        left={cancel}
        right={
          <button type="button" className="nav-btn nav-btn--end nav-btn--bold" disabled={busy} onClick={save}>
            Guardar
          </button>
        }
      >
        <label className="name-field">
          <input
            value={rule.name}
            placeholder="Nombre"
            aria-label="Nombre de la automatización"
            onChange={(e) => setRule({ ...rule, name: e.target.value })}
          />
          <PencilIcon width={18} height={18} />
        </label>

        <section className="card glass">
          <header className="card__head">
            <div>
              <h3>Si</h3>
              <span>Cuando se cumpla cualquiera</span>
            </div>
            <button type="button" className="add-btn" aria-label="Agregar condición" onClick={() => setSub({ kind: "trigger-type" })}>
              <PlusIcon width={18} height={18} />
            </button>
          </header>
          {rule.triggers.length === 0 && <p className="card__empty">Elige qué hace que se ejecute.</p>}
          {rule.triggers.map((t, i) => {
            const d = describeTrigger(t, names);
            const look = triggerLook(t);
            return (
              <Row key={i} icon={look.icon} tone={look.tone} title={d.title} detail={d.detail}
                onClick={() => setSub({ kind: "trigger", index: i, value: t })} />
            );
          })}
        </section>

        <section className="card glass">
          <header className="card__head">
            <div>
              <h3>Entonces</h3>
            </div>
            <button type="button" className="add-btn" aria-label="Agregar tarea" onClick={() => setSub({ kind: "action-type" })}>
              <PlusIcon width={18} height={18} />
            </button>
          </header>
          {rule.actions.length === 0 && <p className="card__empty">Elige qué debe pasar.</p>}
          {rule.actions.map((a, i) => {
            const d = describeAction(a, names, modeLabel);
            return (
              <Row
                key={i}
                icon={a.type === "power" ? <PowerIcon width={20} height={20} /> : <SnowIcon width={20} height={20} />}
                tone={a.type === "power" ? (a.to === "on" ? "yellow" : "gray") : "blue"}
                title={d.title}
                detail={d.detail}
                onClick={() => setSub({ kind: "action", index: i, value: a })}
              />
            );
          })}
        </section>

        <div className="list glass">
          <Row
            title="Ámbito de validez"
            detail={rule.window ? `Solo entre ${rule.window.from} y ${rule.window.to}` : "Todo el día"}
            onClick={() => setSub({ kind: "window" })}
          />
        </div>

        {problem && <p className="form-error" role="alert">{problem}</p>}

        <button type="button" className="btn btn--primary" disabled={busy} onClick={save}>
          {busy ? "Guardando…" : "Guardar"}
        </button>
        {item && (
          <div className="btn-row">
            <button type="button" className="btn" disabled={busy} onClick={() => run(() => auto.run(item) ?? Promise.resolve(), false)}>
              <PlayIcon width={16} height={16} />
              Ejecutar ahora
            </button>
            <button type="button" className="btn btn--danger" disabled={busy} onClick={() => configId && run(() => auto.remove(configId))}>
              <TrashIcon width={16} height={16} />
              Eliminar
            </button>
          </div>
        )}
      </Sheet>

      {sub?.kind === "trigger-type" && (
        <Sheet title="Agregar condición" onClose={() => setSub(null)} left={<BackBtn onClick={() => setSub(null)} />}>
          <div className="list glass">
            <Row icon={<BoltIcon width={20} height={20} />} tone="orange" title="Cuando un dispositivo cambia"
              detail="Ej.: cuando se enciende el patio"
              onClick={() => setSub({ kind: "trigger", index: null, value: { type: "device", entity: devices[0]?.id ?? "", to: "on" } })} />
            <Row icon={<ClockIcon width={20} height={20} />} tone="blue" title="Horario" detail="Ej.: a las 7:00 todos los días"
              onClick={() => setSub({ kind: "trigger", index: null, value: { type: "time", time: "07:00", days: [] } })} />
            <Row icon={<SunIcon width={20} height={20} />} tone="yellow" title="Amanecer o atardecer" detail="Según la ubicación de tu casa"
              onClick={() => setSub({ kind: "trigger", index: null, value: { type: "sun", event: "sunset", offsetMin: 0 } })} />
            {tempSources.length > 0 && (
              <Row icon={<ThermoIcon width={20} height={20} />} tone="red" title="Temperatura" detail="Ej.: cuando el living pasa de 26°C"
                onClick={() => setSub({ kind: "trigger", index: null, value: { type: "temperature", entity: tempSources[0].id, direction: "above", value: 26 } })} />
            )}
          </div>
        </Sheet>
      )}

      {sub?.kind === "trigger" && (
        <TriggerEditor
          key={`${sub.index}-${sub.value.type}`}
          initial={sub.value}
          isNew={sub.index === null}
          devices={devices}
          tempSources={tempSources}
          onBack={() => setSub(sub.index === null ? { kind: "trigger-type" } : null)}
          onSave={(t) => {
            putTrigger(sub.index, t);
            setSub(null);
          }}
          onDelete={sub.index === null ? undefined : () => {
            setRule((r) => ({ ...r, triggers: r.triggers.filter((_, i) => i !== sub.index) }));
            setSub(null);
          }}
        />
      )}

      {sub?.kind === "action-type" && (
        <Sheet title="Agregar tarea" onClose={() => setSub(null)} left={<BackBtn onClick={() => setSub(null)} />}>
          <div className="list glass">
            <Row icon={<PowerIcon width={20} height={20} />} tone="yellow" title="Encender o apagar" detail="Enchufes, interruptores, televisores"
              onClick={() => setSub({ kind: "action", index: null, value: { type: "power", entities: [], to: "on" } })} />
            {acs.length > 0 && (
              <Row icon={<SnowIcon width={20} height={20} />} tone="blue" title="Ajustar el aire" detail="Modo y temperatura"
                onClick={() => setSub({ kind: "action", index: null, value: { type: "climate", entity: acs[0].id, mode: "cool", temperature: 23 } })} />
            )}
          </div>
        </Sheet>
      )}

      {sub?.kind === "action" && (
        <ActionEditor
          key={`${sub.index}-${sub.value.type}`}
          initial={sub.value}
          isNew={sub.index === null}
          switches={switches.length > 0 ? switches : devices}
          acs={acs}
          hvacModes={hvacModes}
          onBack={() => setSub(sub.index === null ? { kind: "action-type" } : null)}
          onSave={(a) => {
            putAction(sub.index, a);
            setSub(null);
          }}
          onDelete={sub.index === null ? undefined : () => {
            setRule((r) => ({ ...r, actions: r.actions.filter((_, i) => i !== sub.index) }));
            setSub(null);
          }}
        />
      )}

      {sub?.kind === "window" && (
        <WindowEditor
          initial={rule.window}
          onBack={() => setSub(null)}
          onSave={(w) => {
            setRule((r) => ({ ...r, window: w }));
            setSub(null);
          }}
        />
      )}
    </>
  );
}

/* ---------- Subeditores ---------- */

function BackBtn({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="nav-btn" onClick={onClick}>
      <BackIcon width={20} height={20} />
      Atrás
    </button>
  );
}

function DoneBtn({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="nav-btn nav-btn--end nav-btn--bold" disabled={disabled} onClick={onClick}>
      Listo
    </button>
  );
}

function DeleteBtn({ onClick, text }: { onClick?: () => void; text: string }) {
  if (!onClick) return null;
  return (
    <button type="button" className="btn btn--danger" onClick={onClick}>
      <TrashIcon width={16} height={16} />
      {text}
    </button>
  );
}

function PickList({ options, selected, onPick }: { options: DeviceOption[]; selected: string[]; onPick: (id: string) => void }) {
  return (
    <div className="list glass">
      {options.map((d) => (
        <Row
          key={d.id}
          title={d.name}
          onClick={() => onPick(d.id)}
          trailing={<span className={`check ${selected.includes(d.id) ? "check--on" : ""}`}>{selected.includes(d.id) && <CheckIcon width={14} height={14} strokeWidth={3} />}</span>}
        />
      ))}
    </div>
  );
}

interface TriggerEditorProps {
  initial: Trigger;
  isNew: boolean;
  devices: DeviceOption[];
  tempSources: DeviceOption[];
  onBack: () => void;
  onSave: (t: Trigger) => void;
  onDelete?: () => void;
}

const OFFSETS = [-30, -15, 0, 15, 30];

function TriggerEditor({ initial, isNew, devices, tempSources, onBack, onSave, onDelete }: TriggerEditorProps) {
  const [t, setT] = useState<Trigger>(initial);
  const titles: Record<Trigger["type"], string> = {
    time: "Horario",
    sun: "Amanecer o atardecer",
    device: "Cuando un dispositivo cambia",
    temperature: "Temperatura",
  };
  const valid = t.type !== "device" || Boolean(t.entity);

  return (
    <Sheet title={titles[t.type]} onClose={onBack} left={<BackBtn onClick={onBack} />} right={<DoneBtn disabled={!valid} onClick={() => onSave(t)} />}>
      {t.type === "time" && (
        <>
          <TimeWheel value={t.time} onChange={(time) => setT({ ...t, time })} />
          <h3 className="section-title">Repetir</h3>
          <DaysPicker value={t.days} onChange={(days) => setT({ ...t, days })} />
        </>
      )}

      {t.type === "sun" && (
        <>
          <Segmented label="Evento" value={t.event} onChange={(event) => setT({ ...t, event })}
            options={[{ value: "sunrise", label: "Amanecer" }, { value: "sunset", label: "Atardecer" }]} />
          <h3 className="section-title">Momento</h3>
          <Segmented
            label="Desfase"
            value={String(t.offsetMin)}
            onChange={(v) => setT({ ...t, offsetMin: Number(v) })}
            options={OFFSETS.map((o) => ({ value: String(o), label: o === 0 ? "En punto" : `${o > 0 ? "+" : "−"}${Math.abs(o)} min` }))}
          />
          <p className="hint">Usa la ubicación configurada en Home Assistant.</p>
        </>
      )}

      {t.type === "device" && (
        <>
          <Segmented<Power> label="Estado" value={t.to} onChange={(to) => setT({ ...t, to })}
            options={[{ value: "on", label: "Se enciende" }, { value: "off", label: "Se apaga" }]} />
          <h3 className="section-title">Dispositivo</h3>
          <PickList options={devices} selected={[t.entity]} onPick={(entity) => setT({ ...t, entity })} />
        </>
      )}

      {t.type === "temperature" && (
        <>
          <Segmented label="Dirección" value={t.direction} onChange={(direction) => setT({ ...t, direction })}
            options={[{ value: "above", label: "Sube de" }, { value: "below", label: "Baja de" }]} />
          <Stepper label="Temperatura" value={t.value} min={0} max={45} unit="°C" onChange={(value) => setT({ ...t, value })} />
          <h3 className="section-title">Medida por</h3>
          <PickList options={tempSources} selected={[t.entity]} onPick={(entity) => setT({ ...t, entity })} />
        </>
      )}

      <DeleteBtn onClick={isNew ? undefined : onDelete} text="Quitar condición" />
    </Sheet>
  );
}

interface ActionEditorProps {
  initial: Action;
  isNew: boolean;
  switches: DeviceOption[];
  acs: DeviceOption[];
  hvacModes: (entityId: string) => string[];
  onBack: () => void;
  onSave: (a: Action) => void;
  onDelete?: () => void;
}

function ActionEditor({ initial, isNew, switches, acs, hvacModes, onBack, onSave, onDelete }: ActionEditorProps) {
  const [a, setA] = useState<Action>(initial);
  const valid = a.type === "climate" || a.entities.length > 0;

  return (
    <Sheet
      title={a.type === "power" ? "Encender o apagar" : "Ajustar el aire"}
      onClose={onBack}
      left={<BackBtn onClick={onBack} />}
      right={<DoneBtn disabled={!valid} onClick={() => onSave(a)} />}
    >
      {a.type === "power" && (
        <>
          <Segmented<Power> label="Acción" value={a.to} onChange={(to) => setA({ ...a, to })}
            options={[{ value: "on", label: "Encender" }, { value: "off", label: "Apagar" }]} />
          <h3 className="section-title">Dispositivos ({a.entities.length})</h3>
          <PickList
            options={switches}
            selected={a.entities}
            onPick={(id) =>
              setA({ ...a, entities: a.entities.includes(id) ? a.entities.filter((x) => x !== id) : [...a.entities, id] })
            }
          />
        </>
      )}

      {a.type === "climate" && (
        <>
          {acs.length > 1 && <PickList options={acs} selected={[a.entity]} onPick={(entity) => setA({ ...a, entity })} />}
          <h3 className="section-title">Modo</h3>
          <div className="chips">
            {["off", ...hvacModes(a.entity).filter((m) => m !== "off")].map((m) => (
              <button key={m} type="button" className={`chip glass ${a.mode === m ? "chip--on" : ""}`} aria-pressed={a.mode === m}
                onClick={() => setA({ ...a, mode: m })}>
                {m === "off" ? "Apagar" : modeLabel(m)}
              </button>
            ))}
          </div>
          {a.mode !== "off" && a.mode !== "fan_only" && (
            <>
              <h3 className="section-title">Temperatura</h3>
              <Stepper label="Temperatura" value={a.temperature ?? 23} min={16} max={30} unit="°C"
                onChange={(temperature) => setA({ ...a, temperature })} />
            </>
          )}
        </>
      )}

      <DeleteBtn onClick={isNew ? undefined : onDelete} text="Quitar tarea" />
    </Sheet>
  );
}

function WindowEditor({
  initial,
  onBack,
  onSave,
}: {
  initial?: { from: string; to: string };
  onBack: () => void;
  onSave: (w?: { from: string; to: string }) => void;
}) {
  const [allDay, setAllDay] = useState(!initial);
  const [from, setFrom] = useState(initial?.from ?? "18:00");
  const [to, setTo] = useState(initial?.to ?? "23:59");

  return (
    <Sheet title="Ámbito de validez" onClose={onBack} left={<BackBtn onClick={onBack} />}
      right={<DoneBtn onClick={() => onSave(allDay ? undefined : { from, to })} />}>
      <div className="list glass">
        <Row title="Todo el día" trailing={<Toggle label="Todo el día" checked={allDay} onChange={setAllDay} />} />
      </div>
      {!allDay && (
        <>
          <h3 className="section-title">Desde</h3>
          <TimeWheel value={from} onChange={setFrom} />
          <h3 className="section-title">Hasta</h3>
          <TimeWheel value={to} onChange={setTo} />
          <p className="hint">La automatización solo se ejecuta dentro de este horario.</p>
        </>
      )}
    </Sheet>
  );
}
