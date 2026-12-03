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

// A routing probe recognises the explicit evidence schema without copying rows.
// Ambiguous or invalid evidence stays in the restricted review path.
export function hasDestinationEvidenceHeaders(sheets){
  return (sheets||[]).some(sheet=>(sheet.rows||[]).slice(0,20).some(row=>findHeader(row||[]).compatible));
}
export async function scanDestinationEvidenceFiles(files,XLSX,{allowedSites=[],maxBytes=5*1024*1024}={}){
  const accepted=[],routed=[],errors=[];
  const allowed=new Set(allowedSites.map(s=>String(s).trim().toUpperCase()));
  for(const file of files||[]){
    if(!/\.(csv|xlsx)$/i.test(file.name)||file.size>maxBytes){accepted.push(file);continue;}
    let sheets,oversized=false;
    try{
      const book=XLSX.read(await file.arrayBuffer(),{type:"array",sheetRows:10022});
      sheets=book.SheetNames.slice(0,50).map(name=>({name,rows:XLSX.utils.sheet_to_json(book.Sheets[name],{header:1,defval:"",raw:false,blankrows:true})}));
      oversized=book.SheetNames.length>50||book.SheetNames.some(name=>{const sheet=book.Sheets[name];return sheet?.['!fullref']&&XLSX.utils.decode_range(sheet['!fullref']).e.r>=10021;});
    }catch{accepted.push(file);continue;}
    if(!hasDestinationEvidenceHeaders(sheets)){accepted.push(file);continue;}
    try{
      if(oversized)throw Error("Evidence workbook exceeds the supported sheet or row limit.");
      const parsed=extractDestinationEvidence(sheets);
      // Mixed unauthorized sheets must not be transferred into the review view.
      if(allowed.size&&parsed.rows.some(row=>!allowed.has(row.site.toUpperCase())))throw Error("Evidence contains stations outside your assigned scope.");
      routed.push({file,name:file.name,rows:parsed.rows,summary:{included:parsed.included.length,skipped:parsed.skipped.length,invalid:parsed.invalid,duplicates:parsed.duplicates}});
    }catch(error){errors.push({file,name:file.name,message:error?.message||"Evidence could not be reviewed."});}
  }
  return {accepted,routed,errors};
}
