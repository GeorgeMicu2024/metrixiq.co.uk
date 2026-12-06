import test from "node:test";
import assert from "node:assert/strict";
import {postcodeDistrict,heatmapWindows,buildDeliveryHeatmap,fetchDeliveryHeatmapEvents,rankConcessionAreas} from "../lib/analytics/deliveryHeatmap.js";

test("normalises outward codes without returning full postcodes",()=>{
  for(const [input,expected] of [["yo21 1ab","YO21"],["LS123AB","LS12"],["SW1A 1AA","SW1A"],["EC1A","EC1A"],["GIR 0AA","GIR"],["  dl 10  ","DL10"],["invalid",null],["YO21 1A",null],[null,null],["LS12 3AB 4CD",null]])assert.equal(postcodeDistrict(input),expected,input);
});
test("uses adjacent equal-length date windows across year boundaries",()=>{
  assert.deepEqual(heatmapWindows("2027-01-10",4),{start:"2026-12-14",end:"2027-01-10",previousStart:"2026-11-16",previousEnd:"2026-12-13"});
  assert.throws(()=>heatmapWindows("2026-02-30",4));
  assert.throws(()=>heatmapWindows("2026-12-03",5));
});
const row=(id,overrides={})=>({id,organization_id:"org-a",site:"DZM1",feedback_date:"2026-11-28",postal_code:"YO21 1AB",dnr_concession:true,...overrides});
test("aggregates only authorised rows, distinct events and matching dates",()=>{
  const rows=[row("a"),row("a"),row("b",{postal_code:"YO21 2CD",dnr_concession:false}),row("c",{feedback_date:"2026-11-01"}),row("d",{postal_code:null}),row("e",{site:"DLS4"}),row("f",{organization_id:"org-b"}),row("g",{site:null}),row("h",{feedback_date:"2026-12-04"}),row("i",{feedback_date:"2026-09-01"})];
  const scope={organizationId:"org-a",allowedSites:["DZM1"],site:"all",end:"2026-12-03",weeks:4};
  const result=buildDeliveryHeatmap(rows,scope);
  assert.equal(result.current,3);assert.equal(result.previous,1);assert.equal(result.unmappedCurrent,1);
  assert.deepEqual(result.districts,[{district:"YO21",current:2,previous:1,change:1}]);
  assert.equal(buildDeliveryHeatmap(rows,{...scope,metric:"dnr"}).current,2);
  assert.ok(!JSON.stringify(result).includes("YO21 1AB"));
  assert.equal(buildDeliveryHeatmap(rows,{...scope,site:"DLS4"}).current,0);
});
test("loads all pages with organisation, dates and site restrictions",async()=>{
  const calls=[];
  const mock={from(table){assert.equal(table,"feedback_events");const q={select(value){calls.push(["select",value]);return q;},eq(k,v){calls.push(["eq",k,v]);return q;},gte(k,v){calls.push(["gte",k,v]);return q;},lte(k,v){calls.push(["lte",k,v]);return q;},in(k,v){calls.push(["in",k,v]);return q;},order(k){calls.push(["order",k]);return q;},async range(start,end){calls.push(["range",start,end]);return {data:Array.from({length:start===0?500:2},(_,i)=>row(String(start+i))),error:null};}};return q;}};
  const result=await fetchDeliveryHeatmapEvents(mock,{organizationId:"org-a",allowedSites:["DZM1"],end:"2026-12-03",weeks:4});
  assert.equal(result.length,502);
  assert.deepEqual(calls.filter(c=>c[0]==="range"),[["range",0,499],["range",500,999]]);
  assert.equal(calls.filter(c=>c[0]==="eq"&&c[1]==="organization_id"&&c[2]==="org-a").length,2);
  assert.equal(calls.filter(c=>c[0]==="in"&&c[1]==="site"&&c[2][0]==="DZM1").length,2);
  await assert.rejects(fetchDeliveryHeatmapEvents(mock,{organizationId:"org-a",site:"DLS4",allowedSites:["DZM1"],end:"2026-12-03"}),/outside/);
});

test("DNR heatmap deduplicates identifiable parcels and excludes conflicting locations",()=>{
  const rows=[row("1",{tracking_id:"UK000001"}),row("2",{tracking_id:"uk000001"}),row("3",{tracking_id:"UK000002"}),row("4",{tracking_id:"UK000002",postal_code:"LS12 1AA"})];
  const r=buildDeliveryHeatmap(rows,{organizationId:"org-a",site:"DZM1",end:"2026-12-03",weeks:4,metric:"dnr"});
  assert.equal(r.current,1);
  assert.equal(r.conflictingShipments,1);
  assert.equal(r.districts[0].district,"YO21");
});

test("DNR fetch filters server-side, propagates cancellation and retains station scope",async()=>{
  const filters=[];const controller=new AbortController();
  const mock={from(){const q={select(){return q;},eq(k,v){filters.push([k,v]);return q;},gte(){return q;},lte(){return q;},abortSignal(s){assert.equal(s,controller.signal);return q;},order(){return q;},async range(){return {data:[],error:null};}};return q;}};
  await fetchDeliveryHeatmapEvents(mock,{organizationId:"org-a",site:"DZM1",end:"2026-12-03",metric:"dnr",signal:controller.signal});
  assert.deepEqual(filters,[["organization_id","org-a"],["dnr_concession",true],["site","DZM1"]]);
  await assert.rejects(fetchDeliveryHeatmapEvents(mock,{organizationId:"org-a",end:"2026-12-03",metric:"invalid"}),/Invalid feedback metric/);
});

