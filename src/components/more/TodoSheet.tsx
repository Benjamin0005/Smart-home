import { useEffect, useState, type FormEvent } from "react";
import { CheckIcon, ExternalIcon, ListIcon, PlusIcon, TrashIcon } from "../icons";
import { Segmented, Sheet } from "../ui";
import { errorText, type SectionProps } from "./common";

interface TodoItem {
  uid: string;
  summary: string;
  status: "needs_action" | "completed";
  due?: string;
  description?: string;
}

/** Listas de tareas de Home Assistant (por ejemplo, la lista de compras). */
export function TodoSheet({ backend, entities, haUrl, notify, onClose }: SectionProps) {
  const lists = Object.values(entities).filter((e) => e.entity_id.startsWith("todo."));
  const [listId, setListId] = useState(lists[0]?.entity_id ?? "");
  const [items, setItems] = useState<TodoItem[] | null>(null);
  const [text, setText] = useState("");

  useEffect(() => {
    if (!listId) return;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    setItems(null);
    backend
      .subscribeMessage<{ items: TodoItem[] }>((m) => !cancelled && setItems(m.items), { type: "todo/item/subscribe", entity_id: listId })
      .then((u) => (cancelled ? u() : (unsubscribe = u)))
      .catch(() =>
        backend
          .sendMessage<{ items: TodoItem[] }>({ type: "todo/item/list", entity_id: listId })
          .then((m) => !cancelled && setItems(m.items))
          .catch((e) => notify(`No se pudo cargar la lista: ${errorText(e)}`)),
      );
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [backend, listId, notify]);

  const call = (service: string, data: Record<string, unknown>) =>
    backend.callService("todo", service, { entity_id: listId, ...data }).catch((e) => notify(`No se pudo actualizar la lista: ${errorText(e)}`));

  const add = (e: FormEvent) => {
    e.preventDefault();
    const summary = text.trim();
    if (!summary) return;
    setText("");
    void call("add_item", { item: summary });
  };

  const pending = (items ?? []).filter((i) => i.status === "needs_action");
  const done = (items ?? []).filter((i) => i.status === "completed");

  const renderItem = (i: TodoItem) => {
    const completed = i.status === "completed";
    return (
      <div key={i.uid} className={`todo ${completed ? "todo--done" : ""}`}>
        <button type="button" className={`check ${completed ? "check--on" : ""}`} aria-label={completed ? `Marcar «${i.summary}» como pendiente` : `Completar «${i.summary}»`}
          onClick={() => call("update_item", { item: i.uid, status: completed ? "needs_action" : "completed" })}>
          {completed && <CheckIcon width={14} height={14} strokeWidth={3} />}
        </button>
        <span className="todo__text">
          {i.summary}
          {i.due && <small>{new Date(i.due).toLocaleDateString("es")}</small>}
        </span>
        <button type="button" className="todo__delete" aria-label={`Borrar «${i.summary}»`} onClick={() => call("remove_item", { item: [i.uid] })}>
          <TrashIcon width={16} height={16} />
        </button>
      </div>
    );
  };

  return (
    <Sheet tall title="Listas de tareas" onClose={onClose} right={<button type="button" className="nav-btn nav-btn--end" onClick={onClose}>Listo</button>}>
      {lists.length === 0 ? (
        <div className="empty-state">
          <ListIcon width={40} height={40} />
          <p>No tienes listas</p>
          <span>Crea una en Home Assistant: Ajustes → Dispositivos y servicios → Agregar integración → «Lista de tareas local».</span>
          {haUrl && (
            <a className="btn" href={`${haUrl}/config/integrations/dashboard`} target="_blank" rel="noreferrer">
              <ExternalIcon width={16} height={16} /> Abrir Home Assistant
            </a>
          )}
        </div>
      ) : (
        <>
          {lists.length > 1 && (
            <Segmented label="Lista" value={listId} onChange={setListId}
              options={lists.map((l) => ({ value: l.entity_id, label: String(l.attributes.friendly_name ?? l.entity_id) }))} />
          )}
          <form className="todo-add glass" onSubmit={add}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Agregar tarea…" aria-label="Nueva tarea" enterKeyHint="done" />
            <button type="submit" className="add-btn" aria-label="Agregar" disabled={!text.trim()}>
              <PlusIcon width={18} height={18} />
            </button>
          </form>

          {items === null && <p className="hint">Cargando…</p>}
          {items && pending.length === 0 && done.length === 0 && <p className="hint">La lista está vacía.</p>}
          {pending.length > 0 && <div className="list glass">{pending.map(renderItem)}</div>}
          {done.length > 0 && (
            <>
              <div className="section-row">
                <h3 className="section-title">Completadas ({done.length})</h3>
                <button type="button" className="link-btn" onClick={() => call("remove_completed_items", {})}>Borrar completadas</button>
              </div>
              <div className="list glass">{done.map(renderItem)}</div>
            </>
          )}
        </>
      )}
    </Sheet>
  );
}
