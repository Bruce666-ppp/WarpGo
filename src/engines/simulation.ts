import { SERVICES } from '../data/economy.ts';
import type { Leg, Plan, Speed, Traffic, Trip, Vec } from '../types.ts';
import { dispatch, SEARCH_RADII } from './dispatch.ts';
import { clamp, lerp } from './geometry.ts';
import { planRoutes } from './routing.ts';

const SEARCH_STEP_MS = 900;
const APPROACH_MS = 3600;
export const flightMinutes = (plan: Plan) => plan.minutes;

export function clockMinute(trip: Trip, now: number) {
  if (trip.status === 'arrived' || trip.status === 'paid' || trip.status === 'completed') return flightMinutes(trip.plan);
  if (trip.status !== 'traveling') return trip.minute;
  return Math.min(flightMinutes(trip.plan),Math.max(0,trip.minute + (now - trip.stageAt) * trip.speed / 60_000));
}
export type FlightPhase = 'launch' | 'cruise' | 'jumpApproach' | 'check' | 'cleared' | 'jumping' | 'recovery' | 'refuel' | 'docking';
export interface Track {
  position: Vec; heading?: Vec; phase: FlightPhase; leg?: Leg; legMinute: number; legIndex: number;
  remainingLy: number; jumps: number; nextGate?: string; remainingMinutes: number; fraction: number;
}
export function trackPlan(plan: Plan, minute: number): Track {
  const legs = plan.legs;
  const duration = flightMinutes(plan);
  const remainingMinutes = Math.max(0,duration - minute);
  const fraction = duration ? clamp(minute / duration,0,1) : 1;
  const fullDistance = plan.conventionalLy + plan.wormholeLy;
  if (!legs.length) return { position: [0,0,0], phase:'docking', legIndex:0, legMinute:0, remainingLy:0, jumps:0, remainingMinutes, fraction };
  let time = minute - plan.boarding;
  let remainingLy = fullDistance;
  let jumps = 0;
  if (time < 0) {
    return {position: legs[0].from,heading: legs[0].to,phase:'launch',legIndex:0,legMinute:0,remainingLy,jumps,
      remainingMinutes,fraction,nextGate:legs.find(leg => leg.gateId)?.gateId};
  }
  for (let index = 0; index < legs.length; index++) {
    const leg = legs[index];
    if (time < leg.duration) {
      const nextGate = legs.slice(index).find(leg => leg.gateId)?.gateId;
      let position: Vec;
      let phase: FlightPhase;
      if (leg.kind === 'wormhole') {
        const transit = leg.duration - leg.waiting;
        const emerged = time >= leg.waiting + transit * .82;
        position = emerged ? leg.to : leg.from;
        phase = emerged ? 'recovery' : time < leg.waiting * .8 ? 'check'
          : time < leg.waiting ? 'cleared' : 'jumping';
        if (emerged) { remainingLy -= leg.spanLy; jumps++; }
      } else {
        const travel = leg.duration - leg.refuel;
        const progress = clamp(time / Math.max(.001,travel),0,1);
        position = lerp(leg.from,leg.to,progress);
        remainingLy -= leg.distanceLy * progress;
        phase = time >= travel ? 'refuel' : legs[index + 1]?.gateId && progress > .7 ? 'jumpApproach' : 'cruise';
      }
      return {position,heading:leg.kind === 'wormhole' ? undefined : leg.to,phase,leg,legMinute:time,legIndex:index,
        remainingLy:Math.max(0,remainingLy),jumps,nextGate,remainingMinutes,fraction};
    }
    remainingLy -= leg.distanceLy + leg.spanLy;
    if (leg.gateId) jumps++;
    time -= leg.duration;
  }
  return {position:legs[legs.length - 1].to,phase:'docking',legIndex:legs.length,legMinute:0,remainingLy:0,
    jumps,remainingMinutes,fraction};
}

export function statusTrack(trip: Trip, now: number) {
  const track = trackPlan(trip.plan,clockMinute(trip,now));
  track.jumps += trip.prefix.filter(leg => leg.gateId).length;
  if (trip.status === 'approaching' && trip.match) {
    track.position = lerp(trip.match.ship.position,trip.from.position,clamp((now - trip.stageAt) / APPROACH_MS,0,1));
    track.heading = trip.from.position;
  }
  if (trip.status === 'boarding') track.position = trip.from.position;
  return track;
}
export function dispatchRadius(trip: Trip, now: number) {
  return SEARCH_RADII[Math.min(SEARCH_RADII.length - 1,Math.max(0,Math.floor((now - trip.stageAt) / SEARCH_STEP_MS)))];
}
export function dispatchDisplayEta(trip: Trip, now: number) {
  return (trip.match?.eta ?? 0) * (1 - clamp((now - trip.stageAt) / APPROACH_MS,0,1));
}

