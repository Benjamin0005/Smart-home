import { useEffect, useMemo, useState } from "react";
import { apiBase, describeLocalData, POLICY_VERSION, setApiBase, type Choices } from "../privacy/consent";
import type { Stats } from "../privacy/api";
import { privacyApi } from "../privacy/api";
import type { PrivacyApi } from "../privacy/usePrivacy";
import { CategoryList } from "./CookieBanner";
import { DocIcon, DownloadIcon, PhoneIcon, ServerIcon, ShieldIcon, TrashIcon } from "./icons";
import { Row, Sheet, Stepper } from "./ui";

const METHOD_TEXT: Record<string, string> = {
  accept_all: "Aceptaste todo",
  reject_all: "Rechazaste lo opcional",
  custom: "Elección personalizada",
  withdraw: "Retiraste el consentimiento",
};

const EVENT_TEXT: Record<string, string> = {
  device_toggle: "Encender o apagar un dispositivo",
  climate_change: "Ajustar el aire",
  countdown_save: "Programar una cuenta atrás",
  schedule_save: "Guardar un horario",
  rule_save: "Guardar una automatización",
  automation_run: "Ejecutar una automatización",
  tab_home: "Abrir Inicio",
  tab_automations: "Abrir Automatizaciones",
  tab_privacy: "Abrir Privacidad",
  tab_more: "Abrir Más",
  tab_settings: "Abrir Ajustes",
};

interface Props {
  /** Dentro de Ajustes: sin encabezado propio. */
  embedded?: boolean;
  privacy: PrivacyApi;
  canPurgeHistory: boolean;
  onPurgeHistory: (keepDays: number) => Promise<void>;
  onShowPolicy: () => void;
  notify: (message: string, kind?: "ok" | "error") => void;
}

