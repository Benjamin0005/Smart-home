/**
 * Consentimiento y datos guardados en el dispositivo.
 *
 * Categorías (RGPD / Ley 21.719 de Chile):
 *  - necesarias: conexión a Home Assistant, identificador del dispositivo y la propia decisión de
 *    consentimiento. Sin ellas la app no funciona; no requieren consentimiento.
 *  - preferencias: recordar la última pestaña y habitación abiertas.
 *  - análisis: eventos de uso anónimos (p. ej. "device_toggle"), sin nombres de dispositivos ni de la casa.
 */

/** Cambiar esta fecha cuando cambie la política: vuelve a pedir el consentimiento a todos. */
export const POLICY_VERSION = "2026-12-23";

export interface Choices {
  preferences: boolean;
  analytics: boolean;
}

export type ConsentMethod = "accept_all" | "reject_all" | "custom" | "withdraw";

export interface StoredConsent {
  version: string;
  choices: Choices;
  method: ConsentMethod;
  decidedAt: string;
  /** Si ya quedó registrado en el servidor de privacidad. */
  synced: boolean;
}

export interface Prefs {
  tab?: string;
  room?: string;
}

const KEYS = {
  settings: "casa.settings.v1",
  consent: "casa.consent.v1",
  subject: "casa.subject.v1",
  prefs: "casa.prefs.v1",
  api: "casa.privacyApi.v1",
} as const;

const read = <T>(key: string): T | null => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

/** La decisión vigente; null si nunca se decidió o si la política cambió desde entonces. */
export function loadConsent(): StoredConsent | null {
  const c = read<StoredConsent>(KEYS.consent);
  return c && c.version === POLICY_VERSION && c.choices ? c : null;
}

export function saveConsent(consent: StoredConsent): void {
  localStorage.setItem(KEYS.consent, JSON.stringify(consent));
}

export function clearConsent(): void {
  localStorage.removeItem(KEYS.consent);
}

/**
 * Identificador aleatorio y seudónimo del dispositivo (UUID v4). Une las decisiones de consentimiento
 * para poder demostrarlas y ejercer derechos; no contiene datos personales.
 * Se usa getRandomValues porque randomUUID solo existe en contextos HTTPS.
 */
export function subjectId(): string {
  const existing = localStorage.getItem(KEYS.subject);
  if (existing) return existing;
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  localStorage.setItem(KEYS.subject, id);
  return id;
}

export const loadPrefs = (): Prefs => read<Prefs>(KEYS.prefs) ?? {};
export const savePrefs = (prefs: Prefs) => localStorage.setItem(KEYS.prefs, JSON.stringify(prefs));
export const clearPrefs = () => localStorage.removeItem(KEYS.prefs);

/** Dirección del servidor de privacidad: el mismo equipo que sirve la app, puerto 8125 (configurable). */
export function apiBase(): string {
  return localStorage.getItem(KEYS.api) || `${location.protocol}//${location.hostname}:8125`;
}

export function setApiBase(url: string | null): void {
  if (url) localStorage.setItem(KEYS.api, url.replace(/\/+$/, ""));
  else localStorage.removeItem(KEYS.api);
}

/** Borra todo lo que la app guardó en este dispositivo. */
export function clearDeviceData(): void {
  Object.values(KEYS).forEach((k) => localStorage.removeItem(k));
}

export interface LocalItem {
  label: string;
  category: "Necesaria" | "Preferencias";
  purpose: string;
  value: string;
}

/** Inventario legible de lo guardado en el dispositivo (transparencia). */
export function describeLocalData(): LocalItem[] {
  const items: LocalItem[] = [];
  const settings = read<{ url?: string; token?: string }>(KEYS.settings);
  if (settings?.url) {
    items.push({ label: "Dirección de Home Assistant", category: "Necesaria", purpose: "Conectarse a tu casa", value: settings.url });
  }
  if (settings?.token) {
    items.push({
      label: "Token de acceso",
      category: "Necesaria",
      purpose: "Autorizar a la app en Home Assistant",
      value: `••••${settings.token.slice(-4)}`,
    });
  }
  const subject = localStorage.getItem(KEYS.subject);
  if (subject) {
    items.push({ label: "Identificador del dispositivo", category: "Necesaria", purpose: "Registrar tu consentimiento", value: `${subject.slice(0, 8)}…` });
  }
  const consent = read<StoredConsent>(KEYS.consent);
  if (consent) {
    items.push({
      label: "Tu decisión de cookies",
      category: "Necesaria",
      purpose: "No volver a preguntarte",
      value: new Date(consent.decidedAt).toLocaleDateString("es"),
    });
  }
  const prefs = read<Prefs>(KEYS.prefs);
  if (prefs && (prefs.tab || prefs.room)) {
    items.push({ label: "Última pestaña y habitación", category: "Preferencias", purpose: "Abrir donde lo dejaste", value: [prefs.tab, prefs.room].filter(Boolean).join(" · ") });
  }
  if (localStorage.getItem(KEYS.api)) {
    items.push({ label: "Servidor de privacidad", category: "Necesaria", purpose: "Dirección personalizada", value: apiBase() });
  }
  return items;
}
