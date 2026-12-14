import test from "node:test";
import assert from "node:assert/strict";
import {parseEscalationPages,rankEscalations} from "../lib/analyzer/customer-escalations.mjs";
const make=(reportWeek,eventWeek,withDriver=false)=>{
  const items=[];
  const line=(y,entries)=>entries.forEach(([x,str])=>items.push({str,transform:[1,0,0,1,x,y]}));
  line(100,[ [10,"DCSL at station DLS4 - week "+reportWeek]]);
  line(90,[[10,"Weekly Customer Escalations DPMO Summary"]]);
  line(80,[[10,"Year-Week "+Array.from({length:5},(_,i)=>"2026-"+(eventWeek-4+i)).join(" ")]]);
  line(70,[[10,"CE DPMO 0.0 0.0 0.0 0.0 "+(withDriver?"10.0":"0.0")]]);
  line(60,[[10,"Overall Driver Performance (Escalations occurred in Week "+eventWeek+")"]]);
  line(50,[[10,"Transporter"],[220,"Total nr. of constructive"],[490,"Violations (Tracking"],[670,"Defects (Tracking"],[850,"Details"]]);
  line(40,[[10,"ID"],[220,"feedbacks"],[490,"IDs"],[670,"IDs"]]);
  if(withDriver)line(30,[[10,"A123456789ABC"],[220,"1"],[490,"UK1234567890"],[670,"UK1234567890"],[850,"Example"]]);
  line(10,[[10,"Amazon.com Confidential"]]);return [{width:1000,items}];
};
test("zero reports have separate report/event weeks and no driver cases",()=>{const r=parseEscalationPages(make(49,45));assert.equal(r.report_week,49);assert.equal(r.event_week,45);assert.equal(r.trend.length,5);assert.deepEqual(r.driver_rows,[]);});
test("synthetic populated report matches exact TRID and counts tracking ID once",()=>{const r=parseEscalationPages(make(49,45,true));const result=rankEscalations([r,r],[{id:"1",trid:"A123456789ABC",full_name:"Test Driver",site:"DZM1"}]);assert.equal(result[0].driver.id,"1");assert.equal(result[0].cases,1);assert.equal(result[0].feedback,1);});
test("unmatched driver remains unresolved",()=>{const r=parseEscalationPages(make(49,45,true));assert.equal(rankEscalations([r],[])[0].driver,null);});
