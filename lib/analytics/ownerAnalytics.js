export const TRACKING_START_DATE = "2026-12-06";
export const OWNER_RANGES = [
  {id:"today",label:"Today",startDate:"today",endDate:"today"},
  {id:"yesterday",label:"Yesterday",startDate:"yesterday",endDate:"yesterday"},
  {id:"week",label:"Last 7 days",startDate:"6daysAgo",endDate:"today"},
  {id:"month",label:"Last 30 days",startDate:"29daysAgo",endDate:"today"},
  {id:"all",label:"All time",startDate:TRACKING_START_DATE,endDate:"today"}
];

export async function authorizeOwner(client,token,ownerId) {
  if (!token || !ownerId) return false;
  const {data,error}=await client.auth.getUser(token);
  if(error || !data?.user || data.user.id!==ownerId) return false;
  const admin=await client.rpc("is_platform_admin");
  return !admin.error && admin.data===true;
}

export function londonMidnight(date,daysAgo=0) {
  const f=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit"});
  const parts=Object.fromEntries(f.formatToParts(date).map(p=>[p.type,p.value]));
  const nominal=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day)-daysAgo);
  const z=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",timeZoneName:"shortOffset",hour:"2-digit"});
  let t=nominal;
  for(let i=0;i<3;i++){
    const offset=z.formatToParts(new Date(t)).find(p=>p.type==="timeZoneName")?.value;
    const m=/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(offset||"");
    const minutes=m?(m[1]==="-"?-1:1)*(Number(m[2])*60+Number(m[3]||0)):0;
    t=nominal-minutes*60000;
  }
  return new Date(t).toISOString();
}
export function registrationRanges(now=new Date()) {
  const today=londonMidnight(now);
  return [
    {id:"today",start:today,end:now.toISOString()},
    {id:"yesterday",start:londonMidnight(now,1),end:today},
    {id:"week",start:londonMidnight(now,6),end:now.toISOString()},
    {id:"month",start:londonMidnight(now,29),end:now.toISOString()},
    {id:"all",start:"1970-01-01T00:00:00.000Z",end:now.toISOString()}
  ];
}
export function readMetric(value) {
  if(value===undefined||value===null||value==="")return null;
  const n=Number(value);
  return Number.isSafeInteger(n)&&n>=0?n:null;
}
export function summarizeGAReport(report) {
  const fields={visitors:"totalUsers",pageViews:"screenPageViews",newVisitors:"newUsers",sessions:"sessions",activeUsers:"activeUsers"};
  const empty=Object.fromEntries(Object.keys(fields).map(k=>[k,null]));
  if(!report||!Array.isArray(report.metricHeaders)||report.metadata?.subjectToThresholding)return empty;
  const names=report.metricHeaders.map(x=>x.name);
  const noRows=report.rowCount===0||(!report.rows&&!report.rowCount);
  return Object.fromEntries(Object.entries(fields).map(([key,name])=>[key,!names.includes(name)?null:noRows?0:readMetric(report.rows?.[0]?.metricValues?.[names.indexOf(name)]?.value)]));
}
export function summarizeRealtime(report){
  if(!report||!Array.isArray(report.metricHeaders)||report.metadata?.subjectToThresholding)return null;
  const names=report.metricHeaders.map(x=>x.name);
  if(!names.includes("activeUsers")||!names.includes("screenPageViews"))return null;
  const empty=report.rowCount===0||(!report.rows&&!report.rowCount);
  return {activeUsers:empty?0:readMetric(report.rows?.[0]?.metricValues?.[names.indexOf("activeUsers")]?.value),pageViews:empty?0:readMetric(report.rows?.[0]?.metricValues?.[names.indexOf("screenPageViews")]?.value)};
}
export function summarizeBreakdown(report,dimension,metric,allowed){
  if(!report||report.metadata?.subjectToThresholding||report.metadata?.dataLossFromOtherRow)return null;
  const di=report.dimensionHeaders?.findIndex(x=>x.name===dimension)??-1;
  const mi=report.metricHeaders?.findIndex(x=>x.name===metric)??-1;
  if(di<0||mi<0)return null;
  return (report.rows||[]).map(row=>({label:row.dimensionValues?.[di]?.value,count:readMetric(row.metricValues?.[mi]?.value)})).filter(row=>typeof row.label==="string"&&row.count!=null&&allowed(row.label)).slice(0,5);
}
export function registrationVisitorRatio(registrations,visitors){
  return Number.isSafeInteger(registrations)&&registrations>=0&&Number.isSafeInteger(visitors)&&visitors>0?registrations/visitors*100:null;
}
