import { useEffect, useState } from "react";
import type { HassEntity } from "home-assistant-js-websocket";
import { BackIcon, FolderIcon, MediaIcon, MuteIcon, NextIcon, PauseIcon, PlayIcon, PowerIcon, PrevIcon, TvIcon, VolumeIcon } from "../icons";
import { Row, Segmented, Sheet } from "../ui";
import { absoluteUrl, errorText, type SectionProps } from "./common";

interface BrowseNode {
  title: string;
  media_content_id: string;
  media_content_type: string;
  can_play: boolean;
  can_expand: boolean;
  thumbnail?: string | null;
  children?: BrowseNode[];
}

const STATE: Record<string, string> = {
  playing: "Reproduciendo",
  paused: "En pausa",
  idle: "Encendido",
  on: "Encendido",
  off: "Apagado",
  standby: "En reposo",
  unavailable: "Sin conexión",
};

/** Medios: controlar reproductores (TV, parlantes) y explorar música, radio y videos. */
export function MediaSheet({ backend, entities, haUrl, notify, onClose }: SectionProps) {
  const players = Object.values(entities).filter((e) => e.entity_id.startsWith("media_player."));
  const [target, setTarget] = useState(players[0]?.entity_id ?? "");
  const [stack, setStack] = useState<{ id?: string; title: string }[]>([{ title: "Medios" }]);
  const [node, setNode] = useState<BrowseNode | null>(null);
  const [browseError, setBrowseError] = useState<string | null>(null);
  const current = stack[stack.length - 1];

  useEffect(() => {
    let cancelled = false;
    setNode(null);
    setBrowseError(null);
    backend
      .sendMessage<BrowseNode>({ type: "media_source/browse_media", ...(current.id ? { media_content_id: current.id } : {}) })
      .then((n) => !cancelled && setNode(n))
      .catch((e) => !cancelled && setBrowseError(errorText(e)));
    return () => {
      cancelled = true;
    };
  }, [backend, current.id]);

  const call = (service: string, entityId: string, data: Record<string, unknown> = {}) =>
    backend.callService("media_player", service, { entity_id: entityId, ...data }).catch((e) => notify(`El reproductor no respondió: ${errorText(e)}`));

  const play = (item: BrowseNode) => {
    if (!target) return notify("No hay un reproductor donde reproducir");
    void call("play_media", target, { media_content_id: item.media_content_id, media_content_type: item.media_content_type });
    notify(`Reproduciendo «${item.title}»`, "ok");
  };

  return (
    <Sheet tall title="Medios" onClose={onClose} right={<button type="button" className="nav-btn nav-btn--end" onClick={onClose}>Listo</button>}>
      <h3 className="section-title">Reproductores</h3>
      {players.length === 0 && <p className="hint">No hay televisores ni parlantes conectados a Home Assistant.</p>}
      {players.map((p) => (
        <PlayerCard key={p.entity_id} player={p} haUrl={haUrl} call={call} />
      ))}

      <h3 className="section-title">Explorar</h3>
      {players.length > 1 && (
        <Segmented label="Reproducir en" value={target} onChange={setTarget}
          options={players.map((p) => ({ value: p.entity_id, label: String(p.attributes.friendly_name ?? p.entity_id) }))} />
      )}
      <div className="list glass">
        {stack.length > 1 && (
          <Row icon={<BackIcon width={18} height={18} />} tone="gray" title={`Volver a ${stack[stack.length - 2].title}`}
            onClick={() => setStack(stack.slice(0, -1))} />
        )}
        {browseError && <Row title="No se pudo explorar" detail={browseError} />}
        {!browseError && !node && <Row title="Cargando…" />}
        {node?.children?.length === 0 && <Row title="Carpeta vacía" />}
        {node?.children?.map((c) => {
          const thumb = absoluteUrl(c.thumbnail, haUrl);
          return (
            <Row
              key={c.media_content_id}
              icon={thumb ? <img className="row__thumb" src={thumb} alt="" /> : c.can_expand ? <FolderIcon width={18} height={18} /> : <PlayIcon width={18} height={18} />}
              tone={thumb ? undefined : c.can_expand ? "blue" : "purple"}
              title={c.title}
              detail={c.can_play && !c.can_expand ? (target ? "Tocar para reproducir" : "Sin reproductor") : undefined}
              onClick={() => (c.can_expand ? setStack([...stack, { id: c.media_content_id, title: c.title }]) : c.can_play ? play(c) : undefined)}
            />
          );
        })}
      </div>
    </Sheet>
  );
}

function PlayerCard({ player, haUrl, call }: { player: HassEntity; haUrl: string | null; call: (service: string, entityId: string, data?: Record<string, unknown>) => void }) {
  const a = player.attributes;
  const id = player.entity_id;
  const on = !["off", "standby", "unavailable", "unknown"].includes(player.state);
  const art = absoluteUrl(a.entity_picture as string | undefined, haUrl);
  const volume = typeof a.volume_level === "number" ? a.volume_level : null;
  const [vol, setVol] = useState(volume ?? 0);
  useEffect(() => setVol(volume ?? 0), [volume]);

  return (
    <section className="player glass">
      <div className="player__top">
        <div className="player__art">{art ? <img src={art} alt="" /> : <TvIcon width={28} height={28} />}</div>
        <div className="player__info">
          <b>{String(a.friendly_name ?? id)}</b>
          <span>{STATE[player.state] ?? player.state}</span>
          {a.media_title && <span className="player__title">{String(a.media_title)}{a.media_artist ? ` · ${String(a.media_artist)}` : ""}</span>}
          {!a.media_title && a.app_name && <span className="player__title">{String(a.app_name)}</span>}
        </div>
        <button type="button" className={`power ${on ? "power--on" : ""}`} aria-label={on ? "Apagar" : "Encender"} aria-pressed={on}
          disabled={player.state === "unavailable"} onClick={() => call(on ? "turn_off" : "turn_on", id)}>
          <PowerIcon />
        </button>
      </div>
      {on && (
        <>
          <div className="player__controls">
            <button type="button" className="round-btn" aria-label="Anterior" onClick={() => call("media_previous_track", id)}><PrevIcon width={20} height={20} /></button>
            <button type="button" className="round-btn round-btn--big" aria-label={player.state === "playing" ? "Pausar" : "Reproducir"} onClick={() => call("media_play_pause", id)}>
              {player.state === "playing" ? <PauseIcon width={24} height={24} /> : <PlayIcon width={24} height={24} />}
            </button>
            <button type="button" className="round-btn" aria-label="Siguiente" onClick={() => call("media_next_track", id)}><NextIcon width={20} height={20} /></button>
          </div>
          {volume !== null && (
            <div className="player__volume">
              <button type="button" className="icon-btn icon-btn--small" aria-label={a.is_volume_muted ? "Activar sonido" : "Silenciar"}
                onClick={() => call("volume_mute", id, { is_volume_muted: !a.is_volume_muted })}>
                {a.is_volume_muted ? <MuteIcon width={18} height={18} /> : <VolumeIcon width={18} height={18} />}
              </button>
              <input type="range" min={0} max={1} step={0.02} value={vol} aria-label="Volumen"
                onChange={(e) => setVol(Number(e.target.value))}
                onPointerUp={() => call("volume_set", id, { volume_level: vol })}
                onKeyUp={() => call("volume_set", id, { volume_level: vol })} />
            </div>
          )}
        </>
      )}
      {!on && <span className="hint"><MediaIcon width={14} height={14} /> Enciéndelo para controlar la reproducción.</span>}
    </section>
  );
}
