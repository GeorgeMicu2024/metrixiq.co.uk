import {postcodeUnit,postcodeSector,postcodeLocation} from "./deliveryHeatmap.js";
const norm=v=>String(v??"").trim().toUpperCase();
const header=v=>String(v??"").replace(/^\uFEFF/,"").trim().toLowerCase().replace(/[_-]+/g," ").replace(/\s+/g," ");
const tracking=v=>/^[A-Z0-9-]{6,80}$/.test(norm(v))?norm(v):null;
function addressReference(value){
 const text=norm(value).normalize("NFKC").replace(/[\r\n,;]+/g," ").replace(/\s+/g," ");
 if(!text||text.length>400)return null;
 const hits=[...text.matchAll(/(?<![A-Z0-9])(?:GIR\s*0AA|[A-Z]{1,2}\d[\dA-Z]?\s*\d[A-Z]{2})(?![A-Z0-9])/g)].map(m=>({pc:postcodeUnit(m[0]),index:m.index,len:m[0].length}));
 if(hits.length!==1||!hits[0].pc)return null;
 const {pc,index,len}=hits[0];
 const premise=(text.slice(0,index)+" "+text.slice(index+len)).trim().replace(/\s+/g," ");
 // Conservative: only group address strings containing a numbered premise
 // and another address token. No fuzzy matching or postcode-only grouping.
 if(!/(?:^|\s)\d+[A-Z]?(?:-\d+[A-Z]?)?(?:\s|$)/.test(premise)||premise.split(" ").length<3)return null;
 return {address:premise+", "+pc,postcode:pc};
}
export function buildRepeatedDeliveryLocations(events,packageSheets,{organizationId,site,start,end,verifiedStation=false}={}){
 if(!organizationId||! /^[A-Z]{3}\d{1,2}$/.test(site||"")||!verifiedStation)throw Error("Confirm the Packages exports belong to the selected station and company.");
 if(!start||!end||start>end)throw Error("Select a valid date range.");
 const concessions=new Map(),badConcessions=new Set();
 for(const e of events||[]){
  const id=tracking(e.tracking_id),pc=postcodeLocation(e.postal_code),date=String(e.feedback_date??"");
  if(!id||!pc||e.organization_id!==organizationId||e.site!==site||e.dnr_concession!==true||date<start||date>end)continue;
  const old=concessions.get(id);
  if(old&&(old.postcode!==pc||old.date!==date))badConcessions.add(id);
  else concessions.set(id,{postcode:pc,date});
 }
 for(const id of badConcessions)concessions.delete(id);
 const companies=new Set(),matched=new Map(),conflicts=new Set();let rowsSeen=0,invalid=0;
 for(const rows of packageSheets||[]){
  if(!Array.isArray(rows)||rows.length>50001)throw Error("A Packages export exceeds 50,000 rows.");
  const headers=(rows[0]||[]).map(header);
  const col=aliases=>{const found=headers.map((h,i)=>aliases.includes(h)?i:-1).filter(i=>i>=0);if(found.length!==1)throw Error("Missing or ambiguous Packages export column: "+aliases[0]);return found[0];};
  const idCol=col(["scannable id","tracking id","tracking number"]),companyCol=col(["company short code","dsp"]),addressCol=col(["address","delivery address"]);
  for(const row of rows.slice(1)){
   if(!row?.some(v=>String(v??"").trim()))continue;
   if(++rowsSeen>200000)throw Error("Combined Packages exports exceed 200,000 rows.");
   const company=norm(row[companyCol]);if(!company)throw Error("Missing DSP code in Packages export.");companies.add(company);
   const id=tracking(row[idCol]),dnr=concessions.get(id);if(!dnr)continue;
   const address=addressReference(row[addressCol]);
   if(!address){invalid++;continue;}
   const saved=dnr.postcode,sector=postcodeSector(saved);
   if(sector?address.postcode.slice(0,-2)!==sector:address.postcode!==saved){conflicts.add(id);continue;}
   const old=matched.get(id);
   if(old&&old.address!==address.address)conflicts.add(id);
   else matched.set(id,{...address,date:dnr.date});
  }
 }
 if(companies.size!==1)throw Error("Use Packages exports belonging to exactly one DSP.");
 for(const id of conflicts)matched.delete(id);
 const groups=new Map();
 for(const entry of matched.values()){
  if(!groups.has(entry.address))groups.set(entry.address,{address:entry.address,postcode:entry.postcode,count:0,dates:new Set()});
  const g=groups.get(entry.address);g.count++;g.dates.add(entry.date);
 }
 const locations=[...groups.values()].filter(g=>g.count>=2).map(g=>{const dates=[...g.dates].sort();return {address:g.address,postcode:g.postcode,count:g.count,distinctDays:dates.length,first:dates[0],last:dates.at(-1),priority:g.count>=5?"High priority":g.count>=3?"Review":"Monitor"};}).sort((a,b)=>b.count-a.count||b.distinctDays-a.distinctDays||a.address.localeCompare(b.address));
 return {locations,matched:matched.size,total:concessions.size,unmatched:concessions.size-matched.size,conflicts:conflicts.size,invalid,company:[...companies][0]};
}
