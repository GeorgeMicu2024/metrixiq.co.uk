// District aggregates are the default; full postcode aggregates require the explicit manager view.
// Neither output contains addresses, customer names or tracking IDs.
const OUTCODE = /^[A-Z]{1,2}\d[\dA-Z]?$/;
export function postcodeDistrict(value) {
  const sector=postcodeSector(value);
  if(sector)return sector.split(" ")[0];
  const text=String(value??"").trim().toUpperCase().replace(/\s+/g,"");
  if(text==="GIR0AA"||text==="GIR")return "GIR";
  if(OUTCODE.test(text))return text;
  if(/^[A-Z]{1,2}\d[\dA-Z]?\d[A-Z]{2}$/.test(text))return text.slice(0,-3);
  return null;
}

export function postcodeUnit(value){
  const text=String(value??"").trim().toUpperCase().replace(/\s+/g,"");
  return /^(?:[A-Z]{1,2}\d[\dA-Z]?\d[A-Z]{2}|GIR0AA)$/.test(text)?text.slice(0,-3)+" "+text.slice(-3):null;
}

// A sector has one inward digit, not a complete property postcode. Require
// the separator: "LS13" is a district, while "LS1 3" is a sector.
export function postcodeSector(value){
  const text=String(value??"").trim().toUpperCase();
  return /^(?:[A-Z]{1,2}\d[\dA-Z]?|GIR)\s+\d$/.test(text)?text.replace(/\s+/g," "):null;
}
export function postcodeLocation(value){return postcodeUnit(value)||postcodeSector(value);}
const DAY=86400000;
function isoDate(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value??"")))return null;
  const date=new Date(value+"T00:00:00.000Z");
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value?date:null;
}
function offset(date,days){return new Date(date.getTime()+days*DAY).toISOString().slice(0,10);}
export const HEATMAP_PERIODS=[["lastWeek","Last week"],["2","2 weeks"],["4","4 weeks"],["8","8 weeks"],["12","12 weeks"],["last7","Last 7 days"],["last30","Last 30 days"],["lastMonth","Last month"],["last3","Last 3 months"],["last6","Last 6 months"],["thisYear","This year"],["lastYear","Last year"],["all","All time"],["custom","Custom range"]];
export function heatmapWindows(end,weeks,period,customStart){
  if(period){
    const date=isoDate(end);
    if(!date)throw new Error("Select a valid report date.");
    const year=date.getUTCFullYear(),month=date.getUTCMonth();
    const monthStart=(delta)=>new Date(Date.UTC(year,month+delta,1));
    const yearStart=(delta)=>new Date(Date.UTC(year+delta,0,1));
    let start,finish=end;
    switch(period){
      case "last7":start=offset(date,-6);break;
      case "last30":start=offset(date,-29);break;
      case "lastWeek":{const monday=offset(date,-((date.getUTCDay()+6)%7));start=offset(isoDate(monday),-7);finish=offset(isoDate(monday),-1);break;}
      case "lastMonth":start=offset(monthStart(-1),0);finish=offset(monthStart(0),-1);break;
      case "last3":start=offset(monthStart(-3),0);finish=offset(monthStart(0),-1);break;
      case "last6":start=offset(monthStart(-6),0);finish=offset(monthStart(0),-1);break;
      case "thisYear":start=offset(yearStart(0),0);break;
      case "lastYear":start=offset(yearStart(-1),0);finish=offset(yearStart(0),-1);break;
      case "all":return {start:"0001-01-01",end,previousStart:null,previousEnd:null};
      case "custom":start=customStart;break;
      default:throw new Error("Invalid report period.");
    }
    const first=isoDate(start),last=isoDate(finish);
    if(!first||!last||first>last)throw new Error("Select a valid date range.");
    const days=Math.round((last-first)/DAY)+1;
    return {start,end:finish,previousStart:offset(first,-days),previousEnd:offset(first,-1)};
  }
  const date=isoDate(end);
  if(!date||![2,4,8,12].includes(weeks))throw new Error("Select a valid end date and 2, 4, 8 or 12 weeks.");
  const days=weeks*7;
  return {start:offset(date,1-days),end,previousStart:offset(date,1-days*2),previousEnd:offset(date,-days)};
}