test("optional postcode review aggregates units without exposing shipment IDs or addresses",()=>{
 const scope={organizationId:"org-a",site:"DZM1",end:"2026-12-03",metric:"dnr",includePostcodes:true};
 const rows=[row("1",{tracking_id:"UK000001"}),row("2",{tracking_id:"UK000001",postal_code:"YO21"}),row("3",{tracking_id:"UK000002",postal_code:"YO21 2CD"}),row("4",{tracking_id:"UK000003",postal_code:"YO21"}),row("5",{tracking_id:"UK000004",postal_code:"YO21 1AB",feedback_date:"2026-11-01"}),row("6",{site:"DLS4"}),row("7",{organization_id:"org-b"})];
 const r=buildDeliveryHeatmap(rows,scope);
 assert.equal(r.current,3);assert.equal(r.unitMappedCurrent,2);assert.equal(r.unitMappedPrevious,1);
 assert.deepEqual(r.postcodeUnits,[{postcode:"YO21 1AB",current:1,previous:1,change:0},{postcode:"YO21 2CD",current:1,previous:0,change:1}]);
 assert.ok(!JSON.stringify(r).includes("UK000001"));assert.equal(buildDeliveryHeatmap(rows,{...scope,includePostcodes:false}).postcodeUnits,undefined);
});
test("conflicting full postcodes within a district are excluded, not assigned arbitrarily",()=>{
 const rows=[row("1",{tracking_id:"UK000001"}),row("2",{tracking_id:"UK000001",postal_code:"YO21 2CD"})];
 const r=buildDeliveryHeatmap(rows,{organizationId:"org-a",end:"2026-12-03",metric:"dnr",includePostcodes:true});
 assert.equal(r.current,0);assert.equal(r.conflictingShipments,1);assert.deepEqual(r.postcodeUnits,[]);
});

test("calendar presets use complete UK calendar weeks/months and support all time",()=>{
  assert.deepEqual(heatmapWindows("2026-12-03",4,"lastWeek"),{start:"2026-11-23",end:"2026-11-29",previousStart:"2026-11-16",previousEnd:"2026-11-22"});
  assert.deepEqual(heatmapWindows("2026-12-03",4,"lastMonth"),{start:"2026-11-01",end:"2026-11-30",previousStart:"2026-10-02",previousEnd:"2026-10-31"});
  assert.equal(heatmapWindows("2024-03-03",4,"lastMonth").end,"2024-02-29");
  assert.equal(heatmapWindows("2026-12-03",4,"thisYear").start,"2026-01-01");
  assert.equal(heatmapWindows("2026-12-03",4,"lastYear").end,"2025-12-31");
  assert.equal(heatmapWindows("2026-12-03",4,"all").previousStart,null);
  assert.throws(()=>heatmapWindows("2026-12-03",4,"custom","2026-12-04"));
  const r=buildDeliveryHeatmap([row("old",{feedback_date:"2020-01-01"}),row("new"),row("foreign",{organization_id:"org-b"})],{organizationId:"org-a",end:"2026-12-03",period:"all"});
  assert.equal(r.current,2);assert.equal(r.previous,0);
});

test("hotspot rankings use scoped deduplicated current and previous counts",()=>{
 const rows=[row("a",{tracking_id:"UK000001"}),row("dup",{tracking_id:"UK000001"}),row("b",{tracking_id:"UK000002"}),row("prev",{feedback_date:"2026-11-01"}),row("new",{postal_code:"YO22 1AA"}),row("old",{postal_code:"YO23 1AA",feedback_date:"2026-11-01"}),row("unknown",{postal_code:null}),row("foreign",{site:"DLS4"})];
 const scope={organizationId:"org-a",site:"DZM1",end:"2026-12-03",metric:"dnr",includePostcodes:true};
 const result=buildDeliveryHeatmap(rows,scope);
 const ranking=rankConcessionAreas(result);
 assert.deepEqual(ranking.map(r=>[r.area,r.current,r.previous,r.trend,r.recurring]),[["YO21",2,1,"up",true],["YO22",1,0,"new",false],["YO23",0,1,"down",false]]);
 assert.equal(ranking[0].share,50);
 assert.equal(ranking[0].percentChange,100);
 assert.equal(ranking[1].percentChange,null);
 assert.equal(ranking[2].percentChange,-100);
 assert.equal(rankConcessionAreas(result,{detail:true})[0].area,"YO21 1AB");
 const all=rankConcessionAreas(buildDeliveryHeatmap(rows,{...scope,period:"all"}));
 assert.ok(all.every(r=>r.previous===null&&r.change===null&&r.trend==="unavailable"&&!r.recurring));
 assert.deepEqual(rankConcessionAreas(buildDeliveryHeatmap([],{...scope,includePostcodes:false}),{detail:true}),[]);
});
