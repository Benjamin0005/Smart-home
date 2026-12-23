/** Tipos y utilidades compartidas por las secciones de Ajustes. */
import type { HassEntities } from "home-assistant-js-websocket";
import type { Backend, Registry } from "../../backend/types";

export interface SettingsProps {
  backend: Backend;
  entities: HassEntities;
  registry: Registry;
  /** Vuelve a leer áreas, dispositivos y entidades tras un cambio. */
  reloadRegistry: () => Promise<void>;
  haUrl: string | null;
  notify: (message: string, kind?: "ok" | "error") => void;
  onClose: () => void;
}

export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e);

/** Tipos de entidad que Casa muestra como aparatos. */
export const CONTROLLABLE = new Set(["switch", "light", "fan", "input_boolean", "media_player", "climate"]);
export const domainOf = (id: string) => id.slice(0, id.indexOf("."));

/** Nombres legibles de las integraciones más comunes. */
export const INTEGRATION_NAMES: Record<string, string> = {
  tuya: "Tuya / Smart Life",
  gree: "Gree (Ewpe Smart)",
  met: "Pronóstico del tiempo (Met.no)",
  shopping_list: "Lista de compras",
  local_todo: "Lista de tareas local",
  cast: "Google Cast (TV y parlantes)",
  sun: "Sol",
  radio_browser: "Radio",
  backup: "Copias de seguridad",
  go2rtc: "Video (go2rtc)",
  google_translate: "Voz de Google Translate",
  mobile_app: "App de Home Assistant",
  hassio: "Supervisor",
  androidtv_remote: "Control de Android TV",
  homekit: "HomeKit",
  mqtt: "MQTT",
  zha: "Zigbee (ZHA)",
  esphome: "ESPHome",
  shelly: "Shelly",
  tplink: "TP-Link Kasa / Tapo",
  dlna_dmr: "Reproductor DLNA",
  upnp: "Router (UPnP)",
};

export const integrationName = (domain: string) => INTEGRATION_NAMES[domain] ?? domain.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Ejecuta una acción mostrando el error si falla; devuelve si salió bien. */
export async function attempt(fn: () => Promise<unknown>, notify: SettingsProps["notify"], ok?: string): Promise<boolean> {
  try {
    await fn();
    if (ok) notify(ok, "ok");
    return true;
  } catch (e) {
    notify(errorText(e));
    return false;
  }
}
