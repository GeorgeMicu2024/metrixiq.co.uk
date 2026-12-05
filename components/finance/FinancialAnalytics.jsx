"use client";
import { useMemo, useState } from "react";
import { analyzeFinancialHistory, formatGBP } from "../../lib/finance/routeProfitability.mjs";
const labels={driverPay:"Driver pay",fuel:"Fuel",vehicle:"Vehicle",rescue:"Rescue",other:"Other"};
const margin=v=>v===null?"—":v.toFixed(1)+"%";
function ContributionBars({items,label}) {
 const max=Math.max(1,...items.map(x=>Math.abs(x.profit)));
 return <div role="region" aria-label={label} style={{display:"grid",gap:8,maxHeight:360,overflow:"auto"}}>{items.map(x=><div key={x.key} style={{display:"grid",gap:4}}><div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><strong>{x.key}</strong><span>{formatGBP(x.profit)} · {margin(x.margin)}</span></div><div aria-hidden="true" style={{display:"flex",height:10,background:"rgba(128,128,128,.14)",borderRadius:4,overflow:"hidden"}}><div style={{width:"50%",display:"flex",justifyContent:"flex-end",borderRight:"1px solid currentColor"}}>{x.profit<0&&<div style={{background:"#dc2626",width:Math.abs(x.profit)/max*100+"%"}}/>}</div><div style={{width:"50%"}}>{x.profit>0&&<div style={{height:"100%",background:"#15956b",width:x.profit/max*100+"%"}}/>}</div></div><small>{x.included} routes · {x.lossRoutes} loss-making · Revenue {formatGBP(x.revenue)} · Cost {formatGBP(x.cost)}</small></div>)}</div>;
}
export default function FinancialAnalytics({rows,count,driverNames={}}) {
 const [period,setPeriod]=useState("week");
 const report=useMemo(()=>analyzeFinancialHistory(rows,count,period),[rows,count,period]);
 if(!report.available)return <p role="alert">Analytics unavailable: {report.reason}. No partial financial totals are displayed.</p>;
 if(!rows.length)return null;
 return <section aria-label="Financial analytics" style={{display:"grid",gap:18,minWidth:0}}>
  <div><h3>Financial analytics</h3><small>Saved records only; completeness against actual dispatched routes has not been verified. Boundary periods may be partial.</small></div>
  <label>Group by <select value={period} onChange={e=>setPeriod(e.target.value)}><option value="day">Daily</option><option value="week">Weekly (Monday start)</option><option value="month">Monthly</option></select></label>
  <h4>Contribution trend</h4><ContributionBars items={report.byPeriod} label="Contribution by reporting period"/>
  <h4>Station comparison</h4><ContributionBars items={report.bySite} label="Contribution by station"/>
  <h4>Contribution by primary driver</h4>
  <p>Route costs and revenue attributed to the manually confirmed primary driver. Not individual performance, earnings or payroll; unassigned records are included separately.</p>
  <div style={{overflowX:"auto",maxHeight:360}}><table style={{width:"100%",textAlign:"left"}}><thead><tr>{["Primary driver","Routes","Revenue","Cost","Contribution","Margin"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{report.byDriver.map((r,i)=><tr key={r.key}><td>{r.key==="unassigned"?"Unassigned":driverNames[r.key]||("Linked driver "+(i+1)+" · identity unavailable")}</td><td>{r.included}</td><td>{formatGBP(r.revenue)}</td><td>{formatGBP(r.cost)}</td><td>{formatGBP(r.profit)}</td><td>{margin(r.margin)}</td></tr>)}</tbody></table></div>
  <h4>Contribution by station and route code</h4>
  <small>Repeated route codes group only within the same station and the selected date range.</small>
  <div style={{overflowX:"auto",maxHeight:360}}><table style={{width:"100%",textAlign:"left"}}><thead><tr>{["Station","Route","Records","Revenue","Cost","Contribution","Margin"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{report.byRoute.map(r=><tr key={r.key}><td>{r.site}</td><td>{r.routeCode}</td><td>{r.included}</td><td>{formatGBP(r.revenue)}</td><td>{formatGBP(r.cost)}</td><td>{formatGBP(r.profit)}</td><td>{margin(r.margin)}</td></tr>)}</tbody></table></div>
  <h4>Cost breakdown</h4><div style={{display:"grid",gap:8}}>{report.costs.map(c=><div key={c.key}><div style={{display:"flex",justifyContent:"space-between",gap:8}}><span>{labels[c.key]}</span><span>{formatGBP(c.pence)} · {report.summary.cost?(100*c.pence/report.summary.cost).toFixed(1)+"%":"—"}</span></div><div aria-hidden="true" style={{height:8,background:"rgba(128,128,128,.14)",borderRadius:4}}><div style={{height:8,background:"#15956b",width:(report.summary.cost?100*c.pence/report.summary.cost:0)+"%",borderRadius:4}}/></div></div>)}</div>
  <h4>Top 10 loss-making route records</h4>{report.losses.length?<div style={{overflowX:"auto"}}><table style={{width:"100%",textAlign:"left"}}><thead><tr>{["Date","Station","Route","Contribution","Margin"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{report.losses.map(r=><tr key={JSON.stringify([r.site,r.routeDate,r.routeCode])}><td>{r.routeDate}</td><td>{r.site}</td><td>{r.routeCode}</td><td>{formatGBP(r.profit)}</td><td>{margin(r.margin)}</td></tr>)}</tbody></table></div>:<p>No loss-making records in this selection.</p>}
 </section>;
}
