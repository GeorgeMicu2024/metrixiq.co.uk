"use client";
import {useState} from "react";
import {forecastWeekly,historyForecastBaseline,forecastVolumeSensitivity} from "../../lib/finance/financialForecast.mjs";
import {formatGBP} from "../../lib/finance/routeProfitability.mjs";

const initial={routes:"",revenuePerRoute:"",costPerRoute:"",fixedWeeklyCost:""};
const grid={display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,150px),1fr))",gap:12};
const fields=[["routes","Planned routes per week"],["revenuePerRoute","Average revenue per route (£)"],["costPerRoute","Average allocated cost per route (£)"],["fixedWeeklyCost","Additional weekly overhead (£)"]];
const fmtMargin=n=>n===null?"—":n.toFixed(1)+"%";
export default function FinancialForecast({scope,history,dedicated=false}){
 const [inputs,setInputs]=useState(initial);
 const [source,setSource]=useState("");
 const baseline=historyForecastBaseline(history);
 const result=forecastWeekly(inputs);
 const sensitivity=forecastVolumeSensitivity(inputs);
 function useBaseline(){
  if(!baseline)return;
  setInputs(x=>({...x,revenuePerRoute:baseline.revenuePerRoute,costPerRoute:baseline.costPerRoute}));
  setSource(baseline.count+" saved routes · "+baseline.site+" · "+baseline.from+" to "+baseline.to);
 }
 function update(key,value){
  setInputs(x=>({...x,[key]:value}));
  if(key==="revenuePerRoute"||key==="costPerRoute")setSource("");
 }
 const Root=dedicated?"section":"details";
 return <Root className="panel" style={{padding:12,minWidth:0}}>
  {dedicated?<h3 style={{margin:0}}>Weekly forecast</h3>:<summary style={{fontWeight:700,cursor:"pointer"}}>Financial forecasting · What-if planner</summary>}
  <div style={{display:"grid",gap:12,paddingTop:12}}>
   <p>{scope} · Weekly estimates in GBP excluding VAT. Assumes a constant average revenue and allocated cost per route, plus separate additional overhead not already in route costs. No automatic prediction or accounting entry is made.</p>
   {baseline&&<div><button className="btn ghost compact" type="button" onClick={useBaseline}>Use averages from loaded history</button><small style={{display:"block"}}> {baseline.count} saved routes · {baseline.site} · {baseline.from} to {baseline.to}. Dispatch coverage is not verified.</small></div>}
   {source&&<small>Rate assumptions copied from: {source}. Review before using.</small>}
   <div style={grid}>{fields.map(([key,label])=><label key={key} style={{display:"grid",gap:4,minWidth:0}}>{label}<input type="text" inputMode={key==="routes"?"numeric":"decimal"} maxLength={key==="routes"?5:10} placeholder={key==="routes"?"Enter volume":"Enter amount"} value={inputs[key]} onChange={e=>update(key,e.target.value)} style={{width:"100%",minWidth:0,boxSizing:"border-box"}}/></label>)}</div>
   <button type="button" className="btn ghost compact" onClick={()=>{setInputs(initial);setSource("");}}>Reset forecast</button>
   {result.available?<><div aria-live="polite" style={grid}>{[["Projected revenue",result.revenue],["Projected total cost",result.totalCost],["Projected contribution after overhead",result.contribution]].map(([label,value])=><div key={label}><small>{label}</small><h3 style={{overflowWrap:"anywhere",margin:"4px 0"}}>{formatGBP(value)}</h3></div>)}<div><small>Projected margin</small><h3>{fmtMargin(result.margin)}</h3></div></div>
   <div><b>Break-even analysis</b><p>{result.contributionPerRoute<=0?"No positive contribution per additional route at these rates. Increasing volume cannot cover additional overhead.":result.breakEvenRoutes+" routes/week to cover additional overhead at these rates."}</p><p>Break-even revenue per route at planned volume: {result.breakEvenRevenuePerRoute===null?"—":formatGBP(result.breakEvenRevenuePerRoute)}</p></div>
   <h4>Route volume sensitivity</h4><small>Same rate and overhead assumptions; volume rounded to whole routes and capped at 10,000 per week.</small>
   <div style={{overflowX:"auto"}}><table style={{width:"100%",textAlign:"left"}}><thead><tr>{["Scenario","Routes","Revenue","Total cost","Contribution"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{sensitivity.map(r=><tr key={r.delta}><td>{r.delta===0?"Base":(r.delta>0?"+":"")+r.delta+"%"}</td><td>{r.volume}</td><td>{formatGBP(r.revenue)}</td><td>{formatGBP(r.totalCost)}</td><td>{formatGBP(r.contribution)}</td></tr>)}</tbody></table></div></>:<p role="status">{result.reason} Enter zero explicitly for genuinely zero costs.</p>}
  </div>
 </Root>;
}
