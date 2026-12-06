import test from "node:test";
import assert from "node:assert/strict";
import {authorizeOwner,registrationRanges,summarizeGAReport,londonMidnight,summarizeRealtime,summarizeBreakdown,registrationVisitorRatio,OWNER_RANGES} from "../lib/analytics/ownerAnalytics.js";

test("owner authorization rejects no config and other admins before privileged RPC",async()=>{
 let calls=0;
 const client={auth:{getUser:async()=>({data:{user:{id:"other"}}})},rpc:async()=>{calls++;return{data:true}}};
 assert.equal(await authorizeOwner(client,"token",""),false);
 assert.equal(await authorizeOwner(client,"token","owner"),false);
 assert.equal(calls,0);
});
test("owner requires a valid verified identity and platform role",async()=>{
 const client={auth:{getUser:async()=>({data:{user:{id:"owner"}}})},rpc:async()=>({data:true})};
 assert.equal(await authorizeOwner(client,"token","owner"),true);
 client.rpc=async()=>({data:false});assert.equal(await authorizeOwner(client,"token","owner"),false);
 client.auth.getUser=async()=>({error:new Error("invalid")});assert.equal(await authorizeOwner(client,"token","owner"),false);
});
test("UK windows respect daylight saving and do not sum distinct visitor counts",()=>{
 assert.equal(londonMidnight(new Date("2026-07-10T14:00:00Z")),"2026-07-09T23:00:00.000Z");
 assert.equal(londonMidnight(new Date("2026-12-06T09:00:00Z")),"2026-12-06T00:00:00.000Z");
 const r=registrationRanges(new Date("2026-12-06T09:00:00Z"));
 assert.equal(r[1].end,r[0].start);
});
test("analytics missing or thresholded data are not represented as zero",()=>{
 assert.equal(summarizeGAReport(undefined).visitors,null);
 assert.equal(summarizeGAReport({metadata:{subjectToThresholding:true},metricHeaders:[]}).visitors,null);
 const metricHeaders=[{name:"totalUsers"},{name:"screenPageViews"}];
 assert.deepEqual(summarizeGAReport({metricHeaders,rowCount:0}),{visitors:0,pageViews:0,newVisitors:null,sessions:null,activeUsers:null});
 assert.deepEqual(summarizeGAReport({metricHeaders,rowCount:1,rows:[{metricValues:[{value:"12"},{value:"44"}]}]}),{visitors:12,pageViews:44,newVisitors:null,sessions:null,activeUsers:null});
});

test("all-time range starts at actual tracking date, not sum of daily distinct users",()=>{
 assert.equal(OWNER_RANGES.length,5);assert.equal(OWNER_RANGES.at(-1).startDate,"2026-12-06");
 const names=["newUsers","sessions","activeUsers","screenPageViews","totalUsers"];
 assert.deepEqual(summarizeGAReport({metricHeaders:names.map(name=>({name})),rowCount:1,rows:[{metricValues:["8","15","9","30","12"].map(value=>({value}))}]}),{visitors:12,pageViews:30,newVisitors:8,sessions:15,activeUsers:9});
 assert.equal(registrationVisitorRatio(1,0),null);assert.equal(registrationVisitorRatio(1,4),25);
 assert.equal(registrationVisitorRatio(null,4),null);
});
test("optional traffic reports keep missing values distinct from zero",()=>{
 assert.equal(summarizeRealtime(null),null);
 assert.deepEqual(summarizeRealtime({metricHeaders:[{name:"activeUsers"},{name:"screenPageViews"}],rowCount:0}),{activeUsers:0,pageViews:0});
 const report={dimensionHeaders:[{name:"pagePath"}],metricHeaders:[{name:"screenPageViews"}],rows:[{dimensionValues:[{value:"/pricing"}],metricValues:[{value:"4"}]},{dimensionValues:[{value:"/d/private"}],metricValues:[{value:"3"}]}]};
 assert.deepEqual(summarizeBreakdown(report,"pagePath","screenPageViews",p=>p==="/pricing"),[{label:"/pricing",count:4}]);
});
