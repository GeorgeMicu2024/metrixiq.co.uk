"use client";
import { useEffect,useState } from "react";
import {DASHBOARD_SECTIONS,dashboardPreferencesKey,normalizeDashboardPreferences,readDashboardPreferences,writeDashboardPreferences} from "../../lib/dashboard/preferences";

export function useDashboardPreferences(userId,organizationId){
 const key=dashboardPreferencesKey(userId,organizationId);
 const [stored,setStored]=useState({key:null,values:normalizeDashboardPreferences(null)});
 const [notice,setNotice]=useState("");
 useEffect(()=>{
  let storage=null;try{storage=window.localStorage;}catch{}
  setStored({key,values:readDashboardPreferences(storage,key)});setNotice("");
  if(!key)return;
  const sync=e=>{if(e.key===key||e.key===null)setStored({key,values:readDashboardPreferences(storage,key)});};
  window.addEventListener("storage",sync);return()=>window.removeEventListener("storage",sync);
 },[key]);
 const values=stored.key===key?stored.values:normalizeDashboardPreferences(null);
 function save(next){
  if(!key)return;
  const normalized=normalizeDashboardPreferences(next);
  setStored({key,values:normalized});
  let storage=null;try{storage=window.localStorage;}catch{}
  setNotice(writeDashboardPreferences(storage,key,normalized)?"Preferences saved on this device.":"Preferences apply for this visit only; browser storage is unavailable.");
 }
 return {values,notice,ready:!!key&&stored.key===key,toggle:id=>save({...values,[id]:!values[id]}),reset:()=>save(null)};
}

export default function DashboardPreferences({preferences,available,compact=false}){
 return <details className={compact?"mx-dashboard-preferences":"mx2-detail"}><summary aria-label="Customise dashboard">{compact?<span aria-hidden="true">⚙</span>: "Customise dashboard"}</summary>
 {compact&&<style>{`.mx-dashboard-preferences{min-width:0;max-width:100%;margin:0 0 6px}.mx-dashboard-preferences>summary{margin-left:auto;width:36px;height:36px;display:grid;place-items:center;cursor:pointer;background:white;border:1px solid #dbe5ee;border-radius:10px;color:#204d5b;font-size:18px;list-style:none}.mx-dashboard-preferences>summary::-webkit-details-marker{display:none}.mx-dashboard-preferences[open]{background:#fff;border:1px solid #dbe5ee;border-radius:12px;padding:10px}.mx-dashboard-preferences[open]>summary{margin-bottom:8px}`}</style>}
 <p className="mx2-caption">Choose the sections you want to see. Preferences are stored on this browser, separately for your account and workspace. They do not grant additional permissions.</p>
 <div style={{display:"flex",flexWrap:"wrap",gap:12}}>{DASHBOARD_SECTIONS.filter(([id])=>available(id)).map(([id,label])=><label key={id} style={{display:"flex",alignItems:"center",gap:6}}><input type="checkbox" checked={preferences.values[id]} disabled={!preferences.ready} onChange={()=>preferences.toggle(id)}/>{label}</label>)}</div>
 <div style={{marginTop:12}}><button type="button" className="btn ghost" disabled={!preferences.ready} onClick={preferences.reset}>Reset dashboard layout</button></div>
 {preferences.notice&&<p role="status" className="mx2-caption">{preferences.notice}</p>}
 </details>;
}
