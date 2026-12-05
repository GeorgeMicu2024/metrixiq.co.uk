export const COST_FIELDS = ["driverPay", "fuel", "vehicle", "rescue", "other"];
export const MONEY_FIELDS = ["revenue", ...COST_FIELDS];
export function toPence(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const s = String(value).trim();
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(s)) return null;
  const [whole, fraction = ""] = s.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
export function calculateRoute(row) {
  const amounts = Object.fromEntries(MONEY_FIELDS.map(key => [key, toPence(row?.[key])]));
  const missing = MONEY_FIELDS.filter(key => amounts[key] === null);
  if (missing.length) return { complete: false, missing };
  const revenue = amounts.revenue;
  const cost = COST_FIELDS.reduce((total, key) => total + amounts[key], 0);
  const profit = revenue - cost;
  return { complete: true, revenue, cost, profit, margin: revenue > 0 ? profit / revenue * 100 : null };
}
export function summarizeRoutes(rows) {
  let revenue = 0, cost = 0, included = 0, lossRoutes = 0;
  for (const row of rows) {
    const result = calculateRoute(row);
    if (!result.complete) continue;
    included++;
    revenue += result.revenue;
    cost += result.cost;
    if (result.profit < 0) lossRoutes++;
  }
  const profit = revenue - cost;
  return { included, excluded: rows.length - included, revenue, cost, profit, lossRoutes, margin: revenue > 0 ? profit / revenue * 100 : null };
}
export function formatGBP(pence) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(pence / 100);
}

export const DB_MONEY_FIELDS = { revenue:"revenue_pence", driverPay:"driver_pay_pence", fuel:"fuel_pence", vehicle:"vehicle_pence", rescue:"rescue_pence", other:"other_pence" };
export function isRouteDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
}
export const validDriverId = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function financialPayload(rows, organizationId, allowedSites) {
  if (!organizationId || !Array.isArray(rows) || !rows.length || rows.length > 100) throw new Error("Select a workspace and enter 1–100 routes.");
  const sites = new Set(allowedSites || []);
  const seen = new Set();
  return rows.map((row,index) => {
    const site = String(row.site || "").trim().toUpperCase();
    const code = String(row.routeCode || "").trim().toUpperCase();
    const date = row.routeDate;
    if (!sites.has(site) || !/^[A-Z]{2,5}\d{1,3}$/.test(site) || !isRouteDate(date) || !/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(code)) throw new Error("Route " + (index+1) + ": select a valid station, date and route code.");
    if (!calculateRoute(row).complete) throw new Error("Route " + (index+1) + ": complete every financial field.");
    const driverId = row.driverId || null;
    if (driverId !== null && !validDriverId(driverId)) throw new Error("Route " + (index+1) + ": invalid driver identity.");
    const key = JSON.stringify([site,date,code]);
    if (seen.has(key)) throw new Error("Duplicate route in this batch: " + code + " (" + site + ", " + date + ").");
    seen.add(key);
    return {organization_id:organizationId,site,route_date:date,route_code:code,driver_id:driverId,...Object.fromEntries(MONEY_FIELDS.map(k=>[DB_MONEY_FIELDS[k],toPence(row[k])]))};
  });
}
export function fromFinancialRecord(record) {
  return {...Object.fromEntries(MONEY_FIELDS.map(k=>[k,Number.isInteger(record[DB_MONEY_FIELDS[k]]) && record[DB_MONEY_FIELDS[k]] >= 0 ? (record[DB_MONEY_FIELDS[k]]/100).toFixed(2) : ""])),site:record.site,routeDate:record.route_date,routeCode:record.route_code,driverId:record.driver_id||null};
}

export function financialPeriodKey(date, period) {
  if (!isRouteDate(date)) return null;
  if (period === "day") return date;
  if (period === "month") return date.slice(0,7);
  if (period !== "week") return null;
  const monday = new Date(date+"T00:00:00Z");
  monday.setUTCDate(monday.getUTCDate()-((monday.getUTCDay()+6)%7));
  return monday.toISOString().slice(0,10);
}
export function analyzeFinancialHistory(rows, count, period="week") {
  if (!Array.isArray(rows) || !Number.isInteger(count) || count!==rows.length) return {available:false,reason:"Incomplete retrieval"};
  if (!["day","week","month"].includes(period)) return {available:false,reason:"Invalid period"};
  if (rows.some(row=>!calculateRoute(row).complete||!financialPeriodKey(row.routeDate,period)||!/^[A-Z]{2,5}\d{1,3}$/.test(row.site)||!row.routeCode)) return {available:false,reason:"Invalid financial record"};
  const groups = keyFn => {
    const grouped = new Map();
    for (const row of rows) {
      const key=keyFn(row);
      if(!grouped.has(key))grouped.set(key,[]);
      grouped.get(key).push(row);
    }
    return [...grouped].map(([key,entries])=>({key,...summarizeRoutes(entries)}));
  };
  const byPeriod=groups(r=>financialPeriodKey(r.routeDate,period)).sort((a,b)=>a.key.localeCompare(b.key));
  const bySite=groups(r=>r.site).sort((a,b)=>b.profit-a.profit||a.key.localeCompare(b.key));
  const byDriver=groups(r=>validDriverId(r.driverId)?r.driverId.toLowerCase():"unassigned").sort((a,b)=>a.key.localeCompare(b.key));
  const byRoute=groups(r=>JSON.stringify([r.site,r.routeCode])).map(r=>{const [site,routeCode]=JSON.parse(r.key);return {...r,site,routeCode};}).sort((a,b)=>a.site.localeCompare(b.site)||a.routeCode.localeCompare(b.routeCode));
  const costs=COST_FIELDS.map(key=>({key,pence:rows.reduce((sum,row)=>sum+toPence(row[key]),0)}));
  const losses=rows.map(row=>({site:row.site,routeDate:row.routeDate,routeCode:row.routeCode,...calculateRoute(row)})).filter(r=>r.profit<0).sort((a,b)=>a.profit-b.profit||a.routeDate.localeCompare(b.routeDate)||a.site.localeCompare(b.site)||a.routeCode.localeCompare(b.routeCode)).slice(0,10);
  return {available:true,byPeriod,bySite,byDriver,byRoute,costs,losses,summary:summarizeRoutes(rows)};
}
