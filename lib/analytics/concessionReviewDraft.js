import { postcodeDistrict } from "./deliveryHeatmap.js";

const clean=(v,max=2000)=>String(v??"").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g," ").trim().slice(0,max);
const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v);
export function buildConcessionReviewDraft({group,period,reviewedEvidence,requestedReview,approved=false}){
  if(!approved)throw Error("Confirm the evidence has been manually reviewed before preparing a report.");
  const evidence=clean(reviewedEvidence),request=clean(requestedReview,1000);
  if(!evidence||!request)throw Error("Enter reviewed evidence and the requested review.");
  if(!period||!validDate(period.start)||!validDate(period.end)||period.start>period.end)throw Error("Invalid reporting period.");
  if(!group||!Array.isArray(group.events))throw Error("Select a verified destination.");
  const shipments=new Map();
  for(const event of group.events){
    const id=clean(event.tracking,80).toUpperCase(),site=clean(event.site,10).toUpperCase(),date=clean(event.date,10);
    if(!/^[A-Z0-9-]{6,80}$/.test(id)||!/^[A-Z]{3}\d{1,2}$/.test(site)||!validDate(date)||date<period.start||date>period.end)throw Error("Shipment evidence is invalid or outside the selected period.");
    const old=shipments.get(id);
    if(old&&(old.site!==site||old.date!==date))throw Error("Conflicting shipment evidence.");
    shipments.set(id,{site,date});
  }
  if(shipments.size<2)throw Error("At least two distinct shipment records are required.");
  const districts=[...new Set((group.postcodes||[]).map(postcodeDistrict).filter(Boolean))].sort();
  if(districts.length!==1)throw Error("Destination postcode evidence is missing or inconsistent.");
  const lines=[...shipments.entries()].sort((a,b)=>a[1].date.localeCompare(b[1].date)||a[0].localeCompare(b[0])).map(([id,e])=>"- "+e.date+" | "+e.site+" | "+id);
  return [
    "Subject: Request for review of repeated DNR concessions",
    "",
    "Hi Team,",
    "",
    "Could you please review the following distinct DNR concession records, matched to the same delivery destination using independently reviewed destination evidence?",
    "",
    "Reporting period: "+period.start+" to "+period.end,
    "Postcode district: "+districts[0],
    "Distinct shipments: "+shipments.size,
    "Known distinct drivers: "+Math.min(shipments.size,Math.max(0,Math.trunc(Number(group.driverCount)||0))),
    "",
    "Shipment references:",
    ...lines,
    "",
    "Evidence reviewed:",
    evidence,
    "",
    "Requested review:",
    request,
    "",
    "The repeated reports are a request for investigation, not a finding of customer abuse or driver fault. Please validate the delivery evidence and any applicable correction or exemption through the authorised investigation process.",
    "",
    "Thank you."
  ].join("\n");
}
