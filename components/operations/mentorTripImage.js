// Export only the confirmed rows already displayed by MentorView.
export function createNoTripImage(rows,site,period,complete){
  if(!rows.length)throw Error("No confirmed rows to export.");
  const width=1440,rowHeight=48,height=190+rows.length*rowHeight;
  const canvas=document.createElement("canvas");
  const scale=Math.min(2,8192/width,8192/height,Math.sqrt(16000000/(width*height)));
  canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("Image export unavailable.");
  ctx.scale(scale,scale);
  const rect=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
  const text=(v,x,y,w,color,size=19,bold=false)=>{ctx.fillStyle=color;ctx.font=(bold?"700 ":"500 ")+size+"px Arial,sans-serif";ctx.textBaseline="middle";ctx.fillText(String(v??"—"),x+10,y,w-20);};
  rect(0,0,width,height,"#fff");rect(0,0,width,88,"#18213d");
  text("MetrixIQ · eMentor Trip Check",20,27,width-40,"#fff",26,true);text(site+" · "+period,20,62,width-40,"#dce7fb",19);
  text("No Trip Recorded / Trip Not Closed · "+rows.length+" flagged rows",20,112,width-40,"#991b1b",24,true);
  const cols=[["Driver",300],["TRID",230],["Begin",150],["End",150],["Status",570]];
  let x=20;for(const [name,w] of cols){rect(x,138,w,42,"#25314f");text(name,x,159,w,"#fff",18,true);x+=w;}
  rows.forEach((r,i)=>{let x=20,y=180+i*rowHeight;const values=[r.driverName,r.trid,r.beginRouteTime,r.endRouteTime,r.status];cols.forEach(([,w],j)=>{rect(x,y,w,rowHeight,j===4?"#fee2e2":i%2?"#f1f5f9":"#fff");ctx.strokeStyle="#dbe3ef";ctx.strokeRect(x,y,w,rowHeight);text(values[j],x,y+rowHeight/2,w,j===4?"#991b1b":"#17233d",18,j===0||j===4);x+=w;});});
  // Footer adds a visible warning when the shift evidence is incomplete.
  if(!complete){const extended=document.createElement("canvas");extended.width=canvas.width;extended.height=canvas.height+Math.ceil(42*scale);const c=extended.getContext("2d");c.fillStyle="#fff";c.fillRect(0,0,extended.width,extended.height);c.drawImage(canvas,0,0);c.scale(scale,scale);c.fillStyle="#854d0e";c.font="bold 17px Arial";c.fillText("Partial evidence · Verify eMentor Shift Report (VRM).",30,height+24);return asFile(extended,site,period);}
  return asFile(canvas,site,period);
}
function asFile(canvas,site,period){const data=canvas.toDataURL("image/png");if(!data.startsWith("data:image/png;base64,"))throw Error("Unable to generate image.");const bytes=Uint8Array.from(atob(data.split(",")[1]),c=>c.charCodeAt(0));return new File([bytes],"eMentor-No-Trip-"+(site+"-"+period).replace(/[^a-z0-9-]/gi,"-")+".png",{type:"image/png"});}
