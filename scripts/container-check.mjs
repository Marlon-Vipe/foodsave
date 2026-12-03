import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID, randomBytes } from "node:crypto";
import { mkdtemp, writeFile, rm, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
const name = "foodsave-check-" + randomUUID(), volume = name + "-data";
const temporary = await mkdtemp(join(tmpdir(), "foodsave-container-"));
const password = randomBytes(18).toString("hex"), origin = "https://foodsave.example.test";
const docker = (...args) => {
  const r = spawnSync("docker", args, { encoding: "utf8", timeout: 120000 });
  if (r.status !== 0) throw new Error("Falló Docker " + args[0] + ": " + (r.stderr || r.error?.message || "error"));
  return r.stdout.trim();
};
let container = false, createdVolume = false;
try {
  const envfile = join(temporary, "runtime.env");
  await writeFile(envfile, `APP_ORIGIN=${origin}\nAPP_ENV=staging\nADMIN_EMAIL=container@example.test\nADMIN_PASSWORD=${password}\nREGISTRATION_ENABLED=false\nRAILWAY_VOLUME_MOUNT_PATH=/data\n`, { mode: 0o600 });
  docker("volume", "create", volume); createdVolume = true;
  docker("run", "-d", "--name", name, "--env-file", envfile, "-v", volume + ":/data", "-p", "127.0.0.1::3000", process.env.FOODSAVE_TEST_IMAGE ?? "foodsave:gestion-funcionalidades"); container = true;
  let base = "http://" + docker("port", name, "3000/tcp");
  const waitReady = async () => { for (let n = 0; n < 120; n++) { try { if ((await fetch(base + "/health/ready")).ok) return; } catch {} await new Promise((r) => setTimeout(r, 250)); } throw new Error("El contenedor no quedó disponible"); };
  const login = async () => {
    const r = await fetch(base + "/api/login", { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ email: "container@example.test", password }) });
    assert.equal(r.status, 200); assert(r.headers.get("set-cookie").includes("Secure"));
    return { cookie: r.headers.get("set-cookie").split(";")[0], csrf: (await r.json()).csrf };
  };
  await waitReady();
  const pid = docker("exec", name, "cat", "/proc/1/status"); assert.match(pid, /Uid:\s+1000\s+1000/);
  let session = await login();
  const diagnostic = await fetch(base + "/api/system/diagnostic", { method: "POST", headers: { Origin: origin, Cookie: session.cookie, "X-CSRF-Token": session.csrf, "Content-Type": "application/json" }, body: "{}" });
  assert.equal(diagnostic.status, 200); const requestId = (await diagnostic.json()).requestId;
  assert.equal((await fetch(base + "/api/register", { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: "{}" })).status, 403);
  docker("restart", name); base = "http://" + docker("port", name, "3000/tcp"); await waitReady(); session = await login();
  const status = await (await fetch(base + "/api/system/status", { headers: { Cookie: session.cookie } })).json();
  assert.equal(status.status, "ready"); assert.equal(status.environment, "staging"); assert.equal(status.configuration.persistentVolume, true);
  assert(status.events.some((event) => event.request_id === requestId && event.code === "DIAGNOSTIC_TEST"));
  assert.equal(status.events.filter((e) => e.code === "APPLICATION_STARTED").length, 2);
  const logs = docker("logs", name); assert(!logs.includes(password)); assert.match(logs, /DIAGNOSTIC_TEST/);
  const evidence = "docs/deployment/evidence"; await mkdir(evidence, { recursive: true });
  await writeFile(evidence + "/container-verification.json", JSON.stringify({ result: "passed", image: process.env.FOODSAVE_TEST_IMAGE ?? "foodsave:gestion-funcionalidades", nonRootPid1: true, healthReady: 200, httpsCookieSecure: true, externalConfiguration: true, publicRegistrationDisabled: true, databasePersistentAfterRestart: true, diagnosticPersisted: true, startupEvents: 2, secretsAbsentFromLogs: true, checkedAt: new Date().toISOString() }, null, 2) + "\n");
  console.log("Contenedor aprobado: usuario sin privilegios, salud, configuración externa, cookie Secure, volumen y diagnóstico persistentes después de reiniciar; sin credenciales en logs.");
} catch (error) {
  if (container) console.error(docker("logs", name).replaceAll(password, "[redacted]"));
  throw error;
} finally {
  if (container) docker("rm", "-f", name);
  if (createdVolume) docker("volume", "rm", volume);
  await rm(temporary, { recursive: true, force: true });
}
