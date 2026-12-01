import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const sql=fs.readFileSync("supabase/migrations/20261202015000_developer_api_entitlements.sql","utf8");
const server=fs.readFileSync("lib/integrations/serverV9.js","utf8");
test("Developer API requires active full plan or unexpired trial and rejects suspended workspaces",()=>{
 assert.match(sql,/o\.suspended_at is null/);
 assert.match(sql,/o\.subscription_status='active' and o\.plan='full'/);
 assert.match(sql,/o\.subscription_status='trialing' and o\.trial_ends_at>now\(\)/);
 assert.match(sql,/not private\.has_active_full_plan\(v_key\.organization_id\)/);
 assert.match(sql,/auth_status:='plan_denied'/);
 assert.match(server,/\["scope_denied", "plan_denied"\]\.includes\(status\) \? 403/);
});
test("API usage upsert resolves ambiguous output parameter names using named constraint",()=>{
 assert.match(sql,/on conflict on constraint developer_api_usage_hourly_pkey/);
 assert.match(sql,/request_count=public\.developer_api_usage_hourly\.request_count\+1/);
 assert.doesNotMatch(sql,/on conflict \(api_key_id,bucket_start\)/);
});
test("Premium creation, delivery claims and API access enforce subscription server-side",()=>{
 assert.equal((sql.match(/if not private\.has_active_full_plan\(p_organization_id\) then/g)||[]).length,3);
 assert.match(sql,/select private\.has_active_full_plan\(p_organization_id\) and/);
 assert.match(sql,/where private\.has_active_full_plan\(q\.organization_id\)/);
 assert.match(sql,/where private\.has_active_full_plan\(d\.organization_id\)/);
});
test("Driver master respects station scope and anonymous RPC execution is revoked",()=>{
 assert.match(sql,/not private\.is_platform_privileged\(\) and not private\.can_access_driver\(p_organization_id,p_driver_id\)/);
 assert.match(sql,/revoke execute on function public\.get_mentor_alias_map\(uuid,text\), public\.set_driver_master_status\(uuid,uuid,text\) from public,anon/);
});
