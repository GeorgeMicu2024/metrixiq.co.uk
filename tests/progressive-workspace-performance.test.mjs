import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const dashboard=fs.readFileSync("components/DashboardClient.jsx","utf8");
const workspace=fs.readFileSync("lib/data/workspace.js","utf8");
const metrics=fs.readFileSync("lib/data/driverMetrics.js","utf8");
const sql=fs.readFileSync("supabase/migrations/20261202000100_driver_metrics_set_based_rls.sql","utf8");

test("Current scores and full history hydrate independently and remain workspace scoped",()=>{
  const hydrate=dashboard.slice(dashboard.indexOf("function hydrateWorkspacePerformance("),dashboard.indexOf("async function fetchWorkspaceShellForUser("));
  assert.match(hydrate,/fetchWorkspaceScorecards\(supabase, organizationId,/);
  assert.match(hydrate,/fetchAllDriverMetricRows\(supabase, organizationId,/);
  assert.match(hydrate,/workspaceDataScopeRef\.current === scope && scope\.revision === revision/);
  assert.match(hydrate,/if \(isCurrent\(\)\) \{ setDbDrivers/);
  assert.match(hydrate,/if \(isCurrent\(\)\) \{ setMetricHistoryRows/);
  assert.match(workspace,/export async function fetchWorkspaceScorecards/);
});

test("Workspace history retains all pages, stable ordering and cancellation",()=>{
  assert.match(metrics,/while \(true\)/);
  assert.match(metrics,/\.order\("period_end", \{ ascending: true \}\)\s*\.order\("id", \{ ascending: true \}\)/);
  assert.match(metrics,/query\.abortSignal\(signal\)/);
  assert.match(dashboard,/workspaceDataScopeRef\.current\?\.controller\.abort\(\)/);
});

test("Command center cache belongs to the authenticated workspace and clears on import",()=>{
  assert.match(dashboard,/userId: user\.id, revision: 0, summaries: new Map\(\)/);
  assert.match(dashboard,/Date\.now\(\) - cached\.timestamp < 20000/);
  assert.match(dashboard,/importScope\.revision \+= 1/);
  assert.match(dashboard,/importScope\.summaries\.clear\(\)/);
});

test("Metrics SELECT uses the same authorized organization-driver pair, not elevated platform access",()=>{
  assert.match(sql,/join public\.organization_members m\s+on m\.organization_id = d\.organization_id/);
  assert.match(sql,/m\.user_id = \(select auth\.uid\(\)\)/);
  assert.match(sql,/m\.role in \('owner','admin'\)/);
  assert.match(sql,/upper\(btrim\(d\.site\)\) = any\(coalesce\(m\.site_scope,/);
  assert.match(sql,/using \(\(organization_id, driver_id\) in \(/);
  assert.match(sql,/revoke all on function private\.accessible_driver_keys\(\) from public, anon/);
  assert.doesNotMatch(sql,/alter policy driver_metrics_(insert|update|delete)/);
  assert.doesNotMatch(sql,/disable row level security/);
});
