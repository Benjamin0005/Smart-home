/**
 * Modelo de las automatizaciones que crea la app y su traducción al formato de Home Assistant.
 *
 * Todo se guarda como automatizaciones normales de Home Assistant, así se ejecutan aunque el
 * teléfono esté apagado. El modelo original de la app viaja en `variables.casa` para poder
 * volver a editarlas.
 */
import type { AutomationConfig } from "../backend/types";

export type Power = "on" | "off";
export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export const WEEKDAYS: { key: Weekday; short: string; long: string }[] = [
  { key: "mon", short: "L", long: "Lunes" },
  { key: "tue", short: "M", long: "Martes" },
  { key: "wed", short: "X", long: "Miércoles" },
  { key: "thu", short: "J", long: "Jueves" },
  { key: "fri", short: "V", long: "Viernes" },
  { key: "sat", short: "S", long: "Sábado" },
  { key: "sun", short: "D", long: "Domingo" },
];
export const ALL_DAYS: Weekday[] = WEEKDAYS.map((d) => d.key);

export interface CountdownMeta {
  kind: "countdown";
  entity: string;
  action: Power;
  /** Momento en que se ejecuta, ISO 8601 en UTC. */
  at: string;
}

export interface ScheduleMeta {
  kind: "schedule";
  entity: string;
  action: Power;
  /** "HH:MM" en la hora local de Home Assistant. */
  time: string;
  days: Weekday[];
}

export type Trigger =
  | { type: "time"; time: string; days: Weekday[] }
  | { type: "sun"; event: "sunrise" | "sunset"; offsetMin: number }
  | { type: "device"; entity: string; to: Power }
  | { type: "temperature"; entity: string; direction: "above" | "below"; value: number };

export type Action =
  | { type: "power"; entities: string[]; to: Power }
  | { type: "climate"; entity: string; mode: string; temperature?: number };

export interface RuleMeta {
  kind: "rule";
  name: string;
  triggers: Trigger[];
  actions: Action[];
  /** Ámbito de validez: solo se ejecuta entre estas horas ("HH:MM"). Sin valor = todo el día. */
  window?: { from: string; to: string };
}

export type CasaMeta = CountdownMeta | ScheduleMeta | RuleMeta;

