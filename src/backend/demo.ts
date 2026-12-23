import type { HassEntities, HassEntity } from "home-assistant-js-websocket";
import { newAutomationId, readMeta, toConfig, type RuleMeta } from "../automations/casa";
import type { AutomationConfig, Backend, Registry } from "./types";

/**
 * Backend de demostración con los mismos dispositivos que tienes hoy:
 * tres interruptores Tuya (Smart Life) y el aire Gree (Ewpe Smart).
 * Imita los atributos que expone la integración "Gree Climate" de Home Assistant
 * y la API de automatizaciones (las cuentas atrás se ejecutan de verdad).
 */

const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

function entity(entity_id: string, state: string, attributes: Record<string, unknown>): HassEntity {
  const now = new Date().toISOString();
  return {
    entity_id,
    state,
    attributes,
    last_changed: now,
    last_updated: now,
    context: { id: "", parent_id: null, user_id: null },
  };
}

function initialEntities(): HassEntities {
  const list = [
    entity("switch.estacionamiento", "off", { friendly_name: "Estacionamiento" }),
    entity("switch.patio", "off", { friendly_name: "Patio" }),
    entity("switch.pieza_benja", "on", { friendly_name: "Pieza benja" }),
    entity("climate.ac_living", "off", {
      friendly_name: "AC living",
      hvac_modes: ["off", "auto", "cool", "dry", "fan_only", "heat"],
      min_temp: 16,
      max_temp: 30,
      target_temp_step: 1,
      current_temperature: 22,
      temperature: 16,
      fan_modes: ["auto", "low", "medium low", "medium", "medium high", "high"],
      fan_mode: "auto",
      swing_modes: ["off", "vertical", "horizontal", "both"],
      swing_mode: "vertical",
      preset_modes: ["eco", "away", "boost", "none", "sleep"],
      preset_mode: "boost",
    }),
    entity("switch.ac_living_panel_light", "on", { friendly_name: "AC living Panel light" }),
    entity("switch.ac_living_quiet", "off", { friendly_name: "AC living Quiet" }),
    entity("switch.ac_living_fresh_air", "off", { friendly_name: "AC living Fresh air" }),
    entity("switch.ac_living_xfan", "off", { friendly_name: "AC living XFan" }),
    entity("switch.ac_living_health_mode", "off", { friendly_name: "AC living Health mode" }),
    entity("weather.forecast_casa", "sunny", { friendly_name: "Clima exterior", temperature: 24 }),
  ];
  return Object.fromEntries(list.map((e) => [e.entity_id, e]));
}

const REGISTRY: Registry = {
  areas: [
    { area_id: "estacionamiento", name: "Estacionamiento" },
    { area_id: "living", name: "Living" },
    { area_id: "patio", name: "Patio" },
    { area_id: "pieza_benja", name: "Pieza Benja" },
  ],
  devices: [
    { id: "dev_estac", area_id: "estacionamiento", name: "Estacionamiento", name_by_user: null },
    { id: "dev_patio", area_id: "patio", name: "Patio", name_by_user: null },
    { id: "dev_pieza", area_id: "pieza_benja", name: "pieza benja", name_by_user: null },
    { id: "dev_ac", area_id: "living", name: "AC living", name_by_user: null },
  ],
  entities: [
    { entity_id: "switch.estacionamiento", device_id: "dev_estac" },
    { entity_id: "switch.patio", device_id: "dev_patio" },
    { entity_id: "switch.pieza_benja", device_id: "dev_pieza" },
    { entity_id: "climate.ac_living", device_id: "dev_ac" },
    { entity_id: "switch.ac_living_panel_light", device_id: "dev_ac", translation_key: "light" },
    { entity_id: "switch.ac_living_quiet", device_id: "dev_ac", translation_key: "quiet" },
    { entity_id: "switch.ac_living_fresh_air", device_id: "dev_ac", translation_key: "fresh_air" },
    { entity_id: "switch.ac_living_xfan", device_id: "dev_ac", translation_key: "xfan" },
    { entity_id: "switch.ac_living_health_mode", device_id: "dev_ac", translation_key: "health_mode" },
  ].map((e) => ({
    area_id: null,
    hidden_by: null,
    disabled_by: null,
    entity_category: null,
    translation_key: null,
    ...e,
  })),
};

/** Las dos automatizaciones que hoy existen en Smart Life. */
const SAMPLE_RULES: RuleMeta[] = [
  {
    kind: "rule",
    name: "Encendido",
    triggers: [{ type: "sun", event: "sunset", offsetMin: 0 }],
    actions: [{ type: "power", entities: ["switch.estacionamiento", "switch.patio"], to: "on" }],
  },
  {
    kind: "rule",
    name: "Apagado",
    triggers: [{ type: "time", time: "00:10", days: [] }],
    actions: [{ type: "power", entities: ["switch.estacionamiento", "switch.patio"], to: "off" }],
  },
];

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "") || "automatizacion";

interface HaAction {
  action?: string;
  target?: { entity_id?: string | string[] };
  data?: Record<string, unknown>;
}

