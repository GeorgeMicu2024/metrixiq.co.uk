"use client";
import {useState} from "react";
import {APPEAL_TYPES,buildExemptionDraft} from "../../lib/evidence/exemptionDraft";

export default function ExemptionBuilder({siteFilter="all",incidents=[]}){
 const [fields,setFields]=useState({type:"DCR",site:siteFilter==="all"?"":siteFilter,period:"",facts:"",evidence:"",explanation:"",request:"",incidentId:""});
 const [notice,setNotice]=useState("");
 const change=(key,value)=>{setFields(previous=>({...previous,[key]:value,...(key==="site"?{incidentId:""}:{})}));setNotice("");};
 const site=siteFilter==="all"?fields.site.trim().toUpperCase():siteFilter;
 const related=incidents.filter(item=>site&&String(item.site||"").trim().toUpperCase()===site);
 const incident=related.find(item=>String(item.id)===fields.incidentId);
 const result=buildExemptionDraft({...fields,site,incidentReference:incident?String(incident.id):""});
 async function copy(){
  if(!result.ready)return;
  try{await navigator.clipboard.writeText(result.text);setNotice("Draft copied. Review and attach supporting evidence before submitting.");}
  catch{setNotice("Clipboard unavailable. Select and copy the draft manually.");}
 }
 function download(){
  if(!result.ready)return;
  const url=URL.createObjectURL(new Blob([result.text],{type:"text/plain;charset=utf-8"}));
  const link=document.createElement("a");link.href=url;link.download="MetrixIQ-Appeal-"+fields.type+"-"+site+"-"+fields.period+".txt";link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  setNotice("Draft exported. Evidence files are not included.");
 }
 return <details className="panel mx2-detail" style={{padding:14,marginBottom:14}}>
  <summary>Exemption & Scorecard Appeal Builder</summary>
  <p className="mx2-caption">Prepare an evidence-based request for review. No automatic exemption, external submission or change to scorecard records. Only include facts and evidence you have checked.</p>
  <div className="incidentv4-form">
   <label><span>Metric</span><select aria-label="Appeal metric" value={fields.type} onChange={e=>change("type",e.target.value)}>{APPEAL_TYPES.map(type=><option key={type}>{type}</option>)}</select></label>
   <label><span>Station</span><input aria-label="Appeal station" value={site} disabled={siteFilter!=="all"} placeholder="DZM1" onChange={e=>change("site",e.target.value)}/></label>
   <label><span>Reporting week</span><input aria-label="Appeal reporting week" type="week" value={fields.period} onChange={e=>change("period",e.target.value)}/></label>
   <label><span>Related incident (optional)</span><select aria-label="Related incident" value={incident?fields.incidentId:""} onChange={e=>change("incidentId",e.target.value)}><option value="">No linked incident</option>{related.map(item=><option key={item.id} value={item.id}>{item.title||"Incident"} · {item.week_label||"Unspecified week"}</option>)}</select></label>
   <label className="wide"><span>Observed result / discrepancy</span><textarea aria-label="Observed discrepancy" value={fields.facts} onChange={e=>change("facts",e.target.value)} placeholder="Enter the exact observed result and what needs checking."/></label>
   <label className="wide"><span>Evidence references</span><textarea aria-label="Appeal evidence references" value={fields.evidence} onChange={e=>change("evidence",e.target.value)} placeholder="Verified report name, relevant tracking IDs, route ID, incident or documented exception. Attach files separately."/></label>
   <label className="wide"><span>Operational explanation (optional)</span><textarea aria-label="Operational explanation" value={fields.explanation} onChange={e=>change("explanation",e.target.value)} placeholder="Describe relevant circumstances, distinguishing known facts from your assessment."/></label>
   <label className="wide"><span>Requested action</span><textarea aria-label="Requested review" value={fields.request} onChange={e=>change("request",e.target.value)} placeholder="Review the result and assess eligibility for a correction or exemption."/></label>
   <label className="wide"><span>Review draft</span><textarea aria-label="Exemption draft preview" readOnly value={result.text} rows={15}/></label>
   <div className="wide"><p className="mx2-caption">{result.ready?"Required fields supplied. Verify accuracy and eligibility before submitting.":"Required: "+result.missing.join(", ")}</p><div className="incidentv4-form-actions"><button type="button" className="btn primary" disabled={!result.ready} onClick={copy}>Copy appeal draft</button><button type="button" className="btn ghost" disabled={!result.ready} onClick={download}>Export TXT</button><button type="button" className="btn ghost" onClick={()=>{setFields({type:"DCR",site:siteFilter==="all"?"":siteFilter,period:"",facts:"",evidence:"",explanation:"",request:"",incidentId:""});setNotice("");}}>Reset draft</button></div>{notice&&<p role="status">{notice}</p>}</div>
  </div>
 </details>;
}
