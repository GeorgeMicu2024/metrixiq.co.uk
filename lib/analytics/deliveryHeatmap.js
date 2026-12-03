// Only postcode districts are exposed in aggregates; never addresses or tracking IDs.
const OUTCODE = /^[A-Z]{1,2}\d[\dA-Z]?$/;
export function postcodeDistrict(value) {
  const text=String(value??"").trim().toUpperCase().replace(/\s+/g,"");
  if(text==="GIR0AA"||text==="GIR")return "GIR";
  if(OUTCODE.test(text))return text;
  if(/^[A-Z]{1,2}\d[\dA-Z]?\d[A-Z]{2}$/.test(text))return text.slice(0,-3);
  return null;
}

const DAY=86400000;
function isoDate(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value??"")))return null;
  const date=new Date(value+"T00:00:00.000Z");
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value?date:null;
}
function offset(date,days){return new Date(date.getTime()+days*DAY).toISOString().slice(0,10);}
export function heatmapWindows(end,weeks){
  const date=isoDate(end);
  if(!date||![4,8,12].includes(weeks))throw new Error("Select a valid end date and 4, 8 or 12 weeks.");
  const days=weeks*7;
  return {start:offset(date,1-days),end,previousStart:offset(date,1-days*2),previousEnd:offset(date,-days)};
}

export function buildDeliveryHeatmap(events,{organizationId,site="all",allowedSites=[],end,weeks=4,metric="all"}){
  if(!organizationId)throw new Error("Workspace is required.");
  if(!["all","dnr"].includes(metric))throw new Error("Invalid feedback metric.");
  const windows=heatmapWindows(end,weeks);
  const allowed=new Set(allowedSites.map(v=>String(v).trim().toUpperCase()).filter(Boolean));
  const selected=String(site).trim().toUpperCase();
  const groups=new Map(), seen=new Set();
  let current=0,previous=0,unmappedCurrent=0,unmappedPrevious=0,unknownSite=0;
  const scoped=[];
  for(const row of events??[]){
    if(row.organization_id!==organizationId)continue;
    const station=String(row.site??"").trim().toUpperCase();
    if(!/^[A-Z]{3}\d{1,2}$/.test(station)){if(selected==="ALL"&&!allowed.size)unknownSite++;continue;}
    if(allowed.size&&!allowed.has(station))continue;
    if(selected!=="ALL"&&station!==selected)continue;
    if(metric==="dnr"&&row.dnr_concession!==true)continue;
    const date=String(row.feedback_date??"").slice(0,10);
    if(!isoDate(date)||date<windows.previousStart||date>windows.end)continue;
    if(!row.id||seen.has(row.id))continue;
    seen.add(row.id);
    scoped.push({...row,site:station,feedback_date:date});
  }
  // DNR views count identifiable shipments once, excluding conflicting location
  // or date evidence rather than assigning a shipment to an arbitrary district.
  const unique=new Map(),conflicting=new Set();
  for(const row of scoped){
    const tid=String(row.tracking_id??"").trim().toUpperCase();
    const key=metric==="dnr"&&/^[A-Z0-9-]{6,80}$/.test(tid)?"shipment:"+tid:"row:"+row.id;
    const old=unique.get(key);
    if(old){
      if(old.site!==row.site||old.feedback_date!==row.feedback_date||postcodeDistrict(old.postal_code)!==postcodeDistrict(row.postal_code))conflicting.add(key);
    }else unique.set(key,row);
  }
  for(const key of conflicting)unique.delete(key);
  for(const row of unique.values()){
    const now=row.feedback_date>=windows.start;
    if(now)current++;else previous++;
    const district=postcodeDistrict(row.postal_code);
    if(!district){if(now)unmappedCurrent++;else unmappedPrevious++;continue;}
    if(!groups.has(district))groups.set(district,{district,current:0,previous:0});
    const group=groups.get(district);
    if(now)group.current++;else group.previous++;
  }
  const districts=[...groups.values()].map(g=>({...g,change:g.current-g.previous})).sort((a,b)=>b.current-a.current||b.previous-a.previous||a.district.localeCompare(b.district));
  return {windows,current,previous,unmappedCurrent,unmappedPrevious,unknownSite,districts,mappedCurrent:current-unmappedCurrent,conflictingShipments:conflicting.size};
}

// Data is read through the existing authenticated client and RLS. Do not use service role.
export async function fetchDeliveryHeatmapEvents(supabase,{organizationId,site="all",allowedSites=[],end,weeks=4,metric="all",signal}){
  if(!organizationId)throw new Error("Workspace is required.");
  if(!["all","dnr"].includes(metric))throw new Error("Invalid feedback metric.");
  const windows=heatmapWindows(end,weeks);
  const allowed=[...new Set(allowedSites.map(v=>String(v).trim().toUpperCase()).filter(Boolean))];
  const selected=String(site).trim().toUpperCase();
  if(selected!=="ALL"&&allowed.length&&!allowed.includes(selected))throw new Error("Station outside your workspace access.");
  const rows=[],size=500,maxPages=200;
  for(let page=0;page<maxPages;page++){
    let q=supabase.from("feedback_events").select("id,organization_id,site,feedback_date,postal_code,dnr_concession,tracking_id").eq("organization_id",organizationId).gte("feedback_date",windows.previousStart).lte("feedback_date",windows.end);
    if(metric==="dnr")q=q.eq("dnr_concession",true);
    if(signal)q=q.abortSignal(signal);
    if(selected!=="ALL")q=q.eq("site",selected);
    else if(allowed.length)q=q.in("site",allowed);
    const {data,error}=await q.order("feedback_date",{ascending:true}).order("id",{ascending:true}).range(page*size,(page+1)*size-1);
    if(error)throw error;
    rows.push(...(data||[]));
    if(!data||data.length<size)return rows;
  }
  throw new Error("Too many events for a complete analysis. Choose a shorter period or one station.");
}
