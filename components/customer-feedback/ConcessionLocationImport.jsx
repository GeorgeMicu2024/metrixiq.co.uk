"use client";
import {useEffect,useRef,useState} from "react";
import {parseDedicatedDnrReport,parsePackagePostcodeEvidence,matchConcessionPostcodes} from "../../lib/analytics/concessionPostcodeMatching";

async function readRows(file){
 if(!file||! /\.(csv|xlsx)$/i.test(file.name)||file.size>5*1024*1024)throw Error("Choose a CSV or XLSX report up to 5 MB.");
 const XLSX=await import("xlsx");
 const workbook=XLSX.read(await file.arrayBuffer(),{type:"array",sheetRows:50002});
 if(workbook.SheetNames.length!==1)throw Error("Use a single-sheet detail report, not a grouped summary.");
 const sheet=workbook.Sheets[workbook.SheetNames[0]];
 if(sheet["!fullref"]&&XLSX.utils.decode_range(sheet["!fullref"]).e.r>50000)throw Error("Report exceeds 50,000 rows.");
 return XLSX.utils.sheet_to_json(sheet,{header:1,raw:false,defval:"",blankrows:false});
}
export default function ConcessionLocationImport({organizationId,siteFilter,allowedSites=[],onPreview}){
 const [company,setCompany]=useState("");
 const [dnrFile,setDnrFile]=useState(null),[packageFile,setPackageFile]=useState(null);
 const [verifiedStation,setVerifiedStation]=useState(false),[verifiedDnrOnly,setVerifiedDnrOnly]=useState(false);
 const [busy,setBusy]=useState(false),[result,setResult]=useState(null),[error,setError]=useState("");
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const validSite=/^[A-Z]{3}\d{1,2}$/.test(siteFilter||"")&&(!allowedSites.length||allowedSites.includes(siteFilter));
 const clear=()=>{setResult(null);setError("");onPreview?.(null);};
 async function preview(){
  if(!validSite||!company.trim()||!dnrFile||busy)return;
  clear();setBusy(true);
  try{
   const scope={organizationId,site:siteFilter,company};
   const c=parseDedicatedDnrReport(await readRows(dnrFile),{...scope,verifiedDnrOnly});
   const p=packageFile?parsePackagePostcodeEvidence(await readRows(packageFile),{...scope,verifiedStation}):{rows:[],invalid:0,duplicates:0,conflicts:0};
   const joined=matchConcessionPostcodes(c.rows,p.rows,scope);
   if(!mounted.current)return;
   setResult({matched:joined.matched,unmatched:joined.unmatched,conflicting:joined.conflicting+c.conflicts+p.conflicts,excluded:c.excluded,invalid:c.invalid+p.invalid,duplicates:c.duplicates+p.duplicates,rows:joined.rows.length});
   onPreview?.(joined.rows);
  }catch(e){if(mounted.current)setError(e?.message||"Could not match the reports.");}
  finally{if(mounted.current)setBusy(false);}
 }
 return <details className="hm-card" aria-label="Concession postcode import" style={{marginTop:12}}>
  <summary style={{fontWeight:700,cursor:"pointer"}}>Match concession locations</summary>
  <p className="hm-note">Preview confirmed DNR shipments with their postcodes. No CDF data, full addresses or driver names are saved. This preview does not write to the database or change scorecard totals.</p>
  {!validSite?<p className="hm-note">Select one authorised station to match reports.</p>:<fieldset disabled={busy} style={{display:"grid",gap:12,border:0,padding:0,minWidth:0}}>
   <label className="hm-field"><span>Company / DSP code</span><input value={company} onChange={e=>{setCompany(e.target.value.toUpperCase());clear();}} placeholder="e.g. DCSL" maxLength={12}/></label>
   <label>Delivery Concessions report (CSV/XLSX)<input type="file" accept=".csv,.xlsx" onChange={e=>{setDnrFile(e.target.files?.[0]||null);setVerifiedDnrOnly(false);clear();}}/></label>
   <label><input type="checkbox" checked={verifiedDnrOnly} onChange={e=>{setVerifiedDnrOnly(e.target.checked);clear();}}/> I verified the concession report is DNR-only if it does not contain an explicit concession type.</label>
   <label>Packages report (optional CSV/XLSX)<input type="file" accept=".csv,.xlsx" onChange={e=>{setPackageFile(e.target.files?.[0]||null);setVerifiedStation(false);clear();}}/></label>
   {packageFile&&<label><input type="checkbox" checked={verifiedStation} onChange={e=>{setVerifiedStation(e.target.checked);clear();}}/> I verified the Packages export belongs to {siteFilter} and the stated company.</label>}
   <button type="button" className="btn primary" disabled={busy||!dnrFile||!company.trim()||Boolean(packageFile&&!verifiedStation)} onClick={preview}>{busy?"Matching…":"Preview matched locations"}</button>
  </fieldset>}
  {error&&<p role="alert" className="hm-note">{error}</p>}
  {result&&<div className="hm-insight-grid" role="status">
    <div><span>Matched postcodes</span><strong>{result.matched}</strong></div><div><span>Missing postcodes</span><strong>{result.unmatched}</strong></div><div><span>Duplicates / conflicts</span><strong>{result.duplicates} / {result.conflicting}</strong></div><div><span>Excluded / invalid rows</span><strong>{result.excluded} / {result.invalid}</strong></div>
  </div>}
 </details>;
}
