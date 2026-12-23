import type { NotificationsApi } from "../../ha/useNotifications";
import { BellIcon, CloseIcon } from "../icons";
import { Sheet } from "../ui";
import { errorText } from "./common";

/** Los avisos de Home Assistant vienen en Markdown: se muestran como texto plano legible. */
const plain = (markdown: string) =>
  markdown
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`#>]/g, "")
    .trim();

interface Props {
  notifications: NotificationsApi;
  notify: (message: string, kind?: "ok" | "error") => void;
  onClose: () => void;
}

export function NotificationsSheet({ notifications, notify, onClose }: Props) {
  const { list } = notifications;
  const run = (p: Promise<void> | undefined) => p?.catch((e) => notify(`No se pudo descartar: ${errorText(e)}`));

  return (
    <Sheet tall title="Notificaciones" onClose={onClose}
      left={list.length > 1 ? <button type="button" className="nav-btn" onClick={() => run(notifications.dismissAll())}>Borrar todas</button> : undefined}
      right={<button type="button" className="nav-btn nav-btn--end" onClick={onClose}>Listo</button>}>
      {list.length === 0 ? (
        <div className="empty-state">
          <BellIcon width={40} height={40} />
          <p>Sin notificaciones</p>
          <span>Aquí aparecen los avisos de Home Assistant: dispositivos nuevos, errores y actualizaciones.</span>
        </div>
      ) : (
        list.map((n) => (
          <article key={n.notification_id} className="notice glass">
            <header>
              <b>{n.title ? plain(n.title) : "Aviso de Home Assistant"}</b>
              <button type="button" className="icon-btn icon-btn--small" aria-label="Descartar" onClick={() => run(notifications.dismiss(n.notification_id))}>
                <CloseIcon width={16} height={16} />
              </button>
            </header>
            <p>{plain(n.message)}</p>
            <time dateTime={n.created_at}>{new Date(n.created_at).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" })}</time>
          </article>
        ))
      )}
    </Sheet>
  );
}
