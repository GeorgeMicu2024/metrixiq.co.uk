import test from "node:test";
import assert from "node:assert/strict";
import { parseGenericMatrix, parseScorecardMatrix } from "../lib/analyzer/spreadsheet.js";

const trid = "A123456789ABCDE";
const file = "UK-DCSL-DZM1-Week49-DSC-Concessions.xlsx";
test("generic concession workbook must not interpret concession cost as CE", () => {
  const parsed = parseGenericMatrix([["Transporter ID", "Driver Name", "Concession Cost"], [trid, "Test Driver", 86.99]], file, "Costs");
  // A cost-only concession sheet has no weekly metric, so it may be skipped entirely.
  for (const row of parsed?.records || []) assert.equal(row.metrics.ce_dpmo, undefined);
});

test("scorecard with concessions but no CE column does not invent CE", () => {
  const parsed = parseScorecardMatrix([["Transporter ID","Driver Name","Total Score","Concessions"],[trid,"Test Driver",90,3]], file, "Scorecard");
  assert.equal(parsed.records[0].metrics.ce_dpmo, undefined);
});

test("explicit CE columns remain supported, including zero", () => {
  for (const header of ["CE", "CE DPMO", "Customer Escalations", "Customer Escalation DPMO", "Customer Escalations (CE)", "Customer Escalations DPMO", "CE Count"]) {
    const matrix = [["Transporter ID","Driver Name","Total Score","Concessions",header],[trid,"Test Driver",90,3,0]];
    assert.equal(parseScorecardMatrix(matrix,file,"Scorecard").records[0].metrics.ce_dpmo,0);
    assert.equal(parseGenericMatrix(matrix,"Week49-Scorecard.xlsx","Scorecard").records[0].metrics.ce_dpmo,0);
    matrix[1][4] = 2;
    assert.equal(parseGenericMatrix(matrix,"Week49-Scorecard.xlsx","Scorecard").records[0].metrics.ce_dpmo,2);
  }
});

test("DSC event files cannot overwrite weekly delivered volume with a delivery flag", () => {
  const matrix = [["Transporter ID", "Driver Name", "Concession Cost", "Delivered to Household Member / Customer", "Total Delivered", "CE"], [trid, "Test Driver", 86.99, 1, 4000, 5]];
  const parsed = parseGenericMatrix(matrix,file,"DSC Concessions");
  assert.ok(parsed);
  for (const row of parsed.records) {
    assert.equal(row.metrics.delivered, undefined);
    assert.equal(row.metrics.ce_dpmo, undefined);
  }
});
test("explicit weekly delivery totals remain supported", () => {
  const parsed = parseGenericMatrix([["Transporter ID", "Driver Name", "Delivered"],[trid,"Test Driver",926]],"Week49-Scorecard.xlsx","Scorecard");
  assert.equal(parsed.records[0].metrics.delivered,926);
});
