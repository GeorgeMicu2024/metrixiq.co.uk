import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("Platform Monitor database functions enforce role guards and hide private presence", () => {
  const migration = fs.readFileSync("supabase/migrations/20261201230000_platform_monitor_v2.sql", "utf8");
  assert.match(migration, /create table if not exists private\.platform_presence/);
  assert.match(migration, /alter table private\.platform_presence enable row level security/i);
  assert.match(migration, /revoke all on private\.platform_presence from public, anon, authenticated/i);
  assert.match(migration, /create or replace function public\.admin_monitor_snapshot\(\)/);
  assert.match(migration, /create or replace function public\.admin_extend_workspace_trial/);
  assert.match(migration, /auth\.uid\(\) is null or not exists/);
  assert.match(migration, /stripe_subscription_id is not null/);
  assert.match(migration, /greatest\(now\(\),coalesce\(v_org\.trial_ends_at,now\(\)\)\) \+ interval '7 days'/);
  assert.doesNotMatch(migration, /storage_path\s+as/i);
});

test("Dashboard reports real session presence and global admin notifications", () => {
  const dashboard = fs.readFileSync("components/DashboardClient.jsx", "utf8");
  const alert = fs.readFileSync("components/admin/PlatformRegistrationAlerts.jsx", "utf8");
  assert.match(dashboard, /touchPlatformPresence/);
  assert.match(dashboard, /visibilitychange/);
  assert.match(dashboard, /platformAdmin && <PlatformRegistrationAlerts/);
  assert.match(alert, /metrixiq\.platformRegistrationAcknowledgedAt/);
  assert.match(alert, /Open Platform Monitor/);
});

test("Admin account directory offers safe +7-day trial extension and a mobile layout", () => {
  const admin = fs.readFileSync("components/admin/PlatformAdminView.jsx", "utf8");
  const monitor = fs.readFileSync("components/admin/PlatformMonitorDashboard.jsx", "utf8");
  assert.match(admin, /extendAdminWorkspaceTrial/);
  assert.match(admin, /Extend \+7 days/);
  assert.match(admin, /pm-mobile-accounts/);
  assert.match(monitor, /Stripe paid/);
  assert.match(monitor, /Login history/);
  assert.match(monitor, /Recent uploads/);
  assert.match(monitor, /Online now/);
});
