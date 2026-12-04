import { createClient } from "@supabase/supabase-js";
import {
  LIFECYCLE_PREF_TYPE,
  LOOKBACK_DAYS,
  buildLifecycleEmail,
  dueLifecycleEmail,
  lifecycleEmailConfig,
} from "../../../../lib/email/lifecycle.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const HEADERS = { "cache-control": "no-store" };
const VIEW_TYPE = "pref:" + LIFECYCLE_PREF_TYPE;

// Daily: sends trial welcome / ending / ended emails to the workspace owner.
// Does nothing until RESEND_API_KEY and LIFECYCLE_EMAIL_FROM are set in Vercel.
// Sent emails are remembered in a private saved_views row per workspace so
// each email goes out only once.
export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret) {
    return Response.json({ ok: false, error: "Unauthorized." }, { status: 401, headers: HEADERS });
  }
  const config = lifecycleEmailConfig();
  if (!config.enabled) return Response.json({ ok: true, skipped: "Email sending not configured." }, { headers: HEADERS });
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return Response.json({ ok: false, error: "Scheduler not configured." }, { status: 503, headers: HEADERS });

  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString();
  const { data: orgs, error } = await db
    .from("organizations")
    .select("id,name,created_by,subscription_status,trial_started_at,trial_ends_at,suspended_at")
    .gte("trial_started_at", since)
    .limit(500);
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500, headers: HEADERS });

  let sent = 0, skipped = 0, failed = 0;
  for (const org of orgs || []) {
    try {
      if (!org.created_by) { skipped++; continue; }
      const { data: rows } = await db
        .from("saved_views")
        .select("id,filters")
        .eq("organization_id", org.id)
        .eq("view_type", VIEW_TYPE)
        .limit(1);
      const row = rows?.[0] || null;
      const already = row?.filters?.value || {};
      const kind = dueLifecycleEmail(org, already);
      if (!kind) { skipped++; continue; }

      const { data: owner } = await db.auth.admin.getUserById(org.created_by);
      const to = owner?.user?.email;
      if (!to) { skipped++; continue; }

      // Remember first, so a slow or repeated run can never send twice.
      const value = { ...already, [kind]: new Date().toISOString() };
      const write = row
        ? db.from("saved_views").update({ filters: { value }, updated_at: new Date().toISOString() }).eq("id", row.id)
        : db.from("saved_views").insert({
            organization_id: org.id,
            user_id: org.created_by,
            name: "Account emails",
            view_type: VIEW_TYPE,
            filters: { value },
            shared: false,
            is_default: false,
          });
      const { error: writeError } = await write;
      if (writeError) throw writeError;

      const email = buildLifecycleEmail(kind, org, { appUrl: config.appUrl });
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: "Bearer " + config.apiKey, "content-type": "application/json" },
        body: JSON.stringify({
          from: config.from,
          to: [to],
          subject: email.subject,
          text: email.text,
          html: email.html,
          reply_to: config.replyTo || undefined,
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error("Resend " + response.status);
      sent++;
    } catch (e) {
      failed++;
      console.error("[metrixiq-error]", JSON.stringify({ source: "lifecycle-email", organization_id: org.id, message: String(e?.message || e).slice(0, 300) }));
    }
  }
  return Response.json({ ok: true, sent, skipped, failed }, { headers: HEADERS });
}
