export const PLAN_ORDER = Object.freeze({
  free: 0,
  pro: 1,
  business: 2,
  full: 3,
});

export const NAV_MIN_PLAN = Object.freeze({
  dashboard: "free",
  "command-center": "free",
  drivers: "free",
  "driver-master": "free",
  performance: "pro",
  billing: "free",
  finance: "free",
  settings: "free",

  "daily-dispatch": "pro",
  "pod": "pro",
  "dcr": "pro",
  "cc": "pro",
  "site-scorecards": "free",
  "driver-scorecards": "free",
  iadc: "pro",
  cdf: "pro",
  "customer-escalations": "pro",
  "concession-heatmap": "pro",
  mentor: "pro",
  concessions: "pro",
  "daily-concessions": "pro",
  coaching: "pro",
  "check-lor": "pro",
  ndnr: "pro",
  "check-mentor": "pro",
  notifications: "pro",
  "manager-chat": "pro",
  imports: "free",
  "data-quality": "pro",
  reports: "pro",

  "manager-control": "business",
  automation: "business",
  "mobile-manager": "pro",
  "site-operations": "business",
  evidence: "business",
  intelligence: "business",
  simulator: "business",
  "management-views": "business",
  audit: "business",
  integrations: "business",
  reliability: "business",
  "developer-platform": "full",
  portfolio: "full",
  "enterprise-settings": "full",
  team: "pro",
});

const NAV_PERMISSION = Object.freeze({
  dashboard: "view_dashboard",
  "command-center": "view_dashboard",
  "manager-control": "view_workflows",
  automation: "view_workflows",
  "mobile-manager": "manage_coaching",
  "site-operations": "view_site_operations",
  evidence: "view_incidents",
  drivers: "view_driver_data",
  "driver-master": "view_driver_data",
  performance: "view_scorecards",
  "daily-dispatch": "view_driver_data",
  "pod": "view_driver_data",
  "dcr": "view_driver_data",
  "cc": "view_driver_data",
  iadc: "view_driver_data",
  cdf: "view_driver_data",
  "customer-escalations": "manage_incidents",
  "concession-heatmap": "view_driver_data",
  mentor: "view_driver_data",
  concessions: "view_driver_data",
  "daily-concessions": "view_driver_data",
  notifications: "view_driver_data",
  "manager-chat": "view_driver_data",
  "site-scorecards": "view_scorecards",
  "driver-scorecards": "view_scorecards",
  simulator: "view_scorecards",
  "management-views": "view_scorecards",
  intelligence: "view_reports",
  coaching: "manage_coaching",
  "check-lor": "view_driver_data",
  ndnr: "view_driver_data",
  "check-mentor": "view_driver_data",
  imports: "manage_imports",
  "data-quality": "resolve_data_quality",
  reports: "view_reports",
  audit: "view_audit",
  integrations: "view_integrations",
  reliability: "view_reliability",
  "developer-platform": "view_developer_platform",
  portfolio: "view_portfolio",
  "enterprise-settings": "view_enterprise_settings",
  team: "manage_team",
  billing: "view_billing",
  finance: "view_billing",
});

export function canAccessNav(id, access, platformAdmin, workspaceRole = "viewer", permissions = null) {
  if (id === "finance") {
    const role = String(workspaceRole || "viewer").toLowerCase();
    return ["owner", "admin"].includes(role) && canAccessNav("billing", access, platformAdmin, workspaceRole, permissions);
  }
  if (id === "customer-escalations" && !platformAdmin && !["owner","admin","manager"].includes(String(workspaceRole || "").toLowerCase())) return false;
  if (id === "ai-lab") return Boolean(platformAdmin);
  if (id === "admin") return Boolean(platformAdmin);
  if (platformAdmin) return true;

  const role = String(workspaceRole || "viewer").toLowerCase();
  const managers = ["owner", "admin", "manager"];

  if (permissions && NAV_PERMISSION[id] && permissions[NAV_PERMISSION[id]] === false) {
    return false;
  }

  if (!permissions && ["billing", "team", "imports", "data-quality", "audit"].includes(id) && !managers.includes(role)) {
    return false;
  }

  const effective = String(access?.effective_plan || "free").toLowerCase();
  const required = NAV_MIN_PLAN[id] || "full";

  return (PLAN_ORDER[effective] ?? 0) >= (PLAN_ORDER[required] ?? 3);
}

// Pages built around one operator's own report formats (DCSL wave plans and
// DLS4 daily POD/DCR rankings). Other customers cannot use them, so they stay
// hidden unless the workspace runs one of those stations or is DCSL itself.
export const STATION_SPECIFIC_VIEWS = Object.freeze(new Set(["daily-dispatch", "dls4-pod-yesterday", "dcr-yesterday"]));
const STATION_TOOL_SITES = new Set(["DLS2", "DLS4", "DZM1"]);

export function hasStationTools({ platformAdmin = false, organizationName = "", sites = [] } = {}) {
  if (platformAdmin) return true;
  if (/\b(DCSL|Danube Courier)/i.test(String(organizationName || ""))) return true;
  return (sites || []).some((site) => STATION_TOOL_SITES.has(String(site || "").trim().toUpperCase()));
}

export function canShowStationView(id, stationTools) {
  return !STATION_SPECIFIC_VIEWS.has(id) || Boolean(stationTools);
}
