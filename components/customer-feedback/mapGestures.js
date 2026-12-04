"use client";
import {useEffect,useRef} from "react";
import {gestureSample,gestureDelta} from "../../lib/analytics/mapGestureMath";

// Native pointer events support touch, mouse and pen. Two active fingers
// zoom around their moving midpoint; one finger pans. Only the map owns touch.
export function useMapGestures(ref,{onPan,onZoom},ready=true){
  const handlers=useRef({onPan,onZoom});
  handlers.current={onPan,onZoom};
  useEffect(()=>{
    const el=ref.current;
    if(!ready||!el)return;
    const points=new Map();
    let previous=null,frame=0,dragged=false,suppressUntil=0;
    const capture=id=>{try{el.setPointerCapture(id);}catch{}};
    const release=id=>{try{if(el.hasPointerCapture(id))el.releasePointerCapture(id);}catch{}};
    const flush=()=>{
      frame=0;
      const current=gestureSample(points),delta=gestureDelta(previous,current);
      if(!delta||!current)return;
      if(!dragged&&current.count===1&&Math.hypot(delta.dx,delta.dy)<4)return;
      if(!dragged){dragged=true;for(const id of points.keys())capture(id);}
      const rect=el.getBoundingClientRect();
      if(rect.width&&rect.height){
        if(current.count===2)handlers.current.onZoom?.(delta.factor,delta.x-rect.left,delta.y-rect.top,rect,delta.dx,delta.dy);
        else if(delta.dx||delta.dy)handlers.current.onPan?.(delta.dx,delta.dy,rect);
      }
      previous=current;el.style.cursor="grabbing";
    };
    const cancelFrame=()=>{if(frame){cancelAnimationFrame(frame);frame=0;}};
    const down=e=>{
      if(e.button!==0||points.has(e.pointerId)||points.size>=2)return;
      if(!points.size){dragged=false;suppressUntil=0;}
      cancelFrame();
      points.set(e.pointerId,{x:e.clientX,y:e.clientY});
      previous=gestureSample(points);
      if(points.size===2){dragged=true;for(const id of points.keys())capture(id);if(e.cancelable)e.preventDefault();}
    };
    const move=e=>{
      if(!points.has(e.pointerId))return;
      points.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(points.size===2&&e.cancelable)e.preventDefault();
      if(!frame)frame=requestAnimationFrame(flush);
    };
    const end=(e,cancelled=false)=>{
      if(!points.has(e.pointerId))return;
      if(!cancelled){points.set(e.pointerId,{x:e.clientX,y:e.clientY});if(frame){cancelFrame();flush();}}
      else cancelFrame();
      points.delete(e.pointerId);release(e.pointerId);
      previous=gestureSample(points);
      if(dragged)suppressUntil=performance.now()+500;
      if(!points.size){el.style.cursor="";dragged=false;}
    };
    const up=e=>end(e),cancel=e=>end(e,true);
    const leave=e=>{if(points.has(e.pointerId)&&e.pointerType==="mouse"&&!el.hasPointerCapture(e.pointerId))end(e,true);};
    const wheel=e=>{
      e.preventDefault();
      const rect=el.getBoundingClientRect();
      if(!rect.width||!rect.height)return;
      const factor=Math.exp(-Math.max(-60,Math.min(60,e.deltaY))*0.006);
      handlers.current.onZoom?.(factor,e.clientX-rect.left,e.clientY-rect.top,rect);
    };
    const click=e=>{if(e.detail!==0&&(dragged||performance.now()<suppressUntil)){e.stopPropagation();e.preventDefault();}};
    el.addEventListener("pointerdown",down,{passive:false});
    el.addEventListener("pointermove",move,{passive:false});
    el.addEventListener("pointerup",up);
    el.addEventListener("pointercancel",cancel);
    const lost=e=>{if(e.target===el)cancel(e);};
    el.addEventListener("lostpointercapture",lost);
    el.addEventListener("pointerleave",leave);
    el.addEventListener("wheel",wheel,{passive:false});
    el.addEventListener("click",click,true);
    return()=>{
      cancelFrame();
      el.removeEventListener("pointerdown",down);
      el.removeEventListener("pointermove",move);
      el.removeEventListener("pointerup",up);
      el.removeEventListener("pointercancel",cancel);
      el.removeEventListener("lostpointercapture",lost);
      el.removeEventListener("pointerleave",leave);
      el.removeEventListener("wheel",wheel);
      el.removeEventListener("click",click,true);
      for(const id of points.keys())release(id);
      points.clear();el.style.cursor="";
    };
  },[ref,ready]);
}
