import test from "node:test";
import assert from "node:assert/strict";
import {buildRepeatedDeliveryLocations} from "../lib/analytics/repeatedDeliveryLocations.js";
const scope={organizationId:"qa-org",site:"DLS4",start:"2026-11-23",end:"2026-12-06",verifiedStation:true};
const event=(n,extra={})=>({organization_id:"qa-org",site:"DLS4",tracking_id:"QA-PARCEL-"+n,dnr_concession:true,feedback_date:"2026-11-24",postal_code:"LS3 1",...extra});
const h=["Scannable Id","Company Short Code","Address"];
const row=(n,address,dsp="QA")=>["QA-PARCEL-"+n,dsp,address];
test("same sector does not establish same address; exact matches deduplicate shipments",()=>{
 const e=[event(1),event(2,{feedback_date:"2026-11-28"}),event(3),event(4),event(5,{site:"DZM1"}),event(6,{organization_id:"other"}),event(7,{feedback_date:"2026-10-10"}),event(8,{dnr_concession:false})];
 const p=[[h,row(1,"10 Example Road, Leeds, LS3 1AA"),row(2,"10 example road Leeds LS3 1AA"),row(3,"12 Example Road Leeds LS3 1AA"),row(4,"Leeds LS3 1AA"),row(5,"10 Example Road Leeds LS3 1AA"),row(6,"10 Example Road Leeds LS3 1AA"),row(7,"10 Example Road Leeds LS3 1AA"),row(8,"10 Example Road Leeds LS3 1AA")],[h,row(1,"10 Example Road Leeds LS3 1AA")]];
 const r=buildRepeatedDeliveryLocations(e,p,scope);
 assert.equal(r.total,4);assert.equal(r.matched,3);assert.equal(r.locations.length,1);assert.equal(r.locations[0].count,2);assert.equal(r.locations[0].distinctDays,2);
 assert.equal(r.locations[0].priority,"Monitor");
 assert.equal(Object.hasOwn(r.locations[0],"tracking_id"),false);
});
test("conflicting address evidence, different postcodes and flat numbers are not combined",()=>{
 const e=[event(1),event(2),event(3),event(4),event(5)];
 const p=[[h,row(1,"Flat 1 10 Example Road Leeds LS3 1AA"),row(2,"Flat 2 10 Example Road Leeds LS3 1AA"),row(3,"Flat 1 10 Example Road Leeds LS3 1AA"),row(3,"Flat 3 10 Example Road Leeds LS3 1AA"),row(4,"10 Example Road Leeds LS3 2AA"),row(5,"10 Example Road Leeds LS3 1AB")]];
 const r=buildRepeatedDeliveryLocations(e,p,scope);assert.equal(r.locations.length,0);assert.equal(r.conflicts,2);
 assert.throws(()=>buildRepeatedDeliveryLocations(e,p,{...scope,verifiedStation:false}),/Confirm/);
 assert.throws(()=>buildRepeatedDeliveryLocations(e,[[h,row(1,"10 Example Road Leeds LS3 1AA"),row(2,"10 Example Road Leeds LS3 1AA","OTHER")]],scope),/exactly one DSP/);
});
