// All administrative data is returned only by RLS-independent, role-guarded RPCs.
// Never expose imports.storage_path, raw report contents or session tokens here.
const pendingSnapshots = new WeakMap();

export async function fetchPlatformMonitor(supabase) {
  // Share only overlapping requests from the same authenticated session.
  // No completed snapshot or private user data is persisted in a cache.
  const { data: auth, error: authError } = await supabase.auth.getSession();
  if (authError) throw authError;
  const token = auth?.session?.access_token;
  if (!token) throw new Error("Authentication required.");
  let requests = pendingSnapshots.get(supabase);
  if (!requests) { requests = new Map(); pendingSnapshots.set(supabase, requests); }
  if (requests.has(token)) return requests.get(token);
  const request = (async () => {
    const { data, error } = await supabase.rpc("admin_monitor_snapshot");
    if (error) throw error;
    return data || { metrics: {}, online: [], logins: [], registrations: [], uploads: [] };
  })();
  requests.set(token, request);
  try { return await request; }
  finally { requests.delete(token); }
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
