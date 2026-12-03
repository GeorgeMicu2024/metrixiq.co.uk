"use client";
import {useMemo,useState} from "react";
import {buildConcessionReviewDraft} from "../../lib/analytics/concessionReviewDraft";
export default function ConcessionReviewDraft({groups,period}){
  const [chosen,setChosen]=useState(""),[reviewedEvidence,setReviewedEvidence]=useState(""),[requestedReview,setRequestedReview]=useState(""),[approved,setApproved]=useState(false),[notice,setNotice]=useState("");
  const group=groups.find(g=>g.label===chosen);
  const result=useMemo(()=>{try{return {draft:buildConcessionReviewDraft({group,period,reviewedEvidence,requestedReview,approved}),error:""};}catch(e){return {draft:"",error:e.message};}},[group,period,reviewedEvidence,requestedReview,approved]);
  function reset(){setChosen("");setReviewedEvidence("");setRequestedReview("");setApproved(false);setNotice("");}
  async function copy(){try{await navigator.clipboard.writeText(result.draft);setNotice("Draft copied for manager review.");}catch{setNotice("Clipboard unavailable. Select the draft and copy manually.");}}
  function download(){
    const url=URL.createObjectURL(new Blob([result.draft],{type:"text/plain;charset=utf-8"}));
    const link=document.createElement("a");link.href=url;link.download="MetrixIQ-DNR-Investigation-"+period.end+".txt";document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    setNotice("Draft exported. Verify recipient and evidence before sharing.");
  }
  return <section className="panel" style={{padding:16,marginBottom:12,minWidth:0}}>
    <h2>Customer abuse investigation · evidence review draft</h2>
    <p style={{fontSize:13}}>Prepare a neutral investigation request for Amazon using verified destination evidence. Only shipment references, station, dates, postcode district and your reviewed notes are included. No automatic submission or abuse classification.</p>
    {!groups.length?<p>No repeated verified destinations are available for an investigation draft.</p>:<>
      <label style={{display:"block",marginBottom:10}}>Verified destination<select style={{display:"block",width:"100%"}} aria-label="Investigation destination" value={chosen} onChange={e=>{setChosen(e.target.value);setReviewedEvidence("");setRequestedReview("");setApproved(false);setNotice("");}}><option value="">Select destination</option>{groups.map(g=><option key={g.label} value={g.label}>{g.label} · {g.count} DNR</option>)}</select></label>
      {group&&<>
        <label style={{display:"block",marginBottom:10}}>Evidence reviewed<textarea aria-label="Reviewed investigation evidence" rows={3} maxLength={2000} style={{display:"block",width:"100%"}} placeholder="Verified POD, delivery records and relevant investigation facts. Avoid unnecessary personal information." value={reviewedEvidence} onChange={e=>{setReviewedEvidence(e.target.value);setApproved(false);setNotice("");}}/></label>
        <label style={{display:"block",marginBottom:10}}>Requested review<textarea aria-label="Investigation requested review" rows={2} maxLength={1000} style={{display:"block",width:"100%"}} placeholder="Request review of the documented concessions and any applicable correction." value={requestedReview} onChange={e=>{setRequestedReview(e.target.value);setApproved(false);setNotice("");}}/></label>
        <label style={{display:"flex",alignItems:"start",gap:8,marginBottom:12}}><input type="checkbox" checked={approved} onChange={e=>{setApproved(e.target.checked);setNotice("");}}/>I reviewed the evidence, destination match and shipment references; I will share only with authorised recipients.</label>
        {result.draft?<textarea aria-label="Investigation draft preview" readOnly rows={12} style={{width:"100%",boxSizing:"border-box"}} value={result.draft}/>:<p style={{fontSize:12}}>{result.error}</p>}
        <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:10}}><button className="btn primary" disabled={!result.draft} onClick={copy}>Copy investigation draft</button><button className="btn" disabled={!result.draft} onClick={download}>Export investigation TXT</button><button className="btn" onClick={reset}>Reset investigation</button></div>
        {notice&&<p role="status">{notice}</p>}
      </>}
    </>}
  </section>;
}
