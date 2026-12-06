import type { FlightPhase, Leg, Plan, RouteCondition, Speed, Traffic, Trip, Vec } from '../types.ts';
import { dispatch, SEARCH_RADII } from './dispatch.ts';
import { clamp, lerp } from './geometry.ts';
import { planRoutes } from './routing.ts';
import { distanceFraction, legPath, pathClearance, sampleLeg, traveledLeg } from './trajectory.ts';
import { localGravity } from './gravity.ts';
import { regionalTraffic, safetyZones } from './network.ts';

const SEARCH_STEP_MS = 900;
const APPROACH_MS = 3600;
export const flightMinutes = (plan: Plan) => plan.minutes;

export function clockMinute(trip: Trip, now: number) {
  if (trip.status === 'arrived' || trip.status === 'paid' || trip.status === 'completed') return flightMinutes(trip.plan);
  if (trip.status !== 'traveling') return trip.minute;
  return Math.min(flightMinutes(trip.plan),Math.max(0,trip.minute + (now - trip.stageAt) * trip.speed / 60_000));
}
export type { FlightPhase } from '../types.ts';
export interface Track {
  position: Vec; heading?: Vec; phase: FlightPhase; leg?: Leg; legMinute: number; legIndex: number;
  remainingLy: number; jumps: number; nextGate?: string; remainingMinutes: number; fraction: number;
  distanceProgress?: number; condition?: RouteCondition; speedKmS?: number; acceleration?: number;
  gravityMs2?: number; energyUsed?: number; waitMinutes?: number;
  jumpProgress?: number;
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
  let energyUsed = 0;
  if (time < 0) {
    return {position: legs[0].from,heading: legPath(legs[0])[1],phase:legs[0].motion?'preflight':'launch',legIndex:0,legMinute:0,remainingLy,jumps,
      remainingMinutes,fraction,energyUsed,nextGate:legs.find(leg => leg.gateId)?.gateId};
  }
  for (let index = 0; index < legs.length; index++) {
    const leg = legs[index];
    if (time < leg.duration) {
      const nextGate = legs.slice(index).find(leg => leg.gateId)?.gateId;
      if (leg.kind === 'wormhole') {
        const transit = leg.duration - leg.waiting;
        const emerged = time >= leg.waiting + transit * .82;
        const phase = emerged ? 'recovery' : time < leg.waiting * .8 ? 'check'
          : time < leg.waiting ? 'cleared' : 'jumping';
        if (emerged) { remainingLy -= leg.spanLy; jumps++; }
        return {position:emerged?leg.to:leg.from,phase,leg,legMinute:time,legIndex:index,condition:'wormhole',
          remainingLy:Math.max(0,remainingLy),jumps,nextGate,remainingMinutes,fraction,
          jumpProgress:clamp((time-leg.waiting)/Math.max(.001,transit*.82),0,1),
          energyUsed:energyUsed+leg.energy*clamp((time-leg.waiting)/Math.max(.001,transit),0,1),
          waitMinutes:Math.max(0,leg.waiting-time)};
      }
      const delay=leg.delayMinutes??0;
      const travel=Math.max(.001,leg.duration-leg.refuel-delay);
      const progress=clamp((time-delay)/travel,0,1);
      const moved=distanceFraction(leg,progress);
      const {position,heading}=sampleLeg(leg,moved);
      const phase= time<delay ? 'holdingLane' : leg.refuel>0 && time>=delay+travel ? 'refuel'
        : legs[index+1]?.gateId && progress>.7 && (!leg.motion || leg.motion.phase==='cruise') ? 'jumpApproach'
        : leg.motion?.phase??'cruise';
      const a=leg.motion?.fromKmS,b=leg.motion?.toKmS;
      const localMotion=a!==undefined&&b!==undefined;
      const well=leg.motion?.gravity;
      return {position,heading,phase,leg,legMinute:time,legIndex:index,distanceProgress:moved,
        condition:leg.condition,
        speedKmS:localMotion?(phase==='holdingLane'||phase==='refuel'?0:a+(b-a)*progress):undefined,
        acceleration:localMotion?(b-a)*1000/(travel*60):undefined,
        gravityMs2:well?localGravity(well,position):undefined,
        energyUsed:energyUsed+leg.energy*clamp(time/leg.duration,0,1),waitMinutes:Math.max(0,delay-time),
        remainingLy:Math.max(0,remainingLy-leg.distanceLy*moved),jumps,nextGate,remainingMinutes,fraction};
    }
    remainingLy -= leg.distanceLy + leg.spanLy;
    if (leg.gateId) jumps++;
    time -= leg.duration;
    energyUsed += leg.energy;
  }
  return {position:legs[legs.length - 1].to,phase:'docking',legIndex:legs.length,legMinute:0,remainingLy:0,
    jumps,remainingMinutes,fraction,speedKmS:0,energyUsed};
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
export function energyRemaining(trip:Trip,track?:Track) {
  const battery=trip.match?.ship.energy??80;
  const planned=trip.quote.legs.reduce((sum,leg)=>sum+leg.energy,0);
  const used=trip.prefix.reduce((sum,leg)=>sum+leg.energy,track?.energyUsed??0);
  return Math.max(0,battery-43*used/Math.max(planned,1));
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
    const next = planRoutes({from:result.from,to:result.to,service:result.service,passengers:result.passengers,traffic,time:now,
      priorityDocking:result.quote.priorityDocking});
    const plan = result.quote.noWormholes ? next.conventional
      : next.plans.find(plan => plan.mode === result.quote.mode) ?? (result.quote.mode==='assistRoute' ? next.plans[0] : undefined);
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
export function replanTrip(trip: Trip, traffic: Traffic, now: number): Trip {
  if (['scheduled','arrived','paid','completed','cancelled'].includes(trip.status)) return trip;
  const phase = trip.status === 'paused' ? trip.pausedFrom ?? 'traveling' : trip.status;
  const inFlight = phase === 'traveling';
  const minute = clockMinute(trip,now);
  if (inFlight && minute >= trip.plan.minutes) return advanceTrip(trip,now,traffic);

  const track = inFlight ? trackPlan(trip.plan,minute) : null;
  const leg = track?.leg;
  const committed = leg?.kind === 'wormhole' && track!.legMinute >= leg.waiting;
  const terminal=leg?.motion?.terminal;
  const paused=():Trip=>({ ...trip, status:'paused', pausedFrom:phase as Trip['pausedFrom'], stageAt:now,minute,
    notices:[...trip.notices,traffic.event,'noSafeRoute'] });
  const keeping: Leg[]=[];
  if(track && leg && terminal) {
    for(const item of trip.plan.legs.slice(track.legIndex)) {
      if(item.motion?.terminal!==terminal)break;
      keeping.push(item);
    }
  } else if(committed && leg) keeping.push(leg);
  const protectedEnd=keeping[keeping.length-1]?.to;
  const origin=track && minute>=trip.plan.boarding ? protectedEnd??track.position : undefined;
  const zones=track && keeping.length?safetyZones(traffic,trip.service,track.position,protectedEnd!):null;
  if(zones && keeping.some(item=>!item.gateId && zones.some(zone=>pathClearance(zone.center,legPath(item))<=zone.radius)))return paused();
  let plan:Plan|undefined|null;
  if(terminal==='arrival' || (track && track.legIndex>=trip.plan.legs.length)) {
    const hold=regionalTraffic(trip.from.bodyId,trip.to.bodyId,traffic).docking;
    const docking=trip.quote.priorityDocking?Math.max(1,hold-3):hold;
    if(!keeping.length) {
      const position=trip.to.position;
      keeping.push({id:'dock-hold',from:position,to:position,kind:'conventional',distanceLy:0,spanLy:0,
        fixedToll:0,tollRate:0,duration:0,waiting:0,energy:0,risk:0,refuel:0,condition:'smooth'});
    }
    plan={...trip.plan,legs:[],boarding:0,docking,minutes:docking,conventionalLy:0,wormholeLy:0,
      zones:zones??trip.plan.zones};
  } else {
    const result=planRoutes({from:trip.from,to:trip.to,service:trip.service,passengers:trip.passengers,traffic,time:now,origin,
      priorityDocking:trip.quote.priorityDocking});
    plan=trip.quote.noWormholes && result.conventional ? result.conventional
      : result.plans.find(option=>option.mode===trip.quote.mode && (!trip.quote.noWormholes || !option.wormholeLy)) ??
        (trip.quote.mode==='assistRoute'?result.plans[0]:undefined);
  }
  if(!plan)return paused();

  let nextPlan=plan;
  let prefix = trip.prefix;
  let nextMinute = 0;
  if (track) {
    const traversed = trip.plan.legs.slice(0,track.legIndex);
    if(keeping.length) {
      nextMinute=track.legMinute;
      nextPlan={...plan,legs:[...keeping,...plan.legs],
        minutes:plan.minutes+keeping.reduce((total,item)=>total+item.duration,0),
        conventionalLy:plan.conventionalLy+keeping.reduce((total,item)=>total+item.distanceLy,0),
        wormholeLy:plan.wormholeLy+keeping.reduce((total,item)=>total+item.spanLy,0)};
    } else if(minute<trip.plan.boarding) {
      nextMinute=Math.min(minute,plan.boarding);
    } else if(leg && track.legMinute>0) {
      const traveled=leg.kind==='wormhole'
        ? {...leg,to:leg.from,path:[leg.from,leg.from],kind:'conventional' as const,gateId:undefined,spanLy:0,
          distanceLy:0,energy:0,refuel:0,waiting:0,duration:track.legMinute,motion:{phase:'check' as const}}
        : traveledLeg(leg,track.distanceProgress??0,track.legMinute);
      traversed.push(traveled);
    }
    prefix = [...prefix,...traversed];
  }
  if(traffic.event==='closure' || traffic.event==='maintenance') {
    const closed=trip.plan.legs.find(old=>old.gateId && !nextPlan.legs.some(item=>item.gateId===old.gateId));
    if(closed)nextPlan={...nextPlan,branches:[...(nextPlan.branches??[]),
      {path:[closed.from,closed.to],condition:'closed',corridor:closed.gateId!}]};
  }
  const status = phase;
  const match = status === 'matching' ? dispatch(trip.from,trip.service,trip.passengers,plan,traffic,trip.id) : trip.match;
  return { ...trip, plan:nextPlan, status, pausedFrom:undefined, stageAt:now, minute:nextMinute, prefix, match,
    elapsed:trip.elapsed + Math.max(0,minute - nextMinute),
    rerouteDeltaMinutes:track ? nextPlan.minutes-nextMinute-track.remainingMinutes : undefined,
    notices:[...trip.notices,traffic.event,'replanned','platformFee',...(plan.rejected ? ['riskAvoided' as const] : [])] };
}

export function liveIncident(trip: Trip,traffic: Traffic,now: number): Traffic | null {
  if(trip.status!=='traveling' || traffic.event!=='normal' || trip.notices.some(n=>n==='queue'||n==='trafficCongestion'))return null;
  const track=trackPlan(trip.plan,clockMinute(trip,now));
  if(!['joinCorridor','cruise','jumpApproach'].includes(track.phase))return null;
  return track.nextGate ? {event:'queue',gateId:track.nextGate} : {event:'trafficCongestion'};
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
