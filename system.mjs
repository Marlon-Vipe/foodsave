import { basename } from "node:path";
export const systemPermissions = ["system.read", "system.manage"];
export function initializeSystem(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS runtime_events(
    id INTEGER PRIMARY KEY,code TEXT NOT NULL,level TEXT NOT NULL CHECK(level IN ('info','warn','error')),
    request_id TEXT,method TEXT,route TEXT,status INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  db.exec("BEGIN IMMEDIATE");
  try {
    if (db.prepare("INSERT OR IGNORE INTO schema_migrations(id) VALUES ('deployment-v1')").run().changes) {
      const row = db.prepare("SELECT permissions FROM roles WHERE id='administrador'").get();
      db.prepare("UPDATE roles SET permissions=? WHERE id='administrador'").run(JSON.stringify([...new Set([...JSON.parse(row.permissions), ...systemPermissions])]));
      db.exec("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role='administrador')");
    }
    db.exec("COMMIT");
  } catch (error) { db.exec("ROLLBACK"); throw error; }
}
export function readiness(db) {
  try { return Boolean(db.prepare("SELECT id FROM schema_migrations WHERE id='deployment-v1'").get()); }
  catch { return false; }
}
export function handleSystem(context, runtime, telemetry) {
  const { path, req, user, body, db, json, fail, requirePermission, audit, transaction } = context;
  if (!path.startsWith("/api/system")) return false;
  requirePermission("system.read");
  if (user.role !== "administrador") fail(403, "Solo administración puede consultar el sistema");
  if (path === "/api/system/status" && req.method === "GET") {
    const connected = readiness(db);
    json(connected ? 200 : 503, {
      status: connected ? "ready" : "unavailable", checkedAt: new Date().toISOString(),
      environment: runtime.environment, version: runtime.version, build: runtime.build,
      uptimeSeconds: Math.floor(telemetry.uptime()), requests: telemetry.metrics(),
      configuration: { origin: runtime.origin, registrationEnabled: runtime.registrationEnabled, logLevel: runtime.logLevel, persistentVolume: runtime.persistentVolume },
      database: { engine: "SQLite", file: runtime.database === ":memory:" ? ":memory:" : basename(runtime.database), connected,
        migrations: connected ? db.prepare("SELECT id FROM schema_migrations ORDER BY id").all().map((r) => r.id) : [] },
      events: connected ? db.prepare("SELECT * FROM runtime_events ORDER BY id DESC LIMIT 50").all() : [],
    }); return true;
  }
  if (path === "/api/system/diagnostic" && req.method === "POST") {
    requirePermission("system.manage");
    if (Object.keys(body).length) fail(400, "La prueba no recibe datos");
    transaction(() => audit(user.id, "system.diagnostic", "controlled", req.socket.remoteAddress));
    telemetry.event("error", "DIAGNOSTIC_TEST", { requestId: req.requestId, method: "POST", route: "/api/system/diagnostic", status: 200 });
    json(200, { ok: true, requestId: req.requestId, message: "Evento de diagnóstico registrado. La aplicación sigue disponible." }); return true;
  }
  fail(404, "Recurso del sistema no encontrado");
}
