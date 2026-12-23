import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { HassEntities } from "home-assistant-js-websocket";
import { createDemoBackend } from "./backend/demo";
import { connectHomeAssistant } from "./backend/homeAssistant";
import { EMPTY_REGISTRY, type Backend, type Registry } from "./backend/types";
import type { RuleMeta } from "./automations/casa";
import { useAutomations, type AutomationItem } from "./automations/useAutomations";
import { buildRooms, domainOf, isOn, type SwitchItem } from "./model";
import { clearSettings, loadSettings, saveSettings, type Settings } from "./settings";
import { AutomationEditor } from "./components/AutomationEditor";
import { AutomationsView, ExternalAutomationSheet, type DeviceOption } from "./components/AutomationsView";
import { ClimateCard } from "./components/ClimateCard";
import { DeviceSheet } from "./components/DeviceSheet";
import { SettingsSheet } from "./components/SettingsSheet";
import { SwitchTile } from "./components/SwitchTile";
import { GearIcon, HomeIcon, MoreIcon, SparkIcon } from "./components/icons";
import { SettingsView } from "./components/settings/SettingsView";
import { MoreView } from "./components/more/MoreView";
import { useNotifications } from "./ha/useNotifications";
import { CookieBanner, ConsentSheet } from "./components/CookieBanner";
import { PolicySheet } from "./components/PrivacyView";
import { usePrivacy } from "./privacy/usePrivacy";

type Status = "connecting" | "ready" | "error";
type Tab = "home" | "automations" | "more" | "settings";
const TABS: Tab[] = ["home", "automations", "more", "settings"];

const EMPTY_RULE: RuleMeta = { kind: "rule", name: "", triggers: [], actions: [] };

