import test from "node:test";
import assert from "node:assert/strict";
import {extractDestinationEvidence} from "../lib/analytics/destinationEvidenceImport.js";

test("recognises multi-sheet detailed evidence and aliases after report title rows",()=>{
 const r=extractDestinationEvidence([{name:"Summary",rows:[["Week","Concessions"],["W48",10]]},{name:"Details",rows:[["Synthetic concessions report"],["Shipment ID","Delivery Station","Delivery Postcode","Destination Reference","Customer Name"],["UK000001","DZM1","YO21 1AB","DEST-QA-001","Never retained"]]},{name:"More",rows:[["Tracking Number","Station Code","Postal Code","House Number","Street Name","Flat Number"],["UK000002","DZM1","YO21 1AB","10","Synthetic Street","Flat 2"]]}]);
 assert.equal(r.rows.length,2);assert.deepEqual(r.included,["Details","More"]);assert.deepEqual(r.skipped,["Summary"]);assert.equal(r.rows[1].unit,"Flat 2");assert.ok(!JSON.stringify(r.rows).includes("Never retained"));
});
test("does not infer destinations from generic customer identifiers, addresses or postcode-only summaries",()=>{
 for(const header of [["Tracking ID","Station","Postcode"],["Tracking ID","Station","Postcode","Customer ID"],["Tracking ID","Station","Postcode","Address"]]){
   assert.throws(()=>extractDestinationEvidence([{name:"Incomplete",rows:[header,["UK000001","DZM1","YO21 1AB","Unknown"]]}]),/No compatible/);
 }
});
test("duplicate aliases are ambiguous and conflicting rows remain for review",()=>{
 assert.throws(()=>extractDestinationEvidence([{name:"Ambiguous",rows:[["Tracking ID","Shipment ID","Station","Postcode","Destination ID"],["UK000001","UK000002","DZM1","YO21 1AB","DEST-QA-001"]]}]),/Ambiguous/);
 const r=extractDestinationEvidence([{name:"Details",rows:[["tracking_id","site","postcode","destination_id"],["UK000001","DZM1","YO21 1AB","DEST-QA-001"],["UK000001","DZM1","YO21 1AB","DEST-QA-001"],["UK000001","DZM1","YO21 1AB","DEST-QA-002"],["UK000003","DZM1","YO21","DEST-QA-003"]]}]);
 assert.equal(r.rows.length,2);assert.equal(r.duplicates,1);assert.equal(r.invalid,1);
});
test("bounded import rejects oversized evidence workbooks",()=>{
 const sheets=[{name:"Details",rows:[["Tracking ID","Station","Postcode","Destination ID"],["UK000001","DZM1","YO21 1AB","DEST-QA-001"],["UK000002","DZM1","YO21 1AB","DEST-QA-002"]]}];
 assert.throws(()=>extractDestinationEvidence(sheets,{maxRows:1}),/exceeds/);
});
