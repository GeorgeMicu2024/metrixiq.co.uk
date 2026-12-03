// Derived review queue, not a fraud score. No outbound messages, customer
// identifiers in notifications, or persistent alert records.
const thresholds=new Set([2,3,5,10]);
const parseDate=value=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value||"")))return null;
  const date=new Date(value+"T00:00:00Z");
  return Number.isFinite(+date)&&date.toISOString().slice(0,10)===value?date:null;
};
export function buildConcessionReviewAlerts(result,{threshold=2,ready=false,completeEvidence=false}={}){
  if(!thresholds.has(threshold))throw Error("Unsupported review threshold.");
  if(!ready||!result)return {status:"unavailable",destinations:[],postcodeAreas:[],recentDestinationCount:null,recentPostcodeCount:null};
  const end=parseDate(result.end),start=parseDate(result.start);
  if(!start||!end||start>end)throw Error("Invalid review period.");
  const recentStart=new Date(Math.max(+start,+end-6*86400000)).toISOString().slice(0,10);
  function groupAlerts(groups,kind){
    const output=[];
    for(const group of groups||[]){
      const distinct=new Map(),conflicts=new Set();
      for(const e of group.events||[]){
        const id=String(e.tracking||"").trim().toUpperCase();
        if(!/^[A-Z0-9-]{6,80}$/.test(id)||!parseDate(e.date)||e.date<result.start||e.date>result.end)continue;
        const existing=distinct.get(id);
        if(existing&&(existing.date!==e.date||existing.site!==e.site))conflicts.add(id);
        else distinct.set(id,e);
      }
      for(const id of conflicts)distinct.delete(id);
      if(distinct.size<threshold)continue;
      const dates=[...distinct.values()].map(e=>e.date).sort();
      const recent=dates.filter(d=>d>=recentStart).length;
      // Only counts and timing are used. No risk classification or identity in
      // the alert queue; detailed evidence stays in the existing review table.
      output.push({kind,count:distinct.size,first:dates[0],latest:dates.at(-1),recent,activeDays:new Set(dates).size,sites:[...new Set([...distinct.values()].map(e=>e.site))].sort()});
    }
    return output.sort((a,b)=>b.recent-a.recent||b.count-a.count||b.latest.localeCompare(a.latest)||a.sites.join(",").localeCompare(b.sites.join(",")));
  }
  const destinations=groupAlerts(result.destinationGroups,"destination"),postcodeAreas=groupAlerts(result.postcodeGroups,"postcode");
  return {status:completeEvidence?"ready":"partial",destinations,postcodeAreas,recentStart,recentDestinationCount:destinations.filter(g=>g.recent>0).length,recentPostcodeCount:postcodeAreas.filter(g=>g.recent>0).length};
}
