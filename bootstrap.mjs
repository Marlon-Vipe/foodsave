import { hashPassword } from "./store.mjs";
export async function ensureAdministrator(db, env = process.env) {
  if (db.prepare("SELECT 1 FROM users WHERE role='administrador' AND active=1").get()) return false;
  const email = env.ADMIN_EMAIL?.trim().toLowerCase(), password = env.ADMIN_PASSWORD;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !password || password.length < 12 || password.length > 128)
    throw new Error("Primer inicio: configura ADMIN_EMAIL y ADMIN_PASSWORD (12–128 caracteres)");
  if (db.prepare("SELECT 1 FROM users WHERE email=?").get(email)) throw new Error("La cuenta de inicio ya existe sin acceso administrativo; revisa la configuración");
  const hash = await hashPassword(password);
  db.prepare("INSERT INTO users(name,email,password,role) VALUES (?,?,?,'administrador')").run("Administración FoodSave", email, hash);
  return true;
}
