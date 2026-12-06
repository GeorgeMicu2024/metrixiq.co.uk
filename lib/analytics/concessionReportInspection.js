import {parseTrustedConcessionsFile} from "../data/concessions.js";
const header=v=>String(v??"").replace(/^\uFEFF/,"").trim().toLowerCase().replace(/\s+/g," ");
export function inspectConcessionReport(rows,filename,site){
 const headers=(rows?.[0]||[]).map(header);
 const find=names=>headers.findIndex(h=>names.includes(h));
 const id=find(["delivery associate id"]),week=find(["week"]),dnr=find(["packages delivered not received (dnr)"]),tracking=find(["tracking number","tracking id","shipment id"]),company=find(["dsp","company short code"]);
 if(id>=0&&week>=0&&dnr>=0&&tracking<0){
  const file=parseTrustedConcessionsFile(filename);
  if(!file||file.site!==site)throw Error("Select the station shown in the original Associates Concessions filename.");
  const byDriver=new Map();let missing=0;
  for(const row of rows.slice(1)){
   if(!row?.some(v=>String(v??"").trim()))continue;
   const driver=String(row[id]??"").trim(),value=String(row[dnr]??"").trim(),expected=file.year+"-"+file.week.slice(1);
   if(String(row[week]??"").trim()!==expected||!driver)throw Error("Report week or driver ID is invalid.");
   if(!value){missing++;continue;}
   if(!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value)))throw Error("Invalid DNR count.");
   if(byDriver.has(driver)&&byDriver.get(driver)!==Number(value))throw Error("Conflicting driver totals in report.");
   byDriver.set(driver,Number(value));
  }
  return {kind:"summary",total:[...byDriver.values()].reduce((s,n)=>s+n,0),drivers:byDriver.size,missing,week:file.year+"-"+file.week,site:file.site};
 }
 if(tracking<0||company<0)throw Error("Choose an original Delivery Concessions detail report or Associates Concessions report.");
 const companies=[...new Set(rows.slice(1).filter(r=>r?.some(v=>String(v??"").trim())).map(r=>String(r[company]??"").trim().toUpperCase()))];
 if(companies.length!==1||!companies[0]||! /^[A-Z0-9-]{1,16}$/.test(companies[0]))throw Error("The detail report must contain exactly one DSP code.");
 const type=find(["concession type","concession reason","concession category","reason"]);
 return {kind:"detail",company:companies[0],requiresDnrConfirmation:type<0};
}
