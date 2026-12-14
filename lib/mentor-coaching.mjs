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
  const heading=ro?"*eMentor – "+site+" | "+period+"*":"*eMentor – "+site+" | "+period+"*";
  const intro=below?(ro?rows.length+" șoferi sub scorul minim de "+threshold+". Vă rog să îmbunătățiți rezultatele și să conduceți în siguranță.":rows.length+" drivers are below the minimum score of "+threshold+". Please improve your results and drive safely."):(ro?"Felicitări celor "+rows.length+" șoferi cu scor de "+threshold+" sau mai mare! Continuați la fel.": "Well done to the "+rows.length+" drivers scoring "+threshold+" or above! Keep up the good work.");
  const tips=a.risks.map(r=>"• "+(ro?r.ro:r.en)+": "+(ro?r.high+" risc ridicat, "+r.medium+" risc mediu. "+r.tipRo:r.high+" high risk, "+r.medium+" medium risk. "+r.tipEn));
  if(a.speeding>0)tips.unshift(ro?"⚠️ "+a.speeding+" evenimente de viteză raportate la "+a.speedingDrivers+" șoferi. Respectați limitele de viteză.":"⚠️ "+a.speeding+" speeding events reported across "+a.speedingDrivers+" drivers. Follow speed limits.");
  if(a.incomplete>0)tips.push(ro?"• "+a.incomplete+" șoferi au mai multe cursuri de training decât cursuri finalizate. Verificați și terminați trainingul alocat.":"• "+a.incomplete+" drivers have more training items than completions. Review and complete outstanding assigned training.");
  if(!tips.length)tips.push(ro?"Nu există categorii de risc mediu/ridicat sau evenimente de viteză raportate în datele disponibile.":"No medium/high risk categories or speeding events were reported in the available data.");
  return [heading,intro,ro?"*Aspecte de urmărit:*":"*Areas to focus on:*",...tips,ro?"Siguranța este prioritară. Porniți eMentor înainte de a conduce și închideți cursa după ce ați parcat în siguranță.":"Safety comes first. Start eMentor before driving and end the trip once safely parked."].join("\n\n");
}
export function noTripMessage(rows,{site,period,language="en",complete=false}){
  if(!rows.length)return "";
  const ro=language==="ro",unclosed=rows.filter(r=>/23:59|not closed|not ended/i.test(r.status||"")).length,other=rows.length-unclosed;
  const lines=[ "*eMentor – "+site+" | "+period+"*",ro?rows.length+" înregistrări necesită verificare în raportul eMentor.":rows.length+" eMentor trip records require review."];
  if(other)lines.push(ro?other+" fără cursă înregistrată / alte probleme de înregistrare.":other+" no-trip / other recording issues.");
  if(unclosed)lines.push(ro?unclosed+" curse semnalate ca neînchise.":unclosed+" trips flagged as not closed.");
  if(!complete)lines.push(ro?"Lista poate fi incompletă; verificați Shift Report.":"This list may be incomplete; verify the Shift Report.");
  lines.push(ro?"Porniți cursa înainte de plecare și apăsați End Trip după ce ați parcat în siguranță. Dacă aplicația nu funcționează, anunțați managerul.":"Start your trip before driving and press End Trip after safely parking. Report any app issues to your manager.");
  return lines.join("\n\n");
}
