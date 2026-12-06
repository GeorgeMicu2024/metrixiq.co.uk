import test from "node:test";
import assert from "node:assert/strict";
import {prepareLocationRows,saveConcessionLocations,fetchConcessionLocations} from "../lib/analytics/concessionLocationStore.js";
const scope={organizationId:"org-a",site:"DLS4",allowedSites:["DLS4"],end:"2026-12-06",weeks:4};
const row={organization_id:"org-a",site:"DLS4",shipment_id:"UK000001",event_date:"2026-12-01",concession_type:"DNR",concession_count:1,raw_data:{postcode:"LS12 1AA",address:"never save"}};
test("persist only minimal authorised matched location fields",()=>{
 const result=prepareLocationRows([row,row,{...row,shipment_id:"UK000002",raw_data:{}}],scope);
 assert.deepEqual(result,[{organization_id:"org-a",site:"DLS4",shipment_id:"UK000001",event_date:"2026-12-01",postcode:"LS12 1AA"}]);
 assert.throws(()=>prepareLocationRows([{...row,site:"DZM1"}],scope),/scope/);
 assert.throws(()=>prepareLocationRows([row,{...row,raw_data:{postcode:"LS12 1AB"}}],scope),/Conflicting/);
});
test("repeat import never overwrites existing shipments",async()=>{
 const saved=new Map();const client={from(table){assert.equal(table,"concession_location_records");return {upsert(payload,opts){assert.deepEqual(opts,{onConflict:"organization_id,shipment_id",ignoreDuplicates:true});return {async select(){const data=[];for(const r of payload)if(!saved.has(r.shipment_id)){saved.set(r.shipment_id,r);data.push({id:r.shipment_id});}return {data,error:null};}};}};}};
 assert.deepEqual(await saveConcessionLocations(client,[row],scope),{saved:1,skipped:0,error:""});
 assert.deepEqual(await saveConcessionLocations(client,[{...row,raw_data:{postcode:"LS12 1AB"}}],scope),{saved:0,skipped:1,error:""});
 assert.equal(saved.get("UK000001").postcode,"LS12 1AA");
});
test("saved location reads reject foreign organisation and station even in malformed response",async()=>{
 const q={select(){return q},eq(){return q},gte(){return q},lte(){return q},order(){return q},async range(){return {data:[{...row,id:"one",postcode:"LS12 1AA"},{...row,id:"two",organization_id:"org-b",postcode:"LS12 1AB"},{...row,id:"three",site:"DZM1",postcode:"LS12 1AB"}],error:null}}};
 const result=await fetchConcessionLocations({from(t){assert.equal(t,"concession_location_records");return q;}},scope);
 assert.equal(result.length,1);assert.equal(result[0].postal_code,"LS12 1AA");assert.equal(result[0].dnr_concession,true);
});
