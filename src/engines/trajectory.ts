import type { Leg, Vec } from '../types.ts';
import { add, clamp, distance, lerp, scale, segmentDistance, sub } from './geometry.ts';

export function pathLength(path: readonly Vec[]) {
  let total=0;
  for (let i=1;i<path.length;i++) total+=distance(path[i-1],path[i]);
  return total;
}

export function pathClearance(center: Vec,path: readonly Vec[]) {
  let minimum=Infinity;
  for (let i=1;i<path.length;i++) minimum=Math.min(minimum,segmentDistance(center,path[i-1],path[i]));
  return minimum;
}

export function bezierPath(from: Vec,to: Vec,firstOffset: Vec,lastOffset: Vec=firstOffset,samples=12) {
  const delta=sub(to,from);
  const a=add(scale(delta,1/3),firstOffset);
  const b=add(scale(delta,2/3),lastOffset);
  return Array.from({length:samples+1},(_,index):Vec=>{
    if(index===0)return from;
    if(index===samples)return to;
    const t=index/samples,u=1-t;
    return add(from,add(scale(a,3*u*u*t),add(scale(b,3*u*t*t),scale(delta,t*t*t))));
  });
}

export const legPath = (leg: Leg) => leg.path ?? [leg.from,leg.to];

const pathDistances = new WeakMap<Leg,number[]>();
function cumulative(leg: Leg,path: Vec[]) {
  const existing=pathDistances.get(leg);
  if(existing)return existing;
  const values=[0];
  for(let i=1;i<path.length;i++)values.push(values[i-1]+distance(path[i-1],path[i]));
  pathDistances.set(leg,values);
  return values;
}

/** The elapsed fraction integrates a linear local speed ramp, then samples by route distance. */
export function distanceFraction(leg: Leg,elapsedFraction: number) {
  const t=clamp(elapsedFraction,0,1);
  const a=leg.motion?.fromKmS,b=leg.motion?.toKmS;
  return a!==undefined && b!==undefined && a+b>0 ? clamp((2*a*t+(b-a)*t*t)/(a+b),0,1) : t;
}

export function sampleLeg(leg: Leg,fraction: number) {
  const path=legPath(leg);
  const distances=cumulative(leg,path);
  const target=distances[distances.length-1]*clamp(fraction,0,1);
  let index=1;
  while(index<path.length-1 && distances[index]<target)index++;
  const length=distances[index]-distances[index-1];
  const offset=length>0?(target-distances[index-1])/length:0;
  const position=fraction>=1 ? leg.to : fraction<=0 ? leg.from : lerp(path[index-1],path[index],offset);
  return {position,heading:path[index],index};
}

export function traveledLeg(leg: Leg,fraction: number,minute: number): Leg {
  const point=sampleLeg(leg,fraction);
  const motion=leg.motion;
  const travel=Math.max(.001,leg.duration-leg.refuel-(leg.delayMinutes??0));
  const timeFraction=clamp((minute-(leg.delayMinutes??0))/travel,0,1);
  return {...leg,path:[...legPath(leg).slice(0,point.index),point.position],to:point.position,
    distanceLy:leg.distanceLy*fraction,duration:minute,energy:leg.energy*fraction,
    refuel:Math.max(0,minute-(leg.duration-leg.refuel)),delayMinutes:Math.min(leg.delayMinutes??0,minute),
    motion:motion && {...motion,toKmS:motion.fromKmS!==undefined&&motion.toKmS!==undefined
      ? motion.fromKmS+(motion.toKmS-motion.fromKmS)*timeFraction : motion.toKmS},
  };
}
