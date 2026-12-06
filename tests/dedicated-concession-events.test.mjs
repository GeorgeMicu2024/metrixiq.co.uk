import test from "node:test";
import assert from "node:assert/strict";
import {normalizeDedicatedConcessions,fetchDedicatedConcessionEvents} from "../lib/analytics/dedicatedConcessionEvents.js";
import {buildDeliveryHeatmap} from "../lib/analytics/deliveryHeatmap.js";
const scope={organizationId:"org-a",site:"all",allowedSites:["DLS4"],end:"2026-12-06",weeks:4,metric:"dnr",includePostcodes:true};
const row=(id,extra={})=>({id,organization_id:"org-a",site:"DLS4",event_date:"2026-11-20",shipment_id:"UK000001",concession_type:"DNR",concession_count:1,postal_code:"LS12 1AA",...extra});
test("only dedicated single-shipment DNR records can create a map event",()=>{
 const events=normalizeDedicatedConcessions([row("a"),row("b"),row("sum",{concession_count:9}),row("other",{site:"DZM1"}),row("foreign",{organization_id:"org-b"}),row("feedback",{concession_type:"CDF"}),row("invalid",{shipment_id:null}),row("conflict",{shipment_id:"UK000002",postcode:"YO21 1AB"})],scope);
 assert.equal(events.length,3);
 const r=buildDeliveryHeatmap(events,scope);
 assert.equal(r.current,2);
 assert.equal(r.unitMappedCurrent,1);
 assert.equal(r.unmappedCurrent,1);
 assert.equal(r.postcodeUnits[0].postcode,"LS12 1AA");
});
test("query only concession records, scope by workspace/station, never read CDF or raw payload",async()=>{
 const calls=[];
 const mock={from(table){calls.push(["table",table]);const q={select(v){assert.match(v,/raw_data->>postcode/);assert.ok(!v.split(",").includes("raw_data"));return q;},eq(k,v){calls.push(["eq",k,v]);return q;},in(k,v){calls.push(["in",k,v]);return q;},gte(){return q;},lte(){return q;},order(){return q;},async range(){return {data:[row("a")],error:null};}};return q;}};
 assert.equal((await fetchDedicatedConcessionEvents(mock,{...scope,site:"DLS4"})).length,1);
 assert.deepEqual(calls,[["table","concession_records"],["eq","organization_id","org-a"],["eq","site","DLS4"]]);
 await assert.rejects(fetchDedicatedConcessionEvents(mock,{...scope,site:"DZM1"}),/scope/);
});
