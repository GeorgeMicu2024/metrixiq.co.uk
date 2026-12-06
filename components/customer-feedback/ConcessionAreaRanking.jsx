"use client";
import {useMemo,useState} from "react";
import {rankConcessionAreas} from "../../lib/analytics/deliveryHeatmap";
import {formatNumber as num,heatColor} from "./heatScale";

const signed=n=>(n>0?"+":"")+num(n);
const pct=n=>new Intl.NumberFormat("en-GB",{maximumFractionDigits:1}).format(n)+"%";
const trendLabel={up:"Increasing",down:"Decreasing",flat:"Unchanged",new:"Newly reported",unavailable:"Not comparable"};

export default function ConcessionAreaRanking({result,site,canReviewConcessions=false}){
  const [detail,setDetail]=useState(false);
  const [sort,setSort]=useState("volume");
  const [limit,setLimit]=useState(10);
  const full=detail&&canReviewConcessions;
  const comparable=Boolean(result.windows.previousStart);
  const ranked=useMemo(()=>rankConcessionAreas(result,{detail:full}),[result,full]);
  const highest=ranked[0]?.current>0?ranked[0]:null;
  const rising=comparable?[...ranked].filter(r=>r.change>0).sort((a,b)=>b.change-a.change||b.current-a.current||a.area.localeCompare(b.area))[0]:null;
  const recurring=ranked.filter(r=>r.recurring).length;
  const ordered=sort==="increase"&&comparable?[...ranked].sort((a,b)=>b.change-a.change||b.current-a.current||a.area.localeCompare(b.area)):ranked;
  const formatDate=date=>new Date(date+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
  const max=highest?.current||1;
  return <section className="hm-card hm-area-ranking" aria-label="Concession hotspot ranking">
    <div className="hm-card-head"><div><h2>Concession hotspots &amp; trends</h2><p>{site} · Ranked by reported DNR concessions</p></div></div>
    {highest?<div className="hm-insight-grid">
      <div><span>Highest concentration</span><strong>{highest.area}</strong><small>{num(highest.current)} concessions · {pct(highest.share)} of total{ranked.filter(r=>r.current===highest.current).length>1?" · joint highest":""}</small></div>
      <div><span>Largest increase</span><strong>{rising?rising.area:"—"}</strong><small>{!comparable?"Select a shorter period":rising?signed(rising.change)+" concessions vs previous period":"No reported increase"}</small></div>
      <div><span>Recurring areas</span><strong>{comparable?num(recurring):"—"}</strong><small>{comparable?"Concessions in both periods":"No comparison for all time"}</small></div>
    </div>:<p className="hm-note">No current-period concessions with a location at this precision.</p>}
    <div className="hm-ranking-tools">
      {canReviewConcessions&&<label className="hm-field"><span>Area</span><select aria-label="Concession area precision" value={full?"postcode":"district"} onChange={e=>{setDetail(e.target.value==="postcode");setLimit(10);}}><option value="district">Postcode districts</option><option value="postcode">Postcodes & sectors</option></select></label>}
      {comparable&&<label className="hm-field"><span>Sort</span><select aria-label="Sort concession hotspots" value={sort} onChange={e=>{setSort(e.target.value);setLimit(10);}}><option value="volume">Most concessions</option><option value="increase">Largest increase</option></select></label>}
    </div>
    {comparable&&<p className="hm-note">Compared with {formatDate(result.windows.previousStart)} – {formatDate(result.windows.previousEnd)} (equal duration). {result.previous===0?"No concessions are recorded in the previous period; missing reports may affect comparisons.":""}</p>}
    <div className="hm-ranking-list">
      {ordered.slice(0,limit).map((r,i)=><article className="hm-ranking-row" key={r.area}>
        <div className="hm-ranking-area"><span className="hm-ranking-index">{i+1}</span><div><b>{r.area}</b><small>{pct(r.share)} of all reported concessions{r.recurring?" · recurring":""}</small></div><strong>{num(r.current)}</strong></div>
        <div className="hm-ranking-bar" aria-hidden="true"><i style={{width:(r.current/max*100)+"%",background:heatColor(r.current,max)}}/></div>
        {comparable&&<div className="hm-ranking-trend"><span>Previous: {num(r.previous)}</span><b data-trend={r.trend}>{trendLabel[r.trend]} · {signed(r.change)}{r.percentChange!==null?" ("+(r.percentChange>0?"+":"")+pct(r.percentChange)+")":""}</b></div>}
      </article>)}
    </div>
    {!ordered.length&&<div className="hm-empty">No postcode areas in the selected scope.</div>}
    {ordered.length>limit&&<button className="btn hm-ranking-more" type="button" onClick={()=>setLimit(n=>n+20)}>Show more areas ({num(ordered.length-limit)} remaining)</button>}
    <p className="hm-note">Concentration is based on reported counts, not delivery volume or failure probability. Postcodes can cover several properties. Incomplete imports may affect trends; this is not evidence of customer or driver fault.</p>
  </section>;
}
