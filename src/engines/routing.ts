import { referenceDistance } from '../data/catalog.ts';
import { ECONOMY, SERVICES, sharedSeats } from '../data/economy.ts';
import type { Gate, Leg, Plan, Port, RouteMode, Service, Traffic, Vec, Zone } from '../types.ts';
import { add, cross, distance, LIGHT_SECONDS, lerp, norm, scale, segmentDistance, sub, unit } from './geometry.ts';
import { allowsGate, getTrafficGates, regionalTraffic, safetyZones, STATIONS } from './network.ts';
import { quoteFare, variableCost } from './pricing.ts';

export const ROUTE_MODES: RouteMode[] = ['smart','fast','budget','safe'];
export type PlanRequest = {
  from: Port; to: Port; service: Service; traffic: Traffic; time: number;
  passengers?: number; origin?: Vec; discount?: number;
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
  const start = origin ?? from.position;
  const end = to.position;
  const directDistance = distance(start,end);
  const reference = origin ? { ...referenceDistance(from,to), value: directDistance } : referenceDistance(from,to);
  const local = reference.value < ECONOMY.localLimit;
  const region = regionalTraffic(from.bodyId,to.bodyId,traffic);
  const ship = SERVICES[service];
  const partySize = Math.min(ship.seats, Math.max(1, request.passengers ?? 1));
  const load = 1 + .055 * (partySize + sharedSeats(service,partySize) - 1);
  const zones = safetyZones(traffic,service,start,end);
  const rejectedZone = zones.find(zone => segmentDistance(zone.center,start,end) <= zone.radius);
  if (!passes(start,start,zones) || !passes(end,end,zones)) return { plans: [], conventional: null, reason: 'noSafeRoute' };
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

  const graph: Edge[][] = nodes.map(() => []);
  const travelMinutes = (distanceLy: number) => local
    ? distanceLy * LIGHT_SECONDS / (ship.localSpeed * region.speedScale)
    : distanceLy / (ship.speed * region.speedScale);

  for (let a = 0; a < nodes.length; a++) {
    for (let b = 0; b < nodes.length; b++) {
      if (a === b || !passes(nodes[a].position,nodes[b].position,zones)) continue;
      const one = nodes[a], two = nodes[b];
      const distanceLy = distance(one.position,two.position);
      const refuel = two.station ? region.refuelMinutes : 0;
      const proximity = zones.reduce((sum,z) => {
        const ratio = segmentDistance(z.center,one.position,two.position) / z.radius;
        return sum + (ratio < 8 ? .36 / ratio ** 2 : 0);
      },0);
      const longRisk = !local ? .25 * distanceLy / Math.max(800, directDistance) : distanceLy * 1200;
      const maxUnrefuelled = local ? directDistance * .68 : 1.6e9;
      if (traffic.event === 'fuel' && distanceLy > maxUnrefuelled) continue;
      const energy = ship.energy * load * (local ? distanceLy * LIGHT_SECONDS * .097 : distanceLy * .43) * (1 + proximity);
      graph[a].push({ next: b, leg: {
        id: one.id + '/' + two.id, from: one.position, to: two.position,
        kind: two.station ? 'transfer' : local ? 'conventional' : 'warp',
        distanceLy, spanLy: 0, fixedToll: 0, tollRate: 0, waiting: 0,
        duration: Math.max(.09,travelMinutes(distanceLy)) + refuel, risk: .004 + longRisk + proximity, energy, refuel,
      } });
    }
  }
  for (const { gate, a, b } of gates) {
    const waiting = gate.wait + gate.congestion * 2;
    for (const [startIndex, endIndex] of [[a,b],[b,a]]) {
      graph[startIndex].push({ next: endIndex, leg: {
        id: nodes[startIndex].id + '/' + nodes[endIndex].id, from: nodes[startIndex].position, to: nodes[endIndex].position,
        kind: 'wormhole', distanceLy: 0, spanLy: gate.spanLy, gateId: gate.id,
        fixedToll: gate.fixedFee, tollRate: gate.perLyFee, waiting,
        duration: waiting + gate.transit, energy: ship.energy * load * (52 + gate.spanLy * .09),
        risk: (1 - gate.stable) * 1.3 + gate.congestion * .05, refuel: 0,
      } });
    }
  }

  function summarize(legs: Leg[], mode: RouteMode): Plan {
    const conventionalLy = legs.reduce((total,leg) => total + leg.distanceLy,0);
    const wormholeLy = legs.reduce((total,leg) => total + leg.spanLy,0);
    const docking = region.docking;
    const boarding = origin ? 0 : (local ? 3 : 6);
    const minutes = boarding + docking + legs.reduce((total,leg) => total + leg.duration,0);
    let detourLy = 0;
    let sectionStart = start;
    let sectionDistance = 0;
    for (const leg of legs) {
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
      fare: quoteFare({ from,to,legs,service,traffic,time,referenceLy: reference.value,discount: request.discount }),
      detourLy, detourMinutes: travelMinutes(detourLy),
      rejected: rejectedZone ? { from: start, to: end, zoneId: rejectedZone.id } : undefined,
      zones,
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
  return {
    plans, conventional: ordinary ? { ...summarize(ordinary,'budget'), noWormholes:true } : null,
    reason: plans.length ? undefined : 'noSafeRoute',
  };
}
