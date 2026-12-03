import { isAbsolute, relative, sep, resolve } from "node:path";
import { readFileSync } from "node:fs";
const packageVersion = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;
const invalid = (key) => { throw new Error("Configuración inválida: " + key); };
export function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV ?? "development";
  if (!["development", "test", "production"].includes(nodeEnv)) invalid("NODE_ENV");
  const production = nodeEnv === "production";
  const port = Number(env.PORT ?? 3000);
  if (!/^\d+$/.test(String(env.PORT ?? 3000)) || !Number.isInteger(port) || port < 1 || port > 65535) invalid("PORT");
  const host = env.HOST ?? (production ? "0.0.0.0" : "127.0.0.1");
  if (!["127.0.0.1", "0.0.0.0", "::1", "::"].includes(host)) invalid("HOST");
  const environment = env.APP_ENV ?? (production ? "production" : "local");
  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(environment)) invalid("APP_ENV");
  const source = env.APP_ORIGIN ?? (env.RAILWAY_PUBLIC_DOMAIN ? "https://" + env.RAILWAY_PUBLIC_DOMAIN : production ? "" : `http://localhost:${port}`);
  let origin;
  try { const url = new URL(source); if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== "/") invalid("APP_ORIGIN"); origin = url.origin; }
  catch { invalid("APP_ORIGIN"); }
  if (production && !origin.startsWith("https://")) invalid("APP_ORIGIN (HTTPS requerido)");
  const database = env.DATABASE_PATH ?? "app.sqlite";
  if (!database || database === ":memory:" || (production && !isAbsolute(database))) invalid("DATABASE_PATH");
  const mount = env.RAILWAY_VOLUME_MOUNT_PATH;
  if (env.RAILWAY_ENVIRONMENT_ID && !mount) invalid("RAILWAY_VOLUME_MOUNT_PATH (volumen requerido)");
  if (mount) { const path = relative(resolve(mount), resolve(database)); if (!path || path.startsWith(".." + sep) || path === ".." || isAbsolute(path)) invalid("DATABASE_PATH (fuera del volumen)"); }
  const registration = env.REGISTRATION_ENABLED ?? "true";
  if (!["true", "false"].includes(registration)) invalid("REGISTRATION_ENABLED");
  const logLevel = env.LOG_LEVEL ?? "info";
  if (!["info", "warn", "error"].includes(logLevel)) invalid("LOG_LEVEL");
  const shutdownTimeout = Number(env.SHUTDOWN_TIMEOUT_MS ?? 10000);
  if (!Number.isInteger(shutdownTimeout) || shutdownTimeout < 1000 || shutdownTimeout > 30000) invalid("SHUTDOWN_TIMEOUT_MS");
  const version = env.APP_VERSION ?? packageVersion;
  if (!/^[a-zA-Z0-9._-]{1,50}$/.test(version)) invalid("APP_VERSION");
  const build = env.BUILD_SHA ?? env.RAILWAY_GIT_COMMIT_SHA ?? "unknown";
  if (build !== "unknown" && !/^[a-f0-9]{7,40}$/i.test(build)) invalid("BUILD_SHA");
  return Object.freeze({ nodeEnv, production, port, host, origin, environment, database, registrationEnabled: registration === "true", logLevel, shutdownTimeout, version, build, persistentVolume: Boolean(mount) });
}
