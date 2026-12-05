import { markDriverLinkSeen } from "../../../../lib/driverLinks/server";

export const runtime = "nodejs";

// Called by the driver's page once it is open in a real browser. Link
// previews (WhatsApp, SMS apps) do not run scripts, so they do not count.
export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const token = String(body.token || "").slice(0, 80);
    const ok = token ? await markDriverLinkSeen(token) : false;
    return Response.json({ ok }, { status: ok ? 200 : 404, headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("[metrixiq-error] driver-link-seen", error?.message || error);
    return Response.json({ ok: false }, { status: 500 });
  }
}
