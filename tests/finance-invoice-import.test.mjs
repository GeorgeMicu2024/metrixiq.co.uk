import test from "node:test";
import assert from "node:assert/strict";
import { INVOICE_HEADERS, parseInvoiceMatrix } from "../lib/finance/invoiceImport.mjs";
import { financialPayload, calculateRoute } from "../lib/finance/routeProfitability.mjs";
const row=["DLS4","2026-12-05","CA_A12","165.00"];
test("invoice revenue imports as incomplete draft, not zero costs",()=>{
 const result=parseInvoiceMatrix([INVOICE_HEADERS,row],["DLS4"]);
 assert.equal(result.revenuePence,16500);
 assert.equal(result.rows[0].revenue,"165.00");
 assert.equal(result.rows[0].driverPay,"");
 assert.equal(calculateRoute(result.rows[0]).complete,false);
 assert.throws(()=>financialPayload(result.rows,"org",["DLS4"]),/every financial field/);
});
test("template headers may be reordered but not ambiguous",()=>{
 const result=parseInvoiceMatrix([["revenue_gbp_ex_vat","route_code","station","route_date"],[165,"ca_a12","dls4","2026-12-05"]],["DLS4"]);
 assert.equal(result.rows[0].routeCode,"CA_A12");
 for(const headers of [["station","route_date","route_code","revenue"],[...INVOICE_HEADERS,"vat"],["station","station","route_code","revenue_gbp_ex_vat"]])assert.throws(()=>parseInvoiceMatrix([headers,row],["DLS4"]),/headers/);
});
test("unscoped stations, non-ISO dates and credits fail without partial results",()=>{
 for(const invalid of [["DZM1",...row.slice(1)],["DLS4","05/12/2026",...row.slice(2)],[...row.slice(0,3),"-10"],[...row.slice(0,3),""],[...row.slice(0,3),"=100+65"]])assert.throws(()=>parseInvoiceMatrix([INVOICE_HEADERS,row,invalid],["DLS4"]),/Row 3/);
});
test("duplicate route lines are not automatically merged",()=>{
 assert.throws(()=>parseInvoiceMatrix([INVOICE_HEADERS,row,["dls4","2026-12-05","ca_a12","1.00"]],["DLS4"]),/Duplicate/);
});
test("batch size is bounded; zero revenue is explicit",()=>{
 const rows=Array.from({length:101},(_,i)=>["DLS4","2026-12-05","CA_A"+i,"0"]);
 assert.throws(()=>parseInvoiceMatrix([INVOICE_HEADERS,...rows],["DLS4"]),/Maximum 100/);
 assert.equal(parseInvoiceMatrix([INVOICE_HEADERS,...rows.slice(0,100)],["DLS4"]).revenuePence,0);
 assert.throws(()=>parseInvoiceMatrix([INVOICE_HEADERS,["","","",""]],["DLS4"]),/No route/);
});
