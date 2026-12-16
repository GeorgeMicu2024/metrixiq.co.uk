import { fetchAllDriverMetricRows } from "./driverMetrics";
import { fetchDashboardHistory } from "./dashboardHistory";
import { fetchWorkspaceAccess } from "./billing";
import { fetchCommandCenterSummary } from "./commandCenter";

function workspaceOption(membership) {
  return {
    organization_id: membership.organization_id,
    organization_name: membership.organizations?.name || "Workspace",
    plan: membership.organizations?.plan || "free",
    role: membership.role || "viewer",
    site_scope: membership.site_scope || [],
  };
}

export async function resolveWorkspace(supabase, user, preferredOrganizationId = null) {
  const { data: memberships, error: membershipError } = await supabase
    .from("organization_members")
    .select("organization_id, role, site_scope, created_at, organizations(id,name,plan,created_by)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  if (membershipError) throw membershipError;

  if (memberships?.length) {
    const selected =
      memberships.find((item) => item.organization_id === preferredOrganizationId) ||
      memberships[0];

    return {
      organization: selected.organizations,
      role: selected.role || "manager",
      siteScope: selected.site_scope || [],
      workspaces: memberships.map(workspaceOption),
    };
  }

  const name =
    user.user_metadata?.organization_name?.trim() ||
    `${user.user_metadata?.full_name || user.email?.split("@")[0] || "My"} Fleet`;

  const { data: organization, error: createError } = await supabase
    .from("organizations")
    .insert({ name, created_by: user.id })
    .select("id,name,plan,created_by")
    .single();

  if (createError) throw createError;

  const { data: createdMembership, error: createdMembershipError } = await supabase
    .from("organization_members")
    .select("organization_id,role,site_scope")
    .eq("organization_id", organization.id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (createdMembershipError) throw createdMembershipError;

  if (!createdMembership) {
    throw new Error("Workspace membership was not created. Please sign out and try again.");
  }

  return {
    organization,
    role: createdMembership.role || "manager",
    siteScope: createdMembership.site_scope || [],
    workspaces: [
      {
        organization_id: organization.id,
        organization_name: organization.name,
        plan: organization.plan,
        role: createdMembership.role || "manager",
        site_scope: createdMembership.site_scope || [],
      },
    ],
  };
}

// Separate the lightweight current scorecards from the paginated history so
// the dashboard can hydrate its primary KPIs without awaiting every page.
export async function fetchWorkspaceScorecards(supabase, organizationId, { signal } = {}) {
  const rows = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    if (signal?.aborted) throw new Error("Workspace scorecard request cancelled.");
    const query = supabase
      .from("driver_scorecards")
      // Only what the app uses. raw_data (source files, eMentor and compliance
      // details) made this about 5x larger and slowed every page load.
      .select("driver_id,organization_id,trid,full_name,site,status,period_start,period_end,week_label,performance,dcr,pod,iadc,cc,fico,ementor,mentor_score,psb,reattempts,concessions,lor,delivered,dnr_dpmo,dsc_dpmo,ce_dpmo,cdf_dpmo,scorecard_score,tier,risk,issue,data_confidence,metrics_created_at")
      .eq("organization_id", organizationId)
      .order("full_name")
      .order("driver_id")
      .range(from, from + pageSize - 1);
    const { data, error } = await (signal ? query.abortSignal(signal) : query);
    if (error) throw error;
    const page = data || [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

export async function refreshWorkspacePerformance(supabase, organizationId, { compact = false, summary = false } = {}) {
  const [scorecards, history] = await Promise.all([
    fetchWorkspaceScorecards(supabase, organizationId),
    summary ? fetchDashboardHistory(supabase, organizationId) :
      fetchAllDriverMetricRows(supabase, organizationId, { compact }).then(metricRows => ({ metricRows })),
  ]);
  return { scorecards, metricRows: history.metricRows || [], historySummary: history.historySummary || null };
}

export async function loadWorkspaceShellContext(supabase, user, preferredOrganizationId = null) {
  // Never create a new workspace if pending invitation redemption failed.
  const { error: inviteError } = await supabase.rpc("redeem_my_pending_invites");
  if (inviteError) throw inviteError;

  const [{ data: profile }, resolved] = await Promise.all([
    supabase.from("profiles").select("full_name,email").eq("id", user.id).maybeSingle(),
    resolveWorkspace(supabase, user, preferredOrganizationId),
  ]);

  const [
    { data: adminFlag, error: adminFlagError },
    access,
    brandingResult,
    permissionResult,
  ] = await Promise.all([
    supabase.rpc("is_platform_admin"),
    fetchWorkspaceAccess(supabase, resolved.organization.id),
    supabase.rpc("get_organization_branding", {
      p_organization_id: resolved.organization.id,
    }),
    supabase.rpc("get_my_effective_permissions", {
      p_organization_id: resolved.organization.id,
    }),
  ]);

  if (adminFlagError) throw adminFlagError;
  if (brandingResult.error) throw brandingResult.error;
  if (permissionResult.error) throw permissionResult.error;

  // Do not hold the first paint on a non-critical last-login write.
  supabase.rpc("touch_last_login").then(() => {}).catch(() => {});

  return {
    resolved,
    profile,
    platformAdmin: Boolean(adminFlag),
    access,
    branding: brandingResult.data || null,
    permissionState: permissionResult.data,
    commandCenter: null,
    scorecards: [],
    metricRows: [],
  };
}

export async function loadWorkspaceContext(supabase, user, preferredOrganizationId = null) {
  const shell = await loadWorkspaceShellContext(
    supabase,
    user,
    preferredOrganizationId
  );

  const [performance, commandCenter] = await Promise.all([
    refreshWorkspacePerformance(supabase, shell.resolved.organization.id),
    fetchCommandCenterSummary(supabase, shell.resolved.organization.id),
  ]);

  return {
    ...shell,
    commandCenter,
    ...performance,
  };
}