export function buildDeliveryHeatmap(events,{organizationId,site="all",allowedSites=[],end,weeks=4,period,customStart,metric="all",includePostcodes=false}){
  if(!organizationId)throw new Error("Workspace is required.");
  if(!["all","dnr"].includes(metric))throw new Error("Invalid feedback metric.");
  const windows=heatmapWindows(end,weeks,period,customStart);
  const allowed=new Set(allowedSites.map(v=>String(v).trim().toUpperCase()).filter(Boolean));
  const selected=String(site).trim().toUpperCase();
  const groups=new Map(), units=new Map(), seen=new Set();
  let unitMappedCurrent=0,unitMappedPrevious=0,sectorMappedCurrent=0,sectorMappedPrevious=0;
  let current=0,previous=0,unmappedCurrent=0,unmappedPrevious=0,unknownSite=0;
  const scoped=[];
  for(const row of events??[]){
    if(row.organization_id!==organizationId)continue;
    const station=String(row.site??"").trim().toUpperCase();
    if(!/^[A-Z]{3}\d{1,2}$/.test(station)){if(selected==="ALL"&&!allowed.size)unknownSite++;continue;}
    if(allowed.size&&!allowed.has(station))continue;
    if(selected!=="ALL"&&station!==selected)continue;
    if(metric==="dnr"&&row.dnr_concession!==true)continue;
    const date=String(row.feedback_date??"").slice(0,10);
    if(!isoDate(date)||date<(windows.previousStart||windows.start)||date>windows.end)continue;
    if(!row.id||seen.has(row.id))continue;
    seen.add(row.id);
    scoped.push({...row,site:station,feedback_date:date});
  }
  // DNR views count identifiable shipments once, excluding conflicting location
  // or date evidence rather than assigning a shipment to an arbitrary district.
  const unique=new Map(),conflicting=new Set();
  for(const row of scoped){
    const tid=String(row.tracking_id??"").trim().toUpperCase();
    const key=metric==="dnr"&&/^[A-Z0-9-]{6,80}$/.test(tid)?"shipment:"+tid:"row:"+row.id;
    const old=unique.get(key);
    if(old){
      const oldUnit=postcodeLocation(old.postal_code),newUnit=postcodeLocation(row.postal_code);
      if(old.site!==row.site||old.feedback_date!==row.feedback_date||postcodeDistrict(old.postal_code)!==postcodeDistrict(row.postal_code)||(oldUnit&&newUnit&&oldUnit!==newUnit))conflicting.add(key);
      else if(!oldUnit&&newUnit)unique.set(key,row);
    }else unique.set(key,row);
  }
  for(const key of conflicting)unique.delete(key);
  for(const row of unique.values()){
    const now=row.feedback_date>=windows.start;
    if(now)current++;else previous++;
    if(includePostcodes){
      const unit=postcodeLocation(row.postal_code);
      if(unit){
        if(!units.has(unit))units.set(unit,{postcode:unit,current:0,previous:0});
        const group=units.get(unit);
        if(now){group.current++;if(postcodeSector(unit))sectorMappedCurrent++;else unitMappedCurrent++;}else{group.previous++;if(postcodeSector(unit))sectorMappedPrevious++;else unitMappedPrevious++;}
      }
    }
    const district=postcodeDistrict(row.postal_code);
    if(!district){if(now)unmappedCurrent++;else unmappedPrevious++;continue;}
    if(!groups.has(district))groups.set(district,{district,current:0,previous:0});
    const group=groups.get(district);
    if(now)group.current++;else group.previous++;
  }
  const districts=[...groups.values()].map(g=>({...g,change:g.current-g.previous})).sort((a,b)=>b.current-a.current||b.previous-a.previous||a.district.localeCompare(b.district));
  const detailed=includePostcodes?{postcodeUnits:[...units.values()].map(g=>({...g,change:g.current-g.previous})).sort((a,b)=>b.current-a.current||b.previous-a.previous||a.postcode.localeCompare(b.postcode)),unitMappedCurrent,unitMappedPrevious,sectorMappedCurrent,sectorMappedPrevious}:{};
  return {windows,current,previous,unmappedCurrent,unmappedPrevious,unknownSite,districts,mappedCurrent:current-unmappedCurrent,conflictingShipments:conflicting.size,...detailed};
}

// Data is read through the existing authenticated client and RLS. Do not use service role.
export async function fetchDeliveryHeatmapEvents(supabase,{organizationId,site="all",allowedSites=[],end,weeks=4,period,customStart,metric="all",signal}){
  if(!organizationId)throw new Error("Workspace is required.");
  if(!["all","dnr"].includes(metric))throw new Error("Invalid feedback metric.");
  const windows=heatmapWindows(end,weeks,period,customStart);
  const allowed=[...new Set(allowedSites.map(v=>String(v).trim().toUpperCase()).filter(Boolean))];
  const selected=String(site).trim().toUpperCase();
  if(selected!=="ALL"&&allowed.length&&!allowed.includes(selected))throw new Error("Station outside your workspace access.");
  const rows=[],size=500,maxPages=200;
  for(let page=0;page<maxPages;page++){
    let q=supabase.from("feedback_events").select("id,organization_id,site,feedback_date,postal_code,dnr_concession,tracking_id").eq("organization_id",organizationId).gte("feedback_date",windows.previousStart||windows.start).lte("feedback_date",windows.end);
    if(metric==="dnr")q=q.eq("dnr_concession",true);
    if(signal)q=q.abortSignal(signal);
    if(selected!=="ALL")q=q.eq("site",selected);
    else if(allowed.length)q=q.in("site",allowed);
    const {data,error}=await q.order("feedback_date",{ascending:true}).order("id",{ascending:true}).range(page*size,(page+1)*size-1);
    if(error)throw error;
    rows.push(...(data||[]));
    if(!data||data.length<size)return rows;
  }
  throw new Error("Too many events for a complete analysis. Choose a shorter period or one station.");
}

// Rank only the already scoped, deduplicated aggregates used by the map.
// Share is a proportion of reported concessions, never a delivery failure rate.
export function rankConcessionAreas(result,{detail=false}={}){
  const comparable=Boolean(result.windows?.previousStart);
  const rows=(detail?result.postcodeUnits:result.districts)||[];
  return rows.map(row=>{
    const current=row.current,previous=comparable?row.previous:null;
    const change=comparable?current-previous:null;
    return {area:detail?row.postcode:row.district,current,previous,change,
      share:result.current>0?current/result.current*100:0,
      percentChange:comparable&&previous>0?change/previous*100:null,
      trend:!comparable?"unavailable":previous===0&&current>0?"new":change>0?"up":change<0?"down":"flat",
      recurring:comparable&&current>0&&previous>0};
  }).sort((a,b)=>b.current-a.current||(b.previous??0)-(a.previous??0)||a.area.localeCompare(b.area));
}
