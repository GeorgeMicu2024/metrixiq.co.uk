import test from "node:test";
import assert from "node:assert/strict";
import {inspectImportHistory} from "../lib/imports/historyMonitor.js";
const row={id:"a",site:"DLS4",file_name:"IADC.csv",file_size_bytes:120,status:"complete",detected_report_type:"iadc-daily",period_end:"2026-12-02",metadata:{recognised:true,rows:12}};
const options={site:"DLS4",expectedEnd:"2026-12-02",allowedSites:["DLS4"]};
test("monitor shows coverage for selected station and period only",()=>{
 const result=inspectImportHistory([row,{...row,site:"DZM1",id:"b"}],options);
 assert.equal(result.records,1);
 assert.equal(result.reports.find(r=>r.label==="IADC").status,"recorded");
 assert.equal(result.reports.find(r=>r.label==="POD").status,"not found in history");
 assert.equal(inspectImportHistory([row],{...options,site:"DZM1"}),null);
 assert.equal(inspectImportHistory([row],{...options,expectedEnd:"2026-12-03"}).reports.find(r=>r.label==="IADC").status,"older report");
});
test("monitor ignores rolled-back records and flags failed or empty evidence",()=>{
 const result=inspectImportHistory([{...row,metadata:{...row.metadata,rolled_back:true}},{...row,id:"b",status:"failed"},{...row,id:"c",metadata:{recognised:true,rows:0}}],options);
 assert.equal(result.records,2);assert.equal(result.review,2);
 assert.equal(result.reports.find(r=>r.label==="IADC").latest,null);
});
test("duplicate candidates are same name, size, type and period, not confirmed duplicates",()=>{
 const result=inspectImportHistory([row,{...row,id:"b"},{...row,id:"c",period_end:"2026-12-01"},{...row,id:"d",file_size_bytes:0}],options);
 assert.equal(result.possibleDuplicates,1);
});
test("mixed-site audit rows cannot expose other station information to restricted managers",()=>{
 assert.equal(inspectImportHistory([{...row,metadata:{...row.metadata,detected_sites:["DLS4","DZM1"]}}],options).records,0);
 assert.equal(inspectImportHistory([row],{...options,expectedEnd:"2026-02-30"}).reports[1].status,"choose period");
});
