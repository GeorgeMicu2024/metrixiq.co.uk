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

import {summarizeLiveData} from "../lib/ai-lab/live-summary.mjs";
test("AI health distinguishes missing metrics and zero DNR from absent DNR",()=>{
  const report=summarizeLiveData({site:"DZM1",period:"W48",metricRows:[{dcr:99,pod:99,iadc:null},{dcr:null}],concessionRows:[{dnr:0}]});
  assert.equal(report.dataHealth.status,"missing metric evidence");
  assert.ok(report.dataHealth.missingMetrics.includes("IADC"));
  assert.ok(report.dataHealth.partiallyPopulatedMetrics.includes("DCR"));
  assert.equal(report.dataHealth.dnrEvidenceAvailable,true);
  assert.equal(report.dataHealth.feedbackEvidenceAvailable,false);
});
test("AI health does not infer absent metrics from truncated retrieval",()=>{
  const report=summarizeLiveData({site:"DLS2",period:"W48",metricRows:[{dcr:99}],truncated:{metrics:true}});
  assert.equal(report.dataHealth.status,"partial retrieval");
  assert.deepEqual(report.dataHealth.missingMetrics,[]);
  assert.equal(report.dataHealth.metricCoverageUnknown,true);
  assert.equal(report.dataHealth.dnrEvidenceAvailable,false);
});

import {compareWeeklyHealth} from "../lib/governance/weeklyHealth.mjs";
const prior={site:"DZM1",week:"W47",end:"2026-11-22",...summarizeHealth([{dcr:99,iadc:80},{dcr:98,iadc:81}])};
const current={site:"DZM1",week:"W48",end:"2026-11-29",...summarizeHealth([{dcr:99},{dcr:null}])};
test("weekly comparison measures source coverage and lost evidence, not KPI changes",()=>{
  const result=compareWeeklyHealth(current,prior);
  assert.equal(result.comparable,true);
  assert.equal(result.changes.find(x=>x.metric==="dcr").coverageDeltaPp,-50);
  assert.equal(result.changes.find(x=>x.metric==="iadc").lostEvidence,true);
});
test("weekly comparison rejects gaps, different sites and truncated data",()=>{
  for(const p of [{...prior,end:"2026-11-15"},{...prior,site:"DLS2"},{...prior,partial:true},null])
    assert.equal(compareWeeklyHealth(current,p).comparable,false);
});
test("weekly comparison handles year boundary and nonempty sources",()=>{
  assert.equal(compareWeeklyHealth({...current,week:"W01",end:"2027-01-03"},{...prior,week:"W52",end:"2026-12-27"}).comparable,true);
  assert.equal(compareWeeklyHealth({...current,records:0},prior).comparable,false);
});

import {mapHealthSites} from "../lib/governance/weeklyHealth.mjs";
test("site requests run with bounded concurrency and retain site order",async()=>{
  let active=0,max=0;
  const results=await mapHealthSites(["DZM1","DLS2","DLS4","DXM3"],async site=>{
    active++;max=Math.max(max,active);
    await Promise.resolve();
    active--;
    if(site==="DLS2")throw new Error("unavailable");
    return {site};
  },new AbortController().signal,2);
  assert.equal(max,2);
  assert.deepEqual(results,[{site:"DZM1"},{site:"DLS2",error:true},{site:"DLS4"},{site:"DXM3"}]);
});
test("aborted site requests never expose stale results or launch queued work",async()=>{
  const abort=new AbortController();
  let calls=0;
  const results=await mapHealthSites(["DZM1","DLS2","DLS4"],async site=>{
    calls++;abort.abort();return {site};
  },abort.signal,1);
  assert.equal(calls,1);
  assert.deepEqual(results,[]);
});
