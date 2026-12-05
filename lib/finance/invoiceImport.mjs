import { isRouteDate, toPence, MONEY_FIELDS } from "./routeProfitability.mjs";

export const INVOICE_HEADERS = ["station","route_date","route_code","revenue_gbp_ex_vat"];
export const INVOICE_TEMPLATE = INVOICE_HEADERS.join(",")+"\nDLS4,2026-12-05,CA_A12,165.00\n";
export function parseInvoiceMatrix(matrix, allowedSites) {
  if (!Array.isArray(matrix)||matrix.length<2) throw new Error("Include the four template headers and at least one route.");
  const headers=matrix[0].map(v=>String(v??"").trim().replace(/^\uFEFF/,"").toLowerCase());
  if(headers.length!==4||new Set(headers).size!==4||!INVOICE_HEADERS.every(h=>headers.includes(h))) throw new Error("Use the exact four template headers. No invoice totals, VAT, or extra columns.");
  const indices=Object.fromEntries(INVOICE_HEADERS.map(h=>[h,headers.indexOf(h)]));
  const sites=new Set(allowedSites);
  const seen=new Set();
  const rows=[];
  let revenuePence=0;
  for(let i=1;i<matrix.length;i++){
    const cells=matrix[i];
    if(!Array.isArray(cells)) throw new Error("Invalid row "+(i+1));
    if(cells.every(v=>v==null||String(v).trim()===""))continue;
    if(rows.length>=100)throw new Error("Maximum 100 routes per import. Split the source into smaller files.");
    if(cells.length>4 && cells.slice(4).some(v=>v!=null&&String(v).trim()!==""))throw new Error("Unexpected columns on row "+(i+1));
    const site=String(cells[indices.station]??"").trim().toUpperCase();
    const routeDate=String(cells[indices.route_date]??"").trim();
    const routeCode=String(cells[indices.route_code]??"").trim().toUpperCase();
    const amount=toPence(cells[indices.revenue_gbp_ex_vat]);
    if(!sites.has(site)||!isRouteDate(routeDate)||!/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(routeCode)||amount===null)throw new Error("Row "+(i+1)+": check station, ISO date, route code and non-negative ex-VAT GBP revenue.");
    const key=JSON.stringify([site,routeDate,routeCode]);
    if(seen.has(key))throw new Error("Duplicate route on row "+(i+1)+". Consolidate invoice lines manually before import.");
    seen.add(key);revenuePence+=amount;
    rows.push({id:rows.length+1,site,routeDate,routeCode,driverId:"",...Object.fromEntries(MONEY_FIELDS.map(k=>[k,k==="revenue"?(amount/100).toFixed(2):""]))});
  }
  if(!rows.length)throw new Error("No route records found.");
  return {rows,revenuePence};
}
