"use client";
import { useEffect, useRef, useState } from "react";
import { calculateRoute, summarizeRoutes, formatGBP, MONEY_FIELDS, DB_MONEY_FIELDS, financialPayload, fromFinancialRecord, isRouteDate, toPence, validDriverId } from "../../lib/finance/routeProfitability.mjs";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import FinancialAnalytics from "./FinancialAnalytics";
import InvoiceImport from "./InvoiceImport";
import FinancialExport from "./FinancialExport";
import FinancialForecast from "./FinancialForecast";

const labels = { revenue:"Revenue", driverPay:"Driver pay", fuel:"Fuel", vehicle:"Vehicle costs", rescue:"Rescue costs", other:"Other costs" };
const empty = (id,site="") => ({id,site,routeDate:"",routeCode:"",driverId:"",...Object.fromEntries(MONEY_FIELDS.map(k=>[k,""]))});
const grid = {display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,145px),1fr))",gap:12};
const field = {width:"100%",minWidth:0,boxSizing:"border-box"};
const marginText = n=>n===null?"—":n.toFixed(1)+"%";
const columns = ["id","site","route_date","route_code","driver_id",...Object.values(DB_MONEY_FIELDS)].join(",");
function Totals({rows}) {
 const s=summarizeRoutes(rows);
 return <><div style={grid} aria-live="polite">{[["Revenue",s.revenue],["Direct costs",s.cost],["Route contribution",s.profit]].map(([label,value])=><div key={label}><small>{label}</small><h3 style={{margin:"4px 0",overflowWrap:"anywhere"}}>{s.included?formatGBP(value):"—"}</h3></div>)}<div><small>Contribution margin</small><h3 style={{margin:"4px 0"}}>{marginText(s.margin)}</h3></div></div><p>{s.included} complete of {rows.length} routes · {s.excluded} excluded · {s.lossRoutes} loss-making</p></>;
}
export default function RouteProfitability({scope,organizationId,sites=[],siteFilter="all",drivers=[],dedicated=false}) {
 const allowedSites=[...new Set(sites.map(s=>String(s).trim().toUpperCase()).filter(s=>/^[A-Z]{2,5}\d{1,3}$/.test(s)))].filter(s=>siteFilter==="all"||s===siteFilter);
 const defaultSite=allowedSites.length===1?allowedSites[0]:"";
 const driverOptions=[...new Map(drivers.filter(d=>validDriverId(d.dbId)&&d.name&&d.name!=="Unresolved identity").map(d=>[d.dbId,{id:d.dbId,name:d.name,site:String(d.site||"").trim().toUpperCase(),reference:d.id||""}])).values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
 const driverNames=Object.fromEntries(driverOptions.map(d=>[d.id.toLowerCase(),d.name+(d.reference?" · "+d.reference:"")]));
 const [tab,setTab]=useState("routes");
 const Root=dedicated?"section":"details";
 const [rows,setRows]=useState([empty(1,defaultSite)]);
 const [nextId,setNextId]=useState(2);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 const [error,setError]=useState("");
 const [confirmSave,setConfirmSave]=useState(false);
 const [from,setFrom]=useState("");
 const [to,setTo]=useState("");
 const [historySite,setHistorySite]=useState(defaultSite);
 const [history,setHistory]=useState(null);
 const [loading,setLoading]=useState(false);
 const request=useRef(null);
 const saving=useRef(false);
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;request.current?.abort();};},[]);
 const update=(id,key,value)=>{setConfirmSave(false);setRows(old=>old.map(row=>row.id===id?{...row,[key]:value,...(key==="site"?{driverId:""}:{})}:row));};
 const reset=()=>{setRows([empty(1,defaultSite)]);setNextId(2);setConfirmSave(false);};
 const add=()=>{if(rows.length>=100)return;setConfirmSave(false);setRows(old=>[...old,empty(nextId,defaultSite)]);setNextId(n=>n+1);};
 const clearHistory=()=>{request.current?.abort();request.current=null;setHistory(null);setLoading(false);};
 async function save(){
   if(saving.current||!confirmSave)return;
   setError("");setMessage("");setConfirmSave(false);
   let payload;
   try{payload=financialPayload(rows,organizationId,allowedSites);}catch(e){setError(e.message);return;}
   saving.current=true;setBusy(true);
   try{
     const {error:failure}=await getSupabaseBrowserClient().from("route_financial_entries").insert(payload);
     if(failure){if(failure.code==="23505")throw new Error("A route already exists for that station and date. No records were overwritten.");throw new Error("Save failed. Check your finance permissions and connection, then reload the history before retrying.");}
     if(!mounted.current)return;
     setMessage(payload.length+" route record(s) saved. Existing records were not changed.");reset();clearHistory();
   }catch(e){if(mounted.current)setError(e.message||"Unable to confirm the save. Reload history before retrying.");}
   finally{saving.current=false;if(mounted.current)setBusy(false);}
 }
 async function load(){
   clearHistory();setError("");setMessage("");
   if(!organizationId||!allowedSites.length||!isRouteDate(from)||!isRouteDate(to)||from>to||(historySite&&!allowedSites.includes(historySite))){setError("Select a valid station and start/end date.");return;}
   const controller=new AbortController();request.current=controller;setLoading(true);
   try{
     const {data,error:failure,count}=await getSupabaseBrowserClient().from("route_financial_entries").select(columns,{count:"exact"}).eq("organization_id",organizationId).in("site",historySite?[historySite]:allowedSites).gte("route_date",from).lte("route_date",to).order("route_date",{ascending:false}).order("site").order("route_code").limit(1000).abortSignal(controller.signal);
     if(failure||count===null||count===undefined)throw new Error("Unable to verify financial history. Check access and connection.");
     if(!controller.signal.aborted&&mounted.current)setHistory({rows:(data||[]).map(fromFinancialRecord),count,from,to,site:historySite||scope});
   }catch(e){if(!controller.signal.aborted&&mounted.current)setError(e.message||"Unable to load financial history.");}
   finally{if(request.current===controller&&mounted.current){request.current=null;setLoading(false);}}
 }
 return <Root className={dedicated?"route-finance-centre finance-page":"panel route-finance-centre"} style={{padding:16,minWidth:0}}>
  <style>{`/* Keep intrinsic widths inside the finance module without hiding document overflow. */
.finance-page{background:#fff;border:1px solid #dbe5ee;border-radius:16px;color:#13263a}
.finance-page h1{font-size:clamp(20px,3vw,28px);margin:0 0 5px;letter-spacing:-.035em}
.finance-page .finance-subtitle{font-size:13px;color:#64748b;margin:0}
.finance-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:16px 0 0;padding:5px;background:#f2f6f7;border-radius:12px}
.finance-tabs button{flex:1 1 120px;min-height:40px;padding:8px 12px;border:0;border-radius:8px;color:#486171;background:transparent;font-size:13px;font-weight:700;cursor:pointer}
.finance-tabs button[aria-pressed=true]{background:#0c6470;color:white;box-shadow:0 2px 6px #0b33491c}
.finance-page [hidden]{display:none!important}
.finance-page :where(p,small){line-height:1.5}
.finance-page .finance-section{min-width:0;display:grid;gap:14px}
.finance-page .finance-section>h3{margin:0;font-size:17px}
.finance-page fieldset{border-color:#dbe5ee!important}
.finance-page fieldset legend{font-weight:700;font-size:14px;color:#183b4c}
@media(max-width:600px){.finance-page{padding:12px!important}.finance-tabs button{flex-basis:42%;font-size:12px;padding:8px 4px}}
.route-finance-centre { min-width:0; max-width:100%; box-sizing:border-box; overflow-wrap:anywhere; }
.route-finance-centre :where(div,section,details,fieldset,label,summary) { min-width:0; max-width:100%; box-sizing:border-box; }
.route-finance-centre :where(input,select,button) { min-width:0; max-width:100%; box-sizing:border-box; }
.route-finance-centre button.btn, .route-finance-centre summary { white-space:normal; overflow-wrap:anywhere; }
.route-finance-centre input[type=file] { width:100%; }
.route-finance-centre input[type=date] { min-inline-size:0; max-inline-size:100%; }
.route-finance-centre :where(label) { display:block; }
@media (max-width:600px) {
  .route-finance-centre > div,
  .route-finance-centre div[style*="display: grid"]:not([style*="grid-template-columns"]) { grid-template-columns:minmax(0,1fr); }
}
`}</style>
  {dedicated?<><header><h1>Route Profitability Centre</h1><p className="finance-subtitle">{scope} · GBP excluding VAT</p></header><nav className="finance-tabs" aria-label="Finance sections">{[["routes","Route costs"],["import","Revenue import"],["history","History & reports"],["forecast","Forecast"]].map(([id,label])=><button type="button" key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</nav></>:<summary style={{cursor:"pointer",fontWeight:700}}>Route Profitability Centre</summary>}
  <div style={{display:"grid",gap:16,paddingTop:16}}>
   {!dedicated&&<div><b>{scope}</b><p>GBP excluding VAT. Include all allocated costs; enter 0 only when a cost is genuinely zero. Route contribution is not verified net profit. Drafts remain temporary until you confirm Save.</p></div>}
   <div className="finance-section" hidden={dedicated&&tab!=="forecast"}><FinancialForecast dedicated={dedicated} key={JSON.stringify([history?.site,history?.from,history?.to,history?.count])} scope={history?.site||scope} history={history}/></div>
   <div className="finance-section" hidden={dedicated&&tab!=="import"}><InvoiceImport compact={dedicated} allowedSites={allowedSites} disabled={busy} onUse={imported=>{if(saving.current)return;setConfirmSave(false);setError("");setMessage("");setRows(imported);setNextId(imported.length+1);if(dedicated)setTab("routes");}}/></div>
   <div className="finance-section" hidden={dedicated&&tab!=="routes"}>{dedicated&&<p className="finance-subtitle">Complete all costs; enter zero only when applicable. Contribution is not net profit. Confirm Save to store your draft.</p>}<Totals rows={rows}/>
   {rows.map((row,index)=>{
     const result=calculateRoute(row);
     return <fieldset disabled={busy} key={row.id} style={{border:"1px solid currentColor",borderRadius:12,padding:12,minWidth:0,display:"grid",gap:12}}>
      <legend>Route {index+1}</legend>
      <div style={grid}><label>Station<select style={field} value={row.site} onChange={e=>update(row.id,"site",e.target.value)}><option value="">Select station</option>{allowedSites.map(s=><option key={s}>{s}</option>)}</select></label><label>Route date<input style={field} type="date" value={row.routeDate} onChange={e=>update(row.id,"routeDate",e.target.value)}/></label><label>Route code<input style={field} maxLength={40} placeholder="CA_A12" value={row.routeCode} onChange={e=>update(row.id,"routeCode",e.target.value.toUpperCase())}/></label></div>
      <label>Primary driver (optional)<select style={field} value={row.driverId} onChange={e=>update(row.id,"driverId",e.target.value)}><option value="">Unassigned / not confirmed</option>{driverOptions.filter(d=>d.site===row.site).map(d=><option key={d.id} value={d.id}>{d.name}{d.reference?" · "+d.reference:""}</option>)}</select></label><small>Only available site-scoped scorecard identities are listed. Confirm the actual driver manually; leave unassigned if uncertain.</small>
      <div style={grid}>{MONEY_FIELDS.map(key=><label key={key} style={{display:"grid",gap:4,minWidth:0}}><span>{labels[key]} (£)</span><input type="text" inputMode="decimal" maxLength={10} placeholder="0.00" value={row[key]} onChange={e=>update(row.id,key,e.target.value)} style={field} aria-invalid={row[key]!==""&&toPence(row[key])===null}/></label>)}</div>
      <div aria-live="polite">{result.complete?<strong>Contribution: {formatGBP(result.profit)} · Margin: {marginText(result.margin)}</strong>:<small>Enter valid amounts for: {result.missing.map(k=>labels[k]).join(", ")}.</small>}</div>
      <button type="button" className="btn ghost compact" disabled={rows.length===1||busy} onClick={()=>{setConfirmSave(false);setRows(old=>old.filter(r=>r.id!==row.id));}}>Remove route {index+1}</button>
     </fieldset>;
   })}
   <div style={{display:"flex",flexWrap:"wrap",gap:8}}><button className="btn ghost" type="button" onClick={add} disabled={busy||rows.length>=100}>Add route</button><button className="btn ghost" type="button" onClick={reset} disabled={busy}>Clear draft</button><button className="btn primary" type="button" disabled={busy||!allowedSites.length} onClick={()=>{try{financialPayload(rows,organizationId,allowedSites);setError("");setConfirmSave(true);}catch(e){setError(e.message);}}}>{busy?"Saving…":"Review & save"}</button></div>
   {confirmSave&&<div className="panel" style={{padding:12}}><p>Confirm saving {rows.length} route record(s). Saved records cannot currently be edited or deleted through this module.</p><button className="btn primary" type="button" onClick={save} disabled={busy}>Confirm save</button> <button className="btn ghost" type="button" onClick={()=>setConfirmSave(false)}>Cancel</button></div>}
   </div>
   <div className="finance-section" hidden={dedicated&&tab!=="history"}><h3>Financial history</h3>
   <div style={grid}><label>Station<select style={field} value={historySite} onChange={e=>{clearHistory();setHistorySite(e.target.value);}}><option value="">All selected stations</option>{allowedSites.map(s=><option key={s}>{s}</option>)}</select></label><label>From<input style={field} type="date" value={from} onChange={e=>{clearHistory();setFrom(e.target.value);}}/></label><label>To<input style={field} type="date" value={to} onChange={e=>{clearHistory();setTo(e.target.value);}}/></label></div>
   <button className="btn ghost" type="button" disabled={loading||busy||!allowedSites.length} onClick={load}>{loading?"Loading…":"Load records"}</button>

   {history&&<div><p>{history.site} · {history.from} to {history.to} · {history.count} records</p>{history.count!==history.rows.length?<p role="alert">Only {history.rows.length} of {history.count} records returned. Totals are withheld; shorten the date range.</p>:history.rows.length?<Totals rows={history.rows}/>:<p>No accessible records for this period.</p>}
   {history.count===history.rows.length&&history.rows.length>0&&<><FinancialExport history={history} driverNames={driverNames} disabled={busy||loading}/><FinancialAnalytics rows={history.rows} count={history.count} driverNames={driverNames}/></>}
   <div style={{overflowX:"auto"}}><table style={{width:"100%",textAlign:"left"}}><thead><tr>{["Date","Station","Route","Primary driver","Revenue","Cost","Contribution","Margin"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{history.rows.map(row=>{const r=calculateRoute(row);return <tr key={JSON.stringify([row.site,row.routeDate,row.routeCode])}><td>{row.routeDate}</td><td>{row.site}</td><td>{row.routeCode}</td><td>{row.driverId?(driverNames[row.driverId.toLowerCase()]||"Linked driver · identity unavailable"):"Unassigned"}</td><td>{r.complete?formatGBP(r.revenue):"—"}</td><td>{r.complete?formatGBP(r.cost):"—"}</td><td>{r.complete?formatGBP(r.profit):"—"}</td><td>{r.complete?marginText(r.margin):"—"}</td></tr>;})}</tbody></table></div></div>}
   </div>
   {message&&<p role="status">{message}</p>}{error&&<p role="alert" className="mgrv2-notice error">{error}</p>}
  </div>
 </Root>;
}
