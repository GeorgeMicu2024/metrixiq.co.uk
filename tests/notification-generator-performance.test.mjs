import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const sql=fs.readFileSync("supabase/migrations/20261202002500_notification_generator_set_based_access.sql","utf8");

test("Generator reuses authenticated scope without changing existing notification rules",()=>{
  assert.equal((sql.match(/insert into public\.notification_events/g)||[]).length,10);
  assert.equal((sql.match(/on conflict \(organization_id,dedupe_key\) do update/g)||[]).length,10);
  assert.equal((sql.match(/private\.is_platform_privileged\(\)/g)||[]).length,1);
  assert.equal((sql.match(/private\.accessible_driver_keys\(\)/g)||[]).length,6);
  assert.equal((sql.match(/private\.driver_point_score\(/g)||[]).length,2);
  assert.match(sql,/not private\.has_workspace_permission\(p_organization_id,'manage_workflows'\)/);
  assert.match(sql,/m\.user_id=\(select auth\.uid\(\)\)/);
  assert.match(sql,/revoke all on function public\.refresh_notification_events\(uuid\) from public, anon/);
  assert.match(sql,/return v_count/);
});
