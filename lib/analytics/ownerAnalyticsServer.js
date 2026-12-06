import { createSign,createPrivateKey } from "node:crypto";
import { OWNER_RANGES,summarizeGAReport } from "./ownerAnalytics.js";
import { PUBLIC_ANALYTICS_PATH_PATTERN } from "./publicAnalyticsScope.js";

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
    const reports=OWNER_RANGES.map(({startDate,endDate})=>({
      dateRanges:[{startDate,endDate}],
      metrics:[{name:"totalUsers"},{name:"screenPageViews"}],
      dimensionFilter:{andGroup:{expressions:[{filter:{fieldName:"hostName",inListFilter:{values:["metrixiq.co.uk","www.metrixiq.co.uk"],caseSensitive:false}}},{filter:{fieldName:"pagePath",stringFilter:{matchType:"FULL_REGEXP",value:PUBLIC_ANALYTICS_PATH_PATTERN.replace(/\(\?:/g,"("),caseSensitive:true}}}]}}
    }));
    const data=await requestJSON("https://analyticsdata.googleapis.com/v1beta/properties/"+property+":batchRunReports",{
      method:"POST",headers:{authorization:"Bearer "+accessToken,"content-type":"application/json"},body:JSON.stringify({requests:reports})
    },"report",fetcher);
    if(data.reports?.length!==reports.length)throw new AnalyticsError("report_incomplete");
    return {status:"ok",ranges:Object.fromEntries(OWNER_RANGES.map((r,i)=>[r.id,summarizeGAReport(data.reports[i])]))};
  } catch(error) {
    const diagnostic=error instanceof AnalyticsError?error.code:"unexpected_analytics_error";
    // Never log raw provider responses, JWTs, credentials, or exception messages.
    console.warn("[owner-analytics]",diagnostic);
    return {status:"unavailable",diagnostic,ranges:{}};
  }
}
