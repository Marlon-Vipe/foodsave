const weights = { info: 0, warn: 1, error: 2 };
const segments = new Set("api system status diagnostic login logout register me users roles audit inventory reports operations logistics finance imports businesses licenses options export.csv usage.csv software targets assignments release projects indicators measurements start close cancel report print summary movements lots dashboard stock budget economic costs analyze confirm saving-advice :id".split(" "));
export function safeRoute(path) {
  const route = path.replace(/\/\d+(?=\/|$)/g, "/:id");
  if (route === "/" || ["/health/live", "/health/ready"].includes(route)) return route;
  if (route.startsWith("/api/") && route.split("/").slice(1).every((part) => segments.has(part))) return route;
  if (/^\/(?:app|style|system|finance|businesses|licenses|business-ui|product-imports|operations|logistics|logistics-dashboard|report)\.(?:js|css)$/.test(route)) return route;
  if (/^\/assets\/[a-f0-9]+\.svg$/.test(route)) return "/assets/:asset";
  return "/unmatched";
}
export function createTelemetry(db, { level = "info", sink = (row) => process.stdout.write(JSON.stringify(row) + "\n") } = {}) {
  const started = performance.now(), totals = { total: 0, errors: 0, rejected: 0 };
  const write = (severity, code, metadata = {}) => {
    const row = { timestamp: new Date().toISOString(), level: severity, code,
      ...(metadata.requestId && { requestId: metadata.requestId }), ...(metadata.method && { method: ["GET", "HEAD", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"].includes(metadata.method) ? metadata.method : "OTHER" }),
      ...(metadata.route && { route: safeRoute(metadata.route) }), ...(metadata.status && { status: metadata.status }),
      ...(metadata.durationMs !== undefined && { durationMs: metadata.durationMs }) };
    if (weights[severity] >= weights[level]) { try { sink(row); } catch {} }
    return row;
  };
  const event = (severity, code, metadata = {}) => {
    const row = write(severity, code, metadata);
    try {
      db.prepare("INSERT INTO runtime_events(code,level,request_id,method,route,status) VALUES (?,?,?,?,?,?)")
        .run(code, severity, row.requestId ?? null, row.method ?? null, row.route ?? null, row.status ?? null);
      db.exec("DELETE FROM runtime_events WHERE id NOT IN (SELECT id FROM runtime_events ORDER BY id DESC LIMIT 200)");
    } catch { write("error", "EVENT_STORAGE_UNAVAILABLE"); }
  };
  return { event, uptime: () => (performance.now() - started) / 1000, metrics: () => ({ ...totals }),
    request({ status, path, method, requestId, durationMs }) {
      totals.total++; if (status >= 500) totals.errors++; else if (status >= 400) totals.rejected++;
      if (!path.startsWith("/health/") || status >= 400) write(status >= 500 ? "error" : status >= 400 ? "warn" : "info", "HTTP_REQUEST", { status, route: path, method, requestId, durationMs });
    },
  };
}
