import { useMemo, useState } from "react";
import type { DeviceEntry, EntityEntry } from "../../backend/types";
import { CheckIcon, PlugIcon, SnowIcon, TvIcon } from "../icons";
import { Row, Sheet, Toggle } from "../ui";
import { attempt, CONTROLLABLE, domainOf, type SettingsProps } from "./common";

/** Un aparato tal como lo ve la persona: un dispositivo con sus entidades, o una entidad suelta. */
interface Appliance {
  key: string;
  device?: DeviceEntry;
  entities: EntityEntry[];
  name: string;
  areaId: string | null;
  hidden: boolean;
  kind: string;
}

const ICON: Record<string, JSX.Element> = {
  climate: <SnowIcon width={18} height={18} />,
  media_player: <TvIcon width={18} height={18} />,
};

/** Dispositivos: renombrar, cambiar de habitación y ocultar/mostrar en Inicio. */
export function DevicesSheet(props: SettingsProps) {
  const { registry, entities, onClose } = props;
  const [editing, setEditing] = useState<string | null>(null);
  const areaName = new Map(registry.areas.map((a) => [a.area_id, a.name]));

  const appliances = useMemo(() => {
    const byDevice = new Map<string, EntityEntry[]>();
    const loose: EntityEntry[] = [];
    for (const e of registry.entities) {
      if (!CONTROLLABLE.has(domainOf(e.entity_id)) || e.disabled_by || e.entity_category) continue;
      if (e.device_id) byDevice.set(e.device_id, [...(byDevice.get(e.device_id) ?? []), e]);
      else loose.push(e);
    }
    const list: Appliance[] = [];
    for (const [deviceId, ents] of byDevice) {
      const device = registry.devices.find((d) => d.id === deviceId);
      if (!device) continue;
      // Si el aparato es un aire, sus interruptores extra (luz, salud…) van con él.
      const main = ents.find((e) => domainOf(e.entity_id) === "climate") ?? ents[0];
      list.push({
        key: deviceId,
        device,
        entities: ents,
        name: device.name_by_user || device.name || String(entities[main.entity_id]?.attributes.friendly_name ?? main.entity_id),
        areaId: main.area_id ?? device.area_id,
        hidden: ents.every((e) => e.hidden_by),
        kind: domainOf(main.entity_id),
      });
    }
    for (const e of loose) {
      list.push({
        key: e.entity_id,
        entities: [e],
        name: e.name || String(entities[e.entity_id]?.attributes.friendly_name ?? e.entity_id),
        areaId: e.area_id,
        hidden: Boolean(e.hidden_by),
        kind: domainOf(e.entity_id),
      });
    }
    return list.sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [registry, entities]);

  const current = appliances.find((a) => a.key === editing);

  return (
    <>
      <Sheet tall title="Dispositivos" onClose={onClose} right={<button type="button" className="nav-btn nav-btn--end" onClick={onClose}>Listo</button>}>
        <div className="list glass">
          {appliances.length === 0 && <Row title="No hay dispositivos" />}
          {appliances.map((a) => (
            <Row key={a.key} icon={ICON[a.kind] ?? <PlugIcon width={18} height={18} />} tone={a.hidden ? "gray" : "blue"}
              title={a.name}
              detail={[a.areaId ? areaName.get(a.areaId) ?? "Sin habitación" : "Sin habitación", a.device?.manufacturer, a.hidden ? "Oculto en Inicio" : null].filter(Boolean).join(" · ")}
              onClick={() => setEditing(a.key)} />
          ))}
        </div>
        <p className="hint">Los dispositivos nuevos se agregan desde Ajustes → Integraciones.</p>
      </Sheet>
      {current && <DeviceEditor key={current.key} appliance={current} {...props} onClose={() => setEditing(null)} />}
    </>
  );
}

function DeviceEditor({ appliance, backend, registry, reloadRegistry, notify, onClose }: SettingsProps & { appliance: Appliance }) {
  const [name, setName] = useState(appliance.name);
  const [areaId, setAreaId] = useState<string | null>(appliance.areaId);
  const [visible, setVisible] = useState(!appliance.hidden);
  const [busy, setBusy] = useState(false);
  const changed = name.trim() !== appliance.name || areaId !== appliance.areaId || visible === appliance.hidden;

  const save = async () => {
    setBusy(true);
    const ok = await attempt(async () => {
      const { device, entities } = appliance;
      const updateEntity = (entity_id: string, data: Record<string, unknown>) =>
        backend.sendMessage({ type: "config/entity_registry/update", entity_id, ...data });

      if (name.trim() !== appliance.name) {
        if (device) await backend.sendMessage({ type: "config/device_registry/update", device_id: device.id, name_by_user: name.trim() || null });
        else await updateEntity(entities[0].entity_id, { name: name.trim() || null });
      }
      if (areaId !== appliance.areaId) {
        if (device) {
          await backend.sendMessage({ type: "config/device_registry/update", device_id: device.id, area_id: areaId });
          // Las entidades siguen al dispositivo (se quita cualquier habitación propia).
          for (const e of entities.filter((x) => x.area_id)) await updateEntity(e.entity_id, { area_id: null });
        } else {
          await updateEntity(entities[0].entity_id, { area_id: areaId });
        }
      }
      if (visible === appliance.hidden) {
        for (const e of entities) await updateEntity(e.entity_id, { hidden_by: visible ? null : "user" });
      }
      await reloadRegistry();
    }, notify, "Dispositivo actualizado");
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Sheet title="Dispositivo" onClose={onClose}
      left={<button type="button" className="nav-btn" onClick={onClose}>Cancelar</button>}
      right={<button type="button" className="nav-btn nav-btn--end nav-btn--bold" disabled={!changed || busy} onClick={save}>Guardar</button>}>
      <div className="list glass">
        <label className="field">
          <span>Nombre</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <Row title="Mostrar en Inicio" trailing={<Toggle label="Mostrar en Inicio" checked={visible} onChange={setVisible} />} />
      </div>

      <h3 className="section-title">Habitación</h3>
      <div className="list glass">
        {[{ area_id: null as string | null, name: "Sin habitación" }, ...[...registry.areas].sort((a, b) => a.name.localeCompare(b.name, "es"))].map((a) => (
          <Row key={a.area_id ?? "none"} title={a.name} onClick={() => setAreaId(a.area_id)}
            trailing={<span className={`check ${areaId === a.area_id ? "check--on" : ""}`}>{areaId === a.area_id && <CheckIcon width={14} height={14} strokeWidth={3} />}</span>} />
        ))}
      </div>
      {appliance.device && (
        <p className="hint">
          {[appliance.device.manufacturer, appliance.device.model].filter(Boolean).join(" · ") || "Dispositivo"} · {appliance.entities.length} entidad
          {appliance.entities.length === 1 ? "" : "es"}
        </p>
      )}
      <button type="button" className="btn btn--primary" disabled={!changed || busy} onClick={save}>
        {busy ? "Guardando…" : "Guardar"}
      </button>
    </Sheet>
  );
}
