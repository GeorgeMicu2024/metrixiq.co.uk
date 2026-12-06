"use client";
import { useState } from "react";
import { calculateRouteCapacity,calculateTierGuide,DEFAULT_TIER_DAYS } from "../../lib/scorecards/routeCapacity";

const title=t=>t.replace(/\b\w/g,c=>c.toUpperCase());
const display=v=>v==null?"—":v;

export default function RouteCapacityPlanner({rows,site,period}){
 const [routes,setRoutes]=useState("");
 const [days,setDays]=useState("7");
 const [maxDays,setMaxDays]=useState("6");
 const [entries,setEntries]=useState({});
 const [policy,setPolicy]=useState({...DEFAULT_TIER_DAYS});
 const update=(id,key,value)=>setEntries(previous=>({...previous,[id]:{...previous[id],[key]:value}}));
 const result=calculateRouteCapacity({routesPerDay:routes,operationDays:days,maxDays,entries:rows.map(row=>entries[row.id]||{})});
 const guide=calculateTierGuide({rows,entries,operationDays:days,maxDays,routesPerDay:routes,policy});
 const numberInput=(label,value,change,min,max,visible=true)=><label className="mx-route-field">{visible&&<span>{label}</span>}<input aria-label={label} type="number" inputMode="numeric" min={min} max={max} step="1" value={value} onChange={e=>change(e.target.value)}/></label>;
 const kpi=(name,value,detail)=><article><span>{name}</span><strong>{display(value)}</strong>{detail&&<small>{detail}</small>}</article>;
 return <details className="panel mx2-detail mx-route-guide" style={{marginBottom:12,padding:14}}>
  <summary>Route Capacity & Allocation Planner</summary>
  <p className="mx2-caption">{site} · {period} — Historical scorecard guidance, not a confirmed roster. Confirm eligibility, availability and working/rest limits individually.</p>
  <div className="scorex3-toolbar">
   {numberInput("Routes per operating day",routes,setRoutes,0,10000)}
   {numberInput("Operating days",days,setDays,1,7)}
   {numberInput("Maximum days per driver",maxDays,setMaxDays,1,7)}
  </div>
  <section className="mx-route-policy" aria-label="Performance planning guide">
   <header><b>Performance planning guide</b><small>Adjust the scenario to suit your operation. Guidance does not allocate shifts.</small></header>
   <div className="mx-route-tier-grid">{guide.groups.map(g=><article key={g.tier}><b>{title(g.tier)}</b>{numberInput(title(g.tier)+" guide days",policy[g.tier],v=>setPolicy(p=>({...p,[g.tier]:v})),0,7,false)}<small>{g.drivers} drivers · {g.potential} guide days</small></article>)}</div>
   <small>{guide.unrated} unrated / unconfigured — manual review, not an automatic reduction.</small>
  </section>
  <div className="scorex3-kpi-cards">
   {kpi("Weekly route demand",result.demand)}
   {kpi("Guide route-days",guide.potential,"Scenario only — availability not assumed")}
   {kpi("Guide gap / surplus",guide.gap,guide.gap==null?"Enter route demand":guide.gap>0?"Additional route-days needed":guide.gap<0?"Potential surplus":"Guide matches demand")}
   {kpi("Theoretical maximum",guide.theoreticalCapacity,"All listed drivers at the selected cap")}
   {kpi("Confirmed availability capacity",result.valid?result.capacity:null,result.unknownAvailability+" availability entries unknown")}
   {kpi("Confirmed guide capacity",guide.confirmedGuide,"Guide capped by confirmed availability")}
   {kpi("Manually proposed route-days",result.valid?result.planned:null,result.invalid+" proposals need review")}
   {kpi("Remaining demand",result.remaining,result.complete?"All entries reviewed":"Provisional — incomplete inputs")}
  </div>
  {result.valid&&result.demand>guide.theoreticalCapacity&&<p role="status" className="mx-route-warning">Demand exceeds the theoretical maximum by {result.demand-guide.theoreticalCapacity} route-days. Additional eligible drivers or lower demand are needed.</p>}
  <p className="mx2-caption">One route per driver per day. Weekly totals do not guarantee daily coverage. Check individual rest requirements and daily coverage separately.</p>
  <div className="mx-route-driver-list">
   <div className="mx-route-driver-head"><b>Driver / tier</b><b>Guide days</b><b>Available days</b><b>Proposed days</b><b>Review</b></div>
   {rows.map(row=>{const g=guide.byId[row.id];return <article key={row.id} className="mx-route-driver">
    <div><b>{row.name}</b><small>{row.score==null?"No score":row.score.toFixed(2)} · {row.tier||"Unrated"}</small></div>
    <div><small className="mx-route-mobile-label">Guide days</small><strong>{display(g.suggested)}</strong>{g.confirmed!=null&&g.confirmed!==g.suggested&&<small>{g.confirmed} after availability</small>}</div>
    {numberInput("Available days for "+row.name,entries[row.id]?.available??"",v=>update(row.id,"available",v),0,7)}
    {numberInput("Proposed days for "+row.name,entries[row.id]?.planned??"",v=>update(row.id,"planned",v),0,7)}
    <button type="button" className="btn ghost compact" disabled={g.confirmed==null} onClick={()=>update(row.id,"planned",String(g.confirmed))}>Use guide</button>
   </article>;})}
  </div>
  <p className="mx2-caption">Planning draft only. Each proposal requires human review; no rota, payroll or driver record is changed. Draft is cleared when leaving this period.</p>
  <button type="button" className="btn ghost" onClick={()=>{setEntries({});setRoutes("");setDays("7");setMaxDays("6");setPolicy({...DEFAULT_TIER_DAYS});}}>Reset draft</button>
  <style>{`
  .mx-route-guide .mx-route-policy{border:1px solid #d8e3eb;border-radius:12px;padding:12px;margin:12px 0}
  .mx-route-policy header{display:flex;flex-direction:column;gap:4px;margin-bottom:12px}
  .mx-route-tier-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin-bottom:8px}
  .mx-route-tier-grid article{display:grid;gap:6px;padding:10px;border:1px solid #d8e3eb;border-radius:10px;background:var(--surface,#f8fafc)}
  .mx-route-guide small{display:block;line-height:1.4}
  .mx-route-guide .mx-route-field{display:flex;flex-direction:column;gap:4px;min-width:0}
  .mx-route-guide .mx-route-field input{width:100%;min-width:0;box-sizing:border-box;padding:9px 10px;border:1px solid #d8e3eb;border-radius:8px;font:inherit;color:inherit;background:transparent}
  .mx-route-driver-head,.mx-route-driver{display:grid;grid-template-columns:minmax(130px,1.4fr) minmax(65px,.6fr) minmax(100px,1fr) minmax(100px,1fr) auto;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid #d8e3eb}
  .mx-route-driver .mx-route-field span{display:none}
  .mx-route-mobile-label{display:none!important}
  .mx-route-warning{padding:10px 12px;border:1px solid #dfbc73;border-radius:10px;background:#fff8e8;color:#744600}
  @media(max-width:700px){.mx-route-driver-head{display:none}.mx-route-driver{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:12px;margin:8px 0;border:1px solid #d8e3eb;border-radius:12px}.mx-route-driver>div:first-child{grid-column:1/-1}.mx-route-driver .mx-route-field span{display:block;font-size:11px}.mx-route-mobile-label{display:block!important}.mx-route-driver button{align-self:end;min-height:40px}.mx-route-tier-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
  `}</style>
 </details>;
}
