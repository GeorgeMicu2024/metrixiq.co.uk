"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { fetchCdfWorkspaceData } from "../../lib/data/cdf";
import DeliveryHeatmap from "./DeliveryHeatmap";
import ConcessionIntelligence from "./ConcessionIntelligence";
import { displayDriverName } from "../../lib/identity";
import { ErrorBox as ErrorPanel, Loading as LoadingPanel } from "../operations/OperationalShared";


const CDF_EXPORT_PAGE_SIZE = 20;
const CDF_EXPORT_WIDTH = 1550;
const CDF_EXPORT_PIXEL_RATIO = 2;
const CDF_EXPORT_COLUMNS = "55px 345px 90px 485px minmax(0, 1fr)";
const CDF_TIPS = {
  "Never Received Delivery": "Check address and GPS pin; take a clear POD photo.",
  "Delivered To Wrong Address": "Verify house number, street and delivery pin.",
  "Not Delivered To Preferred Location": "Follow the customer's preferred location instructions.",
  "Driver Mishandled Package": "Handle parcels carefully and protect them from bad weather.",
  "Received Wrong Item": "Check the parcel label and tracking ID before delivery.",
  "Driver Was Unprofessional": "Keep every customer interaction polite and professional."
};
function groupCdf(events) {
  const map = new Map();
  for (const event of events) {
    const id = event.driver_id || event.trid_raw || event.id;
    if (!map.has(id)) map.set(id, { name: displayDriverName(event.drivers), trid: event.trid_raw || "", events: [] });
    map.get(id).events.push(event);
  }
  return [...map.values()].map(driver => {
    const count = new Map();
    for (const event of driver.events) {
      const type = event.feedback_l1 || event.feedback_l0 || "Other";
      count.set(type, (count.get(type) || 0) + 1);
    }
    const reasons = [...count.entries()].sort((a,b)=>b[1]-a[1]);
    return { ...driver, reasons, tips: [...new Set(reasons.map(([type])=>CDF_TIPS[type] || "Review the reported delivery issue and follow the correct procedure."))] };
  }).sort((a,b)=>b.events.length-a.events.length || a.name.localeCompare(b.name));
}



function useLoad(loader, deps = []) {
  const [state, setState] = useState({ loading: true, error: "", data: null });

  useEffect(() => {
    let alive = true;
    setState((current) => ({ ...current, loading: true, error: "" }));

    loader()
      .then((data) => alive && setState({ loading: false, error: "", data }))
      .catch((error) => alive && setState({
        loading: false,
        error: error?.message || "Could not load data.",
        data: null,
      }));

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return state;
}


export default function CdfView(props) {
  const heatmapEntry=props.initialTab==="heatmap";
  const [tab,setTab]=useState(heatmapEntry?"heatmap":"feedback");
  const activeTab=heatmapEntry&&tab==="feedback"?"heatmap":tab==="concessions"&&!props.canReviewConcessions?(heatmapEntry?"heatmap":"feedback"):tab;
  const inHeatmap=heatmapEntry;
  return <>
    <nav aria-label={inHeatmap?"Concession sections":"Customer feedback sections"} style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:12}}>
      {!inHeatmap&&<button className={activeTab==="feedback"?"btn primary":"btn"} aria-pressed={activeTab==="feedback"} onClick={()=>setTab("feedback")}>CDF Feedback</button>}
      <button className={activeTab==="heatmap"?"btn primary":"btn"} aria-pressed={activeTab==="heatmap"} onClick={()=>setTab("heatmap")}>Delivery Heatmap</button>
      {props.canReviewConcessions&&<button className={activeTab==="concessions"?"btn primary":"btn"} aria-pressed={activeTab==="concessions"} onClick={()=>setTab("concessions")}>Concession Intelligence</button>}
    </nav>
    {inHeatmap&&typeof props.onSiteFilterChange==="function"&&<div className="hm-page"><div className="hm-toolbar" style={{marginBottom:12}}><label className="hm-field"><span>Site</span><select aria-label="Filter concessions by site" value={props.siteFilter||"all"} onChange={e=>props.onSiteFilterChange(e.target.value)}><option value="all">All Sites</option>{(props.sites||[]).map(site=><option key={site} value={site}>{site}</option>)}</select></label></div></div>}
    {activeTab==="heatmap"?<DeliveryHeatmap {...props}/>:activeTab==="concessions"?<ConcessionIntelligence key={JSON.stringify([props.organizationId,props.siteFilter,(props.allowedSites||[]).slice().sort()])} {...props}/>:<CdfFeedback {...props}/>}
  </>;
}

