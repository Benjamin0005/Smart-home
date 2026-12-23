import type { ReactNode } from "react";
import type { RuleMeta, Trigger } from "../automations/casa";
import type { AutomationItem, AutomationsApi } from "../automations/useAutomations";
import { BoltIcon, ClockIcon, PlayIcon, PlusIcon, SparkIcon, SunIcon, ThermoIcon } from "./icons";
import { Row, Sheet, Toggle } from "./ui";

export interface DeviceOption {
  id: string;
  name: string;
  domain: string;
}

const TRIGGER_LOOK: Record<Trigger["type"], { icon: ReactNode; tone: string }> = {
  time: { icon: <ClockIcon width={20} height={20} />, tone: "blue" },
  sun: { icon: <SunIcon width={20} height={20} />, tone: "yellow" },
  device: { icon: <BoltIcon width={20} height={20} />, tone: "orange" },
  temperature: { icon: <ThermoIcon width={20} height={20} />, tone: "red" },
};

export function triggerLook(t: Trigger | undefined) {
  return t ? TRIGGER_LOOK[t.type] : { icon: <SparkIcon width={20} height={20} />, tone: "purple" };
}

/** Plantillas "Recomendadas", como en Smart Life. */
export function recommendedRules(devices: DeviceOption[]): { title: string; subtitle: string; tone: string; rule: RuleMeta }[] {
  const switches = devices.filter((d) => d.domain !== "climate");
  const ac = devices.find((d) => d.domain === "climate");
  const list = [
    {
      title: "Encender al atardecer",
      subtitle: "Luces del patio y la entrada cuando oscurece",
      tone: "sunset",
      rule: {
        kind: "rule",
        name: "Encender al atardecer",
        triggers: [{ type: "sun", event: "sunset", offsetMin: 0 }],
        actions: [{ type: "power", entities: switches.slice(0, 1).map((d) => d.id), to: "on" }],
      } as RuleMeta,
    },
    {
      title: "Apagar todo a medianoche",
      subtitle: "Todos los enchufes e interruptores a las 00:00",
      tone: "night",
      rule: {
        kind: "rule",
        name: "Apagar todo a medianoche",
        triggers: [{ type: "time", time: "00:00", days: [] }],
        actions: [{ type: "power", entities: switches.map((d) => d.id), to: "off" }],
      } as RuleMeta,
    },
  ];
  if (ac) {
    list.push({
      title: "Enfriar si hace calor",
      subtitle: `${ac.name} en frío a 23°C sobre 26°C`,
      tone: "cool",
      rule: {
        kind: "rule",
        name: "Enfriar si hace calor",
        triggers: [{ type: "temperature", entity: ac.id, direction: "above", value: 26 }],
        actions: [{ type: "climate", entity: ac.id, mode: "cool", temperature: 23 }],
      },
    });
  }
  return list;
}

interface Props {
  auto: AutomationsApi;
  devices: DeviceOption[];
  onEdit: (item: AutomationItem) => void;
  onCreate: (rule?: RuleMeta) => void;
}

export function AutomationsView({ auto, devices, onEdit, onCreate }: Props) {
  const rules = [...auto.rules].sort((a, b) =>
    String(a.entity.attributes.friendly_name).localeCompare(String(b.entity.attributes.friendly_name), "es"),
  );
  const recommended = recommendedRules(devices);

  return (
    <>
      <header className="topbar">
        <div>
          <h1>Automatizaciones</h1>
          <p className="subtitle">
            {rules.length === 0 ? "Aún no tienes ninguna" : `${rules.filter((r) => r.enabled).length} de ${rules.length} activas`}
          </p>
        </div>
        <button type="button" className="icon-btn glass" aria-label="Nueva automatización" onClick={() => onCreate()}>
          <PlusIcon />
        </button>
      </header>

      {rules.length > 0 && (
        <div className="auto-list">
          {rules.map((item) => {
            const rule = item.meta?.kind === "rule" ? item.meta : null;
            const look = triggerLook(rule?.triggers[0]);
            const unavailable = item.entity.state === "unavailable";
            const tasks = rule ? `${rule.actions.length} ${rule.actions.length === 1 ? "tarea" : "tareas"}` : "Creada en Home Assistant";
            return (
              <div key={item.entity.entity_id} className={`auto-card glass ${item.enabled ? "" : "auto-card--off"}`}>
                <button type="button" className="auto-card__main" onClick={() => onEdit(item)}>
                  <span className={`row__icon tone-${look.tone}`}>{look.icon}</span>
                  <span className="row__text">
                    <span className="row__title">{String(item.entity.attributes.friendly_name ?? item.entity.entity_id)}</span>
                    <span className="row__detail">{unavailable ? "No disponible" : tasks}</span>
                  </span>
                </button>
                <Toggle
                  label={`Activar ${String(item.entity.attributes.friendly_name)}`}
                  checked={item.enabled}
                  disabled={unavailable}
                  onChange={(v) => auto.setEnabled(item, v)}
                />
              </div>
            );
          })}
        </div>
      )}

      <h2 className="room__title">Recomendadas</h2>
      <div className="recommend">
        {recommended.map((r) => (
          <button key={r.title} type="button" className={`recommend__card glass tone-card-${r.tone}`} onClick={() => onCreate(r.rule)}>
            <span className="recommend__title">{r.title}</span>
            <span className="recommend__subtitle">{r.subtitle}</span>
            <span className="recommend__add" aria-hidden="true">
              <PlusIcon width={18} height={18} />
            </span>
          </button>
        ))}
      </div>
    </>
  );
}

/** Automatizaciones creadas fuera de la app: se pueden activar y ejecutar, y se editan en Home Assistant. */
export function ExternalAutomationSheet({
  item,
  auto,
  haUrl,
  onClose,
}: {
  item: AutomationItem;
  auto: AutomationsApi;
  haUrl: string | null;
  onClose: () => void;
}) {
  const name = String(item.entity.attributes.friendly_name ?? item.entity.entity_id);
  const last = item.entity.attributes.last_triggered as string | null | undefined;
  return (
    <Sheet title={name} onClose={onClose} right={<button type="button" className="nav-btn nav-btn--end" onClick={onClose}>Listo</button>}>
      <div className="list glass">
        <Row title="Activada" trailing={<Toggle label="Activada" checked={item.enabled} onChange={(v) => auto.setEnabled(item, v)} />} />
        <Row
          icon={<PlayIcon width={18} height={18} />}
          tone="green"
          title="Ejecutar ahora"
          detail={last ? `Última vez: ${new Date(last).toLocaleString("es")}` : "Nunca se ha ejecutado"}
          onClick={() => auto.run(item)}
        />
      </div>
      <p className="hint">
        Esta automatización se creó en Home Assistant. Para cambiar sus condiciones o acciones, edítala allí.
      </p>
      {haUrl && item.configId && (
        <a className="btn" href={`${haUrl}/config/automation/edit/${item.configId}`} target="_blank" rel="noreferrer">
          Abrir en Home Assistant
        </a>
      )}
    </Sheet>
  );
}
