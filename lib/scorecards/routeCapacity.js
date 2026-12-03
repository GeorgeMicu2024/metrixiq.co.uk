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
