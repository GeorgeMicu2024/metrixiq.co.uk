import {fullPostcode} from "./concessionIntelligence.js";

const normalize=value=>String(value??"").replace(/^\uFEFF/,"").trim().toLowerCase().replace(/[_-]+/g," ").replace(/\s+/g," ");
const fields={
  tracking_id:["tracking id","tracking number","shipment id","shipment tracking id","tid","parcel tracking id"],
  site:["site","site code","station","station code","delivery station","delivery station code"],
  postcode:["postcode","postal code","post code","delivery postcode","delivery postal code","destination postcode","destination postal code"],
  destination_id:["destination id","destination reference","delivery destination id","delivery destination reference","property reference"],
  premise:["premise","premises","house number","building number","house name","building name","premise number"],
  street:["street","street name","road name","delivery street"],
  unit:["unit","flat","flat number","unit number","apartment","apartment number"]
};
const lookup=new Map(Object.entries(fields).flatMap(([field,aliases])=>aliases.map(alias=>[alias,field])));
const clean=v=>String(v??"").trim();
function findHeader(row){
  const map={},duplicates=new Set();
  row.forEach((cell,i)=>{const field=lookup.get(normalize(cell));if(!field)return;if(field in map)duplicates.add(field);else map[field]=i;});
  const compatible=["tracking_id","site","postcode"].every(f=>f in map)&&("destination_id" in map||("premise" in map&&"street" in map));
  return {map,duplicates,compatible};
}
// Never infer an address from customer names, generic address lines, a postcode
// alone, or the filename. Only explicit destination evidence headers qualify.
export function extractDestinationEvidence(sheets,{maxRows=10000}={}){
  if(!Array.isArray(sheets)||sheets.length>50)throw Error("Evidence workbook must contain at most 50 sheets.");
  const rows=[],included=[],skipped=[];
  let invalid=0,duplicates=0,processed=0;
  const seen=new Set();
  for(const sheet of sheets){
    const source=Array.isArray(sheet.rows)?sheet.rows:[];
    let header=null,index=-1;
    for(let i=0;i<Math.min(20,source.length);i++){
      const match=findHeader(source[i]||[]);
      if(match.compatible){if(match.duplicates.size)throw Error("Ambiguous evidence columns in sheet: "+sheet.name);header=match.map;index=i;break;}
    }
    if(!header){skipped.push(String(sheet.name));continue;}
    included.push(String(sheet.name));
    for(const line of source.slice(index+1)){
      if(!line?.some(v=>clean(v)))continue;
      if(++processed>maxRows)throw Error("Evidence file exceeds "+maxRows+" data rows.");
      const r=Object.fromEntries(Object.keys(fields).map(field=>[field,clean(line[header[field]])]));
      if(!/^[A-Z0-9-]{6,80}$/i.test(r.tracking_id)||!/^[A-Z]{3}\d{1,2}$/i.test(r.site)||!fullPostcode(r.postcode)||!(r.destination_id||r.premise&&r.street)){invalid++;continue;}
      const key=JSON.stringify(Object.values(r).map(v=>v.trim().toUpperCase()));
      if(seen.has(key)){duplicates++;continue;}
      seen.add(key);rows.push(r);
    }
  }
  if(!included.length)throw Error("No compatible destination evidence sheet. Required: Tracking ID, Station, Postcode and Destination ID or House Number and Street. Weekly totals alone cannot identify a destination.");
  if(!rows.length)throw Error("No usable destination evidence rows were found.");
  return {rows,included,skipped,invalid,duplicates};
}
