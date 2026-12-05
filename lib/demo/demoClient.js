// Browser side: ask the server to remove the sample data, then rebuild the
// workspace summaries so Home no longer shows the sample numbers.
export async function requestDemoRemoval({ supabase, organizationId, fetcher = fetch }) {
  const { data } = await supabase.auth.getSession();
  const response = await fetcher("/api/demo-data?organization_id=" + encodeURIComponent(organizationId || ""), {
    method: "DELETE",
    headers: { authorization: "Bearer " + (data?.session?.access_token || "") },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error || "Could not remove the sample data.");
  const [{ refreshWorkspacePerformance }, { refreshCommandCenterSummary }] = await Promise.all([
    import("../data/workspace.js"),
    import("../data/commandCenter.js"),
  ]);
  await Promise.allSettled([
    supabase.rpc("sync_driver_directory", { p_organization_id: organizationId }),
    refreshWorkspacePerformance(supabase, organizationId, { compact: true, summary: true }),
    refreshCommandCenterSummary(supabase, organizationId, { refreshAlerts: true }),
  ]);
  return body;
}
