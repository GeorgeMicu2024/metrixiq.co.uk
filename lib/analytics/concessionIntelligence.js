import { heatmapWindows, postcodeDistrict } from "./deliveryHeatmap.js";

const text=v=>String(v??"").trim();
const norm=v=>text(v).toUpperCase().replace(/\s+/g," ");
const tracking=v=>/^[A-Z0-9-]{6,80}$/.test(norm(v))?norm(v):"";
const station=v=>/^[A-Z]{3}\d{1,2}$/.test(norm(v))?norm(v):"";
export function fullPostcode(value){
  const s=norm(value).replace(/\s/g,"");
  if(s==="GIR0AA")return "GIR 0AA";
  return /^[A-Z]{1,2}\d[\dA-Z]?\d[A-Z]{2}$/.test(s)?s.slice(0,-3)+" "+s.slice(-3):"";
}
export const CONCESSION_HISTORY_PERIODS=[["30","Last 30 days"],["90","Last 90 days"],["180","Last 180 days"],["365","Last 365 days"],["w4","4 weeks"],["w8","8 weeks"],["w12","12 weeks"]];
export function concessionHistoryWindow(scope){
  if(scope.days==null)return heatmapWindows(scope.end,scope.weeks);
  if(![30,90,180,365].includes(scope.days))throw Error("Unsupported concession history period.");
  // Validate date before arithmetic and use UTC civil days, including both endpoints.
  const {end}=heatmapWindows(scope.end,4);
  const start=new Date(Date.parse(end+"T00:00:00Z")-(scope.days-1)*86400000).toISOString().slice(0,10);
  return heatmapWindows(end,4,"custom",start);
}
const permitted=(row,scope)=>row.organization_id===scope.organizationId&&!!station(row.site)&&(!scope.allowedSites?.length||scope.allowedSites.includes(station(row.site)))&&(scope.site==="all"||station(row.site)===scope.site);

// These are evidence joins, not customer identity or fraud determinations.
// Exact shipment and station must match. A complete destination reference or
// structured address must be independently checked by the importing manager.
function evidenceKey(e){
  const pc=fullPostcode(e.postcode);
  if(!pc)return "";
  const id=norm(e.destination_id);
  if(id&&id.length<=150)return "ID|"+id;
  const premise=norm(e.premise),street=norm(e.street),unit=norm(e.unit);
  if(!premise||!street||premise.length>120||street.length>180||unit.length>100)return "";
  return "ADDRESS|"+JSON.stringify([pc,premise,street,unit]);
}
export function buildConcessionIntelligence(events,evidence,scope){
  const {start,end}=concessionHistoryWindow(scope);
  const byShipment=new Map(),conflicts=new Set();
  let missingTracking=0;
  for(const e of events||[]){
    if(!permitted(e,scope)||e.dnr_concession!==true||e.feedback_date<start||e.feedback_date>end||!e.feedback_date)continue;
    const id=tracking(e.tracking_id);
    if(!id){missingTracking++;continue;}
    const old=byShipment.get(id);
    const row={tracking:id,site:station(e.site),postcode:fullPostcode(e.postal_code),date:e.feedback_date,driver:text(e.driver_id)};
    if(old){
      if(old.site!==row.site||old.postcode!==row.postcode||old.date!==row.date||(old.driver&&row.driver&&old.driver!==row.driver))conflicts.add(id);
      else if(!old.driver&&row.driver)old.driver=row.driver;
    }else byShipment.set(id,row);
  }
  for(const id of conflicts)byShipment.delete(id);
  const joins=new Map(),ambiguous=new Set(),streetByShipment=new Map(),ambiguousStreets=new Set();
  let rejectedEvidence=0;
  for(const e of evidence||[]){
    const id=tracking(e.tracking_id),row=byShipment.get(id),key=evidenceKey(e);
    if(!row||row.site!==station(e.site)||!row.postcode||row.postcode!==fullPostcode(e.postcode)||!key){rejectedEvidence++;continue;}
    // Only an explicitly supplied, verified structured street is eligible.
    // No nearest-road inference from a postcode centroid or opaque reference.
    const street=norm(e.street),premise=norm(e.premise);
    if(premise&&street.length<=180&&/^[\p{L}][\p{L}\p{N} .’'&()-]*$/u.test(street)&&!/[A-Z]{1,2}\d[\dA-Z]?\s*\d[A-Z]{2}$/.test(street)){
      const previous=streetByShipment.get(id);
      if(previous&&previous!==street)ambiguousStreets.add(id);
      else streetByShipment.set(id,street);
    }
    const old=joins.get(id);
    if(old&&old.key!==key)ambiguous.add(id);
    else joins.set(id,{key,display:norm(e.destination_id)||[norm(e.unit),norm(e.premise),norm(e.street),row.postcode].filter(Boolean).join(", ")});
  }
  for(const id of ambiguous)joins.delete(id);
  const postcodes=new Map(),destinations=new Map();
  function add(map,key,label,row){
    if(!map.has(key))map.set(key,{label,events:[],drivers:new Set(),postcodes:new Set(),sites:new Set()});
    const group=map.get(key);
    group.events.push({tracking:row.tracking,date:row.date,site:row.site});
    if(row.driver)group.drivers.add(row.driver);
    group.postcodes.add(row.postcode);group.sites.add(row.site);
  }
  for(const row of byShipment.values()){
    if(row.postcode)add(postcodes,row.postcode,row.postcode,row);
    const match=joins.get(row.tracking);
    if(match)add(destinations,match.key,match.display,row);
  }
  const convert=map=>[...map.values()].map(g=>({label:g.label,count:g.events.length,driverCount:g.drivers.size,sites:[...g.sites].sort(),postcodes:[...g.postcodes].sort(),events:g.events.sort((a,b)=>b.date.localeCompare(a.date)||a.tracking.localeCompare(b.tracking))})).filter(g=>g.count>=2).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label));
  // Same supplied destination ID with different postcodes is inconsistent.
  const uncertainDestinations=[...destinations.values()].filter(g=>g.postcodes.size>1);
  for(const [key,g] of destinations)if(g.postcodes.size>1)destinations.delete(key);
  const streetMap=new Map();
  let streetMatchedShipments=0;
  for(const row of byShipment.values()){
    const match=joins.get(row.tracking),street=streetByShipment.get(row.tracking);
    if(!match||!destinations.has(match.key)||!street||ambiguousStreets.has(row.tracking))continue;
    const district=postcodeDistrict(row.postcode);
    if(!district)continue;
    const key=JSON.stringify([street,district]);
    if(!streetMap.has(key))streetMap.set(key,{street,district,count:0,sites:new Set(),days:new Set(),latest:""});
    const g=streetMap.get(key);
    g.count++;g.sites.add(row.site);g.days.add(row.date);
    if(row.date>g.latest)g.latest=row.date;
    streetMatchedShipments++;
  }
  // Aggregate only: do not include premises, full postcodes, identifiers or drivers.
  const streetGroups=[...streetMap.values()].filter(g=>g.count>=2).map(g=>({
    street:g.street,district:g.district,count:g.count,sites:[...g.sites].sort(),activeDays:g.days.size,latest:g.latest
  })).sort((a,b)=>b.count-a.count||a.street.localeCompare(b.street)||a.district.localeCompare(b.district));
  return {streetGroups,streetMatchedShipments,ambiguousStreets:ambiguousStreets.size,start,end,uniqueShipments:byShipment.size,missingTracking,conflictingShipments:conflicts.size,
    missingPostcode:[...byShipment.values()].filter(r=>!r.postcode).length,matchedEvidence:[...destinations.values()].reduce((n,g)=>n+g.events.length,0),
    rejectedEvidence,ambiguousEvidence:ambiguous.size,conflictingDestinations:uncertainDestinations.length,
    postcodeGroups:convert(postcodes),destinationGroups:convert(destinations)};
}

