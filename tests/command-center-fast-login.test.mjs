import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const workspace = fs.readFileSync("lib/data/workspace.js","utf8");
const dashboard = fs.readFileSync("components/DashboardClient.jsx","utf8");
const sql = fs.readFileSync("supabase/migrations/20261202005500_command_center_set_based_access.sql","utf8");

test("Scorecard pagination returns more than 1000 drivers and respects workspace scope", async()=>{
  const start=workspace.indexOf("export async function fetchWorkspaceScorecards(");
  const end=workspace.indexOf("export async function refreshWorkspacePerformance(",start);
  const load=new Function(workspace.slice(start,end).replace("export async function","async function")+";return fetchWorkspaceScorecards;")();
  const requests=[];
  const all=Array.from({length:1105},(_,i)=>({driver_id:String(i)}));
  const db={from(table){
    assert.equal(table,"driver_scorecards");
    const q={};
    return {select(){return this},eq(k,v){assert.equal(k,"organization_id");assert.equal(v,"org");return this},order(){return this},range(a,b){q.a=a;q.b=b;requests.push([a,b]);return this},then(resolve){return Promise.resolve({data:all.slice(q.a,q.b+1),error:null}).then(resolve)}};
  }};
  assert.equal((await load(db,"org")).length,1105);
  assert.deepEqual(requests,[[0,999],[1000,1999]]);
  await assert.rejects(load(db,"org",{signal:{aborted:true}}),/cancelled/);
});
test("Effective permissions load in parallel before workspace is exposed",()=>{
  assert.match(workspace,/brandingResult,\s*permissionResult,\s*\] = await Promise\.all/);
  assert.match(workspace,/supabase\.rpc\("get_my_effective_permissions",/);
  assert.match(workspace,/if \(permissionResult\.error\) throw permissionResult\.error/);
  assert.match(dashboard,/return \{ context, permissionState: context\.permissionState \}/);
});
test("Command center retains workspace and site checks with set-based driver access",()=>{
  assert.match(sql,/not v_privileged and not public\.is_workspace_member/);
  assert.match(sql,/not private\.can_access_site\(p_organization_id,v_site\)/);
  assert.equal((sql.match(/private\.accessible_driver_keys\(\)/g)||[]).length,3);
  assert.equal((sql.match(/private\.is_platform_privileged\(\)/g)||[]).length,1);
  assert.match(sql,/revoke all on function public\.get_command_center_summary\(uuid,text\) from public,anon/);
});