export function advanceTrip(trip: Trip, now: number, traffic: Traffic): Trip {
  let result = trip;
  if (result.status === 'scheduled' && now >= (result.scheduledAt ?? Infinity)) {
    const next = planRoutes({from:result.from,to:result.to,service:result.service,passengers:result.passengers,traffic,time:now});
    const plan = result.quote.noWormholes ? next.conventional : next.plans.find(plan => plan.mode === result.quote.mode);
    if (!plan) return { ...result, status:'cancelled', stageAt:now, cancelReason:'unavailable' };
    result = { ...result, plan, status:'matching', stageAt:now,
      match: dispatch(result.from,result.service,result.passengers,plan,traffic,result.id) };
  }
  if (result.status === 'matching') {
    const ready = result.stageAt + (result.match?.rounds ?? SEARCH_RADII.length) * SEARCH_STEP_MS + 350;
    if (now >= ready) result = result.match
      ? { ...result, status:'approaching', stageAt:ready }
      : { ...result, status:'cancelled', stageAt:ready, cancelReason:'unavailable' };
  }
  if (result.status === 'approaching' && now >= result.stageAt + APPROACH_MS) {
    result = { ...result, status:'boarding', stageAt:result.stageAt + APPROACH_MS };
  }
  if (result.status === 'traveling' && clockMinute(result,now) >= flightMinutes(result.plan)) {
    result = { ...result, status:'arrived', arrivedAt:now, stageAt:now, minute:flightMinutes(result.plan),
      arrivalMinutes: result.elapsed + flightMinutes(result.plan) };
  }
  return result;
}
export function simulateSpeed(trip: Trip, speed: Speed, now: number): Trip {
  return trip.status === 'traveling' ? {...trip, minute:clockMinute(trip,now),speed,stageAt:now} : {...trip,speed};
}
export function tripSpeedLabel(trip: Trip, track: Track) {
  if (track.phase !== 'cruise' && track.phase !== 'jumpApproach') return 0;
  const leg = track.leg;
  return leg && leg.kind !== 'wormhole' ? leg.distanceLy / (leg.duration - leg.refuel) : SERVICES[trip.service].speed;
}

export function replanTrip(trip: Trip, traffic: Traffic, now: number): Trip {
  if (['scheduled','arrived','paid','completed','cancelled'].includes(trip.status)) return trip;
  const phase = trip.status === 'paused' ? trip.pausedFrom ?? 'traveling' : trip.status;
  const inFlight = phase === 'traveling';
  const minute = clockMinute(trip,now);
  if (inFlight && minute >= trip.plan.minutes) return advanceTrip(trip,now,traffic);

  const track = inFlight ? trackPlan(trip.plan,minute) : null;
  const leg = track?.leg;
  const committed = leg?.kind === 'wormhole' && track!.legMinute >= leg.waiting;
  const origin = track ? (committed ? leg!.to : track.position) : undefined;
  const result = planRoutes({from:trip.from,to:trip.to,service:trip.service,passengers:trip.passengers,traffic,time:now,origin});
  const plan = trip.quote.noWormholes && result.conventional ? result.conventional
    : result.plans.find(plan => plan.mode === trip.quote.mode && (!trip.quote.noWormholes || !plan.wormholeLy));
  if (!plan) return { ...trip, status:'paused', pausedFrom:phase as Trip['pausedFrom'], stageAt:now,minute,
    notices:[...trip.notices,traffic.event,'noSafeRoute'] };

  let nextPlan = plan;
  let prefix = trip.prefix;
  let nextMinute = 0;
  if (track) {
    const traversed = trip.plan.legs.slice(0,track.legIndex);
    if (committed && leg) {
      nextMinute = track.legMinute;
      nextPlan = {...plan,legs:[leg,...plan.legs],minutes:plan.minutes + leg.duration,
        wormholeLy:plan.wormholeLy + leg.spanLy};
    } else if (leg && leg.kind !== 'wormhole' && track.legMinute > 0) {
      const portion = clamp(track.legMinute / Math.max(.001,leg.duration - leg.refuel),0,1);
      if (portion > 0) traversed.push({...leg, to:track.position, distanceLy:leg.distanceLy * portion,
        duration:track.legMinute,energy:leg.energy * portion,refuel:0 });
    }
    prefix = [...prefix,...traversed];
  }
  const status = phase;
  const match = status === 'matching' ? dispatch(trip.from,trip.service,trip.passengers,plan,traffic,trip.id) : trip.match;
  return { ...trip, plan:nextPlan, status, pausedFrom:undefined, stageAt:now, minute:nextMinute, prefix, match,
    elapsed:trip.elapsed + Math.max(0,minute - nextMinute),
    notices:[...trip.notices,traffic.event,'replanned','platformFee',...(plan.rejected ? ['riskAvoided' as const] : [])] };
}

export function replayPlan(trip: Trip): Plan {
  if (!trip.prefix.length) return trip.plan;
  const legs = [...trip.prefix,...trip.plan.legs];
  const minutes = trip.arrivalMinutes ?? trip.elapsed + trip.plan.minutes;
  return {...trip.plan, legs, referenceLy:trip.quote.referenceLy,
    minutes, boarding:Math.max(0,minutes-trip.plan.docking-legs.reduce((sum,leg)=>sum+leg.duration,0)),
    conventionalLy:legs.reduce((sum,p) => sum + p.distanceLy,0),
    wormholeLy:legs.reduce((sum,p) => sum + p.spanLy,0),
  };
}
