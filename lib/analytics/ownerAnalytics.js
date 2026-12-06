export const OWNER_RANGES = [
  {id:"today",label:"Today",startDate:"today",endDate:"today"},
  {id:"yesterday",label:"Yesterday",startDate:"yesterday",endDate:"yesterday"},
  {id:"week",label:"Last 7 days",startDate:"6daysAgo",endDate:"today"},
  {id:"month",label:"Last 30 days",startDate:"29daysAgo",endDate:"today"}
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
    {id:"month",start:londonMidnight(now,29),end:now.toISOString()}
  ];
}
export function readMetric(value) {
  if(value===undefined||value===null||value==="")return null;
  const n=Number(value);
  return Number.isSafeInteger(n)&&n>=0?n:null;
}
export function summarizeGAReport(report) {
  if(!report||!Array.isArray(report.metricHeaders)||report.metadata?.subjectToThresholding)return {visitors:null,pageViews:null};
  const names=report.metricHeaders.map(x=>x.name);
  if(!names.includes("totalUsers")||!names.includes("screenPageViews"))return {visitors:null,pageViews:null};
  if(report.rowCount===0||(!report.rows&&!report.rowCount))return {visitors:0,pageViews:0};
  const row=report.rows?.[0]?.metricValues;
  return {visitors:readMetric(row?.[names.indexOf("totalUsers")]?.value),pageViews:readMetric(row?.[names.indexOf("screenPageViews")]?.value)};
}
