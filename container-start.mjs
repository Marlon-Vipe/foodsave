import { mkdir, chown } from "node:fs/promises";
import { dirname, relative } from "node:path";
import { loadConfig } from "./config.mjs";
import { runServer } from "./server.mjs";
try {
  const config = loadConfig();
  if (process.getuid?.() === 0) {
    const location = relative("/data", config.database);
    if (!location || location.startsWith("..")) throw new Error("El contenedor requiere DATABASE_PATH dentro de /data");
    await mkdir(dirname(config.database), { recursive: true });
    await chown(dirname(config.database), 1000, 1000);
    for (const file of [config.database, config.database + "-wal", config.database + "-shm"]) {
      try { await chown(file, 1000, 1000); } catch (error) { if (error.code !== "ENOENT") throw error; }
    }
    process.setgid(1000); process.setuid(1000);
  }
  await runServer();
} catch {
  process.stderr.write(JSON.stringify({ level: "error", code: "CONTAINER_START_FAILED", message: "Revisa variables obligatorias, volumen y permisos de /data" }) + "\n");
  process.exitCode = 1;
}
