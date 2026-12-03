const array=value=>Array.isArray(value)?value:[];
const timestamp=value=>typeof value==="string"?Date.parse(value):NaN;
const id=value=>typeof value==="string"&&value.trim()?value.trim():null;

// The existing monitor RPC returns bounded recent feeds, not an exhaustive
// analytics ledger. Aggregate only returned evidence and never extrapolate.
export function buildPlatformAnalytics(snapshot,days=7){
 const end=timestamp(snapshot?.generated_at);
 const range=[7,30].includes(days)?days:7;
 if(!Number.isFinite(end))return null;
 const start=end-range*86400000;
 const buckets={registrations:[],logins:[],uploads:[]};
 const timeFields={registrations:"created_at",logins:"session_started_at",uploads:"created_at"};
 const idFields={registrations:"user_id",logins:"session_id",uploads:"id"};
 const availability={};
 for(const name of Object.keys(buckets)){
  availability[name]=Array.isArray(snapshot[name]);
  const seen=new Set();
  for(const row of array(snapshot[name])){
   const time=timestamp(row?.[timeFields[name]]);
   const key=id(row?.[idFields[name]]);
   if(!key||seen.has(key)||!Number.isFinite(time)||time<start||time>end)continue;
   seen.add(key);buckets[name].push(row);
  }
 }
 const types=new Map();
 for(const row of buckets.uploads){
  const type=String(row.detected_report_type||row.file_type||"Unclassified").trim()||"Unclassified";
  types.set(type,(types.get(type)||0)+1);
 }
 return {
  days:range,generatedAt:snapshot.generated_at,availability,
  registrations:availability.registrations?buckets.registrations.length:null,
  sessions:availability.logins?buckets.logins.length:null,
  usersWithSessions:availability.logins?new Set(buckets.logins.map(row=>id(row.user_id)).filter(Boolean)).size:null,
  imports:availability.uploads?buckets.uploads.length:null,
  reportTypes:[...types].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name)),
  complete:false
 };
}

export function summarizeTrialExpiry(accounts,now=Date.now()){
 if(!Array.isArray(accounts)||!Number.isFinite(now))return null;
 const orgs=new Map();
 for(const row of accounts){
  const key=id(row?.organization_id);
  if(key&&!orgs.has(key))orgs.set(key,row);
 }
 const result={active:0,expiring:0,expired:0,unknown:0};
 for(const row of orgs.values()){
  if(row.suspended||row.subscription_status!=="trialing")continue;
  const end=timestamp(row.trial_ends_at);
  if(!Number.isFinite(end)){result.unknown++;continue;}
  if(end<=now){result.expired++;continue;}
  result.active++;
  if(end<=now+72*3600000)result.expiring++;
 }
 return result;
}
