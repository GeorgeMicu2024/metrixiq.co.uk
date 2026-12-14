"use client";
import {useState} from "react";
import {mentorGroups,mentorMessage,noTripMessage} from "../../lib/mentor-coaching.mjs";
export default function MentorCoachingMessages({rows,threshold,site,period,noTripRows,tripEvidenceComplete,onImage}){
  const [language,setLanguage]=useState("en"),[notice,setNotice]=useState("");
  const groups=mentorGroups(rows,threshold);
  const sections=[
    {id:"below",label:"Below "+threshold,rows:groups.below,message:mentorMessage(groups.below,{group:"below",threshold,site,period,language})},
    {id:"passed",label:threshold+"+",rows:groups.passed,message:mentorMessage(groups.passed,{group:"passed",threshold,site,period,language})},
    {id:"trip",label:"No Trip Recorded",rows:noTripRows,message:noTripMessage(noTripRows,{site,period,language,complete:tripEvidenceComplete})}
  ];
  async function copy(message){try{await navigator.clipboard.writeText(message);setNotice("Message copied. Paste it into WhatsApp.");}catch{setNotice("Clipboard unavailable. Select and copy the message manually.");}}
  async function share(message){try{if(navigator.share){await navigator.share({text:message});return;}await copy(message);}catch(e){if(e.name!=="AbortError")setNotice("Sharing failed. Copy the message instead.");}}
  return <section style={{width:"100%",borderTop:"1px solid #dbe3ef",paddingTop:12}}>
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><div><strong>Smart eMentor coaching</strong><p style={{margin:"4px 0",fontSize:12}}>Messages use reported risk categories and counts for the selected site and period. Hidden score rows are excluded; messages cover the entire selected site, not the search filter. No external AI service.</p></div><select aria-label="Message language" value={language} onChange={e=>{setLanguage(e.target.value);setNotice("");}}><option value="en">English</option><option value="ro">Română</option></select></div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,300px),1fr))",gap:10,marginTop:10}}>
    {sections.filter(s=>s.id!=="trip"||s.rows.length).map(s=><div key={s.id} style={{border:"1px solid #dbe3ef",borderRadius:10,padding:12,minWidth:0}}><strong>{s.label} · {s.rows.length}</strong><textarea aria-label={s.label+" message"} readOnly value={s.message||"No drivers in this group."} rows={8} style={{width:"100%",boxSizing:"border-box",margin:"8px 0",resize:"vertical",fontSize:13}}/><div style={{display:"flex",gap:6,flexWrap:"wrap"}}>{s.id!=="trip"&&<button type="button" className="btn mentor-download" disabled={!s.rows.length} onClick={()=>{try{onImage(s.rows);setNotice(s.label+" image downloaded.");}catch(e){setNotice(e.message||"Image export failed.");}}}>Download image</button>}<button type="button" className="btn" disabled={!s.message} onClick={()=>copy(s.message)}>Copy message</button><button type="button" className="btn mentor-whatsapp" disabled={!s.message} onClick={()=>share(s.message)}>Share message</button></div></div>)}
    </div>{notice&&<p role="status">{notice}</p>}
  </section>;
}
