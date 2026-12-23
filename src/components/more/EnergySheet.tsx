import { useEffect, useState } from "react";
import { BoltIcon, ExternalIcon } from "../icons";
import { Row, Sheet } from "../ui";
import type { SectionProps } from "./common";

interface EnergyPrefs {
  energy_sources: { type: string; stat_energy_from?: string; flow_from?: { stat_energy_from: string }[] }[];
  device_consumption: { stat_consumption: string; name?: string }[];
}

/** Energía: consumo hoy de lo que Home Assistant mide, y potencia en este momento. */
export function EnergySheet({ backend, entities, names, haUrl, onClose }: SectionProps) {
  const [prefs, setPrefs] = useState<EnergyPrefs | null | undefined>(undefined);
  const [today, setToday] = useState<Record<string, number | null>>({});

  const sensors = Object.values(entities).filter((e) => e.entity_id.startsWith("sensor."));
  const power = sensors.filter((e) => e.attributes.device_class === "power");
  const energy = sensors.filter((e) => e.attributes.device_class === "energy");

  useEffect(() => {
    backend
      .sendMessage<EnergyPrefs>({ type: "energy/get_prefs" })
      .then(setPrefs)
      .catch(() => setPrefs(null));
  }, [backend]);

  // Consumo de hoy (kWh) de cada medidor, a partir de las estadísticas de Home Assistant.
  const statIds = [
    ...new Set([
      ...energy.map((e) => e.entity_id),
      ...(prefs?.device_consumption ?? []).map((d) => d.stat_consumption),
      ...(prefs?.energy_sources ?? []).flatMap((s) => [s.stat_energy_from, ...(s.flow_from ?? []).map((f) => f.stat_energy_from)]).filter((x): x is string => Boolean(x)),
    ]),
  ];
  const statKey = statIds.join(",");
  useEffect(() => {
    if (!statKey) return;
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    statKey.split(",").forEach((id) =>
      backend
        .sendMessage<{ change?: number | null }>({
          type: "recorder/statistic_during_period",
          statistic_id: id,
          fixed_period: { start_time: midnight.toISOString(), end_time: new Date().toISOString() },
          types: ["change"],
        })
        .then((r) => setToday((prev) => ({ ...prev, [id]: r.change ?? null })))
        .catch(() => setToday((prev) => ({ ...prev, [id]: null }))),
    );
  }, [backend, statKey]);

  const nothing = power.length === 0 && statIds.length === 0;

  return (
    <Sheet tall title="Energía" onClose={onClose} right={<button type="button" className="nav-btn nav-btn--end" onClick={onClose}>Listo</button>}>
      {prefs === undefined && <p className="hint">Cargando…</p>}
      {prefs !== undefined && nothing && (
        <div className="empty-state">
          <BoltIcon width={40} height={40} />
          <p>Nada que medir todavía</p>
          <span>
            Tus enchufes actuales no miden consumo. Si agregas enchufes con medición de energía (muchos Tuya la tienen) o
            un medidor, su consumo aparecerá aquí automáticamente.
          </span>
        </div>
      )}

      {power.length > 0 && (
        <>
          <h3 className="section-title">Potencia ahora</h3>
          <div className="list glass">
            {power.map((e) => (
              <Row key={e.entity_id} icon={<BoltIcon width={18} height={18} />} tone="yellow" title={names(e.entity_id)}
                trailing={<span className="badge">{e.state} {String(e.attributes.unit_of_measurement ?? "W")}</span>} />
            ))}
          </div>
        </>
      )}

      {statIds.length > 0 && (
        <>
          <h3 className="section-title">Consumo de hoy</h3>
          <div className="list glass">
            {statIds.map((id) => (
              <Row key={id} icon={<BoltIcon width={18} height={18} />} tone="orange" title={entities[id] ? names(id) : id}
                trailing={<span className="badge">{today[id] === undefined ? "…" : today[id] === null ? "—" : `${today[id]!.toFixed(2)} kWh`}</span>} />
            ))}
          </div>
        </>
      )}

      {haUrl && (
        <a className="btn" href={`${haUrl}/config/energy`} target="_blank" rel="noreferrer">
          <ExternalIcon width={16} height={16} /> Configurar Energía en Home Assistant
        </a>
      )}
    </Sheet>
  );
}
