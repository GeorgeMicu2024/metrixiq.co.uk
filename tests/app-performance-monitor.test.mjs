import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const sql=fs.readFileSync("supabase/migrations/20261202004000_app_performance_monitor.sql","utf8");
const dashboard=fs.readFileSync("components/DashboardClient.jsx","utf8");
const queue=fs.readFileSync("lib/data/appPerformance.js","utf8");
test("Performance telemetry is bounded and aggregate-only with guarded admin access",()=>{
 assert.match(sql,/v_count > 20/);
 assert.match(sql,/samples\+excluded.samples<=1000/);
 assert.match(sql,/alter table private\.app_perf_daily enable row level security/);
 assert.match(sql,/revoke all on private\.app_perf_daily, private\.app_perf_rate from public, anon, authenticated/);
 assert.match(sql,/not exists\(select 1 from public\.platform_admins where user_id=auth\.uid\(\)\)/);
 assert.match(sql,/where day<v_day-29/);
 assert.match(queue,/pending.push\(\{ metric, module, ms, device \}\)/);
 assert.match(queue,/if \(flushing \|\| !pending.length\) return/);
});
test("Real-user instrumentation measures named timings without blocking data hydration",()=>{
 for(const metric of ["workspace_open","workspace_switch","scorecards_ready","history_ready","navigation_shell","import_save","password_signin"])assert.ok(dashboard.includes('recordAppTiming("'+metric+'"'),metric);
 assert.match(dashboard,/void flushAppTimings\(supabase\)/);
 assert.match(dashboard,/clearAppTimings\(\); navigationTimingRef\.current = null/);
 assert.match(dashboard,/requestAnimationFrame/);
});
