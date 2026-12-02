import { collapseImportMetricRows, persistVerifiedMetricRows } from "./persistence/importMetricRows.js";

import { getSupabaseBrowserClient } from "./supabase/client";
import {
  mergeMetricRows,
  metricRowFromDriver,
} from "./persistence/metrics.js";
import {
  fetchExistingMetricRows,
} from "./persistence/driverMetrics.js";
import {
  persistFeedbackEvents,
  persistImportAudit,
  persistSiteScorecards,
} from "./persistence/evidence.js";
import {
  createResolvedAliasBatch,
  loadIdentityState,
  persistMentorHashAliases,
  persistResolvedNameAliases,
  saveResolvedMentorHash,
  seedIdentityRecords,
  storeUnmatched,
} from "./persistence/identity.js";
import { persistMentorDailyAnalysis } from "./persistence/mentorDaily.js";
import {
  concessionSnapshotFromDriver,
  replaceConcessionSnapshotWeeks,
} from "./persistence/concessions.js";
import {
  buildIdentityIndexes,
  isUsablePersonName,
  isValidTrid,
  normalizeName,
  normalizeTrid,
  resolveIdentity,
} from "./identity";

export async function persistAnalysisWithClient({ supabase, organizationId, analysis, files = [], site = null }) {
  if (!organizationId) throw new Error("Workspace organisation is missing.");
  if (!supabase) throw new Error("Supabase client is required.");

  if (analysis?.importContext?.type === "mentor-daily") {
    return persistMentorDailyAnalysis({
      supabase,
      organizationId,
      analysis,
      files,
      site,
    });
  }

  const integrityCards = (analysis?.siteScorecards || []).filter(card=>card.integrity);
  const invalidFiles = (analysis?.fileResults || []).filter(file=>file.status==="error" && (/scorecard/i.test(file.name)||/scorecard integrity/i.test(file.error||"")));
  if(invalidFiles.length)throw new Error("Scorecard import blocked: "+invalidFiles.map(file=>file.error||file.name).join("; "));
  const { importRows, importIdByFile } = await persistImportAudit(
    supabase,
    organizationId,
    analysis,
    files,
    site
  );

  const allSourceDrivers = (analysis?.periods || []).flatMap((period) => period.drivers || []);
  await seedIdentityRecords(supabase, organizationId, analysis?.identityRecords || [], allSourceDrivers);

  let identityState = await loadIdentityState(supabase, organizationId);
  let indexes = buildIdentityIndexes(identityState.drivers, identityState.aliases);

  const savedMentorAliases = await persistMentorHashAliases(supabase, organizationId, analysis?.mentorAliases || [], indexes);
  if (savedMentorAliases) {
    identityState = await loadIdentityState(supabase, organizationId);
    indexes = buildIdentityIndexes(identityState.drivers, identityState.aliases);
  }

  const aliasBatch = createResolvedAliasBatch(supabase);
  const unmatched = [];
  const resolvedMetricRows = [];
  const concessionSnapshotRows = [];
  let sourceRows = 0;

  for (const period of analysis?.periods || []) {
    for (const driver of period.drivers || []) {
      sourceRows += 1;
      let resolved = resolveIdentity({ trid: driver.id, name: driver.name, mentorHash: driver.mentorHash }, indexes);

      if (!resolved.driver && isValidTrid(driver.id)) {
        // A TRID always gets its own driver row; it remains visibly unresolved until a trusted name arrives.
        await aliasBatch.flush();
        await seedIdentityRecords(supabase, organizationId, [], [driver]);
        identityState = await loadIdentityState(supabase, organizationId);
        indexes = buildIdentityIndexes(identityState.drivers, identityState.aliases);
        resolved = resolveIdentity({ trid: driver.id, name: driver.name }, indexes);
      }

      if (!resolved.driver) {
        const source = driver.sources?.[0] || period.sourceFiles?.[0] || null;
        unmatched.push({
          organization_id: organizationId,
          source_import_id: source ? importIdByFile.get(source) || null : null,
          report_type: "driver_metric",
          week_label: period.weekLabel,
          raw_trid: isValidTrid(driver.id) ? normalizeTrid(driver.id) : null,
          raw_name: isUsablePersonName(driver.name) ? driver.name : null,
          normalized_name: isUsablePersonName(driver.name) ? normalizeName(driver.name) : null,
          site: driver.site && driver.site !== "Unknown" ? driver.site : null,
          payload: { driver, period: { weekLabel: period.weekLabel, periodStart: period.periodStart, periodEnd: period.periodEnd } },
          status: "open",
        });
        continue;
      }

      // Remember the encrypted Mentor identity key after a successful match so future
      // VRM/eMentor reports can be imported without re-uploading the alias master.
      await saveResolvedMentorHash(supabase, organizationId, resolved.driver.id, driver, aliasBatch);

      // Preserve high-confidence name variants such as Mentor display names for future imports.
      if (isUsablePersonName(driver.name) && resolved.method !== "trid") {
        await persistResolvedNameAliases(supabase, {
          organizationId,
          driverId: resolved.driver.id,
          name: driver.name,
          confidence: resolved.confidence,
          source: driver.sources?.[0] || "resolved import",
        }, aliasBatch);
      }

      resolvedMetricRows.push(metricRowFromDriver(driver, organizationId, resolved.driver.id, period, importIdByFile, site));

      const concessionSnapshot = concessionSnapshotFromDriver({
        organizationId,
        driverId: resolved.driver.id,
        driver,
      });
      if (concessionSnapshot) concessionSnapshotRows.push(concessionSnapshot);
    }
  }

  await aliasBatch.flush();

  const { collapsedMetricRows, mentorConflicts } = collapseImportMetricRows({ resolvedMetricRows, organizationId, unmatched });

  const driverIds = [...new Set(collapsedMetricRows.map((row) => row.driver_id))];
  const weekLabels = [...new Set(collapsedMetricRows.map((row) => row.week_label))];
  // Existing rows must be fetched with the same site key used by the upsert.
  // Passing only the UI/import site here caused per-driver evidence sites to be
  // missed whenever the import site was null, allowing a later partial import
  // to overwrite instead of merge with the existing driver/week/site row.
  const oldMap = await fetchExistingMetricRows(
    supabase,
    organizationId,
    driverIds,
    weekLabels,
    null,
    [...new Set(collapsedMetricRows.map((row) => row.site).filter(Boolean))]
  );

  const mergedRows = collapsedMetricRows.map((fresh) =>
    mergeMetricRows(
      oldMap.get(`${fresh.driver_id}|${fresh.site || ""}|${fresh.week_label}`),
      fresh
    )
  );

  const { savedMetrics, integrityResults } = await persistVerifiedMetricRows({ supabase, organizationId, integrityCards, mergedRows, indexes });
  const savedConcessions = await replaceConcessionSnapshotWeeks(
    supabase,
    organizationId,
    concessionSnapshotRows
  );

  const savedScorecards = await persistSiteScorecards(
    supabase,
    organizationId,
    analysis?.siteScorecards || [],
    importIdByFile
  );

  // Reload identities after metric drivers were seeded.
  identityState = await loadIdentityState(supabase, organizationId);
  indexes = buildIdentityIndexes(identityState.drivers, identityState.aliases);

  const savedFeedback = await persistFeedbackEvents(
    supabase,
    organizationId,
    analysis?.feedbackEvents || [],
    importIdByFile,
    indexes
  );

  const unmatchedCount = await storeUnmatched(supabase, organizationId, unmatched);

  return {
    mentorConflicts,
    scorecardIntegrity: integrityResults,
    savedDrivers: identityState.drivers.length,
    savedMetrics,
    savedImports: importRows.length,
    savedScorecards,
    savedFeedback,
    savedMentorAliases,
    savedConcessions,
    unmatched: unmatchedCount,
    periods: analysis?.periods?.length || 0,
    reconciliation: {
      sourceRows,
      matchedRows: sourceRows - unmatched.length,
      unmatchedRows: unmatchedCount,
      accountedRows: sourceRows - unmatched.length + unmatchedCount,
      balanced: unmatched.length === unmatchedCount,
      savedMetricRows: savedMetrics,
      savedConcessions,
      savedScorecards,
      savedFeedback,
    },
  };
}


export async function persistAnalysis({ organizationId, analysis, files = [], site = null }) {
  return persistAnalysisWithClient({
    supabase: getSupabaseBrowserClient(),
    organizationId,
    analysis,
    files,
    site,
  });
}
