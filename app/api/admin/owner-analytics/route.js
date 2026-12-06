import { createClient } from "@supabase/supabase-js";
import { authorizeOwner,registrationRanges } from "../../../../lib/analytics/ownerAnalytics";
import { readWebsiteTraffic } from "../../../../lib/analytics/ownerAnalyticsServer";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"cache-control":"private, no-store","vary":"Authorization"};
const respond=(data,status=200)=>Response.json(data,{status,headers});

export async function GET(request) {
  const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if(!token)return respond({error:"Authentication required"},401);
  const ownerId=process.env.OWNER_ANALYTICS_USER_ID;
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if(!ownerId||!url||!key)return respond({error:"Not authorised"},403);
  const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
  try{
    const client=createClient(url,key,{...opts,global:{headers:{Authorization:"Bearer "+token}}});
    if(!await authorizeOwner(client,token,ownerId))return respond({error:"Not authorised"},403);
    // Privileged client is constructed ONLY after identity and platform role are verified.
    const now=new Date(),ranges=registrationRanges(now);
    const adminKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
    const countPromise=async()=>{
      if(!adminKey)return {};
      const admin=createClient(url,adminKey,opts);
      const pairs=await Promise.all(ranges.map(async({id,start,end})=>{
        const {count,error}=await admin.from("profiles").select("id",{head:true,count:"exact"}).gte("created_at",start).lt("created_at",end);
        return [id,error?null:count??null];
      }));
      return Object.fromEntries(pairs);
    };
    const [traffic,counts,monitor]=await Promise.allSettled([readWebsiteTraffic(),countPromise(),client.rpc("admin_monitor_snapshot")]);
    const metrics=monitor.status==="fulfilled"&&!monitor.value.error?monitor.value.data?.metrics:{};
    return respond({
      generatedAt:now.toISOString(),
      traffic:traffic.status==="fulfilled"?traffic.value:{status:"unavailable",ranges:{}},
      registrations:counts.status==="fulfilled"?counts.value:{},
      activeTrials:metrics?.active_trials??null,
      registeredUsers:metrics?.registered_users??null,
      paidWorkspaces:metrics?.stripe_paid??null
    });
  }catch{return respond({error:"Analytics unavailable"},503);}
}
