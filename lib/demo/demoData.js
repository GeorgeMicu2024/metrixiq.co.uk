// Load and remove the sample ("demo") data in a workspace.
// Loading goes through the normal analyser and import save, so the sample
// data looks exactly like imported reports. Removing deletes only rows that
// carry the demo markers from demoWorkspace.js.

import {
  DEMO_FILE_PREFIX,
  DEMO_TRACKING_PREFIX,
  DEMO_TRID_PREFIX,
  buildDemoFiles,
  demoSiteScorecards,
} from "./demoWorkspace.js";

export async function buildDemoImport({ analyseFiles, now = new Date() }) {
  const { weeks, files: specs } = buildDemoFiles(now);
  const files = specs.map((spec) => new File([spec.text], spec.name, { type: spec.type }));
  const analysis = await analyseFiles(files);
  if (analysis.errorFiles) throw new Error("The sample data could not be prepared.");
  analysis.siteScorecards = [...(analysis.siteScorecards || []), ...demoSiteScorecards(weeks)];
  analysis.importContext = { type: "standard", demo: true };
  return { analysis, files };
}

async function run(query) {
  const { error } = await query;
  if (error) throw error;
}

export async function removeDemoData(supabase, organizationId) {
  if (!organizationId) throw new Error("Workspace is not ready yet.");
  const { data: drivers, error } = await supabase
    .from("drivers")
    .select("id")
    .eq("organization_id", organizationId)
    .like("trid", DEMO_TRID_PREFIX + "%");
  if (error) throw error;
  const driverIds = (drivers || []).map((row) => row.id);

  await run(supabase.from("feedback_events").delete().eq("organization_id", organizationId).like("tracking_id", DEMO_TRACKING_PREFIX + "%"));
  await run(supabase.from("site_scorecards").delete().eq("organization_id", organizationId).like("source_file", DEMO_FILE_PREFIX + "%"));

  for (let i = 0; i < driverIds.length; i += 100) {
    const ids = driverIds.slice(i, i + 100);
    // Rows that point at a driver without "on delete cascade" go first.
    await run(supabase.from("concessions_weekly_snapshots").delete().eq("organization_id", organizationId).in("driver_id", ids));
    await run(supabase.from("feedback_events").delete().eq("organization_id", organizationId).in("driver_id", ids));
    // Metrics, aliases, alerts, coaching and notes are removed with the driver.
    await run(supabase.from("drivers").delete().eq("organization_id", organizationId).in("id", ids));
  }

  await run(supabase.from("imports").delete().eq("organization_id", organizationId).like("file_name", DEMO_FILE_PREFIX + "%"));
  return { removedDrivers: driverIds.length };
}
