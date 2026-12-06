import test from "node:test";
import assert from "node:assert/strict";
import {parseAmazonDnrWorkbook} from "../lib/analytics/amazonDnrWorkbook.js";
import {buildDeliveryHeatmap,postcodeLocation,postcodeSector,postcodeDistrict} from "../lib/analytics/deliveryHeatmap.js";
import {normalizeDedicatedConcessions} from "../lib/analytics/dedicatedConcessionEvents.js";
import {prepareLocationRows} from "../lib/analytics/concessionLocationStore.js";
import {loadPostcodeReferences} from "../lib/analytics/postcodeReference.js";
const scope={organizationId:"qa-org",site:"DLS4",allowedSites:["DLS4"],end:"2026-12-06",weeks:4,metric:"dnr",includePostcodes:true};
const headers=["year","week","year_week","country","dsp","station","transporter_id","tracking_id","dnr_date","zip_code"];
const row=(id,zip,station="DLS4")=>[2026,48,"2026-48","UK","DCSL",station,"QA-DRIVER",id,"2026-11-27 00:00:00",zip];
const sheet={name:"DNR Concessions",rows:[headers,row("QA-TEST-1","LS19 7"),row("QA-TEST-2","LS19 7"),row("QA-TEST-3",""),row("QA-TEST-1","LS19 7")]};
test("original workbook format maps only unique DNR shipments and ignores DSC",()=>{
 const parsed=parseAmazonDnrWorkbook([{name:"Read Me",rows:[]},sheet,{name:"DSC Concessions",rows:sheet.rows}],scope);
 assert.equal(parsed.rows.length,3);assert.equal(parsed.matched,2);assert.equal(parsed.unmatched,1);assert.equal(parsed.duplicates,1);
 const payload=prepareLocationRows(parsed.rows,scope);assert.equal(payload.length,2);assert.equal(payload[0].postcode,"LS19 7");
 const normalized=normalizeDedicatedConcessions(parsed.rows.map((r,i)=>({...r,id:"qa-"+i,postcode:r.raw_data.postcode})),scope);
 const result=buildDeliveryHeatmap(normalized,scope);
 assert.equal(result.current,3);assert.equal(result.sectorMappedCurrent,2);assert.equal(result.unitMappedCurrent,0);assert.equal(result.postcodeUnits[0].current,2);assert.equal(result.districts[0].district,"LS19");
 assert.throws(()=>parseAmazonDnrWorkbook([{name:"DSC Concessions",rows:sheet.rows}],scope),/DNR Concessions/);
 assert.throws(()=>parseAmazonDnrWorkbook([{...sheet,rows:[headers,row("QA-TEST-4","LS19 7","DZM1")]}],scope),/outside your authorised selection/);
});
test("sector lookup averages only valid public reference points in the requested sector",async()=>{
 assert.equal(postcodeSector("LS13"),null);assert.equal(postcodeLocation("LS1 3"),"LS1 3");assert.equal(postcodeDistrict("LS19 7"),"LS19");
 const refs=await loadPostcodeReferences(["LS19 7","LS19 7AA"],{fetcher:async url=>{assert.equal(url,"/geo/codepoint/LS19.json");return {ok:true,json:async()=>({district:"LS19",crs:"EPSG:27700",release:"2026-11",points:{"LS19 7AA":[420000,430000,10],"LS19 7AB":[420200,430400,10],"LS19 8AA":[500000,500000,10]}})};}});
 assert.equal(refs.references["LS19 7"].e,420100);assert.equal(refs.references["LS19 7"].n,430200);assert.equal(refs.references["LS19 7"].precision,"sector");assert.equal(refs.references["LS19 7AA"].e,420000);
});

test("All Sites auto-detects workbook station but rejects unauthorised sites",()=>{
 const parsed=parseAmazonDnrWorkbook([sheet],{organizationId:"qa-org",site:"all",allowedSites:["DLS4","DZM1"]});
 assert.equal(parsed.site,"DLS4");assert.equal(parsed.matched,2);
 assert.throws(()=>parseAmazonDnrWorkbook([sheet],{organizationId:"qa-org",site:"all",allowedSites:["DZM1"]}),/outside your authorised selection/);
 assert.throws(()=>parseAmazonDnrWorkbook([sheet],{organizationId:"qa-org",site:"all"}),/outside your authorised selection/);
});

import {heatmapWindows,HEATMAP_PERIODS} from "../lib/analytics/deliveryHeatmap.js";
test("weekly filters support last completed week and trailing two weeks",()=>{
 assert.deepEqual(HEATMAP_PERIODS.slice(0,3).map(([key])=>key),["lastWeek","2","4"]);
 assert.deepEqual(heatmapWindows("2026-12-06",4,"lastWeek"),{start:"2026-11-23",end:"2026-11-29",previousStart:"2026-11-16",previousEnd:"2026-11-22"});
 assert.deepEqual(heatmapWindows("2026-12-06",2),{start:"2026-11-23",end:"2026-12-06",previousStart:"2026-11-09",previousEnd:"2026-11-22"});
});
