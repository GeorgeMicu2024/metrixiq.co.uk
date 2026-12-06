"use client";
import {useLayoutEffect,useRef} from "react";
import {densityPixels} from "../../lib/analytics/concessionDensity";
// Draw directly into the existing canvas before paint: no PNG encoding, no
// asynchronous image replacement on every camera frame.
export default function ConcessionDensityLayer({field,width,height}){
  const canvasRef=useRef(null);
  useLayoutEffect(()=>{
    const canvas=canvasRef.current;
    if(!canvas||!field)return;
    const ctx=canvas.getContext("2d");
    if(!ctx)return;
    ctx.clearRect(0,0,field.columns,field.rows);
    if(field.peak<=0)return;
    const image=ctx.createImageData(field.columns,field.rows);
    image.data.set(densityPixels(field));
    ctx.putImageData(image,0,0);
  },[field]);
  if(!field)return null;
  return <foreignObject data-testid="concession-density-layer" width={width} height={height} pointerEvents="none" aria-hidden="true"><canvas ref={canvasRef} className="hm-density-canvas" width={field.columns} height={field.rows}/></foreignObject>;
}
