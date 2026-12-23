import { useCallback, useEffect, useState } from "react";
import { ExternalIcon, PlusIcon, ServerIcon } from "../icons";
import { Row, Sheet, Toggle } from "../ui";
import { attempt, errorText, integrationName, type SettingsProps } from "./common";

interface ConfigEntry {
  entry_id: string;
  domain: string;
  title: string;
  state: string;
  reason?: string | null;
  disabled_by?: string | null;
}

interface Flow {
  flow_id: string;
  handler: string;
  context: { source?: string; title_placeholders?: Record<string, string> };
}

/** Campo de un formulario de configuración de Home Assistant (formato voluptuous serializado o selector). */
interface SchemaField {
  name: string;
  type?: string;
  required?: boolean;
  default?: unknown;
  options?: [string, string][] | string[];
  selector?: Record<string, { options?: (string | { value: string; label: string })[] } | null>;
}

interface FlowStep {
  type: "form" | "create_entry" | "abort" | "external" | "external_step" | "progress" | "menu" | "show_progress";
  flow_id?: string;
  step_id?: string;
  title?: string;
  reason?: string;
  data_schema?: SchemaField[];
  errors?: Record<string, string> | null;
}

const DISCOVERY = new Set(["zeroconf", "dhcp", "ssdp", "homekit", "bluetooth", "discovery", "usb", "mqtt", "integration_discovery", "hassio"]);

const STATUS: Record<string, { text: string; tone: string }> = {
  loaded: { text: "Funcionando", tone: "green" },
  setup_retry: { text: "Reintentando conexión", tone: "orange" },
  setup_in_progress: { text: "Iniciando…", tone: "blue" },
  setup_error: { text: "Error al iniciar", tone: "red" },
  migration_error: { text: "Error al actualizar", tone: "red" },
  failed_unload: { text: "Error al detener", tone: "red" },
  not_loaded: { text: "Detenida", tone: "gray" },
};

/** Integraciones: estado, recargar y agregar las descubiertas automáticamente. */
export function IntegrationsSheet({ backend, haUrl, notify, onClose }: SettingsProps) {
  const [entries, setEntries] = useState<ConfigEntry[] | null>(null);
  const [flows, setFlows] = useState<Flow[]>([]);
  const [selected, setSelected] = useState<ConfigEntry | null>(null);
  const [flow, setFlow] = useState<Flow | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    backend.sendMessage<ConfigEntry[]>({ type: "config_entries/get" }).then(setEntries).catch((e) => setError(errorText(e)));
    backend
      .sendMessage<Flow[]>({ type: "config_entries/flow/progress" })
      .then((f) => setFlows(f.filter((x) => DISCOVERY.has(x.context.source ?? ""))))
      .catch(() => setFlows([]));
  }, [backend]);
  useEffect(load, [load]);

  const sorted = [...(entries ?? [])].sort((a, b) => integrationName(a.domain).localeCompare(integrationName(b.domain), "es"));
  const problems = sorted.filter((e) => !e.disabled_by && e.state !== "loaded" && e.state !== "not_loaded");

  return (
    <>
      <Sheet tall title="Integraciones" onClose={onClose} right={<button type="button" className="nav-btn nav-btn--end" onClick={onClose}>Listo</button>}>
        {error && <p className="form-error">No se pudieron cargar las integraciones: {error}</p>}

        {flows.length > 0 && (
          <>
            <h3 className="section-title">Descubiertas en tu red</h3>
            <div className="list glass">
              {flows.map((f) => (
                <Row key={f.flow_id} icon={<PlusIcon width={18} height={18} />} tone="green"
                  title={f.context.title_placeholders?.name ?? integrationName(f.handler)}
                  detail={`${integrationName(f.handler)} · toca para agregar`} onClick={() => setFlow(f)} />
              ))}
            </div>
          </>
        )}

        <h3 className="section-title">Instaladas {entries ? `(${entries.length})` : ""}</h3>
        {problems.length > 0 && <p className="section-note">{problems.length} con problemas: prueba «Recargar».</p>}
        <div className="list glass">
          {!entries && !error && <Row title="Cargando…" />}
          {sorted.map((e) => {
            const status = e.disabled_by ? { text: "Desactivada", tone: "gray" } : STATUS[e.state] ?? { text: e.state, tone: "gray" };
            return (
              <Row key={e.entry_id} icon={<ServerIcon width={18} height={18} />} tone={status.tone}
                title={e.title && e.title !== integrationName(e.domain) ? `${integrationName(e.domain)} · ${e.title}` : integrationName(e.domain)}
                detail={status.text + (e.reason ? ` — ${e.reason}` : "")} onClick={() => setSelected(e)} />
            );
          })}
        </div>

        {haUrl && (
          <a className="btn" href={`${haUrl}/config/integrations/dashboard`} target="_blank" rel="noreferrer">
            <ExternalIcon width={16} height={16} /> Agregar otra integración en Home Assistant
          </a>
        )}
        <p className="hint">Las integraciones que piden iniciar sesión o escanear un QR (como Tuya) se agregan en Home Assistant.</p>
      </Sheet>

      {selected && (
        <Sheet title={integrationName(selected.domain)} onClose={() => setSelected(null)}
          right={<button type="button" className="nav-btn nav-btn--end" onClick={() => setSelected(null)}>Listo</button>}>
          <div className="list glass">
            <Row title="Nombre" detail={selected.title} />
            <Row title="Estado" detail={(STATUS[selected.state]?.text ?? selected.state) + (selected.reason ? ` — ${selected.reason}` : "")} />
          </div>
          <button type="button" className="btn btn--primary" onClick={async () => {
            const ok = await attempt(() => backend.rest("POST", `config/config_entries/entry/${selected.entry_id}/reload`), notify, "Integración recargada");
            if (ok) {
              setSelected(null);
              load();
            }
          }}>
            Recargar
          </button>
          {haUrl && (
            <a className="btn" href={`${haUrl}/config/integrations/integration/${selected.domain}`} target="_blank" rel="noreferrer">
              <ExternalIcon width={16} height={16} /> Opciones avanzadas en Home Assistant
            </a>
          )}
        </Sheet>
      )}

      {flow && (
        <FlowSheet flow={flow} backend={backend} haUrl={haUrl} notify={notify}
          onClose={(changed) => {
            setFlow(null);
            if (changed) load();
          }} />
      )}
    </>
  );
}

