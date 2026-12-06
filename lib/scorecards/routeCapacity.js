// Capacity planning only: no automatic employment or rota decisions.
const whole=(value,max)=>value!==""&&value!=null&&Number.isInteger(Number(value))&&Number(value)>=0&&Number(value)<=max?Number(value):null;
export function calculateRouteCapacity({routesPerDay,operationDays,maxDays,entries=[]}={}){
 const routes=whole(routesPerDay,10000), days=whole(operationDays,7), cap=whole(maxDays,7);
 const valid=routes!=null&&days>0&&cap>0;
 const demand=valid?routes*days:null;
 const effectiveCap=valid?Math.min(cap,days):0;
 let capacity=0,planned=0,unknownAvailability=0,unknownPlan=0,invalid=0;
 for(const entry of entries){
  const available=whole(entry.available,7), proposal=whole(entry.planned,7);
  if(available==null){unknownAvailability++;if(proposal!=null)invalid++;continue;}
  const limit=Math.min(available,effectiveCap);
  capacity+=limit;
  if(proposal==null){unknownPlan++;continue;}
  if(proposal>limit){invalid++;continue;}
  planned+=proposal;
 }
 return {valid,demand,capacity,planned,unknownAvailability,unknownPlan,invalid,
  capacityGap:valid?Math.max(0,demand-capacity):null,
  remaining:valid?demand-planned:null,
  complete:valid&&!unknownAvailability&&!unknownPlan&&!invalid,
  average:valid&&entries.length?demand/entries.length:null};
}


// A configurable scenario, not a rota or a decision about a person's work.
// Missing ratings are excluded from the scenario and must be reviewed manually.
export const DEFAULT_TIER_DAYS = Object.freeze({"fantastic plus":6,"fantastic":5,"great":5,"fair":4,"poor":4});
export function tierGuideDays(tier,policy=DEFAULT_TIER_DAYS){
 const key=String(tier??"").trim().toLowerCase().replace(/[-_]+/g," ").replace(/\s+/g," ");
 if(!Object.hasOwn(DEFAULT_TIER_DAYS,key))return null;
 return whole(policy[key],7);
}
export function calculateTierGuide({rows=[],entries={},operationDays,maxDays,routesPerDay,policy=DEFAULT_TIER_DAYS}={}){
 const days=whole(operationDays,7),cap=whole(maxDays,7),routes=whole(routesPerDay,10000);
 const limit=days>0&&cap>0?Math.min(days,cap):null;
 const demand=routes!=null&&days>0?routes*days:null;
 const groups=Object.keys(DEFAULT_TIER_DAYS).map(tier=>({tier,drivers:0,guideDays:tierGuideDays(tier,policy),potential:0}));
 let potential=0,confirmedGuide=0,unrated=0,unknownAvailability=0;
 const byId={};
 for(const row of rows){
  const target=tierGuideDays(row.tier,policy);
  const available=whole(entries[row.id]?.available,7);
  if(available==null)unknownAvailability++;
  const suggested=target==null||limit==null?null:Math.min(target,limit);
  const confirmed=suggested==null||available==null?null:Math.min(suggested,available);
  byId[row.id]={target,suggested,confirmed};
  if(target==null){unrated++;continue;}
  const group=groups.find(g=>g.tier===String(row.tier).trim().toLowerCase().replace(/[-_]+/g," ").replace(/\s+/g," "));
  group.drivers++;group.potential+=suggested??0;
  potential+=suggested??0;
  confirmedGuide+=confirmed??0;
 }
 return {groups,byId,unrated,unknownAvailability,potential:limit==null?null:potential,confirmedGuide:limit==null?null:confirmedGuide,
 theoreticalCapacity:limit==null?null:rows.length*limit,
 gap:demand==null||limit==null?null:demand-potential};
}
