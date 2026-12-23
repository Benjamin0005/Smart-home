import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CheckIcon, PersonIcon, PlusIcon, TrashIcon } from "../icons";
import { Row, Sheet } from "../ui";
import { attempt, errorText, type SettingsProps } from "./common";

interface Person {
  id: string;
  name: string;
  user_id?: string | null;
  device_trackers?: string[];
}

const where = (state?: string) =>
  state === "home" ? "En casa" : state === "not_home" ? "Fuera de casa" : !state || state === "unknown" ? "Ubicación desconocida" : state;

/** Personas: crear, renombrar, borrar y elegir el teléfono que informa su ubicación. */
export function PeopleSheet({ backend, entities, notify, onClose }: SettingsProps) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<Person | null>(null);

  const load = useCallback(() => {
    backend
      .sendMessage<{ storage: Person[]; config: Person[] }>({ type: "person/list" })
      .then((r) => setPeople([...r.storage, ...r.config]))
      .catch((e) => setError(errorText(e)));
  }, [backend]);
  useEffect(load, [load]);

  const personEntity = (p: Person) => Object.values(entities).find((e) => e.entity_id.startsWith("person.") && e.attributes.id === p.id);
  const trackers = Object.values(entities).filter((e) => e.entity_id.startsWith("device_tracker."));

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    if (await attempt(() => backend.sendMessage({ type: "person/create", name: n, device_trackers: [] }), notify, `«${n}» agregada`)) {
      setName("");
      load();
    }
  };

  return (
    <>
      <Sheet tall title="Personas" onClose={onClose} right={<button type="button" className="nav-btn nav-btn--end" onClick={onClose}>Listo</button>}>
        {error && <p className="form-error">No se pudieron cargar las personas: {error}</p>}
        <form className="todo-add glass" onSubmit={create}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Agregar persona…" aria-label="Nombre de la persona" />
          <button type="submit" className="add-btn" aria-label="Agregar persona" disabled={!name.trim()}>
            <PlusIcon width={18} height={18} />
          </button>
        </form>
        <div className="list glass">
          {people === null && !error && <Row title="Cargando…" />}
          {people?.map((p) => {
            const ent = personEntity(p);
            return (
              <Row key={p.id} icon={<PersonIcon width={18} height={18} />} tone={ent?.state === "home" ? "green" : "gray"} title={p.name}
                detail={`${where(ent?.state)}${p.user_id ? " · tiene cuenta" : ""}`} onClick={() => setEditing(p)} />
            );
          })}
        </div>
        <p className="hint">
          Para saber si alguien está en casa, instala la app Home Assistant en su teléfono y elige ese teléfono en su
          persona.
        </p>
      </Sheet>

      {editing && (
        <PersonEditor key={editing.id} person={editing} trackers={trackers.map((t) => ({ id: t.entity_id, name: String(t.attributes.friendly_name ?? t.entity_id) }))}
          onClose={() => setEditing(null)}
          onSave={async (n, ids) => {
            if (await attempt(() => backend.sendMessage({ type: "person/update", person_id: editing.id, name: n, device_trackers: ids }), notify, "Persona actualizada")) {
              setEditing(null);
              load();
            }
          }}
          onDelete={async () => {
            if (!window.confirm(`¿Borrar a «${editing.name}»?`)) return;
            if (await attempt(() => backend.sendMessage({ type: "person/delete", person_id: editing.id }), notify, "Persona borrada")) {
              setEditing(null);
              load();
            }
          }} />
      )}
    </>
  );
}

function PersonEditor({ person, trackers, onClose, onSave, onDelete }: {
  person: Person;
  trackers: { id: string; name: string }[];
  onClose: () => void;
  onSave: (name: string, trackers: string[]) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(person.name);
  const [selected, setSelected] = useState<string[]>(person.device_trackers ?? []);
  return (
    <Sheet title="Persona" onClose={onClose}
      left={<button type="button" className="nav-btn" onClick={onClose}>Cancelar</button>}
      right={<button type="button" className="nav-btn nav-btn--end nav-btn--bold" disabled={!name.trim()} onClick={() => onSave(name.trim(), selected)}>Guardar</button>}>
      <div className="list glass">
        <label className="field">
          <span>Nombre</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
      </div>
      <h3 className="section-title">Teléfono que informa su ubicación</h3>
      <div className="list glass">
        {trackers.length === 0 && <Row title="No hay teléfonos" detail="Instala la app Home Assistant en el teléfono para que aparezca aquí" />}
        {trackers.map((t) => {
          const on = selected.includes(t.id);
          return (
            <Row key={t.id} title={t.name} onClick={() => setSelected(on ? selected.filter((x) => x !== t.id) : [...selected, t.id])}
              trailing={<span className={`check ${on ? "check--on" : ""}`}>{on && <CheckIcon width={14} height={14} strokeWidth={3} />}</span>} />
          );
        })}
      </div>
      <button type="button" className="btn btn--danger" onClick={onDelete}>
        <TrashIcon width={16} height={16} /> Borrar persona
      </button>
    </Sheet>
  );
}
