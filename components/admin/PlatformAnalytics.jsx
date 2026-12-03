"use client";
import {useState} from "react";
import {buildPlatformAnalytics,summarizeTrialExpiry} from "../../lib/ui/platformAnalytics";

export default function PlatformAnalytics({snapshot,error,accounts,accountsLoading,accountsError}){
 const [days,setDays]=useState(7);
 const data=error?null:buildPlatformAnalytics(snapshot,days);
 const trials=accountsLoading||accountsError?null:summarizeTrialExpiry(accounts);
 const count=value=>value??"—";
 return <details className="panel mx2-detail" style={{padding:14,marginBottom:16}}>
  <summary>Platform Analytics · recent activity</summary>
  <p className="mx2-caption">Read-only summary of the existing platform monitor and account directory. Activity counts are limited to the returned recent records, not complete historical totals or billing revenue.</p>
  <label>Activity window <select aria-label="Analytics activity window" value={days} onChange={e=>setDays(Number(e.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select></label>
  <section className="saas-admin-summary" aria-label="Recent activity counts">
   <article><span>REGISTRATIONS IN FEED</span><strong>{count(data?.registrations)}</strong></article>
   <article><span>SESSIONS IN FEED</span><strong>{count(data?.sessions)}</strong></article>
   <article><span>USERS WITH RECORDED SESSIONS</span><strong>{count(data?.usersWithSessions)}</strong></article>
   <article><span>IMPORTS IN FEED</span><strong>{count(data?.imports)}</strong></article>
  </section>
  {data?<p className="mx2-caption">Snapshot: {new Date(data.generatedAt).toLocaleString("en-GB",{timeZone:"Europe/London",dateStyle:"medium",timeStyle:"short"})} UK time. These are lower bounds from the bounded feeds; no module-click tracking is collected here.</p>:<p role="status">Activity snapshot unavailable. Counts are not assumed to be zero.</p>}
  <h3>Trial follow-up</h3>
  <section className="saas-admin-summary" aria-label="Trial follow-up counts">
   <article><span>ACTIVE TRIALS</span><strong>{count(trials?.active)}</strong></article>
   <article><span>EXPIRING IN 72 HOURS</span><strong>{count(trials?.expiring)}</strong></article>
   <article><span>EXPIRED · STILL TRIALING</span><strong>{count(trials?.expired)}</strong></article>
   <article><span>UNKNOWN EXPIRY</span><strong>{count(trials?.unknown)}</strong></article>
  </section>
  <p className="mx2-caption">Unique non-suspended workspaces listed in the account directory. Expiring trials are a subset of active trials. No conversion rate is inferred.</p>
  <h3>Recent report types</h3>
  {data?.availability.uploads?<div className="table-wrap"><table className="data-table"><thead><tr><th>Reported type</th><th>Import records</th></tr></thead><tbody>{data.reportTypes.map(row=><tr key={row.name}><td>{row.name}</td><td>{row.count}</td></tr>)}{!data.reportTypes.length&&<tr><td colSpan="2">No imports in the returned feed for this window.</td></tr>}</tbody></table></div>:<p className="mx2-caption">Import feed unavailable.</p>}
 </details>;
}
