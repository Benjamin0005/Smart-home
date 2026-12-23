// Pruebas de casa-api: npm run test:api  (node --test, sin dependencias)
import { after, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { openDatabase } from "./db.mjs";
import { createApp, purgeExpired } from "./server.mjs";

const ORIGIN = "http://casa.local:8123";
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

let server;
let base;
let db;
let clock;

before(async () => {
  db = openDatabase(":memory:");
  clock = new Date("2026-12-23T12:00:00Z");
  server = http.createServer(createApp({ db, allowedOrigins: [ORIGIN], now: () => clock }));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  db.close();
});

beforeEach(() => {
  db.deleteSubject(A);
  db.deleteSubject(B);
  clock = new Date("2026-12-23T12:00:00Z");
});

const api = (method, path, body, origin = ORIGIN) =>
  fetch(`${base}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const consent = (subjectId, preferences, analytics, method = "custom") =>
  api("POST", "/api/consents", { subjectId, policyVersion: "2026-12-23", choices: { preferences, analytics }, method });

describe("consentimientos", () => {
  test("registra una decisión válida", async () => {
    const res = await consent(A, true, false, "custom");
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.match(body.id, /^[0-9a-f-]{36}$/);
    assert.equal(res.headers.get("access-control-allow-origin"), ORIGIN);
  });

  test("rechaza datos inválidos", async () => {
    assert.equal((await api("POST", "/api/consents", { subjectId: "abc" })).status, 400);
    assert.equal((await consent(A, "sí", false)).status, 400);
    const badVersion = await api("POST", "/api/consents", {
      subjectId: A,
      policyVersion: "x",
      choices: { preferences: true, analytics: true },
      method: "custom",
    });
    assert.equal(badVersion.status, 400);
    assert.equal((await consent(A, true, true, "withdraw")).status, 400);
  });

  test("rechaza JSON roto y cuerpos enormes", async () => {
    const broken = await fetch(`${base}/api/consents`, { method: "POST", headers: { Origin: ORIGIN }, body: "{" });
    assert.equal(broken.status, 400);
    const huge = await api("POST", "/api/consents", { subjectId: A, pad: "x".repeat(10_000) }).catch(() => ({ status: 413 }));
    assert.equal(huge.status, 413);
  });
});

describe("eventos de análisis", () => {
  test("sin consentimiento no se guarda nada", async () => {
    assert.equal((await api("POST", "/api/events", { subjectId: A, name: "device_toggle" })).status, 403);
    await consent(A, true, false);
    assert.equal((await api("POST", "/api/events", { subjectId: A, name: "device_toggle" })).status, 403);
  });

  test("con consentimiento se guarda, y deja de guardarse al retirarlo", async () => {
    await consent(A, false, true, "custom");
    assert.equal((await api("POST", "/api/events", { subjectId: A, name: "device_toggle" })).status, 202);
    clock = new Date("2026-12-23T12:05:00Z");
    await consent(A, false, false, "withdraw");
    assert.equal((await api("POST", "/api/events", { subjectId: A, name: "device_toggle" })).status, 403);
    const data = await (await api("GET", `/api/subjects/${A}`)).json();
    assert.equal(data.events.length, 1);
  });

  test("valida el nombre del evento", async () => {
    await consent(A, false, true);
    assert.equal((await api("POST", "/api/events", { subjectId: A, name: "Patio encendido!" })).status, 400);
  });
});

describe("derechos de la persona", () => {
  test("exporta todos sus datos (acceso / portabilidad)", async () => {
    await consent(A, true, true, "accept_all");
    await api("POST", "/api/events", { subjectId: A, name: "tab_view" });
    const res = await api("GET", `/api/subjects/${A}`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.subjectId, A);
    assert.equal(data.consents.length, 1);
    assert.deepEqual(data.consents[0].choices, { necessary: true, preferences: true, analytics: true });
    assert.deepEqual(data.events.map((e) => e.name), ["tab_view"]);
  });

  test("borra todos sus datos (supresión) sin tocar los de otros", async () => {
    await consent(A, true, true, "accept_all");
    await consent(B, true, true, "accept_all");
    await api("POST", "/api/events", { subjectId: A, name: "tab_view" });
    const res = await api("DELETE", `/api/subjects/${A}`);
    assert.deepEqual((await res.json()).deleted, { events: 1, consents: 1 });
    const a = await (await api("GET", `/api/subjects/${A}`)).json();
    assert.equal(a.consents.length + a.events.length, 0);
    const b = await (await api("GET", `/api/subjects/${B}`)).json();
    assert.equal(b.consents.length, 1);
  });

  test("rechaza identificadores inválidos", async () => {
    assert.equal((await api("GET", "/api/subjects/..%2F..%2Fetc")).status, 400);
  });
});

describe("seguridad", () => {
  test("bloquea otros orígenes", async () => {
    assert.equal((await consent(A, true, true)).status, 201);
    const evil = await api("DELETE", `/api/subjects/${A}`, undefined, "https://malicioso.example");
    assert.equal(evil.status, 403);
    assert.equal(evil.headers.get("access-control-allow-origin"), null);
    const still = await (await api("GET", `/api/subjects/${A}`)).json();
    assert.equal(still.consents.length, 1, "los datos siguen ahí");
  });

  test("responde al preflight CORS solo para orígenes permitidos", async () => {
    assert.equal((await api("OPTIONS", "/api/consents")).status, 204);
    assert.equal((await api("OPTIONS", "/api/consents", undefined, "https://otro.example")).status, 403);
  });
});

describe("estadísticas y conservación", () => {
  test("estadísticas agregadas sin identificadores", async () => {
    await consent(A, true, true, "accept_all");
    await consent(B, false, false, "reject_all");
    await api("POST", "/api/events", { subjectId: A, name: "device_toggle" });
    await api("POST", "/api/events", { subjectId: A, name: "device_toggle" });
    const stats = await (await api("GET", "/api/stats?days=30")).json();
    assert.deepEqual(stats.events, [{ name: "device_toggle", count: 2 }]);
    assert.deepEqual(stats.consents, { subjects: 2, preferences: 1, analytics: 1 });
    assert.ok(!JSON.stringify(stats).includes(A));
  });

  test("la purga borra eventos vencidos y conserva la decisión vigente", async () => {
    clock = new Date("2024-01-01T00:00:00Z");
    await consent(A, true, true, "accept_all");
    await api("POST", "/api/events", { subjectId: A, name: "old_event" });
    clock = new Date("2024-02-01T00:00:00Z");
    await consent(A, false, false, "withdraw");
    clock = new Date("2026-12-23T12:00:00Z");
    await consent(B, true, true, "accept_all");

    const removed = purgeExpired(db, { eventsDays: 90, consentDays: 730, now: clock });
    assert.deepEqual(removed, { events: 1, consents: 1 });
    const a = await (await api("GET", `/api/subjects/${A}`)).json();
    assert.equal(a.consents.length, 1, "queda la decisión vigente (retiro)");
    assert.equal(a.consents[0].method, "withdraw");
  });
});
