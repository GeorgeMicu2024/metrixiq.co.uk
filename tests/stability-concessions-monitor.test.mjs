import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fetchConcessionSnapshots,fetchDriverScorecardConcessionSnapshots,fetchLatestConcessionRoster,fetchDzm1DeliveryConcessions } from "../lib/data/concessions.js";
import { fetchPlatformMonitor } from "../lib/data/platformMonitor.js";

function fakeData(records){
 const calls=[];
 return {calls,db:{from(table){const filters=[];const q={table,filters};return {
 select(value){q.select=value;return this},eq(k,v){filters.push([k,v]);return this},gt(k,v){filters.push([k,">",v]);return this},like(k,v){filters.push([k,"like",v]);return this},order(){return this},
 range(a,b){calls.push({...q,range:[a,b]});return Promise.resolve({data:records.slice(a,b+1),error:null});},
 limit(n){calls.push({...q,limit:n});return Promise.resolve({data:records.slice(0,n),error:null});}
 };}}};
}
test("Concession snapshots and scorecard evidence are not truncated at 1000 rows",async()=>{
 const records=Array.from({length:1105},(_,i)=>({id:i,dnr:i%3,site:"DZM1"}));
 const {db,calls}=fakeData(records);
 assert.deepEqual(await fetchConcessionSnapshots(db,"org","DZM1"),records);
 assert.deepEqual(calls.map(c=>c.range),[[0,999],[1000,1999]]);
 assert.ok(calls.every(c=>c.filters.some(([k,v])=>k==="organization_id"&&v==="org")));
 assert.ok(calls.every(c=>!c.filters.some(([k])=>k==="dnr")));
 calls.length=0;
 await fetchConcessionSnapshots(db,"org","DLS4");
 assert.ok(calls.every(c=>c.filters.some(f=>f.join(",")==="dnr,>,0")));
 assert.deepEqual(await fetchDriverScorecardConcessionSnapshots(db,"org"),records);
 assert.deepEqual(await fetchDzm1DeliveryConcessions(db,"org"),records);
});
test("Latest roster only selects identity and is paginated independently of concession totals",async()=>{
 const records=Array.from({length:1105},(_,i)=>({driver_id:"id-"+i,period_start:"2026-11-22",period_end:"2026-11-28",driver:{id:"id-"+i,trid:"trid-"+i,full_name:"Driver "+i}}));
 const {db,calls}=fakeData(records);
 const result=await fetchLatestConcessionRoster(db,"org","DZM1");
 assert.equal(result.length,1105);
 assert.equal(result.at(-1).id,"TRID-1104");
 assert.ok(calls.every(c=>c.table==="driver_metrics"&&!c.select.includes("dnr")));
 assert.ok(calls.every(c=>c.filters.some(f=>f.join(",")==="site,DZM1")));
});
test("Monitor coalesces concurrent reads only for the same session and does not cache completed results",async()=>{
 let token="session-a",calls=0;const finish=[];
 const db={auth:{getSession:async()=>({data:{session:{access_token:token}}})},rpc(){calls++;return new Promise(resolve=>finish.push(resolve));}};
 const a=fetchPlatformMonitor(db),b=fetchPlatformMonitor(db);
 await Promise.resolve();await Promise.resolve();
 assert.equal(calls,1);
 token="session-b";const c=fetchPlatformMonitor(db);
 await Promise.resolve();await Promise.resolve();
 assert.equal(calls,2);
 finish[0]({data:{metrics:{registered_users:2}}});finish[1]({data:{metrics:{registered_users:3}}});
 assert.deepEqual(await a,await b);assert.equal((await c).metrics.registered_users,3);
 const d=fetchPlatformMonitor(db);await Promise.resolve();await Promise.resolve();assert.equal(calls,3);finish[2]({data:{metrics:{registered_users:4}}});await d;
});
test("Admin polling pauses hidden tabs and resumes on visibility changes",()=>{
 for(const path of ["components/admin/PlatformRegistrationAlerts.jsx","components/admin/PlatformMonitorDashboard.jsx"]){
  const code=fs.readFileSync(path,"utf8");
  assert.match(code,/inFlight \|\| document\.visibilityState !== "visible"/);
  assert.match(code,/document\.addEventListener\("visibilitychange"/);
  assert.match(code,/document\.removeEventListener\("visibilitychange"/);
 }
});
