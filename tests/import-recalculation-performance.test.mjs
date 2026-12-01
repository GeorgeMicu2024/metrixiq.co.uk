import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("Driver directory sync retains existing role gate, name ranking and site inference",()=>{
 const sql=fs.readFileSync("supabase/migrations/20261202012500_driver_directory_set_based_access.sql","utf8");
 assert.match(sql,/private\.has_org_role\(p_organization_id, array\['owner','admin','manager'\]\)/);
 assert.equal((sql.match(/private\.accessible_driver_keys\(\)/g)||[]).length,4);
 assert.equal((sql.match(/private\.is_platform_privileged\(\)/g)||[]).length,1);
 assert.match(sql,/case when a\.alias_type='name' then 0 else 1 end,\s*a\.confidence desc nulls last,\s*length\(a\.alias_value\) desc/);
 assert.match(sql,/lower\(d\.full_name\) like 'unresolved%'/);
 assert.match(sql,/count\(distinct d\.site\)=1/);
 assert.match(sql,/d\.site is null or btrim\(d\.site\)=''/);
 assert.match(sql,/revoke all on function public\.sync_driver_directory\(uuid\) from public,anon/);
});

test("Alert refresh keeps existing generator, site scope, latest-period selection and service access",()=>{
 const sql=fs.readFileSync("supabase/migrations/20261202012600_performance_alerts_narrow_scope.sql","utf8");
 assert.match(sql,/not public\.can_manage_workspace\(p_organization_id\)/);
 assert.match(sql,/not private\.can_access_site\(p_organization_id,v_site\)/);
 assert.match(sql,/v_privileged or v_user is null or \(dm\.organization_id,dm\.driver_id\) in/);
 assert.match(sql,/private\.accessible_driver_keys\(\)/);
 assert.match(sql,/lp\.activity_site is not distinct from dm\.activity_site/);
 assert.match(sql,/public\.generate_driver_alerts_for_metric\(r\.id\)/);
 assert.doesNotMatch(sql,/select dm\.\*/);
 assert.match(sql,/revoke all on function public\.refresh_performance_alerts\(uuid,text\) from public,anon/);
 assert.match(sql,/grant execute on function public\.refresh_performance_alerts\(uuid,text\) to authenticated,service_role/);
});
