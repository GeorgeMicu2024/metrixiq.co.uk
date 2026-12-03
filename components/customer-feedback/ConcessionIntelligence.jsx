"use client";
import {useEffect,useMemo,useState} from "react";
import ConcessionReviewDraft from "./ConcessionReviewDraft";
import {buildConcessionReviewAlerts} from "../../lib/analytics/concessionReviewAlerts";
import {extractDestinationEvidence} from "../../lib/analytics/destinationEvidenceImport";
import {fetchSavedDestinationEvidence,restoreDestinationEvidence,planDestinationEvidenceSave,insertDestinationEvidence} from "../../lib/analytics/destinationEvidenceStore";
import {getSupabaseBrowserClient} from "../../lib/supabase/client";
import {buildConcessionIntelligence,fetchConcessionIntelligence,scorecardDnrRows,CONCESSION_HISTORY_PERIODS} from "../../lib/analytics/concessionIntelligence";

function londonDate(){
  const p=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const val=t=>p.find(v=>v.type===t).value;
  return val("year")+"-"+val("month")+"-"+val("day");
}
const panel={padding:16,marginBottom:12,minWidth:0};
const number=n=>n.toLocaleString("en-GB");
function Groups({title,groups,threshold,description,kind}){
  return <section className="panel" style={panel}>
    <h2>{title}</h2><p style={{fontSize:13}}>{description}</p>
    <div className="table-wrap"><table className="data-table"><thead><tr><th>{kind==="address"?"Destination":"Postcode"}</th><th>DNR shipments</th><th>Known drivers</th><th>Stations</th><th>Review</th></tr></thead><tbody>
      {groups.filter(g=>g.count>=threshold).map(g=><tr key={g.label+"|"+g.postcodes.join(",")}><td><details><summary style={{cursor:"pointer",overflowWrap:"anywhere"}}><b>{g.label}</b></summary><div style={{fontSize:12,marginTop:8}}>{g.events.map(e=><div key={e.tracking}>{e.date} · {e.site} · {e.tracking}</div>)}</div></details></td><td>{g.count}</td><td>{g.driverCount}</td><td>{g.sites.join(", ")}</td><td><span style={{color:"#92400e"}}>Review evidence</span></td></tr>)}
      {!groups.some(g=>g.count>=threshold)&&<tr><td colSpan={5}>No repeated records meet this threshold.</td></tr>}
    </tbody></table></div>
  </section>;
}
export default function ConcessionIntelligence({organizationId,siteFilter="all",allowedSites=[],canReviewConcessions=false,initialEvidence=null}){
  const [end,setEnd]=useState(londonDate),[period,setPeriod]=useState("w12"),[threshold,setThreshold]=useState(2);
  const [data,setData]=useState({key:"",loading:true,error:"",events:[],cards:[],snapshots:[]});
  const [evidence,setEvidence]=useState({key:"",rows:[],name:""}),[verified,setVerified]=useState(false),[fileError,setFileError]=useState("");
  const [fileBusy,setFileBusy]=useState(false);
  const [storage,setStorage]=useState({key:"",loading:true,error:"",rows:[]});
  const [persistConfirmed,setPersistConfirmed]=useState(false),[saving,setSaving]=useState(false),[saveNotice,setSaveNotice]=useState("");
  const [reload,setReload]=useState(0);
  const allowedKey=allowedSites.slice().sort().join(",");
  const scope=useMemo(()=>({organizationId,site:siteFilter==="all"?"all":String(siteFilter).toUpperCase(),allowedSites:allowedKey?allowedKey.split(","):[],end,...(period.startsWith("w")?{weeks:Number(period.slice(1))}:{days:Number(period)})}),[organizationId,siteFilter,allowedKey,end,period]);
  const key=JSON.stringify(scope);
  useEffect(()=>{
    if(initialEvidence&&canReviewConcessions){setEvidence({key,rows:initialEvidence.rows,name:initialEvidence.name,summary:initialEvidence.summary});setVerified(false);setPersistConfirmed(false);}
    // The queue handoff is one-time. A later scope/period change must not reapply it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[initialEvidence,canReviewConcessions]);
  useEffect(()=>{
    let active=true;
    if(!canReviewConcessions||!organizationId||!end)return;
    setData({key,loading:true,error:"",events:[],cards:[],snapshots:[]});
    fetchConcessionIntelligence(getSupabaseBrowserClient(),scope).then(r=>{if(active)setData({key,loading:false,error:"",...r});}).catch(e=>{if(active)setData({key,loading:false,error:e?.message||"Could not load concession records.",events:[],cards:[],snapshots:[]});});
    return()=>{active=false;};
  },[scope,key,canReviewConcessions,organizationId,end]);
  useEffect(()=>{
    let active=true;
    setPersistConfirmed(false);setSaveNotice("");
    if(!canReviewConcessions||!organizationId||!end)return;
    setStorage({key,loading:true,error:"",rows:[]});
    fetchSavedDestinationEvidence(getSupabaseBrowserClient(),scope).then(rows=>{if(active)setStorage({key,loading:false,error:"",rows});}).catch(()=>{if(active)setStorage({key,loading:false,error:"Saved reference history unavailable. Local evidence review remains available.",rows:[]});});
    return()=>{active=false;};
  },[scope,key,canReviewConcessions,organizationId,end,reload]);
  const ready=canReviewConcessions&&data.key===key&&!data.loading&&!data.error;
  const storageReady=storage.key===key&&!storage.loading&&!storage.error;
  const local=verified&&evidence.key===key?evidence.rows:[];
  const saved=useMemo(()=>ready&&storageReady?restoreDestinationEvidence(data.events,storage.rows,scope):[],[ready,storageReady,data,storage,scope]);
  const result=useMemo(()=>ready?buildConcessionIntelligence(data.events,[...saved,...local],scope):null,[ready,data,scope,saved,local]);
  const alerts=useMemo(()=>buildConcessionReviewAlerts(result,{threshold,ready,completeEvidence:storageReady}),[result,threshold,ready,storageReady]);
  const plan=useMemo(()=>ready&&storageReady&&verified&&evidence.key===key?planDestinationEvidenceSave(data.events,evidence.rows,storage.rows,scope,{verified:true}):null,[ready,storageReady,verified,evidence,key,data,storage,scope]);
  async function saveReferences(){
    if(!canReviewConcessions||!persistConfirmed||!plan?.inserts.length||saving||!storageReady)return;
    setSaving(true);setSaveNotice("");
    try{
      const client=getSupabaseBrowserClient();
      const outcome=await insertDestinationEvidence(client,plan);
      try{const rows=await fetchSavedDestinationEvidence(client,scope);setStorage({key,loading:false,error:"",rows});}catch{setStorage({key,loading:false,error:"Saved reference history unavailable. Reload before retrying.",rows:[]});}
      setSaveNotice(outcome.saved+" references saved."+(outcome.error?" "+outcome.error:""));
    }catch{setSaveNotice("Could not save the references. Reload before retrying.");}
    finally{setSaving(false);setPersistConfirmed(false);}
  }
  async function loadFile(file){
    if(!file||!canReviewConcessions)return;
    setFileError("");setVerified(false);setPersistConfirmed(false);setSaveNotice("");setEvidence({key:"",rows:[],name:""});setFileBusy(true);
    try{
      if(!/\.(csv|xlsx)$/i.test(file.name)||file.size>5*1024*1024)throw Error("Choose a CSV or XLSX file up to 5 MB.");
      const XLSX=await import("xlsx");
      const book=XLSX.read(await file.arrayBuffer(),{type:"array"});
      if(book.SheetNames.length>50)throw Error("Evidence workbook must contain at most 50 sheets.");
      const sheets=book.SheetNames.map(name=>({name,rows:XLSX.utils.sheet_to_json(book.Sheets[name],{header:1,defval:"",raw:false,blankrows:false})}));
      const parsed=extractDestinationEvidence(sheets);
      setEvidence({key,rows:parsed.rows,name:file.name,summary:{included:parsed.included.length,skipped:parsed.skipped.length,invalid:parsed.invalid,duplicates:parsed.duplicates}});

    }catch(e){setFileError(e?.message||"Could not read evidence file.");}
    finally{setFileBusy(false);}
  }
  if(!canReviewConcessions)return null;
  const cards=ready?scorecardDnrRows(data.cards):[];
  const scopedEvidence=evidence.key===key?evidence:null;
  return <>
    <section className="panel" style={panel}>
      <div className="page-heading"><div><span className="page-kicker">CUSTOMER EXPERIENCE · EVIDENCE REVIEW</span><h1>Concession Intelligence</h1><p>Historical DNR reports, repeated postcode areas and destination evidence · {siteFilter==="all"?"All permitted stations":siteFilter}</p></div></div>
      <div className="table-tools" style={{display:"flex",gap:12,flexWrap:"wrap"}}>
        <label>Report end <input aria-label="Concession report end" type="date" value={end} max={londonDate()} onChange={e=>{setEnd(e.target.value);setVerified(false);setEvidence({key:"",rows:[],name:""});}}/></label>
        <label>Period <select aria-label="Concession analysis period" value={period} onChange={e=>{setPeriod(e.target.value);setVerified(false);setEvidence({key:"",rows:[],name:""});}}>{CONCESSION_HISTORY_PERIODS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        <label>Review threshold <select aria-label="Repeat concession threshold" value={threshold} onChange={e=>setThreshold(Number(e.target.value))}>{[2,3,5,10].map(n=><option key={n} value={n}>{n}+ shipments</option>)}</select></label>
      </div>
      <p style={{fontSize:12}}>Repeated claims are investigation leads, not findings of fraud or driver fault. Do not refuse deliveries or restrict customers automatically. The selected period covers imported DNR history, not proof of continuous coverage; saved destination references expire after 90 days.</p>
    </section>
    {!end&&<section className="panel" style={panel}>Select a report end date.</section>}
    {end&&(data.key!==key||data.loading)&&<section className="panel" role="status" style={panel}>Loading concession evidence…</section>}
    {data.key===key&&data.error&&<section className="panel" role="alert" style={panel}>{data.error}</section>}
    {result&&<>
      <section className="ops-kpi-strip">
        <div><span>Distinct DNR shipments</span><strong>{number(result.uniqueShipments)}</strong><small>{result.start} to {result.end}</small></div>
        <div><span>Repeated postcode areas</span><strong>{result.postcodeGroups.filter(g=>g.count>=threshold).length}</strong><small>Not individual properties</small></div>
        <div><span>Destination evidence matches</span><strong>{number(result.matchedEvidence)}</strong><small>Saved and verified local evidence</small></div>
        <div><span>Repeated destinations</span><strong>{result.destinationGroups.filter(g=>g.count>=threshold).length}</strong><small>Manual investigation required</small></div>
      </section>
      <section className="panel" style={panel} aria-label="Repeat concession review alerts">
        <div className="panel-head"><div><h2>Smart review alerts</h2><p style={{fontSize:13}}>Review leads within the selected period, ordered by recent shipment count, then total count and latest report. Recent means the last seven days ending on the selected report date. Counts are not fraud probabilities and no automatic action is taken.</p></div></div>
        {alerts.status==="partial"&&<p role="status">Saved destination evidence is not fully available. Review counts may be incomplete.</p>}
        <div className="ops-kpi-strip">
          <div><span>Verified destination review leads</span><strong>{alerts.destinations.length}</strong><small>{alerts.recentDestinationCount} with recent reported concessions</small></div>
          <div><span>Postcode area review leads</span><strong>{alerts.postcodeAreas.length}</strong><small>{alerts.recentPostcodeCount} with recent reported concessions · not individual properties</small></div>
        </div>
        <details style={{marginTop:12}}><summary>Review alert activity</summary>
          <div className="table-wrap"><table className="data-table"><thead><tr><th>Evidence level</th><th>Distinct DNR</th><th>Recent 7 days</th><th>Active report days</th><th>First report</th><th>Latest report</th><th>Stations</th></tr></thead><tbody>
            {[...alerts.destinations,...alerts.postcodeAreas].slice(0,30).map((a,i)=><tr key={i}><td>{a.kind==="destination"?"Verified destination":"Postcode area only"}</td><td>{a.count}</td><td>{a.recent}</td><td>{a.activeDays}</td><td>{a.first}</td><td>{a.latest}</td><td>{a.sites.join(", ")}</td></tr>)}
            {!alerts.destinations.length&&!alerts.postcodeAreas.length&&<tr><td colSpan={7}>No review leads in the available evidence at this threshold.</td></tr>}
          </tbody></table></div>
          <p style={{fontSize:12}}>Showing up to 30 groups across the two separate evidence levels. Ordering is for manual review only. Use the corresponding detailed review tables below for shipment evidence. Alerts are calculated in this view and are not stored, sent externally or used to refuse delivery.</p>
        </details>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:10}}>
          <button className="btn" onClick={()=>document.getElementById("repeat-destination-review")?.scrollIntoView({behavior:"smooth",block:"start"})}>Review verified destinations</button>
          <button className="btn" onClick={()=>document.getElementById("repeat-postcode-review")?.scrollIntoView({behavior:"smooth",block:"start"})}>Review postcode areas</button>
        </div>
      </section>
      <section className="panel" style={panel}><h2>Source coverage</h2><p style={{fontSize:13}}>All imported station scorecards and weekly driver snapshots are read separately from detailed shipment evidence. No DPMO values or weekly totals are added to the shipment count. Weekly snapshots do not establish the property or an unambiguous reporting year.</p><div style={{display:"flex",gap:16,flexWrap:"wrap"}}><b>{number(cards.length)} station scorecards</b><b>{number(data.snapshots.length)} weekly driver snapshot rows</b><b>{number(result.missingPostcode)} DNR shipments without full postcode</b><b>{number(result.conflictingShipments)} conflicting shipment records excluded</b><b>{number(result.missingTracking)} records without usable Tracking ID</b></div>
      <details style={{marginTop:12}}><summary>All imported station scorecards — DNR DPMO</summary><div className="table-wrap"><table className="data-table"><thead><tr><th>Station</th><th>Year / week</th><th>DNR DPMO</th></tr></thead><tbody>{cards.map(c=><tr key={c.id}><td>{c.site}</td><td>{c.year} · W{c.week}</td><td>{c.dpmo===null?"—":number(c.dpmo)}</td></tr>)}{!cards.length&&<tr><td colSpan={3}>No imported scorecards in scope.</td></tr>}</tbody></table></div></details></section>
      <div id="repeat-postcode-review"><Groups kind="postcode" title="Repeat postcode review" groups={result.postcodeGroups} threshold={threshold} description="A full postcode can cover multiple homes and businesses. These are postcode-level clusters only, never a customer or address identification."/></div>
      <section className="panel" style={panel}><h2>Destination evidence import</h2><p style={{fontSize:13}}>Match a legitimately obtained address-level report to existing DNR shipments. The importer recognises explicit detailed report columns such as Tracking ID, Shipment ID, Station, Postcode, Destination Reference, House Number, Street and Flat. Compatible sheets are processed automatically; weekly totals cannot identify a property. Exact matches only; conflicting evidence is excluded.</p>
        <input aria-label="Import destination evidence" type="file" accept=".csv,.xlsx" disabled={fileBusy} onChange={e=>{const f=e.target.files?.[0];e.target.value="";loadFile(f);}}/>
        {fileBusy&&<p role="status">Reading evidence file…</p>}{fileError&&<p role="alert">{fileError}</p>}
        {scopedEvidence&&<><p>{scopedEvidence.name} · {scopedEvidence.rows.length} rows loaded</p>{scopedEvidence.summary&&<p>{scopedEvidence.summary.included} compatible sheets · {scopedEvidence.summary.skipped} skipped sheets · {scopedEvidence.summary.invalid} invalid rows · {scopedEvidence.summary.duplicates} duplicate rows removed</p>}<label style={{display:"flex",alignItems:"start",gap:8}}><input type="checkbox" checked={verified} onChange={e=>{setVerified(e.target.checked);setPersistConfirmed(false);}}/>I have verified the source is authorised for investigation and identifies the complete delivery destination, including the correct flat/unit where applicable.</label><button className="btn" onClick={()=>{setEvidence({key:"",rows:[],name:""});setVerified(false);setPersistConfirmed(false);}}>Clear evidence file</button></>}
        <p style={{fontSize:12}}>The original file and structured addresses remain in this browser session. Only verified opaque destination references linked to DNR evidence can be saved for up to 90 days; no full address is stored or sent to a geocoding service. Expired records are hidden; physical deletion still requires an approved retention process.</p>
        {verified&&scopedEvidence&&<p style={{fontSize:12}}>Unmatched or invalid evidence rows: {result.rejectedEvidence} · ambiguous shipment evidence: {result.ambiguousEvidence} · conflicting destination references: {result.conflictingDestinations}.</p>}
      </section>
      <section className="panel" style={panel}><h2>Saved destination references</h2>
        {storage.key!==key||storage.loading?<p role="status">Loading saved references…</p>:storage.error?<p role="alert">{storage.error}</p>:<p>{saved.length} saved references matched to current shipment evidence.</p>}
        {plan&&<><p>{plan.inserts.length} eligible new references · {plan.alreadySaved} already saved · {plan.conflicting} conflicting · {plan.rejected} rejected · {plan.sessionOnly} session-only address rows</p><label style={{display:"flex",gap:8,alignItems:"start"}}><input type="checkbox" checked={persistConfirmed} disabled={saving||!plan.inserts.length} onChange={e=>setPersistConfirmed(e.target.checked)}/>I confirm these identifiers are opaque stable references from an authorised source, not customer names, addresses or contact details.</label><button className="btn primary" disabled={saving||!persistConfirmed||!plan.inserts.length} onClick={saveReferences}>{saving?"Saving references…":"Save verified references"}</button></>}
        <button className="btn" disabled={saving} onClick={()=>setReload(n=>n+1)}>Reload saved references</button>{saveNotice&&<p role="status">{saveNotice}</p>}
      </section>
      <section className="panel" style={panel} aria-label="Street concession ranking">
        <h2>Street concession ranking</h2>
        <p style={{fontSize:13}}>Reported DNR shipments matched to verified street evidence in this browser session. Street name plus postcode district is a grouping label, not a unique road identifier. No inference from nearby roads, no delivery-volume denominator, and no customer abuse determination.</p>
        <p><b>{number(result.streetMatchedShipments)} matched shipments</b> of {number(result.uniqueShipments)} distinct DNR shipments · {number(result.ambiguousStreets)} conflicting street records excluded.</p>
        <div className="table-wrap"><table className="data-table"><thead><tr><th>Street</th><th>District</th><th>Distinct DNR</th><th>Report days</th><th>Latest report</th><th>Stations</th></tr></thead><tbody>
          {result.streetGroups.filter(g=>g.count>=threshold).slice(0,100).map(g=><tr key={JSON.stringify([g.street,g.district])}><td>{g.street}</td><td>{g.district}</td><td>{g.count}</td><td>{g.activeDays}</td><td>{g.latest}</td><td>{g.sites.join(", ")}</td></tr>)}
          {!result.streetGroups.some(g=>g.count>=threshold)&&<tr><td colSpan={6}>No repeated streets in verified session evidence at this threshold.</td></tr>}
        </tbody></table></div>
        <p style={{fontSize:12}}>Up to 100 groups, ordered by distinct shipments. Saved opaque references and postcode-only reports do not establish a street. No street or house information is persisted by this view.</p>
      </section>
      <div id="repeat-destination-review"><Groups kind="address" title="Repeat destination tracker" groups={result.destinationGroups} threshold={threshold} description="Only exact destination matches from verified evidence. This list is for authorised manual case review and is not a customer abuse determination."/></div>
      <ConcessionReviewDraft key={JSON.stringify([key,verified,scopedEvidence?.name,threshold,result.destinationGroups.map(g=>[g.label,g.events])])} groups={result.destinationGroups.filter(g=>g.count>=threshold)} period={{start:result.start,end:result.end}}/>
    </>}
  </>;
}
