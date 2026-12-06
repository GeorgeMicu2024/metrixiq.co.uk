// Only marketing pages are eligible. Unknown paths fail closed.
const publicPaths = new Set(["/","/about","/contact","/pricing","/privacy","/security","/terms","/solutions","/resources","/use-cases","/delivery-operations-software","/driver-coaching-software","/driver-performance-scorecards","/fleet-compliance-monitoring","/fleet-data-analytics","/fleet-performance-management","/compare/spreadsheets-vs-fleet-performance-software"]);
export const PUBLIC_ANALYTICS_PATH_PATTERN="^(?:/|/about|/contact|/pricing|/privacy|/security|/terms|/solutions|/resources(?:/[a-z0-9-]+)?|/use-cases(?:/[a-z0-9-]+)?|/delivery-operations-software|/driver-coaching-software|/driver-performance-scorecards|/fleet-compliance-monitoring|/fleet-data-analytics|/fleet-performance-management|/compare/spreadsheets-vs-fleet-performance-software)/?$";
export function isPublicAnalyticsPath(path){
  if(typeof path!=="string"||path.includes("?")||path.includes("#"))return false;
  const clean=path.replace(/\/$/,"")||"/";
  return publicPaths.has(clean)||/^\/(resources|use-cases)\/[a-z0-9-]+$/.test(clean);
}
export function analyticsLocation(origin,path){
  if(!isPublicAnalyticsPath(path))return null;
  return origin+path;
}
export function analyticsReferrer(value,origin){
  try{
    const url=new URL(value);
    if(!["https:","http:"].includes(url.protocol))return "";
    if(url.origin===origin&&!isPublicAnalyticsPath(url.pathname))return "";
    // Never forward search parameters, hashes or external path contents.
    return url.origin===origin?url.origin+url.pathname:url.origin+"/";
  }catch{return "";}
}
export function hasAnalyticsConsent(cookie){
  return String(cookie||"").split(";").some(v=>v.trim()==="metrixiq_analytics_consent=accepted");
}
export function canTrackPublicPage(location,cookie){
  return Boolean(location&&["metrixiq.co.uk","www.metrixiq.co.uk"].includes(location.hostname)&&isPublicAnalyticsPath(location.pathname)&&hasAnalyticsConsent(cookie));
}
