"use client";
import { useEffect,useMemo,useRef,useState } from "react";
import GeographicHeatmap from "./GeographicHeatmap";
import PostcodeLocationMap from "./PostcodeLocationMap";
import { heatColor,heatText,formatNumber as num,changeLabel,changeTone } from "./heatScale";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { buildDeliveryHeatmap,fetchDeliveryHeatmapEvents,heatmapWindows,HEATMAP_PERIODS } from "../../lib/analytics/deliveryHeatmap";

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
const pct=(current,previous)=>previous?Math.round((current-previous)/previous*100):null;

function Segmented({label,value,options,onChange}){
  return <div className="hm-segmented" role="radiogroup" aria-label={label}>
    {options.map(([v,text])=><button key={v} type="button" role="radio" aria-checked={value===v} className={value===v?"on":""} onClick={()=>onChange(v)}>{text}</button>)}
  </div>;
}

function Kpi({label,value,badge,tone="flat",note}){
  return <div className="hm-kpi">
    <span className="hm-kpi-label">{label}</span>
    <strong>{value}</strong>
    <div className="hm-kpi-foot">{badge!=null&&<span className={"hm-change "+tone}>{badge}</span>}{note&&<small>{note}</small>}</div>
  </div>;
}

function HotspotList({items,max,selected,onSelect,showChange,emptyText,noun}){
  const [expanded,setExpanded]=useState(false);
  const shown=expanded?items:items.slice(0,8);
  return <div className="hm-rank">
    {shown.map((item,i)=><button key={item.key} type="button" className={"hm-rank-row"+(selected===item.key?" selected":"")} aria-pressed={selected===item.key} onClick={()=>onSelect(selected===item.key?"":item.key)}>
      <span className="hm-rank-n">{i+1}</span>
      <span className="hm-rank-name"><b>{item.key}</b>{item.sub&&<small>{item.sub}</small>}</span>
      <span className="hm-bar"><i style={{width:(item.current?Math.max(4,item.current/Math.max(1,max)*100):0)+"%",background:heatColor(item.current,max)}}/></span>
      <span className="hm-rank-count">{item.current}</span>
      {showChange?<span className={"hm-change "+changeTone(item.change)}>{changeLabel(item.change)}</span>:<span/>}
    </button>)}
    {!items.length&&<div className="hm-empty">{emptyText}</div>}
    {items.length>8&&<button type="button" className="btn hm-rank-more" onClick={()=>setExpanded(v=>!v)}>{expanded?"Show top 8":"View all "+items.length+" "+noun+" →"}</button>}
  </div>;
}

