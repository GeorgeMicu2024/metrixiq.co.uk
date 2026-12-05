import { createClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "../../../lib/billing/stripeServer";
import { removeDemoData } from "../../../lib/demo/demoData";

export const runtime = "nodejs";

const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

// Removes the sample data from a workspace. Runs on the server because a
// workspace creator has the "manager" role, which may not delete imported rows
// directly. Only rows carrying the sample-data markers are removed.
export async function DELETE(request) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const header = request.headers.get("authorization") || "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!url || !key) return json({ error: "Supabase is not configured." }, 500);
    if (!token) return json({ error: "Authentication required." }, 401);

    const organizationId = new URL(request.url).searchParams.get("organization_id") || "";
    if (!/^[0-9a-f-]{36}$/i.test(organizationId)) return json({ error: "Workspace is missing." }, 400);

    const verifier = createClient(url, key, {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data: userData, error: userError } = await verifier.auth.getUser(token);
    const user = userData?.user;
    if (userError || !user) return json({ error: "Your session is invalid or expired." }, 401);

    const admin = getSupabaseAdmin();
    const [{ data: membership, error: membershipError }, { data: organization, error: organizationError }, { data: platformAdmin, error: platformError }] = await Promise.all([
      admin.from("organization_members").select("role").eq("organization_id", organizationId).eq("user_id", user.id).maybeSingle(),
      admin.from("organizations").select("id,created_by").eq("id", organizationId).maybeSingle(),
      admin.from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle(),
    ]);
    if (membershipError || organizationError || platformError) throw membershipError || organizationError || platformError;
    if (!organization) return json({ error: "Workspace not found." }, 404);

    const allowed = Boolean(platformAdmin)
      || (membership && (["owner", "admin"].includes(membership.role) || organization.created_by === user.id));
    if (!allowed) return json({ error: "Only the workspace owner can remove the sample data." }, 403);

    const result = await removeDemoData(admin, organizationId);
    return json({ ok: true, ...result });
  } catch (error) {
    return json({ error: error?.message || "Could not remove the sample data." }, Number(error?.statusCode) || 500);
  }
}
