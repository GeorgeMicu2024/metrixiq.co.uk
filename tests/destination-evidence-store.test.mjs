import test from "node:test";
import assert from "node:assert/strict";
import {planDestinationEvidenceSave,restoreDestinationEvidence,insertDestinationEvidence} from "../lib/analytics/destinationEvidenceStore.js";
const scope={organizationId:"org-a",site:"all",allowedSites:["DZM1"],end:"2026-12-03",weeks:12};
const ev=(n,patch={})=>({id:"event-"+n,organization_id:"org-a",site:"DZM1",tracking_id:"UK00000"+n,feedback_date:"2026-11-20",postal_code:"YO21 1AB",dnr_concession:true,...patch});
const ref=(n,patch={})=>({tracking_id:"UK00000"+n,site:"DZM1",postcode:"YO21 1AB",destination_id:"DEST-QA-001",...patch});
const stored=(n,patch={})=>({organization_id:"org-a",site:"DZM1",feedback_event_id:"event-"+n,destination_ref:"DEST-QA-001",expires_at:"2027-02-01T00:00:00Z",...patch});
test("only verified opaque references for exact authorised shipment matches are persisted",()=>{
  const events=[ev(1),ev(2),ev(3,{organization_id:"org-b"}),ev(4,{site:"DLS4"}),ev(5),ev(6)];
  const rows=[ref(1),ref(2,{destination_id:"",premise:"1",street:"SYNTHETIC STREET"}),ref(3),ref(4),ref(5,{postcode:"LS12 1AB"}),ref(6,{destination_id:"1 SYNTHETIC STREET"})];
  const plan=planDestinationEvidenceSave(events,rows,[],scope,{verified:true});
  assert.deepEqual(plan.inserts,[{organization_id:"org-a",feedback_event_id:"event-1",site:"DZM1",destination_ref:"DEST-QA-001"}]);
  assert.equal(plan.sessionOnly,1);
  assert.equal(plan.rejected,4);
  assert.doesNotMatch(JSON.stringify(plan.inserts),/SYNTHETIC STREET|YO21 1AB|UK000001/);
  assert.throws(()=>planDestinationEvidenceSave(events,rows,[],scope),/Verified/);
});
test("reimports skip existing identical references and never overwrite inconsistent evidence",()=>{
  const events=[ev(1),ev(2),ev(3),ev(4),ev(5,{postal_code:"LS12 1AB"})];
  const plan=planDestinationEvidenceSave(events,[ref(1),ref(2,{destination_id:"DEST-QA-NEW"}),ref(3),ref(3,{destination_id:"DEST-QA-ALT"}),ref(4),ref(5,{postcode:"LS12 1AB"})],[stored(1),stored(2)],scope,{verified:true});
  assert.equal(plan.inserts.length,0);
  assert.ok(plan.conflicting>=3);
  const identical=planDestinationEvidenceSave(events,[ref(1)],[stored(1)],scope,{verified:true});
  assert.equal(identical.alreadySaved,1);
  assert.equal(identical.inserts.length,0);
});
test("ambiguous duplicate event identities cannot persist a new destination reference",()=>{
  const plan=planDestinationEvidenceSave([ev(1),ev(1,{id:"duplicate"})],[ref(1)],[],scope,{verified:true});
  assert.equal(plan.inserts.length,0);
  assert.equal(plan.rejected,1);
});
test("restoration requires live expiry, matching event, DNR status, organisation and authorised site",()=>{
  const events=[ev(1),ev(2),ev(3,{organization_id:"org-b"}),ev(4,{site:"DLS4"}),ev(5,{dnr_concession:false}),ev(6)];
  const rows=[stored(1),stored(2,{expires_at:"2026-10-01"}),stored(3),stored(4,{site:"DLS4"}),stored(5),stored(6,{site:"DLS4"}),stored(7)];
  assert.deepEqual(restoreDestinationEvidence(events,rows,scope,{now:Date.parse("2026-12-03")}),[{tracking_id:"UK000001",site:"DZM1",postcode:"YO21 1AB",destination_id:"DEST-QA-001"}]);
});
test("persistence inserts without upsert and stops after a failed batch",async()=>{
  let calls=0;
  const client={from(t){assert.equal(t,"concession_destination_evidence");return {async insert(batch){calls++;assert.ok(batch.length<=100);return {error:calls===2?{code:"23505"}:null};}};}};
  const plan={inserts:Array.from({length:201},(_,i)=>({feedback_event_id:"test-"+i}))};
  const r=await insertDestinationEvidence(client,plan);
  assert.equal(r.saved,100);
  assert.equal(calls,2);
  assert.match(r.error,/Reload and review/);
});
