import test from "node:test";
import assert from "node:assert/strict";
import { parsePdf } from "../lib/analyzer/pdf.js";
import { POST } from "../app/api/imports/validate-pdf/route.js";

// A tiny, valid, synthetic PDF. No customer information or real report.
function makePdf(lines) {
  const stream = "BT /F1 12 Tf 50 750 Td " + lines.map((line, i) =>
    (i ? "0 -16 Td " : "") + "(" + line.replace(/[()\\]/g, "\\$&") + ") Tj"
  ).join("\n") + " ET\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + Buffer.byteLength(stream) + " >>\nstream\n" + stream + "endstream",
  ];
  let body = "%PDF-1.4\n";
  const offsets = [0];
  for (const [i, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(body));
    body += (i + 1) + " 0 obj\n" + object + "\nendobj\n";
  }
  const xref = Buffer.byteLength(body);
  body += "xref\n0 " + offsets.length + "\n0000000000 65535 f \n" +
    offsets.slice(1).map(n => String(n).padStart(10, "0") + " 00000 n \n").join("") +
    "trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return new File([body], "Weekly Scorecard.pdf", { type: "application/pdf" });
}
const options = { strictContent: true, serverRuntime: true, maxPages: 100, maxTextChars: 500000 };

test("Node PDF parser classifies renamed report using actual uploaded bytes", async () => {
  const file = makePdf(["POD Summary", "A123456789 100 99 1 0 0 0 0 0 0"]);
  const reports = await parsePdf(file, options);
  assert.equal(reports[0].reportType, "pod");
  assert.equal(reports[0].rows, 1);
});

test("Node PDF parser enforces page and extracted text limits", async () => {
  const file = makePdf(["POD Summary", "A123456789 100 99 1 0 0 0 0 0 0"]);
  await assert.rejects(parsePdf(file, { ...options, maxPages: 0 }), /page limit/);
  await assert.rejects(parsePdf(file, { ...options, maxTextChars: 5 }), /text limit/);
});

test("validation endpoint rejects unauthenticated requests before parsing", async () => {
  const response = await POST(new Request("http://localhost/api/imports/validate-pdf", { method: "POST" }));
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

test("validation endpoint rejects invalid workspace and unsupported body before network calls", async () => {
  const headers = { authorization: "Bearer synthetic-token" };
  const invalid = await POST(new Request("http://localhost/api/imports/validate-pdf", { method: "POST", headers }));
  assert.equal(invalid.status, 400);
  const unsupported = await POST(new Request("http://localhost/api/imports/validate-pdf?organization_id=a0000000-0000-4000-8000-000000000010", { method: "POST", headers }));
  assert.equal(unsupported.status, 415);
});
