import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createResolvedAliasBatch, saveResolvedMentorHash, persistResolvedNameAliases} from "../lib/persistence/identity.js";
import {fetchExistingMetricRows} from "../lib/persistence/driverMetrics.js";

test("Resolved identity aliases batch up to 100 rows and preserve conflict order",async()=>{
  const writes=[];
  const db={from(table){assert.equal(table,"driver_aliases");return {upsert(rows,options){assert.equal(options.onConflict,"organization_id,alias_type,alias_normalized");writes.push(rows.map(row=>({...row})));return Promise.resolve({error:null});}}}};
  const batch=createResolvedAliasBatch(db);
  for(let i=0;i<105;i++)await saveResolvedMentorHash(db,"org","driver-"+i,{mentorHash:"hash-"+i},batch);
  await saveResolvedMentorHash(db,"org","second-driver",{mentorHash:"hash-104"},batch);
  await persistResolvedNameAliases(db,{organizationId:"org",driverId:"driver-0",name:"Alex Morgan",confidence:0.9,source:"test"},batch);
  await batch.flush();
  assert.deepEqual(writes.map(rows=>rows.length),[100,5,3]);
  assert.equal(writes[1].at(-1).driver_id,"driver-104");
  assert.equal(writes[2][0].driver_id,"second-driver");
  assert.ok(writes.flat().every(row=>row.organization_id==="org"));
});
test("Alias batch propagates database errors",async()=>{
  const batch=createResolvedAliasBatch({from(){return {upsert(){return Promise.resolve({error:new Error("denied")});}}}});
  await saveResolvedMentorHash(null,"org","driver",{mentorHash:"hash"},batch);
  await assert.rejects(batch.flush(),/denied/);
});
test("Existing metric reads preserve original filters with at most four concurrent requests",async()=>{
  let active=0,peak=0;const calls=[];
  const db={from(table){assert.equal(table,"driver_metrics");let org,ids,week,site;return {
    select(){return this},eq(key,value){if(key==="organization_id")org=value;if(key==="week_label")week=value;if(key==="site")site=value;return this},
    in(key,value){assert.equal(key,"driver_id");ids=value;return this},is(key,value){assert.equal(key,"site");site=value;return this},
    then(resolve){active++;peak=Math.max(peak,active);calls.push([org,week,site,ids.length]);return new Promise(r=>setTimeout(r,2)).then(()=>{active--;return resolve({data:ids.map(driver_id=>({driver_id,site,week_label:week})),error:null});});}
  }}};
  const ids=Array.from({length:105},(_,i)=>"id-"+i);
  const result=await fetchExistingMetricRows(db,"org",ids,["W46","W47"],null,["DZM1"]);
  assert.equal(result.size,420);assert.equal(calls.length,8);assert.equal(peak,4);
  assert.ok(calls.every(call=>call[0]==="org"));
});
test("Import preserves preview reuse, concurrent duplicate lookup and compact dashboard refresh",()=>{
  const ui=fs.readFileSync("components/imports/ImportCenterV2.jsx","utf8");
  const flow=fs.readFileSync("lib/data/importWorkflow.js","utf8");
  for(const path of ["lib/persistence.js","lib/persistence/mentorDaily.js"]){
    const source=fs.readFileSync(path,"utf8");
    assert.match(source,/await aliasBatch\.flush\(\);\s*await seedIdentityRecords/);
    assert.ok((source.match(/await aliasBatch\.flush\(\)/g)||[]).length>=2);
  }
  assert.match(ui,/const \[parsed,dup\]=await Promise\.all/);
  assert.match(ui,/reusePreview\?preview:await analyseFiles\(accepted\)/);
  assert.match(flow,/refreshWorkspacePerformance\(supabase, organizationId, \{ compact: true, summary: true \}\)/);
});