export function newAutomationId(kind: CasaMeta["kind"]): string {
  return `casa_${kind}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function readMeta(config: AutomationConfig | null | undefined): CasaMeta | null {
  const meta = config?.variables?.casa as CasaMeta | undefined;
  return meta && typeof meta === "object" && "kind" in meta ? meta : null;
}

/** "HH:MM:SS" de un instante, en la zona horaria de Home Assistant. */
export function clockInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

const powerAction = (to: Power, entityId: string | string[]) => ({
  action: to === "on" ? "homeassistant.turn_on" : "homeassistant.turn_off",
  target: { entity_id: entityId },
});

const temperatureAttribute = (entityId: string) => (entityId.startsWith("weather.") ? "temperature" : "current_temperature");

function triggerToHa(t: Trigger): Record<string, unknown> {
  switch (t.type) {
    case "time":
      return { trigger: "time", at: `${t.time}:00` };
    case "sun": {
      const sign = t.offsetMin < 0 ? "-" : "";
      const abs = Math.abs(t.offsetMin);
      const offset = `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}:00`;
      return { trigger: "sun", event: t.event, offset };
    }
    case "device":
      return { trigger: "state", entity_id: t.entity, to: t.to };
    case "temperature":
      return t.entity.startsWith("sensor.")
        ? { trigger: "numeric_state", entity_id: t.entity, [t.direction]: t.value }
        : { trigger: "numeric_state", entity_id: t.entity, attribute: temperatureAttribute(t.entity), [t.direction]: t.value };
  }
}

function actionToHa(a: Action): Record<string, unknown> {
  if (a.type === "power") return powerAction(a.to, a.entities);
  if (a.mode === "off") return { action: "climate.turn_off", target: { entity_id: a.entity } };
  return {
    action: "climate.set_temperature",
    target: { entity_id: a.entity },
    data: a.temperature === undefined ? { hvac_mode: a.mode } : { hvac_mode: a.mode, temperature: a.temperature },
  };
}

/** Convierte el modelo de la app en una automatización de Home Assistant. */
export function toConfig(meta: CasaMeta, timeZone: string, names: (entityId: string) => string): AutomationConfig {
  const variables = { casa: meta };
  switch (meta.kind) {
    case "countdown": {
      const at = new Date(meta.at);
      return {
        alias: `Casa · Cuenta atrás · ${names(meta.entity)}`,
        description: "Creada desde la app Casa. Se desactiva sola al ejecutarse.",
        mode: "single",
        triggers: [{ trigger: "time", at: clockInZone(at, timeZone) }],
        // El disparador de hora se repite cada día: esta condición lo limita al día pedido.
        conditions: [
          {
            condition: "template",
            value_template: `{{ (now() - as_datetime('${meta.at}')).total_seconds() | abs < 300 }}`,
          },
        ],
        actions: [
          powerAction(meta.action, meta.entity),
          { action: "automation.turn_off", target: { entity_id: "{{ this.entity_id }}" } },
        ],
        variables,
      };
    }
    case "schedule":
      return {
        alias: `Casa · Horario · ${names(meta.entity)} · ${meta.action === "on" ? "encender" : "apagar"} ${meta.time}`,
        description: "Creada desde la app Casa.",
        mode: "single",
        triggers: [{ trigger: "time", at: `${meta.time}:00` }],
        conditions: meta.days.length === 7 ? [] : [{ condition: "time", weekday: meta.days }],
        actions: [powerAction(meta.action, meta.entity)],
        variables,
      };
    case "rule": {
      const conditions: unknown[] = [];
      if (meta.window) conditions.push({ condition: "time", after: `${meta.window.from}:00`, before: `${meta.window.to}:00` });
      // Los días de los disparadores de hora se comprueban aparte para cada disparador.
      meta.triggers.forEach((t, i) => {
        if (t.type === "time" && t.days.length > 0 && t.days.length < 7) {
          conditions.push({
            condition: "or",
            conditions: [
              { condition: "not", conditions: [{ condition: "trigger", id: String(i) }] },
              { condition: "time", weekday: t.days },
            ],
          });
        }
      });
      return {
        alias: meta.name,
        description: "Creada desde la app Casa.",
        mode: "single",
        triggers: meta.triggers.map((t, i) => ({ ...triggerToHa(t), id: String(i) })),
        conditions,
        actions: meta.actions.map(actionToHa),
        variables,
      };
    }
  }
}

/* ---------- Textos para la interfaz ---------- */

export function describeDays(days: Weekday[]): string {
  if (days.length === 0 || days.length === 7) return "Todos los días";
  const key = [...days].sort((a, b) => ALL_DAYS.indexOf(a) - ALL_DAYS.indexOf(b)).join(",");
  if (key === "mon,tue,wed,thu,fri") return "Lunes a viernes";
  if (key === "sat,sun") return "Fines de semana";
  return WEEKDAYS.filter((d) => days.includes(d.key)).map((d) => d.long.slice(0, 3)).join(", ");
}

export function describeTrigger(t: Trigger, names: (id: string) => string): { title: string; detail: string } {
  switch (t.type) {
    case "time":
      return { title: `Horario: ${t.time}`, detail: describeDays(t.days) };
    case "sun": {
      const event = t.event === "sunset" ? "Atardecer" : "Amanecer";
      const offset =
        t.offsetMin === 0 ? "A la hora exacta" : `${Math.abs(t.offsetMin)} min ${t.offsetMin < 0 ? "antes" : "después"}`;
      return { title: `Sol: ${event}`, detail: offset };
    }
    case "device":
      return { title: `${names(t.entity)}: ${t.to === "on" ? "se enciende" : "se apaga"}`, detail: "Cambio de dispositivo" };
    case "temperature":
      return {
        title: `Temperatura ${t.direction === "above" ? "sobre" : "bajo"} ${t.value}°C`,
        detail: names(t.entity),
      };
  }
}

export function describeAction(
  a: Action,
  names: (id: string) => string,
  modeLabel: (mode: string) => string,
): { title: string; detail: string } {
  if (a.type === "power") {
    const count = a.entities.length;
    return {
      title: a.to === "on" ? "Encender" : "Apagar",
      detail: count === 1 ? names(a.entities[0]) : `${count} dispositivos`,
    };
  }
  return {
    title: a.mode === "off" ? "Apagar aire" : `Aire: ${modeLabel(a.mode)}${a.temperature !== undefined ? ` a ${a.temperature}°C` : ""}`,
    detail: names(a.entity),
  };
}

/** Cuenta regresiva legible: "1 h 05 min", "12:34". */
export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
