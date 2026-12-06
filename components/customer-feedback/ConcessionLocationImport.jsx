"use client";
import {useEffect,useRef,useState} from "react";
import {parseAmazonDnrWorkbook} from "../../lib/analytics/amazonDnrWorkbook";
import {inspectConcessionReport} from "../../lib/analytics/concessionReportInspection";
import {saveConcessionLocations} from "../../lib/analytics/concessionLocationStore";
import {getSupabaseBrowserClient} from "../../lib/supabase/client";
import {parseDedicatedDnrReport,parsePackagePostcodeEvidence,matchConcessionPostcodes} from "../../lib/analytics/concessionPostcodeMatching";

async function readRows(file,{amazonWorkbook=false}={}){
 if(!file||! /\.(csv|xlsx)$/i.test(file.name)||file.size>5*1024*1024)throw Error("Choose a CSV or XLSX report up to 5 MB.");
 const XLSX=await import("xlsx");
 const workbook=XLSX.read(await file.arrayBuffer(),{type:"array",sheetRows:50002});
 if(amazonWorkbook&&workbook.SheetNames.some(name=>name.trim().toLowerCase()==="dnr concessions")){
   const names=workbook.SheetNames.filter(name=>name.trim().toLowerCase()==="dnr concessions");
   return {dnrSheets:names.map(name=>{
     const sheet=workbook.Sheets[name];
     if(sheet["!fullref"]&&XLSX.utils.decode_range(sheet["!fullref"]).e.r>50000)throw Error("Report exceeds 50,000 rows.");
     return {name,rows:XLSX.utils.sheet_to_json(sheet,{header:1,raw:false,defval:"",blankrows:false})};
   })};
 }
 if(amazonWorkbook&&workbook.SheetNames.some(name=>name.trim().toLowerCase()==="dsc concessions"))throw Error("Upload the Concessions workbook with DNR Concessions, not the DSC subset.");
 if(workbook.SheetNames.length!==1)throw Error("Use a report containing DNR Concessions or a single-sheet detail report.");
 const sheet=workbook.Sheets[workbook.SheetNames[0]];
 if(sheet["!fullref"]&&XLSX.utils.decode_range(sheet["!fullref"]).e.r>50000)throw Error("Report exceeds 50,000 rows.");
 return XLSX.utils.sheet_to_json(sheet,{header:1,raw:false,defval:"",blankrows:false});
}
export default function ConcessionLocationImport({organizationId,siteFilter,allowedSites=[],onPreview,onSaved}){
 const [inspection,setInspection]=useState(null),[reportRows,setReportRows]=useState(null);
 const [packageFile,setPackageFile]=useState(null);
 const [verifiedStation,setVerifiedStation]=useState(false),[verifiedDnrOnly,setVerifiedDnrOnly]=useState(false);
 const [busy,setBusy]=useState(false),[result,setResult]=useState(null),[error,setError]=useState("");
 const [matchedRows,setMatchedRows]=useState([]),[confirmed,setConfirmed]=useState(false),[saving,setSaving]=useState(false),[notice,setNotice]=useState("");
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const validSite=/^[A-Z]{3}\d{1,2}$/.test(siteFilter||"")&&(!allowedSites.length||allowedSites.includes(siteFilter));
 const canUpload=validSite||(siteFilter==="all"&&allowedSites.length>0);
 const importSite=inspection?.kind==="amazon-dnr"?inspection.site:siteFilter;
 const clear=()=>{setResult(null);setError("");setMatchedRows([]);setConfirmed(false);setNotice("");onPreview?.(null);};
 async function chooseReport(file){
  clear();setInspection(null);setReportRows(null);setPackageFile(null);setVerifiedDnrOnly(false);setVerifiedStation(false);
  if(!file||!canUpload)return;
  setBusy(true);
  try{
    const rows=await readRows(file,{amazonWorkbook:true});
    if(rows.dnrSheets){
      const parsed=parseAmazonDnrWorkbook(rows.dnrSheets,{organizationId,site:siteFilter,allowedSites});
      if(!mounted.current)return;
      setInspection({kind:"amazon-dnr",company:parsed.company,site:parsed.site,weeks:parsed.weeks});
      setMatchedRows(parsed.rows);
      setResult({matched:parsed.matched,unmatched:parsed.unmatched,conflicting:parsed.conflicts,duplicates:parsed.duplicates,excluded:parsed.excluded,invalid:parsed.invalid,rows:parsed.rows.length});
      onPreview?.(parsed.rows);
      return;
    }
    if(!validSite)throw Error("For legacy reports, select a station. Original DNR Concessions Excel files detect the station automatically.");
    const report=inspectConcessionReport(rows,file.name,siteFilter);if(!mounted.current)return;setInspection(report);if(report.kind==="detail")setReportRows(rows);
  }
  catch(e){if(mounted.current)setError(e?.message||"Could not recognise report.");}
  finally{if(mounted.current)setBusy(false);}
 }
 async function preview(){
  if(!validSite||inspection?.kind!=="detail"||!reportRows||busy)return;
  clear();setBusy(true);
  try{
   const scope={organizationId,site:siteFilter,company:inspection.company};
   const c=parseDedicatedDnrReport(reportRows,{...scope,verifiedDnrOnly});
   const p=packageFile?parsePackagePostcodeEvidence(await readRows(packageFile),{...scope,verifiedStation}):{rows:[],invalid:0,duplicates:0,conflicts:0};
   const joined=matchConcessionPostcodes(c.rows,p.rows,scope);
   if(!mounted.current)return;
   setResult({matched:joined.matched,unmatched:joined.unmatched,conflicting:joined.conflicting+c.conflicts+p.conflicts,excluded:c.excluded,invalid:c.invalid+p.invalid,duplicates:c.duplicates+p.duplicates,rows:joined.rows.length});
   setMatchedRows(joined.rows);
   onPreview?.(joined.rows);
  }catch(e){if(mounted.current)setError(e?.message||"Could not match the reports.");}
  finally{if(mounted.current)setBusy(false);}
 }
 async function save(){
  if(!canUpload||(!confirmed&&inspection?.kind!=="amazon-dnr")||saving||busy||!result?.matched)return;
  setSaving(true);setError("");setNotice("");
  try{
   const outcome=await saveConcessionLocations(getSupabaseBrowserClient(),matchedRows,{organizationId,site:importSite,allowedSites});
   if(!mounted.current)return;
   setNotice(outcome.saved+" new locations saved · "+outcome.skipped+" existing shipment records skipped. Existing records were not overwritten.");
   if(outcome.error)setError(outcome.error);
   else{setConfirmed(false);setMatchedRows([]);setResult(null);onPreview?.(null);onSaved?.();}
  }catch(e){if(mounted.current)setError(e?.message||"Could not save verified locations.");}
  finally{if(mounted.current)setSaving(false);}
 }
 return <details className="hm-card" aria-label="Concession postcode import" style={{marginTop:12}}>
  <summary className="btn primary" style={{fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:10,minHeight:44,width:"100%",boxSizing:"border-box",listStyle:"none"}}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/></svg><span>Import concessions</span></summary>
  <p className="hm-note">Upload your Amazon concession report. We identify the report type automatically. Only confirmed shipment locations appear on the map.</p>
  {!canUpload?<p className="hm-note">Select one authorised station to import reports.</p>:<fieldset disabled={busy||saving} style={{display:"grid",gap:12,border:0,padding:0,minWidth:0}}>
   <label>Amazon concessions report (CSV/XLSX)<input type="file" accept=".csv,.xlsx" onChange={e=>chooseReport(e.target.files?.[0])}/></label>
   {inspection?.kind==="summary"&&<div className="hm-insight-grid" role="status">
    <div><span>Reported DNR · {inspection.week}</span><strong>{inspection.total}</strong><small>{inspection.site} · {inspection.drivers} driver totals available</small></div>
    <p className="hm-note">This is an Associates Concessions summary. It contains no tracking IDs or postcodes. Use the regular Concessions import for weekly totals; to put concessions on the map, upload a Delivery Concessions detail report instead. This preview does not change saved totals.</p>
   </div>}
   {inspection?.kind==="amazon-dnr"&&<p className="hm-note">DNR Concessions · {inspection.company} · {inspection.site} · {inspection.weeks.join(", ")}. Sector centres are approximate. No Packages report needed.</p>}
   {inspection?.kind==="detail"&&<>
    <p className="hm-note">DSP: {inspection.company} · {siteFilter}</p>
    {inspection.requiresDnrConfirmation&&<label><input type="checkbox" checked={verifiedDnrOnly} onChange={e=>{setVerifiedDnrOnly(e.target.checked);clear();}}/> Confirm this detail report contains only DNR concessions.</label>}
    <label>Packages report (only if postcodes are missing)<input type="file" accept=".csv,.xlsx" onChange={e=>{setPackageFile(e.target.files?.[0]||null);setVerifiedStation(false);clear();}}/></label>
    {packageFile&&<label><input type="checkbox" checked={verifiedStation} onChange={e=>{setVerifiedStation(e.target.checked);clear();}}/> Confirm Packages export belongs to {siteFilter} and {inspection.company}.</label>}
    <button type="button" className="btn primary" disabled={busy||inspection.requiresDnrConfirmation&&!verifiedDnrOnly||Boolean(packageFile&&!verifiedStation)} onClick={preview}>{busy?"Matching…":"Preview matched locations"}</button>
   </>}
  </fieldset>}
  {error&&<p role="alert" className="hm-note">{error}</p>}
  {result&&<div className="hm-insight-grid" role="status">
    <div><span>Matched locations</span><strong>{result.matched}</strong></div><div><span>Missing locations</span><strong>{result.unmatched}</strong></div><div><span>Duplicates / conflicts</span><strong>{result.duplicates} / {result.conflicting}</strong></div><div><span>Excluded / invalid rows</span><strong>{result.excluded} / {result.invalid}</strong></div>
  </div>}
  {result?.matched>0&&<div style={{display:"grid",gap:8,marginTop:12}}>
   {inspection?.kind!=="amazon-dnr"&&<label><input type="checkbox" checked={confirmed} disabled={saving} onChange={e=>setConfirmed(e.target.checked)}/> I have checked that these matched records are authorised, confirmed DNR concessions from this station.</label>}
   <button type="button" className="btn primary" disabled={(!confirmed&&inspection?.kind!=="amazon-dnr")||saving||busy} onClick={save}>{saving?"Saving…":inspection?.kind==="amazon-dnr"?"Import "+result.matched+" locations and show map":"Save verified locations"}</button>
   <p className="hm-note">Click to save authorised DNR locations for {importSite}. Existing tracking IDs are skipped; unmapped shipments are not saved.</p>
  </div>}
  {notice&&<p role="status" className="hm-note">{notice}</p>}
 </details>;
}
