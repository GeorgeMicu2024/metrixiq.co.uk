import { analyzeFinancialHistory, calculateRoute, MONEY_FIELDS, toPence, isRouteDate, validDriverId } from "./routeProfitability.mjs";

const money=pence=>pence/100;
const headings=["Date","Station","Route","Primary driver","Revenue GBP ex VAT","Driver pay GBP","Fuel GBP","Vehicle GBP","Rescue GBP","Other GBP","Direct cost GBP","Route contribution GBP","Contribution margin %"];
const aggregateHeaders=["Group","Route records","Revenue GBP","Direct cost GBP","Route contribution GBP","Contribution margin %","Loss-making routes"];
function driverLabel(id,names) {
  if (!validDriverId(id)) return "Unassigned";
  const key=id.toLowerCase();
  return Object.hasOwn(names,key)&&names[key]?String(names[key]):"Linked driver (identity unavailable)";
}
const aggregateRow=(label,r)=>[label,r.included,money(r.revenue),money(r.cost),money(r.profit),r.margin===null?null:Number(r.margin.toFixed(2)),r.lossRoutes];
export function buildFinanceExport(history,driverNames={}) {
  if(!history||!isRouteDate(history.from)||!isRouteDate(history.to)||history.from>history.to)throw new Error("Select a valid reporting period.");
  const {rows,count,from,to,site}=history;
  if(!Array.isArray(rows)||!rows.length||rows.length>1000||rows.some(r=>r.routeDate<from||r.routeDate>to))throw new Error("No valid complete history to export.");
  const keys=new Set(rows.map(r=>JSON.stringify([r.site,r.routeDate,r.routeCode])));
  if(keys.size!==rows.length)throw new Error("Duplicate route records; reload before exporting.");
  const report=analyzeFinancialHistory(rows,count,"week");
  if(!report.available)throw new Error("Export blocked: "+report.reason);
  const sheets={
    Summary:[["MetrixIQ financial report","Value"],["From",from],["To",to],["Station scope",String(site||"Selected stations")],["Currency","GBP excluding VAT"],["Basis","Saved route records only; not verified accounts or net profit"],["Coverage","Retrieved records complete; actual dispatch coverage not verified"],["Route records",count],["Revenue GBP",money(report.summary.revenue)],["Direct cost GBP",money(report.summary.cost)],["Route contribution GBP",money(report.summary.profit)],["Contribution margin %",report.summary.margin===null?null:Number(report.summary.margin.toFixed(2))],["Loss-making routes",report.summary.lossRoutes]],
    Routes:[headings,...rows.map(r=>{const calc=calculateRoute(r);return [r.routeDate,r.site,r.routeCode,driverLabel(r.driverId,driverNames),...MONEY_FIELDS.map(k=>money(toPence(r[k]))),money(calc.cost),money(calc.profit),calc.margin===null?null:Number(calc.margin.toFixed(2))];})],
    Stations:[aggregateHeaders,...report.bySite.map(r=>aggregateRow(r.key,r))],
    Weeks:[["Week starting Monday",...aggregateHeaders.slice(1)],...report.byPeriod.map(r=>aggregateRow(r.key,r))],
    Costs:[["Cost category","GBP"],...report.costs.map(c=>[c.key,money(c.pence)])],
  };
  return {filename:"metrixiq-finance-"+from+"-to-"+to,sheets};
}
export function csvCell(value) {
  if(value===null||value===undefined)return "";
  if(typeof value==="number") {
    if(!Number.isFinite(value))throw new Error("Invalid numeric export value");
    return String(value);
  }
  let text=String(value);
  // Neutralize spreadsheet formulas in untrusted text while retaining negative numeric cells.
  if(/^[\s\u0000-\u001f]*[=+\-@]/.test(text)||/^[\t\r\n]/.test(text))text="'"+text;
  return '"'+text.replace(/"/g,'""')+'"';
}
export function financeCsv(rows) {
  return "\uFEFF"+rows.map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n";
}
