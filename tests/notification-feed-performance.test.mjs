import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("Notification feed retains membership and station authorization with set-based driver scope",()=>{
  const sql=fs.readFileSync("supabase/migrations/20261202001500_notification_feed_set_based_access.sql","utf8");
  assert.match(sql,/not public\.is_workspace_member\(p_organization_id\) and not v_privileged/);
  assert.match(sql,/m\.organization_id=p_organization_id and m\.user_id=\(select auth\.uid\(\)\)/);
  assert.match(sql,/ne\.organization_id=p_organization_id/);
  assert.match(sql,/ne\.driver_id is null or v_privileged or \(ne\.organization_id,ne\.driver_id\) in/);
  assert.match(sql,/private\.accessible_driver_keys\(\)/);
  assert.match(sql,/ne\.site is null or v_privileged or coalesce\(v_all_sites,false\) or upper\(btrim\(ne\.site\)\)=any/);
  assert.match(sql,/revoke all on function public\.list_notification_events\(uuid,text,integer\) from public,anon/);
  assert.match(sql,/limit greatest\(1,least\(coalesce\(p_limit,200\),1000\)\)/);
});