const SORTS={district:(a,b)=>a.district.localeCompare(b.district,"en-GB",{numeric:true}),current:(a,b)=>a.current-b.current,previous:(a,b)=>a.previous-b.previous,change:(a,b)=>a.change-b.change};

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
  const [rankTab,setRankTab]=useState("postcodes");
  const [selectedPostcode,setSelectedPostcode]=useState("");
  const [selectedDistrict,setSelectedDistrict]=useState("");
  const [sort,setSort]=useState({key:"current",dir:-1});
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
  const term=search.trim().toUpperCase();
  const visible=result?.districts.filter(d=>d.district.includes(term))||[];
  const postcodes=useMemo(()=>(result?.postcodeUnits||[]).filter(p=>!term||p.postcode.replace(/\s/g,"").includes(term.replace(/\s/g,""))),[result,term]);
  const sorted=useMemo(()=>visible.slice().sort((a,b)=>SORTS[sort.key](a,b)*sort.dir||b.current-a.current||a.district.localeCompare(b.district)),[visible,sort]);
  const max=Math.max(1,...(result?.districts||[]).map(d=>d.current));
  const postcodeMax=Math.max(1,...postcodes.map(p=>p.current));
  const site=siteFilter==="all"?"All permitted stations":siteFilter;
  const metricLabel=metric==="dnr"?"DNR concessions":"Negative feedback";
  const noComparison=period==="all";
  const windowText=result?(noComparison?"All available history":prettyDate(result.windows.start))+" – "+prettyDate(result.windows.end):window?(period==="all"?"All available history":prettyDate(window.start))+" – "+prettyDate(window.end):"";
  const fileBase="MetrixIQ-Delivery-Heatmap-"+siteFilter+"-"+end;
  function download(blob,name){
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url;a.download=name;
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  async function saveImage(){
    if(!exportRef.current||!result||exporting)return;
    setExportError("");setExporting(true);
    try{
      // Let the branded export header render before capturing.
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      const {toBlob}=await import("html-to-image");
      // Street-level postcodes and map controls never leave the browser in the PNG.
      const blob=await toBlob(exportRef.current,{pixelRatio:2,backgroundColor:"#f3f6f8",filter:node=>!(node?.dataset&&node.dataset.exportExclude==="true")});
      if(!blob)throw new Error("Image export failed.");
      download(blob,fileBase+".png");
    }catch(error){setExportError(error?.message||"Image export failed.");}
    finally{setExporting(false);}
  }
  function saveCsv(){
    if(!result)return;
    const cell=v=>{const s=String(v??"");return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    const lines=[["District","Current","Previous","Change"],...result.districts.map(d=>[d.district,d.current,noComparison?"":d.previous,noComparison?"":d.change])];
    download(new Blob(["﻿"+lines.map(l=>l.map(cell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}),fileBase+".csv");
  }
  const toggleSort=k=>setSort(s=>s.key===k?{key:k,dir:-s.dir}:{key:k,dir:k==="district"?1:-1});
  const sortHeader=(k,label,cls="")=><th className={cls} aria-sort={sort.key===k?(sort.dir>0?"ascending":"descending"):"none"}><button type="button" onClick={()=>toggleSort(k)}>{label}{sort.key===k?(sort.dir>0?" ↑":" ↓"):""}</button></th>;
  const delta=result&&!noComparison?pct(result.current,result.previous):null;
  const worst=result?.districts.find(d=>d.current>0);
  const activeDistricts=result?result.districts.filter(d=>d.current>0).length:0;
  const located=result&&result.current?Math.round(result.mappedCurrent/result.current*100):0;
  const districtItems=visible.map(d=>({key:d.district,current:d.current,change:d.change,sub:noComparison?"":d.previous+" previous"}));
  const postcodeItems=postcodes.map(p=>({key:p.postcode,current:p.current,change:p.change,sub:noComparison?"":p.previous+" previous"}));
  const filterDistrict=d=>{setSearch(term===d?"":d);};
  const loading=window&&(state.key!==key||state.loading);
  return <div className="hm-page">
    <div className="hm-header">
      <div>
        <span className="page-kicker">CUSTOMER EXPERIENCE · CONCESSIONS</span>
        <h1>{metric==="dnr"?"Concessions Heatmap":"Delivery Feedback Heatmap"}</h1>
        <p>{metricLabel} by {detailed?"street and postcode":"postcode district"} · {site}{windowText&&<> · {windowText}</>}</p>
      </div>
      <div className="hm-header-actions">
        <button className="btn" disabled={!result||!result.districts.length} onClick={saveCsv}><span aria-hidden="true">⤓ </span>Export CSV</button>
        <button className="btn primary" disabled={!result||!visible.length||exporting} onClick={saveImage}>{exporting?"Preparing image…":<><span aria-hidden="true">⤓ </span>Export PNG</>}</button>
      </div>
    </div>

    <section className="hm-toolbar" aria-label="Heatmap filters">
      <label className="hm-field"><span>Period</span><select aria-label="Heatmap period" value={periodSelection} onChange={e=>setPeriod(e.target.value)}>{HEATMAP_PERIODS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      {period==="custom"&&<label className="hm-field"><span>From</span><input aria-label="Heatmap report start" type="date" max={end} value={customStart} onChange={e=>setCustomStart(e.target.value)}/></label>}
      <label className="hm-field"><span>{period==="custom"?"To":"Ends"}</span><input aria-label="Heatmap report end" type="date" max={today()} value={end} onChange={e=>setEnd(e.target.value)}/></label>
      <Segmented label="Heatmap feedback type" value={metric} onChange={setMetric} options={[["dnr","DNR concessions"],["all","All negative feedback"]]}/>
      {canReviewConcessions&&metric==="dnr"&&<Segmented label="Heatmap location precision" value={precision} onChange={setPrecision} options={[["district","Districts"],["postcode","Streets"]]}/>}
      <label className="hm-search"><span aria-hidden="true">⌕</span><input aria-label="Find postcode district" placeholder={detailed?"Search postcode or district…":"Search district…"} value={search} onChange={e=>setSearch(e.target.value)}/>{search&&<button type="button" aria-label="Clear search" onClick={()=>setSearch("")}>×</button>}</label>
    </section>
    {!window&&<p className="hm-inline-alert" role="alert">Select a valid date.</p>}
    {exportError&&<p className="hm-inline-alert" role="alert">{exportError}</p>}

    {loading&&<div role="status" aria-label="Loading postcode feedback">
      <div className="hm-kpis">{[0,1,2,3].map(i=><div key={i} className="hm-kpi hm-skeleton"/>)}</div>
      <div className="hm-skeleton hm-skeleton-map"><span>Loading postcode feedback…</span></div>
    </div>}
    {state.key===key&&state.error&&<section className="hm-card hm-error" role="alert"><b>We could not load this heatmap.</b><p>{state.error}</p><button className="btn primary" onClick={()=>setRetry(n=>n+1)}>Retry</button></section>}

    {result&&<div ref={exportRef} className={"hm-export"+(exporting?" hm-exporting":"")}>
      {exporting&&<div className="hm-brand"><b>MetrixIQ</b><span>{site} · {metricLabel} · {windowText}{result.windows.previousStart&&<> · compared with {prettyDate(result.windows.previousStart)} – {prettyDate(result.windows.previousEnd)}</>}</span></div>}
      <section className="hm-kpis" aria-label="Heatmap summary">
        <Kpi label={metricLabel} value={num(result.current)} badge={noComparison?"All time":delta==null?(result.previous?null:"New"):(delta>0?"▲ ":delta<0?"▼ ":"")+Math.abs(delta)+"%"} tone={noComparison||delta==null?"flat":changeTone(delta)} note={noComparison?"No comparison period":"vs "+num(result.previous)+" previous period"}/>
        <Kpi label="Worst district" value={worst?worst.district:"—"} badge={worst?num(worst.current)+" events":null} tone={worst?"up":"flat"} note={worst&&result.current?Math.round(worst.current/result.current*100)+"% of total":"No events"}/>
        <Kpi label="Active districts" value={num(activeDistricts)} badge={noComparison?null:changeLabel(activeDistricts-result.districts.filter(d=>d.previous>0).length)} tone={noComparison?"flat":changeTone(activeDistricts-result.districts.filter(d=>d.previous>0).length)} note={noComparison?"Current period":"vs previous period"}/>
        <Kpi label="District postcode coverage" value={result.current?located+"%":"—"} badge={num(result.mappedCurrent)+" / "+num(result.current)} note={result.unmappedCurrent?num(result.unmappedCurrent)+" missing postcode" :"All have district codes"}/>
      </section>

      {detailed&&<section className="hm-main" aria-label="Street-level concession map" data-export-exclude="true">
        <div className="hm-card">
          <div className="hm-card-head"><div><h2>Concession density · street map</h2><p>Heat intensity from imported DNR counts · drag to move · pinch or scroll to zoom · tap a hotspot for details · {num(result.unitMappedCurrent)} of {num(result.current)} events have a full postcode</p></div></div>
          <PostcodeLocationMap key={key} units={postcodes} selected={selectedPostcode} onSelect={setSelectedPostcode}/>
        </div>
        <div className="hm-card">
          <div className="hm-card-head"><div><h2>Top hotspots</h2><p>Ranked by current period</p></div>
            <Segmented label="Hotspot ranking" value={rankTab} onChange={setRankTab} options={[["postcodes","Postcodes"],["districts","Districts"]]}/></div>
          {rankTab==="postcodes"
            ?<HotspotList items={postcodeItems} max={postcodeMax} selected={selectedPostcode} onSelect={setSelectedPostcode} showChange={!noComparison} noun="postcodes" emptyText="No complete postcodes for this selection."/>
            :<HotspotList items={districtItems} max={max} selected={term} onSelect={filterDistrict} showChange={!noComparison} noun="districts" emptyText="No districts for this selection."/>}
          <p className="hm-note">Restricted manager view. Full postcodes are left out of PNG and CSV exports.</p>
        </div>
      </section>}

      <section className="hm-main" aria-label="District overview">
        <div className="hm-card">
          <div className="hm-card-head"><div><h2>Geographic hotspots</h2><p>Great Britain · postcode district reference points</p></div></div>
          <GeographicHeatmap districts={visible} selected={selectedDistrict} onSelect={setSelectedDistrict} onFilter={filterDistrict}/>
        </div>
        <div className="hm-card">
          <div className="hm-card-head"><div><h2>Top districts</h2><p>Ranked by current period</p></div></div>
          <HotspotList items={districtItems} max={max} selected={selectedDistrict} onSelect={setSelectedDistrict} showChange={!noComparison} noun="districts" emptyText="No districts for this selection."/>
          {term&&<button type="button" className="btn hm-rank-more" data-export-exclude="true" onClick={()=>setSearch("")}>Clear filter “{term}”</button>}
        </div>
      </section>

      <section className="hm-bottom">
        <div className="hm-card">
          <div className="hm-card-head"><div><h2>District comparison</h2><p>{noComparison?"All available history":"Current vs previous period"} · click a column to sort</p></div></div>
          <div className="table-wrap"><table className="hm-table"><thead><tr>
            {sortHeader("district","District")}<th className="hm-share">Share</th>{sortHeader("current","Current","num")}{sortHeader("previous","Previous","num")}{sortHeader("change","Change","num")}
          </tr></thead><tbody>
            {sorted.map(d=><tr key={d.district}><td><b>{d.district}</b></td><td className="hm-share"><span className="hm-bar"><i style={{width:Math.max(d.current?4:0,d.current/max*100)+"%",background:heatColor(d.current,max)}}/></span></td><td className="num"><b>{d.current}</b></td><td className="num muted">{noComparison?"—":d.previous}</td><td className="num">{noComparison?"—":<span className={"hm-change "+changeTone(d.change)}>{changeLabel(d.change)}</span>}</td></tr>)}
            {!sorted.length&&<tr><td colSpan={5}>No matching records.</td></tr>}
          </tbody></table></div>
        </div>
        <div className="hm-card">
          <div className="hm-card-head"><div><h2>District intensity</h2><p>Same colour scale as the map · click a district to filter</p></div></div>
          {visible.length?<div className="hm-cells">
            {visible.map(d=><button key={d.district} type="button" aria-label={d.district+" "+d.current+" current events"} aria-pressed={term===d.district} onClick={()=>filterDistrict(d.district)} className={"hm-cell"+(term===d.district?" selected":"")} style={{background:heatColor(d.current,max),color:heatText(d.current,max)}}>
              <b>{d.district}</b><strong>{d.current}</strong><small>{noComparison?"All time":(d.change>0?"+":"")+d.change+" vs prev."}</small>
            </button>)}
          </div>:<div className="hm-empty">No postcode districts for this selection.</div>}
        </div>
      </section>

      <details className="hm-about">
        <summary><span className="hm-info" aria-hidden="true">i</span>About this data · counts are recorded feedback, not failure rates · sources and licences</summary>
        <ul>
          <li>{metric==="dnr"?"DNR is the default concession metric. Identifiable duplicate shipments are counted once; conflicting locations or dates are excluded.":"All negative feedback events are counted."} Records without a usable Tracking ID remain event counts. Conflicting shipment groups excluded: {result.conflictingShipments}. Unassigned stations are excluded.</li>
          <li>Counts are not delivery failure rates: parcel volumes per district are unavailable. Feedback is not proof of driver fault.</li>
          <li>No customer addresses or tracking IDs are shown. A postcode can cover multiple properties; postcode points are approximate, not verified delivery addresses. Street names are map context, not verified concession destinations.</li>
          <li>{num(result.unmappedCurrent)} current events have a missing or invalid postcode and are not on the maps. Only incidents assigned to permitted stations are included; weekly driver totals without delivery location cannot be mapped.</li>
          <li>District map: approximate historical reference coordinates from gibbs/uk-postcodes (CC0, archived 2018); outline Made with Natural Earth (1:110m, public domain). Not official district boundaries. Northern Ireland is not mapped by this dataset.</li>
          <li>Street map: Contains OS data © Crown copyright and database right 2026. Contains Royal Mail data © Royal Mail copyright and database right 2026. Contains National Statistics data © Crown copyright and database right 2026. Street background: OS Open Roads. <a href="/geo/codepoint/licence.txt" target="_blank" rel="noreferrer">Reference licence</a>.</li>
        </ul>
      </details>
    </div>}
  </div>;
}
