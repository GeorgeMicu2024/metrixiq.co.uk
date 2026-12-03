import test from "node:test";
import assert from "node:assert/strict";
import {fullPostcode,buildConcessionIntelligence,scorecardDnrRows,concessionHistoryWindow} from "../lib/analytics/concessionIntelligence.js";
const scope={organizationId:"org-a",site:"all",allowedSites:["DZM1"],end:"2026-12-03",weeks:12};
const event=(id,patch={})=>({tracking_id:"UK00000"+id,id:"event"+id,organization_id:"org-a",site:"DZM1",feedback_date:"2026-11-20",postal_code:"YO21 1AB",driver_id:"driver-"+id,dnr_concession:true,...patch});
const evidence=(id,patch={})=>({tracking_id:"UK00000"+id,site:"DZM1",postcode:"YO21 1AB",premise:"1",street:"Synthetic Test Street",unit:"",...patch});
test("same postcode does not establish same destination, and shipment duplicates count once",()=>{
  const events=[event(1),event(1,{id:"duplicate"}),event(2),event(3,{organization_id:"org-b"}),event(4,{site:"DLS4"}),event(5,{dnr_concession:false}),event(6,{feedback_date:"2025-12-03"}),event(7,{postal_code:"YO21"})];
  const r=buildConcessionIntelligence(events,[],scope);
  assert.equal(r.uniqueShipments,3);
  assert.equal(r.missingPostcode,1);
  assert.equal(r.postcodeGroups[0].count,2);
  assert.equal(r.destinationGroups.length,0);
});
test("exact matching addresses group together but distinct flat units remain separate",()=>{
  const events=[event(1),event(2),event(3),event(4)];
  const rows=[evidence(1,{unit:"Flat A"}),evidence(2,{unit:" flat  a "}),evidence(3,{unit:"Flat B"}),evidence(4,{site:"DLS4"})];
  const r=buildConcessionIntelligence(events,rows,scope);
  assert.equal(r.matchedEvidence,3);
  assert.equal(r.rejectedEvidence,1);
  assert.equal(r.destinationGroups.length,1);
  assert.equal(r.destinationGroups[0].count,2);
  assert.equal(r.destinationGroups[0].driverCount,2);
  assert.match(r.destinationGroups[0].label,/FLAT A/);
  assert.equal(r.postcodeGroups[0].count,4);
});
test("conflicting shipment and destination evidence never silently produces a match",()=>{
  const r=buildConcessionIntelligence([event(1),event(1,{postal_code:"LS12 1AB"}),event(2),event(3)], [evidence(2,{destination_id:"A-123"}),evidence(2,{destination_id:"B-456"}),evidence(3,{postcode:"LS12 1AB"})],scope);
  assert.equal(r.conflictingShipments,1);
  assert.equal(r.ambiguousEvidence,1);
  assert.equal(r.matchedEvidence,0);
  assert.equal(r.rejectedEvidence,1);
  assert.equal(r.destinationGroups.length,0);
});
test("same reference at two different postcodes is inconsistent",()=>{
  const r=buildConcessionIntelligence([event(1),event(2,{postal_code:"LS12 1AB"})],[evidence(1,{destination_id:"ID-ONE"}),evidence(2,{destination_id:"ID-ONE",postcode:"LS12 1AB"})],scope);
  assert.equal(r.conflictingDestinations,1);
  assert.equal(r.matchedEvidence,0);
});
test("full postcode normalization never treats a district as a property",()=>{
  assert.equal(fullPostcode(" yo211ab "), "YO21 1AB");
  assert.equal(fullPostcode("YO21"), "");
});
test("scorecard DPMO stays a source metric and missing values remain unknown",()=>{
  const rows=scorecardDnrRows([{id:"1",year:2026,week:48,site:"DZM1",metrics:{dnr_dpmo:{value:"1,200"}}},{id:"2",year:2026,week:47,site:"DZM1",metrics:{}},{id:"3",year:2026,week:46,site:"DLS4",metrics:{dnr_dpmo:{value:0}}}]);
  assert.deepEqual(rows.map(r=>r.dpmo),[1200,null,0]);
});

test("extended history uses inclusive UTC calendar days and preserves legacy windows",()=>{
  for(const [days,start] of [[30,"2026-11-04"],[90,"2026-09-05"],[180,"2026-06-07"],[365,"2025-12-04"]]){
    const result=concessionHistoryWindow({...scope,days});
    assert.equal(result.start,start);assert.equal(result.end,"2026-12-03");
  }
  assert.equal(concessionHistoryWindow({...scope,end:"2024-03-01",days:30}).start,"2024-02-01");
  assert.equal(concessionHistoryWindow(scope).start,"2026-09-11");
  assert.throws(()=>concessionHistoryWindow({...scope,days:999}));
  assert.throws(()=>concessionHistoryWindow({...scope,end:"2026-02-30",days:30}));
});
test("365-day review counts only authorised distinct DNR shipments in period",()=>{
  const r=buildConcessionIntelligence([event(1,{feedback_date:"2025-12-04"}),event(2),event(3,{feedback_date:"2025-12-03"}),event(4,{organization_id:"org-b"}),event(5,{site:"DLS4"}),event(6,{feedback_date:"2026-12-04"})],[],{...scope,days:365});
  assert.equal(r.uniqueShipments,2);assert.equal(r.postcodeGroups[0].count,2);assert.equal(r.destinationGroups.length,0);
});

test("street ranking uses exact matched structured evidence and deduplicates shipments",()=>{
 const events=[event(1),event(1,{id:"duplicate"}),event(2,{feedback_date:"2026-11-21"}),event(3,{postal_code:"YO21 1AC"}),event(4,{postal_code:"LS12 1AB"}),event(5),event(6,{organization_id:"org-b"})];
 const rows=[evidence(1,{premise:"11"}),evidence(1,{premise:"11"}),evidence(2,{premise:"22"}),evidence(3,{postcode:"YO21 1AC",premise:"33"}),evidence(4,{postcode:"LS12 1AB"}),evidence(5,{destination_id:"OPAQUE-REF",premise:"",street:""}),evidence(6)];
 const r=buildConcessionIntelligence(events,rows,scope);
 assert.equal(r.streetMatchedShipments,4);
 assert.deepEqual(r.streetGroups,[{street:"SYNTHETIC TEST STREET",district:"YO21",count:3,sites:["DZM1"],activeDays:2,latest:"2026-11-21"}]);
 assert.doesNotMatch(JSON.stringify(r.streetGroups),/UK00000|YO21 1A|OPAQUE-REF|driver-/);
});
test("conflicting street evidence and inconsistent destination references are excluded",()=>{
 const events=[event(1),event(2),event(3),event(4,{postal_code:"LS12 1AB"})];
 const rows=[evidence(1,{destination_id:"QA-ONE"}),evidence(1,{destination_id:"QA-ONE",street:"Another Street"}),evidence(2,{street:"12 Full Address"}),evidence(3,{destination_id:"QA-CONFLICT"}),evidence(4,{destination_id:"QA-CONFLICT",postcode:"LS12 1AB"})];
 const r=buildConcessionIntelligence(events,rows,scope);
 assert.equal(r.ambiguousStreets,1);assert.equal(r.streetMatchedShipments,0);assert.deepEqual(r.streetGroups,[]);
});
