import { clamp } from '../engines/geometry.ts';
import type { View } from './model.ts';

type Position = { x: number; y: number };
export type Gesture = { from:Position; to:Position; factor:number; roll:number; rotate:boolean; fingers:number };

export function chartTransform(view: View,gesture: Gesture,width: number,height: number): View {
  const {from,to,roll,factor}=gesture;
  const zoom=clamp(view.zoom*factor,.43,5);
  const ratio=zoom/view.zoom;
  const x=from.x-width/2-view.x, y=from.y-height/2-view.y;
  const c=Math.cos(roll), s=Math.sin(roll);
  return { ...view, zoom, yaw:view.yaw-roll,
    x:clamp(to.x-width/2-(x*c-y*s)*ratio,-width*5,width*5),
    y:clamp(to.y-height/2-(x*s+y*c)*ratio,-height*5,height*5) };
}

function sample(points:Map<number,Position>) {
  const [first,second]=points.values();
  if(!first)return null;
  if(!second)return {...first,radius:0,angle:0};
  const dx=second.x-first.x,dy=second.y-first.y;
  return {x:(first.x+second.x)/2,y:(first.y+second.y)/2,radius:Math.hypot(dx,dy),angle:Math.atan2(dy,dx)};
}

const CONTROL='.map-top, .map-right-controls, .map-bottom';
const ACTION='button, a';
export function bindChartGestures(surface: HTMLElement,update:(gesture:Gesture)=>void) {
  const points=new Map<number,Position>();
  let previous:ReturnType<typeof sample>=null, frame=0;
  let moved=false, turn=false, hadPair=false, suppressClickUntil=0, lastDoubleTap=-Infinity;
  let tap:{point:Position;at:number}|undefined;
  const local=(clientX:number,clientY:number)=>{
    const rect=surface.getBoundingClientRect();
    return {x:clientX-rect.left,y:clientY-rect.top};
  };
  const target=(event:Event)=>event.target instanceof Element?event.target:null;
  const flush=()=>{
    if(frame)cancelAnimationFrame(frame);
    frame=0;
    const next=sample(points), last=previous;
    if(!next||!last)return;
    const delta=Math.hypot(next.x-last.x,next.y-last.y);
    if(points.size===1 && !moved && delta<4)return;
    moved=true;
    previous=next;
    const pinch=points.size>1 && last.radius>8 && next.radius>8;
    update({from:last,to:next,factor:pinch?next.radius/last.radius:1,
      roll:pinch?Math.atan2(Math.sin(next.angle-last.angle),Math.cos(next.angle-last.angle)):0,
      rotate:turn,fingers:points.size});
  };
  const down=(event:PointerEvent)=>{
    const hit=target(event);
    if(!hit || hit.closest(CONTROL) || (event.pointerType!=='touch' && event.button!==0 && event.button!==2))return;
    if(points.size)flush();
    else {moved=false;hadPair=false;turn=event.shiftKey||event.button===2;}
    points.set(event.pointerId,local(event.clientX,event.clientY));
    if(points.size>1) {hadPair=true;tap=undefined;}
    previous=sample(points);
    // Retain the original hit target so a single tap can still open a planet or gate.
    (hit.closest(ACTION)??surface).setPointerCapture(event.pointerId);
  };
  const move=(event:PointerEvent)=>{
    if(!points.has(event.pointerId))return;
    points.set(event.pointerId,local(event.clientX,event.clientY));
    if(!frame)frame=requestAnimationFrame(flush);
  };
  const end=(event:PointerEvent)=>{
    if(!points.has(event.pointerId))return;
    if(frame)flush();
    points.delete(event.pointerId);
    previous=sample(points);
    if(points.size)return;
    const at=performance.now();
    if(moved||hadPair)suppressClickUntil=at+350;
    if(event.type!=='pointerup'||event.pointerType!=='touch'||target(event)?.closest(ACTION)||moved||hadPair)return;
    const point=local(event.clientX,event.clientY);
    if(tap && at-tap.at<390 && Math.hypot(point.x-tap.point.x,point.y-tap.point.y)<28) {
      update({from:point,to:point,factor:1.5,roll:0,rotate:false,fingers:0});
      tap=undefined;lastDoubleTap=at;
    } else tap={at,point};
  };
  const click=(event:MouseEvent)=>{
    if(event.detail && performance.now()<suppressClickUntil && !target(event)?.closest(CONTROL)) {
      event.preventDefault();event.stopPropagation();
    }
  };
  const zoom=(event:MouseEvent,factor:number)=>{
    if(target(event)?.closest(CONTROL))return;
    event.preventDefault();
    const point=local(event.clientX,event.clientY);
    update({from:point,to:point,factor,roll:0,rotate:false,fingers:0});
  };
  const wheel=(event:WheelEvent)=>zoom(event,Math.exp(clamp(-event.deltaY*(event.deltaMode===1?.035:.003),-.38,.38)));
  const double=(event:MouseEvent)=>{
    if(target(event)?.closest(ACTION))return;
    if(performance.now()-lastDoubleTap<260)event.preventDefault();
    else zoom(event,1.5);
  };
  const cancelNative=(event:Event)=>{
    if(event.cancelable && (!target(event)?.closest(CONTROL) || points.size>1))event.preventDefault();
  };
  const nativeTouch=(event:TouchEvent)=>{
    if(event.touches.length>1)cancelNative(event);
  };
  const menu=(event:Event)=>{if(!target(event)?.closest(CONTROL))event.preventDefault();};
  surface.addEventListener('pointerdown',down);
  surface.addEventListener('pointermove',move);
  for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)surface.addEventListener(type,end);
  surface.addEventListener('click',click,true);
  surface.addEventListener('wheel',wheel,{passive:false});
  surface.addEventListener('dblclick',double);
  for(const type of ['touchstart','touchmove'] as const)surface.addEventListener(type,nativeTouch,{passive:false,capture:true});
  for(const type of ['gesturestart','gesturechange'])surface.addEventListener(type,cancelNative,{passive:false});
  surface.addEventListener('contextmenu',menu);
  return ()=>{
    cancelAnimationFrame(frame);
    surface.removeEventListener('pointerdown',down);
    surface.removeEventListener('pointermove',move);
    for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)surface.removeEventListener(type,end);
    surface.removeEventListener('click',click,true);
    surface.removeEventListener('wheel',wheel);
    surface.removeEventListener('dblclick',double);
    for(const type of ['touchstart','touchmove'] as const)surface.removeEventListener(type,nativeTouch,true);
    for(const type of ['gesturestart','gesturechange'])surface.removeEventListener(type,cancelNative);
    surface.removeEventListener('contextmenu',menu);
  };
}
