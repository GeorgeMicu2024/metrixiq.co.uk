import {postcodeUnit} from "./deliveryHeatmap.js";
const norm=v=>String(v??"").trim().toUpperCase();
const header=v=>String(v??"").replace(/^\uFEFF/,"").trim().toLowerCase().replace(/[_-]+/g," ").replace(/\s+/g," ");
const id=v=>/^[A-Z0-9-]{6,80}$/.test(norm(v))?norm(v):null;
const siteCode=v=>/^[A-Z]{3}\d{1,2}$/.test(norm(v))?norm(v):null;
const date=v=>{const s=String(v??"").trim().slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s?s:null;};
const dnr=v=>["DNR","DNR CONCESSION","DNR CONCESSIONS","DELIVERED NOT RECEIVED","DELIVERY NOT RECEIVED","DELIVERED BUT NOT RECEIVED"].includes(norm(v).replace(/[^A-Z0-9]+/g," ").trim());
function columns(rows,required){
 const headers=(rows?.[0]||[]).map(header);
 if(new Set(headers.filter(Boolean)).size!==headers.filter(Boolean).length)throw Error("Duplicate report headers.");
 const out={};for(const [field,aliases] of Object.entries(required)){const found=aliases.map(a=>headers.indexOf(a)).filter(i=>i>=0);if(found.length!==1)throw Error("Missing or ambiguous column: "+field);out[field]=found[0];}return out;
}
function explicitPostcode(value){
 const hits=[...String(value??"").matchAll(/(?<![A-Z0-9])(?:GIR\s*0AA|[A-Z]{1,2}\d[\dA-Z]?\s*\d[A-Z]{2})(?![A-Z0-9])/gi)].map(m=>postcodeUnit(m[0])).filter(Boolean);
 const unique=[...new Set(hits)];return unique.length===1?unique[0]:null;
}
// Packages reports have no station column: require an explicitly verified
// station and company. Never turn package status or reason into a concession.
export function parsePackagePostcodeEvidence(rows,{site,company,verifiedStation=false,maxRows=50000}={}){
 const station=siteCode(site),dsp=norm(company);
 if(!station||!dsp||!verifiedStation)throw Error("Confirm the package report station and company first.");
 if(!Array.isArray(rows)||rows.length>maxRows+1)throw Error("Package report exceeds row limit.");
 const c=columns(rows,{tracking:["scannable id","tracking id","tracking number"],company:["company short code","dsp"],address:["address","delivery address"]});
 const evidence=[],seen=new Map(),conflicts=new Set();let invalid=0,duplicates=0;
 for(const row of rows.slice(1)){
  if(!row?.some(v=>String(v??"").trim()))continue;
  if(norm(row[c.company])!==dsp)throw Error("Package report contains another company.");
  const tracking=id(row[c.tracking]),postcode=explicitPostcode(row[c.address]);
  if(!tracking||!postcode){invalid++;continue;}
  if(seen.has(tracking)){duplicates++;if(seen.get(tracking)!==postcode)conflicts.add(tracking);continue;}
  seen.set(tracking,postcode);
 }
 for(const [tracking,postcode] of seen)if(!conflicts.has(tracking))evidence.push({tracking_id:tracking,site:station,company:dsp,postcode});
 return {rows:evidence,invalid,duplicates,conflicts:conflicts.size};
}
// Explicit DNR classification is mandatory unless a reviewer confirms that
// the original source is a DNR-only report. Do not infer DNR from generic concessions.
export function parseDedicatedDnrReport(rows,{organizationId,site,company,verifiedDnrOnly=false,maxRows=50000}={}){
 const station=siteCode(site),dsp=norm(company);
 if(!organizationId||!station||!dsp)throw Error("Workspace, station and company are required.");
 if(!Array.isArray(rows)||rows.length>maxRows+1)throw Error("Concession report exceeds row limit.");
 const c=columns(rows,{tracking:["tracking number","tracking id","shipment id"],site:["service area","station","site"],company:["dsp","company short code"],date:["concession date"]});
 const headers=rows[0].map(header),typeIndex=headers.findIndex(h=>["concession type","concession reason","concession category","reason"].includes(h));
 if(typeIndex<0&&!verifiedDnrOnly)throw Error("DNR classification is not present. Verify the report is DNR-only before importing.");
 const postcodeIndex=headers.findIndex(h=>["postcode","postal code","delivery postcode","destination postcode"].includes(h));
 const out=[],byId=new Map(),conflicts=new Set();let invalid=0,excluded=0,duplicates=0;
 for(const row of rows.slice(1)){
  if(!row?.some(v=>String(v??"").trim()))continue;
  if(norm(row[c.site])!==station||norm(row[c.company])!==dsp)throw Error("Concession report contains another site or company.");
  if(typeIndex>=0&&!dnr(row[typeIndex])){excluded++;continue;}
  const tracking=id(row[c.tracking]),eventDate=date(row[c.date]);
  if(!tracking||!eventDate){invalid++;continue;}
  const postcode=postcodeIndex<0?null:postcodeUnit(row[postcodeIndex]);
  const old=byId.get(tracking);
  if(old){duplicates++;if(old.event_date!==eventDate||old.postcode&&postcode&&old.postcode!==postcode)conflicts.add(tracking);else if(!old.postcode&&postcode)old.postcode=postcode;continue;}
  byId.set(tracking,{organization_id:organizationId,site:station,company:dsp,shipment_id:tracking,event_date:eventDate,concession_type:"DNR",concession_count:1,postcode});
 }
 for(const [tracking,row] of byId)if(!conflicts.has(tracking))out.push(row);
 return {rows:out,invalid,excluded,duplicates,conflicts:conflicts.size};
}
export function matchConcessionPostcodes(concessions,packages,{organizationId,site,company}={}){
 const station=siteCode(site),dsp=norm(company);if(!organizationId||!station||!dsp)throw Error("Workspace, station and company are required.");
 const evidence=new Map(),bad=new Set();
 for(const p of packages||[]){
  if(p.site!==station||p.company!==dsp)continue;
  const tracking=id(p.tracking_id),pc=postcodeUnit(p.postcode);if(!tracking||!pc)continue;
  if(evidence.has(tracking)&&evidence.get(tracking)!==pc)bad.add(tracking);
  else evidence.set(tracking,pc);
 }
 const out=[],seen=new Set();let matched=0,unmatched=0,conflicting=0,ignored=0;
 const grouped=new Map(),conflictingConcessions=new Set();
 for(const r of concessions||[]){
  const tracking=id(r.shipment_id);
  if(r.organization_id!==organizationId||r.site!==station||r.company!==dsp||!dnr(r.concession_type)||r.concession_count!==1||!tracking||!date(r.event_date)){ignored++;continue;}
  const old=grouped.get(tracking),pc=postcodeUnit(r.postcode);
  if(old&&(old.event_date!==r.event_date||old.postcode&&pc&&old.postcode!==pc)){conflictingConcessions.add(tracking);continue;}
  if(!old||!old.postcode&&pc)grouped.set(tracking,{...r,postcode:pc});
 }
 for(const [tracking,r] of grouped){
  const pc=postcodeUnit(r.postcode),match=evidence.get(tracking);
  if(conflictingConcessions.has(tracking)||bad.has(tracking)||pc&&match&&pc!==match){conflicting++;continue;}
  const postcode=pc||match||null;
  if(postcode)matched++;else unmatched++;
  out.push({organization_id:organizationId,site:station,shipment_id:tracking,event_date:r.event_date,concession_type:"DNR",concession_count:1,raw_data:postcode?{postcode}:{}});
 }
 return {rows:out,matched,unmatched,conflicting,ignored};
}
