import type { SwitchItem } from "../model";
import { domainOf, isOn, isUnavailable } from "../model";
import { formatRemaining } from "../automations/casa";
import type { CountdownItem } from "../automations/useAutomations";
import { ClockIcon, PlugIcon, TimerIcon, TvIcon } from "./icons";
import { useNow } from "./ui";

interface Props {
  item: SwitchItem;
  countdown?: CountdownItem;
  scheduleCount: number;
  onToggle: (entityId: string, on: boolean) => void;
  onOpen: (entityId: string) => void;
}

export function SwitchTile({ item, countdown, scheduleCount, onToggle, onOpen }: Props) {
  const on = isOn(item.entity);
  const offline = isUnavailable(item.entity);
  const Icon = domainOf(item.entity.entity_id) === "media_player" ? TvIcon : PlugIcon;
  const now = useNow(1000, Boolean(countdown));

  const state = offline
    ? "Sin conexión"
    : countdown
      ? `${countdown.meta.action === "on" ? "Se enciende" : "Se apaga"} en ${formatRemaining(new Date(countdown.meta.at).getTime() - now)}`
      : on
        ? "Encendido"
        : "Apagado";

  return (
    <div className={`tile glass ${on ? "tile--on" : ""}`}>
      <button
        type="button"
        className="tile__main"
        disabled={offline}
        aria-pressed={on}
        aria-label={`${item.name}: ${state}. Tocar para ${on ? "apagar" : "encender"}`}
        onClick={() => onToggle(item.entity.entity_id, !on)}
      >
        <span className="tile__icon">
          <Icon />
        </span>
        <span className="tile__name">{item.name}</span>
        <span className={`tile__state ${countdown ? "tile__state--timer" : ""}`}>
          {countdown && <TimerIcon width={13} height={13} />}
          {state}
          {!countdown && scheduleCount > 0 && <ClockIcon width={13} height={13} aria-label="Tiene horarios" />}
        </span>
      </button>
      <button
        type="button"
        className="tile__more"
        aria-label={`Cuenta atrás y horarios de ${item.name}`}
        onClick={() => onOpen(item.entity.entity_id)}
      >
        <TimerIcon width={18} height={18} />
      </button>
    </div>
  );
}
