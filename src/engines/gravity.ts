import { getBody, SOLAR_IDS } from '../data/catalog.ts';
import type { FlightMotion, FlightPhase, GravityWell, Leg, Port, Vec } from '../types.ts';
import { add, clamp, cross, distance, dot, KM_LY, lerp, norm, rad, scale, sub, unit } from './geometry.ts';
import { bezierPath, pathLength } from './trajectory.ts';

// JPL DE440 planetary parameters and the JPL satellite physical-parameters table, km³/s².
const GM: Readonly<Record<string,number>> = {
  sun:132_712_440_041.27942, mercury:22_031.868551, venus:324_858.592, earth:398_600.435507,
  moon:4_902.800118, mars:42_828.375816, jupiter:126_712_764.1, saturn:37_940_584.8418,
  uranus:5_794_556.4, neptune:6_836_527.10058, pluto:975.5, io:5_959.91547, europa:3_202.7121,
  titan:8_978.1371,
};

export const circularSpeed = (gm: number,radiusKm: number) => Math.sqrt(gm/radiusKm);
export const escapeSpeed = (gm: number,radiusKm: number) => Math.sqrt(2*gm/radiusKm);
export const localGravity = (well: GravityWell,position: Vec) =>
  1000*well.gmKm3S2 / Math.max(well.surfaceRadiusKm,distance(well.center,position)/KM_LY)**2;

export function orbitalBasis(radial: Vec,toward: Vec) {
  const normal=cross(radial,toward);
  const axis=norm(normal)>1e-5 ? unit(normal) : unit(cross(radial,Math.abs(radial[2])>.85?[0,1,0]:[0,0,1]));
  return {radial,tangent:unit(cross(axis,radial))};
}

function segment(id: string,path: Vec[],motion: FlightMotion,energyScale: number,minutes?: number): Leg {
  const distanceLy=pathLength(path);
  const deltaK=Math.abs((motion.toKmS??0)**2-(motion.fromKmS??0)**2)/2;
  const well=motion.gravity;
  const inverseRadius=(point:Vec)=>1/Math.max(well!.surfaceRadiusKm,distance(well!.center,point)/KM_LY);
  const gravityWork=well ? Math.abs(well.gmKm3S2*(inverseRadius(path[0])-inverseRadius(path[path.length-1]))) : 0;
  const energy=(.08+(deltaK+gravityWork)/42+distanceLy/KM_LY*.000014)*energyScale;
  const meanSpeed=((motion.fromKmS??0)+(motion.toKmS??0))/2;
  return {
    id,from:path[0],to:path[path.length-1],kind:'conventional',path,distanceLy,spanLy:0,
    fixedToll:0,tollRate:0,waiting:0,duration:minutes??Math.max(.8,distanceLy/KM_LY/(Math.max(.01,meanSpeed)*60)),
    energy,risk:.001,refuel:0,motion,condition:'smooth',
  };
}

type Checkpoint = { radius: number; angle: number; speed: number; phase: FlightPhase };

function planetaryManeuver(port: Port, toward: Vec, energyScale: number, departure: boolean): Leg[] | undefined {
  const body=getBody(port.bodyId);
  const gm=GM[port.bodyId];
  if(!gm || !body?.position || !body.radius)return undefined;
  const center=body.position;
  const radius0=distance(center,port.position)/KM_LY;
  const radiusLow=Math.max(radius0*1.025,body.radius+clamp(body.radius*.045,28,2900));
  const radiusHigh=radiusLow*1.23;
  const radiusExit=radiusHigh*1.43;
  const orbital=circularSpeed(gm,radiusLow);
  const escape=escapeSpeed(gm,radiusHigh);
  const surfaceGravity=gm/body.radius**2*1000;
  const route=unit(sub(toward,center));
  const {radial,tangent}=orbitalBasis(unit(sub(port.position,center)),route);
  const sweep=clamp(.68+.32*Math.acos(clamp(dot(radial,route),-1,1))+.018*surfaceGravity,.74,1.82);
  const point=(radius:number,angle:number):Vec=>add(center,scale(add(scale(radial,Math.cos(angle)),scale(tangent,Math.sin(angle))),radius*KM_LY));
  const atPort=port.kind==='surface' ? 0 : orbital*.56;
  const points: Checkpoint[]=[
    {radius:radius0,angle:0,speed:atPort,phase:'launch'},
    {radius:radius0+(radiusLow-radius0)*.64,angle:sweep*.06,speed:orbital*.65,phase:port.kind==='surface'?'launch':'orbitalInsertion'},
    {radius:radiusLow,angle:sweep*.27,speed:orbital*.87,phase:'orbitalInsertion'},
    {radius:radiusLow,angle:sweep*.48,speed:orbital,phase:'orbitSpeed'},
    {radius:radiusHigh,angle:sweep*.72,speed:(orbital+escape)*.5,phase:'orbitalRaise'},
    {radius:radiusHigh,angle:sweep*.91,speed:escape,phase:'escapeSpeed'},
    {radius:radiusExit,angle:sweep*1.15,speed:escape*1.20,phase:'departGravity'},
  ];
  const gravity:GravityWell={bodyId:body.id,center,gmKm3S2:gm,orbitKmS:orbital,escapeKmS:escape,surfaceRadiusKm:body.radius};
  const arc=(a:Checkpoint,b:Checkpoint) => Array.from({length:9},(_,i)=>{
    const t=i/8;
    const radius=a.radius+(b.radius-a.radius)*t*t*(3-2*t);
    return point(radius,a.angle+(b.angle-a.angle)*t);
  });
  if(departure) return points.slice(1).map((b,i)=>{
    const a=points[i];
    const path=arc(a,b);
    if(!i)path[0]=port.position;
    return segment('departure-'+b.phase+'-'+i,path,{phase:b.phase,terminal:'departure',fromKmS:a.speed,toKmS:b.speed,gravity},energyScale);
  });

  const capture=[points[6],points[5],points[3],points[1],{...points[0],speed:0}];
  const phases: FlightPhase[]=['approach','deceleration','capture','docking'];
  return capture.slice(1).map((b,i)=>{
    const a=capture[i];
    const path=arc(a,b);
    if(i===phases.length-1)path[path.length-1]=port.position;
    return segment('arrival-'+phases[i],path,{phase:phases[i],terminal:'arrival',fromKmS:a.speed,toKmS:b.speed,gravity},energyScale);
  });
}

