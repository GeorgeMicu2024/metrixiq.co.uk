import {heatmapWindows,postcodeDistrict,postcodeUnit,postcodeLocation,postcodeSector} from "./deliveryHeatmap.js";
const norm=v=>String(v??"").trim().toUpperCase();
const type=v=>norm(v).replace(/[^A-Z0-9]+/g," ").trim();
const dnrTypes=new Set(["DNR","DNR CONCESSIONS","DNR CONCESSION","DELIVERED NOT RECEIVED","DELIVERY NOT RECEIVED"]);

// Only explicitly identified individual concession records. Weekly driver totals
// are a different grain and must never be expanded into invented shipments.
export function normalizeDedicatedConcessions(rows,scope){
  const allowed=new Set((scope.allowedSites||[]).map(norm)),site=norm(scope.site||"all");
  return (rows||[]).flatMap(r=>{
    const station=norm(r.site),tracking=norm(r.shipment_id);
    if(r.organization_id!==scope.organizationId||!station||allowed.size&&!allowed.has(station)||site!=="ALL"&&site!==station)return [];
    if(!dnrTypes.has(type(r.concession_type))||Number(r.concession_count)!==1||!r.id||!r.event_date||!/^[A-Z0-9-]{6,80}$/.test(tracking))return [];
    const locations=[r.postal_code,r.postcode,r.delivery_postcode].map(v=>postcodeLocation(v)||postcodeDistrict(v)).filter(Boolean);
    const districts=new Set(locations.map(postcodeDistrict)),units=new Set(locations.map(postcodeUnit).filter(Boolean));
    const sectors=new Set(locations.map(v=>postcodeSector(v)||postcodeUnit(v)?.slice(0,-2)).filter(Boolean));
    const location=districts.size>1||units.size>1||sectors.size>1?null:[...units][0]||[...sectors][0]||locations[0]||null;
    return [{id:r.id,organization_id:r.organization_id,site:station,feedback_date:r.event_date,tracking_id:tracking,dnr_concession:true,postal_code:location}];
  });
}

export async function fetchDedicatedConcessionEvents(supabase,scope){
  const allowed=[...new Set((scope.allowedSites||[]).map(norm))],site=norm(scope.site||"all");
  if(!scope.organizationId||site!=="ALL"&&allowed.length&&!allowed.includes(site))throw Error("Invalid station scope.");
  const w=heatmapWindows(scope.end,scope.weeks,scope.period,scope.customStart);
  const rows=[];
  for(let page=0;page<200;page++){
    // Read only explicit postcode fields, not entire raw addresses or raw payloads.
    let q=supabase.from("concession_records").select("id,organization_id,site,event_date,shipment_id,concession_type,concession_count,postal_code:raw_data->>postal_code,postcode:raw_data->>postcode,delivery_postcode:raw_data->>delivery_postcode").eq("organization_id",scope.organizationId).gte("event_date",w.previousStart||w.start).lte("event_date",w.end);
    if(site!=="ALL")q=q.eq("site",site);else if(allowed.length)q=q.in("site",allowed);
    if(scope.signal)q=q.abortSignal(scope.signal);
    const {data,error}=await q.order("event_date").order("id").range(page*500,page*500+499);
    if(error)throw error;
    rows.push(...(data||[]));
    if(!data||data.length<500)return normalizeDedicatedConcessions(rows,scope);
  }
  throw Error("Too many individual concession records. Select a shorter period.");
}
