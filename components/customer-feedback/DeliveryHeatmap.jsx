"use client";
import {useEffect,useMemo,useState} from "react";
import PostcodeLocationMap from "./PostcodeLocationMap";
import ConcessionAreaRanking from "./ConcessionAreaRanking";
import {fetchWeeklyConcessionCoverage} from "../../lib/analytics/weeklyConcessionCoverage";
import {formatNumber as num} from "./heatScale";
import {getSupabaseBrowserClient} from "../../lib/supabase/client";
import {buildDeliveryHeatmap,fetchDeliveryHeatmapEvents,heatmapWindows,HEATMAP_PERIODS} from "../../lib/analytics/deliveryHeatmap";
import {fetchDedicatedConcessionEvents} from "../../lib/analytics/dedicatedConcessionEvents";

// Locale output varies on Safari. Build a date-input-safe ISO value from parts.
const today=()=>{
  const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const get=type=>parts.find(p=>p.type===type).value;
  return get("year")+"-"+get("month")+"-"+get("day");
};
const prettyDate=iso=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(iso||"")))return iso;
  return new Date(iso+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
};

export default function DeliveryHeatmap({organizationId,siteFilter="all",allowedSites=[],canReviewConcessions=false}){
  const [end,setEnd]=useState(today);
  const [periodSelection,setPeriod]=useState("4");
  const [customStart,setCustomStart]=useState(today);
  const weeks=Number(periodSelection)||4;
  const period=Number(periodSelection)?undefined:periodSelection;
  const metric="dnr";
  const [search,setSearch]=useState("");
  const [retry,setRetry]=useState(0);
  const [selectedPostcode,setSelectedPostcode]=useState("");
  const [referenceKey,setReferenceKey]=useState("");
  const detailed=Boolean(canReviewConcessions);
  // Do not carry a postcode search or selected hotspot into a different station.
  useEffect(()=>{setSearch("");setSelectedPostcode("");},[organizationId,siteFilter]);
  const [state,setState]=useState({key:"",loading:true,error:"",rows:[]});
  const scopeKey=allowedSites.slice().sort().join(",");
  const key=JSON.stringify([organizationId,siteFilter,scopeKey,end,weeks,period,customStart,metric,retry]);
  // CDF is an explicitly selected, temporary geographic reference only. Never merge its counts with scorecard totals.
  const referenceMode=detailed&&referenceKey===key;
  const [reference,setReference]=useState({key:"",loading:false,error:"",rows:[]});
  const window=useMemo(()=>{try{return heatmapWindows(end,weeks,period,customStart);}catch{return null;}},[end,weeks,period,customStart]);
  useEffect(()=>{
    if(!window||!organizationId)return;
    let active=true;
    const controller=new AbortController();
    setState({key,loading:true,error:"",rows:[]});
    const timeout=setTimeout(()=>{
      if(!active)return;
      active=false;
      controller.abort();
      setState({key,loading:false,error:"Concessions took too long. Retry or select a shorter period or one station.",rows:[]});
    },15000);
    fetchDedicatedConcessionEvents(getSupabaseBrowserClient(),{organizationId,site:siteFilter,allowedSites:scopeKey?scopeKey.split(","):[],end,weeks,period,customStart,metric,signal:controller.signal})
      .then(rows=>{if(active)setState({key,loading:false,error:"",rows});})
      .catch(error=>{if(active)setState({key,loading:false,error:error?.message||"Concessions could not be loaded.",rows:[]});})
      .finally(()=>clearTimeout(timeout));
    return()=>{active=false;clearTimeout(timeout);controller.abort();};
  },[organizationId,siteFilter,scopeKey,end,weeks,period,customStart,key,window,metric]);
  useEffect(()=>{
    if(!referenceMode||!window||!organizationId)return;
    let active=true;
    const controller=new AbortController();
    setReference({key,loading:true,error:"",rows:[]});
    const timeout=setTimeout(()=>{if(active){active=false;controller.abort();setReference({key,loading:false,error:"Reference locations timed out.",rows:[]});}},15000);
    fetchDeliveryHeatmapEvents(getSupabaseBrowserClient(),{organizationId,site:siteFilter,allowedSites:scopeKey?scopeKey.split(","):[],end,weeks,period,customStart,metric,signal:controller.signal})
      .then(rows=>{if(active)setReference({key,loading:false,error:"",rows});})
      .catch(()=>{if(active)setReference({key,loading:false,error:"Reference locations are unavailable.",rows:[]});})
      .finally(()=>clearTimeout(timeout));
    return()=>{active=false;clearTimeout(timeout);controller.abort();};
  },[referenceMode,key,window,organizationId,siteFilter,scopeKey,end,weeks,period,customStart,metric]);
  const [coverage,setCoverage]=useState({key:"",loading:true,data:null,error:""});
  useEffect(()=>{
    if(!window||!organizationId)return;
    let active=true;
    const controller=new AbortController();
    setCoverage({key,loading:true,data:null,error:""});
    const timeout=setTimeout(()=>{if(active){active=false;controller.abort();setCoverage({key,loading:false,data:null,error:"Weekly reports took too long to load."});}},15000);
    fetchWeeklyConcessionCoverage(getSupabaseBrowserClient(),{organizationId,site:siteFilter,allowedSites:scopeKey?scopeKey.split(","):[],start:window.start,end:window.end,includeSupplemental:detailed,signal:controller.signal})
      .then(data=>{if(active)setCoverage({key,loading:false,data,error:""});})
      .catch(error=>{if(active)setCoverage({key,loading:false,data:null,error:"Weekly report coverage is unavailable."});})
      .finally(()=>clearTimeout(timeout));
    return()=>{active=false;clearTimeout(timeout);controller.abort();};
  },[key,window,organizationId,siteFilter,scopeKey,detailed]);
  const result=useMemo(()=>state.key===key&&!state.loading&&!state.error&&window?buildDeliveryHeatmap(state.rows,{organizationId,site:siteFilter,allowedSites:scopeKey?scopeKey.split(","):[],end,weeks,period,customStart,metric,includePostcodes:detailed}):null,[state,key,window,organizationId,siteFilter,scopeKey,end,weeks,period,customStart,metric,detailed]);
  const referenceResult=useMemo(()=>referenceMode&&reference.key===key&&!reference.loading&&!reference.error&&window?buildDeliveryHeatmap(reference.rows,{organizationId,site:siteFilter,allowedSites:scopeKey?scopeKey.split(","):[],end,weeks,period,customStart,metric,includePostcodes:true}):null,[referenceMode,reference,key,window,organizationId,siteFilter,scopeKey,end,weeks,period,customStart,metric]);
  const mapResult=referenceMode?referenceResult:result;
  const term=search.trim().toUpperCase().replace(/\s/g,"");
  const postcodes=useMemo(()=>(mapResult?.postcodeUnits||[]).filter(p=>!term||p.postcode.replace(/\s/g,"").includes(term)),[mapResult,term]);
  const site=siteFilter==="all"?"All permitted stations":siteFilter;
  const windowText=window?(period==="all"?"All available history":prettyDate(window.start))+" – "+prettyDate(window.end):"";
  const loading=window&&(state.key!==key||state.loading);
  const selectedTotal=postcodes.reduce((n,p)=>n+p.current,0);
  function saveCsv(){
    if(!mapResult)return;
    const cell=v=>{const s=String(v??"");return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const lines=[["District","Current","Previous","Change"],...mapResult.districts.map(d=>[d.district,d.current,period==="all"?"":d.previous,period==="all"?"":d.change])];
    const blob=new Blob(["\ufeff"+lines.map(l=>l.map(cell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download=(referenceMode?"MetrixIQ-CDF-Reference-":"MetrixIQ-Concessions-")+siteFilter+"-"+end+".csv";
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  return <div className="hm-page hm-single">
    <header className="hm-header">
      <div><span className="page-kicker">CUSTOMER EXPERIENCE</span><h1>Concessions Heatmap</h1><p>{site} · {windowText}</p></div>
      <button className="btn hm-export-summary" onClick={saveCsv} disabled={!mapResult?.districts.length}>{referenceMode?"Export CDF reference areas":"Export district totals"}</button>
    </header>
    <section className="hm-toolbar" aria-label="Heatmap filters">
      <label className="hm-field"><span>Period</span><select aria-label="Heatmap period" value={periodSelection} onChange={e=>{setPeriod(e.target.value);setSelectedPostcode("");}}>{HEATMAP_PERIODS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      {period==="custom"&&<label className="hm-field"><span>From</span><input aria-label="Heatmap report start" type="date" max={end} value={customStart} onChange={e=>setCustomStart(e.target.value)}/></label>}
      <label className="hm-field"><span>To</span><input aria-label="Heatmap report end" type="date" max={today()} value={end} onChange={e=>setEnd(e.target.value)}/></label>
      {detailed&&<label className="hm-search"><span aria-hidden="true">⌕</span><input aria-label="Find postcode district" placeholder="Search postcode or district…" value={search} onChange={e=>{setSearch(e.target.value);setSelectedPostcode("");}}/>{search&&<button type="button" aria-label="Clear search" onClick={()=>setSearch("")}>×</button>}</label>}
    </section>
    {!window&&<p className="hm-inline-alert" role="alert">Select a valid date range.</p>}
    {loading&&<div className="hm-skeleton hm-skeleton-map" role="status">Loading concessions…</div>}
    {state.key===key&&state.error&&<section className="hm-card hm-error" role="alert"><b>We could not load concessions.</b><p>{state.error}</p><button className="btn primary" onClick={()=>setRetry(n=>n+1)}>Retry</button></section>}
    {result&&<section className="hm-card hm-map-card" aria-label="Concessions overview">
      <div className="hm-map-head">
        <div><h2>{detailed?"Street-level concessions":"Concession totals"}</h2><p>{referenceMode?"CDF geographic reference (separate source)":"Dedicated concession reports"} · {windowText}</p></div>
        <div className="hm-total"><strong>{mapResult?num(mapResult.current):"—"}</strong><span>{referenceMode?"CDF reference events":"Individual DNR events"}</span></div>
      </div>
      {detailed&&result.unitMappedCurrent===0&&<div className="hm-location-source" role="status"><p className="hm-note">Scorecard totals are available, but the individual reports contain no saved postcodes for this period. You can temporarily view the previously available CDF map as a separate reference. It does not change your scorecard totals.</p><button type="button" className="btn" aria-pressed={referenceMode} onClick={()=>{setReferenceKey(referenceMode?"":key);setSelectedPostcode("");setSearch("");}}>{referenceMode?"Return to scorecard-only locations":"Show previous location map (CDF reference)"}</button></div>}
      {referenceMode&&<p className="hm-note">Reference view only. These locations are not verified as members of the scorecard concession total; do not add the two counts.</p>}
      {referenceMode&&(reference.key!==key||reference.loading)&&<div className="hm-skeleton hm-skeleton-map" role="status">Loading separate reference map…</div>}
      {referenceMode&&reference.key===key&&reference.error&&<p role="alert" className="hm-note">{reference.error}</p>}
      {detailed?(mapResult&&<PostcodeLocationMap key={key+"|"+referenceMode} units={postcodes} selected={selectedPostcode} onSelect={setSelectedPostcode} filtered={Boolean(term)} totalConcessions={mapResult.current} />):
        <div className="hm-empty" role="status">Street-level postcode locations require concession review permission. You can still export authorised district totals.</div>}
      {detailed&&mapResult&&term&&<p className="hm-note">{num(selectedTotal)} concessions match this postcode search.</p>}
      {mapResult&&<details className="hm-map-source"><summary>Data coverage &amp; sources</summary>
        <p>Identifiable duplicate shipments counted once; conflicting shipment groups excluded: {num(mapResult.conflictingShipments)}. Only authorised stations and the selected period are included.</p>
        <p>{num(mapResult.unmappedCurrent)} events lack a valid district code. {detailed&&<>{num(mapResult.current-mapResult.unitMappedCurrent)} events lack a complete postcode. Additional coordinate lookups may be unresolved.</>} Weekly totals without location cannot be placed on a street. Counts are not failure rates or evidence of driver/customer fault.</p>
        <p>Street points are approximate postcode references, not exact delivery addresses. Contains OS data © Crown copyright and database right 2026; Royal Mail and National Statistics copyright and database right 2026. <a href="/geo/codepoint/licence.txt" target="_blank" rel="noreferrer">Reference licence</a>.</p>
      </details>}
    </section>}
    {window&&<section className="hm-card" aria-label="Weekly concession report coverage" style={{marginBottom:12}}>
      <div className="hm-card-head"><div><h2>Scorecard concessions</h2><p>Dedicated concession reports · Complete report weeks within selected dates</p></div></div>
      {(coverage.key!==key||coverage.loading)?<p role="status" className="hm-note">Loading weekly concession reports…</p>:coverage.error?<p role="alert" className="hm-note">{coverage.error}</p>:coverage.data&&<>
        <div className="hm-insight-grid">
          <div><span>Total reported concessions</span><strong data-testid="weekly-concession-total">{num(coverage.data.total)}</strong><small>{num(coverage.data.reportCount)} station-week reports</small></div>
          <div><span>Individual DNR events</span><strong>{result?num(result.current):"—"}</strong><small>Individual concession reports</small></div>
          <div><span>Full postcode available</span><strong>{result&&detailed?num(result.unitMappedCurrent):"—"}</strong><small>Eligible for location lookup</small></div>
        </div>
        {coverage.data.sites.length>0&&<details><summary>Weekly totals by site</summary><div className="hm-ranking-list">{coverage.data.sites.map(row=><div className="hm-ranking-row hm-ranking-area" key={row.site}><b>{row.site}</b><div/><strong>{num(row.count)}</strong></div>)}</div></details>}
        <p className="hm-note">Weekly reports are the source of the total. Individual concession records are location evidence only and are never added to that total. Driver-only reports have no destination postcode.</p>
        {coverage.data.partialReports>0&&<p className="hm-note">{num(coverage.data.partialReports)} overlapping partial-week reports excluded; select complete Monday–Sunday weeks to include them.</p>}
        {coverage.data.unverifiedReports>0&&<p className="hm-note">{num(coverage.data.unverifiedReports)} report groups have no verified year/week source and are excluded from this total.</p>}
        {coverage.data.supplementalUnavailable&&<p className="hm-note">Supplemental DZM1 report is unavailable; weekly total may be incomplete.</p>}
        {!coverage.data.reportCount&&<p className="hm-note">No verified complete-week reports for these dates and stations.</p>}
      </>}
    </section>}
    {mapResult&&<ConcessionAreaRanking key={JSON.stringify([organizationId,siteFilter,scopeKey,periodSelection,end,customStart,referenceMode])} result={mapResult} site={site+(referenceMode?" · CDF reference only":"")} canReviewConcessions={detailed}/>}
  </div>;
}
