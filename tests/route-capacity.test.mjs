import test from "node:test";
import assert from "node:assert/strict";
import {calculateRouteCapacity,calculateTierGuide,tierGuideDays} from "../lib/scorecards/routeCapacity.js";
const config={routesPerDay:18,operationDays:7,maxDays:5};
test("18 routes per day for seven days produces demand of 126 route-days",()=>{
 const result=calculateRouteCapacity({...config,entries:Array.from({length:29},()=>({available:5,planned:4}))});
 assert.equal(result.demand,126);assert.equal(result.capacity,145);assert.equal(result.planned,116);assert.equal(result.remaining,10);assert.equal(result.complete,true);
});
test("unknown availability is not assumed and does not become a completed plan",()=>{
 const r=calculateRouteCapacity({...config,entries:[{}, {available:3,planned:""},{available:4,planned:5}]});
 assert.equal(r.capacity,7);assert.equal(r.unknownAvailability,1);assert.equal(r.unknownPlan,1);assert.equal(r.invalid,1);assert.equal(r.complete,false);
});
test("working-day cap and actual availability cannot be exceeded",()=>{
 const r=calculateRouteCapacity({...config,operationDays:4,entries:[{available:7,planned:5},{available:2,planned:2}]});
 assert.equal(r.capacity,6);assert.equal(r.planned,2);assert.equal(r.invalid,1);
});
test("blank or invalid demand is not interpreted as zero",()=>{
 for(const routesPerDay of ["",-1,1.5,10001])assert.equal(calculateRouteCapacity({...config,routesPerDay}).demand,null);
});
test("performance and missing scores do not automatically assign or restrict work",()=>{
 const inputs=[{available:5,planned:4,score:95},{available:5,planned:4,score:20},{available:5,planned:4,score:null}];
 const r=calculateRouteCapacity({...config,entries:inputs});
 assert.equal(r.capacity,15);assert.equal(r.planned,12);assert.equal(r.invalid,0);
});

test("6/5/5/4/4 guide remains separate from actual proposals and availability",()=>{
 const rows=["Fantastic Plus","Fantastic","Great","Fair","Poor","Unrated"].map((tier,id)=>({tier,id}));
 const r=calculateTierGuide({rows,entries:{0:{available:3},1:{available:7}},routesPerDay:4,operationDays:7,maxDays:6});
 assert.equal(r.potential,24);assert.equal(r.confirmedGuide,8);assert.equal(r.unrated,1);assert.equal(r.gap,4);assert.equal(r.theoreticalCapacity,36);
 assert.equal(r.byId[0].confirmed,3);assert.equal(r.byId[2].confirmed,null);assert.equal(r.byId[5].suggested,null);
});
test("guide respects day caps, blank policy and demand inputs",()=>{
 const rows=[{id:"a",tier:"Fantastic Plus"},{id:"b",tier:"Great"}];
 assert.equal(tierGuideDays("fantastic-plus"),6);
 const r=calculateTierGuide({rows,entries:{a:{available:7}},routesPerDay:"",operationDays:4,maxDays:6,policy:{"fantastic plus":6,great:""}});
 assert.equal(r.potential,4);assert.equal(r.confirmedGuide,4);assert.equal(r.gap,null);assert.equal(r.unrated,1);
});
