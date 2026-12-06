// Client-side pilot only. Server validation is not a write authorization token.
// Enable explicitly in a staging build, after representative scorecards pass.
export const SERVER_PDF_VALIDATION_ENABLED = process.env.NEXT_PUBLIC_IMPORT_PDF_VALIDATION === "1";

export async function validateFreePdfQueue({ supabase, organizationId, files, enabled = SERVER_PDF_VALIDATION_ENABLED, scorecardOnly, fetchImpl = fetch }) {
  if (!enabled || !scorecardOnly) return [];
  const pdfs = (files || []).filter(file => /\.pdf$/i.test(file.name));
  if (!pdfs.length) return [];
  const { data, error } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (error || !token) throw new Error("Sign in again before validating PDF imports.");
  const results = [];
  for (const file of pdfs) {
    const response = await fetchImpl("/api/imports/validate-pdf?organization_id=" + encodeURIComponent(organizationId), {
      method: "POST",
      headers: { authorization: "Bearer " + token, "content-type": "application/pdf" },
      body: file,
      cache: "no-store"
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.valid !== true || result?.report_type !== "scorecard" || !Number.isInteger(result?.rows) || result.rows < 1) {
      throw new Error(file.name + ": " + (result?.error || "Server scorecard validation failed."));
    }
    results.push({ name: file.name, rows: result.rows });
  }
  return results;
}
