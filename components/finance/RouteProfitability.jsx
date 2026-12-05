"use client";

import { useState } from "react";
import { calculateRoute, summarizeRoutes, formatGBP, MONEY_FIELDS } from "../../lib/finance/routeProfitability.mjs";

const labels = { revenue: "Revenue", driverPay: "Driver pay", fuel: "Fuel", vehicle: "Vehicle costs", rescue: "Rescue costs", other: "Other costs" };
const empty = id => ({ id, ...Object.fromEntries(MONEY_FIELDS.map(k => [k, ""])) });
const fieldGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,145px),1fr))", gap: 12 };
const marginText = n => n === null ? "—" : n.toFixed(1) + "%";

export default function RouteProfitability({ scope }) {
  const [rows, setRows] = useState([empty(1)]);
  const [nextId, setNextId] = useState(2);
  const summary = summarizeRoutes(rows);
  const update = (id, key, value) => setRows(old => old.map(row => row.id === id ? { ...row, [key]: value } : row));
  const add = () => { if (rows.length >= 100) return; setRows(old => [...old, empty(nextId)]); setNextId(n => n + 1); };
  const reset = () => { setRows([empty(1)]); setNextId(2); };
  return <details className="panel" style={{padding:16, minWidth:0}}>
    <summary style={{cursor:"pointer",fontWeight:700}}>Route Profitability Centre · Scenario calculator</summary>
    <div style={{display:"grid",gap:16,paddingTop:16}}>
      <div><b>{scope}</b><p>Enter one route per card, for the same reporting period. GBP excluding VAT. Include all allocated costs, enter 0 only when a cost is genuinely zero. Values are temporary and not saved or sent to the server.</p></div>
      <div style={fieldGrid} aria-live="polite">
        {[["Revenue",summary.revenue],["Direct costs",summary.cost],["Route contribution",summary.profit]].map(([label,value]) => <div key={label}><small>{label}</small><h3 style={{margin:"4px 0",overflowWrap:"anywhere"}}>{summary.included ? formatGBP(value) : "—"}</h3></div>)}
        <div><small>Contribution margin</small><h3 style={{margin:"4px 0"}}>{marginText(summary.margin)}</h3></div>
      </div>
      <p role="status">{summary.included} complete of {rows.length} routes · {summary.excluded} excluded from totals · {summary.lossRoutes} loss-making complete routes. These are scenario totals, not verified accounts or net profit.</p>
      {rows.map((row,index) => {
        const result = calculateRoute(row);
        return <fieldset key={row.id} style={{border:"1px solid currentColor",borderRadius:12,padding:12,minWidth:0,display:"grid",gap:12}}>
          <legend>Route {index+1}</legend>
          <div style={fieldGrid}>{MONEY_FIELDS.map(key => <label key={key} style={{display:"grid",gap:4,minWidth:0}}><span>{labels[key]} (£)</span><input type="text" inputMode="decimal" maxLength={10} placeholder="0.00" value={row[key]} onChange={e=>update(row.id,key,e.target.value)} style={{width:"100%",minWidth:0,boxSizing:"border-box"}} aria-invalid={row[key]!=="" && !calculateRoute({...row,[key]:row[key]}).complete && result.missing?.includes(key)}/></label>)}</div>
          <div aria-live="polite">{result.complete ? <strong>Contribution: {formatGBP(result.profit)} · Margin: {marginText(result.margin)}</strong> : <small>Enter valid amounts for: {result.missing.map(k=>labels[k]).join(", ")}.</small>}</div>
          <button type="button" className="btn ghost compact" disabled={rows.length===1} onClick={()=>setRows(old=>old.filter(r=>r.id!==row.id))}>Remove route {index+1}</button>
        </fieldset>;
      })}
      <div style={{display:"flex",flexWrap:"wrap",gap:8}}><button className="btn primary" type="button" onClick={add} disabled={rows.length>=100}>Add route</button><button className="btn ghost" type="button" onClick={reset}>Clear scenario</button></div>
    </div>
  </details>;
}
