/**
 * Conexión a Home Assistant. Se guarda solo en el navegador del dispositivo (localStorage),
 * nunca en el código ni en el repositorio.
 */
export interface Settings {
  url: string;
  token: string;
}

const KEY = "casa.settings.v1";

export function loadSettings(): Settings | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return parsed.url && parsed.token ? { url: parsed.url, token: parsed.token } : null;
  } catch {
    return null;
  }
}

export function saveSettings(settings: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(settings));
}

export function clearSettings(): void {
  localStorage.removeItem(KEY);
}

/** Si la app se sirve desde el propio Home Assistant (/local/...), su URL es el mismo origen. */
export function defaultUrl(): string {
  return location.pathname.startsWith("/local/") ? location.origin : "http://homeassistant.local:8123";
}
