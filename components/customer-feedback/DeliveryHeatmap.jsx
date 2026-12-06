"use client";
import {useEffect,useMemo,useState} from "react";
import PostcodeLocationMap from "./PostcodeLocationMap";
import ConcessionLocationImport from "./ConcessionLocationImport";
import RepeatedDeliveryLocations from "./RepeatedDeliveryLocations";
import {normalizeDedicatedConcessions} from "../../lib/analytics/dedicatedConcessionEvents";
import ConcessionAreaRanking from "./ConcessionAreaRanking";
import {fetchWeeklyConcessionCoverage} from "../../lib/analytics/weeklyConcessionCoverage";
import {formatNumber as num} from "./heatScale";
import {getSupabaseBrowserClient} from "../../lib/supabase/client";
import {buildDeliveryHeatmap,heatmapWindows,HEATMAP_PERIODS} from "../../lib/analytics/deliveryHeatmap";
import {fetchConcessionLocations} from "../../lib/analytics/concessionLocationStore";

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
  const [preview,setPreview]=useState(null);
  const detailed=Boolean(canReviewConcessions);
  // Do not carry a postcode search or selected hotspot into a different station.
  useEffect(()=>{setSearch("");setSelectedPostcode("");},[organizationId,siteFilter]);
  const [state,setState]=useState({key:"",loading:true,error:"",rows:[]});
  const scopeKey=allowedSites.slice().sort().join(",");
  const importKey=JSON.stringify([organizationId,siteFilter,scopeKey,end,weeks,period,customStart,metric]);
  const key=JSON.stringify([importKey,retry]);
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
    (detailed?fetchConcessionLocations(getSupabaseBrowserClient(),{organizationId,site:siteFilter,allowedSites:scopeKey?scopeKey.split(","):[],end,weeks,period,customStart,metric,signal:controller.signal}):Promise.resolve([]))
      .then(rows=>{if(active)setState({key,loading:false,error:"",rows});})
      .catch(error=>{if(active)setState({key,loading:false,error:error?.message||"Concessions could not be loaded.",rows:[]});})
      .finally(()=>clearTimeout(timeout));
    return()=>{active=false;clearTimeout(timeout);controller.abort();};
  },[organizationId,siteFilter,scopeKey,end,weeks,period,customStart,key,window,metric,detailed]);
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
  const previewRows=detailed&&preview?.key===key?preview.rows:null;
  const previewActive=Array.isArray(previewRows);
  const result=useMemo(()=>state.key===key&&!state.loading&&!state.error&&window?buildDeliveryHeatmap(state.rows,{organizationId,site:siteFilter,allowedSites:scopeKey?scopeKey.split(","):[],end,weeks,period,customStart,metric,includePostcodes:detailed}):null,[state,key,window,organizationId,siteFilter,scopeKey,end,weeks,period,customStart,metric,detailed]);
  const previewResult=useMemo(()=>previewActive&&window?buildDeliveryHeatmap(normalizeDedicatedConcessions(previewRows.map((r,i)=>({...r,id:"preview-"+i,postcode:r.raw_data?.postcode})),{organizationId,site:siteFilter,allowedSites:scopeKey?scopeKey.split(","):[]}),{organizationId,site:siteFilter,allowedSites:scopeKey?scopeKey.split(","):[],end,weeks,period,customStart,metric,includePostcodes:true}):null,[previewActive,previewRows,window,organizationId,siteFilter,scopeKey,end,weeks,period,customStart,metric]);
  const mapResult=previewActive?previewResult:result;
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
    a.href=url;a.download=(previewActive?"MetrixIQ-Preview-Concessions-":"MetrixIQ-Concessions-")+siteFilter+"-"+end+".csv";
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  return <div className="hm-page hm-single">
    <header className="hm-header">
      <div><span className="page-kicker">CUSTOMER EXPERIENCE</span><h1>Concessions Heatmap</h1><p>{site} · {windowText}</p></div>
      <button className="btn hm-export-summary" onClick={saveCsv} disabled={!mapResult?.districts.length}>{previewActive?"Export preview areas":"Export district totals"}</button>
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
    {detailed&&<ConcessionLocationImport key={importKey} organizationId={organizationId} siteFilter={siteFilter} allowedSites={allowedSites} onSaved={()=>setRetry(n=>n+1)} onPreview={rows=>{setPreview(rows?{key,rows}:null);setSearch("");setSelectedPostcode("");}}/>}
    {mapResult&&<section className="hm-card hm-map-card" aria-label="Concessions overview">
      <div className="hm-map-head">
        <div><h2>{detailed?"Concessions by area":"Concession totals"}</h2><p>{previewActive?"Unsaved import preview":"Dedicated concession reports"} · {windowText}</p></div>
        <div className="hm-total"><strong>{num(mapResult.current)}</strong><span>Individual DNR events</span></div>
      </div>
      {detailed&&mapResult.current===0&&<p className="hm-note" role="status">No locations saved yet. Open Import concessions, choose your original Concessions Excel workbook and press Import locations and show map.</p>}
      {detailed?<PostcodeLocationMap key={key+"|"+previewActive} units={postcodes} selected={selectedPostcode} onSelect={setSelectedPostcode} filtered={Boolean(term)} totalConcessions={mapResult.current} />:
        <div className="hm-empty" role="status">Postcode and sector locations require concession review permission. You can still export authorised district totals.</div>}
      {detailed&&term&&<p className="hm-note">{num(selectedTotal)} concessions match this postcode search.</p>}
      <details className="hm-map-source"><summary>Data coverage &amp; sources</summary>
        <p>Identifiable duplicate shipments counted once; conflicting shipment groups excluded: {num(mapResult.conflictingShipments)}. Only authorised stations and the selected period are included.</p>
        <p>{num(mapResult.unmappedCurrent)} events lack a valid district code. {detailed&&<>{num(mapResult.current-mapResult.unitMappedCurrent-(mapResult.sectorMappedCurrent||0))} events lack a full postcode or sector. Additional coordinate lookups may be unresolved.</>} Weekly totals without location cannot be mapped. Counts are not failure rates or evidence of driver/customer fault.</p>
        <p>Locations are approximate postcode references or sector centres, never exact delivery addresses. Contains OS data © Crown copyright and database right 2026; Royal Mail and National Statistics copyright and database right 2026. <a href="/geo/codepoint/licence.txt" target="_blank" rel="noreferrer">Reference licence</a>.</p>
      </details>
    </section>}
    {detailed&&window&&state.key===key&&!state.loading&&!state.error&&<RepeatedDeliveryLocations key={key} events={state.rows} organizationId={organizationId} site={siteFilter} window={window} selectedPostcode={selectedPostcode}/>}
    {window&&<section className="hm-card" aria-label="Weekly concession report coverage" style={{marginBottom:12}}>
      <div className="hm-card-head"><div><h2>Scorecard concessions</h2><p>Dedicated concession reports · Complete report weeks within selected dates</p></div></div>
      {(coverage.key!==key||coverage.loading)?<p role="status" className="hm-note">Loading weekly concession reports…</p>:coverage.error?<p role="alert" className="hm-note">{coverage.error}</p>:coverage.data&&<>
        <div className="hm-insight-grid">
          <div><span>Total reported concessions</span><strong data-testid="weekly-concession-total">{num(coverage.data.total)}</strong><small>{num(coverage.data.reportCount)} station-week reports</small></div>
          <div><span>Individual DNR events</span><strong>{result?num(result.current):"—"}</strong><small>Verified saved shipment locations</small></div>
          <div><span>Location reference available</span><strong>{result&&detailed?num(result.unitMappedCurrent+(result.sectorMappedCurrent||0)):"—"}</strong><small>Postcode or approximate sector centre</small></div>
        </div>
        {coverage.data.sites.length>0&&<details><summary>Weekly totals by site</summary><div className="hm-ranking-list">{coverage.data.sites.map(row=><div className="hm-ranking-row hm-ranking-area" key={row.site}><b>{row.site}</b><div/><strong>{num(row.count)}</strong></div>)}</div></details>}
        <p className="hm-note">Weekly reports are the source of the total. Individual concession records are location evidence only and are never added to that total. Driver-only reports have no destination postcode.</p>
        {coverage.data.partialReports>0&&<p className="hm-note">{num(coverage.data.partialReports)} overlapping partial-week reports excluded; select complete Monday–Sunday weeks to include them.</p>}
        {coverage.data.unverifiedReports>0&&<p className="hm-note">{num(coverage.data.unverifiedReports)} report groups have no verified year/week source and are excluded from this total.</p>}
        {coverage.data.supplementalUnavailable&&<p className="hm-note">Supplemental DZM1 report is unavailable; weekly total may be incomplete.</p>}
        {!coverage.data.reportCount&&<p className="hm-note">No verified complete-week reports for these dates and stations.</p>}
      </>}
    </section>}
    {mapResult&&<ConcessionAreaRanking key={JSON.stringify([organizationId,siteFilter,scopeKey,periodSelection,end,customStart,previewActive])} result={mapResult} site={site+(previewActive?" · Unsaved import preview":"")} canReviewConcessions={detailed}/>}
  </div>;
}
