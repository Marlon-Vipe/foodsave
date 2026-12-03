import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createApp, startApplication } from "../server.mjs";
import { openStore, hashPassword, verifyPassword } from "../store.mjs";
import { loadConfig } from "../config.mjs";
import { ensureAdministrator } from "../bootstrap.mjs";
import { createTelemetry, safeRoute } from "../telemetry.mjs";
const password = "Despliegue-prueba-2026!", hash = await hashPassword(password);
async function setup(t, runtime = {}) {
  const logs = [], app = await createApp({ database: ":memory:", origin: "http://localhost:3000", runtime, logSink: (row) => logs.push(row) });
  for (const role of ["administrador", "editor", "supervisor", "lector"]) app.db.prepare("INSERT INTO users(name,email,password,role) VALUES (?,?,?,?)").run(role, role + "@example.test", hash, role);
  app.server.listen(0, "127.0.0.1"); await once(app.server, "listening");
  let closed = false;
  const closeDB = () => { if (!closed) { app.db.close(); closed = true; } };
  t.after(async () => { await new Promise((r) => app.server.close(r)); closeDB(); });
  const request = async (path, session = {}, method = "GET", body) => {
    const r = await fetch(`http://127.0.0.1:${app.server.address().port}${path}`, { method, headers: { Origin: "http://localhost:3000", "Content-Type": "application/json", ...(session.cookie && { Cookie: session.cookie }), ...(session.csrf && { "X-CSRF-Token": session.csrf }) }, ...(body && { body: JSON.stringify(body) }) });
    const text = await r.text(); return { status: r.status, headers: r.headers, body: r.headers.get("content-type")?.includes("json") && text ? JSON.parse(text) : text };
  };
  const login = async (role = "administrador") => { const r = await request("/api/login", {}, "POST", { email: role + "@example.test", password }); assert.equal(r.status, 200); return { cookie: r.headers.get("set-cookie").split(";")[0], csrf: r.body.csrf }; };
  return { ...app, logs, request, login, closeDB };
}

test("GF-01 disponibilidad distingue proceso vivo y base no disponible sin revelar configuración", async (t) => {
  const s = await setup(t);
  for (const path of ["/health/live", "/health/ready"]) { const r = await s.request(path); assert.equal(r.status, 200); assert.deepEqual(r.body, { status: "ok" }); assert.match(r.headers.get("x-request-id"), /^[a-f0-9]{32}$/); }
  s.closeDB();
  assert.equal((await s.request("/health/live")).status, 200);
  const unavailable = await s.request("/health/ready"); assert.equal(unavailable.status, 503); assert.deepEqual(unavailable.body, { status: "unavailable" });
});

test("GF-02 solo administración ve configuración permitida, base y migraciones", async (t) => {
  const s = await setup(t, { environment: "staging", version: "1.1.0", build: "abc1234", registrationEnabled: false, persistentVolume: true });
  assert.equal((await s.request("/api/system/status")).status, 401);
  for (const role of ["editor", "supervisor", "lector"]) assert.equal((await s.request("/api/system/status", await s.login(role))).status, 403);
  const admin = await s.login(), r = await s.request("/api/system/status", admin);
  assert.equal(r.status, 200); assert.equal(r.body.environment, "staging"); assert.equal(r.body.build, "abc1234");
  assert.equal(r.body.database.connected, true); assert(r.body.database.migrations.includes("deployment-v1"));
  assert.deepEqual(Object.keys(r.body.configuration).sort(), ["origin", "registrationEnabled", "logLevel", "persistentVolume"].sort());
  assert(!JSON.stringify(r.body).includes(password));
  assert.equal((await s.request("/api/roles/editor", admin, "PUT", { permissions: ["system.read"] })).status, 400);
});

