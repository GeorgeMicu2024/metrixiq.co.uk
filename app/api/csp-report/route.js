import { reportError } from "../../../lib/monitoring/errorReporter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Receives browser reports for the report-only Content-Security-Policy. Each
// report shows something the policy would block, so the policy can be fixed
// before it is enforced. Throttled; reports are written to the Vercel logs.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 30;
const seen = new Set();
let windowStart = 0;
let count = 0;

export async function POST(request) {
  const headers = { "cache-control": "no-store" };
  const text = await request.text().catch(() => "");
  if (!text || text.length > 8_000) return new Response(null, { status: 204, headers });
  const now = Date.now();
  if (now - windowStart > WINDOW_MS) { windowStart = now; count = 0; seen.clear(); }
  let report;
  try { report = JSON.parse(text)?.["csp-report"] || {}; } catch { return new Response(null, { status: 204, headers }); }
  const directive = String(report["effective-directive"] || report["violated-directive"] || "").slice(0, 60);
  let blocked = String(report["blocked-uri"] || "").slice(0, 200);
  try { const url = new URL(blocked); blocked = url.origin + url.pathname; } catch {}
  const key = directive + "|" + blocked;
  if (seen.has(key) || ++count > MAX_PER_WINDOW) return new Response(null, { status: 204, headers });
  seen.add(key);
  await reportError({
    source: "csp",
    name: "CSPViolation",
    message: `${directive} would block ${blocked || "inline content"}`,
    path: report["document-uri"] || "",
  });
  return new Response(null, { status: 204, headers });
}
