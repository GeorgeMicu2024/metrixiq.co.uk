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
