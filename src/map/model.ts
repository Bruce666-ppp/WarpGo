import { getBodies, getBody, SOLAR_IDS } from '../data/catalog.ts';
import { add, cross, distance, dot, lerp, norm, scale, sub, unit, ZERO } from '../engines/geometry.ts';
import { GATES, HAZARDS, STATIONS } from '../engines/network.ts';
import type { Body, FlightPhase, Plan, Port, RouteCondition, Vec } from '../types.ts';
import { legPath } from '../engines/trajectory.ts';
import { bodiesInRadius } from './catalogIndex.ts';

export type Style = 'orbit' | 'grid' | 'route' | 'wormhole' | 'danger' | 'guide' | 'slow' | 'congested' | 'severe' | 'closed' | 'branch';
export type Line = { points: Vec[]; style: Style };
export const LINE_STYLES: Record<Style, {color: string; opacity: number; dash?: [number,number]; width: number}> = {
  orbit:{color:'#8ba6d3',opacity:.19,width:1},
  grid:{color:'#849ac7',opacity:.11,width:1},
  route:{color:'#37d78e',opacity:.9,width:2},
  wormhole:{color:'#a69aff',opacity:.88,width:1.8,dash:[8,6]},
  danger:{color:'#f56068',opacity:.7,width:1.6,dash:[5,6]},
  guide:{color:'#4bd9a5',opacity:.48,width:1.2,dash:[3,6]},
  slow:{color:'#ffd15f',opacity:.96,width:2.3},
  congested:{color:'#ff7070',opacity:.97,width:2.4},
  severe:{color:'#d44659',opacity:1,width:2.5,dash:[6,4]},
  closed:{color:'#a1aec0',opacity:.7,width:1.8,dash:[3,5]},
  branch:{color:'#849ac7',opacity:.40,width:1.4,dash:[3,5]},
};
export const routeStyle = (condition?: RouteCondition): Style => !condition || condition==='smooth'?'route':condition;
export type Marker = { id: string; position: Vec; body?: Body; kind: 'body'|'gate'|'station'|'hazard'|'ship'|'waypoint';
  radius?: number; size?: number; phase?:FlightPhase; condition?:RouteCondition };
export type Model = { lines: Line[]; markers: Marker[]; locate: (position: Vec) => Vec };
const solarLayout: Record<string, {position: Vec; size: number}> = {
  sun:{position:[-.66,-.14,0],size:82},
  mercury:{position:[-.48,.07,.02],size:15},
  venus:{position:[-.53,.37,.12],size:34},
  earth:{position:[-.02,-.12,.20],size:112},
  moon:{position:[.19,.17,.21],size:33},
  mars:{position:[.41,.38,.07],size:58},
  jupiter:{position:[.63,-.44,-.05],size:81},
  saturn:{position:[.65,.70,-.23],size:93},
  uranus:{position:[-1.04,-.52,-.16],size:26},
  neptune:{position:[1.07,.05,-.11],size:45},
  pluto:{position:[.87,-.78,0],size:14},
};
const limits = [0.0001,.002,92,115_000,4_900_000,95_000_000,550_000_000,35e9];
export function levelFor(pickup: Port, to?: Port, plan?: Plan) {
  if (!to) {
    const body = getBody(pickup.bodyId);
    return SOLAR_IDS.includes(pickup.bodyId) ? 1 : levelForDistance(body?.distanceFromEarthLy ?? 0);
  }
  const distanceLy = plan?.referenceLy ?? distance(pickup.position,to.position);
  return distanceLy < .01 ? 1 : levelForDistance(distanceLy);
}
function levelForDistance(distanceLy: number) {
  const index = limits.findIndex((limit,i) => i > 1 && distanceLy <= limit);
  return index < 0 ? 7 : index;
}

function ellipse(origin: Vec, radius: number, squash: number, angle: number, tilt: number, samples = 84): Vec[] {
  return Array.from({length:samples+1},(_,i) => {
    const t = 2 * Math.PI * i / samples;
    const x = radius * Math.cos(t);
    const y = radius * Math.sin(t) * squash;
    return add(origin,[x * Math.cos(angle) - y * Math.sin(angle),x * Math.sin(angle) + y * Math.cos(angle),y * tilt]);
  });
}

