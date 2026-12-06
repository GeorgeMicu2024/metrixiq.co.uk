import test from "node:test";
import assert from "node:assert/strict";
import {parsePackagePostcodeEvidence,parseDedicatedDnrReport,matchConcessionPostcodes} from "../lib/analytics/concessionPostcodeMatching.js";
const scope={organizationId:"org-a",site:"DLS4",company:"DCSL"};
const ph=["Scannable Id","Route Code","Company Short Code","Transporter Name","Transporter Id","Address","Package Status","Reason Code","Time of last scan"];
const pack=(id,address,company="DCSL")=>[id,"CA_A1",company,"Synthetic","T1",address,"Returned to station","CUSTOMER UNAVAILABLE","2026-12-01"];
const dh=["Tracking Number","Service Area","DSP","Concession Date","DA","Delivery Associate Name","Concession Type"];
const d=(id,type="DNR",site="DLS4")=>[id,site,"DCSL","2026-12-01","T1","Synthetic",type];
test("exact package report headers yield postcode references only, not concessions",()=>{
 const rows=[ph,pack("UK000001","Example road, LS12 1AA"),pack("UK000002","Example road, LS12 1AB")];
 assert.throws(()=>parsePackagePostcodeEvidence(rows,scope),/Confirm/);
 const p=parsePackagePostcodeEvidence(rows,{...scope,verifiedStation:true});
 assert.equal(p.rows.length,2);
 assert.deepEqual(Object.keys(p.rows[0]).sort(),["company","postcode","site","tracking_id"]);
 assert.equal(matchConcessionPostcodes([],p.rows,scope).rows.length,0);
 assert.throws(()=>parsePackagePostcodeEvidence([ph,pack("UK000001","LS12 1AA","OTHER")],{...scope,verifiedStation:true}),/company/);
});
test("join confirmed DNR shipments only and do not fabricate missing postcodes",()=>{
 const c=parseDedicatedDnrReport([dh,d("UK000001"),d("UK000002"),d("UK000003","Damaged")],scope);
 const p=parsePackagePostcodeEvidence([ph,pack("UK000001","Example road LS12 1AA"),pack("UK000003","LS12 1AB"),pack("UK000004","LS12 1AC")],{...scope,verifiedStation:true});
 const result=matchConcessionPostcodes(c.rows,p.rows,scope);
 assert.equal(c.excluded,1);
 assert.equal(result.matched,1);assert.equal(result.unmatched,1);
 assert.equal(result.rows.length,2);
 assert.deepEqual(result.rows[0].raw_data,{postcode:"LS12 1AA"});
 assert.deepEqual(result.rows[1].raw_data,{});
 assert.equal(matchConcessionPostcodes(c.rows,p.rows,{...scope,organizationId:"other"}).rows.length,0);
});
test("duplicates never increase counts; conflicting postcodes and dates are excluded",()=>{
 const c=parseDedicatedDnrReport([dh,d("UK000001"),d("UK000001"),d("UK000002"),[...d("UK000002").slice(0,3),"2026-12-02",...d("UK000002").slice(4)]],scope);
 assert.equal(c.rows.length,1);assert.equal(c.conflicts,1);
 const p=parsePackagePostcodeEvidence([ph,pack("UK000001","LS12 1AA"),pack("UK000001","LS12 1AB")],{...scope,verifiedStation:true});
 assert.equal(p.rows.length,0);assert.equal(p.conflicts,1);
 assert.equal(matchConcessionPostcodes(c.rows,[{tracking_id:"UK000001",site:"DZM1",company:"DCSL",postcode:"LS12 1AA"}],scope).matched,0);
 assert.equal(matchConcessionPostcodes(c.rows,[{tracking_id:"UK000001",site:"DLS4",company:"DCSL",postcode:"LS12 1AA"},{tracking_id:"UK000001",site:"DLS4",company:"DCSL",postcode:"LS12 1AB"}],scope).conflicting,1);
});
test("unclassified concessions require explicit DNR-only source confirmation",()=>{
 const input=[dh.slice(0,-1),d("UK000001").slice(0,-1)];
 assert.throws(()=>parseDedicatedDnrReport(input,scope),/DNR classification/);
 assert.equal(parseDedicatedDnrReport(input,{...scope,verifiedDnrOnly:true}).rows.length,1);
 assert.throws(()=>parseDedicatedDnrReport([dh,d("UK000001","DNR","DZM1")],scope),/site or company/);
});
