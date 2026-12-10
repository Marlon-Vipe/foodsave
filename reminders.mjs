import { createHash, randomUUID } from "node:crypto";
import { validDate } from "./finance-store.mjs";
import { collectLogisticsDashboard } from "./logistics-dashboard.mjs";

export function initializeReminders(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS reminder_preferences (
    user_id INTEGER PRIMARY KEY REFERENCES users(id), days INTEGER NOT NULL DEFAULT 7 CHECK(days BETWEEN 1 AND 30),
    browser_enabled INTEGER NOT NULL DEFAULT 0 CHECK(browser_enabled IN (0,1)),
    email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS personal_reminders (
    id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL,
    due_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS personal_reminders_owner ON personal_reminders(user_id,due_at);
    CREATE TABLE IF NOT EXISTS reminder_states (
    user_id INTEGER NOT NULL REFERENCES users(id), reminder_key TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('read','done','snoozed')),
    until_at INTEGER, updated_at INTEGER NOT NULL, PRIMARY KEY(user_id,reminder_key));
    INSERT OR IGNORE INTO schema_migrations(id) VALUES ('reminders-v1');`);
}
const keyFor = (value) => createHash("sha256").update(value).digest("hex");
export function reminderPreferences(db, user) {
  const p = db.prepare("SELECT * FROM reminder_preferences WHERE user_id=?").get(user.id);
  return { days: p?.days ?? 7, browser_enabled: Boolean(p?.browser_enabled), email: p?.email ?? user.email,
    phone: p?.phone ?? "", version: p?.version ?? 0 };
}
export function collectReminders(db, user, grants, now = Date.now()) {
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santo_Domingo" }).format(new Date(now));
  const preferences = reminderPreferences(db, user), alerts = [];
  const costs = grants.includes("finance.read");
  const lots = db.prepare(`SELECT f.*, c.unit_cost_cents FROM foods f LEFT JOIN lot_costs c ON c.food_id=f.id
    WHERE f.status='available' AND f.quantity>0 ORDER BY f.expires,f.id`).all();
  for (const lot of lots) {
    const days = Math.round((Date.parse(lot.expires) - Date.parse(date)) / 86400000);
    if (days > preferences.days) continue;
    const expired = days < 0;
    alerts.push({ id: keyFor(`${date}:expiry:${lot.id}:${lot.expires}`), kind: expired ? "expired" : "expiring",
      title: `${lot.name}: ${expired ? "vencido" : days === 0 ? "vence hoy" : `vence en ${days} días`}`,
      message: `${lot.quantity} unidades. Vencimiento: ${lot.expires}.${costs && lot.unit_cost_cents != null ? ` Valor registrado: RD$${(lot.quantity * lot.unit_cost_cents / 100).toFixed(2)}.` : ""}`,
      due_at: Date.parse(lot.expires + "T09:00:00-04:00"), page: grants.includes("logistics.read") ? "logistics" : "inventory",
      food_id: lot.id, urgent: expired || days <= 1 });
  }
  if (grants.includes("logistics.read")) {
    for (const a of collectLogisticsDashboard(db, date).alerts.filter((a) => a.kind === "low")) {
      alerts.push({ id: keyFor(`${date}:stock:${a.name}:${a.category}:${a.version}`), kind: "low", title: `Reponer ${a.name}`,
        message: `${a.available} unidades disponibles. Mínimo: ${a.minimum}. Faltan ${a.missing}.`, due_at: now, page: "logistics", urgent: true });
    }
  }
  for (const row of db.prepare("SELECT p.* FROM personal_reminders p WHERE user_id=? ORDER BY EXISTS(SELECT 1 FROM reminder_states s WHERE s.user_id=p.user_id AND s.reminder_key=p.id AND s.state='done'),due_at LIMIT 200").all(user.id)) {
    alerts.push({ id: row.id, kind: "personal", title: row.title, message: "Recordatorio personal", due_at: row.due_at,
      page: "reminders", urgent: row.due_at <= now });
  }
  const states = new Map(db.prepare("SELECT * FROM reminder_states WHERE user_id=?").all(user.id).map((s) => [s.reminder_key,s]));
  const items = alerts.map((a) => {
    const state = states.get(a.id);
    const status = state?.state === "snoozed" && state.until_at <= now ? "unread" : state?.state ?? "unread";
    return { ...a, status, snoozed_until: status === "snoozed" ? state.until_at : null,
      ready: status !== "done" && status !== "snoozed" && (a.kind !== "personal" || a.due_at <= now) };
  }).sort((a,b) => Number(b.urgent)-Number(a.urgent) || a.due_at-b.due_at || a.id.localeCompare(b.id));
  return { date, preferences, items, unread: items.filter((a) => a.ready && a.status === "unread").length,
    channels: { browser: "while_open", email: "draft", whatsapp: "draft", calendar: "ics" } };
}
const icsText = (s) => String(s).replace(/\\/g,"\\\\").replace(/\r\n|\r|\n/g,"\\n").replace(/;/g,"\\;").replace(/,/g,"\\,");
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
export function remindersCalendar(items, now=Date.now()) {
  const lines = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//FoodSave//Recordatorios//ES","CALSCALE:GREGORIAN","METHOD:PUBLISH"];
  for (const a of items.filter((a) => a.status !== "done")) {
    const due = a.snoozed_until ?? a.due_at;
    lines.push("BEGIN:VEVENT",`UID:${a.id}@foodsave.local`,`DTSTAMP:${stamp(now)}`,`DTSTART:${stamp(due)}`,
      `DTEND:${stamp(due+15*60000)}`,`SUMMARY:${icsText(a.title)}`,`DESCRIPTION:${icsText(a.message)}`,
      "BEGIN:VALARM","TRIGGER:-PT15M","ACTION:DISPLAY",`DESCRIPTION:${icsText(a.title)}`,"END:VALARM","END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  // RFC 5545: fold at 75 UTF-8 octets without splitting a Unicode code point.
  return lines.map((line) => { let out="", part=""; for (const c of line) {
    if (Buffer.byteLength(part+c)>75) { out+=part+"\r\n"; part=" "; } part+=c;
  } return out+part; }).join("\r\n")+"\r\n";
}
export function handleReminders(c) {
  const {path,req,res,db,user,body,fail,json,requirePermission,audit,transaction} = c;
  if (!path.startsWith("/api/reminders")) return false;
  requirePermission("inventory.read");
  const grants = JSON.parse(db.prepare("SELECT permissions FROM roles WHERE id=?").get(user.role).permissions);
  const collection = () => collectReminders(db,user,grants);
  if (path === "/api/reminders" && req.method === "GET") { json(200,collection()); return true; }
  if (path === "/api/reminders/calendar.ics" && req.method === "GET") {
    res.setHeader("Content-Type","text/calendar; charset=utf-8");
    res.setHeader("Content-Disposition",'attachment; filename="foodsave-recordatorios.ics"');
    res.end(remindersCalendar(collection().items)); return true;
  }
  if (path === "/api/reminders/preferences" && req.method === "PUT") {
    const {days,browser_enabled,email,phone,expected_version} = body;
    if (Object.keys(body).some((k)=>!["days","browser_enabled","email","phone","expected_version"].includes(k)) ||
      !Number.isInteger(days) || days<1 || days>30 || typeof browser_enabled!=="boolean" ||
      typeof email!=="string" || email.length>254 || (email!=="" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
      typeof phone!=="string" || (phone!=="" && !/^\+[1-9]\d{7,14}$/.test(phone)) || !Number.isInteger(expected_version) || expected_version<0)
      fail(400,"Revisa los días (1–30), correo y teléfono internacional, por ejemplo +18095551234");
    transaction(()=>{
      if (reminderPreferences(db,user).version!==expected_version) fail(409,"Las preferencias cambiaron. Actualiza antes de guardar");
      db.prepare(`INSERT INTO reminder_preferences(user_id,days,browser_enabled,email,phone) VALUES (?,?,?,?,?)
        ON CONFLICT(user_id) DO UPDATE SET days=excluded.days,browser_enabled=excluded.browser_enabled,
        email=excluded.email,phone=excluded.phone,version=reminder_preferences.version+1`)
        .run(user.id,days,Number(browser_enabled),email.trim(),phone);
      audit(user.id,"reminders.preferences.updated",user.id,req.socket.remoteAddress);
    });
    json(200,{preferences:reminderPreferences(db,user)});return true;
  }
  if (path === "/api/reminders/personal" && req.method === "POST") {
    const {title,due_at}=body;
    if (Object.keys(body).some(k=>!["title","due_at"].includes(k)) || typeof title!=="string" || title.trim().length<2 || title.length>140 ||
      typeof due_at!=="string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(due_at) ||
      !validDate(due_at.slice(0,10)) || Number(due_at.slice(11,13))>23 ||
      !Number.isFinite(Date.parse(due_at)) || Date.parse(due_at)<Date.now()-60000 || Date.parse(due_at)>Date.now()+366*86400000)
      fail(400,"Escribe un título de 2–140 caracteres y una fecha futura de hasta un año");
    if (db.prepare("SELECT count(*) n FROM personal_reminders p WHERE user_id=? AND NOT EXISTS(SELECT 1 FROM reminder_states s WHERE s.user_id=p.user_id AND s.reminder_key=p.id AND s.state='done')").get(user.id).n>=100)
      fail(409,"Completa recordatorios pendientes antes de crear más (máximo 100)");
    const id=randomUUID();
    transaction(()=>{db.prepare("INSERT INTO personal_reminders VALUES (?,?,?,?,?)").run(id,user.id,title.trim(),Date.parse(due_at),Date.now());
      audit(user.id,"reminder.created",id,req.socket.remoteAddress);});
    json(201,{id});return true;
  }
  const match = /^\/api\/reminders\/([^/]+)\/state$/.exec(path);
  if (match && req.method === "PATCH") {
    const {state,minutes}=body;
    if (Object.keys(body).some(k=>!["state","minutes"].includes(k)) || !["read","done","snoozed"].includes(state) ||
      (state==="snoozed" ? ![15,60,1440].includes(minutes) : minutes!==undefined)) fail(400,"Estado o duración no válidos");
    if (!collection().items.some(a=>a.id===match[1])) fail(404,"Recordatorio no disponible");
    const until=state==="snoozed" ? Date.now()+minutes*60000 : null;
    transaction(()=>{db.prepare(`INSERT INTO reminder_states VALUES (?,?,?,?,?) ON CONFLICT(user_id,reminder_key)
      DO UPDATE SET state=excluded.state,until_at=excluded.until_at,updated_at=excluded.updated_at`).run(user.id,match[1],state,until,Date.now());
      audit(user.id,"reminder."+state,match[1],req.socket.remoteAddress);});
    json(200,{state,until_at:until});return true;
  }
  fail(404,"Recurso de recordatorios no encontrado");
}
