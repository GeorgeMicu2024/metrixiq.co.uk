"use client";
import {useEffect,useRef} from "react";
import {gestureSample,gestureDelta} from "../../lib/analytics/mapGestureMath";

// Native Touch Events own fingers (including WebKit); Pointer Events own mouse/pen.
// Never run both input paths for a single gesture.
export function useMapGestures(ref,{onPan,onZoom,onEnd},ready=true){
  const handlers=useRef({onPan,onZoom,onEnd});
  handlers.current={onPan,onZoom,onEnd};
  useEffect(()=>{
    const el=ref.current;
    if(!ready||!el)return;
    const points=new Map();
    let previous=null,frame=0,dragged=false,suppressUntil=0,touchActive=false,wheelTimer=0;
    const ownedTouches=new Set();
    const finish=()=>handlers.current.onEnd?.();
    const stopWheel=()=>{if(wheelTimer){clearTimeout(wheelTimer);wheelTimer=0;}};
    const touches=new Map();
    const capture=id=>{try{el.setPointerCapture(id);}catch{}};
    const release=id=>{try{if(el.hasPointerCapture(id))el.releasePointerCapture(id);}catch{}};
    const flush=()=>{
      frame=0;
      const current=gestureSample(points),delta=gestureDelta(previous,current);
      if(!delta||!current)return;
      if(!dragged&&current.count===1&&Math.hypot(delta.dx,delta.dy)<4)return;
      if(!dragged){dragged=true;if(!touchActive)for(const id of points.keys())capture(id);}
      const rect=el.getBoundingClientRect();
      if(rect.width&&rect.height){
        if(current.count===2)handlers.current.onZoom?.(delta.factor,delta.x-rect.left,delta.y-rect.top,rect,delta.dx,delta.dy);
        else if(delta.dx||delta.dy)handlers.current.onPan?.(delta.dx,delta.dy,rect);
      }
      previous=current;el.style.cursor="grabbing";
    };
    const cancelFrame=()=>{if(frame){cancelAnimationFrame(frame);frame=0;}};
    const down=e=>{
      if(e.pointerType==="touch"||touchActive)return;
      if(e.button!==0||points.has(e.pointerId)||points.size>=2)return;
      if(!points.size){stopWheel();dragged=false;suppressUntil=0;}
      cancelFrame();
      points.set(e.pointerId,{x:e.clientX,y:e.clientY});
      previous=gestureSample(points);
      if(points.size===2){dragged=true;for(const id of points.keys())capture(id);if(e.cancelable)e.preventDefault();}
    };
    const move=e=>{
      if(e.pointerType==="touch"||touchActive)return;
      if(!points.has(e.pointerId))return;
      points.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(points.size===2&&e.cancelable)e.preventDefault();
      if(!frame)frame=requestAnimationFrame(flush);
    };
    const end=(e,cancelled=false)=>{
      if(e.pointerType==="touch"||touchActive)return;
      if(!points.has(e.pointerId))return;
      if(!cancelled){points.set(e.pointerId,{x:e.clientX,y:e.clientY});if(frame){cancelFrame();flush();}}
      else cancelFrame();
      points.delete(e.pointerId);release(e.pointerId);
      previous=gestureSample(points);
      if(dragged)suppressUntil=performance.now()+500;
      if(!points.size){el.style.cursor="";dragged=false;finish();}
    };
    const up=e=>end(e),cancel=e=>end(e,true);
    const leave=e=>{if(points.has(e.pointerId)&&e.pointerType==="mouse"&&!el.hasPointerCapture(e.pointerId))end(e,true);};
    // iOS Safari may cancel touch pointers during a native pinch. Handle
    // touch lists directly, with non-passive listeners scoped to the SVG.
    const syncTouches=e=>{
      touches.clear();
      for(const t of Array.from(e.touches)){
        if(ownedTouches.has(t.identifier))touches.set(t.identifier,{x:t.clientX,y:t.clientY});
      }
      points.clear();
      for(const [id,p] of touches)points.set(id,p);
    };
    const touchStart=e=>{
      if(!touchActive){
        stopWheel();ownedTouches.clear();
        cancelFrame();
        for(const id of points.keys())release(id);
        points.clear();dragged=false;suppressUntil=0;
        touchActive=true;
      }
      if(frame){cancelFrame();flush();}
      for(const t of Array.from(e.touches))if(t.target===el||el.contains(t.target))ownedTouches.add(t.identifier);
      syncTouches(e);
      previous=gestureSample(points);
      if(points.size>=2){dragged=true;if(e.cancelable)e.preventDefault();}
    };
    const touchMove=e=>{
      if(!touchActive)return;
      const oldCount=points.size;
      syncTouches(e);
      if(points.size!==oldCount){cancelFrame();previous=gestureSample(points);}
      const current=gestureSample(points),delta=gestureDelta(previous,current);
      if(points.size>=2||dragged||(delta&&Math.hypot(delta.dx,delta.dy)>=4)){
        if(e.cancelable)e.preventDefault();
        if(!frame)frame=requestAnimationFrame(flush);
      }
    };
    const touchEnd=(e,cancelled=false)=>{
      if(!touchActive)return;
      if(frame){cancelFrame();if(!cancelled)flush();}
      syncTouches(e);
      previous=gestureSample(points);
      if(dragged)suppressUntil=performance.now()+500;
      if(!points.size||cancelled){
        points.clear();touches.clear();ownedTouches.clear();touchActive=false;dragged=false;previous=null;el.style.cursor="";finish();
      }
    };
    const touchUp=e=>touchEnd(e),touchCancel=e=>touchEnd(e,true);
    // WebKit's proprietary gesture event must not zoom the whole document.
    const preventNativeGesture=e=>{if(e.cancelable)e.preventDefault();};
    const wheel=e=>{
      e.preventDefault();
      if(touchActive||points.size)return;
      const rect=el.getBoundingClientRect();
      if(!rect.width||!rect.height)return;
      const factor=Math.exp(-Math.max(-60,Math.min(60,e.deltaY))*0.006);
      handlers.current.onZoom?.(factor,e.clientX-rect.left,e.clientY-rect.top,rect);
      stopWheel();wheelTimer=setTimeout(()=>{wheelTimer=0;finish();},120);
    };
    const click=e=>{if(e.detail!==0&&(dragged||performance.now()<suppressUntil)){e.stopPropagation();e.preventDefault();}};
    el.addEventListener("touchstart",touchStart,{passive:false});
    el.addEventListener("touchmove",touchMove,{passive:false});
    el.addEventListener("touchend",touchUp,{passive:false});
    el.addEventListener("touchcancel",touchCancel,{passive:false});
    el.addEventListener("gesturestart",preventNativeGesture,{passive:false});
    el.addEventListener("gesturechange",preventNativeGesture,{passive:false});
    el.addEventListener("gestureend",preventNativeGesture,{passive:false});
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
      cancelFrame();stopWheel();
      el.removeEventListener("touchstart",touchStart);
      el.removeEventListener("touchmove",touchMove);
      el.removeEventListener("touchend",touchUp);
      el.removeEventListener("touchcancel",touchCancel);
      el.removeEventListener("gesturestart",preventNativeGesture);
      el.removeEventListener("gesturechange",preventNativeGesture);
      el.removeEventListener("gestureend",preventNativeGesture);
      el.removeEventListener("pointerdown",down);
      el.removeEventListener("pointermove",move);
      el.removeEventListener("pointerup",up);
      el.removeEventListener("pointercancel",cancel);
      el.removeEventListener("lostpointercapture",lost);
      el.removeEventListener("pointerleave",leave);
      el.removeEventListener("wheel",wheel);
      el.removeEventListener("click",click,true);
      if(!touchActive)for(const id of points.keys())release(id);
      points.clear();touches.clear();el.style.cursor="";
    };
  },[ref,ready]);
}
