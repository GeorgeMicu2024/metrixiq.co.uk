"use client";
import {useEffect,useState} from "react";
import {densityPixels} from "../../lib/analytics/concessionDensity";
export default function ConcessionDensityLayer({field,width,height}){
  const [rendered,setRendered]=useState(null);
  useEffect(()=>{
    if(!field||field.peak<=0){setRendered(null);return;}
    const canvas=document.createElement("canvas");canvas.width=field.columns;canvas.height=field.rows;
    const ctx=canvas.getContext("2d");if(!ctx){setRendered(null);return;}
    const image=ctx.createImageData(field.columns,field.rows);image.data.set(densityPixels(field));ctx.putImageData(image,0,0);
    setRendered({field,src:canvas.toDataURL("image/png")});
  },[field]);
  if(!rendered||rendered.field!==field)return null;
  return <image data-testid="concession-density-layer" width={width} height={height} href={rendered.src} preserveAspectRatio="none" pointerEvents="none" aria-hidden="true"/>;
}
