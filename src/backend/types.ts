import type { HassEntities } from "home-assistant-js-websocket";

export interface AreaEntry {
  area_id: string;
  name: string;
}

export interface DeviceEntry {
  id: string;
  area_id: string | null;
  name: string | null;
  name_by_user: string | null;
}

export interface EntityEntry {
  entity_id: string;
  device_id: string | null;
  area_id: string | null;
  hidden_by: string | null;
  disabled_by: string | null;
  entity_category: string | null;
  translation_key?: string | null;
}

export interface Registry {
  areas: AreaEntry[];
  devices: DeviceEntry[];
  entities: EntityEntry[];
}

export const EMPTY_REGISTRY: Registry = { areas: [], devices: [], entities: [] };

/** Fuente de datos de la app: Home Assistant real o el modo demo. */
export interface Backend {
  kind: "demo" | "ha";
  subscribeEntities(cb: (entities: HassEntities) => void): () => void;
  /** Notifica cuando se pierde / recupera la conexión. Devuelve la función para desuscribirse. */
  onConnectionChange(cb: (online: boolean) => void): () => void;
  fetchRegistry(): Promise<Registry>;
  callService(domain: string, service: string, data: Record<string, unknown>): Promise<void>;
  close(): void;
}
