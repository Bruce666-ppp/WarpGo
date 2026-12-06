import type { Names, Service } from '../types.ts';

export const ECONOMY = {
  localBase: 80, localLogRate: 120, localLimit: .01,
  longBase: 800, longRate: 8, wormholeRate: 3, tollRate: 1.5,
  energyRate: .85, minDemand: .8, maxDemand: 3, demandSlope: .35,
  fixedGateFees: [2_000, 10_000, 35_000, 100_000, 500_000, 2_000_000],
  initialCents: 100_000_000 * 100, maxCents: 9_000_000_000_000_000,
  topUps: [100_000, 1_000_000, 10_000_000, 100_000_000, 1_000_000_000],
  couponCents: 30_000,
  priorityDockingCents: 4_000,
};

export interface ShipClass {
  factor: number; speed: number; localSpeed: number; energy: number; seats: number; tier: number; safety: number;
  brand: Names; model: string;
}
export const SERVICES: Record<Service, ShipClass> = {
  express: { factor: 1, speed: 1000, localSpeed: 70, energy: 1, seats: 4, tier: 4, safety: 1.12, brand: { zh: '銀河智航', en: 'Galactic Dynamics' }, model: 'X7' },
  economy: { factor: .8, speed: 200, localSpeed: 46, energy: .78, seats: 3, tier: 2, safety: 1.26, brand: { zh: '光年工業', en: 'Lightyear Industries' }, model: 'L6' },
  warp: { factor: 1.3, speed: 3000, localSpeed: 102, energy: 1.32, seats: 4, tier: 5, safety: 1.06, brand: { zh: '星躍科技', en: 'StarWarp' }, model: 'S9' },
  comfort: { factor: 1.5, speed: 1850, localSpeed: 83, energy: 1.39, seats: 6, tier: 4, safety: 1.08, brand: { zh: '星海航空', en: 'Stellar Marine' }, model: 'M8' },
  luxury: { factor: 2.4, speed: 5000, localSpeed: 114, energy: 1.75, seats: 8, tier: 5, safety: 1.04, brand: { zh: '寰宇航行', en: 'Cosmos Mobility' }, model: 'C12' },
  shared: { factor: .65, speed: 350, localSpeed: 51, energy: .95, seats: 6, tier: 3, safety: 1.22, brand: { zh: '深空動力', en: 'DeepSpace Motors' }, model: 'D5' },
  vip: { factor: 4, speed: 10000, localSpeed: 140, energy: 2.17, seats: 10, tier: 6, safety: 1.02, brand: { zh: '銀河智航', en: 'Galactic Dynamics' }, model: 'X11' },
};
export const SERVICE_IDS = Object.keys(SERVICES) as Service[];
export function sharedSeats(service: Service, partySize: number) {
  return service === 'shared' ? Math.max(0,Math.min(2,SERVICES.shared.seats - partySize)) : 0;
}
