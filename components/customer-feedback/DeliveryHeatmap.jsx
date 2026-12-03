"use client";
import { useEffect,useMemo,useRef,useState } from "react";
import GeographicHeatmap from "./GeographicHeatmap";
import PostcodeLocationMap from "./PostcodeLocationMap";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { buildDeliveryHeatmap,fetchDeliveryHeatmapEvents,heatmapWindows,HEATMAP_PERIODS } from "../../lib/analytics/deliveryHeatmap";

// Locale output varies on Safari. Build a date-input-safe ISO value from parts.
const today=()=>{
  const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const get=type=>parts.find(p=>p.type===type).value;
  return get("year")+"-"+get("month")+"-"+get("day");
};
const panelStyle={padding:16,marginBottom:12,minWidth:0};
const num=n=>n.toLocaleString("en-GB");
function colour(n,max){
  if(!n)return {background:"#f1f5f9",color:"#475569"};
  const share=n/Math.max(1,max);
  return share>=.75?{background:"#b91c1c",color:"#fff"}:share>=.4?{background:"#fca5a5",color:"#7f1d1d"}:share>=.15?{background:"#fed7aa",color:"#7c2d12"}:{background:"#ccfbf1",color:"#115e59"};
}

export default function DeliveryHeatmap({organizationId,siteFilter="all",allowedSites=[],canReviewConcessions=false}){
  const [end,setEnd]=useState(today);
  const [periodSelection,setPeriod]=useState("4");
  const [customStart,setCustomStart]=useState(today);
  const weeks=Number(periodSelection)||4;
  const period=Number(periodSelection)?undefined:periodSelection;
  const [metric,setMetric]=useState("dnr");
  const [search,setSearch]=useState("");
  const [retry,setRetry]=useState(0);
  const [precision,setPrecision]=useState("postcode");
  const detailed=Boolean(canReviewConcessions&&precision==="postcode"&&metric==="dnr");
  const [state,setState]=useState({key:"",loading:true,error:"",rows:[]});
  const [exporting,setExporting]=useState(false);
  const [exportError,setExportError]=useState("");
  const exportRef=useRef(null);
  const scopeKey=allowedSites.slice().sort().join(",");
  const key=JSON.stringify([organizationId,siteFilter,scopeKey,end,weeks,period,customStart,metric,retry]);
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
      setState({key,loading:false,error:"Feedback took too long. Retry or select a shorter period or one station.",rows:[]});
    },15000);
    fetchDeliveryHeatmapEvents(getSupabaseBrowserClient(),{organizationId,site:siteFilter,allowedSites:scopeKey?scopeKey.split(","):[],end,weeks,period,customStart,metric,signal:controller.signal})
      .then(rows=>{if(active)setState({key,loading:false,error:"",rows});})
      .catch(error=>{if(active)setState({key,loading:false,error:error?.message||"Feedback could not be loaded.",rows:[]});})
      .finally(()=>clearTimeout(timeout));
    return()=>{active=false;clearTimeout(timeout);controller.abort();};
  },[organizationId,siteFilter,scopeKey,end,weeks,period,customStart,key,window,metric]);
  const result=useMemo(()=>state.key===key&&!state.loading&&!state.error&&window?buildDeliveryHeatmap(state.rows,{organizationId,site:siteFilter,allowedSites:scopeKey?scopeKey.split(","):[],end,weeks,period,customStart,metric,includePostcodes:detailed}):null,[state,key,window,organizationId,siteFilter,scopeKey,end,weeks,period,customStart,metric,detailed]);
  const visible=result?.districts.filter(d=>d.district.includes(search.trim().toUpperCase()))||[];
  const max=Math.max(1,...(result?.districts||[]).map(d=>d.current));
  const site=siteFilter==="all"?"All permitted stations":siteFilter;
  const metricLabel=metric==="dnr"?"Flagged DNR concessions":"All negative feedback";
  async function saveImage(){
    if(!exportRef.current||!result||exporting)return;
    setExportError("");setExporting(true);
    try{
      const {toBlob}=await import("html-to-image");
      const blob=await toBlob(exportRef.current,{pixelRatio:2,backgroundColor:"#fff"});
      if(!blob)throw new Error("Image export failed.");
      const url=URL.createObjectURL(blob);
      const a=document.createElement("a");
      a.href=url;a.download="MetrixIQ-Delivery-Heatmap-"+siteFilter+"-"+end+".png";
      document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    }catch(error){setExportError(error?.message||"Image export failed.");}
    finally{setExporting(false);}
  }
  return <>
    <section className="panel" style={panelStyle}>
      <div className="page-heading" style={{marginBottom:12}}>
        <div><span className="page-kicker">CUSTOMER EXPERIENCE · GEOGRAPHIC ANALYSIS</span><h1>Delivery Heatmap</h1><p>{detailed?"Street-level concession review":"Feedback concentration by postcode district"} · {site}</p></div>
        <button className="btn" disabled={!result||!visible.length||exporting} onClick={saveImage}>{exporting?"Preparing image…":"Save Image"}</button>
      </div>
      <div className="table-tools" style={{display:"flex",flexWrap:"wrap",gap:10}}>
        <label>Report end <input aria-label="Heatmap report end" type="date" max={today()} value={end} onChange={e=>setEnd(e.target.value)}/></label>
        <label>Period <select aria-label="Heatmap period" value={periodSelection} onChange={e=>setPeriod(e.target.value)}>{HEATMAP_PERIODS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        {period==="custom"&&<label>From <input aria-label="Heatmap report start" type="date" max={end} value={customStart} onChange={e=>setCustomStart(e.target.value)}/></label>}
        <label>Feedback <select aria-label="Heatmap feedback type" value={metric} onChange={e=>setMetric(e.target.value)}><option value="all">All negative feedback</option><option value="dnr">DNR concessions</option></select></label>
        {canReviewConcessions&&metric==="dnr"&&<label>Detail <select aria-label="Heatmap location precision" value={precision} onChange={e=>setPrecision(e.target.value)}><option value="district">District overview</option><option value="postcode">Street map (full postcode)</option></select></label>}
        <input aria-label="Find postcode district" placeholder="Find district…" value={search} onChange={e=>setSearch(e.target.value)}/>
      </div>
      {window&&<p style={{fontSize:12}}>Current: {period==="all"?"All available history":window.start} – {window.end}{window.previousStart&&<> · Previous: {window.previousStart} – {window.previousEnd}</>}</p>}
      {!window&&<p role="alert">Select a valid date.</p>}
      {exportError&&<p role="alert">{exportError}</p>}
    </section>
    {window&&(state.key!==key||state.loading)&&<section className="panel" style={panelStyle} role="status">Loading postcode feedback…</section>}
    {state.key===key&&state.error&&<section className="panel" style={panelStyle} role="alert"><p>{state.error}</p><button className="btn" onClick={()=>setRetry(n=>n+1)}>Retry</button></section>}
    {detailed&&result&&<section className="panel" style={panelStyle} aria-label="Street-level concession map">
      <div className="panel-head"><div><h2>Full postcode review</h2><p style={{fontSize:13}}>Street-level map · automatically focused on the busiest available postcode.</p></div><button className="btn" onClick={()=>setPrecision("district")}>District overview</button></div>
      <p>{num(result.unitMappedCurrent)} of {num(result.current)} current events have a complete postcode. A postcode can cover multiple properties; these are not verified delivery addresses or customer identities.</p>
      <PostcodeLocationMap key={key} units={result.postcodeUnits.filter(p=>!search||p.postcode.replace(/\s/g,"").includes(search.trim().toUpperCase().replace(/\s/g,"")))}/>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Postcode</th><th>Current</th><th>Previous</th><th>Change</th></tr></thead><tbody>
        {result.postcodeUnits.filter(p=>!search||p.postcode.replace(/\s/g,"").includes(search.trim().toUpperCase().replace(/\s/g,""))).map(p=><tr key={p.postcode}><td><b>{p.postcode}</b></td><td>{p.current}</td><td>{period==="all"?"—":p.previous}</td><td>{period==="all"?"—":(p.change>0?"+":"")+p.change}</td></tr>)}
        {!result.postcodeUnits.length&&<tr><td colSpan={4}>No complete postcodes available.</td></tr>}
      </tbody></table></div>
      <p style={{fontSize:12}}>Restricted manager review. Full postcodes are not included in the district PNG export.</p>
    </section>}
    {result&&!detailed&&canReviewConcessions&&metric==="dnr"&&<section className="panel" style={panelStyle}><button className="btn primary" onClick={()=>setPrecision("postcode")}>Open street-level map</button></section>}
    {result&&<div ref={exportRef} style={{background:"#fff",color:"#183747",padding:8,minWidth:0}}>
      <div style={{padding:"10px 6px"}}><b>METRIXIQ · {site} · {metricLabel}</b><div style={{fontSize:12}}>{period==="all"?"All available history":result.windows.start} – {result.windows.end}{result.windows.previousStart&&<> compared with {result.windows.previousStart} – {result.windows.previousEnd}</>}</div></div>
      <section className="ops-kpi-strip">
        <div><span>Current events</span><strong>{num(result.current)}</strong><small>Recorded feedback</small></div>
        <div><span>Previous events</span><strong>{period==="all"?"—":num(result.previous)}</strong><small>{period==="all"?"No comparison for all time":"Equal-length period"}</small></div>
        <div><span>Located by district</span><strong>{num(result.mappedCurrent)}</strong><small>{num(result.unmappedCurrent)} missing/invalid postcode</small></div>
        <div><span>Active districts</span><strong>{num(result.districts.filter(d=>d.current>0).length)}</strong><small>Current period</small></div>
      </section>
      <GeographicHeatmap districts={visible} onSelect={setSearch}/>
      <section className="panel" style={panelStyle}>
        <h2>Postcode district intensity</h2>
        <p style={{fontSize:12}}>District heat grid · colour reflects current event count relative to the busiest district.</p>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",fontSize:12,margin:"12px 0"}}>
          {[[0,"No events"],[.1,"Lower"],[.25,"Moderate"],[.5,"Higher"],[1,"Highest"]].map(([v,label])=><span key={label} style={{...colour(v,1),padding:"5px 10px",borderRadius:6}}>{label}</span>)}
        </div>
        {visible.length?<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(86px,1fr))",gap:7}}>
          {visible.map(d=><button key={d.district} type="button" aria-label={d.district+" "+d.current+" current events"} onClick={()=>setSearch(search.trim().toUpperCase()===d.district?"":d.district)} style={{...colour(d.current,max),border:0,borderRadius:8,padding:10,cursor:"pointer",textAlign:"left",minWidth:0}}><b>{d.district}</b><div style={{fontSize:20,fontWeight:700}}>{d.current}</div><small>{period==="all"?"All time":(d.change>0?"+":"")+d.change+" vs prev."}</small></button>)}
        </div>:<p>No postcode districts for this selection.</p>}
        {search&&<button className="btn" onClick={()=>setSearch("")}>Clear district filter</button>}
      </section>
      <section className="panel" style={panelStyle}>
        <h2>District comparison</h2>
        <div className="table-wrap"><table className="data-table"><thead><tr><th>District</th><th>Current</th><th>Previous</th><th>Change</th></tr></thead><tbody>
          {visible.map(d=><tr key={d.district}><td><b>{d.district}</b></td><td>{d.current}</td><td>{period==="all"?"—":d.previous}</td><td>{period==="all"?"—":(d.change>0?"+":"")+d.change}</td></tr>)}
          {!visible.length&&<tr><td colSpan={4}>No matching records.</td></tr>}
        </tbody></table></div>
        <p style={{fontSize:12}}>DNR is the default concession metric. Identifiable duplicate shipments are counted once; conflicting locations or dates are excluded. Records without a usable Tracking ID remain event counts. Counts are not delivery failure rates: parcel volumes per district are unavailable. No customer addresses or tracking IDs are shown. Conflicting shipment groups excluded: {result.conflictingShipments}. Unassigned stations are excluded. Feedback is not proof of driver fault.</p>
      </section>
    </div>}

  </>;
}