async function fetchPages(supabase,table,select,scope,configure){
  const allowed=[...new Set((scope.allowedSites||[]).map(station).filter(Boolean))];
  const site=scope.site==="all"?"all":station(scope.site);
  if(!scope.organizationId||!site||(site!=="all"&&allowed.length&&!allowed.includes(site)))throw Error("Invalid workspace or station scope.");
  const out=[],size=500;
  for(let page=0;page<200;page++){
    let q=supabase.from(table).select(select).eq("organization_id",scope.organizationId);
    if(site!=="all")q=q.eq("site",site);else if(allowed.length)q=q.in("site",allowed);
    q=configure?configure(q):q;
    const {data,error}=await q.order("id",{ascending:true}).range(page*size,(page+1)*size-1);
    if(error)throw error;
    out.push(...(data||[]));
    if(!data||data.length<size)return out;
  }
  throw Error("Analysis exceeds the complete-history limit. Choose one station.");
}
export async function fetchConcessionIntelligence(supabase,scope){
  const {start,end}=concessionHistoryWindow(scope);
  const [events,cards,snapshots]=await Promise.all([
    fetchPages(supabase,"feedback_events","id,organization_id,site,feedback_date,postal_code,dnr_concession,tracking_id,driver_id",scope,q=>q.eq("dnr_concession",true).gte("feedback_date",start).lte("feedback_date",end)),
    fetchPages(supabase,"site_scorecards","id,organization_id,site,year,week,week_label,metrics",scope),
    fetchPages(supabase,"concessions_weekly_snapshots","id,organization_id,site,week_label,dnr",scope)
  ]);
  return {events,cards:cards.filter(r=>permitted(r,scope)),snapshots:snapshots.filter(r=>permitted(r,scope))};
}

// Only report the scorecard's own numeric DPMO. Never convert a DPMO into a
// shipment count or add it to detailed feedback evidence.
export function scorecardDnrRows(cards){
  return (cards||[]).map(c=>{
    const v=c.metrics?.dnr_dpmo;
    const raw=typeof v==="object"&&v!==null?v.value:v;
    const number=raw==null||text(raw)===""?NaN:Number(String(raw).replace(/,/g,""));
    return {id:c.id,site:c.site,year:c.year,week:c.week,dpmo:Number.isFinite(number)&&number>=0?number:null};
  }).sort((a,b)=>b.year-a.year||b.week-a.week||a.site.localeCompare(b.site));
}