function stationManeuver(port: Port,toward: Vec,energyScale: number,departure: boolean) {
  const direction=unit(sub(toward,port.position));
  const room=Math.max(1800*KM_LY,norm(port.position)*Number.EPSILON*16);
  const outside=add(port.position,scale(direction,room));
  const offset=scale(orbitalBasis(direction,[0,0,1]).tangent,room*.28);
  const path=bezierPath(port.position,outside,offset);
  if(departure)return [segment('station-departure',path,{phase:'departGravity',terminal:'departure'},energyScale,2)];
  return [
    segment('station-approach',path.slice(6).reverse(),{phase:'approach',terminal:'arrival'},energyScale,2),
    segment('station-deceleration',path.slice(2,7).reverse(),{phase:'deceleration',terminal:'arrival'},energyScale,1.5),
    segment('station-docking',path.slice(0,3).reverse(),{phase:'docking',terminal:'arrival'},energyScale,1),
  ];
}

export function terminalManeuver(port: Port,toward: Vec,energyScale: number,departure: boolean) {
  return planetaryManeuver(port,toward,energyScale,departure)??stationManeuver(port,toward,energyScale,departure);
}

/** The solar energy threshold gates engagement of the fictional interstellar drive. */
export function stellarBurn(port: Port,previous: Leg,toward: Vec,energyScale: number) {
  if(!SOLAR_IDS.includes(port.bodyId) || port.bodyId==='sun')return null;
  const sun=getBody('sun')!;
  const center=sun.position!;
  const radius=distance(center,previous.to)/KM_LY;
  const relative=unit(sub(previous.to,center));
  const v0=previous.motion?.toKmS??3;
  const threshold=escapeSpeed(GM.sun,radius);
  const v1=Math.max(v0*1.1,threshold*1.04);
  const direction=unit(add(unit(sub(toward,previous.to)),scale(relative,.68)));
  const range=(v0+v1)/2*60*3.4*KM_LY;
  const finish=add(previous.to,scale(direction,range));
  const offset=scale(orbitalBasis(direction,relative).tangent,range*.18);
  const gravity:GravityWell={bodyId:'sun',center,gmKm3S2:GM.sun,orbitKmS:circularSpeed(GM.sun,radius),escapeKmS:threshold,surfaceRadiusKm:sun.radius!};
  return segment('stellar-departure',bezierPath(previous.to,finish,offset),{phase:'stellarDeparture',terminal:'departure',fromKmS:v0,toKmS:v1,gravity},energyScale);
}

export function jupiterEncounter(start: Vec,end: Vec) {
  const body=getBody('jupiter')!;
  const center=body.position!;
  const direct=distance(start,end);
  if(direct<=0)return null;
  const intercept=distance(start,center)+distance(center,end);
  if(intercept>direct*1.35 || Math.min(distance(start,center),distance(end,center))<body.radius!*KM_LY*32)return null;
  const periapsisKm=body.radius!*9;
  const incoming=unit(sub(start,center)), outgoing=unit(sub(end,center));
  const basis=orbitalBasis(incoming,outgoing);
  const targetAngle=Math.acos(clamp(dot(incoming,outgoing),-1,1));
  const deflection=2*Math.atan(GM.jupiter/(periapsisKm*17**2));
  const sweep=clamp((Math.PI-targetAngle)+deflection*.35,rad(28),rad(125));
  const radial=unit(add(incoming,outgoing));
  const tangent=unit(cross(unit(cross(basis.radial,basis.tangent)),radial));
  const path=Array.from({length:13},(_,i)=>{
    const t=i/12-.5;
    const direction=add(scale(radial,Math.cos(t*sweep)),scale(tangent,Math.sin(t*sweep)));
    return add(center,scale(direction,periapsisKm*(1+3*t*t)*KM_LY));
  });
  const localSpeed=circularSpeed(GM.jupiter,periapsisKm);
  const gravity:GravityWell={bodyId:'jupiter',center,gmKm3S2:GM.jupiter,orbitKmS:localSpeed,
    escapeKmS:escapeSpeed(GM.jupiter,periapsisKm),surfaceRadiusKm:body.radius!};
  const approachKmS=Math.hypot(17,gravity.escapeKmS);
  const orbitKmS=circularSpeed(GM.sun,distance(getBody('sun')!.position!,center)/KM_LY);
  const departureKmS=approachKmS+orbitKmS*Math.sin(deflection/2)*.5;
  return {path,gravity,approachKmS,departureKmS,efficiency:1-.20*Math.sin(deflection/2)};
}
