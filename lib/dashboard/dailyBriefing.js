// A compact daily review of the latest imported operational evidence.
const definitions=[
  ["alert","Repeat concessions","repeat_concessions","concessions","Review repeat delivery issues"],
  ["target","Drivers below IADC target","iadc","iadc","Review compliance exceptions"],
  ["clock","eMentor alerts","fico","mentor","Review driving safety alerts"],
  ["box","DCR drops","dcr_drop","dcr","Review delivery completion changes"],
  ["message","Overdue coaching","overdue","coaching","Review overdue follow-up"]
];
const count=value=>typeof value==="number"&&Number.isSafeInteger(value)&&value>=0?value:null;
export function buildDailyBriefing(summary, allowed=()=>true){
  const period=typeof summary?.period_label==="string"?summary.period_label.trim():"";
  const generated=typeof summary?.generated_at==="string"?Date.parse(summary.generated_at):NaN;
  const ready=Boolean(period&&Number.isFinite(generated));
  const rows=definitions.filter(([, , ,id])=>allowed(id)).map(([icon,title,key,id,detail])=>({
    icon,title,id,detail,count:ready?count((key==="overdue"?summary?.coaching:summary?.alerts)?.[key]):null
  }));
  const issues=rows.filter(row=>row.count>0);
  const unknown=rows.filter(row=>row.count===null);
  return {period:ready?period:null,generatedAt:ready?summary.generated_at:null,
    issues,unknown,available:rows.length,allClear:ready&&rows.length>0&&!issues.length&&!unknown.length};
}
