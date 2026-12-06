import { getBody } from '../data/catalog.ts';
import { cross, distance, dot, KM_LY, norm, scale, sub, unit } from '../engines/geometry.ts';
import type { Track } from '../engines/simulation.ts';
import { legPath } from '../engines/trajectory.ts';
import type { Plan, Vec } from '../types.ts';
import { routeStyle, type Line, type Model, type Point } from './model.ts';

export function flightHeading(plan:Plan,track:Track):Vec {
  const index=Math.max(0,Math.min(plan.legs.length-1,track.legIndex));
  const current=plan.legs[index];
  if(current?.gateId) {
    const exit=track.phase==='recovery';
    const endpoint=exit?plan.legs[index+1]?.to:plan.legs[index-1]?.from;
    if(endpoint) {
      const tangent=exit?sub(endpoint,track.position):sub(track.position,endpoint);
      if(norm(tangent)>1e-22)return unit(tangent);
    }
  }
  let heading=sub(track.heading??current?.to??track.position,track.position);
  if(norm(heading)<1e-22) {
    const neighbor=plan.legs.slice(index+1).find(leg=>!leg.gateId && leg.distanceLy>0);
    heading=neighbor?sub(legPath(neighbor)[1],neighbor.from):current?sub(current.to,current.from):[0,1,0];
  }
  return norm(heading)>0?unit(heading):[0,1,0];
}

export function navigationModel(plan: Plan,track: Track,show={lanes:true,gates:true,hazards:true}): Model {
  const index=Math.min(plan.legs.length-1,track.legIndex);
  const current=plan.legs[index];
  const area=current?.motion?.terminal;
  const forward=flightHeading(plan,track);
  const well=current?.motion?.gravity;
  const upHint=well && area ? unit(sub(track.position,well.center)) : [0,0,1] as Vec;
  const crossTrack=cross(forward,upHint);
  const right=norm(crossTrack)>.035 ? unit(crossTrack) : unit(cross(forward,Math.abs(forward[1])>.8?[1,0,0]:[0,1,0]));
  const up=unit(cross(right,forward));
  const nearby=plan.legs.slice(Math.max(0,index-1),index+4).filter(leg=>area?leg.motion?.terminal===area:!leg.motion?.terminal);
  const planetary=well && area && current.motion?.phase!=='stellarDeparture';
  const segmentLength=current?.distanceLy || nearby.find(leg=>!leg.gateId)?.distanceLy || 1;
  const horizon=planetary?well.surfaceRadiusKm*.82*KM_LY:segmentLength*(area?1.25:.27);
  const scaleLy=Math.max(1e-13,horizon,Math.abs(track.position[0])*Number.EPSILON*6);
  const locate=(position:Vec):Vec=>{
    const delta=scale(sub(position,track.position),1/scaleLy);
    return [dot(delta,right),dot(delta,forward),dot(delta,up)];
  };
  const lines: Line[]=[];
  const markers: Model['markers']=[];
  for(const leg of nearby) {
    if(leg.gateId) {
      if(!show.gates)continue;
      for(const [gatePoint,suffix] of [[leg.from,''],[leg.to,'-exit']] as [Vec,string][]) {
        const position=locate(gatePoint);
        if(norm(position)<12)markers.push({id:leg.gateId+suffix,position,kind:'gate',condition:'wormhole'});
      }
      continue;
    }
    const points=legPath(leg).map(locate);
    const ahead=leg!==plan.legs[index-1];
    lines.push({points,style:ahead?routeStyle(leg.condition):'branch'});
    if(ahead && show.lanes) {
      for(const side of [-.135,.135])lines.push({
        points:points.map(([x,y,z]):Vec=>[x+side,y,z]),style:'guide',
      });
    }
    if(leg.corridor && norm(points[points.length-1])<12)markers.push({
      id:leg.id+'-nav',position:points[points.length-1],kind:'waypoint',phase:leg.motion?.phase,condition:leg.condition,
    });
  }
  if(well && area) {
    const body=getBody(well.bodyId);
    markers.push({id:well.bodyId,position:locate(well.center),body,kind:'body',size:105});
  }
  for(const zone of show.hazards?plan.zones:[]) {
    const position=locate(zone.center);
    const radius=zone.radius/scaleLy;
    if(norm(position)<8+radius && radius>.018) {
      markers.push({id:zone.id+'-nav',position,body:zone.sourceId?getBody(zone.sourceId):undefined,
        kind:'hazard',radius:Math.min(1,radius)});
    }
  }
  return {lines,markers,locate};
}

/** Chase camera at a fixed offset behind and above the simulated vessel. */
export function chaseProjection(width: number,height: number,zoom: number) {
  const focal=Math.min(width,height)*.60*zoom;
  const cameraBack=.94;
  const cameraShoulder=.26;
  return ([x,y,z]:Vec):Point=>{
    const depth=cameraBack+y;
    if(depth<.14)return {x:0,y:0,z:0,clipped:true};
    const horizontal=(x+cameraShoulder)/depth-cameraShoulder/cameraBack;
    return {x:width/2+horizontal*focal,y:height*.19+(.80-z)*focal/depth,z:.35-.10*depth};
  };
}