export function PrivacyView({ embedded, privacy, canPurgeHistory, onPurgeHistory, onShowPolicy, notify }: Props) {
  const current: Choices = privacy.consent?.choices ?? { preferences: false, analytics: false };
  const [draft, setDraft] = useState<Choices>(current);
  const [stats, setStats] = useState<Stats | null>(null);
  const [keepDays, setKeepDays] = useState(10);
  const [busy, setBusy] = useState(false);
  const [editServer, setEditServer] = useState(false);
  const [serverDraft, setServerDraft] = useState(apiBase());
  const localData = useMemo(() => describeLocalData(), [privacy.consent]);
  const changed = draft.preferences !== current.preferences || draft.analytics !== current.analytics;

  useEffect(() => setDraft(privacy.consent?.choices ?? { preferences: false, analytics: false }), [privacy.consent]);
  useEffect(() => {
    if (privacy.serverOnline) privacyApi.stats(30).then(setStats).catch(() => setStats(null));
  }, [privacy.serverOnline, privacy.consent]);

  const guard = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const download = () =>
    guard(async () => {
      const data = await privacy.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `casa-mis-datos-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      notify(`Descargados ${data.consents.length} consentimientos y ${data.events.length} eventos`, "ok");
    });

  const eraseServer = () => {
    if (!window.confirm("¿Borrar todos tus datos del servidor de Casa? Se eliminarán tus consentimientos y eventos de uso. La app volverá a preguntarte por las cookies.")) return;
    void guard(async () => {
      const deleted = await privacy.deleteServerData();
      notify(`Borrados ${deleted.consents} consentimientos y ${deleted.events} eventos`, "ok");
    });
  };

  const eraseDevice = () => {
    if (!window.confirm("¿Borrar todos los datos de Casa en este dispositivo? Tendrás que volver a ingresar la dirección y el token de Home Assistant.")) return;
    privacy.clearDevice();
  };

  const purge = () => {
    if (!window.confirm(`¿Borrar del historial de Home Assistant todo lo anterior a ${keepDays} días?`)) return;
    void guard(async () => {
      await onPurgeHistory(keepDays);
      notify("Home Assistant está borrando el historial antiguo", "ok");
    });
  };

  return (
    <>
      {!embedded && (
        <header className="topbar">
          <div>
            <h1>Privacidad</h1>
            <p className="subtitle">Qué se guarda, dónde y cómo borrarlo</p>
          </div>
        </header>
      )}

      {/* ---------- Consentimiento ---------- */}
      <h2 className="room__title">Cookies y consentimiento</h2>
      <p className="section-note">
        {privacy.consent
          ? `${METHOD_TEXT[privacy.consent.method]} el ${new Date(privacy.consent.decidedAt).toLocaleString("es")}. ${
              privacy.consent.synced ? "Registrado en el servidor." : "Pendiente de registrar en el servidor."
            }`
          : "Aún no has decidido."}
      </p>
      <CategoryList choices={draft} onChange={setDraft} />
      <div className="btn-row">
        <button type="button" className="btn btn--primary" disabled={!changed && Boolean(privacy.consent)}
          onClick={() => {
            privacy.decide(draft, "custom");
            notify("Elección guardada", "ok");
          }}>
          Guardar elección
        </button>
        <button type="button" className="btn btn--danger" disabled={!privacy.consent || privacy.consent.method === "withdraw"}
          onClick={() => {
            privacy.withdraw();
            notify("Consentimiento retirado: ya no se guardan preferencias ni análisis", "ok");
          }}>
          Retirar
        </button>
      </div>

      {/* ---------- Datos en el dispositivo ---------- */}
      <h2 className="room__title">En este dispositivo</h2>
      <div className="list glass">
        {localData.map((item) => (
          <Row key={item.label} icon={<PhoneIcon width={18} height={18} />} tone={item.category === "Necesaria" ? "gray" : "purple"}
            title={item.label} detail={`${item.purpose} · ${item.value}`} />
        ))}
        <Row icon={<TrashIcon width={18} height={18} />} tone="red" title="Borrar los datos de este dispositivo"
          detail="Cierra la sesión y olvida todo lo guardado aquí" onClick={eraseDevice} />
      </div>

      {/* ---------- Servidor de Casa ---------- */}
      <h2 className="room__title">En el servidor de Casa</h2>
      <p className="section-note">
        Tus consentimientos y, si lo aceptaste, los eventos de uso anónimos se guardan en una base de datos en tu propio
        homelab, no en internet. Los eventos se borran solos a los 90 días.
      </p>
      <div className="list glass">
        <Row
          icon={<ServerIcon width={18} height={18} />}
          tone={privacy.serverOnline ? "green" : privacy.serverOnline === false ? "red" : "gray"}
          title={privacy.serverOnline ? "Conectado" : privacy.serverOnline === false ? "Sin conexión" : "Comprobando…"}
          detail={apiBase()}
          onClick={() => setEditServer(true)}
        />
        <Row icon={<DownloadIcon width={18} height={18} />} tone="blue" title="Descargar mis datos"
          detail="Archivo JSON con todo lo que hay sobre este dispositivo"
          onClick={privacy.serverOnline && !busy ? download : undefined} />
        <Row icon={<TrashIcon width={18} height={18} />} tone="red" title="Eliminar mis datos del servidor"
          detail="Borra tus consentimientos y eventos" onClick={privacy.serverOnline && !busy ? eraseServer : undefined} />
      </div>

      {stats && (
        <>
          <h2 className="room__title">Uso de la app · 30 días</h2>
          <div className="list glass">
            <Row title="Dispositivos que decidieron" detail={`${stats.consents.subjects} en total · ${stats.consents.analytics} aceptan análisis · ${stats.consents.preferences} aceptan preferencias`} />
            {stats.events.length === 0 && <Row title="Sin eventos todavía" detail="Solo se cuentan los dispositivos que aceptaron Análisis" />}
            {stats.events.slice(0, 8).map((e) => (
              <Row key={e.name} title={EVENT_TEXT[e.name] ?? e.name} trailing={<span className="badge">{e.count}</span>} />
            ))}
          </div>
        </>
      )}

      {/* ---------- Historial de Home Assistant ---------- */}
      <h2 className="room__title">Historial de Home Assistant</h2>
      <p className="section-note">
        Home Assistant guarda en el homelab cuándo se encendió o apagó cada dispositivo y las temperaturas del aire, por
        defecto durante 10 días. Puedes borrar lo más antiguo cuando quieras.
      </p>
      <div className="list glass purge">
        <span className="purge__label">Conservar los últimos</span>
        <Stepper label="Días a conservar" value={keepDays} min={0} max={30} unit=" d" onChange={setKeepDays} />
        <button type="button" className="btn btn--danger" disabled={!canPurgeHistory || busy} onClick={purge}>
          Borrar historial anterior
        </button>
        {!canPurgeHistory && <span className="hint">Disponible al conectar con Home Assistant.</span>}
      </div>

      {/* ---------- Política ---------- */}
      <div className="list glass">
        <Row icon={<DocIcon width={18} height={18} />} tone="blue" title="Política de privacidad y cookies"
          detail={`Versión ${POLICY_VERSION}`} onClick={onShowPolicy} />
      </div>

      {editServer && (
        <Sheet title="Servidor de privacidad" onClose={() => setEditServer(false)}
          left={<button type="button" className="nav-btn" onClick={() => setEditServer(false)}>Cancelar</button>}>
          <div className="list glass">
            <label className="field">
              <span>Dirección de casa-api</span>
              <input type="url" inputMode="url" autoCapitalize="off" value={serverDraft} onChange={(e) => setServerDraft(e.target.value)} />
            </label>
          </div>
          <p className="hint">Por defecto es el mismo equipo que sirve la app, en el puerto 8125.</p>
          <button type="button" className="btn btn--primary" onClick={() => {
            const auto = `${location.protocol}//${location.hostname}:8125`;
            setApiBase(serverDraft.trim() && serverDraft.trim() !== auto ? serverDraft.trim() : null);
            setEditServer(false);
            privacy.checkServer();
          }}>
            Guardar y comprobar
          </button>
        </Sheet>
      )}
    </>
  );
}

