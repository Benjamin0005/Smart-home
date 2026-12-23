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
    entity("person.benjamin", "home", { friendly_name: "benjamin", user_id: "demo-user", id: "benjamin" }),
    entity("zone.home", "1", { friendly_name: "Casa", latitude: -29.9045, longitude: -71.2489, radius: 100, icon: "mdi:home" }),
    entity("todo.shopping_list", "2", { friendly_name: "Lista de compras" }),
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

interface LogEntry {
  when: number;
  entity_id: string;
  state: string;
  name: string;
  context_entity_id?: string;
  context_name?: string;
  context_user_id?: string;
}

interface TodoItem {
  uid: string;
  summary: string;
  status: "needs_action" | "completed";
}

interface Notification {
  notification_id: string;
  title: string;
  message: string;
  created_at: string;
}

const HOUR = 3600;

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

  /* ---------- Registro, integraciones, personas y sistema (editables en la demo) ---------- */
  const registry: Registry = JSON.parse(JSON.stringify(REGISTRY));
  registry.devices.find((d) => d.id === "dev_ac")!.manufacturer = "Gree";
  ["dev_estac", "dev_patio", "dev_pieza"].forEach((id) => (registry.devices.find((d) => d.id === id)!.manufacturer = "Tuya"));
  const entries = [
    { entry_id: "e_tuya", domain: "tuya", title: "Smart Life", state: "loaded", disabled_by: null, reason: null },
    { entry_id: "e_gree", domain: "gree", title: "Gree Climate", state: "loaded", disabled_by: null, reason: null },
    { entry_id: "e_met", domain: "met", title: "Casa", state: "loaded", disabled_by: null, reason: null },
    { entry_id: "e_list", domain: "shopping_list", title: "Lista de compras", state: "loaded", disabled_by: null, reason: null },
  ];
  let flows = [{ flow_id: "demo_flow", handler: "cast", context: { source: "zeroconf", title_placeholders: { name: "Parlante living" } } }];
  let people = [{ id: "benjamin", name: "benjamin", user_id: "demo-user", device_trackers: [] as string[] }];
  const core = { location_name: "Pelaoql's home", latitude: -29.9045, longitude: -71.2489, time_zone: TIME_ZONE, version: "2026.12.3 (demo)", country: "CL", language: "es", unit_system: { temperature: "°C" } };
  const slugId = (text: string) => slug(text) || "area";
  const syncPeople = () => {
    const rest = Object.fromEntries(Object.entries(entities).filter(([id]) => !id.startsWith("person.")));
    entities = {
      ...rest,
      ...Object.fromEntries(people.map((p) => [`person.${p.id}`, entity(`person.${p.id}`, "home", { friendly_name: p.name, user_id: p.user_id, device_trackers: p.device_trackers, id: p.id })])),
    };
  };

  /* ---------- Actividad, listas y notificaciones simuladas ---------- */
  const nowSec = () => Date.now() / 1000;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const t0 = today.getTime() / 1000;
  const log: LogEntry[] = [
    { when: t0 - 24 * HOUR + 20.6 * HOUR, entity_id: "switch.estacionamiento", state: "on", name: "Estacionamiento", context_entity_id: "automation.encendido", context_name: "Encendido" },
    { when: t0 - 24 * HOUR + 20.6 * HOUR, entity_id: "switch.patio", state: "on", name: "Patio", context_entity_id: "automation.encendido", context_name: "Encendido" },
    { when: t0 + 10 * 60, entity_id: "switch.estacionamiento", state: "off", name: "Estacionamiento", context_entity_id: "automation.apagado", context_name: "Apagado" },
    { when: t0 + 10 * 60, entity_id: "switch.patio", state: "off", name: "Patio", context_entity_id: "automation.apagado", context_name: "Apagado" },
    { when: t0 + 7.5 * HOUR, entity_id: "switch.pieza_benja", state: "on", name: "pieza benja", context_user_id: "demo-user" },
  ];
  let cause: Pick<LogEntry, "context_entity_id" | "context_name" | "context_user_id"> = { context_user_id: "demo-user" };
  let todoItems: TodoItem[] = [
    { uid: "1", summary: "Pan", status: "needs_action" },
    { uid: "2", summary: "Leche", status: "needs_action" },
    { uid: "3", summary: "Pilas para el control", status: "completed" },
  ];
  const todoListeners = new Set<(m: { items: TodoItem[] }) => void>();
  const notifications = new Map<string, Notification>([
    ["demo_1", { notification_id: "demo_1", title: "Nuevo dispositivo encontrado", message: "Se encontró un dispositivo Gree en la red. Ve a Ajustes para configurarlo.", created_at: new Date(Date.now() - 3 * 3600_000).toISOString() }],
  ]);
  const notificationListeners = new Set<(m: { type: string; notifications: Record<string, Notification> }) => void>();
  const pushTodos = () => {
    entities = { ...entities, "todo.shopping_list": { ...entities["todo.shopping_list"], state: String(todoItems.filter((i) => i.status === "needs_action").length) } };
    todoListeners.forEach((cb) => cb({ items: todoItems }));
  };
  const pushNotifications = () =>
    notificationListeners.forEach((cb) => cb({ type: "current", notifications: Object.fromEntries(notifications) }));
  const name = (id: string) => String(entities[id]?.attributes.friendly_name ?? id);

  const update = (id: string, state: string | undefined, attrs: Record<string, unknown> = {}) => {
    const prev = entities[id];
    if (!prev) throw new Error(`Entidad desconocida: ${id}`);
    if (state !== undefined && state !== prev.state && !id.startsWith("automation.")) {
      log.push({ when: nowSec(), entity_id: id, state, name: String(prev.attributes.friendly_name ?? id), ...cause });
    }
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
    if (domain === "persistent_notification") {
      if (service === "dismiss_all") notifications.clear();
      else notifications.delete(String(data.notification_id));
      pushNotifications();
      return;
    }
    if (domain === "todo") {
      if (service === "add_item") todoItems = [...todoItems, { uid: String(Date.now()), summary: String(data.item), status: "needs_action" }];
      if (service === "update_item")
        todoItems = todoItems.map((i) => (i.uid === data.item ? { ...i, status: (data.status as TodoItem["status"]) ?? i.status, summary: (data.rename as string) ?? i.summary } : i));
      if (service === "remove_item") {
        const remove = new Set(Array.isArray(data.item) ? (data.item as string[]) : [String(data.item)]);
        todoItems = todoItems.filter((i) => !remove.has(i.uid));
      }
      if (service === "remove_completed_items") todoItems = todoItems.filter((i) => i.status !== "completed");
      pushTodos();
      return;
    }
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
    const previousCause = cause;
    cause = { context_entity_id: selfId, context_name: config.alias };
    for (const step of (config.actions ?? []) as HaAction[]) {
      if (!step.action) continue;
      const [domain, service] = step.action.split(".");
      const target = step.target?.entity_id;
      const entityId = target === "{{ this.entity_id }}" ? selfId : target;
      if (!entityId) continue;
      applyService(domain, service, { ...step.data, entity_id: entityId });
    }
    cause = previousCause;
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
    fetchRegistry: async () => JSON.parse(JSON.stringify(registry)) as Registry,
    callService: async (domain, service, data) => {
      // Simula la latencia de la red
      await new Promise((r) => setTimeout(r, 150));
      cause = { context_user_id: "demo-user" };
      applyService(domain, service, data);
      notify();
    },
    getTimeZone: async () => TIME_ZONE,
    rest: async <T,>(method: string, path: string): Promise<T> => {
      await new Promise((r) => setTimeout(r, 200));
      const reload = path.match(/^config\/config_entries\/entry\/([^/]+)\/reload$/);
      if (reload) return { require_restart: false } as T;
      const flow = path.match(/^config\/config_entries\/flow\/([^/]+)$/);
      if (flow) {
        const found = flows.find((f) => f.flow_id === flow[1]);
        flows = flows.filter((f) => f.flow_id !== flow[1]);
        if (method === "DELETE") return null as T;
        if (found) entries.push({ entry_id: `e_${Date.now()}`, domain: found.handler, title: found.context.title_placeholders.name, state: "loaded", disabled_by: null, reason: null });
        return { type: "create_entry", title: found?.context.title_placeholders.name ?? "Integración" } as T;
      }
      throw new Error("No disponible en modo demo");
    },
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
    baseUrl: null,
    sendMessage: async <T,>(message: Record<string, unknown>): Promise<T> => {
      await new Promise((r) => setTimeout(r, 120));
      const start = Date.parse(String(message.start_time ?? 0)) / 1000;
      const end = message.end_time ? Date.parse(String(message.end_time)) / 1000 : nowSec();
      const wanted = new Set((message.entity_ids as string[] | undefined) ?? []);
      switch (message.type) {
        case "logbook/get_events":
          return log
            .filter((l) => l.when >= start && l.when <= end && (wanted.size === 0 || wanted.has(l.entity_id)))
            .sort((a, b) => b.when - a.when) as T;
        case "history/history_during_period": {
          const out: Record<string, unknown[]> = {};
          for (const id of wanted) {
            const current = entities[id];
            if (!current) continue;
            if (id.startsWith("climate.")) {
              // Temperatura interior simulada: más calor a media tarde.
              const points = [];
              for (let t = start; t <= end; t += 1800) {
                const hour = new Date(t * 1000).getHours() + new Date(t * 1000).getMinutes() / 60;
                const temp = Math.round((21 + 4 * Math.sin(((hour - 9) / 24) * 2 * Math.PI)) * 10) / 10;
                points.push({ s: hour > 14 && hour < 18 ? "cool" : "off", a: { current_temperature: temp, temperature: 23 }, lu: t });
              }
              out[id] = points;
              continue;
            }
            const changes = log.filter((l) => l.entity_id === id && l.when >= start && l.when <= end).sort((a, b) => a.when - b.when);
            const before = log.filter((l) => l.entity_id === id && l.when < start).sort((a, b) => b.when - a.when)[0];
            const initial = before?.state ?? (changes[0] ? (changes[0].state === "on" ? "off" : "on") : current.state);
            out[id] = [{ s: initial, lu: start }, ...changes.map((c) => ({ s: c.state, lu: c.when }))];
          }
          return out as T;
        }
        case "todo/item/list":
          return { items: todoItems } as T;
        case "config/area_registry/create": {
          const area = { area_id: slugId(String(message.name)), name: String(message.name) };
          registry.areas.push(area);
          return area as T;
        }
        case "config/area_registry/update": {
          const area = registry.areas.find((a) => a.area_id === message.area_id);
          if (area) area.name = String(message.name);
          return area as T;
        }
        case "config/area_registry/delete":
          registry.areas = registry.areas.filter((a) => a.area_id !== message.area_id);
          registry.devices.forEach((d) => d.area_id === message.area_id && (d.area_id = null));
          registry.entities.forEach((e) => e.area_id === message.area_id && (e.area_id = null));
          return null as T;
        case "config/device_registry/update": {
          const device = registry.devices.find((d) => d.id === message.device_id)!;
          if ("area_id" in message) device.area_id = (message.area_id as string | null) ?? null;
          if ("name_by_user" in message) device.name_by_user = (message.name_by_user as string | null) ?? null;
          notify();
          return device as T;
        }
        case "config/entity_registry/update": {
          const entry = registry.entities.find((e) => e.entity_id === message.entity_id)!;
          if ("area_id" in message) entry.area_id = (message.area_id as string | null) ?? null;
          if ("hidden_by" in message) entry.hidden_by = (message.hidden_by as string | null) ?? null;
          if ("name" in message) {
            entry.name = (message.name as string | null) ?? null;
            const e = entities[entry.entity_id];
            if (e && entry.name) update(entry.entity_id, undefined, { friendly_name: entry.name });
          }
          notify();
          return { entity_entry: entry } as T;
        }
        case "config_entries/get":
          return entries as T;
        case "config_entries/flow/progress":
          return flows as T;
        case "person/list":
          return { storage: people, config: [] } as T;
        case "person/create": {
          const person = { id: slugId(String(message.name)), name: String(message.name), user_id: "", device_trackers: (message.device_trackers as string[]) ?? [] };
          people = [...people, person];
          syncPeople();
          notify();
          return person as T;
        }
        case "person/update":
          people = people.map((pp) => (pp.id === message.person_id ? { ...pp, name: String(message.name ?? pp.name), device_trackers: (message.device_trackers as string[]) ?? pp.device_trackers } : pp));
          syncPeople();
          notify();
          return null as T;
        case "person/delete":
          people = people.filter((pp) => pp.id !== message.person_id);
          syncPeople();
          notify();
          return null as T;
        case "get_config":
          return { ...core } as T;
        case "config/core/update":
          Object.assign(core, Object.fromEntries(Object.entries(message).filter(([k]) => k !== "type" && k !== "id")));
          return null as T;
        case "recorder/statistic_during_period":
          return { change: null } as T;
        case "energy/get_prefs":
          throw { code: "not_found", message: "Energía no está configurada" };
        default:
          throw { code: "demo", message: "No disponible en modo demo" };
      }
    },
    subscribeMessage: async <T,>(callback: (m: T) => void, message: Record<string, unknown>) => {
      if (message.type === "persistent_notification/subscribe") {
        const cb = callback as unknown as (m: { type: string; notifications: Record<string, Notification> }) => void;
        notificationListeners.add(cb);
        cb({ type: "current", notifications: Object.fromEntries(notifications) });
        return () => notificationListeners.delete(cb);
      }
      if (message.type === "todo/item/subscribe") {
        const cb = callback as unknown as (m: { items: TodoItem[] }) => void;
        todoListeners.add(cb);
        cb({ items: todoItems });
        return () => todoListeners.delete(cb);
      }
      throw { code: "demo", message: "No disponible en modo demo" };
    },
    close: () => {
      listeners.clear();
      timers.forEach((t) => window.clearTimeout(t));
    },
  };
}
