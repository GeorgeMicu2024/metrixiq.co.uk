export const APPEAL_TYPES=["DCR","PSB","IADC","Scorecard"];
const clean=value=>String(value??"").trim();
export function buildExemptionDraft(input={}){
 const type=APPEAL_TYPES.includes(input.type)?input.type:"";
 const site=clean(input.site).toUpperCase();
 const period=clean(input.period);
 const facts=clean(input.facts);
 const evidence=clean(input.evidence);
 const explanation=clean(input.explanation);
 const request=clean(input.request);
 const missing=[];
 if(!type)missing.push("Metric");
 if(!/^[A-Z]{3}[0-9]{1,2}$/.test(site))missing.push("Station");
 if(!/^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/.test(period))missing.push("Reporting week (YYYY-Www)");
 if(!facts)missing.push("Observed report discrepancy");
 if(!evidence)missing.push("Evidence references");
 if(!request)missing.push("Requested review");
 const lines=[
  "Subject: "+(type||"[metric]")+" review request — "+(site||"[station]")+" — "+(period||"[week]"),
  "",
  "Hi team,",
  "",
  "Could you please review the "+(type||"[metric]")+" result for "+(site||"[station]")+" during "+(period||"[week]")+"?",
  "",
  "Reported discrepancy (manager-reviewed):",
  facts||"[Add the observed result and discrepancy.]",
  "",
  "Supporting evidence references:",
  evidence||"[Add report names, relevant tracking IDs, incident references or other verified records.]",
 ];
 if(clean(input.incidentReference))lines.push("Related internal incident: "+clean(input.incidentReference));
 lines.push("","Operational context / manager explanation:",explanation||"No additional explanation supplied.","","Requested action:",request||"[Specify the review or correction requested.]","","Please assess the evidence and confirm whether a correction or exemption is applicable. Thank you.");
 return {text:lines.join("\n"),missing,ready:missing.length===0};
}
