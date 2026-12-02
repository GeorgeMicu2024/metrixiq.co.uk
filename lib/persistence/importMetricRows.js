import { resolveIdentity } from "../identity";
import { fetchExistingMetricRows, upsertDriverMetricRows } from "./driverMetrics.js";
import { weeklyMentorEvidence } from "../data/weeklyMentor.js";
import { mergeMetricRows } from "./metrics.js";

export function collapseImportMetricRows({ resolvedMetricRows, organizationId, unmatched }) {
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

  return { collapsedMetricRows, mentorConflicts };
}

export async function persistVerifiedMetricRows({ supabase, organizationId, integrityCards, mergedRows, indexes }) {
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
  return { savedMetrics, integrityResults };
}
