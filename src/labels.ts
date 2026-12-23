/** Traducciones de los valores que entrega Home Assistant (en inglés) a la UI. */

export const HVAC_MODES: Record<string, string> = {
  off: "Apagado",
  cool: "Frío",
  heat: "Calor",
  fan_only: "Ventilador",
  dry: "Seco",
  auto: "Auto",
  heat_cool: "Auto",
};

export const FAN_MODES: Record<string, string> = {
  auto: "Auto",
  low: "Baja",
  "medium low": "Medio-baja",
  medium: "Media",
  "medium high": "Medio-alta",
  high: "Alta",
  quiet: "Silencio",
  turbo: "Turbo",
};

export const SWING_MODES: Record<string, string> = {
  off: "Fija",
  vertical: "Arriba-abajo",
  horizontal: "Izq-der",
  both: "Ambas",
};

/** En la integración Gree: boost = Turbo, away = Calefacción 8°C. */
export const PRESET_MODES: Record<string, string> = {
  none: "Normal",
  eco: "Eco",
  boost: "Turbo",
  sleep: "Sueño",
  away: "Calef. 8°C",
  comfort: "Confort",
  home: "Casa",
  activity: "Actividad",
};

/** Interruptores extra del aire Gree, según su translation_key en Home Assistant. */
export const CLIMATE_EXTRAS: Record<string, string> = {
  light: "Luz",
  quiet: "Silencio",
  fresh_air: "Aire fresco",
  xfan: "Secar",
  health_mode: "Salud",
};

export function label(map: Record<string, string>, key: string | null | undefined): string {
  if (!key) return "";
  if (map[key]) return map[key];
  const text = key.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
