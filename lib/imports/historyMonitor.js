export const monitoredReports=[
 ["Scorecard",["scorecard","scorecard_spreadsheet"]],
 ["IADC",["iadc_spreadsheet","iadc-weekly","iadc-daily"]],
 ["POD",["pod"]],
 ["eMentor",["mentor","mentor_trip"]],
 ["Concessions",["concessions","concessions_weekly"]],
 ["Customer feedback",["cdf"]],
 ["Contact compliance",["contact_compliance"]]
];
const norm=x=>String(x??"").trim().toUpperCase();
const validDate=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const sitesOf=r=>[...new Set([r.site,r.metadata?.activity_site,...(Array.isArray(r.metadata?.detected_sites)?r.metadata.detected_sites:[])].map(norm).filter(Boolean))];
const complete=r=>r.status==="complete"&&r.metadata?.recognised===true&&Number(r.metadata?.rows)>0&&!r.error_message;
export function inspectImportHistory(rows,{site,expectedEnd,allowedSites=[]}={}){
 const scope=norm(site);
 const allowed=new Set(allowedSites.map(norm).filter(Boolean));
 if(!scope||scope==="ALL"||(allowed.size&&!allowed.has(scope)))return null;
 const scoped=rows.filter(r=>!r.metadata?.rolled_back&&sitesOf(r).includes(scope)&&(!allowed.size||sitesOf(r).every(s=>allowed.has(s))));
 const fingerprints=new Map();
 for(const r of scoped.filter(complete)){
  if(!r.file_name||!(Number(r.file_size_bytes)>0)||!validDate(r.period_end))continue;
  const key=JSON.stringify([r.file_name.toLowerCase(),Number(r.file_size_bytes),r.detected_report_type,r.period_end]);
  fingerprints.set(key,(fingerprints.get(key)||0)+1);
 }
 const reports=monitoredReports.map(([label,types])=>{
  const matching=scoped.filter(r=>types.includes(r.detected_report_type));
  const usable=matching.filter(r=>complete(r)&&validDate(r.period_end)).sort((a,b)=>b.period_end.localeCompare(a.period_end));
  const latest=usable[0]?.period_end??null;
  const found=validDate(expectedEnd)&&usable.some(r=>r.period_end===expectedEnd);
  return {label,latest,status:!validDate(expectedEnd)?"choose period":found?"recorded":latest&&latest<expectedEnd?"older report":"not found in history"};
 });
 return {reports,review:scoped.filter(r=>!complete(r)).length,possibleDuplicates:[...fingerprints.values()].filter(n=>n>1).length,records:scoped.length};
}
