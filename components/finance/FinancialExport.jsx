"use client";
import {useEffect,useRef,useState} from "react";
import {buildFinanceExport,financeCsv} from "../../lib/finance/financialExport.mjs";

function download(blob,name){
 const url=URL.createObjectURL(blob);
 try{
  const link=document.createElement("a");link.href=url;link.download=name;
  document.body.appendChild(link);link.click();link.remove();
 }finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
export default function FinancialExport({history,driverNames,disabled=false}){
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const mounted=useRef(true);
 const running=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 async function run(kind){
  if(disabled||running.current)return;
  running.current=true;setBusy(true);setError("");
  try{
   const report=buildFinanceExport(history,driverNames);
   if(kind==="csv"){
    download(new Blob([financeCsv(report.sheets.Routes)],{type:"text/csv;charset=utf-8"}),report.filename+"-routes.csv");
   }else{
    const XLSX=await import("xlsx");
    if(!mounted.current)return;
    const workbook=XLSX.utils.book_new();
    for(const [name,rows] of Object.entries(report.sheets)){
     const sheet=XLSX.utils.aoa_to_sheet(rows);
     sheet["!cols"]=rows[0].map((_,i)=>({wch:Math.min(45,Math.max(16,...rows.map(r=>String(r[i]??"").length+2)))}));
     XLSX.utils.book_append_sheet(workbook,sheet,name);
    }
    const bytes=XLSX.write(workbook,{bookType:"xlsx",type:"array"});
    download(new Blob([bytes],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),report.filename+".xlsx");
   }
  }catch(e){if(mounted.current)setError(e.message||"Export failed.");}
  finally{running.current=false;if(mounted.current)setBusy(false);}
 }
 return <section aria-label="Export financial reports" style={{display:"grid",gap:8}}>
  <h4>Export financial reports</h4>
  <small>Downloads contain the selected saved records, including financial amounts and available driver names. Share only with authorized recipients. Excel includes Summary, Routes, Stations, Weeks and Costs; CSV includes detailed route records.</small>
  <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
   <button type="button" className="btn ghost" disabled={disabled||busy} onClick={()=>run("csv")}>Download CSV</button>
   <button type="button" className="btn primary" disabled={disabled||busy} onClick={()=>run("xlsx")}>{busy?"Preparing…":"Download Excel"}</button>
  </div>
  {error&&<p role="alert">{error}</p>}
 </section>;
}
