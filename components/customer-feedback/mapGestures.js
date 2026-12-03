"use client";
import {useEffect,useRef} from "react";

// Drag to pan and scroll (or pinch on a trackpad) to zoom an SVG map.
// Callbacks receive pixel movement and the map's on-screen box so each map can
// convert to its own coordinate system. A drag suppresses the click that follows it.
export function useMapGestures(ref,{onPan,onZoom},ready=true){
  const handlers=useRef({onPan,onZoom});
  handlers.current={onPan,onZoom};
  const dragged=useRef(false);
  useEffect(()=>{
    const el=ref.current;
    if(!el)return;
    let start=null;
    const down=e=>{
      if(e.button!==0)return;
      start={x:e.clientX,y:e.clientY,id:e.pointerId};
      dragged.current=false;
    };
    const move=e=>{
      if(!start||e.pointerId!==start.id)return;
      const dx=e.clientX-start.x,dy=e.clientY-start.y;
      if(!dragged.current&&Math.hypot(dx,dy)<4)return;
      if(!dragged.current){dragged.current=true;try{el.setPointerCapture(e.pointerId);}catch{}}
      const rect=el.getBoundingClientRect();
      if(rect.width&&rect.height)handlers.current.onPan?.(dx,dy,rect);
      start={...start,x:e.clientX,y:e.clientY};
      el.style.cursor="grabbing";
    };
    const up=e=>{
      if(!start||e.pointerId!==start.id)return;
      start=null;el.style.cursor="";
      try{el.releasePointerCapture(e.pointerId);}catch{}
      // Keep the flag until the click event has been dispatched.
      setTimeout(()=>{dragged.current=false;},0);
    };
    const wheel=e=>{
      e.preventDefault();
      const rect=el.getBoundingClientRect();
      const factor=Math.exp(-Math.max(-60,Math.min(60,e.deltaY))*0.006);
      handlers.current.onZoom?.(factor,e.clientX-rect.left,e.clientY-rect.top,rect);
    };
    const click=e=>{if(dragged.current){e.stopPropagation();e.preventDefault();}};
    el.addEventListener("pointerdown",down);
    el.addEventListener("pointermove",move);
    el.addEventListener("pointerup",up);
    el.addEventListener("pointercancel",up);
    el.addEventListener("wheel",wheel,{passive:false});
    el.addEventListener("click",click,true);
    return()=>{
      el.removeEventListener("pointerdown",down);
      el.removeEventListener("pointermove",move);
      el.removeEventListener("pointerup",up);
      el.removeEventListener("pointercancel",up);
      el.removeEventListener("wheel",wheel);
      el.removeEventListener("click",click,true);
    };
  },[ref,ready]);
}
