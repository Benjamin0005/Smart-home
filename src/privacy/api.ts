/** Cliente del servidor de privacidad (casa-api) que corre en el homelab. */
import { apiBase, type Choices, type ConsentMethod } from "./consent";

export interface ExportedData {
  exportedAt: string;
  subjectId: string;
  consents: { id: string; policyVersion: string; choices: Choices & { necessary: true }; method: ConsentMethod; createdAt: string }[];
  events: { name: string; createdAt: string }[];
}

export interface Stats {
  since: string;
  events: { name: string; count: number }[];
  consents: { subjects: number; preferences: number; analytics: number };
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`${apiBase()}${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
    return data;
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw new Error("El servidor de privacidad no respondió");
    if (e instanceof TypeError) throw new Error("No se pudo contactar al servidor de privacidad");
    throw e;
  } finally {
    window.clearTimeout(timer);
  }
}

export const privacyApi = {
  health: () => request<{ ok: boolean }>("GET", "/api/health"),
  postConsent: (subjectId: string, policyVersion: string, choices: Choices, method: ConsentMethod) =>
    request<{ id: string; createdAt: string }>("POST", "/api/consents", { subjectId, policyVersion, choices, method }),
  postEvent: (subjectId: string, name: string) => request<{ ok: boolean }>("POST", "/api/events", { subjectId, name }),
  exportData: (subjectId: string) => request<ExportedData>("GET", `/api/subjects/${subjectId}`),
  deleteData: (subjectId: string) =>
    request<{ deleted: { events: number; consents: number } }>("DELETE", `/api/subjects/${subjectId}`),
  stats: (days = 30) => request<Stats>("GET", `/api/stats?days=${days}`),
};
