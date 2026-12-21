import { createClient } from "@supabase/supabase-js";
import { buildClaudeRequest, cleanCoachPayload, readClaudeReply } from "../../../../lib/ai-coach/weeklyCoach.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const HEADERS = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const json = (body, status = 200) => Response.json(body, { status, headers: HEADERS });

// A light brake per server instance. The spend limit in Claude Console is the
// real cap on cost.
const WINDOW_MS = 60 * 60_000;
const MAX_PER_USER = 20;
const uses = new Map();

function allowed(userId, now = Date.now()) {
  const recent = (uses.get(userId) || []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= MAX_PER_USER) return false;
  uses.set(userId, [...recent, now]);
  return true;
}

async function superAdminId(request) {
  const token = (request.headers.get("authorization") || "").match(/^Bearer\s+(\S+)$/i)?.[1];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!token || token.length > 5000 || !url || !key) return null;
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: "Bearer " + token } },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data?.user?.id) return null;
  const { data: isAdmin, error: roleError } = await client.rpc("is_platform_admin");
  return !roleError && isAdmin === true ? data.user.id : null;
}

// Tells the page whether the key is set, never the key itself.
export async function GET(request) {
  try {
    if (!await superAdminId(request)) return json({ error: "Super Admin access required." }, 403);
    return json({ configured: Boolean(process.env.ANTHROPIC_API_KEY) });
  } catch {
    return json({ error: "Weekly Coach is unavailable right now." }, 500);
  }
}

export async function POST(request) {
  try {
    const userId = await superAdminId(request);
    if (!userId) return json({ error: "Super Admin access required." }, 403);
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) return json({ error: "Weekly Coach is not set up yet." }, 503);

    const raw = await request.text();
    if (raw.length > 10_000) return json({ error: "Request is too large." }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: "Invalid request." }, 400); }
    const payload = cleanCoachPayload(body);
    if (!payload) return json({ error: "The scorecard data could not be used." }, 400);
    if (!allowed(userId)) return json({ error: "Hourly limit reached. Please try again later." }, 429);

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(55_000),
      headers: { "x-api-key": apiKey, "anthropic-version": "2026-10-21", "content-type": "application/json" },
      body: JSON.stringify(buildClaudeRequest(payload)),
    });
    if (!response.ok) {
      // The status is enough to diagnose; upstream text is not logged or shown.
      console.error("[metrixiq-error] weekly-coach Claude API status", response.status);
      if (response.status === 401 || response.status === 403) return json({ error: "The Claude API key was not accepted. Check it in Vercel." }, 503);
      if (response.status === 429 || response.status === 529) return json({ error: "Claude is busy or the credit limit was reached. Please try again shortly." }, 503);
      return json({ error: "Claude could not prepare the coaching right now." }, 502);
    }
    const result = readClaudeReply(await response.json(), payload);
    if (!result) return json({ error: "The reply was incomplete, so it was not shown. Please try again." }, 502);
    return json(result);
  } catch (error) {
    console.error("[metrixiq-error] weekly-coach", error?.name || "Error");
    return json({ error: error?.name === "TimeoutError" ? "Claude took too long. Please try again." : "Weekly Coach is unavailable right now." }, 502);
  }
}
