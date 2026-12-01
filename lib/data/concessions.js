export const TRUSTED_CONCESSIONS_PATTERN =
  /^DSP_Associates_Concessions_(D[A-Z]{1,4}\d{1,3})_(\d{4})-W(\d{2})(?:\s*\(\d+\))?\.csv$/i;

export function parseTrustedConcessionsFile(fileName) {
  const name = String(fileName || "").trim();
  const match = name.match(TRUSTED_CONCESSIONS_PATTERN);
  if (!match) return null;
  return {
    fileName: name,
    site: String(match[1]).toUpperCase(),
    year: Number(match[2]),
    week: `W${match[3]}`,
  };
}

async function fetchConcessionPages(buildQuery) {
  const rows = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await buildQuery().range(from, from + pageSize - 1);
    if (error) throw error;
    const page = data || [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

export async function fetchConcessionSnapshots(supabase, organizationId, siteFilter = "all") {
  if (!organizationId) return [];
  const wantedSite = String(siteFilter || "all").trim().toUpperCase();
  return fetchConcessionPages(() => {
    let query = supabase.from("concessions_weekly_snapshots")
      .select("id,organization_id,site,week_label,driver_id,driver_trid,driver_name,dnr,source_file,updated_at")
      .eq("organization_id", organizationId)
      .order("week_label", { ascending: false })
      .order("dnr", { ascending: false })
      .order("id", { ascending: true });
    // Keep DZM1 zero-DNR rows and the existing affected-only behaviour elsewhere.
    if (wantedSite !== "DZM1") query = query.gt("dnr", 0);
    if (wantedSite !== "ALL") query = query.eq("site", wantedSite);
    return query;
  });
}

// Only use the metric table for driver roster identity, never for DNR totals.
export async function fetchLatestConcessionRoster(supabase, organizationId, site) {
  if (!organizationId || !site) return [];
  const { data: latestRows, error } = await supabase.from("driver_metrics")
    .select("period_start,period_end,week_label")
    .eq("organization_id", organizationId).eq("site", site)
    .like("week_label", "%:%")
    .order("period_end", { ascending: false })
    .order("period_start", { ascending: false })
    .limit(1);
  if (error) throw error;
  if (!latestRows?.length) return [];
  const latest = latestRows[0];
  const rosterRows = await fetchConcessionPages(() => {
    let query = supabase.from("driver_metrics")
      .select("driver_id,period_start,period_end,driver:drivers!driver_metrics_driver_id_fkey(id,trid,full_name,status)")
      .eq("organization_id", organizationId).eq("site", site)
      .eq("period_start", latest.period_start);
    if (latest.period_end) query = query.eq("period_end", latest.period_end);
    return query.order("id", { ascending: true });
  });
  const byTrid = new Map();
  for (const row of rosterRows) {
    const d = row?.driver;
    const trid = String(d?.trid || "").trim().toUpperCase();
    if (trid) byTrid.set(trid, { id: trid, dbId: d?.id || row?.driver_id || null, name: d?.full_name || trid, site });
  }
  return [...byTrid.values()];
}

export async function fetchDzm1DeliveryConcessions(supabase, organizationId) {
  if (!organizationId) return [];
  return fetchConcessionPages(() => supabase.from("dzm1_delivery_concessions_weekly")
    .select("week_label,driver_trid,driver_name,concessions_count")
    .eq("organization_id", organizationId)
    .order("week_label", { ascending: true })
    .order("driver_trid", { ascending: true }));
}

export function latestFourConcessionWeeks(rows, site) {
  return [...new Set(
    (rows || [])
      .filter((row) => !site || row.site === site)
      .map((row) => row.week_label)
      .filter(Boolean)
  )]
    .sort((a, b) => Number(String(b).replace(/\D/g, "")) - Number(String(a).replace(/\D/g, "")))
    .slice(0, 4)
    .reverse();
}

// Keep every report component on the same ordered weeks. A one-week view
// always points at an imported week, defaulting to the latest available.
export function selectConcessionWeeks(availableWeeks, range, selectedWeek = "") {
  const weeks = Array.isArray(availableWeeks) ? availableWeeks : [];
  if (range === 1) {
    const week = weeks.includes(selectedWeek) ? selectedWeek : weeks[weeks.length - 1];
    return week ? [week] : [];
  }
  return range === 4 ? weeks.slice(-4) : weeks;
}

export function buildFourWeekConcessionMatrix(rows, site, weeks) {
  const byDriver = new Map();

  for (const row of rows || []) {
    if (site && row.site !== site) continue;
    if (!weeks.includes(row.week_label)) continue;

    const key = String(row.driver_trid || "").toUpperCase();
    if (!key) continue;

    const current = byDriver.get(key) || {
      driver_id: row.driver_id || null,
      driver_trid: key,
      driver_name: row.driver_name || key,
      site: row.site,
      byWeek: Object.fromEntries(weeks.map((week) => [week, 0])),
      total: 0,
      affectedWeeks: 0,
    };

    const value = Number(row.dnr || 0);
    current.byWeek[row.week_label] = value;
    current.total += value;
    if (value > 0) current.affectedWeeks += 1;
    if (!current.driver_id && row.driver_id) current.driver_id = row.driver_id;
    byDriver.set(key, current);
  }

  return [...byDriver.values()].sort(
    (a, b) =>
      b.total - a.total ||
      b.affectedWeeks - a.affectedWeeks ||
      a.driver_name.localeCompare(b.driver_name)
  );
}


export async function fetchDriverScorecardConcessionSnapshots(
  supabase,
  organizationId
) {
  if (!organizationId) return [];

  return fetchConcessionPages(() => supabase
    .from("concessions_weekly_snapshots")
    .select("id,organization_id,site,week_label,driver_id,driver_trid,driver_name,dnr,source_file,created_at,updated_at")
    .eq("organization_id", organizationId)
    .order("updated_at", { ascending: true })
    .order("id", { ascending: true }));
}

export function buildDriverScorecardConcessionMap(rows) {
  const map = new Map();

  for (const row of rows || []) {
    const trusted = parseTrustedConcessionsFile(row.source_file);
    const site = trusted?.site || String(row.site || "").trim().toUpperCase();
    const week = trusted?.week || row.week_label;
    const trid = String(row.driver_trid || "").trim().toUpperCase();
    if (!site || !week || !trid) continue;

    const key = `${site}::${week}::${trid}`;
    const current = map.get(key);
    const stamp = String(row.updated_at || row.created_at || "");
    const currentStamp = String(current?.updated_at || current?.created_at || "");

    if (!current || stamp >= currentStamp) {
      map.set(key, {
        ...row,
        site,
        week_label: week,
        dnr: Math.max(0, Math.trunc(Number(row.dnr) || 0)),
      });
    }
  }

  return map;
}
