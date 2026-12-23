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
  manufacturer?: string | null;
  model?: string | null;
}

export interface EntityEntry {
  entity_id: string;
  device_id: string | null;
  area_id: string | null;
  hidden_by: string | null;
  disabled_by: string | null;
  entity_category: string | null;
  translation_key?: string | null;
  name?: string | null;
  original_name?: string | null;
  platform?: string;
}

export interface Registry {
  areas: AreaEntry[];
  devices: DeviceEntry[];
  entities: EntityEntry[];
}

export const EMPTY_REGISTRY: Registry = { areas: [], devices: [], entities: [] };

/** Configuración de una automatización tal como la guarda Home Assistant (automations.yaml). */
export interface AutomationConfig {
  id?: string;
  alias: string;
  description?: string;
  mode?: string;
  triggers?: unknown[];
  conditions?: unknown[];
  actions?: unknown[];
  variables?: Record<string, unknown>;
  [key: string]: unknown;
}

/** Fuente de datos de la app: Home Assistant real o el modo demo. */
export interface Backend {
  kind: "demo" | "ha";
  subscribeEntities(cb: (entities: HassEntities) => void): () => void;
  /** Notifica cuando se pierde / recupera la conexión. Devuelve la función para desuscribirse. */
  onConnectionChange(cb: (online: boolean) => void): () => void;
  fetchRegistry(): Promise<Registry>;
  callService(domain: string, service: string, data: Record<string, unknown>): Promise<void>;
  /** Zona horaria configurada en Home Assistant (p. ej. "America/Santiago"). */
  getTimeZone(): Promise<string>;
  /** Configuración de una automatización por su id; null si no existe o no se puede editar. */
  getAutomation(id: string): Promise<AutomationConfig | null>;
  /** Crea o reemplaza una automatización. Home Assistant la recarga sola. */
  saveAutomation(id: string, config: AutomationConfig): Promise<void>;
  deleteAutomation(id: string): Promise<void>;
  /** Mensaje WebSocket genérico de Home Assistant (historial, actividad, listas, energía, medios…). */
  sendMessage<T>(message: Record<string, unknown>): Promise<T>;
  /** Suscripción WebSocket genérica. Devuelve la función para cancelarla. */
  subscribeMessage<T>(callback: (message: T) => void, message: Record<string, unknown>): Promise<() => void>;
  /** Llamada REST genérica a /api/… (recargar integraciones, flujos de configuración…). */
  rest<T>(method: string, path: string, body?: unknown): Promise<T>;
  /** Dirección base de Home Assistant, para imágenes y enlaces (null en modo demo). */
  baseUrl: string | null;
  close(): void;
}
