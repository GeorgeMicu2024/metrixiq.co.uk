export const DASHBOARD_SECTIONS = Object.freeze([
  ["indicators","Operational indicators"],["trend","Performance trend"],["briefing","Daily briefing"],["shortcuts","Quick access"],["imports","Recent imports"],["sites","Site performance"],["history","Detailed scorecard history"]
]);
export function dashboardPreferencesKey(userId, organizationId) {
  if(!userId||!organizationId)return null;
  return "metrixiq.dashboard.v1:"+encodeURIComponent(String(userId))+":"+encodeURIComponent(String(organizationId));
}
export function normalizeDashboardPreferences(value) {
  const source=value&&typeof value==="object"&&!Array.isArray(value)?value:{};
  return Object.fromEntries(DASHBOARD_SECTIONS.map(([key])=>[key,source[key]!==false]));
}
export function readDashboardPreferences(storage,key) {
  try{return normalizeDashboardPreferences(key?JSON.parse(storage.getItem(key)||"null"):null);}
  catch{return normalizeDashboardPreferences(null);}
}
export function writeDashboardPreferences(storage,key,value) {
  if(!key)return false;
  try{storage.setItem(key,JSON.stringify(normalizeDashboardPreferences(value)));return true;}
  catch{return false;}
}