/** Política de privacidad y cookies (texto). */
export function PolicySheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet tall title="Política de privacidad" onClose={onClose}
      right={<button type="button" className="nav-btn nav-btn--end" onClick={onClose}>Listo</button>}>
      <article className="policy">
        <p className="policy__meta">
          <ShieldIcon width={16} height={16} /> Versión {POLICY_VERSION}
        </p>

        <h3>Quién es responsable</h3>
        <p>
          Casa es una app que cada hogar instala en su propio servidor (homelab). El responsable de los datos es la
          persona que administra esa instalación. Los datos no salen de ese servidor ni se envían a los creadores de Casa.
        </p>

        <h3>Qué datos se tratan y para qué</h3>
        <ul>
          <li><b>Necesarios</b> (en tu dispositivo): dirección y token de Home Assistant, para conectarte a tu casa; un identificador aleatorio del dispositivo y tu decisión de cookies, para registrar y demostrar tu consentimiento. Base: ejecución del servicio que pediste e interés legítimo en acreditar el consentimiento.</li>
          <li><b>Preferencias</b> (en tu dispositivo, solo con consentimiento): la última pestaña y habitación abiertas.</li>
          <li><b>Análisis</b> (en el servidor de Casa, solo con consentimiento): nombres de eventos de uso como «device_toggle», con fecha y el identificador aleatorio del dispositivo. No se guardan nombres de dispositivos, de habitaciones ni de tu casa, ni tu dirección IP.</li>
          <li><b>Historial de Home Assistant</b>: estados de los dispositivos y temperaturas, guardados por Home Assistant en el mismo servidor (10 días por defecto) para mostrar el estado de tu casa y ejecutar automatizaciones.</li>
        </ul>

        <h3>Terceros</h3>
        <p>
          Casa no comparte datos con terceros ni usa servicios de publicidad o analítica externos. Algunos dispositivos
          funcionan a través de la nube de su fabricante (por ejemplo, los enchufes Tuya / Smart Life); eso lo regula la
          política de cada fabricante. El <b>Mapa</b> de la pestaña Más solo se descarga de OpenStreetMap cuando
          tocas «Mostrar mapa»; en ese momento OpenStreetMap recibe tu dirección IP y la zona visible.
        </p>

        <h3>Cuánto tiempo se guardan</h3>
        <ul>
          <li>Eventos de análisis: 90 días; luego se borran automáticamente.</li>
          <li>Decisiones de consentimiento: la vigente mientras uses la app; las anteriores, 2 años.</li>
          <li>Datos del dispositivo: hasta que los borres desde esta pestaña.</li>
        </ul>

        <h3>Tus derechos</h3>
        <p>
          Puedes acceder a tus datos, descargarlos (portabilidad), pedir su supresión y oponerte o retirar tu
          consentimiento en cualquier momento desde la pestaña <b>Privacidad</b>, sin afectar lo ya realizado. Retirar el
          consentimiento es tan fácil como darlo. Estos derechos se reconocen en la Ley 21.719 de Chile y en el RGPD
          europeo. Si tienes dudas, contacta a quien administra tu instalación de Casa.
        </p>

        <h3>Cambios</h3>
        <p>Si esta política cambia, la app te volverá a pedir tu consentimiento.</p>
      </article>
    </Sheet>
  );
}
