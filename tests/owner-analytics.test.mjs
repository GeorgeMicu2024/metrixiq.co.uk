import test from "node:test";
import assert from "node:assert/strict";
import {authorizeOwner,registrationRanges,summarizeGAReport,londonMidnight} from "../lib/analytics/ownerAnalytics.js";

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
 assert.deepEqual(summarizeGAReport({metricHeaders,rowCount:0}),{visitors:0,pageViews:0});
 assert.deepEqual(summarizeGAReport({metricHeaders,rowCount:1,rows:[{metricValues:[{value:"12"},{value:"44"}]}]}),{visitors:12,pageViews:44});
});
