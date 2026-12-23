import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { HassEntities } from "home-assistant-js-websocket";
import { createDemoBackend } from "./backend/demo";
import { connectHomeAssistant } from "./backend/homeAssistant";
import { EMPTY_REGISTRY, type Backend, type Registry } from "./backend/types";
import { buildRooms, isOn } from "./model";
import { clearSettings, loadSettings, saveSettings, type Settings } from "./settings";
import { ClimateCard } from "./components/ClimateCard";
import { SettingsSheet } from "./components/SettingsSheet";
import { SwitchTile } from "./components/SwitchTile";
import { GearIcon } from "./components/icons";

type Status = "connecting" | "ready" | "error";

export default function App() {
  const [config, setConfig] = useState<Settings | null>(() => loadSettings());
  const [backend, setBackend] = useState<Backend | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [entities, setEntities] = useState<HassEntities | null>(null);
  const [registry, setRegistry] = useState<Registry>(EMPTY_REGISTRY);
  const [roomFilter, setRoomFilter] = useState<string>("all");
  const [showSettings, setShowSettings] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  // (Re)conecta cada vez que cambia la configuración.
  useEffect(() => {
    let cancelled = false;
    let be: Backend | undefined;
    const cleanups: Array<() => void> = [];

    setStatus("connecting");
    setError(null);
    setEntities(null);
    setRegistry(EMPTY_REGISTRY);
    setBackend(null);

    (async () => {
      try {
        be = config ? await connectHomeAssistant(config.url, config.token) : createDemoBackend();
        if (cancelled) {
          be.close();
          return;
        }
        setBackend(be);
        setOnline(true);
        cleanups.push(be.subscribeEntities(setEntities));
        cleanups.push(be.onConnectionChange(setOnline));
        be.fetchRegistry()
          .then((r) => !cancelled && setRegistry(r))
          .catch(() => {
            /* Sin permisos de registro: todo cae en "Sin habitación". */
          });
        setStatus("ready");
      } catch (e) {
        if (cancelled) return;
        setStatus("error");
        setError(e instanceof Error ? e.message : String(e));
      }
    })();

    return () => {
      cancelled = true;
      cleanups.forEach((fn) => fn());
      be?.close();
    };
  }, [config]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  const call = useCallback(
    (domain: string, service: string, data: Record<string, unknown>) => {
      if (!backend) return;
      backend.callService(domain, service, data).catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String(e.message) : String(e);
        showToast(`No se pudo completar la acción: ${msg}`);
      });
    },
    [backend, showToast],
  );

  const toggle = useCallback(
    (entityId: string, on: boolean) => call("homeassistant", on ? "turn_on" : "turn_off", { entity_id: entityId }),
    [call],
  );

  const rooms = useMemo(() => (entities ? buildRooms(entities, registry) : []), [entities, registry]);
  const visibleRooms = roomFilter === "all" ? rooms : rooms.filter((r) => r.id === roomFilter);
  const onCount = rooms.flatMap((r) => r.items).filter((i) => isOn(i.entity)).length;

  useEffect(() => {
    if (roomFilter !== "all" && rooms.length > 0 && !rooms.some((r) => r.id === roomFilter)) setRoomFilter("all");
  }, [rooms, roomFilter]);

  const saveConfig = (s: Settings) => {
    saveSettings(s);
    setConfig(s);
    setShowSettings(false);
  };
  const useDemo = () => {
    clearSettings();
    setConfig(null);
    setShowSettings(false);
  };

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <h1>Casa</h1>
          <p className="subtitle">
            {status === "ready" && entities
              ? onCount === 0
                ? "Todo apagado"
                : `${onCount} ${onCount === 1 ? "dispositivo encendido" : "dispositivos encendidos"}`
              : status === "error"
                ? "Sin conexión"
                : "Conectando…"}
          </p>
        </div>
        <button type="button" className="icon-btn" aria-label="Configuración" onClick={() => setShowSettings(true)}>
          <GearIcon />
        </button>
      </header>

      {backend?.kind === "demo" && (
        <button type="button" className="banner" onClick={() => setShowSettings(true)}>
          Modo demo: los cambios no llegan a tus dispositivos. Toca aquí para conectar Home Assistant.
        </button>
      )}
      {backend?.kind === "ha" && !online && <div className="banner banner--warn">Reconectando con Home Assistant…</div>}

      {status === "error" && (
        <div className="empty">
          <p>{error}</p>
          <div className="empty__actions">
            <button type="button" className="btn btn--primary" onClick={() => setConfig(loadSettings())}>
              Reintentar
            </button>
            <button type="button" className="btn" onClick={() => setShowSettings(true)}>
              Revisar conexión
            </button>
          </div>
        </div>
      )}

      {status === "connecting" && <div className="empty">Conectando…</div>}

      {status === "ready" && entities && (
        <>
          {rooms.length > 1 && (
            <nav className="rooms-nav" aria-label="Habitaciones">
              {[{ id: "all", name: "Todo" }, ...rooms].map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`chip ${roomFilter === r.id ? "chip--on" : ""}`}
                  aria-pressed={roomFilter === r.id}
                  onClick={() => setRoomFilter(r.id)}
                >
                  {r.name}
                </button>
              ))}
            </nav>
          )}

          {rooms.length === 0 && (
            <div className="empty">
              No hay dispositivos todavía. Añade las integraciones de Tuya y Gree en Home Assistant.
            </div>
          )}

          {visibleRooms.map((room) => (
            <section key={room.id} className="room">
              <h2 className="room__title">{room.name}</h2>
              <div className="grid">
                {room.items.map((item) =>
                  item.kind === "climate" ? (
                    <ClimateCard key={item.entity.entity_id} item={item} call={call} />
                  ) : (
                    <SwitchTile key={item.entity.entity_id} item={item} onToggle={toggle} />
                  ),
                )}
              </div>
            </section>
          ))}
        </>
      )}

      {showSettings && (
        <SettingsSheet current={config} onSave={saveConfig} onUseDemo={useDemo} onClose={() => setShowSettings(false)} />
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
