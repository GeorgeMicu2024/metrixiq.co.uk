const CATEGORIES=[
  ["speedingRisk","Speeding","Viteză","Respect speed limits, anticipate changes in limits and slow down for road conditions.","Respectați limitele de viteză, anticipați schimbările de limită și adaptați viteza la condițiile de drum."],
  ["distraction","Distraction","Distragerea atenției","Set navigation before driving; never touch your phone while driving. Stop safely if you need to use it.","Setați navigația înainte de plecare; nu folosiți telefonul în mers. Opriți în siguranță dacă este necesar."],
  ["braking","Braking","Frânare","Keep a safe following distance and anticipate traffic so you can brake progressively.","Păstrați distanța de siguranță și anticipați traficul pentru a frâna progresiv."],
  ["acceleration","Acceleration","Accelerare","Accelerate smoothly and progressively; avoid harsh starts.","Accelerați lin și progresiv; evitați plecările bruște."],
  ["cornering","Cornering","Viraje","Reduce speed before bends and steer smoothly.","Reduceți viteza înainte de viraje și manevrați lin volanul."]
];
function level(v){const t=String(v||"").trim().toLowerCase();return t==="high risk"||t==="high"?2:t==="medium risk"||t==="medium"?1:0;}
function number(v){return v!==null&&v!==undefined&&String(v).trim()!==""&&Number.isFinite(Number(v))?Number(v):null;}
export function mentorGroups(rows,threshold=815){
  const eligible=rows.filter(r=>!r.row?.is_hidden&&number(r.score)!==null);
  return {below:eligible.filter(r=>Number(r.score)<threshold),passed:eligible.filter(r=>Number(r.score)>=threshold)};
}
export function analyseMentor(rows){
  const risks=CATEGORIES.map(([key,en,ro,tipEn,tipRo],i)=>{
    let high=0,medium=0;
    for(const r of rows){const score=level(r[key]);if(score===2)high++;if(score===1)medium++;}
    return {key,en,ro,tipEn,tipRo,high,medium,order:i};
  }).filter(r=>r.high+r.medium>0).sort((a,b)=>b.high-a.high||b.medium-a.medium||a.order-b.order);
  const speeding=rows.reduce((sum,r)=>sum+Math.max(0,number(r.speedingEvents)||0),0);
  const speedingDrivers=rows.filter(r=>(number(r.speedingEvents)||0)>0).length;
  const incomplete=rows.filter(r=>number(r.training)!==null&&number(r.completed)!==null&&Number(r.training)>Number(r.completed)).length;
  return {risks,speeding,speedingDrivers,incomplete};
}
export function mentorMessage(rows,{group,threshold=815,site,period,language="en"}){
  if(!rows.length)return "";
  const ro=language==="ro",a=analyseMentor(rows),below=group==="below";
  const heading="*eMentor – "+site+" | "+period+"*";
  const intro=below?(ro?rows.length+" șoferi sub minimul de "+threshold+". Vă rog să îmbunătățiți scorul.":rows.length+" drivers below the minimum score of "+threshold+". Please improve."):(ro?"Felicitări celor "+rows.length+" șoferi cu scor de "+threshold+" sau mai mare!":"Well done to the "+rows.length+" drivers scoring "+threshold+" or above! 👏");
  const advice={
    speedingRisk:["Respect speed limits.","Respectați limitele de viteză."],
    distraction:["Avoid distractions. Never touch your phone while driving.","Evitați distragerile. Nu folosiți telefonul în mers."],
    braking:["Keep a safe distance and brake smoothly.","Păstrați distanța și frânați lin."],
    acceleration:["Accelerate smoothly.","Accelerați lin."],
    cornering:["Slow down before bends.","Reduceți viteza înainte de viraje."]
  };
  const keys=[...new Set([...(a.speeding>0?["speedingRisk"]:[]),...a.risks.map(r=>r.key)])];
  const tips=keys.slice(0,below?4:2).map(k=>"• "+advice[k][ro?1:0]);
  if(below&&a.incomplete>0)tips.push(ro?"• Finalizați trainingul alocat.":"• Complete outstanding training.");
  const closing=below?(ro?"Scor minim: "+threshold+". Conduceți în siguranță!":"Minimum score: "+threshold+". Drive safely!"):(ro?"Continuați la fel și mențineți scorul ridicat!":"Keep up the good work and stay safe!");
  return [heading,intro,...(tips.length?[ (ro?"*De îmbunătățit:*":"*Focus on:*")+"\n"+tips.join("\n")]:[]),closing].join("\n\n");
}
export function noTripMessage(rows,{site,period,language="en",complete=false}){
  if(!rows.length)return "";
  const ro=language==="ro";
  return ["*eMentor – "+site+" | "+period+"*",ro?"⚠️ "+rows.length+" înregistrări de verificat. Porniți eMentor înainte de plecare și apăsați End Trip după ce ați parcat în siguranță.":"⚠️ "+rows.length+" trip records need checking. Start eMentor before driving and press End Trip once safely parked.",...(!complete?[ro?"Verificați și Shift Report.":"Verify the Shift Report too."]:[])].join("\n\n");
}
