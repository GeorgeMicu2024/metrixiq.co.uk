import { createSign } from "node:crypto";
import { OWNER_RANGES,summarizeGAReport } from "./ownerAnalytics.js";
import { PUBLIC_ANALYTICS_PATH_PATTERN } from "./publicAnalyticsScope.js";

async function requestJSON(url,options) {
  const response=await fetch(url,{...options,cache:"no-store",signal:AbortSignal.timeout(6500)});
  if(!response.ok)throw new Error("Analytics provider unavailable");
  return response.json();
}
async function serviceToken(email,privateKey) {
  const now=Math.floor(Date.now()/1000);
  const enc=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
  const claim=enc({alg:"RS256",typ:"JWT"})+"."+enc({iss:email,scope:"https://www.googleapis.com/auth/analytics.readonly",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+600});
  const signature=createSign("RSA-SHA256").update(claim).end().sign(privateKey.replace(/\\n/g,"\n"),"base64url");
  const body=await requestJSON("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:claim+"."+signature})});
  if(typeof body.access_token!=="string")throw new Error("Analytics authentication unavailable");
  return body.access_token;
}
export async function readWebsiteTraffic() {
  const property=process.env.GA4_PROPERTY_ID,email=process.env.GA4_SERVICE_ACCOUNT_EMAIL,key=process.env.GA4_PRIVATE_KEY;
  if(!/^\d+$/.test(property||"")||!email||!key)return {status:"not_configured",ranges:{}};
  try {
    const accessToken=await serviceToken(email,key);
    const reports=OWNER_RANGES.map(({startDate,endDate})=>({
      dateRanges:[{startDate,endDate}],
      metrics:[{name:"totalUsers"},{name:"screenPageViews"}],
      dimensionFilter:{andGroup:{expressions:[{filter:{fieldName:"hostName",inListFilter:{values:["metrixiq.co.uk","www.metrixiq.co.uk"],caseSensitive:false}}},{filter:{fieldName:"pagePath",stringFilter:{matchType:"FULL_REGEXP",value:PUBLIC_ANALYTICS_PATH_PATTERN,caseSensitive:true}}}]}}
    }));
    const data=await requestJSON("https://analyticsdata.googleapis.com/v1beta/properties/"+property+":batchRunReports",{
      method:"POST",headers:{authorization:"Bearer "+accessToken,"content-type":"application/json"},body:JSON.stringify({requests:reports})
    });
    if(data.reports?.length!==reports.length)throw new Error("Incomplete analytics report");
    return {status:"ok",ranges:Object.fromEntries(OWNER_RANGES.map((r,i)=>[r.id,summarizeGAReport(data.reports[i])]))};
  } catch {return {status:"unavailable",ranges:{}};}
}