test("GF-03 error real de persistencia genera ID y evento sin cuerpo, cookie, query ni error SQL", async (t) => {
  const s = await setup(t), admin = await s.login();
  s.db.exec("CREATE TRIGGER test_failure BEFORE INSERT ON foods BEGIN SELECT RAISE(ABORT, 'sk-secret-sql-should-not-leak'); END");
  const r = await s.request("/api/inventory?access_token=query-secret", admin, "POST", { name: "Alimento privado", category: "Otros", quantity: 1, expires: "2099-01-01" });
  assert.equal(r.status, 500); assert.equal(r.body.error, "Error interno del servidor");
  assert.equal(r.body.requestId, r.headers.get("x-request-id"));
  const log = s.logs.find((row) => row.code === "REQUEST_FAILED"); assert(log); assert.equal(log.requestId, r.body.requestId);
  const serialized = JSON.stringify(s.logs);
  for (const value of [password, admin.cookie, admin.csrf, "query-secret", "Alimento privado", "sk-secret-sql", "administrador@example.test"]) assert(!serialized.includes(value), value);
  assert.equal(s.db.prepare("SELECT COUNT(*) n FROM runtime_events WHERE code='REQUEST_FAILED'").get().n, 1);
  assert.equal((await s.request("/health/ready")).status, 200);
});

test("GF-04 diagnóstico requiere permiso, CSRF y registra evento controlado sin interrumpir servicio", async (t) => {
  const s = await setup(t), admin = await s.login();
  assert.equal((await s.request("/api/system/diagnostic", { cookie: admin.cookie }, "POST", {})).status, 403);
  assert.equal((await s.request("/api/system/diagnostic", admin, "POST", { message: "no permitido" })).status, 400);
  const r = await s.request("/api/system/diagnostic", admin, "POST", {}); assert.equal(r.status, 200);
  assert.equal((await s.request("/health/ready")).status, 200);
  const status = (await s.request("/api/system/status", admin)).body;
  assert.equal(status.events[0].code, "DIAGNOSTIC_TEST"); assert.equal(status.events[0].request_id, r.body.requestId);
  assert.equal(s.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='system.diagnostic'").get().n, 1);
});

test("GF-05 configuración externa valida puerto, HTTPS, volumen, flags y no expone valores en errores", () => {
  const defaults = loadConfig({}); assert.equal(defaults.host, "127.0.0.1"); assert.equal(defaults.origin, "http://localhost:3000");
  const prod = { NODE_ENV: "production", DATABASE_PATH: "/data/app.sqlite", RAILWAY_PUBLIC_DOMAIN: "foodsave.example.test", RAILWAY_VOLUME_MOUNT_PATH: "/data", RAILWAY_ENVIRONMENT_ID: "example" };
  assert.equal(loadConfig(prod).origin, "https://foodsave.example.test"); assert.equal(loadConfig(prod).host, "0.0.0.0");
  for (const bad of [{ PORT: "0" }, { PORT: "3000wrong" }, { HOST: "arbitrary" }, { REGISTRATION_ENABLED: "yes" }, { LOG_LEVEL: "debug" }, { APP_ORIGIN: "http://user:secret@example.test" }, { APP_ORIGIN: "https://example.test/path" }, { APP_ORIGIN: "https://example.test?secret=x" }, { BUILD_SHA: "bad secret" }, { SHUTDOWN_TIMEOUT_MS: "1" }]) assert.throws(() => loadConfig(bad), /Configuración inválida/);
  for (const bad of [{ APP_ORIGIN: "http://foodsave.test" }, { DATABASE_PATH: "app.sqlite" }, { DATABASE_PATH: "/data-other/app.sqlite" }, { RAILWAY_VOLUME_MOUNT_PATH: "" }]) assert.throws(() => loadConfig({ ...prod, ...bad }), /Configuración inválida/);
  const child = spawnSync(process.execPath, ["server.mjs"], { cwd: new URL("../", import.meta.url), encoding: "utf8", env: { ...process.env, PORT: "secret-invalid-port", NODE_ENV: "development" } });
  assert.equal(child.status, 1); assert.match(child.stderr, /STARTUP_FAILED/); assert(!child.stderr.includes("secret-invalid-port"));
});

test("GF-06 administrador inicial se crea con hash, normaliza correo y nunca sobrescribe una cuenta existente", async () => {
  const db = openStore(":memory:");
  try {
    await assert.rejects(ensureAdministrator(db, {}), /Primer inicio/);
    assert.equal(await ensureAdministrator(db, { ADMIN_EMAIL: "  Admin@Example.test ", ADMIN_PASSWORD: password }), true);
    const first = db.prepare("SELECT * FROM users").get(); assert.equal(first.email, "admin@example.test"); assert.equal(await verifyPassword(password, first.password), true); assert.notEqual(first.password, password);
    assert.equal(await ensureAdministrator(db, { ADMIN_EMAIL: "different@example.test", ADMIN_PASSWORD: "Another-password-2026!" }), false);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM users").get().n, 1); assert.equal(db.prepare("SELECT password FROM users").get().password, first.password);
  } finally { db.close(); }
});

test("GF-07 reinicio conserva datos, eventos y permisos en la base configurada", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "foodsave-deploy-")); t.after(() => rm(directory, { recursive: true, force: true }));
  const probe = createServer().listen(0, "127.0.0.1"); await once(probe, "listening"); const port = probe.address().port; await new Promise((r) => probe.close(r));
  const config = loadConfig({ DATABASE_PATH: join(directory, "app.sqlite"), PORT: String(port), APP_ENV: "staging", LOG_LEVEL: "error" });
  let app = await startApplication(config);
  app.db.prepare("INSERT INTO users(name,email,password,role) VALUES ('Persistente','persist@example.test',?,'editor')").run(hash);
  app.telemetry.event("error", "DIAGNOSTIC_TEST");
  await Promise.all([app.shutdown(), app.shutdown()]);
  app = await startApplication(config);
  try {
    assert.equal(app.db.prepare("SELECT name FROM users").get().name, "Persistente");
    assert.equal(app.db.prepare("SELECT COUNT(*) n FROM runtime_events WHERE code='DIAGNOSTIC_TEST'").get().n, 1);
    assert.equal(app.db.prepare("SELECT COUNT(*) n FROM runtime_events WHERE code='APPLICATION_STARTED'").get().n, 2);
    assert.equal((await fetch(`http://127.0.0.1:${port}/health/ready`)).status, 200);
    assert.deepEqual(app.db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally { await app.shutdown(); }
});

