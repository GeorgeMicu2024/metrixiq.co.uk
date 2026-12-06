import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validateFreePdfQueue } from "../lib/imports/serverPdfValidation.js";

const pdf = new File(["synthetic"], "scorecard.pdf", { type: "application/pdf" });
const csv = new File(["synthetic"], "scorecard.csv", { type: "text/csv" });
const supabase = { auth: { async getSession() { return { data: { session: { access_token: "synthetic-token" } } }; } } };
const args = { supabase, organizationId: "org", files: [pdf, csv], enabled: true, scorecardOnly: true };

test("pilot disabled or paid workspace: no upload", async () => {
  const fail = () => { throw new Error("unexpected fetch"); };
  assert.deepEqual(await validateFreePdfQueue({ ...args, enabled: false, fetchImpl: fail }), []);
  assert.deepEqual(await validateFreePdfQueue({ ...args, scorecardOnly: false, fetchImpl: fail }), []);
  assert.deepEqual(await validateFreePdfQueue({ ...args, files: [csv], fetchImpl: fail }), []);
});

test("Free pilot sends original PDF bytes and checks validated result", async () => {
  const calls = [];
  const result = await validateFreePdfQueue({ ...args, fetchImpl: async (url, options) => {
    calls.push(url);
    assert.equal(options.body, pdf);
    assert.equal(options.headers.authorization, "Bearer synthetic-token");
    assert.equal(options.headers["content-type"], "application/pdf");
    return Response.json({ valid: true, report_type: "scorecard", rows: 3 });
  }});
  assert.deepEqual(calls, ["/api/imports/validate-pdf?organization_id=org"]);
  assert.deepEqual(result, [{ name: "scorecard.pdf", rows: 3 }]);
});

test("pilot refuses unauthorized and malformed validation responses", async () => {
  for (const [status, body] of [[403, {error: "Denied"}], [200, {valid:true, report_type:"pod", rows:3}], [200, {valid:true, report_type:"scorecard", rows:0}]]) {
    await assert.rejects(validateFreePdfQueue({ ...args, fetchImpl: async () => Response.json(body, { status }) }), /scorecard.pdf/);
  }
  await assert.rejects(validateFreePdfQueue({ ...args, supabase: { auth: { getSession: async () => ({data:{session:null}}) } } }), /Sign in again/);
});

test("pilot validation occurs before replacing existing imports and persisting data", () => {
  const source = fs.readFileSync("components/imports/ImportCenterV2.jsx", "utf8");
  const body = source.slice(source.indexOf("async function saveQueue()"));
  const validation = body.indexOf("await validateFreePdfQueue");
  assert.ok(validation >= 0 && validation < body.indexOf("await rollbackImportV2") && validation < body.indexOf("await onImported"));
});
