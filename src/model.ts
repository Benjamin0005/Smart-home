import type { HassEntities, HassEntity } from "home-assistant-js-websocket";
import { CLIMATE_EXTRAS } from "./labels";
import type { Registry } from "./backend/types";

export interface SwitchItem {
  kind: "switch";
  entity: HassEntity;
  name: string;
}

export interface ClimateExtra {
  entity: HassEntity;
  name: string;
}

export interface ClimateItem {
  kind: "climate";
  entity: HassEntity;
  name: string;
  /** Interruptores del mismo aparato (luz, salud, secar…) que se muestran dentro de su tarjeta. */
  extras: ClimateExtra[];
}

export type Item = SwitchItem | ClimateItem;

export interface Room {
  id: string;
  name: string;
  items: Item[];
}

const NO_AREA = "_none";
const CONTROLLABLE = new Set(["switch", "light", "fan", "input_boolean", "media_player", "climate"]);

export const domainOf = (id: string) => id.slice(0, id.indexOf("."));
const friendlyName = (e: HassEntity) => String(e.attributes.friendly_name ?? e.entity_id);

/** Agrupa las entidades de Home Assistant en habitaciones (Áreas) y aparatos. */
export function buildRooms(entities: HassEntities, registry: Registry): Room[] {
  const entReg = new Map(registry.entities.map((e) => [e.entity_id, e]));
  const devReg = new Map(registry.devices.map((d) => [d.id, d]));
  const areaNames = new Map(registry.areas.map((a) => [a.area_id, a.name]));

  const rooms = new Map<string, Room>();
  const roomOf = (entityId: string): Room => {
    const reg = entReg.get(entityId);
    const areaId = reg?.area_id ?? (reg?.device_id ? devReg.get(reg.device_id)?.area_id : null) ?? null;
    const id = areaId && areaNames.has(areaId) ? areaId : NO_AREA;
    let room = rooms.get(id);
    if (!room) {
      room = { id, name: id === NO_AREA ? "Sin habitación" : areaNames.get(id)!, items: [] };
      rooms.set(id, room);
    }
    return room;
  };

  const visible = Object.values(entities).filter((e) => {
    if (!CONTROLLABLE.has(domainOf(e.entity_id))) return false;
    const reg = entReg.get(e.entity_id);
    return !reg?.hidden_by && !reg?.disabled_by;
  });

  // 1) Aires acondicionados primero, para poder colgarles sus interruptores extra.
  const climateByDevice = new Map<string, ClimateItem>();
  for (const e of visible) {
    if (domainOf(e.entity_id) !== "climate") continue;
    const item: ClimateItem = { kind: "climate", entity: e, name: friendlyName(e), extras: [] };
    const deviceId = entReg.get(e.entity_id)?.device_id;
    if (deviceId) climateByDevice.set(deviceId, item);
    roomOf(e.entity_id).items.push(item);
  }

  // Cuántos interruptores visibles tiene cada aparato: si es uno solo, se usa el nombre del aparato
  // ("Patio" en vez de "Patio Socket").
  const switchesPerDevice = new Map<string, number>();
  for (const e of visible) {
    const deviceId = entReg.get(e.entity_id)?.device_id;
    if (deviceId && domainOf(e.entity_id) !== "climate") {
      switchesPerDevice.set(deviceId, (switchesPerDevice.get(deviceId) ?? 0) + 1);
    }
  }
  const switchName = (e: HassEntity, deviceId: string | null | undefined): string => {
    const device = deviceId ? devReg.get(deviceId) : undefined;
    const deviceName = device?.name_by_user || device?.name;
    return deviceName && switchesPerDevice.get(deviceId!) === 1 ? deviceName : friendlyName(e);
  };

  // 2) Interruptores, luces, ventiladores.
  for (const e of visible) {
    if (domainOf(e.entity_id) === "climate") continue;
    const reg = entReg.get(e.entity_id);
    const parent = reg?.device_id ? climateByDevice.get(reg.device_id) : undefined;
    if (parent) {
      const byKey = reg?.translation_key ? CLIMATE_EXTRAS[reg.translation_key] : undefined;
      const fallback = friendlyName(e).replace(parent.name, "").trim() || friendlyName(e);
      parent.extras.push({ entity: e, name: byKey ?? fallback });
      continue;
    }
    // Ajustes internos (bloqueo infantil, indicador LED…) no van en el panel principal.
    if (reg?.entity_category) continue;
    roomOf(e.entity_id).items.push({ kind: "switch", entity: e, name: switchName(e, reg?.device_id) });
  }

  for (const room of rooms.values()) {
    room.items.sort((a, b) =>
      a.kind !== b.kind ? (a.kind === "climate" ? -1 : 1) : a.name.localeCompare(b.name, "es"),
    );
  }

  return [...rooms.values()].sort((a, b) => {
    if (a.id === NO_AREA) return 1;
    if (b.id === NO_AREA) return -1;
    return a.name.localeCompare(b.name, "es");
  });
}

export function isOn(e: HassEntity): boolean {
  switch (domainOf(e.entity_id)) {
    case "climate":
      return e.state !== "off" && !isUnavailable(e);
    case "media_player":
      // Un televisor encendido puede estar "on", "playing", "paused", "idle"…
      return e.state !== "off" && e.state !== "standby" && !isUnavailable(e);
    default:
      return e.state === "on";
  }
}

export function isUnavailable(e: HassEntity): boolean {
  return e.state === "unavailable" || e.state === "unknown";
}
