import test from "node:test";
import assert from "node:assert/strict";
import {scopeHealthSites,summarizeHealth,healthStatus,WEEK_LABELS} from "../lib/governance/weeklyHealth.mjs";
test("site scope is explicit and never falls back to all sites",()=>{
  assert.deepEqual(scopeHealthSites(["DLS2","dls4","DLS2",""],"all"),["DLS2","DLS4"]);
  assert.deepEqual(scopeHealthSites(["DLS2"],"DLS4"),[]);
});
test("all valid W-number labels include padded weeks and exclude daily labels",()=>{
  assert.ok(WEEK_LABELS.includes("W01")&&WEEK_LABELS.includes("W53"));
  assert.ok(!WEEK_LABELS.includes("W00")&&!WEEK_LABELS.includes("W54"));
});
test("zero is numeric evidence, not a missing metric",()=>{
  const row=summarizeHealth([{dcr:0,pod:null,iadc:"",cdf_dpmo:0,concessions:0}]);
  assert.equal(row.counts.dcr,1);
  assert.equal(row.counts.concessions,1);
  assert.deepEqual(row.missing,["pod","iadc"]);
  assert.equal(healthStatus([row]),"Missing metric evidence");
});
test("truncated results never claim all metrics present or missing",()=>{
  const row=summarizeHealth([{dcr:99}],1001);
  assert.equal(row.partial,true);
  assert.deepEqual(row.missing,[]);
  assert.equal(healthStatus([row]),"Coverage incomplete");
});
test("errors and empty periods are not healthy",()=>{
  assert.equal(healthStatus([{error:true}]),"Coverage incomplete");
  assert.equal(healthStatus([summarizeHealth([])]),"Missing metric evidence");
  assert.equal(healthStatus([]),"No accessible weekly evidence");
});
test("complete record evidence is distinguished from metric completeness",()=>{
  const row=summarizeHealth([{dcr:99,pod:99,iadc:80,cdf_dpmo:1,concessions:0}]);
  assert.equal(healthStatus([row]),"All monitored metrics present");
});
