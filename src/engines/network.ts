import { getBody, SOLAR_IDS } from '../data/catalog.ts';
import { ECONOMY, SERVICES, SERVICE_IDS } from '../data/economy.ts';
import type { Gate, RouteCondition, Service, Traffic, TrafficEvent, Vec, Zone } from '../types.ts';
import { add, distance, KM_LY, norm, scale, sub, unit } from './geometry.ts';

const position = (id: string) => getBody(id)!.position!;
const andromeda = position('m31');
const quasar = position('3c273');
const center = position('sgr-a');
const midway = add(scale(andromeda, .458), [230, -90, 120]);
const m31Outer = sub(andromeda, scale(unit(andromeda), 360));
const galacticOuter = sub(center, scale(unit(center), 820));
const cosmicStop = scale(quasar, .48);

function gate(id: string, from: Vec, to: Vec, level: number, wait: number, transit: number,
  stable: number, minTier: number, maxTier = 6): Gate {
  return {
    id, from, to, spanLy: distance(from, to), wait, transit, stable,
    feeLevel: level, fixedFee: ECONOMY.fixedGateFees[level], perLyFee: ECONOMY.tollRate,
    minShipTier: minTier, maxShipTier: maxTier, open: true, congestion: .15,
    supportedServices: SERVICE_IDS.filter(classId => SERVICES[classId].tier >= minTier && SERVICES[classId].tier <= maxTier),
    isFictional: true,
  };
}
export const GATES: Gate[] = [
  gate('WH-SOL-004', [2.4,.7,-.3], [8.3,1.8,-1], 0, 9, 2, .91, 2, 4),
  gate('WH-IS-011', [12,-11,4], [410,-230,160], 1, 8, 4, .89, 3),
  gate('WH-MW-001', [61,-30,12], galacticOuter, 2, 12, 6, .91, 3),
  gate('WH-MW-028', [185,70,-45], add(galacticOuter,[210,-950,60]), 2, 21, 6, .99, 2),
  gate('WH-LG-052', [73,31,12], midway, 3, 8, 5, .95, 3),
  gate('WH-M31-017', midway, m31Outer, 3, 6, 6, .96, 3),
  gate('WH-M31-024', [480,-600,120], add(m31Outer,[180,74,180]), 3, 34, 9, .99, 2),
  gate('WH-VIR-106', add(m31Outer,[380,-110,30]), sub(position('m87'),scale(unit(position('m87')), 25000)), 4, 24, 18, .97, 4),
  gate('WH-COS-1024', [400,-75,270], cosmicStop, 5, 26, 18, .95, 4),
  gate('WH-COS-1025', cosmicStop, sub(quasar,scale(unit(quasar),3200)), 5, 11, 18, .94, 4),
];

