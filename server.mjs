import { handleReminders } from "./reminders.mjs";
import { handleSystem, readiness } from "./system.mjs";
import { createTelemetry } from "./telemetry.mjs";
import { loadConfig } from "./config.mjs";
import { ensureAdministrator } from "./bootstrap.mjs";
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { handleBusinesses } from "./businesses.mjs";
import { handleLicenses } from "./licenses.mjs";
import { handleFinance } from "./finance.mjs";
import { handleFinanceAI } from "./finance-ai.mjs";
import { handleProductImports } from "./product-imports.mjs";
import { generateStructured } from "./ai-service.mjs";
import { createFoodLot, validateFood } from "./inventory-service.mjs";
import { foodCategories, handleLogistics, recordMovement, stockLimit } from "./logistics.mjs";
import { handleOperations } from "./operations.mjs";
import { collectReport, reportCSV, reportHTML } from "./reports.mjs";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  openStore,
  permissions,
  hashPassword,
  verifyPassword,
  publicUser,
  digest,
} from "./store.mjs";
export async function createApp({
  database = "app.sqlite",
  origin = "http://localhost:3000",
  secure = false,
  ai = generateStructured,
  runtime = {},
  logSink,
} = {}) {
  const db = openStore(database),
    dummy = await hashPassword(randomBytes(32).toString("hex"));
  const settings = { environment: "test", version: "1.1.0", build: "unknown", registrationEnabled: true, logLevel: "info", persistentVolume: false, ...runtime, origin, database };
  const telemetry = createTelemetry(db, { level: settings.logLevel, sink: logSink ?? (() => {}) });
  const audit = (actor, action, target, ip) =>
    db
      .prepare("INSERT INTO audit(actor_id,action,target,ip) VALUES (?,?,?,?)")
      .run(actor ?? null, action, String(target ?? ""), ip);
  const transaction = (fn) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  const fail = (status, message) => {
    throw Object.assign(new Error(message), { status });
  };
  const server = createServer(async (req, res) => {
    const started = performance.now();
    req.requestId = randomBytes(16).toString("hex");
    res.setHeader("X-Request-ID", req.requestId);
    let url;
    try { url = new URL(req.url, origin); }
    catch {
      telemetry.event("warn", "INVALID_REQUEST_TARGET", { requestId: req.requestId, route: "/unmatched", method: req.method, status: 400 });
      res.writeHead(400, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ error: "Ruta inválida", requestId: req.requestId })); return;
    }
    const ip = req.socket.remoteAddress, path = url.pathname;
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    res.once("finish", () => telemetry.request({ status: res.statusCode, path, method: req.method, requestId: req.requestId, durationMs: Math.round((performance.now() - started) * 100) / 100 }));
    const json = (status, data) => {
      const payload = JSON.stringify(data);
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": Buffer.byteLength(payload),
      });
      res.end(payload);
    };
    try {
      if (["/health/live", "/health/ready"].includes(path)) {
        if (!["GET", "HEAD"].includes(req.method)) { res.setHeader("Allow", "GET, HEAD"); fail(405, "Método no permitido"); }
        const ready = path.endsWith("live") || readiness(db);
        const status = ready ? 200 : 503;
        if (req.method === "HEAD") { res.writeHead(status); res.end(); }
        else json(status, { status: ready ? "ok" : "unavailable" });
        return;
      }
      if (!path.startsWith("/api/")) {
        if (req.method !== "GET") fail(405, "Método no permitido");
        const files = {
          "/": "index.html",
          "/app.js": "app.js",
          "/reminders.js": "reminders.js",
          "/system.js": "system.js",
          "/finance.js": "finance.js",
          "/businesses.js": "businesses.js",
          "/licenses.js": "licenses.js",
          "/business-ui.js": "business-ui.js",
          "/product-imports.js": "product-imports.js",
          "/operations.js": "operations.js",
          "/logistics.js": "logistics.js",
          "/logistics-dashboard.js": "logistics-dashboard.js",
          "/style.css": "style.css",
          "/report.css": "report.css",
          "/report.js": "report.js",
        };
        if (/^\/assets\/[a-f0-9]+\.svg$/.test(path))
          files[path] = path.slice(1);
        if (!files[path]) fail(404, "Página no encontrada");
        const content = await readFile(
          new URL("./public/" + files[path], import.meta.url),
        );
        res.setHeader(
          "Content-Type",
          path.endsWith(".svg")
            ? "image/svg+xml"
            : path.endsWith(".js")
              ? "text/javascript"
              : path.endsWith(".css")
                ? "text/css"
                : "text/html; charset=utf-8",
        );
        res.end(content);
        return;
      }
      if (path === "/api/register" && !settings.registrationEnabled) fail(403, "El registro público está deshabilitado en este entorno");
      let body = {};
      if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
        if (req.headers.origin !== origin) fail(403, "Origen no autorizado");
        if (!String(req.headers["content-type"]).startsWith("application/json"))
          fail(415, "Se requiere JSON");
        let raw = "";
        for await (const part of req) {
          raw += part;
          const limit = path === "/api/imports/analyze" ? 4500000 : path === "/api/imports/confirm" ? 65536 : 16384;
          if (Buffer.byteLength(raw) > limit)
            fail(413, "Solicitud demasiado grande");
        }
        try {
          body = raw ? JSON.parse(raw) : {};
        } catch {
          fail(400, "JSON inválido");
        }
        if (!body || Array.isArray(body) || typeof body !== "object")
          fail(400, "Solicitud inválida");
      }
      const cookie = String(req.headers.cookie ?? "")
        .split(";")
        .map((x) => x.trim())
        .find((x) => x.startsWith("session="))
        ?.slice(8);
      const session = cookie
        ? db
            .prepare(
              "SELECT s.*,u.active FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?",
            )
            .get(digest(cookie), Date.now())
        : null;
      const user = session?.active
        ? db.prepare("SELECT * FROM users WHERE id=?").get(session.user_id)
        : null;
      const granted = user
        ? JSON.parse(
            db
              .prepare("SELECT permissions FROM roles WHERE id=?")
              .get(user.role).permissions,
          )
        : [];
      const requirePermission = (p) => {
        if (!user) fail(401, "Inicia sesión para continuar");
        if (!granted.includes(p)) {
          audit(user.id, "access.denied", p, ip);
          fail(403, "No tienes permiso para esta funcionalidad");
        }
      };
      const rateLimit = (key) => {
        const now = Date.now(),
          row = db.prepare("SELECT * FROM attempts WHERE key=?").get(key);
        if (row && row.reset_at > now && row.count >= 8)
          fail(429, "Demasiados intentos. Intenta dentro de 15 minutos");
        db.prepare(
          "INSERT INTO attempts VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN reset_at<=? THEN 1 ELSE count+1 END,reset_at=CASE WHEN reset_at<=? THEN excluded.reset_at ELSE reset_at END",
        ).run(key, now + 900000, now, now);
      };
      if (
        req.method === "POST" &&
        ["/api/register", "/api/login"].includes(path)
      ) {
        if (typeof body.email !== "string" || typeof body.password !== "string")
          fail(400, "Correo y contraseña son obligatorios");
        const email = body.email.trim().toLowerCase(),
          password = body.password;
        if (
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          email.length > 254 ||
          password.length > 128
        )
          fail(400, "Credenciales inválidas");
        const prefix = path === "/api/login" ? "login:" : "register:";
        const attemptKeys = [prefix + "ip:" + ip, prefix + "email:" + email];
        for (const key of attemptKeys) rateLimit(key);
        if (path === "/api/register") {
          if (
            typeof body.name !== "string" ||
            body.name.trim().length < 2 ||
            body.name.length > 100 ||
            password.length < 12
          )
            fail(
              400,
              "Nombre: 2–100 caracteres. Contraseña: 12–128 caracteres",
            );
          const hash = await hashPassword(password);
          let id;
          try {
            id = transaction(() => {
              const result = db
                .prepare(
                  "INSERT INTO users(name,email,password,role) VALUES (?,?,?,'lector')",
                )
                .run(body.name.trim(), email, hash);
              audit(
                Number(result.lastInsertRowid),
                "user.registered",
                result.lastInsertRowid,
                ip,
              );
              return Number(result.lastInsertRowid);
            });
          } catch (e) {
            if (
              e.code?.startsWith("ERR_SQLITE") &&
              String(e.message).includes("UNIQUE")
            )
              fail(409, "No se pudo registrar este correo");
            throw e;
          }
          json(201, {
            user: publicUser(
              db.prepare("SELECT * FROM users WHERE id=?").get(id),
            ),
          });
          return;
        }
        let candidate = db
          .prepare("SELECT * FROM users WHERE email=?")
          .get(email);
        const valid = await verifyPassword(
          password,
          candidate?.password ?? dummy,
        );
        candidate = candidate
          ? db.prepare("SELECT * FROM users WHERE id=?").get(candidate.id)
          : null;
        if (!candidate || !valid || !candidate.active) {
          audit(null, "login.failed", email, ip);
          fail(401, "Correo o contraseña incorrectos");
        }
        const token = randomBytes(32).toString("hex"),
          csrf = randomBytes(32).toString("hex");
        transaction(() => {
          db.prepare("INSERT INTO sessions VALUES (?,?,?,?)").run(
            digest(token),
            candidate.id,
            csrf,
            Date.now() + 8 * 3600000,
          );
          // Successful authentication does not consume the failed-attempt budget.
          // Preserve failures from other requests, including concurrent ones.
          for (const key of attemptKeys)
            db.prepare(
              "UPDATE attempts SET count=MAX(0,count-1) WHERE key=?",
            ).run(key);
          audit(candidate.id, "login.succeeded", candidate.id, ip);
        });
        res.setHeader(
          "Set-Cookie",
          `session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secure ? "; Secure" : ""}`,
        );
        json(200, {
          user: publicUser(candidate),
          csrf,
          permissions: JSON.parse(
            db
              .prepare("SELECT permissions FROM roles WHERE id=?")
              .get(candidate.role).permissions,
          ),
        });
        return;
      }
      if (!user) fail(401, "Inicia sesión para continuar");
      if (
        !["GET", "HEAD"].includes(req.method) &&
        req.headers["x-csrf-token"] !== session.csrf
      )
        fail(403, "Token de seguridad inválido");
      const context = {
        req,
        res,
        path,
        url,
        db,
        user,
        body,
        requirePermission,
        audit,
        transaction,
        json,
        fail,
      };
      if (handleReminders(context) || await handleProductImports(context, ai) || await handleFinanceAI(context, ai) ||
          handleSystem(context, settings, telemetry) || handleBusinesses(context) || handleLicenses(context) || handleFinance(context) || handleOperations(context) || handleLogistics(context)) return;
      if (path === "/api/me" && req.method === "GET") {
        json(200, {
          user: publicUser(user),
          csrf: session.csrf,
          permissions: granted,
        });
        return;
      }
      if (path === "/api/logout" && req.method === "POST") {
        transaction(() => {
          db.prepare("DELETE FROM sessions WHERE token=?").run(session.token);
          audit(user.id, "logout", user.id, ip);
        });
        res.setHeader(
          "Set-Cookie",
          "session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
        );
        json(200, { ok: true });
        return;
      }
      if (path === "/api/users" && req.method === "GET") {
        requirePermission("users.read");
        json(200, {
          users: db
            .prepare(
              "SELECT id,name,email,role,active,created_at FROM users ORDER BY id DESC",
            )
            .all(),
        });
        return;
      }
      if (/^\/api\/users\/\d+$/.test(path) && req.method === "PATCH") {
        requirePermission("users.manage");
        const id = Number(path.split("/").pop()),
          target = db.prepare("SELECT * FROM users WHERE id=?").get(id);
        if (!target) fail(404, "Usuario no encontrado");
        if (
          Object.keys(body).some((k) => !["role", "active"].includes(k)) ||
          !Object.keys(body).length
        )
          fail(400, "Solo se admiten rol y estado");
        if (body.role !== undefined && typeof body.role !== "string")
          fail(400, "Rol inválido");
        if (
          body.role !== undefined &&
          !db.prepare("SELECT id FROM roles WHERE id=?").get(body.role)
        )
          fail(400, "Rol inválido");
        if (body.active !== undefined && typeof body.active !== "boolean")
          fail(400, "Estado inválido");
        const role = body.role ?? target.role,
          active =
            body.active === undefined ? target.active : Number(body.active);
        if (id === user.id && (role !== user.role || !active))
          fail(409, "No puedes retirar tu propio acceso administrativo");
        if (
          target.role === "administrador" &&
          target.active &&
          (role !== "administrador" || !active) &&
          db
            .prepare(
              "SELECT COUNT(*) n FROM users WHERE role='administrador' AND active=1",
            )
            .get().n <= 1
        )
          fail(409, "Debe existir un administrador activo");
        transaction(() => {
          db.prepare("UPDATE users SET role=?,active=? WHERE id=?").run(
            role,
            active,
            id,
          );
          db.prepare("DELETE FROM sessions WHERE user_id=?").run(id);
          audit(
            user.id,
            "user.updated",
            JSON.stringify({ id, role, active }),
            ip,
          );
        });
        json(200, { ok: true });
        return;
      }
      if (path === "/api/roles" && req.method === "GET") {
        requirePermission("roles.manage");
        json(200, {
          roles: db
            .prepare("SELECT * FROM roles")
            .all()
            .map((r) => ({ ...r, permissions: JSON.parse(r.permissions) })),
          permissions,
        });
        return;
      }
      if (path.startsWith("/api/roles/") && req.method === "PUT") {
        requirePermission("roles.manage");
        const id = path.split("/").pop();
        if (id === "administrador")
          fail(409, "El rol administrador conserva todos los permisos");
        if (!db.prepare("SELECT id FROM roles WHERE id=?").get(id))
          fail(404, "Rol no encontrado");
        if (
          !Array.isArray(body.permissions) ||
          body.permissions.some((p) => !permissions.includes(p))
        )
          fail(400, "Permisos inválidos");
        if (
          body.permissions.some((p) =>
            ["users.manage", "roles.manage", "system.read", "system.manage"].includes(p),
          )
        )
          fail(
            400,
            "La administración de seguridad está reservada al administrador",
          );
        transaction(() => {
          db.prepare("UPDATE roles SET permissions=? WHERE id=?").run(
            JSON.stringify([...new Set(body.permissions)]),
            id,
          );
          db.prepare(
            "DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role=?)",
          ).run(id);
          audit(
            user.id,
            "role.updated",
            JSON.stringify({ id, permissions: body.permissions }),
            ip,
          );
        });
        json(200, { ok: true });
        return;
      }
      if (path === "/api/audit" && req.method === "GET") {
        requirePermission("audit.read");
        json(200, {
          events: db
            .prepare(
              "SELECT a.*,u.name actor FROM audit a LEFT JOIN users u ON a.actor_id=u.id ORDER BY a.id DESC LIMIT 200",
            )
            .all(),
        });
        return;
      }
      if (path === "/api/inventory" && req.method === "GET") {
        requirePermission("inventory.read");
        json(200, {
          foods: db
            .prepare(
              granted.includes("finance.read")
                ? "SELECT f.*,c.unit_cost_cents FROM foods f LEFT JOIN lot_costs c ON c.food_id=f.id WHERE f.status='available' ORDER BY f.expires,f.id"
                : "SELECT * FROM foods WHERE status='available' ORDER BY expires,id",
            )
            .all(),
        });
        return;
      }
      if (path === "/api/inventory" && req.method === "POST") {
        requirePermission("inventory.manage");
        if (body.unit_cost_cents !== undefined && body.unit_cost_cents !== null) requirePermission("finance.manage");
        validateFood(body, fail);
        const id = transaction(() => createFoodLot(db, { ...body, imported: false }, user.id, audit, ip, fail));
        json(201, { id });
        return;
      }
      if (/^\/api\/inventory\/\d+$/.test(path) && req.method === "PATCH") {
        requirePermission("inventory.manage");
        const id = Number(path.split("/").pop());
        if (!["consumed", "wasted"].includes(body.status))
          fail(400, "Estado inválido");
        transaction(() => {
          const lot = db.prepare("SELECT quantity FROM foods WHERE id=? AND status='available'").get(id);
          if (!lot) fail(404, "Alimento no disponible");
          db.prepare("UPDATE foods SET status=?,quantity=0 WHERE id=?").run(body.status, id);
          if (lot.quantity > 0)
            recordMovement(db, { foodId: id, type: "exit", source: "inventory", before: lot.quantity, after: 0,
              reason: body.status === "consumed" ? "Consumo desde inventario" : "Descarte desde inventario", actor: user.id });
          audit(user.id, "food." + body.status, id, ip);
        });
        json(200, { ok: true });
        return;
      }
      if (
        ["/api/reports/export.csv", "/api/reports/print"].includes(path) &&
        req.method === "GET"
      ) {
        requirePermission("reports.read");
        const report = collectReport(db, user);
        const csv = path.endsWith(".csv");
        audit(
          user.id,
          "report.generated",
          JSON.stringify({
            format: csv ? "csv" : "print",
            records: report.foods.length,
          }),
          ip,
        );
        res.setHeader(
          "Content-Type",
          csv ? "text/csv; charset=utf-8" : "text/html; charset=utf-8",
        );
        if (csv)
          res.setHeader(
            "Content-Disposition",
            `attachment; filename="foodsave-reporte-${report.generatedAt.slice(0, 10)}.csv"`,
          );
        res.end(csv ? reportCSV(report) : reportHTML(report));
        return;
      }
      if (path === "/api/reports" && req.method === "GET") {
        requirePermission("reports.read");
        json(200, {
          summary: db
            .prepare("SELECT status,COUNT(*) count FROM foods GROUP BY status")
            .all(),
          history: db
            .prepare(
              "SELECT id,name,category,status,expires FROM foods WHERE status!='available' ORDER BY id DESC LIMIT 100",
            )
            .all(),
        });
        return;
      }
      fail(404, "Recurso no encontrado");
    } catch (error) {
      if (!error.status) telemetry.event("error", "REQUEST_FAILED", { requestId: req.requestId, route: path, method: req.method, status: 500 });
      json(error.status ?? 500, {
        error: error.status ? error.message : "Error interno del servidor",
        requestId: req.requestId,
      });
    }
  });
  return { server, db, telemetry };
}
export async function startApplication(config = loadConfig()) {
  await mkdir(dirname(config.database), { recursive: true });
  const app = await createApp({ database: config.database, origin: config.origin, secure: config.origin.startsWith("https://"), runtime: config,
    logSink: (row) => process.stdout.write(JSON.stringify(row) + "\n") });
  try {
    if (config.production) await ensureAdministrator(app.db);
    await new Promise((resolve, reject) => { app.server.once("error", reject); app.server.listen(config.port, config.host, resolve); });
    app.telemetry.event("info", "APPLICATION_STARTED");
  } catch (error) { app.db.close(); throw error; }
  let closing;
  app.shutdown = () => closing ??= new Promise((resolve) => {
    app.telemetry.event("info", "APPLICATION_STOPPING");
    const timeout = setTimeout(() => app.server.closeAllConnections(), config.shutdownTimeout);
    timeout.unref();
    app.server.close(() => { clearTimeout(timeout); app.db.close(); resolve(); });
    app.server.closeIdleConnections();
  });
  return app;
}
export async function runServer() {
  try {
    const app = await startApplication();
    for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => { app.shutdown().catch(() => { process.exitCode = 1; }); });
  } catch (error) {
    const message = error.message.startsWith("Configuración inválida:") || error.message.startsWith("Primer inicio:") ? error.message : "No se pudo iniciar la aplicación; revisa configuración y almacenamiento";
    process.stderr.write(JSON.stringify({ level: "error", code: "STARTUP_FAILED", message }) + "\n");
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await runServer();
