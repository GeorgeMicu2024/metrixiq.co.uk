import { weeklyMentorEvidence } from "./data/weeklyMentor.js";

import { getSupabaseBrowserClient } from "./supabase/client";
import {
  mergeMetricRows,
  metricRowFromDriver,
} from "./persistence/metrics.js";
import {
  fetchExistingMetricRows,
  upsertDriverMetricRows,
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

  // Multiple source files can contribute to the same driver/week (for example Scorecard +
  // Mentor + POD). Collapse them before the database upsert so Postgres never receives
  // duplicate conflict keys in one statement.
  const freshMap = new Map();
  const groups = new Map();
  for (const row of resolvedMetricRows) {
    const key = [row.driver_id,row.site||"",row.week_label].join("|");
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(row);
  }
  let mentorConflicts = 0;
  for (const [key, group] of groups) {
    const evidence = group.map(row=>({row,mentor:weeklyMentorEvidence(row)})).filter(item=>item.mentor);
    if (new Set(evidence.map(item=>item.mentor.score)).size > 1) {
      mentorConflicts++;
      for (const {row,mentor} of evidence) {
        const identityKey=mentor.details?.identityKey || "";
        unmatched.push({
          organization_id:organizationId,source_import_id:row.source_import_id,
          report_type:"driver_metric",week_label:row.week_label,site:row.site,
          raw_trid:null,raw_name:null,normalized_name:null,status:"open",
          payload:{reason:"conflicting_weekly_mentor_scores",score:mentor.score,driver:{mentorHash:identityKey,site:row.site,rawMetrics:{mentor_score:mentor.score},details:{mentor:mentor.details},sources:row.raw_data?.source_files||[]},period:{weekLabel:row.week_label,periodStart:row.period_start,periodEnd:row.period_end}}
        });
      }
      // Keep unrelated metric rows; never choose an arbitrary FICO or overwrite an existing one.
      const clean = group.filter(row=>!weeklyMentorEvidence(row));
      if(clean.length)freshMap.set(key,clean.reduce((old,row)=>old?mergeMetricRows(old,row):row,null));
      continue;
    }
    freshMap.set(key,group.reduce((old,row)=>old?mergeMetricRows(old,row):row,null));
  }
  const collapsedMetricRows = [...freshMap.values()];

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

  const integrityResults=[];
  for(const card of integrityCards){
    const expected=card.integrity.driverTrids||[];
    const matched=expected.map(trid=>resolveIdentity({trid},indexes).driver?.id).filter(Boolean);
    const candidates=new Map(mergedRows.filter(row=>row.site===card.site&&row.week_label===card.weekLabel&&row.raw_data?.source_files?.includes(card.sourceFile)&&row.delivered!=null&&row.dcr!=null).map(row=>[row.driver_id,row]));
    if(new Set(matched).size!==expected.length||matched.some(id=>!candidates.has(id)))throw new Error("Scorecard integrity: "+card.site+" "+card.weekLabel+" — expected "+expected.length+" drivers, "+matched.filter(id=>candidates.has(id)).length+" ready. No metric rows saved.");
    integrityResults.push({site:card.site,week:card.weekLabel,expected:card.integrity.expectedDrivers,parsed:expected.length,matched:matched.length,ids:matched,source:card.sourceFile});
  }
  const savedMetrics = await upsertDriverMetricRows(supabase, mergedRows);
  for(const item of integrityResults){
    const stored=await fetchExistingMetricRows(supabase,organizationId,item.ids,[item.week],item.site);
    item.imported=item.ids.filter(id=>{const row=stored.get([id,item.site,item.week].join("|"));return row?.delivered!=null&&row?.dcr!=null&&row?.raw_data?.source_files?.includes(item.source);}).length;
    if(item.imported!==item.parsed)throw new Error("Scorecard integrity: saved "+item.imported+"/"+item.parsed+" for "+item.site+" "+item.week+". Review before reimport.");
    delete item.ids;delete item.source;
  }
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
