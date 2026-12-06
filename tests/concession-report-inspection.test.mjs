import test from "node:test";
import assert from "node:assert/strict";
import {inspectConcessionReport} from "../lib/analytics/concessionReportInspection.js";
test("recognise weekly Associates Concessions format without inventing shipment locations",()=>{
 const h=["Week","Delivery Associate Name","Delivery Associate ID","Delivered Packages","Dispatched Packages","DCR","Packages Returned to Station (RTS)","Packages Delivered Not Received (DNR)","DNR DPMO","Packages Returned to Station (RTS) %","Return To Station DPMO"];
 const rows=[h,["2026-49","Synthetic A","QA1","200","201","99","1","100"],["2026-49","Synthetic B","QA2","300","301","99","1","105"],["2026-49","Synthetic C","QA3","","","","",""]];
 const name="DSP_Associates_Concessions_DLS4_2026-W49.csv";
 assert.deepEqual(inspectConcessionReport(rows,name,"DLS4"),{kind:"summary",total:205,drivers:2,missing:1,week:"2026-W49",site:"DLS4"});
 assert.throws(()=>inspectConcessionReport(rows,name,"DZM1"),/station/);
});
test("recognise detailed reports and infer DSP without manual input",()=>{
 const rows=[["Tracking Number","Service Area","DSP","Concession Date","Concession Type","Postcode"],["QA-TEST-1","DLS4","DCSL","2026-12-01","DNR","LS12 1AA"]];
 assert.deepEqual(inspectConcessionReport(rows,"report.csv","DLS4"),{kind:"detail",company:"DCSL",requiresDnrConfirmation:false});
 assert.throws(()=>inspectConcessionReport([...rows,["QA-TEST-2","DLS4","OTHER","2026-12-01","DNR","LS12 1AA"]],"report.csv","DLS4"),/exactly one DSP/);
});