export default function App() {
  const privacy = usePrivacy();
  const [config, setConfig] = useState<Settings | null>(() => loadSettings());
  const [backend, setBackend] = useState<Backend | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [entities, setEntities] = useState<HassEntities | null>(null);
  const [registry, setRegistry] = useState<Registry>(EMPTY_REGISTRY);
  // Con consentimiento de Preferencias se abre donde lo dejaste.
  const [tab, setTab] = useState<Tab>(() => {
    const saved = privacy.initialPrefs.tab === "privacy" ? "settings" : privacy.initialPrefs.tab;
    return TABS.includes(saved as Tab) ? (saved as Tab) : "home";
  });
  const [roomFilter, setRoomFilter] = useState<string>(() => privacy.initialPrefs.room ?? "all");
  const [showConsent, setShowConsent] = useState(false);
  const [showPolicy, setShowPolicy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [deviceSheet, setDeviceSheet] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ rule: RuleMeta; item?: AutomationItem } | null>(null);
  const [external, setExternal] = useState<AutomationItem | null>(null);
  const [toast, setToast] = useState<{ text: string; kind: "ok" | "error" } | null>(null);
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

  const showToast = useCallback((msg: string, kind: "ok" | "error" = "error") => {
    setToast({ text: msg, kind });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  const errorText = (e: unknown) =>
    e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String(e.message) : String(e);

  const call = useCallback(
    (domain: string, service: string, data: Record<string, unknown>) => {
      if (!backend) return;
      if (domain === "climate") privacy.track("climate_change");
      backend.callService(domain, service, data).catch((e: unknown) => showToast(`No se pudo completar la acción: ${errorText(e)}`));
    },
    [backend, showToast, privacy.track],
  );

  const toggle = useCallback(
    (entityId: string, on: boolean) => {
      privacy.track("device_toggle");
      call("homeassistant", on ? "turn_on" : "turn_off", { entity_id: entityId });
    },
    [call, privacy.track],
  );

  const switchTab = (t: Tab) => {
    setTab(t);
    privacy.track(`tab_${t}`);
    privacy.rememberPrefs({ tab: t });
  };
  const pickRoom = (id: string) => {
    setRoomFilter(id);
    privacy.rememberPrefs({ room: id });
  };

  const rooms = useMemo(() => (entities ? buildRooms(entities, registry) : []), [entities, registry]);
  const allItems = useMemo(() => rooms.flatMap((r) => r.items), [rooms]);
  const visibleRooms = roomFilter === "all" ? rooms : rooms.filter((r) => r.id === roomFilter);
  const onCount = allItems.filter((i) => isOn(i.entity)).length;

  const nameOf = useCallback(
    (id: string) =>
      allItems.find((i) => i.entity.entity_id === id)?.name ?? String(entities?.[id]?.attributes.friendly_name ?? id),
    [allItems, entities],
  );
  const devices: DeviceOption[] = useMemo(
    () => allItems.map((i) => ({ id: i.entity.entity_id, name: i.name, domain: domainOf(i.entity.entity_id) })),
    [allItems],
  );
  const tempSources: DeviceOption[] = useMemo(() => {
    const climates = devices.filter((d) => d.domain === "climate");
    const others = Object.values(entities ?? {})
      .filter((e) => e.entity_id.startsWith("weather.") || (e.entity_id.startsWith("sensor.") && e.attributes.device_class === "temperature"))
      .map((e) => ({ id: e.entity_id, name: String(e.attributes.friendly_name ?? e.entity_id), domain: domainOf(e.entity_id) }));
    return [...climates, ...others];
  }, [devices, entities]);
  const hvacModes = useCallback((id: string) => (entities?.[id]?.attributes.hvac_modes as string[] | undefined) ?? [], [entities]);

  const reloadRegistry = useCallback(async () => {
    if (backend) setRegistry(await backend.fetchRegistry());
  }, [backend]);

  const auto = useAutomations(backend, entities, nameOf, privacy.track);
  const notifications = useNotifications(backend);

  useEffect(() => {
    if (roomFilter !== "all" && rooms.length > 0 && !rooms.some((r) => r.id === roomFilter)) setRoomFilter("all");
  }, [rooms, roomFilter]);

  const sheetItem = allItems.find((i): i is SwitchItem => i.kind === "switch" && i.entity.entity_id === deviceSheet);
  const haUrl = config?.url ?? (location.pathname.startsWith("/local/") ? location.origin : null);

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

  const statusLine =
    status === "ready" && entities
      ? onCount === 0
        ? "Todo apagado"
        : `${onCount} ${onCount === 1 ? "dispositivo encendido" : "dispositivos encendidos"}`
      : status === "error"
        ? "Sin conexión"
        : "Conectando…";

  return (
    <>
      <div className="wallpaper" aria-hidden="true" />
      <div className="app">
        {tab === "home" && (
          <header className="topbar">
            <div>
              <h1>Casa</h1>
              <p className="subtitle">{statusLine}</p>
            </div>
            <button type="button" className="icon-btn glass" aria-label="Ajustes" onClick={() => switchTab("settings")}>
              <GearIcon />
            </button>
          </header>
        )}

        {backend?.kind === "demo" && tab === "home" && (
          <button type="button" className="banner glass" onClick={() => setShowSettings(true)}>
            Modo demo: los cambios no llegan a tus dispositivos. Toca aquí para conectar Home Assistant.
          </button>
        )}
        {backend?.kind === "ha" && !online && <div className="banner glass banner--warn">Reconectando con Home Assistant…</div>}

        {status === "error" && tab !== "settings" && (
          <div className="empty glass">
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

        {status === "connecting" && tab !== "settings" && <div className="empty glass">Conectando…</div>}

        {status === "ready" && entities && tab === "home" && (
          <>
            {rooms.length > 1 && (
              <nav className="rooms-nav" aria-label="Habitaciones">
                {[{ id: "all", name: "Todo" }, ...rooms].map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className={`chip glass ${roomFilter === r.id ? "chip--on" : ""}`}
                    aria-pressed={roomFilter === r.id}
                    onClick={() => pickRoom(r.id)}
                  >
                    {r.name}
                  </button>
                ))}
              </nav>
            )}

            {rooms.length === 0 && (
              <div className="empty glass">No hay dispositivos todavía. Añade las integraciones de Tuya y Gree en Home Assistant.</div>
            )}

            {visibleRooms.map((room) => (
              <section key={room.id} className="room">
                <h2 className="room__title">{room.name}</h2>
                <div className="grid">
                  {room.items.map((item) =>
                    item.kind === "climate" ? (
                      <ClimateCard key={item.entity.entity_id} item={item} call={call} />
                    ) : (
                      <SwitchTile
                        key={item.entity.entity_id}
                        item={item}
                        countdown={auto.activeCountdown(item.entity.entity_id)}
                        scheduleCount={auto.schedulesFor(item.entity.entity_id).filter((s) => s.enabled).length}
                        onToggle={toggle}
                        onOpen={setDeviceSheet}
                      />
                    ),
                  )}
                </div>
              </section>
            ))}
          </>
        )}

        {status === "ready" && entities && tab === "automations" && (
          <AutomationsView
            auto={auto}
            devices={devices}
            onEdit={(item) => (item.meta?.kind === "rule" ? setEditor({ rule: item.meta, item }) : setExternal(item))}
            onCreate={(rule) => setEditor({ rule: rule ?? EMPTY_RULE })}
          />
        )}
        {status === "ready" && entities && backend && tab === "more" && (
          <MoreView
            backend={backend}
            entities={entities}
            devices={devices}
            names={nameOf}
            haUrl={backend.baseUrl ?? haUrl}
            notify={showToast}
            notifications={notifications}
          />
        )}

        {tab === "settings" && (
          <SettingsView
            backend={status === "ready" ? backend : null}
            entities={status === "ready" ? entities : null}
            registry={registry}
            reloadRegistry={reloadRegistry}
            config={config}
            online={online}
            haUrl={backend?.baseUrl ?? haUrl}
            notify={showToast}
            onOpenConnection={() => setShowSettings(true)}
            privacy={privacy}
            onPurgeHistory={async (keepDays) => {
              await backend?.callService("recorder", "purge", { keep_days: keepDays, repack: true });
            }}
            onShowPolicy={() => setShowPolicy(true)}
          />
        )}
      </div>

      {privacy.needsDecision && !showConsent && !showPolicy && (
        <CookieBanner
          onAcceptAll={() => privacy.decide({ preferences: true, analytics: true }, "accept_all")}
          onRejectAll={() => privacy.decide({ preferences: false, analytics: false }, "reject_all")}
          onConfigure={() => setShowConsent(true)}
          onPolicy={() => setShowPolicy(true)}
        />
      )}

      <nav className="tabbar glass" aria-label="Secciones">
        <button type="button" className={`tabbar__item ${tab === "home" ? "tabbar__item--on" : ""}`} aria-current={tab === "home" ? "page" : undefined} onClick={() => switchTab("home")}>
          <HomeIcon width={22} height={22} />
          Inicio
        </button>
        <button type="button" className={`tabbar__item ${tab === "automations" ? "tabbar__item--on" : ""}`} aria-current={tab === "automations" ? "page" : undefined} onClick={() => switchTab("automations")}>
          <SparkIcon width={22} height={22} />
          Automatizaciones
        </button>
        <button type="button" className={`tabbar__item ${tab === "more" ? "tabbar__item--on" : ""}`} aria-current={tab === "more" ? "page" : undefined} onClick={() => switchTab("more")}>
          <span className="tabbar__icon">
            <MoreIcon width={22} height={22} />
            {notifications.list.length > 0 && <span className="tabbar__badge" aria-label={`${notifications.list.length} notificaciones`}>{notifications.list.length}</span>}
          </span>
          Más
        </button>
        <button type="button" className={`tabbar__item ${tab === "settings" ? "tabbar__item--on" : ""}`} aria-current={tab === "settings" ? "page" : undefined} onClick={() => switchTab("settings")}>
          <GearIcon width={22} height={22} />
          Ajustes
        </button>
      </nav>

      {sheetItem && (
        <DeviceSheet item={sheetItem} auto={auto} onToggle={toggle} onError={(m) => showToast(m)} onClose={() => setDeviceSheet(null)} />
      )}

      {editor && (
        <AutomationEditor
          key={editor.item?.configId ?? "new"}
          initial={editor.rule}
          item={editor.item}
          devices={devices}
          tempSources={tempSources}
          hvacModes={hvacModes}
          auto={auto}
          names={nameOf}
          onError={(m) => showToast(`No se pudo guardar: ${m}`)}
          onClose={() => setEditor(null)}
        />
      )}

      {external && (
        <ExternalAutomationSheet
          item={auto.items.find((i) => i.entity.entity_id === external.entity.entity_id) ?? external}
          auto={auto}
          haUrl={haUrl}
          onClose={() => setExternal(null)}
        />
      )}

      {showSettings && (
        <SettingsSheet current={config} onSave={saveConfig} onUseDemo={useDemo} onClose={() => setShowSettings(false)} />
      )}

      {showConsent && (
        <ConsentSheet
          initial={privacy.consent?.choices ?? { preferences: false, analytics: false }}
          onSave={(choices) => {
            privacy.decide(choices, "custom");
            setShowConsent(false);
          }}
          onClose={() => setShowConsent(false)}
          onPolicy={() => setShowPolicy(true)}
        />
      )}

      {showPolicy && <PolicySheet onClose={() => setShowPolicy(false)} />}

      {toast && (
        <div className={`toast glass ${toast.kind === "ok" ? "toast--ok" : ""}`} role="status">
          {toast.text}
        </div>
      )}
    </>
  );
}
