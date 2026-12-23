// Base de datos de privacidad de Casa (SQLite, módulo nativo node:sqlite).
//
// Guarda dos cosas, y nada más:
//  - consents: cada decisión de consentimiento (prueba de consentimiento, art. 7 RGPD / Ley 21.719).
//  - events:   eventos de uso anónimos, solo si la persona aceptó "Análisis".
// No se guardan IPs, nombres, dispositivos de la casa ni el user agent (minimización de datos).
import { DatabaseSync } from "node:sqlite";

/** Migraciones versionadas: nunca editar una ya publicada, solo agregar nuevas al final. */
const MIGRATIONS = [
  `
  CREATE TABLE consents (
    id             TEXT PRIMARY KEY,
    subject_id     TEXT NOT NULL,
    policy_version TEXT NOT NULL,
    necessary      INTEGER NOT NULL DEFAULT 1 CHECK (necessary = 1),
    preferences    INTEGER NOT NULL CHECK (preferences IN (0, 1)),
    analytics      INTEGER NOT NULL CHECK (analytics IN (0, 1)),
    method         TEXT NOT NULL CHECK (method IN ('accept_all', 'reject_all', 'custom', 'withdraw')),
    created_at     TEXT NOT NULL
  );
  CREATE INDEX idx_consents_subject ON consents (subject_id, created_at);

  CREATE TABLE events (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_id TEXT NOT NULL,
    name       TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_events_subject ON events (subject_id);
  CREATE INDEX idx_events_created ON events (created_at);
  `,
];

function migrate(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)`);
  const current = db.prepare(`SELECT COALESCE(MAX(version), 0) AS v FROM schema_migrations`).get().v;
  for (let i = current; i < MIGRATIONS.length; i++) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[i]);
      db.prepare(`INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)`).run(i + 1, new Date().toISOString());
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
}

const toConsent = (row) =>
  row && {
    id: row.id,
    policyVersion: row.policy_version,
    choices: { necessary: true, preferences: row.preferences === 1, analytics: row.analytics === 1 },
    method: row.method,
    createdAt: row.created_at,
  };

/** Abre (o crea) la base de datos y devuelve las operaciones que usa el servidor. */
export function openDatabase(path) {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;");
  migrate(db);

  const q = {
    insertConsent: db.prepare(
      `INSERT INTO consents (id, subject_id, policy_version, preferences, analytics, method, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ),
    latestConsent: db.prepare(
      `SELECT * FROM consents WHERE subject_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1`,
    ),
    listConsents: db.prepare(`SELECT * FROM consents WHERE subject_id = ? ORDER BY created_at, rowid`),
    insertEvent: db.prepare(`INSERT INTO events (subject_id, name, created_at) VALUES (?, ?, ?)`),
    listEvents: db.prepare(`SELECT name, created_at FROM events WHERE subject_id = ? ORDER BY created_at, id`),
    deleteEvents: db.prepare(`DELETE FROM events WHERE subject_id = ?`),
    deleteConsents: db.prepare(`DELETE FROM consents WHERE subject_id = ?`),
    eventStats: db.prepare(
      `SELECT name, COUNT(*) AS count FROM events WHERE created_at >= ? GROUP BY name ORDER BY count DESC, name`,
    ),
    consentStats: db.prepare(
      `SELECT COUNT(*) AS subjects,
              COALESCE(SUM(c.preferences), 0) AS preferences,
              COALESCE(SUM(c.analytics), 0) AS analytics
         FROM consents c
        WHERE c.rowid = (SELECT c2.rowid FROM consents c2 WHERE c2.subject_id = c.subject_id
                          ORDER BY c2.created_at DESC, c2.rowid DESC LIMIT 1)`,
    ),
    purgeEvents: db.prepare(`DELETE FROM events WHERE created_at < ?`),
    // Conserva siempre la decisión vigente de cada persona; borra solo las reemplazadas y antiguas.
    purgeConsents: db.prepare(
      `DELETE FROM consents
        WHERE created_at < ?
          AND rowid <> (SELECT c2.rowid FROM consents c2 WHERE c2.subject_id = consents.subject_id
                         ORDER BY c2.created_at DESC, c2.rowid DESC LIMIT 1)`,
    ),
  };

  return {
    insertConsent({ id, subjectId, policyVersion, preferences, analytics, method, createdAt }) {
      q.insertConsent.run(id, subjectId, policyVersion, preferences ? 1 : 0, analytics ? 1 : 0, method, createdAt);
    },
    latestConsent: (subjectId) => toConsent(q.latestConsent.get(subjectId)),
    insertEvent: ({ subjectId, name, createdAt }) => q.insertEvent.run(subjectId, name, createdAt),
    exportSubject(subjectId) {
      return {
        subjectId,
        consents: q.listConsents.all(subjectId).map(toConsent),
        events: q.listEvents.all(subjectId).map((e) => ({ name: e.name, createdAt: e.created_at })),
      };
    },
    deleteSubject(subjectId) {
      db.exec("BEGIN");
      try {
        const events = Number(q.deleteEvents.run(subjectId).changes);
        const consents = Number(q.deleteConsents.run(subjectId).changes);
        db.exec("COMMIT");
        return { events, consents };
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
    stats(sinceIso) {
      const c = q.consentStats.get();
      return {
        since: sinceIso,
        events: q.eventStats.all(sinceIso).map((r) => ({ name: r.name, count: Number(r.count) })),
        consents: { subjects: Number(c.subjects), preferences: Number(c.preferences), analytics: Number(c.analytics) },
      };
    },
    purge({ eventsBefore, consentsBefore }) {
      return {
        events: Number(q.purgeEvents.run(eventsBefore).changes),
        consents: Number(q.purgeConsents.run(consentsBefore).changes),
      };
    },
    close: () => db.close(),
  };
}
