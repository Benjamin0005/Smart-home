import { useLayoutEffect, useRef, useState } from "react";
import type { HassEntity } from "home-assistant-js-websocket";
import { HomeIcon, MapIcon, MinusIcon, PersonIcon, PlusIcon } from "../icons";
import { Row, Sheet } from "../ui";
import type { SectionProps } from "./common";

const TILE = 256;

/** Coordenadas → píxeles del mapa mundial (proyección Web Mercator, la de OpenStreetMap). */
function project(lat: number, lon: number, zoom: number) {
  const n = TILE * 2 ** zoom;
  const rad = (lat * Math.PI) / 180;
  return {
    x: ((lon + 180) / 360) * n,
    y: ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n,
  };
}

const where = (e: HassEntity, zones: Map<string, string>) => {
  if (e.state === "home") return "En casa";
  if (e.state === "not_home") return "Fuera de casa";
  if (e.state === "unknown" || e.state === "unavailable") return "Ubicación desconocida";
  return zones.get(e.state) ?? e.state;
};

/** Mapa: la casa y dónde están las personas. */
export function MapSheet({ entities, onClose }: SectionProps) {
  const [showMap, setShowMap] = useState(false);
  const all = Object.values(entities);
  const home = entities["zone.home"];
  const zones = new Map(all.filter((e) => e.entity_id.startsWith("zone.")).map((e) => [String(e.attributes.friendly_name), String(e.attributes.friendly_name)]));
  const people = all.filter((e) => e.entity_id.startsWith("person."));
  const located = [...people, ...all.filter((e) => e.entity_id.startsWith("device_tracker."))].filter(
    (e) => typeof e.attributes.latitude === "number" && typeof e.attributes.longitude === "number",
  );

  return (
    <Sheet tall title="Mapa" onClose={onClose} right={<button type="button" className="nav-btn nav-btn--end" onClick={onClose}>Listo</button>}>
      {home && typeof home.attributes.latitude === "number" ? (
        showMap ? (
          <SlippyMap lat={Number(home.attributes.latitude)} lon={Number(home.attributes.longitude)} radius={Number(home.attributes.radius ?? 100)} markers={located} />
        ) : (
          <div className="map-consent glass">
            <MapIcon width={36} height={36} />
            <p>
              El mapa se descarga de <b>OpenStreetMap</b>, un servicio externo: recibirá tu dirección IP y la zona que
              estés mirando. Nada más sale de tu casa.
            </p>
            <button type="button" className="btn btn--primary" onClick={() => setShowMap(true)}>Mostrar mapa</button>
          </div>
        )
      ) : (
        <p className="hint">Home Assistant no tiene la ubicación de la casa configurada.</p>
      )}

      <h3 className="section-title">Personas</h3>
      <div className="list glass">
        {people.length === 0 && <Row title="Sin personas" detail="Agrégalas en Home Assistant → Ajustes → Personas" />}
        {people.map((p) => (
          <Row key={p.entity_id} icon={<PersonIcon width={18} height={18} />} tone={p.state === "home" ? "green" : "gray"}
            title={String(p.attributes.friendly_name ?? p.entity_id)} detail={where(p, zones)} />
        ))}
      </div>
      {people.some((p) => p.state === "unknown") && (
        <p className="hint">
          Para que la ubicación funcione, instala la app <b>Home Assistant</b> en el iPhone, inicia sesión en tu casa y
          permite el acceso a la ubicación. Luego asígnala a tu persona en Ajustes → Personas.
        </p>
      )}
    </Sheet>
  );
}

function SlippyMap({ lat, lon, radius, markers }: { lat: number; lon: number; radius: number; markers: HassEntity[] }) {
  const [zoom, setZoom] = useState(16);
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(340);
  const height = 300;

  useLayoutEffect(() => {
    if (ref.current) setWidth(ref.current.clientWidth);
  }, []);

  const center = project(lat, lon, zoom);
  const left = center.x - width / 2;
  const top = center.y - height / 2;
  const tiles: { x: number; y: number }[] = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + width) / TILE); tx++)
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + height) / TILE); ty++) tiles.push({ x: tx, y: ty });
  const metersPerPx = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
  const radiusPx = radius / metersPerPx;

  return (
    <div className="map glass" ref={ref} style={{ height }}>
      {tiles.map((t) => (
        <img key={`${zoom}/${t.x}/${t.y}`} className="map__tile" alt="" draggable={false}
          src={`https://tile.openstreetmap.org/${zoom}/${t.x}/${t.y}.png`}
          style={{ left: t.x * TILE - left, top: t.y * TILE - top }} referrerPolicy="no-referrer-when-downgrade" />
      ))}
      <div className="map__zone" style={{ left: width / 2 - radiusPx, top: height / 2 - radiusPx, width: radiusPx * 2, height: radiusPx * 2 }} />
      <div className="map__home" style={{ left: width / 2, top: height / 2 }} aria-label="Casa"><HomeIcon width={16} height={16} /></div>
      {markers.map((m) => {
        const p = project(Number(m.attributes.latitude), Number(m.attributes.longitude), zoom);
        const name = String(m.attributes.friendly_name ?? m.entity_id);
        return (
          <div key={m.entity_id} className="map__person" style={{ left: p.x - left, top: p.y - top }} title={name}>
            {name.charAt(0).toUpperCase()}
          </div>
        );
      })}
      <div className="map__zoom">
        <button type="button" className="icon-btn glass" aria-label="Acercar" disabled={zoom >= 19} onClick={() => setZoom(zoom + 1)}><PlusIcon width={18} height={18} /></button>
        <button type="button" className="icon-btn glass" aria-label="Alejar" disabled={zoom <= 3} onClick={() => setZoom(zoom - 1)}><MinusIcon width={18} height={18} /></button>
      </div>
      <a className="map__credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
    </div>
  );
}