export function modelFor(level: number, pickup: Port, dest: Port | undefined, plan: Plan | undefined, show: {lanes:boolean; gates:boolean; hazards:boolean; ships:boolean}): Model {
  const solar = level === 1 && SOLAR_IDS.includes(pickup.bodyId) && (!dest || SOLAR_IDS.includes(dest.bodyId));
  const portLevel = level === 0;
  const routeLevel = plan && dest ? levelFor(pickup,dest,plan) : level;
  const focused = !!plan && !!dest && level === routeLevel;
  const start = plan?.legs[0]?.from ?? pickup.position;
  const end = dest?.position ?? start;

  const rawScale = Math.max(limits[level],1e-10);
  const anchor = focused ? lerp(start,end,.5) : level < 3 ? pickup.position : ZERO;
  const axis = focused ? unit(sub(end,start)) : unit([.82,.36,.4]);
  const across = unit(cross(Math.abs(axis[2]) > .9 ? [0,-1,0] : [0,0,1],axis));
  const up = unit(cross(axis,across));
  const zoom = focused ? 1.7 / Math.max(distance(start,end),1e-14) : 1.62 / rawScale;

  const localSolar = (position: Vec): Vec => {
    if (!dest) return solarLayout[pickup.bodyId]?.position ?? ZERO;
    const modelFrom = solarLayout[pickup.bodyId]?.position ?? [-.4,-.15,0];
    let modelTo = solarLayout[dest.bodyId]?.position ?? [.5,.3,0];
    if (pickup.bodyId === dest.bodyId) modelTo = add(modelFrom,[.44,.20,.03]);
    const from = pickup.position;
    const route = sub(end,from);
    const d = Math.max(norm(route),1e-13);
    const u = unit(route);
    const v = unit(cross(Math.abs(u[2]) < .9 ? [0,0,1] : [0,1,0],u));
    const w = unit(cross(u,v));
    const relative = sub(position,from);
    return add(lerp(modelFrom,modelTo,dot(relative,u) / d),[dot(relative,v) * 1.5 / d,dot(relative,w) * 1.5 / d,0]);
  };
  const orient = (relative: Vec): Vec => {
    const x = dot(relative,axis), y=dot(relative,across), z=dot(relative,up);
    return [x*.92-y*.35,x*.35+y*.92,z];
  };
  const overviewLocate = (position: Vec): Vec => {
    if (solar) return localSolar(position);
    const rel = sub(position,anchor);
    if (portLevel && !focused) return scale([dot(rel,axis),dot(rel,across),dot(rel,up)],zoom);
    return scale(orient(rel),zoom);
  };
  const terminals = focused && plan && dest
    ? [[pickup.position,'departure'],[dest.position,'arrival']].flatMap(([origin,side])=>{
      const center=origin as Vec;
      const radius=Math.max(0,...plan.legs.filter(leg=>leg.motion?.terminal===side)
        .flatMap(leg=>legPath(leg).map(point=>distance(point,center))));
      return radius>0&&radius*zoom<.13?[{center,radius}]:[];
    }) : [];
  const locate = (position: Vec): Vec => {
    let view=overviewLocate(position);
    for(const {center,radius} of terminals) {
      const offset=sub(position,center),length=norm(offset);
      if(length<=0 || length>=radius*7)continue;
      const native=solar?sub(localSolar(position),localSolar(center)):orient(offset);
      const spread=.23*(1-Math.exp(-length/radius))*(1-length/(radius*7))**2;
      view=add(view,scale(unit(native),spread));
    }
    return view;
  };

  const lines: Line[] = [];
  const markers: Marker[] = [];
  if (solar) {
    for (const radius of [.24,.40,.62,.84,1.05,1.29,1.58,1.92]) {
      lines.push({points:ellipse(solarLayout.sun.position,radius,.60,.32,.55),style:'orbit'});
    }
    const initialOrbit = ellipse(solarLayout.earth.position,.28,.56,.3,.2);
    lines.push({points:initialOrbit,style:'orbit'});
    for (const [id,item] of Object.entries(solarLayout)) {
      const body = getBody(id)!;
      markers.push({id,body,position:item.position,kind:'body',size:item.size});
    }
    if (show.lanes && !plan) {
      lines.push({points:[[-.03,-.10,.20],[.16,.05,.20],[.24,.25,.20],[.41,.38,.07]],style:'guide'});
    }
    if (show.ships && !plan) {
      const center = solarLayout[pickup.bodyId]?.position ?? solarLayout.earth.position;
      [[-.36,.05,.05],[.39,-.10,.04],[.32,.36,-.03]].forEach((offset,i) => markers.push({
        id:'shuttle-'+i, position:add(center,offset as unknown as Vec), kind:'ship',
      }));
    }
  } else {
    const isSystem = level === 1 && !focused;
    const localBodies = isSystem ? getBodies().filter(body => body.position && body.parentSystem &&
      body.parentSystem.en === getBody(pickup.bodyId)?.parentSystem?.en) : bodiesInRadius(anchor,rawScale*1.1);
    const importantBodies = [getBody(pickup.bodyId),dest?getBody(dest.bodyId):undefined].filter((body):body is Body => !!body?.position);
    const known = [...new Map([...importantBodies,...localBodies].map(body=>[body.id,body])).values()];
    const lod = level < 2 ? 8 : level === 2 ? 13 : 24;
    const ordered = known.sort((a,b) => {
      const important = (body: Body) => body.id === pickup.bodyId || body.id === dest?.bodyId ? 0
        : body.distanceFromEarthLy! > rawScale * .04 ? 1 : 2;
      return important(a) - important(b) || distance(a.position!,anchor) - distance(b.position!,anchor);
    }).slice(0,lod);
    for (const body of ordered) {
      let position = locate(body.position!);
      if (isSystem && body.id !== pickup.bodyId && norm(position) < .04) {
        const spread = .6 + ordered.indexOf(body) * .16;
        position = [spread,.2 * spread,.1];
      }
      if (norm(position) < 4 || body.id === dest?.bodyId || body.id === pickup.bodyId) {
        markers.push({id:body.id,position,body,kind:'body',size:body.id === pickup.bodyId && level < 2 ? 134 : body.objectType === 'galaxy' ? 62 : 25});
      }
    }
    for (const size of [.38,.68,1.08,1.54]) lines.push({points:ellipse(ZERO,size,.83,.28,.21),style:portLevel || isSystem ? 'orbit' : 'grid'});
    if (portLevel && getBody(pickup.bodyId) && !markers.some(m => m.id === pickup.bodyId)) {
      markers.push({id:pickup.bodyId,position:ZERO,body:getBody(pickup.bodyId),kind:'body',size:146});
    }
    if (show.gates && level > 1) for (const gate of GATES) {
      const a = locate(gate.from);
      const b = locate(gate.to);
      if (norm(a) < 1.7 && gate.spanLy > rawScale * .025) markers.push({id:gate.id,position:a,kind:'gate'});
      if (norm(b) < 1.7 && gate.spanLy > rawScale * .025) markers.push({id:gate.id + '-exit',position:b,kind:'gate'});
    }
    if (show.lanes && level > 1) for (const station of STATIONS) {
      const position = locate(station.position);
      if (norm(position) < 1.34) markers.push({id:station.id,position,kind:'station'});
    }
  }

  if (plan && show.lanes) {
    const activeLanes=new Set(plan.legs.map(leg=>leg.corridor));
    for(const branch of plan.branches??[]) {
      if(activeLanes.has(branch.corridor)&&branch.condition!=='closed')continue;
      lines.push({points:branch.path.map(locate),style:branch.condition==='smooth'?'branch':routeStyle(branch.condition)});
    }
    for (const leg of plan.legs) {
      lines.push({points:legPath(leg).map(locate),style:routeStyle(leg.condition??(leg.gateId?'wormhole':undefined))});
      const phase=leg.motion?.phase;
      if (phase && ['orbitSpeed','escapeSpeed','joinCorridor','deceleration','capture','gravityAssist','detour'].includes(phase)) {
        markers.push({id:leg.id+'-phase',position:locate(leg.to),kind:'waypoint',phase,condition:leg.condition});
      }
      if (leg.gateId && show.gates) {
        markers.push({id:leg.gateId + '-active',position:locate(leg.from),kind:'gate'});
        markers.push({id:leg.gateId + '-active-exit',position:locate(leg.to),kind:'gate'});
      }
    }
  }
  if (show.hazards) {
    if (plan?.rejected) lines.push({points:[locate(plan.rejected.from),locate(plan.rejected.to)],style:'danger'});
    for (const zone of plan?.zones ?? HAZARDS) {
      const center = locate(zone.center);
      const relevant = zone.id === plan?.rejected?.zoneId;
      if (norm(center) > 1.75 || (!relevant && solar && !plan) || (!relevant && zone.radius * zoom < .012)) continue;
      const radius = Math.max(relevant ? .074 : .04,Math.min(.64, zone.radius * zoom));
      markers.push({id:zone.id+'-hazard',position:center,body:zone.sourceId ? getBody(zone.sourceId) : undefined,kind:'hazard',radius});
    }
  }
  return { lines,markers,locate };
}

export type View = { zoom: number; x: number; y: number; yaw: number; pitch: number };
export type Point = { x: number; y: number; z: number; clipped?: boolean };
export function projection(width: number, height: number, view: View, follow?: Vec) {
  const drawScale = Math.min(width / 2.50,height / 1.87) * view.zoom;
  const transform = ([x,y,z]: Vec) => {
    const a = Math.cos(view.yaw), b = Math.sin(view.yaw), c = Math.cos(view.pitch), d = Math.sin(view.pitch);
    const rolled = y * c - z * d;
    return {x:x * a - rolled * b,y:x * b + rolled * a,z:y * d + z * c};
  };
  const base = follow ? transform(follow) : { x:0,y:0,z:0 };
  return (point: Vec): Point => {
    const v = transform(point);
    return {x:width / 2 + view.x + (v.x - base.x) * drawScale, y:height / 2 + view.y - (v.y - base.y) * drawScale,z:v.z};
  };
}
