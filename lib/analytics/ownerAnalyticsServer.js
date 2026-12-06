import { createSign,createPrivateKey } from "node:crypto";
import { OWNER_RANGES,summarizeGAReport,summarizeRealtime,summarizeBreakdown } from "./ownerAnalytics.js";
import { PUBLIC_ANALYTICS_PATH_PATTERN,isPublicAnalyticsPath } from "./publicAnalyticsScope.js";

class AnalyticsError extends Error {
  constructor(code,httpStatus){super(code);this.code=code;this.httpStatus=httpStatus;}
}
export function normalizePrivateKey(input){
  let value=String(input||"").trim();
  // Accept a PEM, JSON-quoted PEM, or copied service-account JSON.
  if(value.startsWith("{")||value.startsWith('"')){
    try{const decoded=JSON.parse(value);value=typeof decoded==="string"?decoded:decoded?.private_key||"";}
    catch{throw new AnalyticsError("invalid_private_key_format");}
  }
  value=value.replace(/\\n/g,"\n").replace(/\r\n/g,"\n").trim();
  try{return createPrivateKey(value);}
  catch{throw new AnalyticsError("invalid_private_key_format");}
}
async function requestJSON(url,options,stage,fetcher) {
  let response;
  try{response=await fetcher(url,{...options,cache:"no-store",signal:AbortSignal.timeout(10000)});}
  catch{throw new AnalyticsError(stage+"_network_error");}
  if(!response.ok)throw new AnalyticsError(stage+"_http_"+response.status,response.status);
  try{return await response.json();}catch{throw new AnalyticsError(stage+"_invalid_response");}
}
async function serviceToken(email,privateKey,fetcher) {
  const key=normalizePrivateKey(privateKey);
  const now=Math.floor(Date.now()/1000);
  const enc=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
  const claim=enc({alg:"RS256",typ:"JWT"})+"."+enc({iss:email,scope:"https://www.googleapis.com/auth/analytics.readonly",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+600});
  const signature=createSign("RSA-SHA256").update(claim).end().sign(key,"base64url");
  const body=await requestJSON("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:claim+"."+signature})},"oauth",fetcher);
  if(typeof body.access_token!=="string")throw new AnalyticsError("oauth_missing_token");
  return body.access_token;
}
export async function readWebsiteTraffic(env=process.env,fetcher=fetch) {
  const property=env.GA4_PROPERTY_ID?.trim(),email=env.GA4_SERVICE_ACCOUNT_EMAIL?.trim(),key=env.GA4_PRIVATE_KEY;
  if(!/^\d+$/.test(property||"")||!email||!key)return {status:"not_configured",diagnostic:"missing_or_invalid_environment",ranges:{}};
  try {
    const accessToken=await serviceToken(email,key,fetcher);
    const endpoint="https://analyticsdata.googleapis.com/v1beta/properties/"+property+":";
    const dimensionFilter={andGroup:{expressions:[{filter:{fieldName:"hostName",inListFilter:{values:["metrixiq.co.uk","www.metrixiq.co.uk"],caseSensitive:false}}},{filter:{fieldName:"pagePath",stringFilter:{matchType:"FULL_REGEXP",value:PUBLIC_ANALYTICS_PATH_PATTERN.replace(/\(\?:/g,"("),caseSensitive:true}}}]}};
    const request=(method,body,stage)=>requestJSON(endpoint+method,{method:"POST",headers:{authorization:"Bearer "+accessToken,"content-type":"application/json"},body:JSON.stringify(body)},stage,fetcher);
    const reports=OWNER_RANGES.map(({startDate,endDate})=>({
      dateRanges:[{startDate,endDate}],metrics:["totalUsers","screenPageViews","newUsers","sessions","activeUsers"].map(name=>({name})),dimensionFilter
    }));
    // Five core reports in one batch; optional reports never mask successful core data.
    const breakdown=(dimension,metric)=>({dateRanges:[{startDate:"29daysAgo",endDate:"today"}],dimensions:[{name:dimension}],metrics:[{name:metric}],dimensionFilter,orderBys:[{metric:{metricName:metric},desc:true}],limit:5});
    const [core,live,details]=await Promise.allSettled([
      request("batchRunReports",{requests:reports},"report"),
      request("runRealtimeReport",{metrics:[{name:"activeUsers"},{name:"screenPageViews"}]},"realtime"),
      request("batchRunReports",{requests:[breakdown("pagePath","screenPageViews"),breakdown("sessionDefaultChannelGroup","sessions")]},"details")
    ]);
    const realtime=live.status==="fulfilled"?summarizeRealtime(live.value):null;
    const extra=details.status==="fulfilled"?details.value.reports:null;
    const topPages=summarizeBreakdown(extra?.[0],"pagePath","screenPageViews",isPublicAnalyticsPath);
    const channels=summarizeBreakdown(extra?.[1],"sessionDefaultChannelGroup","sessions",label=>label.length<=100);
    if(core.status==="rejected"){
      const diagnostic=core.reason instanceof AnalyticsError?core.reason.code:"unexpected_analytics_error";
      console.warn("[owner-analytics]",diagnostic);
      return {status:"unavailable",diagnostic,ranges:{},realtime,topPages,channels};
    }
    if(core.value.reports?.length!==reports.length)return {status:"unavailable",diagnostic:"report_incomplete",ranges:{},realtime,topPages,channels};
    return {status:"ok",ranges:Object.fromEntries(OWNER_RANGES.map((r,i)=>[r.id,summarizeGAReport(core.value.reports[i])])),realtime,topPages,channels};
  } catch(error) {
    const diagnostic=error instanceof AnalyticsError?error.code:"unexpected_analytics_error";
    // Never log raw provider responses, JWTs, credentials, or exception messages.
    console.warn("[owner-analytics]",diagnostic);
    return {status:"unavailable",diagnostic,ranges:{}};
  }
}
