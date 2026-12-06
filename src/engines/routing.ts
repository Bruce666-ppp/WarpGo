import { getBody, referenceDistance } from '../data/catalog.ts';
import { ECONOMY, SERVICES, sharedSeats } from '../data/economy.ts';
import type { Gate, Leg, Plan, Port, RouteMode, Service, Traffic, Vec, Zone } from '../types.ts';
import { add, cross, distance, dot, KM_LY, LIGHT_SECONDS, lerp, norm, scale, segmentDistance, sub, unit } from './geometry.ts';
import { jupiterEncounter, stellarBurn, terminalManeuver } from './gravity.ts';
import { allowsGate, getTrafficGates, laneProfile, regionalTraffic, safetyZones, STATIONS, type Lane } from './network.ts';
import { quoteFare, variableCost } from './pricing.ts';
import { bezierPath, legPath, pathClearance, pathLength } from './trajectory.ts';

export const ROUTE_MODES: RouteMode[] = ['smart','fast','budget','safe'];
export type PlanRequest = {
  from: Port; to: Port; service: Service; traffic: Traffic; time: number;
  passengers?: number; origin?: Vec; discount?: number; priorityDocking?: boolean;
};
export type RouteResults = { plans: Plan[]; conventional: Plan | null; reason?: 'samePort' | 'noSafeRoute' };
type GraphNode = { id: string; position: Vec; station?: boolean };
type Edge = { next: number; leg: Leg };

function findPath(graph: Edge[][], mode: RouteMode, referenceLy: number, local: boolean, spaceOnly: boolean) {
  const infinity = Infinity;
  const length = graph.length;
  const cost = new Float64Array(length).fill(infinity);
  const visited = new Uint8Array(length);
  const incoming: { prev: number; leg: Leg }[] = [];
  cost[0] = 0;
  for (let iteration = 0; iteration < length; iteration++) {
    let index = -1;
    for (let i = 0; i < length; i++) {
      if (!visited[i] && (index < 0 || cost[i] < cost[index])) index = i;
    }
    if (index < 0 || cost[index] === infinity) return null;
    if (index === 1) break;
    visited[index] = 1;
    for (const { next, leg } of graph[index]) {
      if (visited[next] || (spaceOnly && leg.kind === 'wormhole')) continue;
      const money = variableCost(leg, local);
      const time = leg.duration;
      const risk = leg.risk;
      const weight = mode === 'fast' ? time + money * 1e-13
        : mode === 'budget' ? money + time * 1e-8
        : mode === 'safe' ? risk + time * 1e-5 + money * 1e-14
        : .37 * money / (local ? 1400 : Math.max(900, referenceLy * 8)) +
          .48 * time / Math.max(12, referenceLy / 1000) + .15 * risk;
      if (cost[index] + weight < cost[next]) {
        cost[next] = cost[index] + weight;
        incoming[next] = { prev: index, leg };
      }
    }
  }
  if (!incoming[1]) return null;
  const legs: Leg[] = [];
  for (let i = 1; i !== 0; i = incoming[i].prev) legs.push(incoming[i].leg);
  return legs.reverse();
}

const passes = (from: Vec, to: Vec, zones: Zone[]) =>
  zones.every(zone => segmentDistance(zone.center, from, to) > zone.radius);
const safeCurve = (path: Vec[],zones: Zone[]) => zones.every(zone=>pathClearance(zone.center,path)>zone.radius);

function lanePath(from: Vec,to: Vec,lane: Lane,solar: boolean) {
  const span=distance(from,to);
  const direction=unit(sub(to,from));
  const side=unit(cross(direction,Math.abs(direction[2])>.88?[0,1,0]:[0,0,1]));
  // Use the stellar radial direction as the solar-plane tangent bias. Relief lanes take the opposite side.
  const radial=solar ? unit(sub(lerp(from,to,.5),getBody('sun')!.position!)) : side;
  const away=sub(radial,scale(direction,dot(radial,direction)));
  const bend=norm(away)>.15 ? unit(away) : side;
  const curve=lane==='relief' ? -.19 : lane==='detour' ? .022 : solar ? .105 : .058;
  const offset=scale(bend,span*curve);
  return bezierPath(from,to,offset,scale(offset,.84),lane==='detour'?8:12);
}

