import test from "node:test";
import assert from "node:assert/strict";
import {buildExemptionDraft,APPEAL_TYPES} from "../lib/evidence/exemptionDraft.js";
const base={type:"DCR",site:"dzm1",period:"2026-W48",facts:"Reported DCR: 96.5%. Review requested for route CA_A1.",evidence:"Verified route report REF-1.",explanation:"Manager reports a road closure; independent evidence pending.",request:"Review route data and confirm whether exemption applies.",incidentReference:"incident-123"};
test("appeal preserves supplied evidence and keeps explanation separate from discrepancy",()=>{
 const draft=buildExemptionDraft(base);
 assert.equal(draft.ready,true);
 assert.match(draft.text,/DCR review request — DZM1 — 2026-W48/);
 assert.match(draft.text,/96\.5%/);
 assert.match(draft.text,/Verified route report REF-1/);
 assert.match(draft.text,/Related internal incident: incident-123/);
 assert.match(draft.text,/independent evidence pending/);
 assert.match(draft.text,/whether a correction or exemption is applicable/);
});
test("all four supported appeal types use the same explicit evidence requirements",()=>{
 for(const type of APPEAL_TYPES)assert.equal(buildExemptionDraft({...base,type}).ready,true);
 const incomplete=buildExemptionDraft({type:"PSB",site:"DLS4",period:"2026-W48"});
 assert.equal(incomplete.ready,false);
 assert.deepEqual(incomplete.missing,["Observed report discrepancy","Evidence references","Requested review"]);
 assert.doesNotMatch(incomplete.text,/returned to station|road closure|weather|driver attempted/i);
});
test("invalid periods, stations, blank evidence and unsupported metrics cannot be copied as ready",()=>{
 for(const update of [{site:"ALL"},{period:"W48"},{period:"2026-W54"},{type:"Other"},{evidence:"   "}])assert.equal(buildExemptionDraft({...base,...update}).ready,false);
});
