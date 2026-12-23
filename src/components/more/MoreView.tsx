import { useState } from "react";
import type { NotificationsApi } from "../../ha/useNotifications";
import { ActivityIcon, BellIcon, BoltIcon, ChartIcon, ExternalIcon, GearIcon, ListIcon, MapIcon, MediaIcon } from "../icons";
import { Row } from "../ui";
import { ActivitySheet } from "./ActivitySheet";
import { EnergySheet } from "./EnergySheet";
import { HistorySheet } from "./HistorySheet";
import { MapSheet } from "./MapSheet";
import { MediaSheet } from "./MediaSheet";
import { NotificationsSheet } from "./NotificationsSheet";
import { TodoSheet } from "./TodoSheet";
import type { SectionProps } from "./common";

type Section = "activity" | "history" | "todo" | "notifications" | "map" | "energy" | "media";

interface Props extends Omit<SectionProps, "onClose"> {
  notifications: NotificationsApi;
}

/** Pestaña «Más»: el resto de las secciones de Home Assistant, dentro de Casa. */
export function MoreView(props: Props) {
  const [section, setSection] = useState<Section | null>(null);
  const { entities, notifications, haUrl } = props;
  const close = () => setSection(null);
  const sectionProps: SectionProps = { ...props, onClose: close };

  const pendingTodos = Object.values(entities)
    .filter((e) => e.entity_id.startsWith("todo."))
    .reduce((sum, e) => sum + (Number(e.state) || 0), 0);
  const players = Object.values(entities).filter((e) => e.entity_id.startsWith("media_player."));
  const playing = players.filter((p) => p.state === "playing").length;
  const people = Object.values(entities).filter((e) => e.entity_id.startsWith("person."));
  const home = people.filter((p) => p.state === "home").length;
  const badge = (n: number) => (n > 0 ? <span className="badge badge--accent">{n}</span> : undefined);

  return (
    <>
      <header className="topbar">
        <div>
          <h1>Más</h1>
          <p className="subtitle">Todo lo demás de tu casa</p>
        </div>
      </header>

      <div className="list glass">
        <Row icon={<BellIcon width={18} height={18} />} tone="red" title="Notificaciones"
          detail={notifications.list.length ? `${notifications.list.length} sin leer` : "Sin avisos"}
          trailing={badge(notifications.list.length)} onClick={() => setSection("notifications")} />
        <Row icon={<ListIcon width={18} height={18} />} tone="orange" title="Listas de tareas"
          detail={pendingTodos ? `${pendingTodos} pendientes` : "Todo listo"} trailing={badge(pendingTodos)} onClick={() => setSection("todo")} />
      </div>

      <div className="list glass">
        <Row icon={<ActivityIcon width={18} height={18} />} tone="blue" title="Actividad" detail="Qué se encendió, cuándo y quién" onClick={() => setSection("activity")} />
        <Row icon={<ChartIcon width={18} height={18} />} tone="purple" title="Historial" detail="Tiempo encendido y temperatura del aire" onClick={() => setSection("history")} />
        <Row icon={<BoltIcon width={18} height={18} />} tone="yellow" title="Energía" detail="Consumo de tus aparatos" onClick={() => setSection("energy")} />
      </div>

      <div className="list glass">
        <Row icon={<MapIcon width={18} height={18} />} tone="green" title="Mapa"
          detail={people.length ? `${home} de ${people.length} en casa` : "La casa y las personas"} onClick={() => setSection("map")} />
        <Row icon={<MediaIcon width={18} height={18} />} tone="purple" title="Medios"
          detail={playing ? `${playing} reproduciendo` : players.length ? `${players.length} reproductor${players.length > 1 ? "es" : ""}` : "Música, radio y video"}
          onClick={() => setSection("media")} />
      </div>

      {haUrl && (
        <div className="list glass">
          <Row icon={<GearIcon width={18} height={18} />} tone="gray" title="Configuración de Home Assistant"
            detail="Integraciones, áreas, usuarios y más"
            trailing={<ExternalIcon className="row__chevron" width={18} height={18} />}
            onClick={() => window.open(`${haUrl}/config/dashboard`, "_blank", "noopener")} />
        </div>
      )}

      {section === "activity" && <ActivitySheet {...sectionProps} />}
      {section === "history" && <HistorySheet {...sectionProps} />}
      {section === "todo" && <TodoSheet {...sectionProps} />}
      {section === "notifications" && <NotificationsSheet notifications={notifications} notify={props.notify} onClose={close} />}
      {section === "map" && <MapSheet {...sectionProps} />}
      {section === "energy" && <EnergySheet {...sectionProps} />}
      {section === "media" && <MediaSheet {...sectionProps} />}
    </>
  );
}