function corridorName(lane: Lane,local: boolean,referenceLy: number) {
  if (lane==='detour') return 'BYP';
  if (lane==='assist') return 'JOV';
  if (lane==='connector') return 'LINK';
  const trunk=local?'SOL':referenceLy>1e5?'GX':'IS';
  return trunk+(lane==='relief'?'-B':'-A');
}

function splitJoin(legs: Leg[]): Leg[] {
  const first=legs[0];
  if(!first?.path || first.path.length<5 || first.gateId || first.motion?.phase==='detour')return legs;
  const midpoint=first.path[2];
  const join=first.path.slice(0,3);
  const remainder=first.path.slice(2);
  const ratio=pathLength(join)/Math.max(first.distanceLy,1e-32);
  const travel=first.duration-first.refuel-(first.delayMinutes??0);
  return [
    {...first,id:first.id+'-entry',to:midpoint,path:join,distanceLy:first.distanceLy*ratio,
      duration:travel*ratio+(first.delayMinutes??0),energy:first.energy*ratio,refuel:0,
      risk:first.risk*ratio,motion:{phase:'joinCorridor'}},
    {...first,from:midpoint,path:remainder,distanceLy:first.distanceLy*(1-ratio),
      duration:travel*(1-ratio)+first.refuel,energy:first.energy*(1-ratio),risk:first.risk*(1-ratio),delayMinutes:0},
    ...legs.slice(1),
  ];
}

function escapeNodes(zone: Zone, line: Vec) {
  const axis = unit(line);
  const normal = unit(cross(axis, Math.abs(axis[2]) > .92 ? [0,1,0] : [0,0,1]));
  const vertical = unit(cross(axis, normal));
  const sidelength = zone.radius * 1.45;
  const nodes: GraphNode[] = [];
  for (const direction of [normal, vertical, scale(normal,-1), scale(vertical,-1)]) {
    for (const offset of [-1, 1]) {
      nodes.push({ id: zone.id + '-detour-' + nodes.length,
        position: add(zone.center, add(scale(direction,sidelength), scale(axis,sidelength * offset))) });
    }
  }
  return nodes;
}

