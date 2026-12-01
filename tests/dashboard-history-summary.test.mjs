import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fetchDashboardHistory } from "../lib/data/dashboardHistory.js";

test("Dashboard summary uses one workspace-scoped RPC and sorts periods",async()=>{
 const calls=[];
 const db={rpc(name,args){calls.push([name,args]);return Promise.resolve({data:{historyBySite:{all:[{key:"W48",sortValue:"2026-11-29"},{key:"W47",sortValue:"2026-11-22"}],DZM1:[]},evidenceSites:["DZM1"],requiresDetail:false},error:null});},from(){throw new Error("Unexpected detailed fetch");}};
 const result=await fetchDashboardHistory(db,"org");
 assert.deepEqual(calls,[["get_dashboard_history",{p_organization_id:"org"}]]);
 assert.deepEqual(result.historySummary.historyBySite.all.map(p=>p.key),["W47","W48"]);
 assert.deepEqual(result.historySummary.evidenceSites,["DZM1"]);
 assert.deepEqual(result.metricRows,[]);
});
test("Incomplete site cards retain original detailed metric fallback",async()=>{
 const db={rpc(){return Promise.resolve({data:{historyBySite:{},evidenceSites:[],requiresDetail:true},error:null});},from(table){assert.equal(table,"driver_metrics");return {select(){return this},eq(k,v){assert.equal(k,"organization_id");assert.equal(v,"org");return this},order(){return this},range(){return this},then(resolve){return Promise.resolve({data:[{driver_id:"d",raw_dcr:99.1}],error:null}).then(resolve)}}}};
 const result=await fetchDashboardHistory(db,"org");
 assert.equal(result.historySummary,null);
 assert.equal(result.metricRows[0].raw_data.dcr,99.1);
});
test("Summary does not bypass RLS and refuses unrelated RPC errors",async()=>{
 const sql=fs.readFileSync("supabase/migrations/20261202011000_dashboard_history_summary.sql","utf8");
 assert.match(sql,/security invoker/);
 assert.match(sql,/dm.organization_id=p_organization_id/);
 assert.match(sql,/revoke all on function public\.get_dashboard_history\(uuid\) from public,anon/);
 assert.match(sql,/coalesce\(dm.mentor_score,dm.ementor,dm.fico\)/);
 assert.match(sql,/count\(\*\) driver_count/);
 assert.match(sql,/requiresDetail/);
 await assert.rejects(fetchDashboardHistory({rpc(){return Promise.resolve({error:Object.assign(new Error("Denied"),{code:"42501"})})}},"org"),/Denied/);
});
