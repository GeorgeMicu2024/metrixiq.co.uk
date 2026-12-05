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
    const key = JSON.stringify([site,date,code]);
    if (seen.has(key)) throw new Error("Duplicate route in this batch: " + code + " (" + site + ", " + date + ").");
    seen.add(key);
    return {organization_id:organizationId,site,route_date:date,route_code:code,...Object.fromEntries(MONEY_FIELDS.map(k=>[DB_MONEY_FIELDS[k],toPence(row[k])]))};
  });
}
export function fromFinancialRecord(record) {
  return {...Object.fromEntries(MONEY_FIELDS.map(k=>[k,Number.isInteger(record[DB_MONEY_FIELDS[k]]) && record[DB_MONEY_FIELDS[k]] >= 0 ? (record[DB_MONEY_FIELDS[k]]/100).toFixed(2) : ""])),site:record.site,routeDate:record.route_date,routeCode:record.route_code};
}
