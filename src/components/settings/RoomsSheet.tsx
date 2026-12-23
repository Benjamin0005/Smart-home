import { useState, type FormEvent } from "react";
import type { AreaEntry } from "../../backend/types";
import { HomeIcon, PlusIcon, TrashIcon } from "../icons";
import { Row, Sheet } from "../ui";
import { attempt, CONTROLLABLE, domainOf, type SettingsProps } from "./common";

/** Habitaciones (Áreas de Home Assistant): crear, renombrar y borrar. */
export function RoomsSheet({ backend, registry, reloadRegistry, notify, onClose }: SettingsProps) {
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<AreaEntry | null>(null);
  const [busy, setBusy] = useState(false);

  const countIn = (areaId: string) => {
    const devices = new Set(registry.devices.filter((d) => d.area_id === areaId).map((d) => d.id));
    return registry.entities.filter(
      (e) => CONTROLLABLE.has(domainOf(e.entity_id)) && !e.entity_category && (e.area_id === areaId || (!e.area_id && e.device_id && devices.has(e.device_id))),
    ).length;
  };

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    const done = await attempt(async () => {
      await fn();
      await reloadRegistry();
    }, notify, ok);
    setBusy(false);
    return done;
  };

  const create = (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    void run(() => backend.sendMessage({ type: "config/area_registry/create", name: n }), `Habitación «${n}» creada`).then((ok) => ok && setName(""));
  };

  const areas = [...registry.areas].sort((a, b) => a.name.localeCompare(b.name, "es"));

  return (
    <>
      <Sheet tall title="Habitaciones" onClose={onClose} right={<button type="button" className="nav-btn nav-btn--end" onClick={onClose}>Listo</button>}>
        <form className="todo-add glass" onSubmit={create}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nueva habitación…" aria-label="Nombre de la nueva habitación" />
          <button type="submit" className="add-btn" aria-label="Crear habitación" disabled={!name.trim() || busy}>
            <PlusIcon width={18} height={18} />
          </button>
        </form>
        <div className="list glass">
          {areas.length === 0 && <Row title="Aún no hay habitaciones" />}
          {areas.map((a) => {
            const n = countIn(a.area_id);
            return (
              <Row key={a.area_id} icon={<HomeIcon width={18} height={18} />} tone="blue" title={a.name}
                detail={n === 0 ? "Sin dispositivos" : `${n} dispositivo${n === 1 ? "" : "s"}`} onClick={() => setEditing(a)} />
            );
          })}
        </div>
        <p className="hint">Para mover un dispositivo a otra habitación, ve a Ajustes → Dispositivos.</p>
      </Sheet>

      {editing && (
        <RoomEditor
          key={editing.area_id}
          area={editing}
          busy={busy}
          onClose={() => setEditing(null)}
          onRename={(n) => run(() => backend.sendMessage({ type: "config/area_registry/update", area_id: editing.area_id, name: n }), "Habitación renombrada").then((ok) => ok && setEditing(null))}
          onDelete={() => {
            if (!window.confirm(`¿Borrar la habitación «${editing.name}»? Sus dispositivos quedarán «Sin habitación».`)) return;
            void run(() => backend.sendMessage({ type: "config/area_registry/delete", area_id: editing.area_id }), "Habitación borrada").then((ok) => ok && setEditing(null));
          }}
        />
      )}
    </>
  );
}

function RoomEditor({ area, busy, onClose, onRename, onDelete }: { area: AreaEntry; busy: boolean; onClose: () => void; onRename: (name: string) => void; onDelete: () => void }) {
  const [name, setName] = useState(area.name);
  const valid = name.trim() && name.trim() !== area.name;
  return (
    <Sheet title="Habitación" onClose={onClose}
      left={<button type="button" className="nav-btn" onClick={onClose}>Cancelar</button>}
      right={<button type="button" className="nav-btn nav-btn--end nav-btn--bold" disabled={!valid || busy} onClick={() => onRename(name.trim())}>Guardar</button>}>
      <div className="list glass">
        <label className="field">
          <span>Nombre</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
      </div>
      <button type="button" className="btn btn--danger" disabled={busy} onClick={onDelete}>
        <TrashIcon width={16} height={16} /> Borrar habitación
      </button>
    </Sheet>
  );
}
