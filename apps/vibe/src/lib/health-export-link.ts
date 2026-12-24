/**
 * Health Auto Export iOS deep link (official URL scheme).
 *
 * Build this in the browser only — never log it, never write it to
 * localStorage/sessionStorage, and never render it from a server component
 * (the one-time ingest token is in the query).
 *
 * Spec: datatype before workout options; headers are comma-separated
 * key/value pairs; `enabled` is omitted so it stays false until the member
 * reviews the automation in the app.
 */

export const HEALTH_EXPORT_SCHEME = "com.HealthExport://automation";

export function healthIngestUrl(siteUrl: string): string {
  return `${siteUrl.replace(/\/+$/, "")}/api/ingest/health`;
}

export function healthExportHeaderValue(token: string): string {
  return `Bearer ${token}`;
}

/**
 * Returns the one-tap iOS URL, or `null` when the token cannot be placed in
 * the comma-separated `headers` parameter (Health Auto Export splits on
 * commas).
 */
export function buildHealthExportDeepLink(opts: {
  ingestUrl: string;
  token: string;
}): string | null {
  const token = opts.token.trim();
  if (!token || token.includes(",")) return null;
  const ingestUrl = opts.ingestUrl.trim();
  if (!ingestUrl) return null;
  const url = encodeURIComponent(ingestUrl);
  const encodedToken = encodeURIComponent(token);
  return (
    `${HEALTH_EXPORT_SCHEME}` +
    `?url=${url}` +
    `&name=Vibe%20Split%20Workouts` +
    `&datatype=workouts` +
    `&format=json` +
    `&exportversion=v2` +
    `&period=previous7days` +
    `&batchrequests=true` +
    `&includeroutes=false` +
    `&includeworkoutmetadata=false` +
    `&headers=Authorization,Bearer%20${encodedToken}`
  );
}

export const HEALTH_EXPORT_CHECKLIST = [
  { label: "Workouts", value: "Workouts" },
  { label: "JSON", value: "JSON" },
  { label: "Version 2", value: "Version 2" },
  { label: "Batch requests: On", value: "On" },
  { label: "Include routes: Off", value: "Off" },
  { label: "Workout metrics: Off", value: "Off" },
] as const;