function CdfFeedback({ organizationId, onImport, siteFilter = "all" }) {
  const load = useLoad(
    () => fetchCdfWorkspaceData(getSupabaseBrowserClient(), organizationId),
    [organizationId]
  );

  const events = useMemo(() => {
    const allEvents = load.data?.events || [];
    if (siteFilter === "all") return allEvents;
    return allEvents.filter((event) =>
      String(event?.drivers?.site || "").trim().toUpperCase() === siteFilter
    );
  }, [load.data, siteFilter]);
  const weeks = useMemo(() => [...new Set(events.map((e)=>e.week_label).filter(Boolean))].sort((a,b)=>Number(b.replace(/\D/g,""))-Number(a.replace(/\D/g,""))), [events]);
  const [week,setWeek]=useState("");
  const [category,setCategory]=useState("all");
  const [query,setQuery]=useState("");
  const [feedbackPage,setFeedbackPage]=useState(0);
  const [exporting,setExporting]=useState(false);
  const exportContainerRef=useRef(null);
  useEffect(()=>{if(weeks.length&&!weeks.includes(week))setWeek(weeks[0]);},[weeks,week]);

  const selected = events.filter((e)=>e.week_label===week);
  const filtered = selected.filter((e)=>category==="all"||e.feedback_l1===category).filter((e)=>`${e.drivers?.full_name||""} ${e.trid_raw||""} ${e.tracking_id||""}`.toLowerCase().includes(query.toLowerCase()));
  const categories = [...new Set(selected.map((e)=>e.feedback_l1).filter(Boolean))];
  const affected = new Set(selected.map((e)=>e.driver_id||e.trid_raw).filter(Boolean)).size;
  const dnr = selected.filter((e)=>e.dnr_concession).length;
  const over25 = selected.filter((e)=>e.scanned_over_25m).length;
  const exportSite = String(siteFilter || "").trim().toUpperCase();
  const canExport = exportSite !== "ALL" && Boolean(exportSite);
  const feedbackRows = useMemo(()=>groupCdf(selected),[events,week]);
  const exportPageSize = exportSite === "DLS4" ? 16 : CDF_EXPORT_PAGE_SIZE;
  const exportWidth = exportSite === "DLS4" ? 1850 : CDF_EXPORT_WIDTH;
  const exportColumns = exportSite === "DLS4" ? "55px 400px 90px 580px minmax(0, 1fr)" : CDF_EXPORT_COLUMNS;
  const pages = Math.max(1,Math.ceil(feedbackRows.length/exportPageSize));
  const currentPage = Math.min(feedbackPage,pages-1);
  const [preparedPhotos,setPreparedPhotos]=useState([]);
  const [preparingPhotos,setPreparingPhotos]=useState(false);
  useEffect(()=>{
    if (!canExport || !feedbackRows.length) {setPreparedPhotos([]);return;}
    let cancelled=false;
    const task=async()=>{
      setPreparingPhotos(true);
      setPreparedPhotos([]);
      try {
        const { toBlob }=await import("html-to-image");
        const nodes=[...exportContainerRef.current?.querySelectorAll("[data-cdf-page]")||[]];
        const result=[];
        for(let index=0;index<nodes.length;index++){
          const blob=await toBlob(nodes[index],{width:exportWidth,pixelRatio:CDF_EXPORT_PIXEL_RATIO,backgroundColor:"#fff"});
          if(!blob)throw new Error("Image generation failed.");
          result.push(new File([blob],`${exportSite}-CDF-${week}-page-${index+1}.png`,{type:"image/png"}));
          if(cancelled)return;
        }
        if(!cancelled)setPreparedPhotos(result);
      } catch {if(!cancelled)setPreparedPhotos([]);}
      finally {if(!cancelled)setPreparingPhotos(false);}
    };
    task();
    return ()=>{cancelled=true;};
  },[canExport,exportSite,week,feedbackRows]);
  async function saveAllPhotos() {
    if (!preparedPhotos.length || exporting) return;
    if (navigator.canShare?.({files:preparedPhotos}) && typeof navigator.share==="function") {
      try {
        await navigator.share({files:preparedPhotos,title:`${exportSite} CDF Feedback ${week} — ${preparedPhotos.length} photos`});
        return;
      } catch(error) {
        if(error?.name==="AbortError")return;
      }
    }
    for (const file of preparedPhotos) downloadPage(file);
  }



  async function renderFeedbackPage(pageIndex) {
    const { toBlob } = await import("html-to-image");
    const node=exportContainerRef.current?.querySelectorAll("[data-cdf-page]")[pageIndex];
    if (!node) throw new Error("Feedback page not found.");
    const blob=await toBlob(node,{width:exportWidth,pixelRatio:CDF_EXPORT_PIXEL_RATIO,backgroundColor:"#fff"});
    if (!blob) throw new Error("Could not render feedback image.");
    return new File([blob],`${exportSite}-CDF-${week}-page-${pageIndex+1}.png`,{type:"image/png"});
  }
  function downloadPage(file) {
    const url=URL.createObjectURL(file);
    const link=document.createElement("a");
    link.href=url;
    link.download=file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  async function exportFeedbackPage(pageIndex,share=false) {
    if (!exportContainerRef.current || exporting || !feedbackRows.length) return;
    setExporting(true);
    try {
      const file=await renderFeedbackPage(pageIndex);
      if (share && navigator.canShare?.({files:[file]}) && typeof navigator.share==="function") {
        try {
          await navigator.share({files:[file],title:`${exportSite} CDF Feedback ${week} — Page ${pageIndex+1}`});
          return;
        } catch(error) {
          if (error?.name==="AbortError") return;
          if (error?.name!=="NotAllowedError") throw error;
        }
      }
      downloadPage(file);
      if (share) {
        window.alert("The image has been downloaded. Attach it in WhatsApp; this browser cannot attach the file automatically.");
        window.open("https://web.whatsapp.com/","_blank","noopener,noreferrer");
      }
    } catch(error) { window.alert(error?.message || "CDF export failed"); }
    finally { setExporting(false); }
  }

  async function downloadAllFeedback() {
    if (!exportContainerRef.current || exporting || !feedbackRows.length) return;
    setExporting(true);
    try {
      const { toCanvas } = await import("html-to-image");
      const nodes=[...exportContainerRef.current.querySelectorAll("[data-cdf-page]")];
      const images=[];
      for (const node of nodes) {
        images.push(await toCanvas(node,{width:exportWidth,pixelRatio:CDF_EXPORT_PIXEL_RATIO,backgroundColor:"#fff"}));
      }
      const width=Math.max(...images.map(image=>image.width));
      const height=images.reduce((total,image)=>total+image.height,0);
      const combined=document.createElement("canvas");
      combined.width=width;
      combined.height=height;
      const ctx=combined.getContext("2d");
      if (!ctx) throw new Error("Image export unavailable.");
      ctx.fillStyle="#fff";
      ctx.fillRect(0,0,width,height);
      let y=0;
      for(const image of images){ctx.drawImage(image,0,y);y+=image.height;}
      const blob=await new Promise((resolve,reject)=>combined.toBlob(value=>value?resolve(value):reject(new Error("Image export failed")),"image/png"));
      downloadPage(new File([blob],`${exportSite}-CDF-${week}-all-pages.png`,{type:"image/png"}));
    } catch(error) {window.alert(error?.message || "Could not download complete CDF image");}
    finally {setExporting(false);}
  }
  const matchingCards = (load.data?.cards || []).filter((card) =>
    card.week_label === week &&
    (siteFilter === "all" || String(card.site || "").trim().toUpperCase() === siteFilter)
  );
  const siteMetric = matchingCards.length === 1 ? matchingCards[0]?.metrics?.cdf_dpmo : null;

  if(load.loading)return <LoadingPanel text="Loading customer feedback…"/>;
  if(load.error)return <ErrorPanel error={load.error}/>;

  return <>
    <div className="page-heading scorecard-page-heading"><div><span className="page-kicker">CUSTOMER EXPERIENCE</span><h1>CDF feedback</h1><p>Negative customer feedback, root causes and driver-level evidence.</p></div><div className="scorecard-filter-row"><select aria-label="Select CDF week" value={week} onChange={(e)=>setWeek(e.target.value)}>{weeks.map((w)=><option key={w}>{w}</option>)}</select>{canExport && <button className="btn" disabled={!feedbackRows.length || exporting} onClick={()=>exportFeedbackPage(currentPage)}>{exporting?"Preparing photo…":`Save Page ${currentPage+1}`}</button>}{canExport && <button className="btn" style={{background:"#25D366",color:"#fff"}} disabled={!feedbackRows.length || exporting} onClick={()=>exportFeedbackPage(currentPage,true)}>WhatsApp</button>}<button className="btn primary" onClick={onImport}>Import CDF</button></div></div>

    {canExport && <section className="panel" style={{padding:14,marginBottom:12,display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}>
      <div><b>Driver feedback export · {week}</b><div style={{fontSize:12,color:"#657589"}}>{feedbackRows.length} drivers · Up to {exportPageSize} drivers per image · separate PNG photos · header and footer on every page</div></div>
      <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
        <button className="btn primary" disabled={!preparedPhotos.length || preparingPhotos || exporting} onClick={saveAllPhotos}>{preparingPhotos?"Preparing photos…":`Save All Photos (${preparedPhotos.length || pages})`}</button>
        <button className="btn" disabled={!feedbackRows.length || exporting} onClick={downloadAllFeedback}>One Long PNG</button>
      </div>
      <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}>
        {Array.from({length:pages},(_,i)=><button key={i} className="btn" disabled={exporting} onClick={()=>exportFeedbackPage(i)}>Save Page {i+1}</button>)}
      </div>
      <div style={{display:"flex",gap:8,alignItems:"center"}}>
        <button className="btn" disabled={currentPage===0} onClick={()=>setFeedbackPage(p=>Math.max(0,p-1))}>Previous</button>
        <b>Page {currentPage+1}/{pages}</b>
        <button className="btn" disabled={currentPage===pages-1} onClick={()=>setFeedbackPage(p=>Math.min(pages-1,p+1))}>Next</button>
      </div>
    </section>}
    {canExport && <div ref={exportContainerRef} style={{position:"absolute",left:"-100000px",top:0,width:exportWidth,pointerEvents:"none"}}>
      {Array.from({length:pages},(_,pageIndex)=><div key={pageIndex} data-cdf-page="" style={{width:exportWidth,boxSizing:"border-box",overflow:"hidden",background:"#fff",color:"#122a42",fontFamily:"Arial,sans-serif",padding:28}}>
        <div style={{padding:20,background:"#e6f5f4",borderLeft:"8px solid #009c94",display:"flex",justifyContent:"space-between"}}>
          <div><b style={{color:"#00867d",letterSpacing:2}}>METRIXIQ · {exportSite}</b><div style={{fontSize:40,fontWeight:900,marginTop:6}}>CDF Driver Feedback</div><div style={{fontSize:21,marginTop:6}}>{week} · {selected.length} reports · {feedbackRows.length} drivers</div></div>
          <b>Page {pageIndex+1} / {pages}</b>
        </div>
        <div style={{display:"grid",gridTemplateColumns:exportColumns,gap:12,padding:14,boxSizing:"border-box",background:"#10364c",color:"#fff",fontSize:23,fontWeight:800,marginTop:15}}>
          <span>#</span><span>Driver name</span><span>Cases</span><span>Reported issue</span><span>Improvement guidance</span>
        </div>
        {feedbackRows.slice(pageIndex*exportPageSize,(pageIndex+1)*exportPageSize).map((driver,i)=><div key={driver.trid||i} style={{display:"grid",gridTemplateColumns:exportColumns,gap:12,padding:"16px 14px",boxSizing:"border-box",minWidth:0,overflowWrap:"anywhere",background:i%2?"#f1f7f9":"#fff",borderBottom:"2px solid #d9e4eb",fontSize:22,lineHeight:1.45}}>
          <b>{pageIndex*exportPageSize+i+1}</b><div style={{minWidth:0,overflowWrap:"anywhere"}}><b style={{fontSize:24}}>{driver.name}</b><div style={{color:"#657589",fontSize:16}}>{driver.trid}</div></div>
          <b style={{fontSize:28,color:"#b64642"}}>{driver.events.length}</b>
          <div style={{minWidth:0,overflowWrap:"anywhere"}}>{driver.reasons.map(([type,count])=><div key={type} style={{marginBottom:4}}><b>{count}×</b> {type}</div>)}</div>
          <div style={{minWidth:0,overflowWrap:"anywhere"}}>{driver.tips.map((tip,j)=><div key={j} style={{marginBottom:4}}>• {tip}</div>)}</div>
        </div>)}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:20,padding:"16px 18px",background:"#e6f5f4",borderTop:"3px solid #009c94",fontSize:16,color:"#173d4b"}}>
          <div><b>METRIXIQ · {exportSite} · CDF Feedback · {week}</b><div style={{fontSize:13,color:"#63788b",marginTop:4}}>Customer feedback is not automatically a confirmed driver fault. Review the evidence before assigning responsibility.</div></div>
          <b>Page {pageIndex+1} / {pages}</b>
        </div>
      </div>)}
    </div>}
    <section className="ops-kpi-strip"><div><span>Negative feedback</span><strong>{selected.length}</strong><small>{week||"No week"}</small></div><div><span>Drivers affected</span><strong>{affected}</strong><small>Unique drivers</small></div><div><span>DNR concessions</span><strong>{dnr}</strong><small>Flagged in CDF</small></div><div><span>CDF DPMO</span><strong>{siteMetric?.value ?? "—"}</strong><small>{siteMetric?.standing || "From weekly scorecard"}</small></div></section>
    <section className="cdf-category-grid">{categories.slice(0,6).map((cat)=><button key={cat} className={category===cat?"active":""} onClick={()=>setCategory(category===cat?"all":cat)}><span>{cat}</span><strong>{selected.filter((e)=>e.feedback_l1===cat).length}</strong></button>)}</section>
    <section className="panel"><div className="table-tools"><input aria-label="Search CDF records" placeholder="Search driver, TRID or tracking ID…" value={query} onChange={(e)=>setQuery(e.target.value)}/><select aria-label="Filter CDF category" value={category} onChange={(e)=>setCategory(e.target.value)}><option value="all">All feedback types</option>{categories.map((cat)=><option key={cat}>{cat}</option>)}</select><span>{filtered.length} events · {over25} over 25m</span></div><div className="table-wrap"><table className="data-table cdf-table"><thead><tr><th>Date</th><th>Driver</th><th>Tracking ID</th><th>Feedback</th><th>Detail</th><th>Contact</th><th>PHR</th><th>&gt;25m</th><th>DNR</th></tr></thead><tbody>
      {filtered.map((event)=><tr key={event.id}><td>{event.feedback_date||"—"}</td><td><b>{displayDriverName(event.drivers)}</b><small className="history-date">{event.trid_raw}</small></td><td>{event.tracking_id}</td><td>{event.feedback_l1||event.feedback_l0||"—"}</td><td>{event.feedback_l2||"—"}</td><td>{event.contact_compliance||"—"}</td><td>{event.phr_compliance||"—"}</td><td>{event.scanned_over_25m?"Yes":"No"}</td><td>{event.dnr_concession?"Yes":"No"}</td></tr>)}
      {!filtered.length&&<tr><td colSpan="9"><div className="ops-mini-empty">No CDF events stored for this selection.</div></td></tr>}
    </tbody></table></div></section>
  </>;
}


