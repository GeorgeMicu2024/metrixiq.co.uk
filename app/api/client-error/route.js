import { reportError } from "../../../lib/monitoring/errorReporter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Browser crash reports. Public (errors can happen before sign-in), so it is
// size-limited and throttled to protect the free alert quota.
const WINDOW_MS = 60_000;
const MAX_PER_IP = 5;
const MAX_TOTAL = 60;
const hits = new Map();
let windowStart = 0;
let total = 0;

function allowed(ip, now = Date.now()) {
  if (now - windowStart > WINDOW_MS) { windowStart = now; total = 0; hits.clear(); }
  const count = (hits.get(ip) || 0) + 1;
  hits.set(ip, count);
  total += 1;
  return count <= MAX_PER_IP && total <= MAX_TOTAL;
}

export async function POST(request) {
  const headers = { "cache-control": "no-store" };
  const text = await request.text().catch(() => "");
  if (!text || text.length > 12_000) return new Response(null, { status: 204, headers });
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  if (!allowed(ip)) return new Response(null, { status: 204, headers });
  let body;
  try { body = JSON.parse(text); } catch { return new Response(null, { status: 204, headers }); }
  await reportError({
    source: "browser",
    name: body?.name,
    message: body?.message,
    stack: body?.stack,
    path: body?.path,
    digest: body?.digest,
  });
  return new Response(null, { status: 204, headers });
}
