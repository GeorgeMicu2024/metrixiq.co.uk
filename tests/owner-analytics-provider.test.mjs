import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {normalizePrivateKey,readWebsiteTraffic} from "../lib/analytics/ownerAnalyticsServer.js";
const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const pem=privateKey.export({type:"pkcs8",format:"pem"});
const env={GA4_PROPERTY_ID:"1234",GA4_SERVICE_ACCOUNT_EMAIL:"example@example.invalid",GA4_PRIVATE_KEY:pem};
test("accepts actual PEM, escaped PEM, quoted PEM and service account JSON",()=>{
  for(const key of [pem,pem.replace(/\n/g,"\\n"),JSON.stringify(pem),JSON.stringify({private_key:pem})])assert.equal(normalizePrivateKey(key).asymmetricKeyType,"rsa");
  assert.throws(()=>normalizePrivateKey("invalid"),/invalid_private_key_format/);
});
test("GA4 diagnosis separates missing configuration, key errors, OAuth and report failures",async()=>{
 assert.equal((await readWebsiteTraffic({})).diagnostic,"missing_or_invalid_environment");
 assert.equal((await readWebsiteTraffic({...env,GA4_PRIVATE_KEY:"bad"})).diagnostic,"invalid_private_key_format");
 assert.equal((await readWebsiteTraffic(env,async()=>new Response("private provider content",{status:400}))).diagnostic,"oauth_http_400");
 let calls=0;
 const result=await readWebsiteTraffic(env,async()=>++calls===1?Response.json({access_token:"mock"}):new Response("private provider content",{status:403}));
 assert.equal(result.diagnostic,"report_http_403");assert.equal(JSON.stringify(result).includes("private provider content"),false);
});
test("report request keeps hostname and public-page restrictions; no traffic is not a failure",async()=>{
 let calls=0;
 const result=await readWebsiteTraffic(env,async(url,options)=>{
   if(++calls===1)return Response.json({access_token:"mock"});
   const body=JSON.parse(options.body);if(url.endsWith(":runRealtimeReport"))return Response.json({metricHeaders:[{name:"activeUsers"},{name:"screenPageViews"}],rowCount:0});
   if(body.requests.length===2)return Response.json({reports:[]});
   assert.equal(body.requests.length,5);
   assert.equal(body.requests[0].dimensionFilter.andGroup.expressions[1].filter.fieldName,"pagePath");
   assert.equal(body.requests[0].dimensionFilter.andGroup.expressions[0].filter.fieldName,"hostName");
   return Response.json({reports:body.requests.map(()=>({metricHeaders:[{name:"totalUsers"},{name:"screenPageViews"}],rowCount:0}))});
 });
 assert.equal(result.status,"ok");assert.equal(result.ranges.today.visitors,0);assert.equal(result.ranges.all.visitors,0);assert.equal(result.realtime.activeUsers,0);
});

test("realtime remains available when core reports fail, and optional errors do not erase core data",async()=>{
 const result=await readWebsiteTraffic(env,async(url,options)=>{
 if(url.includes("oauth2"))return Response.json({access_token:"mock"});
 if(url.endsWith(":runRealtimeReport"))return Response.json({metricHeaders:[{name:"activeUsers"},{name:"screenPageViews"}],rowCount:1,rows:[{metricValues:[{value:"2"},{value:"5"}]}]});
 return new Response("private provider content",{status:403});
 });
 assert.equal(result.status,"unavailable");assert.equal(result.realtime.activeUsers,2);assert.equal(result.realtime.pageViews,5);assert.equal(result.topPages,null);
});
