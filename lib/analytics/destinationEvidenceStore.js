import {fullPostcode} from "./concessionIntelligence.js";

const norm=v=>String(v??"").trim().toUpperCase();
const validReference=v=>/^[A-Z0-9][A-Z0-9_-]{5,95}$/.test(v);
const allowed=(r,scope)=>r.organization_id===scope.organizationId&&/^[A-Z]{3}\d{1,2}$/.test(norm(r.site))&&(scope.site==="all"||norm(r.site)===scope.site)&&(!scope.allowedSites?.length||scope.allowedSites.includes(norm(r.site)));
const shipment=v=>/^[A-Z0-9-]{6,80}$/.test(norm(v))?norm(v):"";

// Only a verified opaque source reference may be persisted. Raw address
// evidence remains local; no name, premise, street, unit or postcode is written.
export function planDestinationEvidenceSave(events,localEvidence,saved,scope,{verified=false}={}){
  if(!verified||!scope.organizationId)throw Error("Verified destination evidence and workspace are required.");
  const byTracking=new Map(),byEvent=new Map(),conflicts=new Set();
  for(const row of events||[]){
    if(!allowed(row,scope)||row.dnr_concession!==true||!row.id)continue;
    const id=shipment(row.tracking_id),pc=fullPostcode(row.postal_code);
    if(!id||!pc)continue;
    const e={id:row.id,tracking:id,site:norm(row.site),postcode:pc,date:row.feedback_date,driver:row.driver_id||""};
    byEvent.set(row.id,e);
    const existing=byTracking.get(id);
    // Multiple stored events for one tracking ID must not select an arbitrary row.
    if(existing&&existing.id!==e.id)conflicts.add(id);
    else byTracking.set(id,e);
  }
  const savedByShipment=new Map();
  for(const row of saved||[]){
    if(!allowed(row,scope))continue;
    const e=byEvent.get(row.feedback_event_id);
    if(!e||e.site!==norm(row.site)||!validReference(norm(row.destination_ref)))continue;
    const old=savedByShipment.get(e.tracking);
    if(old&&old!==norm(row.destination_ref))conflicts.add(e.tracking);
    savedByShipment.set(e.tracking,norm(row.destination_ref));
  }
  const requested=new Map(),bad=new Set(),referencePostcodes=new Map();
  let rejected=0,sessionOnly=0;
  for(const e of localEvidence||[]){
    const id=shipment(e.tracking_id),row=byTracking.get(id),ref=norm(e.destination_id);
    if(!row||conflicts.has(id)||row.site!==norm(e.site)||row.postcode!==fullPostcode(e.postcode)){rejected++;continue;}
    // Structured addresses must not be silently converted into persistent IDs.
    if(!ref){sessionOnly++;if(requested.has(id))bad.add(id);requested.set(id,"");continue;}
    if(!validReference(ref)){rejected++;bad.add(id);continue;}
    if(requested.has(id)&&requested.get(id)!==ref)bad.add(id);
    requested.set(id,ref);
    if(!referencePostcodes.has(ref))referencePostcodes.set(ref,new Set());
    referencePostcodes.get(ref).add(row.postcode);
  }
  for(const [id,ref] of savedByShipment){
    if(!referencePostcodes.has(ref))referencePostcodes.set(ref,new Set());
    referencePostcodes.get(ref).add(byTracking.get(id).postcode);
  }
  const inserts=[];let alreadySaved=0,conflicting=0;
  for(const [id,ref] of requested){
    if(bad.has(id)||conflicts.has(id)||ref&&referencePostcodes.get(ref)?.size>1||savedByShipment.has(id)&&savedByShipment.get(id)!==ref){conflicting++;continue;}
    if(!ref)continue;
    if(savedByShipment.get(id)===ref){alreadySaved++;continue;}
    const row=byTracking.get(id);
    inserts.push({organization_id:scope.organizationId,feedback_event_id:row.id,site:row.site,destination_ref:ref});
  }
  return {inserts,alreadySaved,conflicting,rejected,sessionOnly};
}

export function restoreDestinationEvidence(events,saved,scope,{now=Date.now()}={}){
  const byId=new Map((events||[]).filter(e=>allowed(e,scope)&&e.dnr_concession===true&&e.id).map(e=>[e.id,e]));
  const out=[];
  for(const r of saved||[]){
    if(!allowed(r,scope)||!validReference(norm(r.destination_ref))||!(Date.parse(r.expires_at)>now))continue;
    const e=byId.get(r.feedback_event_id);
    if(!e||norm(e.site)!==norm(r.site)||!shipment(e.tracking_id)||!fullPostcode(e.postal_code))continue;
    out.push({tracking_id:e.tracking_id,site:e.site,postcode:e.postal_code,destination_id:norm(r.destination_ref)});
  }
  return out;
}

export async function fetchSavedDestinationEvidence(supabase,scope){
  if(!scope.organizationId)throw Error("Workspace is required.");
  const site=scope.site==="all"?"all":norm(scope.site);
  const sites=(scope.allowedSites||[]).map(norm);
  if(site!=="all"&&(!/^[A-Z]{3}\d{1,2}$/.test(site)||sites.length&&!sites.includes(site)))throw Error("Station is not authorised.");
  const out=[],size=500;
  for(let page=0;page<200;page++){
    let q=supabase.from("concession_destination_evidence").select("id,organization_id,feedback_event_id,site,destination_ref,expires_at").eq("organization_id",scope.organizationId);
    if(site!=="all")q=q.eq("site",site);else if(sites.length)q=q.in("site",sites);
    const {data,error}=await q.order("id",{ascending:true}).range(page*size,(page+1)*size-1);
    if(error)throw error;
    out.push(...(data||[]).filter(r=>allowed(r,scope)));
    if(!data||data.length<size)return out;
  }
  throw Error("Reference history exceeds the analysis limit.");
}

export async function insertDestinationEvidence(supabase,plan){
  if(!Array.isArray(plan?.inserts)||!plan.inserts.length)return {saved:0,error:""};
  let saved=0;
  for(let i=0;i<plan.inserts.length;i+=100){
    const batch=plan.inserts.slice(i,i+100);
    const {error}=await supabase.from("concession_destination_evidence").insert(batch);
    // Never upsert: existing or concurrently created evidence must be reviewed.
    if(error)return {saved,error:"A batch could not be saved. Reload and review existing references before retrying."};
    saved+=batch.length;
  }
  return {saved,error:""};
}
