import { createClient } from "@supabase/supabase-js";
import { parsePdf } from "../../../../lib/analyzer/pdf.js";

export const runtime = "nodejs";
const MAX_BYTES = 3 * 1024 * 1024;
const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });

// Validation only: this endpoint never persists parsed reports or grants an
// import ticket. Browser persistence must be replaced before this is a gate.
export async function POST(request) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token) return json({ error: "Authentication required." }, 401);
  const organizationId = new URL(request.url).searchParams.get("organization_id") || "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(organizationId)) {
    return json({ error: "A valid workspace ID is required." }, 400);
  }
  if ((request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() !== "application/pdf") {
    return json({ error: "A PDF body is required." }, 415);
  }
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return json({ error: "PDF exceeds 3 MB limit." }, 413);
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return json({ error: "Validation unavailable." }, 503);
    const client = createClient(url, key, {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    const { data: identity, error: identityError } = await client.auth.getUser(token);
    if (identityError || !identity?.user) return json({ error: "Invalid or expired session." }, 401);
    const { data: accessData, error: accessError } = await client.rpc("get_workspace_access", { p_organization_id: organizationId });
    const access = Array.isArray(accessData) ? accessData[0] : accessData;
    if (accessError || !access || access.suspended || !["free","pro","business","full"].includes(access.effective_plan)) {
      return json({ error: "Workspace access denied." }, 403);
    }
    const { data: permissions, error: permissionError } = await client.rpc("get_my_effective_permissions", { p_organization_id: organizationId });
    if (permissionError || permissions?.manage_imports !== true) return json({ error: "Import permission required." }, 403);
    if (!request.body) return json({ error: "Missing PDF." }, 400);
    const reader = request.body.getReader();
    const chunks = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) {
          await reader.cancel();
          return json({ error: "PDF exceeds 3 MB limit." }, 413);
        }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const bytes = Buffer.concat(chunks, size);
    if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") return json({ error: "Invalid PDF header." }, 422);
    // Never use a client-supplied filename or reportType for this decision.
    const file = new File([bytes], "uploaded.pdf", { type: "application/pdf" });
    let reports;
    try {
      reports = await parsePdf(file, { strictContent: true, serverRuntime: true, maxPages: 100, maxTextChars: 500000 });
    } catch (error) {
      // Diagnostic details are permitted only in the disposable loopback QA.
      // Hosted environments never log report contents or parser error messages.
      if (process.env.METRIXIQ_QA_DISPOSABLE_LOCAL === "yes" &&
          process.env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:54321") {
        console.error("[pdf-local-qa]", error?.name, error?.message);
      }
      return json({ error: "PDF content could not be validated." }, 422);
    }
    if (reports.length !== 1 || !reports[0].rows) return json({ error: "Unsupported or empty PDF report." }, 422);
    const report = reports[0];
    if (access.effective_plan === "free" && report.reportType !== "scorecard") {
      return json({ error: "Free includes weekly DSP scorecards only." }, 403);
    }
    if (report.reportType === "scorecard" && report.siteScorecard?.integrity?.verified !== true) {
      return json({ error: "Scorecard row reconciliation is required." }, 422);
    }
    return json({ valid: true, report_type: report.reportType, rows: report.rows });
  } catch {
    return json({ error: "Validation unavailable." }, 500);
  }
}
