import {parseTrustedConcessionsFile} from "../data/concessions.js";

const norm=v=>String(v??"").trim().toUpperCase();
const DAY=86400000;
function isoWeek(year,week){
  const n=Number(String(week).replace(/^W/i,""));
  if(!Number.isInteger(year)||year<1900||year>9999||!Number.isInteger(n)||n<1||n>53)return null;
  const jan4=new Date(Date.UTC(year,0,4));
  const monday=new Date(jan4.getTime()-((jan4.getUTCDay()+6)%7)*DAY+(n-1)*7*DAY);
  const thursday=new Date(monday.getTime()+3*DAY);
  if(thursday.getUTCFullYear()!==year)return null;
  return {start:monday.toISOString().slice(0,10),end:new Date(monday.getTime()+6*DAY).toISOString().slice(0,10)};
}
const deliveryFile=name=>{
  const m=String(name??"").trim().match(/^DSP_Delivery_Concessions_DZM1_(\d{4})-W(\d{2})(?:\s*\(\d+\))?\.csv$/i);
  return m?{site:"DZM1",year:Number(m[1]),week:"W"+m[2]}:null;
};
const scopeAllows=(row,site,scope)=>row.organization_id===scope.organizationId&&(!scope.allowedSites?.length||scope.allowedSites.map(norm).includes(site))&&(norm(scope.site||"ALL")==="ALL"||norm(scope.site)===site);

// Whole imported report weeks only. No date inference from upload timestamps.
// Reconcile overlapping DZM1 reports at driver/week level, never sum both.
export function buildWeeklyConcessionCoverage(snapshots,deliveryRows,scope){
  const map=new Map(),partial=new Set(),unknown=new Set();
  function add(row,delivery){
    const site=delivery?"DZM1":norm(row.site);
    if(!scopeAllows(row,site,scope))return;
    const source=delivery?deliveryFile(row.source_file):parseTrustedConcessionsFile(row.source_file);
    const date=source&&isoWeek(source.year,source.week);
    if(!date||source.site!==site||norm(row.week_label)!==source.week){unknown.add(site+"|"+norm(row.week_label));return;}
    if(date.end<scope.start||date.start>scope.end)return;
    const reportKey=site+"|"+source.year+"-"+source.week;
    if(date.start<scope.start||date.end>scope.end){partial.add(reportKey);return;}
    const driver=norm(row.driver_trid);
    const value=Number(delivery?row.concessions_count:row.dnr);
    if(!driver||!Number.isSafeInteger(value)||value<0)return;
    const key=reportKey+"|"+driver;
    const group=map.get(key)||{site,reportKey,base:null,extra:null};
    const field=delivery?"extra":"base";
    const stamp=String(row.updated_at||"");
    if(!group[field]||stamp>=group[field].stamp)group[field]={value,stamp};
    map.set(key,group);
  }
  for(const row of snapshots||[])add(row,false);
  for(const row of deliveryRows||[])add(row,true);
  const bySite=new Map(),reports=new Set();
  for(const group of map.values()){
    reports.add(group.reportKey);
    const value=Math.max(group.base?.value??0,group.extra?.value??0);
    bySite.set(group.site,(bySite.get(group.site)||0)+value);
  }
  const sites=[...bySite].map(([site,count])=>({site,count})).sort((a,b)=>b.count-a.count||a.site.localeCompare(b.site));
  return {total:sites.reduce((n,row)=>n+row.count,0),sites,reportCount:reports.size,partialReports:partial.size,unverifiedReports:unknown.size};
}

async function pages(supabase,table,columns,scope,{delivery=false}={}){
  const site=norm(scope.site||"ALL"),allowed=[...new Set((scope.allowedSites||[]).map(norm))];
  if(!scope.organizationId||site!=="ALL"&&allowed.length&&!allowed.includes(site))throw Error("Invalid station scope.");
  if(delivery&&(site!=="ALL"&&site!=="DZM1"||allowed.length&&!allowed.includes("DZM1")))return [];
  const out=[];
  for(let page=0;page<200;page++){
    let q=supabase.from(table).select(columns).eq("organization_id",scope.organizationId);
    if(!delivery){if(site!=="ALL")q=q.eq("site",site);else if(allowed.length)q=q.in("site",allowed);}
    if(scope.signal)q=q.abortSignal(scope.signal);
    q=delivery?q.order("week_label").order("driver_trid"):q.order("id");
    const {data,error}=await q.range(page*500,page*500+499);
    if(error)throw error;
    out.push(...(data||[]));
    if(!data||data.length<500)return out;
  }
  throw Error("Weekly history is too large for complete coverage.");
}
export async function fetchWeeklyConcessionCoverage(supabase,scope){
  const snapshots=await pages(supabase,"concessions_weekly_snapshots","id,organization_id,site,week_label,driver_trid,dnr,source_file,updated_at",scope);
  // DZM1's supplemental aggregate is accessible only to permitted managers.
  // A denied or unavailable supplemental source does not invalidate the base report.
  let deliveryRows=[],supplementalUnavailable=false;
  if(scope.includeSupplemental){
    try{deliveryRows=await pages(supabase,"dzm1_delivery_concessions_weekly","organization_id,week_label,driver_trid,concessions_count,source_file,updated_at",scope,{delivery:true});}
    catch(error){if(scope.signal?.aborted)throw error;supplementalUnavailable=true;}
  }
  return {...buildWeeklyConcessionCoverage(snapshots,deliveryRows,scope),supplementalUnavailable};
}
