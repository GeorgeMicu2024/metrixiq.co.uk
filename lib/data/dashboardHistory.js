import { fetchAllDriverMetricRows } from "./driverMetrics.js";

// Fast server summary, with exact legacy client fallback for incomplete
// site scorecards or deployments where the RPC is not yet available.
export async function fetchDashboardHistory(supabase, organizationId, { signal } = {}) {
  if (signal?.aborted) throw new Error("Workspace history request cancelled.");
  const query = supabase.rpc("get_dashboard_history", { p_organization_id: organizationId });
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  if (signal?.aborted) throw new Error("Workspace history request cancelled.");
  if (error && !["PGRST202","42883","PGRST204"].includes(error.code)) throw error;
  if (error || !data?.historyBySite || !Array.isArray(data.evidenceSites) || data.requiresDetail !== false) {
    const metricRows = await fetchAllDriverMetricRows(supabase, organizationId, { signal, compact: true });
    return { historySummary: null, metricRows };
  }
  const historyBySite = Object.fromEntries(Object.entries(data.historyBySite).map(([site, periods]) => [
    site, periods.slice().sort((a,b) => String(a.sortValue).localeCompare(String(b.sortValue))),
  ]));
  return { historySummary: { historyBySite, evidenceSites: data.evidenceSites }, metricRows: [] };
}
