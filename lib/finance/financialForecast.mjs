import {toPence,analyzeFinancialHistory,isRouteDate} from "./routeProfitability.mjs";

function integer(value,max){
 if(typeof value!=="string"&&typeof value!=="number")return null;
 if(!/^\d{1,5}$/.test(String(value).trim()))return null;
 const n=Number(value);return Number.isInteger(n)&&n>=0&&n<=max?n:null;
}
export function forecastWeekly({routes,revenuePerRoute,costPerRoute,fixedWeeklyCost}={}){
 const volume=integer(routes,10000);
 const revenueRate=toPence(revenuePerRoute),costRate=toPence(costPerRoute),fixed=toPence(fixedWeeklyCost);
 if([volume,revenueRate,costRate,fixed].some(v=>v===null))return {available:false,reason:"Enter valid route volume and all cost/revenue assumptions."};
 const contributionPerRoute=revenueRate-costRate;
 const revenue=volume*revenueRate,variableCost=volume*costRate,totalCost=variableCost+fixed,contribution=revenue-totalCost;
 const breakEvenRoutes=contributionPerRoute>0?Math.ceil(fixed/contributionPerRoute):fixed===0?0:null;
 return {available:true,volume,revenue,variableCost,fixed,totalCost,contribution,contributionPerRoute,margin:revenue>0?contribution/revenue*100:null,breakEvenRoutes,breakEvenRevenuePerRoute:volume>0?costRate+Math.ceil(fixed/volume):null};
}
export function historyForecastBaseline(history){
 if(!history||!isRouteDate(history.from)||!isRouteDate(history.to)||history.from>history.to||!Array.isArray(history.rows)||history.rows.length===0||history.rows.length>1000)return null;
 const rows=history.rows;
 if(rows.some(r=>r.routeDate<history.from||r.routeDate>history.to)||new Set(rows.map(r=>JSON.stringify([r.site,r.routeDate,r.routeCode]))).size!==rows.length)return null;
 const report=analyzeFinancialHistory(rows,history.count,"week");
 if(!report.available||!report.summary.included)return null;
 return {count:report.summary.included,from:history.from,to:history.to,site:history.site,revenuePerRoute:(Math.round(report.summary.revenue/report.summary.included)/100).toFixed(2),costPerRoute:(Math.round(report.summary.cost/report.summary.included)/100).toFixed(2)};
}
export function forecastVolumeSensitivity(inputs){
 const base=forecastWeekly(inputs);
 if(!base.available)return [];
 return [-20,0,20].map(delta=>({delta,...forecastWeekly({...inputs,routes:String(Math.min(10000,Math.round(base.volume*(100+delta)/100)))})}));
}