function zone(id: string, center: Vec, radii: [number, number, number, number], sourceId?: string): Zone {
  const [eventHorizon, gravity, accretion, radiation] = radii;
  return { id, center, sourceId, eventHorizon, gravity, accretion, radiation,
    radius: Math.max(...radii), isFictional: true };
}
export const HAZARDS = [
  zone('sgr-a', center, [12_000_000 * KM_LY, 105, 139, 150], 'sgr-a'),
  zone('m87-black-hole', position('m87-black-hole'), [19_000_000_000 * KM_LY, 1200, 1820, 2400], 'm87-black-hole'),
  zone('orion-shear', [220, 410, 80], [0,0,0,62]),
];
export const STATIONS = [
  { id: 'rs-orion', position: [680,-310,120] as Vec },
  { id: 'rs-halo', position: add(galacticOuter, [450,0,400]) },
  { id: 'rs-lagrange', position: scale(midway,.74) },
  { id: 'rs-deep', position: scale(cosmicStop,.74) },
];
export const EVENTS: TrafficEvent[] = [
  'normal','trafficSlow','trafficCongestion','trafficSevere','incident','corridorClosed',
  'solar','asteroid','queue','closure','unstable','gravity','supernova','radiation','berth','fuel','maintenance','rush',
];
export function getTrafficGates(traffic: Traffic) {
  return GATES.map(g => {
    if (traffic.gateId && traffic.gateId !== g.id) return g;
    if (traffic.event === 'closure' || (traffic.event === 'maintenance' && g.feeLevel >= 3)) return { ...g, open: false };
    if (traffic.event === 'queue') return { ...g, wait: g.wait + 6, congestion: .6 };
    if (traffic.event === 'unstable') return { ...g, stable: g.stable - .19, congestion: .4 };
    if (traffic.event === 'rush') return { ...g, wait: g.wait + 5, congestion: .45 };
    return g;
  });
}
export const allowsGate = (gate: Gate, service: Service) => gate.open && gate.stable >= .81 && gate.supportedServices.includes(service);
export function safetyZones(traffic: Traffic, service: Service, from: Vec, to: Vec) {
  const sun = getBody('sun')!;
  const events = [zone('solar-exclusion',sun.position!,[0,0,0,sun.radius!*KM_LY*1.20],'sun')];
  if (traffic.event === 'asteroid') {
    events.push(zone('asteroid', scale(position('mars'),.53), [0,0,0,norm(position('mars')) * .064]));
  }
  if (traffic.event === 'supernova') events.push(zone('supernova', position('eta-car'), [0,0,0,175]));
  if (traffic.event === 'radiation') events.push(zone('radiation', [375, 130, -260], [0,0,0,110]));
  const range = distance(from,to);
  return [...HAZARDS, ...events].map(z => ({
    ...z, radius: z.radius * SERVICES[service].safety * (traffic.event === 'gravity' && z.sourceId ? 1.55 : 1),
  })).filter(z => distance(z.center,from) < Math.max(1, range * 2.4) + z.radius ||
    distance(z.center,to) < Math.max(1, range * 2.4) + z.radius);
}
export function regionalTraffic(fromBody: string, toBody: string, traffic: Traffic) {
  const solar = SOLAR_IDS.includes(fromBody) || SOLAR_IDS.includes(toBody);
  return {
    speedScale: traffic.event === 'solar' && solar ? .72 : traffic.event === 'fuel' ? .62 : 1,
    docking: traffic.event === 'berth' ? 11 : 4,
    refuelMinutes: traffic.event === 'fuel' ? 12 : 5,
    demand: traffic.event === 'rush' ? 2.25 : traffic.event === 'berth' || traffic.event === 'trafficSevere' ? 1.35 :
      traffic.event === 'queue' || traffic.event === 'trafficCongestion' ? 1.14 : 1,
    supply: traffic.event === 'fuel' || traffic.event === 'solar' ? .84 : 1,
  };
}

export type Lane = 'main' | 'relief' | 'connector' | 'detour' | 'assist';
type LaneProfile = { condition: RouteCondition; speed: number; delay: number; energy: number };
export function laneProfile(lane: Lane,traffic: Traffic): LaneProfile {
  const main = lane === 'main';
  const alternate = lane === 'relief' || lane === 'detour';
  switch(traffic.event) {
    case 'trafficSlow': return {condition:'slow',speed:main?.72:.84,delay:main?4:2,energy:1.12};
    case 'trafficCongestion': return main
      ? {condition:'congested',speed:.42,delay:18,energy:1.30}
      : {condition:'slow',speed:.72,delay:8,energy:1.15};
    case 'trafficSevere': return main
      ? {condition:'severe',speed:.22,delay:33,energy:1.48}
      : {condition:'congested',speed:.51,delay:14,energy:1.25};
    case 'incident':
    case 'corridorClosed': return main
      ? {condition:'closed',speed:0,delay:0,energy:0}
      : {condition:'slow',speed:.71,delay:8,energy:1.16};
    case 'asteroid':
    case 'radiation':
    case 'solar':
    case 'maintenance': return {condition:'slow',speed:.88,delay:main?3:1,energy:1.06};
    default: return {condition:'smooth',speed:alternate?.88:1,delay:0,energy:1};
  }
}
