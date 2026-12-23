import {
  callService,
  createConnection,
  createLongLivedTokenAuth,
  ERR_CANNOT_CONNECT,
  ERR_INVALID_AUTH,
  subscribeEntities,
  type Connection,
} from "home-assistant-js-websocket";
import type { AreaEntry, Backend, DeviceEntry, EntityEntry } from "./types";

export async function connectHomeAssistant(url: string, token: string): Promise<Backend> {
  const auth = createLongLivedTokenAuth(url.trim().replace(/\/+$/, ""), token.trim());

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
    close: () => conn.close(),
  };
}
