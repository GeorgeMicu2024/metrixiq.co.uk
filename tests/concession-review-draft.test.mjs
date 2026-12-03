import test from "node:test";
import assert from "node:assert/strict";
import {buildConcessionReviewDraft} from "../lib/analytics/concessionReviewDraft.js";
const group={label:"FLAT A, 1 SYNTHETIC STREET, YO21 1AB",postcodes:["YO21 1AB"],driverCount:2,events:[{tracking:"UK000001",site:"DZM1",date:"2026-11-20"},{tracking:"UK000002",site:"DZM1",date:"2026-11-21"}]};
const input={group,period:{start:"2026-10-01",end:"2026-12-03"},reviewedEvidence:"Verified POD records and delivery notes.",requestedReview:"Please review the reported concessions.",approved:true};
test("review draft contains unique shipment evidence and does not expose the property by default",()=>{
  const draft=buildConcessionReviewDraft({...input,group:{...group,events:[...group.events,group.events[0]]}});
  assert.match(draft,/Distinct shipments: 2/);
  assert.match(draft,/Postcode district: YO21\n/);
  assert.match(draft,/UK000001/);
  assert.match(draft,/not a finding of customer abuse or driver fault/);
  assert.doesNotMatch(draft,/FLAT A|SYNTHETIC STREET|YO21 1AB/);
  assert.equal(draft.match(/UK000001/g).length,1);
});
test("review cannot proceed without approval and reviewed evidence",()=>{
  assert.throws(()=>buildConcessionReviewDraft({...input,approved:false}),/manually reviewed/);
  assert.throws(()=>buildConcessionReviewDraft({...input,reviewedEvidence:" "}),/Enter reviewed evidence/);
  assert.throws(()=>buildConcessionReviewDraft({...input,requestedReview:""}),/requested review/);
});
test("single shipment, contradictory records or mixed postcodes cannot create an investigation report",()=>{
  assert.throws(()=>buildConcessionReviewDraft({...input,group:{...group,events:[group.events[0],group.events[0]]}}),/two distinct/);
  assert.throws(()=>buildConcessionReviewDraft({...input,group:{...group,events:[...group.events,{...group.events[0],site:"DLS4"}]}}),/Conflicting/);
  assert.throws(()=>buildConcessionReviewDraft({...input,group:{...group,postcodes:["YO21 1AB","LS12 1AB"]}}),/inconsistent/);
  assert.throws(()=>buildConcessionReviewDraft({...input,group:{...group,events:[group.events[0],{...group.events[1],date:"2026-09-01"}]}}),/outside/);
});
