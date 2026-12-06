import test from "node:test";
import assert from "node:assert/strict";
import { classifyPdfReport } from "../lib/analyzer/pdf.js";

const strict = { strictContent: true };

test("strict PDF classification does not trust filename", () => {
  assert.equal(classifyPdfReport("Weekly Scorecard.pdf", "POD Summary", strict), "pod");
  assert.equal(classifyPdfReport("Weekly Scorecard.pdf", "Weekly Customer Escalations", strict), "customer_escalation");
  assert.equal(classifyPdfReport("Weekly Scorecard.pdf", "Unrelated report", strict), "pdf");
  assert.equal(classifyPdfReport("random.pdf", "DSP WEEKLY SCORECARD", strict), "scorecard");
  assert.equal(classifyPdfReport("random.pdf", "DSP WEEKLY\nSCORECARD", strict), "scorecard");
  assert.equal(classifyPdfReport("Weekly Scorecard.pdf", "", strict), "pdf");
});

test("strict PDF classification rejects mixed signatures", () => {
  assert.equal(classifyPdfReport("mixed.pdf", "DSP WEEKLY SCORECARD\nPOD Summary", strict), "ambiguous");
  assert.equal(classifyPdfReport("mixed.pdf", "POD Summary\nWeekly Customer Escalations", strict), "ambiguous");
});

test("legacy browser filename hints remain compatible", () => {
  assert.equal(classifyPdfReport("Weekly Scorecard.pdf", ""), "scorecard");
  assert.equal(classifyPdfReport("POD.pdf", ""), "pod");
  assert.equal(classifyPdfReport("escalation.pdf", ""), "customer_escalation");
});
