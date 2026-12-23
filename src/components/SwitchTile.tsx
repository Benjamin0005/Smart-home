import type { SwitchItem } from "../model";
import { domainOf, isOn, isUnavailable } from "../model";
import { PlugIcon, TvIcon } from "./icons";

interface Props {
  item: SwitchItem;
  onToggle: (entityId: string, on: boolean) => void;
}

export function SwitchTile({ item, onToggle }: Props) {
  const on = isOn(item.entity);
  const offline = isUnavailable(item.entity);
  const Icon = domainOf(item.entity.entity_id) === "media_player" ? TvIcon : PlugIcon;

  return (
    <button
      type="button"
      className={`tile ${on ? "tile--on" : ""}`}
      disabled={offline}
      aria-pressed={on}
      onClick={() => onToggle(item.entity.entity_id, !on)}
    >
      <span className="tile__icon">
        <Icon />
      </span>
      <span className="tile__name">{item.name}</span>
      <span className="tile__state">{offline ? "Sin conexión" : on ? "Encendido" : "Apagado"}</span>
    </button>
  );
}
