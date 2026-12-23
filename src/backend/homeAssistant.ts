import {
  callService,
  createConnection,
  createLongLivedTokenAuth,
  ERR_CANNOT_CONNECT,
  ERR_INVALID_AUTH,
  subscribeEntities,
  type Connection,
} from "home-assistant-js-websocket";
import type { AreaEntry, AutomationConfig, Backend, DeviceEntry, EntityEntry } from "./types";

export async function connectHomeAssistant(url: string, token: string): Promise<Backend> {
  const base = url.trim().replace(/\/+$/, "");
  const bearer = token.trim();
  const auth = createLongLivedTokenAuth(base, bearer);

  let conn: Connection;
  try {
    conn = await createConnection({ auth });
  } catch (err) {
    if (err === ERR_INVALID_AUTH) {
      throw new Error("El token no es válido o fue revocado. Crea uno nuevo en tu perfil de Home Assistant.");
    }
    if (err === ERR_CANNOT_CONNECT) {
      throw new Error(
        "No se pudo conectar a Home Assistant. Revisa la URL y que el teléfono esté en la misma red Wi‑Fi.",
      );
    }
    throw new Error(`Error al conectar con Home Assistant (código ${String(err)}).`);
  }

  /** La API de configuración de automatizaciones solo existe por REST (no por WebSocket). */
  const rest = async (method: string, path: string, body?: unknown): Promise<Response> => {
    const res = await fetch(`${base}/api/${path}`, {
      method,
      headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok && res.status !== 404) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Home Assistant respondió ${res.status}${detail ? `: ${detail.slice(0, 160)}` : ""}`);
    }
    return res;
  };
  const automationPath = (id: string) => `config/automation/config/${encodeURIComponent(id)}`;

  return {
    kind: "ha",
    subscribeEntities: (cb) => subscribeEntities(conn, cb),
    onConnectionChange: (cb) => {
      const down = () => cb(false);
      const up = () => cb(true);
      conn.addEventListener("disconnected", down);
      conn.addEventListener("ready", up);
      return () => {
        conn.removeEventListener("disconnected", down);
        conn.removeEventListener("ready", up);
      };
    },
    fetchRegistry: async () => {
      const [areas, devices, entities] = await Promise.all([
        conn.sendMessagePromise<AreaEntry[]>({ type: "config/area_registry/list" }),
        conn.sendMessagePromise<DeviceEntry[]>({ type: "config/device_registry/list" }),
        conn.sendMessagePromise<EntityEntry[]>({ type: "config/entity_registry/list" }),
      ]);
      return { areas, devices, entities };
    },
    callService: async (domain, service, data) => {
      await callService(conn, domain, service, data);
    },
    getTimeZone: async () => {
      const config = await conn.sendMessagePromise<{ time_zone: string }>({ type: "get_config" });
      return config.time_zone;
    },
    getAutomation: async (id) => {
      const res = await rest("GET", automationPath(id));
      return res.status === 404 ? null : ((await res.json()) as AutomationConfig);
    },
    saveAutomation: async (id, config) => {
      await rest("POST", automationPath(id), config);
    },
    deleteAutomation: async (id) => {
      await rest("DELETE", automationPath(id));
    },
    rest: async <T,>(method: string, path: string, body?: unknown): Promise<T> => {
      const res = await rest(method, path, body);
      if (res.status === 404) throw new Error("No encontrado en Home Assistant");
      const text = await res.text();
      return (text ? JSON.parse(text) : null) as T;
    },
    sendMessage: (message) => conn.sendMessagePromise(message as never),
    subscribeMessage: (callback, message) => conn.subscribeMessage(callback, message as never),
    baseUrl: base,
    close: () => conn.close(),
  };
}
