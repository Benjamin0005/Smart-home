import type { HassEntities, HassEntity } from "home-assistant-js-websocket";
import type { Backend, Registry } from "./types";

/**
 * Backend de demostración con los mismos dispositivos que tienes hoy:
 * tres interruptores Tuya (Smart Life) y el aire Gree (Ewpe Smart).
 * Imita los atributos que expone la integración "Gree Climate" de Home Assistant.
 */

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

export function createDemoBackend(): Backend {
  let entities = initialEntities();
  let lastHvacMode = "cool";
  const listeners = new Set<(e: HassEntities) => void>();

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

  const ids = (data: Record<string, unknown>): string[] => {
    const raw = data.entity_id;
    return Array.isArray(raw) ? (raw as string[]) : [raw as string];
  };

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
      for (const id of ids(data)) {
        const current = entities[id];
        if (!current) throw new Error(`Entidad desconocida: ${id}`);

        if (domain === "homeassistant") {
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
            case "set_temperature":
              update(id, undefined, { temperature: data.temperature });
              break;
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
      listeners.forEach((cb) => cb(entities));
    },
    close: () => listeners.clear(),
  };
}
