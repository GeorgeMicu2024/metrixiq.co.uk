import { buildCustomRequestEmail, customRequestConfig, validateCustomRequest } from "../../../lib/email/customRequest.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = { "cache-control": "no-store" };
const WINDOW_MS = 10 * 60_000;
const MAX_PER_IP = 5;
const hits = new Map();

function allowed(ip, now = Date.now()) {
  for (const [key, entry] of hits) if (now - entry.start > WINDOW_MS) hits.delete(key);
  const entry = hits.get(ip) || { start: now, count: 0 };
  entry.count += 1;
  hits.set(ip, entry);
  return entry.count <= MAX_PER_IP;
}

// Public form on /contact#custom-request. Emails the enquiry to CONTACT_EMAIL
// through Resend. When email is not set up it answers 503 and the page falls
// back to opening the visitor's own email app.
export async function POST(request) {
  const config = customRequestConfig();
  if (!config.enabled) return Response.json({ ok: false, fallback: true }, { status: 503, headers: HEADERS });

  const text = await request.text().catch(() => "");
  if (!text || text.length > 8_000) return Response.json({ ok: false, error: "Your request is too long." }, { status: 413, headers: HEADERS });
  let body;
  try { body = JSON.parse(text); } catch { return Response.json({ ok: false, error: "Please fill in the form." }, { status: 400, headers: HEADERS }); }

  const checked = validateCustomRequest(body);
  // Bots get a normal-looking answer so they do not retry.
  if (!checked.ok && checked.error === "spam") return Response.json({ ok: true }, { headers: HEADERS });
  if (!checked.ok) return Response.json({ ok: false, error: checked.error }, { status: 400, headers: HEADERS });

  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  if (!allowed(ip)) return Response.json({ ok: false, error: "Too many requests. Please try again later or call us." }, { status: 429, headers: HEADERS });

  const email = buildCustomRequestEmail(checked.value);
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: "Bearer " + config.apiKey, "content-type": "application/json" },
      body: JSON.stringify({ from: config.from, to: [config.to], reply_to: checked.value.email, subject: email.subject, text: email.text }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error("Resend " + response.status);
  } catch (e) {
    console.error("[metrixiq-error]", JSON.stringify({ source: "custom-request", message: String(e?.message || e).slice(0, 300) }));
    return Response.json({ ok: false, fallback: true }, { status: 502, headers: HEADERS });
  }
  return Response.json({ ok: true }, { headers: HEADERS });
}
