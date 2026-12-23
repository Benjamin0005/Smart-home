import { useEffect, useMemo, useState } from "react";
import { PowerIcon, SparkIcon } from "../icons";
import { Row, Sheet } from "../ui";
import { attempt, errorText, type SettingsProps } from "./common";

interface CoreConfig {
  location_name: string;
  latitude: number;
  longitude: number;
  time_zone: string;
  version: string;
  country?: string | null;
  language?: string;
}

/** Sistema: nombre, ubicación y zona horaria de la casa, actualizaciones y reinicio. */
export function SystemSheet({ backend, entities, notify, onClose }: SettingsProps) {
  const [config, setConfig] = useState<CoreConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState({ location_name: "", latitude: "", longitude: "", time_zone: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    backend
      .sendMessage<CoreConfig>({ type: "get_config" })
      .then((c) => {
        setConfig(c);
        setDraft({ location_name: c.location_name, latitude: String(c.latitude), longitude: String(c.longitude), time_zone: c.time_zone });
      })
      .catch((e) => setError(errorText(e)));
  }, [backend]);

  const zones = useMemo(() => {
    const intl = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
    return intl.supportedValuesOf ? intl.supportedValuesOf("timeZone") : [];
  }, []);
  const updates = Object.values(entities).filter((e) => e.entity_id.startsWith("update.") && e.state === "on");

  const changed =
    config &&
    (draft.location_name !== config.location_name ||
      Number(draft.latitude) !== config.latitude ||
      Number(draft.longitude) !== config.longitude ||
      draft.time_zone !== config.time_zone);
  const validCoords = Math.abs(Number(draft.latitude)) <= 90 && Math.abs(Number(draft.longitude)) <= 180 && draft.latitude !== "" && draft.longitude !== "";

  const save = async () => {
    setBusy(true);
    const data = { location_name: draft.location_name.trim(), latitude: Number(draft.latitude), longitude: Number(draft.longitude), time_zone: draft.time_zone };
    if (await attempt(() => backend.sendMessage({ type: "config/core/update", ...data }), notify, "Datos de la casa guardados")) {
      setConfig((c) => (c ? { ...c, ...data } : c));
    }
    setBusy(false);
  };

  const restart = () => {
    if (!window.confirm("¿Reiniciar Home Assistant? Casa se desconectará cerca de un minuto y volverá sola.")) return;
    void attempt(() => backend.callService("homeassistant", "restart", {}), notify, "Home Assistant se está reiniciando…");
  };

  return (
    <Sheet tall title="Sistema" onClose={onClose} right={<button type="button" className="nav-btn nav-btn--end" onClick={onClose}>Listo</button>}>
      {error && <p className="form-error">No se pudo leer la configuración: {error}</p>}
      {config && (
        <>
          <h3 className="section-title">Tu casa</h3>
          <div className="list glass">
            <label className="field">
              <span>Nombre</span>
              <input value={draft.location_name} onChange={(e) => setDraft({ ...draft, location_name: e.target.value })} />
            </label>
            <label className="field">
              <span>Zona horaria</span>
              {zones.length ? (
                <select value={draft.time_zone} onChange={(e) => setDraft({ ...draft, time_zone: e.target.value })}>
                  {!zones.includes(draft.time_zone) && <option value={draft.time_zone}>{draft.time_zone}</option>}
                  {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
                </select>
              ) : (
                <input value={draft.time_zone} onChange={(e) => setDraft({ ...draft, time_zone: e.target.value })} />
              )}
            </label>
            <label className="field">
              <span>Latitud</span>
              <input type="number" inputMode="decimal" step="any" value={draft.latitude} onChange={(e) => setDraft({ ...draft, latitude: e.target.value })} />
            </label>
            <label className="field">
              <span>Longitud</span>
              <input type="number" inputMode="decimal" step="any" value={draft.longitude} onChange={(e) => setDraft({ ...draft, longitude: e.target.value })} />
            </label>
          </div>
          <p className="hint">La ubicación se usa para el amanecer y el atardecer de tus automatizaciones y para el clima.</p>
          <button type="button" className="btn btn--primary" disabled={!changed || !validCoords || !draft.location_name.trim() || busy} onClick={save}>
            {busy ? "Guardando…" : "Guardar"}
          </button>

          <h3 className="section-title">Actualizaciones</h3>
          <div className="list glass">
            {updates.length === 0 && <Row icon={<SparkIcon width={18} height={18} />} tone="green" title="Todo al día" detail={`Home Assistant ${config.version}`} />}
            {updates.map((u) => (
              <Row key={u.entity_id} icon={<SparkIcon width={18} height={18} />} tone="orange"
                title={String(u.attributes.title ?? u.attributes.friendly_name ?? u.entity_id)}
                detail={`${u.attributes.installed_version ?? "?"} → ${u.attributes.latest_version ?? "?"}`}
                trailing={
                  u.attributes.supported_features && (Number(u.attributes.supported_features) & 1) ? (
                    <button type="button" className="chip" onClick={() => {
                      if (window.confirm(`¿Instalar ${String(u.attributes.title ?? "la actualización")} ${String(u.attributes.latest_version ?? "")}?`))
                        void attempt(() => backend.callService("update", "install", { entity_id: u.entity_id }), notify, "Instalando actualización…");
                    }}>Instalar</button>
                  ) : undefined
                } />
            ))}
          </div>
          {updates.length > 0 && <p className="hint">Home Assistant en Docker se actualiza descargando una imagen nueva en el homelab; las actualizaciones de integraciones sí se instalan desde aquí.</p>}

          <h3 className="section-title">Mantenimiento</h3>
          <div className="list glass">
            <Row icon={<PowerIcon width={18} height={18} />} tone="red" title="Reiniciar Home Assistant" detail="Útil si algo dejó de responder" onClick={restart} />
          </div>
        </>
      )}
      {!config && !error && <p className="hint">Cargando…</p>}
    </Sheet>
  );
}
