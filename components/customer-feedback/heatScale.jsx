// One colour scale for every heatmap surface (maps, rankings, grid, legend).
// Light amber for the quietest areas through to deep red for the busiest.
export const HEAT_RAMP=["#fde9b8","#fdc583","#f98b55","#e0452f","#a50f15"];
export const HEAT_EMPTY="#eef2f5";

export function heatLevel(value,max){
  if(!value)return -1;
  const share=value/Math.max(1,max);
  return share>=.8?4:share>=.55?3:share>=.3?2:share>=.12?1:0;
}
export function heatColor(value,max){
  const level=heatLevel(value,max);
  return level<0?HEAT_EMPTY:HEAT_RAMP[level];
}
export function heatText(value,max){
  const level=heatLevel(value,max);
  return level<0?"#7b8a98":level>=3?"#fff":"#5a1d0b";
}
export const formatNumber=n=>Number(n||0).toLocaleString("en-GB");
export function changeLabel(change){
  if(!change)return "–";
  return (change>0?"▲ +":"▼ ")+change;
}
export function changeTone(change){
  return change>0?"up":change<0?"down":"flat";
}

// Glow gradients used beneath hotspot markers on both maps.
export function HeatGradients({prefix}){
  return <defs>{HEAT_RAMP.map((c,i)=><radialGradient key={i} id={prefix+i}>
    <stop offset="0" stopColor={c} stopOpacity=".85"/>
    <stop offset=".5" stopColor={c} stopOpacity=".38"/>
    <stop offset="1" stopColor={c} stopOpacity="0"/>
  </radialGradient>)}</defs>;
}

export function HeatLegend({title,max}){
  const mid=Math.round(max/2);
  return <div className="hm-legend">
    <span>{title}</span>
    <div className="hm-ramp" style={{background:"linear-gradient(90deg,"+HEAT_RAMP.join(",")+")"}}/>
    <div className="hm-ramp-labels"><span>1</span>{mid>1&&mid<max&&<span>{mid}</span>}<span>{max}</span></div>
  </div>;
}
