import { createClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "../billing/stripeServer.js";
import { driverLinkPath, verifyDriverLink } from "./token.js";
import { buildDriverLinkScorecard, normaliseSite } from "./scorecard.js";

// Driver links are stored as saved_views rows (view_type below) so the feature
// needs no new table. Rows are read and written only here, with the server key.
export const DRIVER_LINK_VIEW_TYPE = "share:driver-scorecard";

// A link works for 24 hours after it is created; then the manager sends a new one.
export const DRIVER_LINK_TTL_MS = 24 * 60 * 60 * 1000;

export function linkExpiresAt(row) {
  const created = Date.parse(row?.created_at || "");
  return Number.isFinite(created) ? new Date(created + DRIVER_LINK_TTL_MS).toISOString() : null;
}

export function isLinkExpired(row, now = Date.now()) {
  const expires = Date.parse(linkExpiresAt(row) || "");
  return !Number.isFinite(expires) || expires <= now;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Roles that may create, replace or turn off driver links. Viewers are read-only.
const LINK_MANAGER_ROLES = new Set(["owner", "admin", "manager", "dispatcher"]);

export function canManageDriverLinks(role) {
  return LINK_MANAGER_ROLES.has(String(role || "").toLowerCase());
}

export class DriverLinkError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function isUuid(value) {
  return UUID.test(String(value || ""));
}

export function linkStatus(row) {
  if (!row) return { active: false };
  const seen = row.sort_config || {};
  return {
    active: true,
    id: row.id,
    driverId: row.filters?.driver_id || null,
    site: row.filters?.site || null,
    path: driverLinkPath(row.id),
    createdAt: row.created_at,
    expiresAt: linkExpiresAt(row),
    expired: isLinkExpired(row),
    firstViewedAt: seen.first_viewed_at || null,
    lastViewedAt: seen.last_viewed_at || null,
    viewCount: Number(seen.view_count || 0),
    seenWeek: seen.seen_week || null,
    views: seen.views || {},
    seconds: Number(seen.seconds || 0),
  };
}

// Checks the caller's Supabase session and that they can see the workspace
// (and, when given, the driver) under the normal row-level security. Changes
// (manage: true) also need a role that may manage driver links.
export async function authoriseManager(request, organizationId, driverId = null, { manage = false } = {}) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new DriverLinkError("Supabase is not configured.", 500);
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new DriverLinkError("Authentication required.", 401);
  if (!isUuid(organizationId)) throw new DriverLinkError("Workspace is missing.", 400);
  if (driverId != null && !isUuid(driverId)) throw new DriverLinkError("Driver is missing.", 400);

  const client = createClient(url, key, {
    global: { headers: { Authorization: "Bearer " + token } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: userData, error: userError } = await client.auth.getUser(token);
  const user = userData?.user;
  if (userError || !user) throw new DriverLinkError("Your session is invalid or expired.", 401);

  const { data: membership, error: memberError } = await client
    .from("organization_members").select("role").eq("organization_id", organizationId).eq("user_id", user.id).maybeSingle();
  if (memberError) throw memberError;
  let platformAdmin = false;
  if (!membership) {
    const { data } = await getSupabaseAdmin().from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle();
    platformAdmin = Boolean(data);
    if (!platformAdmin) throw new DriverLinkError("You do not have access to this workspace.", 403);
  } else if (manage && !canManageDriverLinks(membership.role)) {
    // Platform staff keep access even when their workspace role is read-only.
    const { data } = await getSupabaseAdmin().from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle();
    if (!data) throw new DriverLinkError("Your role can view driver links but not change them.", 403);
  }

  let driver = null;
  if (driverId) {
    // Row-level security hides drivers from sites the member cannot open.
    const reader = platformAdmin ? getSupabaseAdmin() : client;
    const { data, error } = await reader.from("drivers").select("id,trid,full_name,site").eq("organization_id", organizationId).eq("id", driverId).maybeSingle();
    if (error) throw error;
    if (!data) throw new DriverLinkError("Driver not found.", 404);
    driver = data;
  }
  return { user, client, driver, platformAdmin };
}

export async function listDriverLinks(admin, organizationId, driverIds = null) {
  let query = admin.from("saved_views").select("id,organization_id,user_id,filters,sort_config,created_at,updated_at")
    .eq("organization_id", organizationId).eq("view_type", DRIVER_LINK_VIEW_TYPE)
    .order("created_at", { ascending: false }).limit(5000);
  if (driverIds?.length === 1) query = query.eq("filters->>driver_id", driverIds[0]);
  const { data, error } = await query;
  if (error) throw error;
  const latest = new Map();
  for (const row of data || []) {
    const id = row.filters?.driver_id;
    if (!id || latest.has(id)) continue;
    if (driverIds && !driverIds.includes(id)) continue;
    latest.set(id, row);
  }
  return latest;
}

export async function createDriverLink(admin, { organizationId, driver, userId, site = "" }) {
  const station = normaliseSite(site);
  const { data, error } = await admin.from("saved_views").insert({
    organization_id: organizationId,
    user_id: userId,
    name: ("Driver link " + (driver.trid || driver.id)).slice(0, 80),
    view_type: DRIVER_LINK_VIEW_TYPE,
    filters: { driver_id: driver.id, trid: driver.trid || null, ...(station ? { site: station } : {}) },
    columns: [],
    sort_config: { view_count: 0 },
    shared: false,
    is_default: false,
  }).select("id,organization_id,user_id,filters,sort_config,created_at,updated_at").single();
  if (error) throw error;
  return data;
}

export async function deleteDriverLinks(admin, organizationId, driverId) {
  const { error } = await admin.from("saved_views").delete()
    .eq("organization_id", organizationId).eq("view_type", DRIVER_LINK_VIEW_TYPE).eq("filters->>driver_id", driverId);
  if (error) throw error;
}

async function findLinkRow(admin, token) {
  let id = null;
  try { id = verifyDriverLink(token); } catch { return null; }
  if (!id) return null;
  const { data, error } = await admin.from("saved_views").select("id,organization_id,user_id,filters,sort_config,created_at")
    .eq("id", id).eq("view_type", DRIVER_LINK_VIEW_TYPE).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  // A link only works while the person who made it still belongs to that
  // workspace (or is platform staff), so an edited row cannot point elsewhere.
  const [{ data: member }, { data: staff }] = await Promise.all([
    admin.from("organization_members").select("user_id").eq("organization_id", data.organization_id).eq("user_id", data.user_id).maybeSingle(),
    admin.from("platform_admins").select("user_id").eq("user_id", data.user_id).maybeSingle(),
  ]);
  if (!(member || staff)) return null;
  return isLinkExpired(data) ? { ...data, expired: true } : data;
}

// Everything the public page shows. Returns null when the link is unknown,
// turned off, or the driver no longer exists, and { expired: true } after 24 hours.
export async function loadDriverLinkPage(token, { week = "" } = {}) {
  const admin = getSupabaseAdmin();
  const link = await findLinkRow(admin, token);
  if (!link) return null;
  if (link.expired) return { expired: true };
  const driverId = link.filters?.driver_id;
  const [{ data: driver, error: driverError }, { data: organization }, { data: metrics, error: metricsError }, { data: overrides }] = await Promise.all([
    admin.from("drivers").select("id,trid,full_name,site,status").eq("organization_id", link.organization_id).eq("id", driverId).maybeSingle(),
    admin.from("organizations").select("name").eq("id", link.organization_id).maybeSingle(),
    admin.from("driver_metrics").select("*").eq("organization_id", link.organization_id).eq("driver_id", driverId)
      .order("period_end", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(400),
    admin.from("driver_metric_overrides").select("*").eq("organization_id", link.organization_id).eq("driver_id", driverId).eq("status", "active"),
  ]);
  if (driverError) throw driverError;
  if (metricsError) throw metricsError;
  if (!driver) return null;
  // A link made from one station's scorecard shows that station's scorecard,
  // the same numbers the manager sees in Driver Scorecards for that site.
  const station = normaliseSite(link.filters?.site) || normaliseSite(driver.site);
  const scorecard = buildDriverLinkScorecard({ ...driver, site: station }, metrics || [], overrides || [], week);
  delete scorecard.latest;
  return {
    driver: { name: driver.full_name, trid: driver.trid, site: station || null },
    company: organization?.name || null,
    scorecard,
  };
}

// Records an open, a tab view or time spent. `first` is the first beacon of a
// browser session (one "open"); every page view adds to its tab's count;
// `seconds` adds time spent on screen.
export async function markDriverLinkSeen(token, { view = "week", first = true, seconds = 0 } = {}) {
  const admin = getSupabaseAdmin();
  const link = await findLinkRow(admin, token);
  if (!link || link.expired) return false;
  const now = new Date().toISOString();
  const seen = link.sort_config || {};
  const views = { ...(seen.views || {}) };
  let seenWeek = seen.seen_week || null;
  if (!seconds) {
    views[view] = Number(views[view] || 0) + 1;
    if (first) {
      const page = await loadDriverLinkPage(token);
      seenWeek = page?.scorecard?.weekLabel || seenWeek;
    }
  }
  const { error } = await admin.from("saved_views").update({
    sort_config: {
      ...seen,
      first_viewed_at: seen.first_viewed_at || now,
      last_viewed_at: seconds ? seen.last_viewed_at || now : now,
      view_count: Number(seen.view_count || 0) + (first && !seconds ? 1 : 0),
      seen_week: seenWeek,
      views,
      seconds: Number(seen.seconds || 0) + seconds,
    },
  }).eq("id", link.id);
  if (error) throw error;
  return true;
}