test("GF-08 sondas aceptan GET/HEAD, rechazan escrituras y no requieren sesión", async (t) => {
  const s = await setup(t);
  for (const path of ["/health/live", "/health/ready"]) {
    const head = await s.request(path, {}, "HEAD"); assert.equal(head.status, 200); assert.equal(head.body, "");
    assert.equal((await s.request(path, {}, "POST", {})).status, 405);
  }
});

test("GF-09 registro acotado, niveles y fallos de almacenamiento no rompen el proceso", () => {
  const db = openStore(":memory:"), rows = [], telemetry = createTelemetry(db, { level: "error", sink: (row) => rows.push(row) });
  for (let n = 0; n < 205; n++) telemetry.event("info", "APPLICATION_STARTED");
  assert.equal(rows.length, 0); assert.equal(db.prepare("SELECT COUNT(*) n FROM runtime_events").get().n, 200);
  telemetry.event("error", "DIAGNOSTIC_TEST"); assert.equal(rows.length, 1);
  db.close(); assert.doesNotThrow(() => telemetry.event("error", "DIAGNOSTIC_TEST"));
  assert.equal(rows.at(-1).code, "EVENT_STORAGE_UNAVAILABLE");
  assert.equal(safeRoute("/api/users/123"), "/api/users/:id"); assert.equal(safeRoute("/api/users/secret-value"), "/unmatched");
});

test("GF-10 registro público deshabilitado por entorno conserva login y acceso autorizado", async (t) => {
  const s = await setup(t, { registrationEnabled: false });
  assert.equal((await s.request("/api/register", {}, "POST", { name: "Público", email: "public@example.test", password })).status, 403);
  const admin = await s.login(); assert.equal((await s.request("/api/me", admin)).status, 200);
  assert.equal(s.db.prepare("SELECT COUNT(*) n FROM users").get().n, 4);
});

test("GF-11 una URL malformada devuelve 400 y la siguiente consulta sigue disponible", async (t) => {
  const { request: nativeRequest } = await import("node:http");
  const s = await setup(t);
  const response = await new Promise((resolve, reject) => {
    const req = nativeRequest({ host: "127.0.0.1", port: s.server.address().port, path: "//[" }, (res) => { res.resume(); res.on("end", () => resolve(res.statusCode)); });
    req.on("error", reject); req.end();
  });
  assert.equal(response, 400); assert.equal((await s.request("/health/ready")).status, 200);
  assert.equal(s.db.prepare("SELECT code FROM runtime_events").get().code, "INVALID_REQUEST_TARGET");
});
