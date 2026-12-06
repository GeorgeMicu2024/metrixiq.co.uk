import {postcodeLocation} from "./deliveryHeatmap.js";
const norm=v=>String(v??"").trim().toUpperCase();
const h=v=>String(v??"").trim().toLowerCase();
export function parseAmazonDnrWorkbook(sheets,{organizationId,site="all",allowedSites=[]}){
 const matches=sheets.filter(s=>h(s.name)==="dnr concessions");
 if(matches.length!==1)throw Error("Use the original Concessions workbook containing the DNR Concessions sheet. DSC is a subset and is not imported separately.");
 const rows=matches[0].rows||[],headers=(rows[0]||[]).map(h);
 const required=["tracking_id","station","dsp","country","dnr_date","zip_code","year_week"];
 const col=Object.fromEntries(required.map(name=>[name,headers.indexOf(name)]));
 if(required.some(name=>col[name]<0||headers.lastIndexOf(name)!==col[name]))throw Error("DNR worksheet is missing required columns or contains ambiguous headers.");
 if(!organizationId)throw Error("Workspace is required.");
 const stations=[...new Set(rows.slice(1).filter(line=>line?.some(v=>String(v??"").trim())).map(line=>norm(line[col.station])))];
 if(stations.length!==1||! /^[A-Z]{3}\d{1,2}$/.test(stations[0]))throw Error("The report must contain exactly one valid station.");
 const station=stations[0];
 if((norm(site)!=="ALL"&&norm(site)!==station)||(allowedSites.length&&!allowedSites.map(norm).includes(station))||(norm(site)==="ALL"&&!allowedSites.length))throw Error("Report station is outside your authorised selection.");
 site=station;
 if(rows.length>50001)throw Error("Report exceeds the supported row limit.");
 const found=new Map(),conflicts=new Set(),companies=new Set(),weeks=new Set();let missing=0,invalid=0,duplicates=0;
 for(const line of rows.slice(1)){
  if(!line?.some(v=>String(v??"").trim()))continue;
  const get=k=>line[col[k]],tracking=norm(get("tracking_id")),company=norm(get("dsp"));
  if(norm(get("station"))!==site||norm(get("country"))!=="UK"||!company)throw Error("DNR worksheet contains a different station, country or missing DSP.");
  companies.add(company);
  const date=String(get("dnr_date")??"").trim().slice(0,10),week=String(get("year_week")??"").trim();
  if(!/^[A-Z0-9-]{6,80}$/.test(tracking)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date+"T00:00:00Z").toISOString().slice(0,10)!==date||!/^\d{4}-(?:0[1-9]|[1-4]\d|5[0-3])$/.test(week)){invalid++;continue;}
  weeks.add(week);
  const postcode=postcodeLocation(get("zip_code"));
  const row={organization_id:organizationId,site,shipment_id:tracking,event_date:date,concession_type:"DNR",concession_count:1,raw_data:postcode?{postcode}:{}};
  const old=found.get(tracking);
  if(old){duplicates++;if(old.event_date!==date||old.raw_data.postcode!==postcode)conflicts.add(tracking);continue;}
  found.set(tracking,row);
 }
 if(companies.size!==1)throw Error("Report must contain exactly one DSP.");
 const output=[...found].filter(([k])=>!conflicts.has(k)).map(([,r])=>r);
 missing=output.filter(r=>!r.raw_data.postcode).length;
 return {rows:output,site,company:[...companies][0],weeks:[...weeks].sort(),matched:output.length-missing,unmatched:missing,invalid,duplicates,conflicts:conflicts.size,excluded:0};
}
