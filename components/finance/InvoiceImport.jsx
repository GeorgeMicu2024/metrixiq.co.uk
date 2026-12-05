"use client";
import { useRef, useState } from "react";
import { INVOICE_HEADERS, INVOICE_TEMPLATE, parseInvoiceMatrix } from "../../lib/finance/invoiceImport.mjs";
import { formatGBP } from "../../lib/finance/routeProfitability.mjs";

export default function InvoiceImport({allowedSites,disabled,onUse,compact=false}) {
 const [preview,setPreview]=useState(null);
 const [error,setError]=useState("");
 const [loading,setLoading]=useState(false);
 const generation=useRef(0);
 const scopeKey=JSON.stringify(allowedSites);
 async function read(file) {
   const request=++generation.current;
   setPreview(null);setError("");setLoading(false);
   if(!file)return;
   if(!/\.(csv|xlsx)$/i.test(file.name)||file.size>1024*1024||!file.size){setError("Choose a CSV or XLSX file up to 1 MB.");return;}
   setLoading(true);
   try{
     const XLSX=await import("xlsx");
     const workbook=XLSX.read(await file.arrayBuffer(),{type:"array",raw:true,cellDates:false,cellFormula:true,sheetRows:102});
     if(workbook.SheetNames.length!==1)throw new Error("Use a single worksheet with one row per route.");
     const sheet=workbook.Sheets[workbook.SheetNames[0]];
     if(!sheet?.["!ref"])throw new Error("Empty worksheet.");
     const bounds=XLSX.utils.decode_range(sheet["!fullref"]||sheet["!ref"]);
     if(bounds.s.r!==0||bounds.s.c!==0||bounds.e.r>100||bounds.e.c>3)throw new Error("Use four columns starting at A1 and no more than 100 data rows.");
     if(Object.entries(sheet).some(([key,cell])=>!key.startsWith("!")&&(cell?.f||cell?.F||cell?.t==="e")))throw new Error("Replace formulas and spreadsheet errors with verified values before import.");
     const matrix=XLSX.utils.sheet_to_json(sheet,{header:1,raw:true,defval:"",blankrows:true});
     const parsed=parseInvoiceMatrix(matrix,allowedSites);
     if(request===generation.current)setPreview({...parsed,scopeKey});
   }catch(e){if(request===generation.current)setError(e.message||"Unable to read invoice export.");}
   finally{if(request===generation.current)setLoading(false);}
 }
 function downloadTemplate(){
   const blob=new Blob([INVOICE_HEADERS.join(",")+"\r\n"],{type:"text/csv;charset=utf-8"});
   const url=URL.createObjectURL(blob);
   const a=document.createElement("a");a.href=url;a.download="metrixiq-route-revenue-template.csv";a.click();URL.revokeObjectURL(url);
 }
 return <section className="panel" style={{padding:12,display:"grid",gap:10,minWidth:0}}>
  <h3 style={compact?{margin:0,fontSize:18}:undefined}>Amazon route revenue import</h3>
  {compact?<><p style={{margin:0,fontSize:13,color:"#64748b"}}>Upload a prepared CSV or XLSX · 1 MB max · up to 100 routes.</p><details><summary style={{cursor:"pointer",fontSize:13}}>File requirements</summary><p>Use the template: one route per row, GBP excluding VAT, dates as YYYY-MM-DD text. Native Amazon invoices/PDFs, credits and multi-line adjustments are not supported. Nothing is saved automatically.</p></details></>:<p>Prepare a CSV or XLSX using the template from your Amazon payment or invoice export. One route per row; GBP excluding VAT; dates as YYYY-MM-DD text. Native Amazon invoice/PDF layouts, credits and multi-line adjustments are not supported. Nothing is saved automatically.</p>}
  <small>Example format (illustrative only): {INVOICE_TEMPLATE.trim().split("\n")[1]}</small>
  <button type="button" className="btn ghost compact" onClick={downloadTemplate}>Download CSV template</button>
  <label style={compact?{display:"grid",gap:8,padding:16,border:"1px dashed #92b9bd",borderRadius:12,background:"#f6fbfb",fontSize:13,fontWeight:700}:undefined}>Choose prepared revenue file<input type="file" accept=".csv,.xlsx" disabled={disabled||loading} onChange={e=>{const f=e.target.files?.[0];e.target.value="";read(f);}}/></label>
  {loading&&<p role="status">Reading file…</p>}
  {error&&<p role="alert">{error}</p>}
  {preview&&preview.scopeKey===scopeKey&&<><p role="status">{preview.rows.length} routes · Revenue {formatGBP(preview.revenuePence)} · Costs not provided</p><div style={{overflowX:"auto",maxHeight:260}}><table style={{width:"100%",textAlign:"left"}}><thead><tr>{["Station","Date","Route","Revenue"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{preview.rows.map(r=><tr key={r.id}><td>{r.site}</td><td>{r.routeDate}</td><td>{r.routeCode}</td><td>{formatGBP(Math.round(Number(r.revenue)*100))}</td></tr>)}</tbody></table></div><p>Using these rows replaces the current unsaved draft. Check each revenue amount against the original statement and complete every cost before saving.</p><div style={{display:"flex",flexWrap:"wrap",gap:8}}><button type="button" className="btn primary" disabled={disabled||loading} onClick={()=>{onUse(preview.rows);setPreview(null);}}>Replace draft with imported routes</button><button type="button" className="btn ghost" onClick={()=>setPreview(null)}>Discard preview</button></div></>}
 </section>;
}
