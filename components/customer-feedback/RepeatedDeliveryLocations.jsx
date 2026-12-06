"use client";
import {useState,useRef,useEffect} from "react";
import {buildRepeatedDeliveryLocations} from "../../lib/analytics/repeatedDeliveryLocations";

export default function RepeatedDeliveryLocations({events,organizationId,site,window,selectedPostcode}){
 const [files,setFiles]=useState([]),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[report,setReport]=useState(null),[limit,setLimit]=useState(20);
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const validSite=/^[A-Z]{3}\d{1,2}$/.test(site||"");
 async function review(){
  if(!validSite||!window||!files.length||!confirmed||busy)return;
  setBusy(true);setError("");setReport(null);setLimit(20);
  try{
   if(files.length>20||files.reduce((n,f)=>n+f.size,0)>30*1024*1024)throw Error("Choose up to 20 exports, with a combined size of at most 30 MB.");
   const XLSX=await import("xlsx"),sheets=[];
   for(const file of files){
    if(!/\.(csv|xlsx)$/i.test(file.name))throw Error("Choose CSV or XLSX Packages exports.");
    const wb=XLSX.read(await file.arrayBuffer(),{type:"array",sheetRows:50002});
    if(wb.SheetNames.length!==1)throw Error("Use a single-sheet Packages export.");
    const sh=wb.Sheets[wb.SheetNames[0]];
    if(sh["!fullref"]&&XLSX.utils.decode_range(sh["!fullref"]).e.r>50000)throw Error("A Packages export exceeds 50,000 rows.");
    sheets.push(XLSX.utils.sheet_to_json(sh,{header:1,raw:false,defval:"",blankrows:false}));
   }
   const result=buildRepeatedDeliveryLocations(events,sheets,{organizationId,site,start:window.start,end:window.end,verifiedStation:confirmed});
   if(mounted.current)setReport(result);
  }catch(e){if(mounted.current)setError(e?.message||"Unable to review locations.");}
  finally{if(mounted.current)setBusy(false);}
 }
 const filtered=report?.locations.filter(r=>!selectedPostcode||r.postcode===selectedPostcode||r.postcode.slice(0,-2)===selectedPostcode)||[];
 return <details className="hm-card" aria-label="Repeated delivery location review">
  <summary style={{fontWeight:700,cursor:"pointer"}}>Customer Abuse Review · Repeated delivery locations</summary>
  <p className="hm-note">A postcode sector is not an individual address. Match saved DNR shipments with authorised Packages exports to find repeated concessions at the same recorded delivery address. Counts are a review signal, not proof of customer wrongdoing.</p>
  {!validSite?<p className="hm-note">Select a single station to review its delivery addresses.</p>:<>
   <label className="hm-field" style={{display:"grid",gap:8}}><span>Packages exports for the selected period</span><input type="file" accept=".csv,.xlsx" multiple disabled={busy} onChange={e=>{setFiles(Array.from(e.target.files||[]));setConfirmed(false);setReport(null);setError("");}}/></label>
   {files.length>0&&<label style={{display:"block",margin:"10px 0"}}><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>{setConfirmed(e.target.checked);setReport(null);}}/> I confirm these exports belong to my authorised DSP and {site}.</label>}
   <button type="button" className="btn primary" disabled={!confirmed||!files.length||busy||!events.length} onClick={review}>{busy?"Matching delivery addresses…":"Find repeated delivery locations"}</button>
   <p className="hm-note">Address matching runs in this browser only. No customer names, addresses or Packages files are saved to the database. Changing station or period clears the review.</p>
   {error&&<p role="alert" className="hm-note">{error}</p>}
   {report&&<>
    <div className="hm-insight-grid" role="status"><div><span>Matched DNR shipments</span><strong>{report.matched} / {report.total}</strong></div><div><span>Repeated addresses</span><strong>{report.locations.length}</strong></div><div><span>Unmatched or excluded</span><strong>{report.unmatched}</strong><small>{report.conflicts} conflicting shipment IDs</small></div></div>
    {selectedPostcode&&<p className="hm-note">Showing results for selected hotspot: {selectedPostcode}. Close the hotspot to see all locations.</p>}
    {!filtered.length?<p className="hm-note">No repeated address matches in this selection. Unmatched reports do not establish that there were no repeat concessions.</p>:<div style={{display:"grid",gap:10,marginTop:12}}>{filtered.slice(0,limit).map((r,i)=><article key={r.address} style={{padding:12,border:"1px solid #d9e1e8",borderRadius:10}}><div style={{display:"flex",justifyContent:"space-between",gap:10}}><strong style={{overflowWrap:"anywhere"}}>{r.address}</strong><strong>{r.count} DNR</strong></div><p className="hm-note">{r.distinctDays} distinct dates · {r.first} – {r.last} · {r.priority}</p></article>)}</div>}
    {filtered.length>limit&&<button className="btn" type="button" onClick={()=>setLimit(n=>n+20)}>Show more locations</button>}
    <button className="btn" type="button" onClick={()=>{setReport(null);setFiles([]);setConfirmed(false);}}>Clear review</button>
   </>}
  </>}
 </details>;
}
