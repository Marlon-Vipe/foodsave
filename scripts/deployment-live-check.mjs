// Comprobación autorizada del entorno FoodSave. Credenciales solo desde archivo privado local.
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
const phase = process.argv[2];
assert(["before", "after"].includes(phase), "Indica before o after");
const credentials = JSON.parse(await readFile(process.env.FOODSAVE_CREDENTIALS_FILE ?? ".cloud-credentials.json", "utf8"));
const origin = process.env.FOODSAVE_LIVE_ORIGIN ?? "https://foodsave-web-production.up.railway.app";
assert(new URL(origin).protocol === "https:");
const directory = "docs/deployment/evidence"; await mkdir(directory, { recursive: true });
const before = phase === "after" ? JSON.parse(await readFile(directory + "/live-check-before.json", "utf8")) : null;
let cookie, csrf;
const request = async (path, method = "GET", body) => {
  const res = await fetch(origin + path, { method, signal: AbortSignal.timeout(15000), headers: { Origin: origin, "Content-Type": "application/json", ...(cookie && { Cookie: cookie }), ...(csrf && { "X-CSRF-Token": csrf }) }, ...(body && { body: JSON.stringify(body) }) });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: res.headers.get("content-type")?.includes("json") && text ? JSON.parse(text) : null };
};
for (let n = 0; n < 120; n++) {
  try { if ((await request("/health/ready")).status === 200) break; } catch {}
  if (n === 119) throw new Error("El entorno no respondió ready dentro del plazo");
  if (n % 15 === 0) console.log("Esperando disponibilidad del entorno...");
  await new Promise((r) => setTimeout(r, 2000));
}
assert.equal((await request("/health/live")).status, 200);
assert.equal((await request("/health/ready")).status, 200);
assert.equal((await request("/api/system/status")).status, 401);
const login = await request("/api/login", "POST", { email: credentials.email, password: credentials.password });
assert.equal(login.status, 200, "Login del entorno");
const flags = login.headers.get("set-cookie");
assert(flags.includes("Secure") && flags.includes("HttpOnly") && flags.includes("SameSite=Strict"));
cookie = flags.split(";")[0]; csrf = login.body.csrf;
try {
  const statusResponse = await request("/api/system/status"); assert.equal(statusResponse.status, 200);
  const status = statusResponse.body;
  assert.equal(status.status, "ready"); assert.equal(status.environment, "production"); assert.equal(status.version, "1.1.0");
  assert.equal(status.build, credentials.build); assert.equal(status.configuration.persistentVolume, true); assert.equal(status.configuration.registrationEnabled, false);
  assert.equal(status.database.connected, true); assert(status.database.migrations.includes("deployment-v1"));
  let food, diagnostic;
  if (phase === "before") {
    const response = await request("/api/inventory", "POST", { name: "Lote DEMO del despliegue", category: "Otros", quantity: 3, expires: "2027-01-31" }); assert.equal(response.status, 201);
    food = { id: response.body.id, name: "Lote DEMO del despliegue", quantity: 3 };
    const event = await request("/api/system/diagnostic", "POST", {}); assert.equal(event.status, 200);
    diagnostic = { requestId: event.body.requestId };
  } else { food = before.food; diagnostic = before.diagnostic; }
  const inventory = await request("/api/inventory"); assert.equal(inventory.status, 200);
  assert(inventory.body.foods.some((f) => f.id === food.id && f.name === food.name && f.quantity === food.quantity));
  const final = (await request("/api/system/status")).body;
  assert(final.events.some((event) => event.code === "DIAGNOSTIC_TEST" && event.request_id === diagnostic.requestId));
  const startupIds = final.events.filter((event) => event.code === "APPLICATION_STARTED").map((event) => event.id);
  if (phase === "after") {
    assert(startupIds.some((id) => !before.startupIds.includes(id)), "Debe existir un arranque nuevo");
    assert(startupIds.length >= 2, "Arranques conservados entre deployments");
  }
  const result = { result: "passed", phase, checkedAt: new Date().toISOString(), url: origin, sourceRevision: final.build, version: final.version, environment: final.environment,
    healthLive: 200, healthReady: 200, unauthorizedSystemStatus: 401, authorizedSystemStatus: 200,
    secureHttpOnlySameSiteCookie: true, externalConfiguration: final.configuration,
    database: final.database, food, diagnostic, startupIds, persistedAfterRedeploy: phase === "after" };
  await writeFile(directory + `/live-check-${phase}.json`, JSON.stringify(result, null, 2) + "\n");
  console.log("Comprobación HTTPS " + phase + " aprobada: acceso, configuración, SQL, escritura y evento" + (phase === "after" ? " conservados después del redeploy." : "."));
} finally { await request("/api/logout", "POST", {}); }
