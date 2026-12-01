// All administrative data is returned only by RLS-independent, role-guarded RPCs.
// Never expose imports.storage_path, raw report contents or session tokens here.
export async function fetchPlatformMonitor(supabase) {
  const { data, error } = await supabase.rpc("admin_monitor_snapshot");
  if (error) throw error;
  return data || { metrics: {}, online: [], logins: [], registrations: [], uploads: [] };
}

export async function touchPlatformPresence(supabase, organizationId) {
  const { data, error } = await supabase.rpc("touch_platform_presence", {
    p_organization_id: organizationId || null,
  });
  if (error) throw error;
  return Boolean(data);
}

export async function extendAdminWorkspaceTrial(supabase, organizationId) {
  const { data, error } = await supabase.rpc("admin_extend_workspace_trial", {
    p_organization_id: organizationId,
  });
  if (error) throw error;
  return data;
}
