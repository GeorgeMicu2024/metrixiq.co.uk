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
