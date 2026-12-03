// Sends application errors to Sentry (free plan e-mails the owner when a new
// error appears). Nothing is sent until SENTRY_DSN is set in Vercel.
// Only technical details are sent: no e-mail addresses, tokens or report data.
import crypto from "node:crypto";

const MAX_TEXT = 4000;
const SECRET_PATTERNS = [
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]"],
  [/\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[token]"],
  [/\b(eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+)/g, "[jwt]"],
  [/\b(sk|rk|pk)_(live|test)_[A-Za-z0-9]+/g, "[stripe-key]"],
  [/\b(sb_secret|sb_publishable|whsec)_[A-Za-z0-9_-]+/g, "[secret]"],
];

export function scrubText(value, limit = MAX_TEXT) {
  let text = String(value ?? "");
  for (const [pattern, replacement] of SECRET_PATTERNS) text = text.replace(pattern, replacement);
  return text.slice(0, limit);
}

export function scrubPath(value) {
  try {
    const url = new URL(String(value || ""), "https://metrixiq.local");
    // Keep the page and the app view, drop every other query value.
    const view = url.searchParams.get("view");
    return url.pathname.slice(0, 200) + (view ? "?view=" + encodeURIComponent(view.slice(0, 60)) : "");
  } catch {
    return "";
  }
}

export function parseDsn(dsn) {
  try {
    const url = new URL(String(dsn || ""));
    const projectId = url.pathname.replace(/^\//, "").split("/").pop();
    if (!url.username || !projectId) return null;
    return { endpoint: `${url.protocol}//${url.host}/api/${projectId}/envelope/`, dsn: url.toString() };
  } catch {
    return null;
  }
}

export function buildSentryEnvelope(report, dsn, now = new Date()) {
  const eventId = crypto.randomUUID().replace(/-/g, "");
  const header = { event_id: eventId, dsn, sent_at: now.toISOString() };
  const event = {
    event_id: eventId,
    timestamp: now.getTime() / 1000,
    platform: "javascript",
    level: "error",
    logger: report.source || "app",
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "unknown",
    release: process.env.VERCEL_GIT_COMMIT_SHA || undefined,
    tags: { source: report.source || "app", path: report.path || "" },
    exception: {
      values: [{
        type: scrubText(report.name || "Error", 120),
        value: scrubText(report.message || "Unknown error", 1000),
      }],
    },
    extra: { stack: scrubText(report.stack || "", MAX_TEXT), digest: report.digest || undefined },
  };
  return [JSON.stringify(header), JSON.stringify({ type: "event" }), JSON.stringify(event)].join("\n");
}

export async function reportError(report) {
  const clean = {
    source: scrubText(report?.source || "server", 40),
    name: scrubText(report?.name || "Error", 120),
    message: scrubText(report?.message || "Unknown error", 1000),
    stack: scrubText(report?.stack || ""),
    path: scrubPath(report?.path || ""),
    digest: scrubText(report?.digest || "", 80),
  };
  console.error("[metrixiq-error]", JSON.stringify(clean));
  const target = parseDsn(process.env.SENTRY_DSN);
  if (!target) return false;
  try {
    const response = await fetch(target.endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-sentry-envelope" },
      body: buildSentryEnvelope(clean, target.dsn),
      signal: AbortSignal.timeout(4000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