export function createDemoBackend(): Backend {
  let entities = initialEntities();
  let lastHvacMode = "cool";
  const listeners = new Set<(e: HassEntities) => void>();
  const automations = new Map<string, AutomationConfig>();
  const timers = new Map<string, number>();

  const notify = () => listeners.forEach((cb) => cb(entities));
  const name = (id: string) => String(entities[id]?.attributes.friendly_name ?? id);

  const update = (id: string, state: string | undefined, attrs: Record<string, unknown> = {}) => {
    const prev = entities[id];
    if (!prev) throw new Error(`Entidad desconocida: ${id}`);
    entities = {
      ...entities,
      [id]: {
        ...prev,
        state: state ?? prev.state,
        attributes: { ...prev.attributes, ...attrs },
        last_updated: new Date().toISOString(),
      },
    };
  };

  const automationEntityId = (configId: string) =>
    Object.values(entities).find((e) => e.entity_id.startsWith("automation.") && e.attributes.id === configId)
      ?.entity_id;

  const applyService = (domain: string, service: string, data: Record<string, unknown>) => {
    const raw = data.entity_id;
    const ids = Array.isArray(raw) ? (raw as string[]) : [raw as string];
    for (const id of ids) {
      const current = entities[id];
      if (!current) throw new Error(`Entidad desconocida: ${id}`);

      if (domain === "homeassistant" || domain === "automation") {
        if (service === "trigger") {
          runAutomation(String(current.attributes.id));
          continue;
        }
        const on = service === "toggle" ? current.state !== "on" : service === "turn_on";
        update(id, on ? "on" : "off");
      } else if (domain === "climate") {
        switch (service) {
          case "turn_on":
            update(id, lastHvacMode);
            break;
          case "turn_off":
            update(id, "off");
            break;
          case "set_hvac_mode": {
            const mode = String(data.hvac_mode);
            if (mode !== "off") lastHvacMode = mode;
            update(id, mode);
            break;
          }
          case "set_temperature": {
            const mode = data.hvac_mode ? String(data.hvac_mode) : undefined;
            if (mode && mode !== "off") lastHvacMode = mode;
            update(id, mode, data.temperature === undefined ? {} : { temperature: data.temperature });
            break;
          }
          case "set_fan_mode":
            update(id, undefined, { fan_mode: data.fan_mode });
            break;
          case "set_swing_mode":
            update(id, undefined, { swing_mode: data.swing_mode });
            break;
          case "set_preset_mode":
            update(id, undefined, { preset_mode: data.preset_mode });
            break;
          default:
            throw new Error(`Servicio no soportado en demo: climate.${service}`);
        }
      } else {
        throw new Error(`Servicio no soportado en demo: ${domain}.${service}`);
      }
    }
  };

  /** Ejecuta las acciones de una automatización (versión simplificada para la demo). */
  const runAutomation = (configId: string) => {
    const config = automations.get(configId);
    const selfId = automationEntityId(configId);
    if (!config) return;
    for (const step of (config.actions ?? []) as HaAction[]) {
      if (!step.action) continue;
      const [domain, service] = step.action.split(".");
      const target = step.target?.entity_id;
      const entityId = target === "{{ this.entity_id }}" ? selfId : target;
      if (!entityId) continue;
      applyService(domain, service, { ...step.data, entity_id: entityId });
    }
    if (selfId) update(selfId, undefined, { last_triggered: new Date().toISOString() });
  };

  const scheduleCountdown = (configId: string, config: AutomationConfig) => {
    window.clearTimeout(timers.get(configId));
    const meta = readMeta(config);
    if (meta?.kind !== "countdown") return;
    const delay = new Date(meta.at).getTime() - Date.now();
    if (delay < 0) return;
    timers.set(
      configId,
      window.setTimeout(() => {
        const selfId = automationEntityId(configId);
        if (selfId && entities[selfId]?.state === "on") {
          runAutomation(configId);
          notify();
        }
      }, delay),
    );
  };

  const putAutomation = (configId: string, config: AutomationConfig) => {
    automations.set(configId, { ...config, id: configId });
    const existing = automationEntityId(configId);
    const entityId = existing ?? `automation.${slug(config.alias)}_${configId.slice(-4)}`;
    entities = {
      ...entities,
      [entityId]: entity(entityId, existing ? entities[existing].state : "on", {
        id: configId,
        friendly_name: config.alias,
        last_triggered: existing ? entities[existing].attributes.last_triggered : null,
      }),
    };
    scheduleCountdown(configId, config);
  };

  for (const rule of SAMPLE_RULES) putAutomation(newAutomationId("rule"), toConfig(rule, TIME_ZONE, name));

  return {
    kind: "demo",
    subscribeEntities: (cb) => {
      listeners.add(cb);
      cb(entities);
      return () => listeners.delete(cb);
    },
    onConnectionChange: () => () => {},
    fetchRegistry: async () => REGISTRY,
    callService: async (domain, service, data) => {
      // Simula la latencia de la red
      await new Promise((r) => setTimeout(r, 150));
      applyService(domain, service, data);
      notify();
    },
    getTimeZone: async () => TIME_ZONE,
    getAutomation: async (id) => automations.get(id) ?? null,
    saveAutomation: async (id, config) => {
      await new Promise((r) => setTimeout(r, 150));
      putAutomation(id, config);
      notify();
    },
    deleteAutomation: async (id) => {
      window.clearTimeout(timers.get(id));
      timers.delete(id);
      automations.delete(id);
      const entityId = automationEntityId(id);
      if (entityId) {
        const { [entityId]: _removed, ...rest } = entities;
        entities = rest;
      }
      notify();
    },
    close: () => {
      listeners.clear();
      timers.forEach((t) => window.clearTimeout(t));
    },
  };
}
