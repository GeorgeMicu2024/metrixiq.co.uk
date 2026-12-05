import test from "node:test";
import assert from "node:assert/strict";
import { buildFinanceExport, csvCell, financeCsv } from "../lib/finance/financialExport.mjs";
const id="11111111-1111-4111-8111-111111111111";
const route={site:"DLS4",routeDate:"2026-12-05",routeCode:"CA_A12",driverId:id,revenue:"165.00",driverPay:"100",fuel:"9",vehicle:"20",rescue:"0",other:"0"};
const history={rows:[route,{...route,routeCode:"CA_A13",revenue:"100",driverId:null}],count:2,from:"2026-12-01",to:"2026-12-07",site:"DLS4"};
test("finance export contains numeric detailed rows and reconciled totals",()=>{
 const {sheets,filename}=buildFinanceExport(history,{[id]:"Driver A"});
 assert.deepEqual(Object.keys(sheets),["Summary","Routes","Stations","Weeks","Costs"]);
 assert.equal(filename,"metrixiq-finance-2026-12-01-to-2026-12-07");
 assert.equal(sheets.Routes[1][3],"Driver A");
 assert.equal(sheets.Routes[2][3],"Unassigned");
 assert.equal(sheets.Routes[1][11],36);
 assert.equal(sheets.Routes[2][11],-29);
 assert.equal(sheets.Summary.find(r=>r[0]==="Route contribution GBP")[1],7);
 assert.equal(sheets.Stations[1][4],7);
 assert.equal(sheets.Weeks[1][0],"2026-11-30");
});
test("export refuses incomplete, duplicate, out-of-period or corrupt histories",()=>{
 for(const h of [{...history,count:3},{...history,rows:[route,route]},{...history,from:"2026-12-06"},{...history,rows:[{...route,fuel:""}],count:1},{...history,rows:[],count:0}])assert.throws(()=>buildFinanceExport(h));
});
test("CSV quotes delimiters and neutralizes formula-like text without changing negative numbers",()=>{
 assert.equal(csvCell('Doe, "A"'),'"Doe, ""A"""');
 for(const value of ["=1+1","+cmd","-cmd","@SUM(A1)","  =1","\t=1","\rtext"])assert.ok(csvCell(value).startsWith('"\''));
 assert.equal(csvCell(-29),"-29");
 assert.equal(csvCell(null),"");
 assert.throws(()=>csvCell(Infinity));
 assert.ok(financeCsv([["Name","Amount"],["=1+1",-29]]).includes('"\'=1+1",-29'));
});
test("unavailable driver names are not guessed and undefined margin remains blank",()=>{
 const h={...history,rows:[{...route,revenue:"0"}],count:1};
 const {sheets}=buildFinanceExport(h);
 assert.equal(sheets.Routes[1][3],"Linked driver (identity unavailable)");
 assert.equal(sheets.Routes[1][12],null);
});
