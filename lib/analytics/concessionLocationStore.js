import {postcodeLocation,heatmapWindows} from "./deliveryHeatmap.js";
const table="concession_location_records";
function validDate(s){return /^\d{4}-\d{2}-\d{2}$/.test(s||"")&&Number.isFinite(Date.parse(s))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;}
export function prepareLocationRows(rows,{organizationId,site,allowedSites=[]}){
 if(!organizationId||! /^[A-Z]{3}\d{1,2}$/.test(site)||allowedSites.length&&!allowedSites.includes(site))throw Error("Select an authorised station.");
 const map=new Map(),conflicts=new Set();
 for(const r of rows||[]){
  if(r.organization_id!==organizationId||r.site!==site||r.concession_type!=="DNR"||r.concession_count!==1||! /^[A-Z0-9-]{6,80}$/.test(r.shipment_id)||!validDate(r.event_date))throw Error("Invalid or out-of-scope concession record.");
  const postcode=postcodeLocation(r.raw_data?.postcode);if(!postcode)continue;
  const row={organization_id:organizationId,site,shipment_id:r.shipment_id,event_date:r.event_date,postcode};
  const old=map.get(row.shipment_id);
  if(old&&(old.postcode!==row.postcode||old.event_date!==row.event_date))conflicts.add(row.shipment_id);
  else map.set(row.shipment_id,row);
 }
 if(conflicts.size)throw Error("Conflicting shipment locations must be reviewed before saving.");
 return [...map.values()];
}
// Do not overwrite existing evidence. Database uniqueness also prevents
// concurrent imports creating duplicates. Explicitly report skipped rows.
export async function saveConcessionLocations(client,rows,scope){
 const payload=prepareLocationRows(rows,scope);let saved=0,skipped=0;
 for(let i=0;i<payload.length;i+=100){
  const batch=payload.slice(i,i+100);
  const {data,error}=await client.from(table).upsert(batch,{onConflict:"organization_id,shipment_id",ignoreDuplicates:true}).select("id");
  if(error)return {saved,skipped,error:"Save stopped. Some rows may already be saved; retry safely after checking access."};
  const count=(data||[]).length;saved+=count;skipped+=batch.length-count;
 }
 return {saved,skipped,error:""};
}
export async function fetchConcessionLocations(client,scope){
 const site=String(scope.site||"all").toUpperCase(),allowed=(scope.allowedSites||[]).map(s=>s.toUpperCase());
 if(!scope.organizationId||site!=="ALL"&&allowed.length&&!allowed.includes(site))throw Error("Invalid station scope.");
 const w=heatmapWindows(scope.end,scope.weeks,scope.period,scope.customStart),out=[];
 for(let i=0;i<200;i++){
  let q=client.from(table).select("id,organization_id,site,event_date,shipment_id,postcode").eq("organization_id",scope.organizationId).gte("event_date",w.previousStart||w.start).lte("event_date",w.end);
  if(site!=="ALL")q=q.eq("site",site);else if(allowed.length)q=q.in("site",allowed);
  if(scope.signal)q=q.abortSignal(scope.signal);
  const {data,error}=await q.order("event_date").order("id").range(i*500,i*500+499);
  if(error)throw error;
  for(const r of data||[]){
   if(r.organization_id!==scope.organizationId||site!=="ALL"&&r.site!==site||allowed.length&&!allowed.includes(r.site)||!validDate(r.event_date)||!postcodeLocation(r.postcode))continue;
   out.push({id:r.id,organization_id:r.organization_id,site:r.site,feedback_date:r.event_date,tracking_id:r.shipment_id,dnr_concession:true,postal_code:r.postcode});
  }
  if(!data||data.length<500)return out;
 }
 throw Error("Location history exceeds the supported limit.");
}
