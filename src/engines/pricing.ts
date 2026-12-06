import { ECONOMY, SERVICES } from '../data/economy.ts';
import type { Fare, Leg, Port, Service, Traffic } from '../types.ts';
import { clamp, distance, LIGHT_SECONDS } from './geometry.ts';
import { getTrafficGates, regionalTraffic } from './network.ts';

export const cents = (value: number) => Math.round(value * 100);

export function demandMultiplier(demand: number, supply: number) {
  return clamp(1 + ECONOMY.demandSlope * (demand / Math.max(supply, 1) - 1), ECONOMY.minDemand, ECONOMY.maxDemand);
}

export function routeDemand(from: Port, to: Port, traffic: Traffic, time: number) {
  const hour = (new Date(time).getUTCHours() + 8) % 24;
  const peak = (hour >= 8 && hour < 10) || (hour >= 17 && hour < 20) ? 1.2 : 1;
  const network = regionalTraffic(from.bodyId, to.bodyId, traffic);
  const range = distance(from.position,to.position);
  const corridor = range < ECONOMY.localLimit ? [] : getTrafficGates(traffic).filter(gate=>gate.open &&
    Math.min(distance(from.position,gate.from),distance(from.position,gate.to)) < range*.2 &&
    gate.spanLy >= range*.15 && gate.spanLy <= range*1.8);
  const average = corridor.length ? corridor.reduce((sum,gate)=>sum+gate.congestion,0)/corridor.length : 0;
  const factor = 1 + .16 * average;
  return demandMultiplier(10 * from.traffic * peak * network.demand * factor,
    10 * (.86 + .14 * to.traffic) * network.supply);
}

export function variableCost(leg: Leg, local: boolean) {
  const travel = leg.kind === 'wormhole'
    ? leg.spanLy * (ECONOMY.wormholeRate + leg.tollRate) + leg.fixedToll
    : local ? leg.distanceLy * LIGHT_SECONDS : leg.distanceLy * ECONOMY.longRate;
  return travel + leg.energy * ECONOMY.energyRate;
}

export function quoteFare(input: {
  referenceLy: number; legs: Leg[]; from: Port; to: Port; service: Service;
  traffic: Traffic; time: number; discount?: number; extras?: number; demand?: number;
}): Fare {
  const { referenceLy, legs, from, to, service, traffic, time } = input;
  const local = referenceLy < ECONOMY.localLimit;
  const conventionalLy = legs.reduce((sum, leg) => sum + leg.distanceLy, 0);
  const spanLy = legs.reduce((sum, leg) => sum + leg.spanLy, 0);
  const base = cents(local ? ECONOMY.localBase + ECONOMY.localLogRate * Math.log10(1 + conventionalLy * LIGHT_SECONDS) : ECONOMY.longBase);
  const conventional = local ? 0 : cents(conventionalLy * ECONOMY.longRate);
  const transport = cents(spanLy * ECONOMY.wormholeRate);
  const tolls = legs.filter(leg => leg.kind === 'wormhole').map(leg => {
    const fixed = cents(leg.fixedToll);
    const variable = cents(leg.spanLy * leg.tollRate);
    return { id: leg.gateId!, fixed, variable, total: fixed + variable };
  });
  const tollTotal = tolls.reduce((sum, toll) => sum + toll.total, 0);
  const energy = cents(legs.reduce((sum, leg) => sum + leg.energy, 0) * ECONOMY.energyRate);
  const ports = cents(from.fee + to.fee);
  const extras = Math.max(0, input.extras ?? 0);
  const shipFactor = SERVICES[service].factor;
  const demandFactor = input.demand ?? routeDemand(from, to, traffic, time);
  const subtotal = base + conventional + transport + tollTotal + energy + ports + extras;
  const shipSubtotal = Math.round(subtotal * shipFactor);
  const demandSubtotal = Math.round(shipSubtotal * demandFactor);
  const discount = clamp(input.discount ?? 0, 0, demandSubtotal);
  return {
    base, conventional, transport, tolls, energy, ports, extras, discount, shipFactor, demandFactor, local,
    shipAdjustment: shipSubtotal - subtotal, demandAdjustment: demandSubtotal - shipSubtotal,
    total: demandSubtotal - discount,
  };
}

export function parseCredits(value: string) {
  const clean = value.trim().replaceAll(',', '');
  if (!/^\d{1,14}(?:\.\d{1,2})?$/.test(clean)) return null;
  const [whole, fraction = ''] = clean.split('.');
  const result = Number(whole) * 100 + Number(fraction.padEnd(2,'0'));
  return Number.isSafeInteger(result) && result > 0 && result <= ECONOMY.maxCents ? result : null;
}
