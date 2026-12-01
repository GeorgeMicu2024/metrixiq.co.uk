import {
  buildIdentityIndexes,
  isUsablePersonName,
  isValidTrid,
  normalizeName,
  normalizeTrid,
  resolveIdentity,
} from "../identity.js";
import { persistImportAudit } from "./evidence.js";
import {
  createResolvedAliasBatch,
  loadIdentityState,
  persistMentorHashAliases,
  persistResolvedNameAliases,
  saveResolvedMentorHash,
  seedIdentityRecords,
  storeUnmatched,
} from "./identity.js";
import { normalizeSiteCode } from "../analyzer/core.js";
import { numberOrNull } from "./metrics.js";

export async function persistMentorDailyAnalysis({
  supabase,
  organizationId,
  analysis,
  files = [],
  site = null,
}) {
  const reportDate = String(analysis?.importContext?.reportDate || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) {
    throw new Error("A valid eMentor report date is required.");
  }

  const { importRows, importIdByFile } = await persistImportAudit(
    supabase,
    organizationId,
    analysis,
    files,
    site
  );

  const allSourceDrivers = (analysis?.periods || []).flatMap(
    (period) => period.drivers || []
  );
  await seedIdentityRecords(
    supabase,
    organizationId,
    analysis?.identityRecords || [],
    allSourceDrivers
  );

  let identityState = await loadIdentityState(supabase, organizationId);
  let indexes = buildIdentityIndexes(identityState.drivers, identityState.aliases);

  const savedMentorAliases = await persistMentorHashAliases(
    supabase,
    organizationId,
    analysis?.mentorAliases || [],
    indexes
  );

  if (savedMentorAliases) {
    identityState = await loadIdentityState(supabase, organizationId);
    indexes = buildIdentityIndexes(identityState.drivers, identityState.aliases);
  }

  const aliasBatch = createResolvedAliasBatch(supabase);
  const unmatched = [];
  const rowsBySource = new Map();
  let sourceRows = 0;
  let skippedWithoutScore = 0;
  let savedTripEvidence = 0;

  for (const period of analysis?.periods || []) {
    const weekLabel =
      analysis?.importContext?.weekLabel ||
      period.weekLabel ||
      period.key ||
      "Unknown";

    for (const driver of period.drivers || []) {
      sourceRows += 1;
      const score = numberOrNull(
        driver.mentor_score ?? driver.ementor ?? driver.fico
      );
      const mentorDetails = driver.details?.mentor || {};
      const totalTrips = numberOrNull(mentorDetails.totalTrips);
      const hasTripEvidence = totalTrips != null;
      if (score == null && !hasTripEvidence) {
        skippedWithoutScore += 1;
        continue;
      }

      let resolved = resolveIdentity(
        {
          trid: driver.id,
          name: driver.name,
          mentorHash: driver.mentorHash,
        },
        indexes
      );

      if (!resolved.driver && isValidTrid(driver.id)) {
        await aliasBatch.flush();
        await seedIdentityRecords(supabase, organizationId, [], [driver]);
        identityState = await loadIdentityState(supabase, organizationId);
        indexes = buildIdentityIndexes(identityState.drivers, identityState.aliases);
        resolved = resolveIdentity(
          { trid: driver.id, name: driver.name, mentorHash: driver.mentorHash },
          indexes
        );
      }

      const source = driver.sources?.[0] || period.sourceFiles?.[0] || null;

      if (!resolved.driver) {
        unmatched.push({
          organization_id: organizationId,
          source_import_id: source ? importIdByFile.get(source) || null : null,
          report_type: "mentor_daily",
          week_label: weekLabel,
          raw_trid: isValidTrid(driver.id) ? normalizeTrid(driver.id) : null,
          raw_name: isUsablePersonName(driver.name) ? driver.name : null,
          normalized_name: isUsablePersonName(driver.name)
            ? normalizeName(driver.name)
            : null,
          // Keep site-scoped encrypted eMentor accounts visible in Driver Mapping.
          // Amazon Driver Reports may omit station on individual rows.
          site:
            normalizeSiteCode(driver.site) ||
            normalizeSiteCode(driver.details?.mentor?.station) ||
            normalizeSiteCode(site) ||
            null,
          payload: {
            reportDate,
            score,
            totalTrips,
            driver,
            period: {
              weekLabel,
              periodStart: period.periodStart,
              periodEnd: period.periodEnd,
            },
          },
          status: "open",
        });
        continue;
      }

      await saveResolvedMentorHash(
        supabase,
        organizationId,
        resolved.driver.id,
        driver,
        aliasBatch
      );

      if (isUsablePersonName(driver.name) && resolved.method !== "trid") {
        await persistResolvedNameAliases(supabase, {
          organizationId,
          driverId: resolved.driver.id,
          name: driver.name,
          confidence: resolved.confidence,
          source: source || "eMentor daily report",
        }, aliasBatch);
      }

      const sourceIdentityKey = String(
        driver.mentorHash ||
          driver.details?.mentor?.identityKey ||
          (isValidTrid(driver.id) ? normalizeTrid(driver.id) : "") ||
          resolved.driver.id
      ).trim();

      const resolvedSite =
        normalizeSiteCode(driver.site) ||
        normalizeSiteCode(driver.details?.mentor?.station) ||
        normalizeSiteCode(site) ||
        null;

      if (hasTripEvidence) savedTripEvidence += 1;

      const row = {
        organization_id: organizationId,
        driver_id: resolved.driver.id,
        site: resolvedSite,
        source_import_id: source ? importIdByFile.get(source) || null : null,
        source_identity_key: sourceIdentityKey,
        report_date: reportDate,
        week_label: weekLabel,
        mentor_score: score,
        raw_data: {
          mentor: mentorDetails || null,
          source_files: driver.sources || period.sourceFiles || [],
          report_date: reportDate,
          import_mode: "daily",
          activity_site: resolvedSite,
        },
      };

      rowsBySource.set(sourceIdentityKey, row);
    }
  }

  await aliasBatch.flush();
  const rows = [...rowsBySource.values()];
  let savedDaily = 0;

  if (rows.length) {
    const { data, error } = await supabase
      .from("mentor_daily_snapshots")
      .upsert(rows, {
        onConflict: "organization_id,site,report_date,source_identity_key",
      })
      .select("id");

    if (error) throw error;
    savedDaily = data?.length || 0;
  }

  const unmatchedCount = await storeUnmatched(
    supabase,
    organizationId,
    unmatched
  );

  return {
    savedDrivers: identityState.drivers.length,
    savedDaily,
    savedMetrics: 0,
    savedImports: importRows.length,
    savedScorecards: 0,
    savedFeedback: 0,
    savedMentorAliases,
    unmatched: unmatchedCount,
    periods: analysis?.periods?.length || 0,
    reconciliation: {
      sourceRows,
      matchedRows: rows.length,
      unmatchedRows: unmatchedCount,
      skippedWithoutScore,
      savedTripEvidence,
      accountedRows: rows.length + unmatchedCount + skippedWithoutScore,
      balanced: sourceRows === rows.length + unmatchedCount + skippedWithoutScore,
    },
  };
}
