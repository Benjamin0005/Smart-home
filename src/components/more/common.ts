/** Utilidades compartidas por las secciones de la pestaña «Más». */
import type { HassEntities } from "home-assistant-js-websocket";
import type { Backend } from "../../backend/types";
import { HVAC_MODES, label } from "../../labels";
import type { DeviceOption } from "../AutomationsView";

export interface SectionProps {
  backend: Backend;
  entities: HassEntities;
  devices: DeviceOption[];
  names: (entityId: string) => string;
  haUrl: string | null;
  notify: (message: string, kind?: "ok" | "error") => void;
  onClose: () => void;
}

export type Range = "today" | "yesterday" | "week";

export function rangeBounds(range: Range): { start: Date; end: Date } {
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const now = new Date();
  if (range === "today") return { start: midnight, end: now };
  if (range === "yesterday") return { start: new Date(midnight.getTime() - 86_400_000), end: midnight };
  return { start: new Date(now.getTime() - 7 * 86_400_000), end: now };
}

/** Home Assistant entrega las fechas como segundos (número) o como texto ISO. */
export const toMs = (value: number | string): number => (typeof value === "number" ? value * 1000 : Date.parse(value));

export const fmtTime = (ms: number) => new Date(ms).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
export const fmtDay = (ms: number) => {
  const d = new Date(ms);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Hoy";
  if (d.toDateString() === yesterday.toDateString()) return "Ayer";
  return d.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" });
};

export const fmtDuration = (ms: number) => {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h} h${min % 60 ? ` ${min % 60} min` : ""}`;
};

const domainOf = (id: string) => id.slice(0, id.indexOf("."));

/** Si un estado cuenta como «encendido» para el tipo de aparato. */
export function stateIsOn(entityId: string, state: string): boolean {
  if (["unavailable", "unknown"].includes(state)) return false;
  switch (domainOf(entityId)) {
    case "climate":
      return state !== "off";
    case "media_player":
      return state !== "off" && state !== "standby";
    default:
      return state === "on";
  }
}

/** Frase para la actividad: «se encendió», «cambió a Frío»… */
export function describeChange(entityId: string, state: string): string {
  if (state === "unavailable") return "se desconectó";
  if (state === "unknown") return "cambió a estado desconocido";
  const domain = domainOf(entityId);
  if (domain === "climate") return state === "off" ? "se apagó" : `cambió a ${label(HVAC_MODES, state)}`;
  if (domain === "media_player") {
    if (state === "playing") return "empezó a reproducir";
    if (state === "paused") return "se pausó";
    return stateIsOn(entityId, state) ? "se encendió" : "se apagó";
  }
  if (domain === "automation") return "se ejecutó";
  if (domain === "person") return state === "home" ? "llegó a casa" : state === "not_home" ? "salió de casa" : `está en ${state}`;
  return state === "on" ? "se encendió" : state === "off" ? "se apagó" : `cambió a ${state}`;
}

export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e);

/** URL absoluta para imágenes que Home Assistant entrega como rutas relativas. */
export const absoluteUrl = (path: string | undefined | null, base: string | null) =>
  !path ? null : /^https?:/.test(path) ? path : base ? `${base}${path}` : null;