/** Asistente para terminar de agregar una integración descubierta (formularios simples de Home Assistant). */
function FlowSheet({ flow, backend, haUrl, notify, onClose }: { flow: Flow; backend: SettingsProps["backend"]; haUrl: string | null; notify: SettingsProps["notify"]; onClose: (changed: boolean) => void }) {
  const [step, setStep] = useState<FlowStep | null>(null);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const name = flow.context.title_placeholders?.name ?? integrationName(flow.handler);

  const submit = async (data: Record<string, unknown>) => {
    setBusy(true);
    try {
      const next = await backend.rest<FlowStep>("POST", `config/config_entries/flow/${flow.flow_id}`, data);
      setStep(next);
      if (next.type === "form") {
        setValues(Object.fromEntries((next.data_schema ?? []).filter((f) => f.default !== undefined).map((f) => [f.name, f.default])));
      }
      if (next.type === "create_entry") notify(`«${next.title ?? name}» agregado`, "ok");
    } catch (e) {
      notify(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const ignore = async () => {
    const ok = await attempt(() => backend.sendMessage({ type: "config_entries/ignore_flow", flow_id: flow.flow_id, title: name }), notify, "No se volverá a sugerir");
    if (ok) onClose(true);
  };

  const supported = (f: SchemaField) => {
    const kind = f.type ?? Object.keys(f.selector ?? {})[0];
    return ["string", "integer", "float", "boolean", "select", "text", "number"].includes(kind ?? "");
  };

  return (
    <Sheet title={name} onClose={() => onClose(step?.type === "create_entry")}
      left={<button type="button" className="nav-btn" onClick={() => onClose(step?.type === "create_entry")}>Cerrar</button>}>
      {!step && (
        <>
          <p className="sheet__subtitle">Home Assistant encontró <b>{name}</b> ({integrationName(flow.handler)}) en tu red.</p>
          <button type="button" className="btn btn--primary" disabled={busy} onClick={() => submit({})}>
            {busy ? "Agregando…" : "Agregar a Casa"}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={ignore}>No me interesa</button>
        </>
      )}

      {step?.type === "form" && (step.data_schema ?? []).every(supported) && (
        <form className="form" onSubmit={(e) => {
          e.preventDefault();
          void submit(values);
        }}>
          {(step.data_schema ?? []).length > 0 && (
            <div className="list glass">
              {(step.data_schema ?? []).map((f) => (
                <SchemaInput key={f.name} field={f} value={values[f.name]} onChange={(v) => setValues({ ...values, [f.name]: v })} />
              ))}
            </div>
          )}
          {step.errors && Object.values(step.errors).length > 0 && (
            <p className="form-error">No se pudo completar: {Object.values(step.errors).join(", ")}</p>
          )}
          <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? "Enviando…" : "Continuar"}</button>
        </form>
      )}

      {step && (step.type !== "form" || !(step.data_schema ?? []).every(supported)) && step.type !== "create_entry" && step.type !== "abort" && (
        <>
          <p className="sheet__subtitle">Este paso hay que terminarlo en Home Assistant.</p>
          {haUrl && <a className="btn btn--primary" href={`${haUrl}/config/integrations/dashboard`} target="_blank" rel="noreferrer">Continuar en Home Assistant</a>}
        </>
      )}

      {step?.type === "create_entry" && (
        <>
          <p className="sheet__subtitle">Listo: <b>{step.title ?? name}</b> quedó agregado. Sus dispositivos aparecerán en Inicio.</p>
          <button type="button" className="btn btn--primary" onClick={() => onClose(true)}>Terminar</button>
        </>
      )}

      {step?.type === "abort" && (
        <p className="sheet__subtitle">No se pudo agregar: {step.reason === "already_configured" ? "ya estaba configurado" : step.reason}.</p>
      )}
    </Sheet>
  );
}

function SchemaInput({ field, value, onChange }: { field: SchemaField; value: unknown; onChange: (v: unknown) => void }) {
  const kind = field.type ?? Object.keys(field.selector ?? {})[0];
  const label = field.name.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) + (field.required ? "" : " (opcional)");

  if (kind === "boolean") return <Row title={label} trailing={<Toggle label={label} checked={Boolean(value)} onChange={onChange} />} />;

  const rawOptions = field.options ?? field.selector?.select?.options ?? [];
  if (kind === "select" && rawOptions.length) {
    const options = rawOptions.map((o) => (Array.isArray(o) ? { value: o[0], label: o[1] } : typeof o === "string" ? { value: o, label: o } : o));
    return (
      <label className="field">
        <span>{label}</span>
        <select value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
          <option value="" disabled>Elegir…</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
    );
  }

  const numeric = kind === "integer" || kind === "float" || kind === "number";
  return (
    <label className="field">
      <span>{label}</span>
      <input type={numeric ? "number" : field.name.includes("password") ? "password" : "text"} value={value === undefined || value === null ? "" : String(value)}
        required={field.required} onChange={(e) => onChange(numeric ? (e.target.value === "" ? undefined : Number(e.target.value)) : e.target.value)} />
    </label>
  );
}