export function planRoutes(request: PlanRequest): RouteResults {
  const { from, to, service, traffic, time, origin } = request;
  if (!origin && from.id === to.id) return { plans: [], conventional: null, reason: 'samePort' };
  const pickup=origin??from.position,ahead=to.position;
  const endpointDistance=distance(pickup,ahead);
  const reference = origin ? { ...referenceDistance(from,to), value: endpointDistance } : referenceDistance(from,to);
  const local = reference.value < ECONOMY.localLimit;
  const region = regionalTraffic(from.bodyId,to.bodyId,traffic);
  const ship = SERVICES[service];
  const partySize = Math.min(ship.seats, Math.max(1, request.passengers ?? 1));
  const load = 1 + .055 * (partySize + sharedSeats(service,partySize) - 1);
  const zones = safetyZones(traffic,service,pickup,ahead);
  const rejectedZone = zones.find(zone => segmentDistance(zone.center,pickup,ahead) <= zone.radius);
  if (!passes(pickup,pickup,zones) || !passes(ahead,ahead,zones)) return { plans: [], conventional: null, reason: 'noSafeRoute' };
  const departure = origin ? [] : terminalManeuver(from,ahead,ship.energy*load,true);
  if(!local && departure.length) {
    const burn=stellarBurn(from,departure[departure.length-1],ahead,ship.energy*load);
    if(burn && safeCurve(legPath(burn),zones))departure.push(burn);
  }
  const arrival = terminalManeuver(to,pickup,ship.energy*load,false);
  if([...departure,...arrival].some(leg=>!safeCurve(legPath(leg),zones))) {
    return {plans:[],conventional:null,reason:'noSafeRoute'};
  }
  const start=departure[departure.length-1]?.to??pickup;
  const end=arrival[0]?.from??ahead;
  const directDistance=distance(start,end);
  const nodes: GraphNode[] = [{ id: 'pickup', position: start }, { id: 'destination', position: end }];
  const gates: { gate: Gate; a: number; b: number }[] = [];
  if (!local) {
    const horizon = Math.max(70, directDistance * 1.82);
    for (const gate of getTrafficGates(traffic)) {
      if (!allowsGate(gate,service) || !passes(gate.from,gate.from,zones) || !passes(gate.to,gate.to,zones)) continue;
      if (gate.spanLy > horizon || Math.min(distance(gate.from,start),distance(gate.to,start),distance(gate.from,end),distance(gate.to,end)) > horizon) continue;
      const a = nodes.length;
      nodes.push({ id: gate.id + '-A', position: gate.from }, { id: gate.id + '-B', position: gate.to });
      gates.push({ gate, a, b: a + 1 });
    }
    nodes.push(...STATIONS.filter(s => norm(sub(s.position,lerp(start,end,.5))) < horizon && passes(s.position,s.position,zones))
      .map(station => ({ ...station, station: true })));
  } else if (traffic.event === 'fuel') {
    nodes.push({ id: 'rs-solar', position: lerp(start,end,.45), station: true });
  }
  zones.filter(zone => segmentDistance(zone.center,start,end) < zone.radius * 10 ||
    (traffic.event === 'gravity' && zone.sourceId)).forEach(zone => nodes.push(...escapeNodes(zone,sub(end,start))));

  const encounter = local && from.bodyId!=='jupiter' && to.bodyId!=='jupiter' && directDistance>0.00002
    ? jupiterEncounter(start,end) : null;
  const graph: Edge[][] = nodes.map(() => []);
  const travelMinutes = (distanceLy: number) => local
    ? distanceLy * LIGHT_SECONDS / (ship.localSpeed * region.speedScale)
    : distanceLy / (ship.speed * region.speedScale);

  const branches: NonNullable<Plan['branches']> = [];
  function link(one: GraphNode,two: GraphNode,lane: Lane,path=lanePath(one.position,two.position,lane,local),efficiency=1):Leg|null {
    const corridor=corridorName(lane,local,reference.value);
    const profile=laneProfile(lane,traffic);
    if(one.id==='pickup' && two.id==='destination' && (lane==='main' || lane==='relief') && safeCurve(path,zones)) {
      branches.push({path,condition:profile.condition,corridor});
    }
    if(profile.condition==='closed' || !passes(one.position,two.position,zones) || !safeCurve(path,zones))return null;
    const distanceLy=pathLength(path);
    const refuel=two.station?region.refuelMinutes:0;
    if(traffic.event==='fuel' && distanceLy>(local?directDistance*.71:1.6e9))return null;
    const proximity=zones.reduce((sum,zone)=>{
      const ratio=pathClearance(zone.center,path)/zone.radius;
      return sum+(ratio<8?.36/ratio**2:0);
    },0);
    const longRisk=local ? distanceLy*1200 : .25*distanceLy/Math.max(800,directDistance);
    const energy=ship.energy*load*(local?distanceLy*LIGHT_SECONDS*.097:distanceLy*.43)*
      (1+proximity)*profile.energy*efficiency+profile.delay*.14;
    const phase=lane==='detour'?'detour':lane==='assist'?'gravityAssist':'cruise';
    return {
      id:one.id+'/'+two.id+'/'+corridor,from:one.position,to:two.position,path,corridor,condition:profile.condition,
      kind:two.station?'transfer':local?'conventional':'warp',motion:{phase},
      distanceLy,spanLy:0,fixedToll:0,tollRate:0,waiting:0,delayMinutes:profile.delay,
      duration:Math.max(.09,travelMinutes(distanceLy)/profile.speed)+refuel+profile.delay,
      risk:.004+longRisk+proximity+(profile.condition==='smooth'?0:.03),energy,refuel,
    };
  }

  for(let a=0;a<nodes.length;a++) {
    for(let b=0;b<nodes.length;b++) {
      if(a===b || b===0 || a===1)continue;
      const one=nodes[a],two=nodes[b];
      const detour=one.id.includes('-detour-')||two.id.includes('-detour-');
      const lanes:Lane[]=a===0&&b===1 ? ['main','relief'] : [detour?'detour':'connector'];
      for(const lane of lanes) {
        const leg=link(one,two,lane);
        if(leg)graph[a].push({next:b,leg});
      }
    }
  }
  let assistRoute:Leg[]|undefined;
  if(encounter) {
    const entry={id:'jovian-entry',position:encounter.path[0]};
    const exit={id:'jovian-exit',position:encounter.path[encounter.path.length-1]};
    const inLeg=link(nodes[0],entry,'connector');
    const bend=link(entry,exit,'assist',encounter.path,encounter.efficiency);
    const outLeg=link(exit,nodes[1],'connector',undefined,encounter.efficiency);
    if(inLeg&&bend&&outLeg) {
      const average=(encounter.approachKmS+encounter.departureKmS)/2;
      const assisted:Leg={...bend, duration:bend.distanceLy/(average*KM_LY*60)+ (bend.delayMinutes??0),
        motion:{phase:'gravityAssist',gravity:encounter.gravity,fromKmS:encounter.approachKmS,toKmS:encounter.departureKmS}};
      const index=graph.length;
      graph[0].push({next:index,leg:inLeg});
      graph.push([{next:index+1,leg:assisted}],[{next:1,leg:outLeg}]);
      assistRoute=[inLeg,assisted,outLeg];
    }
  }
  for (const { gate, a, b } of gates) {
    const waiting = gate.wait + gate.congestion * 2;
    for (const [startIndex, endIndex] of [[a,b],[b,a]]) {
      graph[startIndex].push({ next: endIndex, leg: {
        id: nodes[startIndex].id + '/' + nodes[endIndex].id, from: nodes[startIndex].position, to: nodes[endIndex].position,
        kind: 'wormhole', distanceLy: 0, spanLy: gate.spanLy, gateId: gate.id, corridor:gate.id, condition:'wormhole',
        fixedToll: gate.fixedFee, tollRate: gate.perLyFee, waiting,
        duration: waiting + gate.transit, energy: ship.energy * load * (52 + gate.spanLy * .09),
        risk: (1 - gate.stable) * 1.3 + gate.congestion * .05, refuel: 0,
      } });
    }
  }

  function summarize(route: Leg[], mode: RouteMode): Plan {
    const legs=[...departure,...splitJoin(route),...arrival];
    const conventionalLy = legs.reduce((total,leg) => total + leg.distanceLy,0);
    const wormholeLy = legs.reduce((total,leg) => total + leg.spanLy,0);
    const docking = request.priorityDocking ? Math.max(1,region.docking-3) : region.docking;
    const boarding = origin ? 0 : (local ? 2 : 3);
    const minutes = boarding + docking + legs.reduce((total,leg) => total + leg.duration,0);
    let detourLy = 0;
    let sectionStart = start;
    let sectionDistance = 0;
    for (const leg of route) {
      if (leg.gateId) {
        if (!passes(sectionStart,leg.from,zones)) detourLy += Math.max(0,sectionDistance - distance(sectionStart,leg.from));
        sectionStart = leg.to;
        sectionDistance = 0;
      } else sectionDistance += leg.distanceLy;
    }
    if (!passes(sectionStart,end,zones)) detourLy += Math.max(0,sectionDistance - distance(sectionStart,end));
    return {
      mode, legs, conventionalLy, wormholeLy, docking, boarding, minutes,
      referenceLy: reference.value, distanceType: reference.type,
      risk: legs.reduce((total,leg) => total + leg.risk,0),
      fare: quoteFare({ from,to,legs,service,traffic,time,referenceLy:reference.value,discount:request.discount,
        extras:request.priorityDocking?ECONOMY.priorityDockingCents:0 }),
      detourLy, detourMinutes: travelMinutes(detourLy),
      rejected: rejectedZone ? { from: pickup, to: ahead, zoneId: rejectedZone.id } : undefined,
      zones,branches,priorityDocking:request.priorityDocking,
    };
  }

  const paths = new Map<string,RouteMode>();
  const plans = ROUTE_MODES.flatMap(mode => {
    const legs = findPath(graph,mode,reference.value,local,false);
    if (!legs) return [];
    const key = legs.map(leg => leg.id).join('|');
    const plan = summarize(legs,mode);
    const same = paths.get(key);
    if (same) plan.coincidesWith = same;
    else paths.set(key,mode);
    return [plan];
  });
  const ordinary = !local ? findPath(graph,'budget',reference.value,false,true) : null;
  if(assistRoute) {
    const alternate=summarize(assistRoute,'assistRoute');
    alternate.coincidesWith=paths.get(assistRoute.map(leg=>leg.id).join('|'));
    plans.push(alternate);
  }
  return {
    plans, conventional: ordinary ? { ...summarize(ordinary,'budget'), noWormholes:true } : null,
    reason: plans.length ? undefined : 'noSafeRoute',
  };
}
