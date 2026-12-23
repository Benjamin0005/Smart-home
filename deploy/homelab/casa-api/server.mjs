// casa-api: servidor de privacidad de la app Casa.
//
//   GET    /api/health                 estado del servicio
//   POST   /api/consents               registra una decisión de consentimiento
//   POST   /api/events                 evento de uso anónimo (solo con consentimiento de Análisis)
//   GET    /api/subjects/:id           exporta todos los datos de un dispositivo (acceso / portabilidad)
//   DELETE /api/subjects/:id           borra todos los datos de un dispositivo (supresión)
//   GET    /api/stats                  estadísticas agregadas, sin identificadores
//
// Sin dependencias externas: node:http + node:sqlite (Node 24).
import http from "node:http";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { openDatabase } from "./db.mjs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const VERSION_RE = /^\d{4}-\d{2}-\d{2}$/;
const EVENT_RE = /^[a-z][a-z0-9_]{0,39}$/;
const METHODS = new Set(["accept_all", "reject_all", "custom", "withdraw"]);
const MAX_BODY = 4 * 1024;
const DAY = 24 * 60 * 60 * 1000;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new HttpError(413, "Cuerpo demasiado grande"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
      } catch {
        reject(new HttpError(400, "JSON inválido"));
      }
    });
    req.on("error", reject);
  });
}

/**
 * @param {{ db: ReturnType<typeof openDatabase>, allowedOrigins: string[], now?: () => Date }} options
 */
export function createApp({ db, allowedOrigins, now = () => new Date() }) {
  const allowAll = allowedOrigins.includes("*");
  const isAllowed = (origin) => allowAll || allowedOrigins.includes(origin);

  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    });
    res.end(body === undefined ? undefined : JSON.stringify(body));
  };

  const subjectFrom = (path) => {
    const id = decodeURIComponent(path.slice("/api/subjects/".length));
    if (!UUID_RE.test(id)) throw new HttpError(400, "Identificador de dispositivo inválido");
    return id;
  };

  async function route(req, res, cors) {
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (req.method === "GET" && path === "/api/health") return send(res, 200, { ok: true }, cors);

    if (req.method === "POST" && path === "/api/consents") {
      const body = await readJson(req);
      const { subjectId, policyVersion, choices, method } = body ?? {};
      if (!UUID_RE.test(String(subjectId))) throw new HttpError(400, "Identificador de dispositivo inválido");
      if (!VERSION_RE.test(String(policyVersion))) throw new HttpError(400, "Versión de política inválida");
      if (!METHODS.has(method)) throw new HttpError(400, "Método de consentimiento inválido");
      if (typeof choices?.preferences !== "boolean" || typeof choices?.analytics !== "boolean")
        throw new HttpError(400, "Las elecciones deben ser verdadero/falso");
      if (method === "withdraw" && (choices.preferences || choices.analytics))
        throw new HttpError(400, "Retirar el consentimiento desactiva todas las categorías opcionales");
      const record = { id: randomUUID(), subjectId, policyVersion, ...choices, method, createdAt: now().toISOString() };
      db.insertConsent(record);
      return send(res, 201, { id: record.id, createdAt: record.createdAt }, cors);
    }

    if (req.method === "POST" && path === "/api/events") {
      const { subjectId, name } = (await readJson(req)) ?? {};
      if (!UUID_RE.test(String(subjectId))) throw new HttpError(400, "Identificador de dispositivo inválido");
      if (!EVENT_RE.test(String(name))) throw new HttpError(400, "Nombre de evento inválido");
      // El servidor hace cumplir el consentimiento: sin "Análisis" aceptado, no se guarda nada.
      if (!db.latestConsent(subjectId)?.choices.analytics) throw new HttpError(403, "Sin consentimiento de análisis");
      db.insertEvent({ subjectId, name, createdAt: now().toISOString() });
      return send(res, 202, { ok: true }, cors);
    }

    if (path.startsWith("/api/subjects/")) {
      const subjectId = subjectFrom(path);
      if (req.method === "GET") return send(res, 200, { exportedAt: now().toISOString(), ...db.exportSubject(subjectId) }, cors);
      if (req.method === "DELETE") return send(res, 200, { deleted: db.deleteSubject(subjectId) }, cors);
    }

    if (req.method === "GET" && path === "/api/stats") {
      const days = Math.min(365, Math.max(1, Number(url.searchParams.get("days") ?? 30) || 30));
      return send(res, 200, db.stats(new Date(now().getTime() - days * DAY).toISOString()), cors);
    }

    throw new HttpError(404, "No encontrado");
  }

  return async function handler(req, res) {
    const origin = req.headers.origin;
    const cors = {};
    if (origin && isAllowed(origin)) {
      Object.assign(cors, {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "600",
        Vary: "Origin",
      });
    }

    if (req.method === "OPTIONS") return send(res, cors["Access-Control-Allow-Origin"] ? 204 : 403, undefined, cors);
    // Petición desde una web no autorizada: se rechaza (evita que otro sitio borre o registre datos).
    if (origin && !isAllowed(origin)) return send(res, 403, { error: "Origen no permitido" });

    try {
      await route(req, res, cors);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      if (!res.headersSent) send(res, status, { error: status === 500 ? "Error interno" : err.message }, cors);
    }
  };
}

/** Borra lo que superó su plazo de conservación. */
export function purgeExpired(db, { eventsDays, consentDays, now = new Date() }) {
  return db.purge({
    eventsBefore: new Date(now.getTime() - eventsDays * DAY).toISOString(),
    consentsBefore: new Date(now.getTime() - consentDays * DAY).toISOString(),
  });
}

function start() {
  const port = Number(process.env.PORT ?? 8125);
  const db = openDatabase(process.env.DB_PATH ?? "/data/casa.db");
  const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const retention = {
    eventsDays: Number(process.env.EVENTS_RETENTION_DAYS ?? 90),
    consentDays: Number(process.env.CONSENT_RETENTION_DAYS ?? 730),
  };

  const runPurge = () => {
    const removed = purgeExpired(db, retention);
    if (removed.events || removed.consents) console.log(`Purga: ${removed.events} eventos, ${removed.consents} consentimientos`);
  };
  runPurge();
  setInterval(runPurge, DAY).unref();

  const server = http.createServer(createApp({ db, allowedOrigins }));
  server.listen(port, () => console.log(`casa-api escuchando en :${port} (orígenes: ${allowedOrigins.join(", ") || "ninguno"})`));

  const shutdown = () => server.close(() => {
    db.close();
    process.exit(0);
  });
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) start();
