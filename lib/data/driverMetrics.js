export const DRIVER_METRIC_SELECT =
  "driver_id,site,week_label,period_start,period_end,performance,dcr,pod,iadc,cc,fico,ementor,mentor_score,psb,reattempts,concessions,lor,delivered,dnr_dpmo,dsc_dpmo,ce_dpmo,cdf_dpmo,scorecard_score,tier,risk,issue,data_confidence,raw_data,drivers(id,trid,full_name,site,status)";

// Dashboard history only needs weekly KPIs, site evidence and scorecard fallbacks.
// Keep JSON types and the nested scorecard object intact (including missing vs null keys).
const DASHBOARD_RAW_FIELDS = ["dcr","dsc_dpmo","dsc","lor","lor_dpmo","cc","contact_compliance"];
export const DASHBOARD_METRIC_SELECT = [
  "driver_id,site,week_label,period_start,period_end,performance,dcr,pod,iadc,cc,fico,ementor,mentor_score,psb,reattempts,concessions,lor,dsc_dpmo",
  "drivers(site)",
  "activity_site:raw_data->activity_site",
  "mentor_station:raw_data->mentor->station",
  ...DASHBOARD_RAW_FIELDS.map(key => "raw_" + key + ":raw_data->" + key),
  "scorecard_payload:raw_data->scorecard",
].join(",");

export function restoreDashboardMetricRow(row) {
  const { activity_site, mentor_station, scorecard_payload, ...columns } = row;
  const raw_data = { activity_site, mentor: { station: mentor_station }, scorecard: scorecard_payload };
  for (const key of DASHBOARD_RAW_FIELDS) {
    raw_data[key] = columns["raw_" + key];
    delete columns["raw_" + key];
  }
  return { ...columns, raw_data };
}

export async function fetchAllDriverMetricRows(supabase, organizationId, { signal, compact = false } = {}) {
  const pageSize = 1000;
  const rows = [];
  let from = 0;

  async function fetchPage(offset) {
    const query = supabase
      .from("driver_metrics")
      .select(compact ? DASHBOARD_METRIC_SELECT : DRIVER_METRIC_SELECT)
      .eq("organization_id", organizationId)
      .order("period_end", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    return await (signal ? query.abortSignal(signal) : query);
  }

  while (true) {
    if (signal?.aborted) throw new Error("Workspace history request cancelled.");
    // First page proves projection compatibility and avoids extra requests for
    // small workspaces. Large dashboard histories use three independent pages.
    const width = compact && from > 0 ? 3 : 1;
    const settled = await Promise.allSettled(
      Array.from({ length: width }, (_, i) => fetchPage(from + i * pageSize))
    );
    if (signal?.aborted) throw new Error("Workspace history request cancelled.");
    for (const entry of settled) {
      if (entry.status === "rejected") throw entry.reason;
      const { data, error } = entry.value;
      if (error) {
        if (compact && !signal?.aborted && ["PGRST100","42703","42883"].includes(error.code)) {
          return fetchAllDriverMetricRows(supabase, organizationId, { signal });
        }
        throw error;
      }
      const page = data || [];
      rows.push(...(compact ? page.map(restoreDashboardMetricRow) : page));
      if (page.length < pageSize) return rows;
    }
    from += width * pageSize;
  }

  return rows;
}


export const DRIVER_HISTORY_SELECT =
  "site,period_start,period_end,week_label,performance,dcr,pod,iadc,cc,fico,ementor,mentor_score,psb,reattempts,concessions,lor,delivered,dnr_dpmo,dsc_dpmo,ce_dpmo,cdf_dpmo,scorecard_score,tier,risk,issue,data_confidence,raw_data";

export async function fetchDriverHistory(supabase, organizationId, driverId, limit = 12) {
  const { data, error } = await supabase
    .from("driver_metrics")
    .select(DRIVER_HISTORY_SELECT)
    .eq("organization_id", organizationId)
    .eq("driver_id", driverId)
    .order("period_end", { ascending: false, nullsFirst: false })
    .limit(limit);

  if (error) throw error;
  return (data || []).reverse();
}
