import { names } from '../data/catalog.ts';
import { SERVICES, SERVICE_IDS } from '../data/economy.ts';
import type { Captain, Match, Plan, Port, Service, Ship, Traffic, Vec } from '../types.ts';
import { add, distance, scale, unit } from './geometry.ts';
import { GATES } from './network.ts';

const CAPTAINS: Captain[] = [
  {id:'chow',name:names('周予晴','Yuki Chow'),avatar:'YC',homeBodyId:'earth',experience:9,rating:4.98,trips:2186},
  {id:'alves',name:names('萊拉・阿爾維斯','Leila Alves'),avatar:'LA',homeBodyId:'mars',experience:13,rating:4.95,trips:3920},
  {id:'yu',name:names('余樂宜','Loki Yu'),avatar:'LY',homeBodyId:'moon',experience:7,rating:4.93,trips:1750},
  {id:'rajan',name:names('米拉・拉詹','Mira Rajan'),avatar:'MR',homeBodyId:'proxima',experience:14,rating:4.99,trips:4730},
  {id:'fok',name:names('霍景然','Adrian Fok'),avatar:'AF',homeBodyId:'earth',experience:11,rating:4.96,trips:2618},
  {id:'chen',name:names('陳凱文','Kevin Chan'),avatar:'KC',homeBodyId:'m31',experience:10,rating:4.94,trips:2782},
  {id:'bern',name:names('伊森・伯恩','Ethan Byrne'),avatar:'EB',homeBodyId:'alpha',experience:16,rating:4.97,trips:5240},
  {id:'phan',name:names('艾蘭・潘','Ilan Phan'),avatar:'IP',homeBodyId:'sirius',experience:8,rating:4.91,trips:1776},
];
const colors = [names('雲霧白','Cloud white'),names('玄武灰','Basalt gray'),names('軌道銀','Orbital silver'),names('午夜藍','Midnight blue')];
const plateClass: Ship['plate'][] = ['green','blue','green','yellow','black','white','black'];
const region = ['銀','太','麥','仙','獵','宇'];
export const SEARCH_RADII = [5,50,500,5000];
function hash(value: string) {
  return [...value].reduce((result,character) => Math.imul(result ^ character.charCodeAt(0),16777619),2166136261) >>> 0;
}
export function nearbyFleet(port: Port, revision: string, traffic: Traffic, localScale = 0): { captain: Captain; ship: Ship }[] {
  return SERVICE_IDS.flatMap((service,serviceIndex) => {
    const config = SERVICES[service];
    return Array.from({length:5},(_,index) => {
      const n = serviceIndex * 5 + index;
      const seed = hash(port.id + revision + '/' + n);
      const spacing = localScale ? localScale * [.36,.91,6,220,1500][index] : [.0023,1.6,22,240,1050][index];
      const distanceLy = spacing * (1 + (seed % 31) / 27);
      const direction = unit([((seed >>> 8) % 101) - 50,((seed >>> 15) % 103) - 51,((seed >>> 20) % 107) - 53]);
      const status = (index === 0 && seed % 4 === 0) || (traffic.event === 'rush' && index < 2) ? 'busy'
        : index === 1 && seed % 9 === 0 ? 'maintenance' : 'available';
      const prefix = region[n % region.length] + 'ABCDEFG'[serviceIndex];
      const registryNumber = String(42001 + n * 139);
      const ship: Ship = {
        id: 'ship-' + n, brand: config.brand, model: config.model, color: colors[seed % colors.length],
        registration: prefix + '·' + (config.tier >= 5 ? 'D' : '') + registryNumber,
        plate: plateClass[serviceIndex], year: 2435 + seed % 14, service, capacity: config.seats,
        propulsion: config.tier >= 5 ? 'hybrid' : config.tier > 2 ? 'warp' : 'impulse',
        energy: (index < 2 && traffic.event === 'fuel') ? 24 : 58 + seed % 43,
        tier: config.tier, position: add(port.position,scale(direction,distanceLy)), status,
      };
      return {captain: CAPTAINS[(seed + n) % CAPTAINS.length],ship};
    });
  });
}
export function dispatch(port: Port, service: Service, passengers: number, plan: Plan, traffic: Traffic, id: string): Match | null {
  const ships = nearbyFleet(port,id,traffic,plan.referenceLy < .01 ? Math.max(1e-9,plan.referenceLy*.32) : 0);
  const requiredTier = plan.legs.reduce((max,leg) => Math.max(max,GATES.find(g => g.id === leg.gateId)?.minShipTier ?? 0),0);
  const energyMin = Math.min(78,27 + Math.log10(1 + plan.referenceLy) * 5);
  for (let round = 0; round < SEARCH_RADII.length; round++) {
    const radius = SEARCH_RADII[round];
    const ranked = ships.filter(({ship}) => ship.service === service && ship.status === 'available'
      && ship.tier >= requiredTier && ship.energy >= energyMin && ship.capacity >= passengers)
      .map(({ship,captain}) => {
        const distanceLy = distance(ship.position,port.position);
        const eta = 2.5 + 2 * Math.log10(1 + distanceLy * 7) + distanceLy / SERVICES[service].speed;
        return { captain, ship, distanceLy, eta, searchLy: radius, rounds: round + 1 };
      }).filter(candidate => candidate.distanceLy <= radius);
    ranked.sort((a,b) => a.eta - b.eta + (b.captain.rating - a.captain.rating) * 4 + (b.ship.energy - a.ship.energy) * .008);
    if (ranked[0]) return ranked[0];
  }
  return null;
}

export function demoNearby(pickup: Port): Vec[] {
  return nearbyFleet(pickup,'public-map',{event:'normal'}).filter(({ship}) => ship.status === 'available')
    .slice(0,3).map(({ship}) => add(pickup.position,scale(unit([
      ship.position[0] - pickup.position[0], ship.position[1] - pickup.position[1], ship.position[2] - pickup.position[2],
    ]),.000018)));
}
