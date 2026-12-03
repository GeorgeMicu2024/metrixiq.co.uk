import test from "node:test";
import assert from "node:assert/strict";
import {buildConcessionReviewAlerts} from "../lib/analytics/concessionReviewAlerts.js";

const event=(id,date,site="DZM1")=>({tracking:"UKQA00000"+id,date,site});
const group=(events)=>({label:"SYNTHETIC PRIVATE DESTINATION",postcodes:["YO21 1AB"],count:999,events});
const result={start:"2026-11-06",end:"2026-12-03",destinationGroups:[group([event(1,"2026-11-10"),event(2,"2026-12-01"),event(2,"2026-12-01")])],postcodeGroups:[group([event(3,"2026-11-12"),event(4,"2026-11-26"),event(5,"2026-11-27")])]};
test("thresholds use distinct shipments and recent seven-day window",()=>{
 const a=buildConcessionReviewAlerts(result,{ready:true,completeEvidence:true,threshold:2});
 assert.equal(a.status,"ready");
 assert.equal(a.destinations.length,1);
 assert.equal(a.destinations[0].count,2);
 assert.equal(a.destinations[0].recent,1);
 assert.equal(a.postcodeAreas[0].recent,1);
 assert.equal(a.recentStart,"2026-11-27");
 assert.equal(a.recentDestinationCount,1);
 assert.equal(buildConcessionReviewAlerts(result,{ready:true,threshold:3}).destinations.length,0);
 assert.equal(buildConcessionReviewAlerts(result,{ready:true,threshold:5}).postcodeAreas.length,0);
});
test("alerts expose no destination identity, postcode or shipment IDs",()=>{
 const a=buildConcessionReviewAlerts(result,{ready:true,completeEvidence:true});
 assert.doesNotMatch(JSON.stringify(a),/PRIVATE DESTINATION|YO21|UKQA/);
 assert.equal(a.destinations[0].kind,"destination");
 assert.equal(a.postcodeAreas[0].kind,"postcode");
});
test("invalid and conflicting evidence is excluded, partial data remains explicit",()=>{
 const r={...result,destinationGroups:[group([event(1,"2026-11-10"),event(1,"2026-11-11"),event(2,"2026-02-30"),event(3,"2026-12-04"),event(4,"2026-11-15")])]};
 const a=buildConcessionReviewAlerts(r,{ready:true});
 assert.equal(a.status,"partial");
 assert.equal(a.destinations.length,0);
 assert.equal(buildConcessionReviewAlerts(null).recentDestinationCount,null);
 assert.throws(()=>buildConcessionReviewAlerts(result,{threshold:1}),/threshold/);
});

test("manual review ordering uses recent distinct shipments then total count, with active days",()=>{
 const r={...result,destinationGroups:[group([event(1,"2026-11-10"),event(2,"2026-11-11"),event(3,"2026-12-02")]),group([event(4,"2026-11-30"),event(5,"2026-11-30")])]};
 const a=buildConcessionReviewAlerts(r,{ready:true,completeEvidence:true});
 assert.deepEqual(a.destinations.map(x=>[x.recent,x.count,x.activeDays]),[[2,2,1],[1,3,3]]);
});
