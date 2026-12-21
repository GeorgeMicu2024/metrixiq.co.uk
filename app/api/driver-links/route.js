import { getSupabaseAdmin } from "../../../lib/billing/stripeServer";
import {
  authoriseManager,
  createDriverLink,
  deleteDriverLinks,
  DriverLinkError,
  isLinkExpired,
  linkStatus,
  listDriverLinks,
  isUuid,
} from "../../../lib/driverLinks/server";
import { normaliseSite } from "../../../lib/driverLinks/scorecard";

export const runtime = "nodejs";

const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

function fail(error) {
  if (error instanceof DriverLinkError) return json({ error: error.message }, error.status);
  console.error("[metrixiq-error] driver-links", error?.message || error);
  return json({ error: "Driver link could not be updated. Please try again." }, 500);
}

// GET ?organization_id=&driver_id=  → link status for one driver.
// GET ?organization_id=             → seen status for every driver with a link.
export async function GET(request) {
  try {
    const params = new URL(request.url).searchParams;
    const organizationId = params.get("organization_id") || "";
    const driverId = params.get("driver_id") || null;
    const { client, platformAdmin } = await authoriseManager(request, organizationId, driverId);
    const links = await listDriverLinks(getSupabaseAdmin(), organizationId, driverId ? [driverId] : null);
    if (driverId) return json({ link: linkStatus(links.get(driverId)) });
    // Members limited to some sites only see drivers they can open.
    let visible = null;
    if (!platformAdmin && links.size) {
      visible = new Set();
      const ids = [...links.keys()];
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await client.from("drivers").select("id").eq("organization_id", organizationId).in("id", ids.slice(i, i + 200));
        if (error) throw error;
        for (const row of data || []) visible.add(row.id);
      }
    }
    const statuses = {};
    for (const [id, row] of links) {
      if (visible && !visible.has(id)) continue;
      const status = linkStatus(row);
      statuses[id] = { site: status.site, path: status.expired ? null : status.path, firstViewedAt: status.firstViewedAt, lastViewedAt: status.lastViewedAt, viewCount: status.viewCount, seenWeek: status.seenWeek, views: status.views, seconds: status.seconds, createdAt: status.createdAt, expiresAt: status.expiresAt, expired: status.expired };
    }
    return json({ links: statuses });
  } catch (error) {
    return fail(error);
  }
}

// POST { organization_id, driver_ids: [...], site } → a link for each driver
// (Link Center: every driver of a station's scorecard at once). Drivers that
// already have a working link for that station keep it.
async function createMany(request, body) {
  const organizationId = String(body.organization_id || "");
  const ids = [...new Set((body.driver_ids || []).map(String))].filter(isUuid).slice(0, 250);
  if (!ids.length) throw new DriverLinkError("No drivers chosen.", 400);
  const { user, client, platformAdmin } = await authoriseManager(request, organizationId, null, { manage: true });
  const admin = getSupabaseAdmin();
  // Row-level security keeps drivers from sites this member cannot open.
  const { data: drivers, error } = await (platformAdmin ? admin : client).from("drivers")
    .select("id,trid,full_name,site").eq("organization_id", organizationId).in("id", ids);
  if (error) throw error;
  const site = normaliseSite(body.site);
  const existing = await listDriverLinks(admin, organizationId, null);
  const links = {};
  let created = 0;
  for (const driver of drivers || []) {
    const current = existing.get(driver.id);
    if (current && !isLinkExpired(current) && normaliseSite(current.filters?.site) === site) {
      links[driver.id] = linkStatus(current);
      continue;
    }
    if (current) await deleteDriverLinks(admin, organizationId, driver.id);
    links[driver.id] = linkStatus(await createDriverLink(admin, { organizationId, driver, userId: user.id, site }));
    created += 1;
  }
  return json({ links, created }, 201);
}

// POST { organization_id, driver_id, renew } → returns the driver's link,
// creating one if needed. renew=true replaces the old link with a new one.
export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    if (Array.isArray(body.driver_ids)) return await createMany(request, body);
    const organizationId = String(body.organization_id || "");
    const { user, driver } = await authoriseManager(request, organizationId, String(body.driver_id || ""), { manage: true });
    const admin = getSupabaseAdmin();
    const site = normaliseSite(body.site);
    if (body.renew) await deleteDriverLinks(admin, organizationId, driver.id);
    else {
      const existing = (await listDriverLinks(admin, organizationId, [driver.id])).get(driver.id);
      // Same station and still valid: keep it. A link for another station is replaced.
      if (existing && !isLinkExpired(existing) && normaliseSite(existing.filters?.site) === site) return json({ link: linkStatus(existing) });
      if (existing) await deleteDriverLinks(admin, organizationId, driver.id);
    }
    const row = await createDriverLink(admin, { organizationId, driver, userId: user.id, site });
    return json({ link: linkStatus(row) }, 201);
  } catch (error) {
    return fail(error);
  }
}

// DELETE ?organization_id=&driver_id= → turns the driver's link off.
export async function DELETE(request) {
  try {
    const params = new URL(request.url).searchParams;
    const organizationId = params.get("organization_id") || "";
    const { driver } = await authoriseManager(request, organizationId, params.get("driver_id") || "", { manage: true });
    await deleteDriverLinks(getSupabaseAdmin(), organizationId, driver.id);
    return json({ link: { active: false } });
  } catch (error) {
    return fail(error);
  }
}
