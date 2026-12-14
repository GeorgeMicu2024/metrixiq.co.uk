"use client";
import {useEffect,useMemo,useState} from "react";
import {getSupabaseBrowserClient} from "../../lib/supabase/client";
import {readEscalationPdf,rankEscalations} from "../../lib/analyzer/customer-escalations.mjs";
import {displayDriverName} from "../../lib/identity";
const TABLE="customer_escalation_reports";
async function readAll(query){
  const rows=[];
  for(let i=0;;i+=500){const {data,error}=await query().range(i,i+499);if(error)throw error;rows.push(...data);if(data.length<500)return rows;}
}
function week(r){return r.event_year+"-W"+String(r.event_week).padStart(2,"0");}
function name(d){return d.driver?displayDriverName(d.driver):"Unmatched Driver";}
export default function CustomerEscalationsView({organizationId,siteFilter="all",canImport}){
  const [reports,setReports]=useState([]),[drivers,setDrivers]=useState([]),[pending,setPending]=useState([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState(""),[period,setPeriod]=useState("all"),[search,setSearch]=useState(""),[open,setOpen]=useState("");
  const [revision,setRevision]=useState(0);
  useEffect(()=>{let alive=true;setLoading(true);setError("");const s=getSupabaseBrowserClient();
    Promise.all([readAll(()=>s.from(TABLE).select("*").eq("organization_id",organizationId).order("id")),readAll(()=>s.from("drivers").select("id,trid,full_name,site").eq("organization_id",organizationId).order("id"))]).then(([r,d])=>{if(alive){setReports(r);setDrivers(d);}}).catch(e=>{if(alive)setError(e.message||String(e));}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};
  },[organizationId,revision]);
  const scoped=reports.filter(r=>siteFilter==="all"||r.site===siteFilter);
  const periods=[...new Set(scoped.map(week))].sort().reverse();
  const selected=scoped.filter(r=>period==="all"||week(r)===period);
  const ranking=rankEscalations(selected,drivers);
  const shown=ranking.filter(d=>(name(d)+" "+d.trid).toLowerCase().includes(search.toLowerCase()));
  const trendMap=new Map();
  for(const r of [...scoped].sort((a,b)=>a.report_year-b.report_year||a.report_week-b.report_week))for(const t of r.trend||[])trendMap.set(r.dsp+" / "+r.site+" / "+t.week,{site:r.site,dsp:r.dsp,...t});
  const trends=[...trendMap.values()].sort((a,b)=>b.week.localeCompare(a.week)||a.site.localeCompare(b.site));
  async function preview(event){
    const files=[...event.target.files];event.target.value="";if(!files.length)return;
    setBusy(true);setError("");setMessage("");setPending([]);
    const next=[], failures=[];
    for(const file of files)try{const r=await readEscalationPdf(file);next.push({...r,source_file:file.name});}catch(e){failures.push(file.name+": "+e.message);}
    setPending(next);setError(failures.join(" | "));setBusy(false);
  }
  async function save(){
    setBusy(true);setError("");setMessage("");
    const s=getSupabaseBrowserClient(),seen=new Set(),remaining=[];let saved=0,duplicates=0;const failures=[];
    for(const r of pending){
      const key=[r.dsp,r.site,r.report_year,r.report_week].join(":");
      if(seen.has(key)){duplicates++;continue;}
      seen.add(key);
      const {error:e}=await s.from(TABLE).insert({...r,organization_id:organizationId});
      if(!e)saved++;
      else if(e.code==="23505")duplicates++;
      else{failures.push(r.source_file+": "+e.message);remaining.push(r);}
    }
    setPending(remaining);setError(failures.join(" | "));setMessage(saved+" imported · "+duplicates+" duplicate(s) skipped");setBusy(false);setRevision(v=>v+1);
  }
  return <>
    <div className="page-heading scorecard-page-heading"><div><span className="page-kicker">QUALITY & COMPLIANCE</span><h1>Customer Escalations</h1><p>Amazon weekly reports, exact Transporter ID matching and repeat case history.</p></div>{canImport&&<label className="btn primary">Import PDF<input type="file" accept=".pdf,application/pdf" multiple disabled={busy||loading} onChange={preview} style={{maxWidth:190}}/></label>}</div>
    {error&&<div className="panel" role="alert">{error}</div>}{message&&<div className="panel" role="status">{message}</div>}
    {pending.length>0&&<section className="panel"><h2>Review before import</h2><p>Verify station, weeks, driver IDs and counts against the original PDF. Existing report keys will not be overwritten.</p>{pending.map((r,i)=><details key={i} open><summary>{r.source_file} · {r.site} · Report W{r.report_week} / Escalations W{r.event_week} · {r.driver_rows.length} driver rows</summary><p>CE DPMO: {r.trend.at(-1).dpmo}</p>{r.driver_rows.map(row=><p key={row.trid}>{row.trid} · {name(rankEscalations([r],drivers).find(d=>d.trid===row.trid)||{})} · Feedback {row.feedback} · Violations {row.violations.join(", ")||"—"} · Defects {row.defects.join(", ")||"—"} · {row.details}</p>)}</details>)}<button className="btn primary" onClick={save} disabled={busy}>Confirm import</button> <button className="btn" disabled={busy} onClick={()=>setPending([])}>Cancel</button></section>}
    {loading?<p>Loading customer escalations…</p>:<>
    <section className="panel"><div style={{display:"flex",flexWrap:"wrap",gap:16,justifyContent:"space-between"}}><div><b>{selected.length}</b><p>Reports</p></div><div><b>{ranking.length}</b><p>Drivers with reported rows</p></div><div><b>{ranking.filter(d=>d.cases>=2).length}</b><p>Repeat tracking IDs cases</p></div><div><b>{ranking.filter(d=>!d.driver).length}</b><p>Unmatched drivers</p></div></div></section>
    <section className="panel"><h2>Driver escalation tracker</h2><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><select aria-label="Escalation week" value={period} onChange={e=>setPeriod(e.target.value)}><option value="all">All imported weeks</option>{periods.map(w=><option key={w}>{w}</option>)}</select><input aria-label="Search driver" placeholder="Driver name or TRID" value={search} onChange={e=>setSearch(e.target.value)}/></div>
    <p>Cases = distinct tracking IDs in violations or defects; constructive feedback is counted separately. Reported cases are not confirmed misconduct.</p>
    <div style={{overflowX:"auto"}}><table style={{width:"100%",textAlign:"left"}}><thead><tr>{["Driver","Transporter ID","Cases","Feedback","Violations","Defects","History"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{shown.map(d=><tr key={d.trid}><td>{name(d)}</td><td>{d.trid}</td><td>{d.cases}</td><td>{d.feedback}</td><td>{d.violations.size}</td><td>{d.defects.size}</td><td><button className="btn" onClick={()=>setOpen(open===d.trid?"":d.trid)}>View</button></td></tr>)}</tbody></table></div>
    {!shown.length&&<p>No driver rows in the selected imported reports.</p>}
    {shown.filter(d=>d.trid===open).map(d=><div key={d.trid}><h3>{name(d)} · {d.trid}</h3>{d.history.map((h,i)=><div key={i}><b>{h.week} · {h.site}</b><p>Feedback: {h.feedback} · Violations: {h.violations.join(", ")||"—"} · Defects: {h.defects.join(", ")||"—"}</p><p>{h.details}</p></div>)}</div>)}
    </section><section className="panel"><h2>Weekly CE DPMO history</h2><div style={{overflowX:"auto"}}><table style={{width:"100%",textAlign:"left"}}><thead><tr><th>DSP</th><th>Station</th><th>Year-week</th><th>CE DPMO</th></tr></thead><tbody>{trends.map(t=><tr key={t.dsp+t.site+t.week}><td>{t.dsp}</td><td>{t.site}</td><td>{t.week}</td><td>{t.dpmo.toFixed(1)}</td></tr>)}</tbody></table></div></section>
    <section className="panel"><h2>Import history</h2>{scoped.map(r=><p key={r.id}>{r.source_file} · Report {r.report_year}-W{r.report_week} · Events {week(r)}</p>)}</section></>}
  </>;
}
