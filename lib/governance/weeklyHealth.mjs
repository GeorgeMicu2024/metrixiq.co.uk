// Coverage of available metric records, not unique drivers or official DSP scores.
export const HEALTH_METRICS = ["dcr","pod","iadc","cdf_dpmo","concessions"];
export const WEEK_LABELS = [...new Set(Array.from({length:53},(_,i)=>["W"+(i+1),"W"+String(i+1).padStart(2,"0")]).flat())];
export function scopeHealthSites(sites, siteFilter="all") {
  const clean=[...new Set((sites||[]).map(s=>String(s||"").trim().toUpperCase()).filter(s=>/^[A-Z]{2,5}\d{1,3}$/.test(s)))].sort();
  return siteFilter==="all"?clean:clean.filter(s=>s===String(siteFilter).trim().toUpperCase());
}
export function summarizeHealth(rows=[], total=rows.length) {
  const counts=Object.fromEntries(HEALTH_METRICS.map(k=>[k,rows.filter(r=>r[k]!=null&&r[k]!==""&&Number.isFinite(Number(r[k]))).length]));
  const partial=total!==rows.length;
  return {records:total,returned:rows.length,counts,partial,missing:partial?[]:HEALTH_METRICS.filter(k=>counts[k]===0)};
}
export function healthStatus(periods) {
  if (!periods.length) return "No accessible weekly evidence";
  if (periods.some(p=>p.error||p.partial)) return "Coverage incomplete";
  if (periods.some(p=>!p.records||p.missing.length)) return "Missing metric evidence";
  return "All monitored metrics present";
}

export function compareWeeklyHealth(current, previous) {
  if (!current || !previous || current.error || previous.error || current.partial || previous.partial || !current.records || !previous.records)
    return {comparable:false,reason:"Two complete, nonempty source periods required",changes:[]};
  const a=Number(String(current.week).replace(/^W/,"")), b=Number(String(previous.week).replace(/^W/,""));
  const days=(Date.parse(current.end)-Date.parse(previous.end))/86400000;
  if(current.site!==previous.site || days!==7 || !(a===b+1 || a===1&&(b===52||b===53)))
    return {comparable:false,reason:"Periods are not adjacent weekly source periods",changes:[]};
  return {comparable:true,changes:HEALTH_METRICS.map(metric=>{
    const before=previous.counts[metric],after=current.counts[metric];
    const delta=Math.round((after/current.records-before/previous.records)*1000)/10;
    return {metric,before,after,coverageDeltaPp:delta,lostEvidence:before>0&&after===0};
  })};
}

 // Bound network concurrency even for large multi-site workspaces. Preserve order.
export async function mapHealthSites(sites, loader, signal, concurrency=3) {
  const results=new Array(sites.length);
  let next=0;
  const workers=Array.from({length:Math.min(sites.length,Math.max(1,Math.floor(concurrency)||1))},async()=>{
    while(!signal?.aborted && next<sites.length){
      const i=next++;
      try{results[i]=await loader(sites[i]);}
      catch{results[i]={site:sites[i],error:true};}
    }
  });
  await Promise.all(workers);
  return signal?.aborted?[]:results;
}
