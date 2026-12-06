// Native Canvas PNG renderer: no SVG foreignObject or remote fonts required.
export function dls4ExportLayout(waves, textSize="medium") {
  if(!Array.isArray(waves)||!waves.length)throw new Error("No visible waves to export");
  const width=920, rowHeight=textSize==="large"?43:textSize==="small"?32:37;
  let height=12;
  const blocks=waves.map(wave=>{
    const sections=[["A",[]],["B",[]],["REVIEW STAGING",[]]];
    for(const row of wave.rows){
      const letter=(String(row.staging||"").match(/STG[- ]?([A-Z])/i)||[])[1]?.toUpperCase();
      sections[letter==="A"?0:letter==="B"?1:2][1].push(row);
    }
    const groups=sections.filter(([,rows])=>rows.length).map(([label,rows])=>({
      label,rows:[...rows].sort((a,b)=>String(a.staging||"").localeCompare(String(b.staging||""),undefined,{numeric:true})||String(a.route||"").localeCompare(String(b.route||""),undefined,{numeric:true}))
    }));
    height+=100+groups.reduce((sum,g)=>sum+64+g.rows.length*rowHeight,0)+48;
    return {...wave,groups};
  });
  height+=12;
  const scale=Math.min(2,4096/Math.max(width,height),Math.sqrt(4000000/(width*height)));
  return {width,height,rowHeight,scale,blocks};
}
export function paintDls4Export(ctx,layout,logo,date){
  const {width,height,rowHeight,blocks}=layout;
  const rect=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h)};
  const text=(value,x,y,size,color,maxWidth,align="left",weight=700)=>{
    ctx.fillStyle=color;ctx.font=weight+" "+size+"px Arial, sans-serif";ctx.textAlign=align;ctx.textBaseline="middle";
    ctx.fillText(String(value??"—"),x,y,maxWidth);
  };
  rect(0,0,width,height,"#f4f7fa");
  let y=12;
  for(const wave of blocks){
    const navy=wave.index===0?"#162d46":"#62328d";
    rect(12,y,896,94,navy);
    if(logo?.naturalWidth&&logo?.naturalHeight){
      const w=Math.min(72,56*logo.naturalWidth/logo.naturalHeight),h=w*logo.naturalHeight/logo.naturalWidth;
      ctx.drawImage(logo,24,y+47-h/2,w,h);
    }
    text("DCSL",105,y+33,27,"#ffffff",150);
    text("DELIVERING A BRIGHTER TOMORROW",105,y+61,10,"#d1dce9",220);
    text(wave.title,460,y+34,25,"#ffffff",290,"center",800);
    text(date,460,y+62,13,"#e1e9f4",290,"center");
    text("IN PARKING",790,y+26,12,"#ffffff",200,"center");
    text(wave.parking,790,y+51,28,"#ffdf58",205,"center",900);
    text(wave.loading?"LOAD "+wave.loading:"",790,y+76,13,"#ffffff",205,"center");
    y+=100;
    for(const group of wave.groups){
      const review=group.label==="REVIEW STAGING",isB=group.label==="B";
      const color=review?"#825b18":isB?"#2465ac":"#16824b";
      rect(12,y,896,34,color);
      text(review?"REVIEW STAGING":"STAGING "+group.label,460,y+17,18,"#ffffff",350,"center",800);
      text(group.rows.length+" DRIVERS",890,y+17,12,"#ffffff",130,"right");
      y+=34;
      rect(12,y,896,30,"#e5edf4");
      text("ROUTE",28,y+15,13,"#52677d",145);
      text("DRIVER NAME",190,y+15,13,"#52677d",450);
      text("STAGING",675,y+15,13,"#52677d",215);
      y+=30;
      for(const [i,row] of group.rows.entries()){
        rect(12,y,896,rowHeight,i%2?"#f7f9fb":"#ffffff");
        text(row.route||"—",28,y+rowHeight/2,17,"#174f7b",145);
        text(row.driver||"—",190,y+rowHeight/2,rowHeight===43?21:18,"#172d40",468);
        rect(668,y+5,225,rowHeight-10,review?"#fff3dd":isB?"#e7f1f9":"#e9f5ed");
        text(row.staging||"—",780,y+rowHeight/2,16,color,215,"center");
        rect(12,y+rowHeight-1,896,1,"#e0e7ef");
        y+=rowHeight;
      }
    }
    rect(12,y,896,38,navy);
    text("ONE TEAM · SAFER DELIVERIES · STRONGER TOMORROW",24,y+19,11,"#ffffff",390);
    text("DCSL · DRIVE · DELIVER · SUCCEED",505,y+19,11,"#ffffff",270,"center");
    text("DLS4 · Make It Happen",896,y+19,11,"#ffffff",180,"right");
    y+=48;
  }
}
export async function createDls4Png(waves,{textSize,logo,date}={}){
  const layout=dls4ExportLayout(waves,textSize);
  const canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.floor(layout.width*layout.scale));
  canvas.height=Math.max(1,Math.floor(layout.height*layout.scale));
  try{
    const ctx=canvas.getContext("2d");
    if(!ctx)throw new Error("Canvas unavailable");
    ctx.scale(canvas.width/layout.width,canvas.height/layout.height);
    if(logo&&!logo.naturalWidth&&typeof logo.decode==="function"){try{await logo.decode()}catch{}}
    paintDls4Export(ctx,layout,logo,date);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
    if(blob?.size)return blob;
    const url=canvas.toDataURL("image/png");
    if(!url.startsWith("data:image/png;base64,"))throw new Error("PNG encoding failed");
    const bytes=Uint8Array.from(atob(url.split(",")[1]),char=>char.charCodeAt(0));
    if(!bytes.length)throw new Error("PNG encoding failed");
    return new Blob([bytes],{type:"image/png"});
  }finally{canvas.width=0;canvas.height=0}
}
