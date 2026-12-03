"use client";
import { useState } from "react";
import { calculateRouteCapacity } from "../../lib/scorecards/routeCapacity";

export default function RouteCapacityPlanner({rows,site,period}){
 const [routes,setRoutes]=useState("");
 const [days,setDays]=useState("7");
 const [maxDays,setMaxDays]=useState("5");
 const [entries,setEntries]=useState({});
 const update=(id,key,value)=>setEntries(previous=>({...previous,[id]:{...previous[id],[key]:value}}));
 const result=calculateRouteCapacity({routesPerDay:routes,operationDays:days,maxDays,entries:rows.map(row=>entries[row.id]||{})});
 const numberInput=(label,value,change,min,max)=><label><span>{label} </span><input aria-label={label} type="number" min={min} max={max} step="1" value={value} onChange={e=>change(e.target.value)}/></label>;
 return <details className="panel mx2-detail" style={{marginBottom:12,padding:14}}>
  <summary>Route Capacity & Allocation Planner</summary>
  <p className="mx2-caption">{site} · {period} — Scorecard driver list, not a confirmed current roster. Confirm availability, current eligibility and applicable working/rest limits before planning.</p>
  <div className="scorex3-toolbar">
   {numberInput("Routes per operating day",routes,setRoutes,0,10000)}
   {numberInput("Operating days",days,setDays,1,7)}
   {numberInput("Maximum days per driver",maxDays,setMaxDays,1,7)}
  </div>
  <div className="scorex3-kpi-cards">
   <article><span>Weekly route demand</span><strong>{result.demand??"—"}</strong></article>
   <article><span>Confirmed availability capacity</span><strong>{result.valid?result.capacity:"—"}</strong><small>{result.unknownAvailability} availability entries unknown</small></article>
   <article><span>Manually proposed route-days</span><strong>{result.valid?result.planned:"—"}</strong><small>{result.invalid} proposals exceed limits or need review</small></article>
   <article><span>Remaining demand</span><strong>{result.remaining??"—"}</strong><small>{result.complete?"All entries reviewed":"Provisional — incomplete inputs"}</small></article>
  </div>
  {result.valid&&<p className="mx2-caption">Assumes one route per driver per day and constant daily route demand. Equal-share reference: {result.average==null?"—":result.average.toFixed(2)} days per listed driver. {result.remaining<0?"Proposed days exceed demand.":result.remaining>0?"More proposed days needed.":"Proposed total matches demand."}</p>}
  <div className="table-wrap"><table className="data-table"><thead><tr><th>Driver</th><th>Historical score / tier</th><th>Available days (confirm)</th><th>Proposed days (manual)</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><td>{row.name}</td><td>{row.score==null?"No score":row.score.toFixed(2)} · {row.tier||"Unrated"}</td><td>{numberInput("Available days for "+row.name,entries[row.id]?.available??"",v=>update(row.id,"available",v),0,7)}</td><td>{numberInput("Proposed days for "+row.name,entries[row.id]?.planned??"",v=>update(row.id,"planned",v),0,7)}</td></tr>)}</tbody></table></div>
  <p className="mx2-caption">Planning draft only. Scores are historical context, not automatic decisions about work allocation. Missing data is not penalised. No rota, payroll or driver record is changed; the draft is cleared when leaving this period.</p>
  <button type="button" className="btn ghost" onClick={()=>{setEntries({});setRoutes("");setDays("7");setMaxDays("5");}}>Reset draft</button>
 </details>;
}
