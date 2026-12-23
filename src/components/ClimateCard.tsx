import { useEffect, useRef, useState } from "react";
import type { ClimateItem } from "../model";
import { isOn, isUnavailable } from "../model";
import { FAN_MODES, HVAC_MODES, PRESET_MODES, SWING_MODES, label } from "../labels";
import { MinusIcon, PlusIcon, PowerIcon, SnowIcon } from "./icons";

type Call = (domain: string, service: string, data: Record<string, unknown>) => void;

interface Props {
  item: ClimateItem;
  call: Call;
}

const TEMP_DEBOUNCE_MS = 700;

export function ClimateCard({ item, call }: Props) {
  const { entity } = item;
  const a = entity.attributes;
  const id = entity.entity_id;
  const on = isOn(entity);
  const offline = isUnavailable(entity);

  const min = Number(a.min_temp ?? 16);
  const max = Number(a.max_temp ?? 30);
  const step = Number(a.target_temp_step ?? 1);
  const current = a.current_temperature as number | undefined;
  const hvacModes = ((a.hvac_modes as string[] | undefined) ?? []).filter((m) => m !== "off");
  const fanModes = (a.fan_modes as string[] | undefined) ?? [];
  const swingModes = (a.swing_modes as string[] | undefined) ?? [];
  const presets = ((a.preset_modes as string[] | undefined) ?? []).filter((p) => p !== "none");
  const preset = a.preset_mode as string | undefined;

  // Temperatura: se ajusta localmente al instante y se envía cuando dejas de tocar.
  const [pending, setPending] = useState<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const target = pending ?? (a.temperature as number | undefined) ?? min;

  useEffect(() => {
    if (pending !== null && a.temperature === pending) setPending(null);
  }, [a.temperature, pending]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const bump = (delta: number) => {
    const next = Math.min(max, Math.max(min, Math.round((target + delta * step) * 10) / 10));
    setPending(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      call("climate", "set_temperature", { entity_id: id, temperature: next });
      // Si Home Assistant no confirma el cambio, vuelve a mostrar el valor real.
      timer.current = window.setTimeout(() => setPending(null), 4000);
    }, TEMP_DEBOUNCE_MS);
  };

  const tempDisabled = offline || entity.state === "fan_only";
  const status = offline
    ? "Sin conexión"
    : on
      ? [label(HVAC_MODES, entity.state), preset && preset !== "none" ? label(PRESET_MODES, preset) : null]
          .filter(Boolean)
          .join(" · ")
      : "Apagado";

  return (
    <section className={`climate glass ${on ? "climate--on" : ""} climate--${entity.state}`}>
      <header className="climate__header">
        <div>
          <h3 className="climate__name">{item.name}</h3>
          <p className="climate__status">{status}</p>
        </div>
        <button
          type="button"
          className={`power ${on ? "power--on" : ""}`}
          aria-label={on ? "Apagar" : "Encender"}
          aria-pressed={on}
          disabled={offline}
          onClick={() => call("climate", on ? "turn_off" : "turn_on", { entity_id: id })}
        >
          <PowerIcon />
        </button>
      </header>

      <div className="climate__temp">
        <button type="button" className="round" aria-label="Bajar temperatura" disabled={tempDisabled || target <= min} onClick={() => bump(-1)}>
          <MinusIcon />
        </button>
        <div className="climate__dial">
          <span className="climate__target">
            {target}
            <small>°C</small>
          </span>
          {current !== undefined && <span className="climate__current">Interior {current}°C</span>}
        </div>
        <button type="button" className="round" aria-label="Subir temperatura" disabled={tempDisabled || target >= max} onClick={() => bump(1)}>
          <PlusIcon />
        </button>
      </div>

      {hvacModes.length > 0 && (
        <ChipGroup
          title="Modo"
          options={hvacModes}
          value={on ? entity.state : null}
          labels={HVAC_MODES}
          disabled={offline}
          onSelect={(m) => call("climate", "set_hvac_mode", { entity_id: id, hvac_mode: m })}
        />
      )}

      {fanModes.length > 0 && (
        <ChipGroup
          title="Velocidad"
          options={fanModes}
          value={a.fan_mode as string}
          labels={FAN_MODES}
          disabled={offline}
          onSelect={(m) => call("climate", "set_fan_mode", { entity_id: id, fan_mode: m })}
        />
      )}

      {swingModes.length > 0 && (
        <ChipGroup
          title="Dirección"
          options={swingModes}
          value={a.swing_mode as string}
          labels={SWING_MODES}
          disabled={offline}
          onSelect={(m) => call("climate", "set_swing_mode", { entity_id: id, swing_mode: m })}
        />
      )}

      {(presets.length > 0 || item.extras.length > 0) && (
        <div className="group">
          <h4 className="group__title">Funciones</h4>
          <div className="features">
            {presets.map((p) => {
              const active = preset === p;
              return (
                <button
                  key={p}
                  type="button"
                  className={`feature ${active ? "feature--on" : ""}`}
                  aria-pressed={active}
                  disabled={offline}
                  onClick={() =>
                    call("climate", "set_preset_mode", { entity_id: id, preset_mode: active ? "none" : p })
                  }
                >
                  {p === "boost" && <SnowIcon width={16} height={16} />}
                  {label(PRESET_MODES, p)}
                </button>
              );
            })}
            {item.extras.map((x) => {
              const active = x.entity.state === "on";
              return (
                <button
                  key={x.entity.entity_id}
                  type="button"
                  className={`feature ${active ? "feature--on" : ""}`}
                  aria-pressed={active}
                  disabled={isUnavailable(x.entity)}
                  onClick={() =>
                    call("homeassistant", active ? "turn_off" : "turn_on", { entity_id: x.entity.entity_id })
                  }
                >
                  {x.name}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

interface ChipGroupProps {
  title: string;
  options: string[];
  value: string | null | undefined;
  labels: Record<string, string>;
  disabled: boolean;
  onSelect: (value: string) => void;
}

function ChipGroup({ title, options, value, labels, disabled, onSelect }: ChipGroupProps) {
  return (
    <div className="group" role="radiogroup" aria-label={title}>
      <h4 className="group__title">{title}</h4>
      <div className="chips">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={value === o}
            className={`chip ${value === o ? "chip--on" : ""}`}
            disabled={disabled}
            onClick={() => onSelect(o)}
          >
            {label(labels, o)}
          </button>
        ))}
      </div>
    </div>
  );
}
