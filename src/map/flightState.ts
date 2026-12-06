import { SERVICES } from '../data/economy.ts';
import { getBody, MILKY_WAY } from '../data/catalog.ts';
import { clamp, distance, KM_LY } from '../engines/geometry.ts';
import type { Track } from '../engines/simulation.ts';
import type { FlightPhase, Leg, Port, RouteCondition, Service, Speed, Status, TrafficEvent, Vec } from '../types.ts';

export const CAMERA_VIEWS=['passenger','chase','navigation','free','overview','map'] as const;
export type CameraView=(typeof CAMERA_VIEWS)[number];
export type RideCamera=Extract<CameraView,'passenger'|'chase'|'navigation'|'free'>;
export const isRideCamera=(view:CameraView):view is RideCamera=>view!=='map' && view!=='overview';

export type RideScene='boarding'|'launch'|'orbit'|'escape'|'merge'|'cruise'|'assist'|'traffic'|
  'hazard'|'gate'|'transit'|'exit'|'warp'|'arrival'|'capture';

const scenes: Record<FlightPhase,RideScene>={
  preflight:'boarding',launch:'launch',orbitalInsertion:'orbit',orbitSpeed:'orbit',orbitalRaise:'orbit',
  escapeSpeed:'escape',departGravity:'escape',stellarDeparture:'escape',joinCorridor:'merge',cruise:'cruise',
  gravityAssist:'assist',detour:'hazard',holdingLane:'traffic',jumpApproach:'gate',check:'gate',cleared:'gate',
  jumping:'transit',recovery:'exit',refuel:'cruise',approach:'arrival',deceleration:'arrival',
  capture:'capture',docking:'capture',
};

export const trafficPace: Record<RouteCondition,number>={
  smooth:1,slow:.66,congested:.37,severe:.18,closed:0,wormhole:0,
};

export function flightScene(track: Track,status?: Status,traffic?: TrafficEvent): RideScene {
  if(status==='boarding'||status==='matching'||status==='approaching')return 'boarding';
  if(status==='paused')return 'hazard';
  const scene=scenes[track.phase];
  if(scene!=='cruise' && scene!=='merge')return scene;
  if(['asteroid','radiation','solar','gravity','supernova'].includes(traffic??'normal') && track.condition && track.condition!=='smooth')return 'hazard';
  if(trafficPace[track.condition??'smooth']<.6 ||
    ((traffic==='incident'||traffic==='corridorClosed')&&track.condition==='slow'))return 'traffic';
  return scene==='cruise' && track.leg?.kind==='warp'?'warp':scene;
}

export function flightRate(track:Track,status?:Status) {
  const stopped=status==='paused'||status==='boarding'||['preflight','holdingLane','check','cleared','jumping','recovery','refuel'].includes(track.phase);
  const leg=track.leg;
  const minutes=leg?Math.max(.001,leg.duration-leg.refuel-(leg.delayMinutes??0)):1;
  const rate=stopped||!leg||leg.gateId?0:(track.speedKmS===undefined?leg.distanceLy/minutes:track.speedKmS*60*KM_LY);
  return { lyPerMinute:rate,kmPerSecond:rate/(KM_LY*60),acceleration:stopped?0:track.acceleration??0,
    fictional:!stopped&&(leg?.kind==='warp'||rate/(KM_LY*60)>299792.458) };
}

export function flightFeedback(track:Track,scene:RideScene,service:Service,playback:Speed,status?:Status) {
  const rate=flightRate(track,status);
  const power=SERVICES[service].tier;
  const local=clamp(Math.log1p(rate.kmPerSecond)/Math.log1p(scene==='cruise'?110:22),0,1);
  const warp=clamp(.44+Math.log1p(rate.lyPerMinute)*.105+power*.026,.48,.94);
  const acceleration=clamp(rate.acceleration*.047,-.18,.22);
  const transit=scene==='transit'?Math.sin(Math.PI*clamp(track.jumpProgress??0,0,1)*.86)*.22+.64:0;
  const intensity=transit||clamp((rate.fictional?warp:local*.54)+acceleration,0,1);
  // The visual clock compresses high playback rates. Speed values always use simulation units.
  return { ...rate,intensity,transit,playbackScale:clamp(Math.sqrt(playback)/2,.5,3.4),
    streaks:transit|| (rate.fictional?intensity:Math.max(0,intensity-.34)*.31) };
}

export function flightGalaxy(position:Vec,from:Port,to?:Port) {
  for(const port of [to,from]){
    const body=port&&getBody(port.bodyId);
    if(body?.position&&body.galaxy&&distance(position,body.position)<110_000)return body.galaxy;
  }
  const earth=getBody('earth')?.position;
  if(earth&&distance(position,earth)<110_000)return MILKY_WAY;
  return undefined;
}

export function fleetPosition(leg:Leg,legMinute:number,slot:number,count:number) {
  const pace=trafficPace[leg.condition??'smooth'];
  const travel=Math.max(.001,leg.duration-leg.refuel);
  const laneSpeed=pace*.65;
  const drift=Math.max(0,legMinute)*laneSpeed/travel;
  const gap=pace<.6?.064:.12;
  const position=.12+(count-slot-1)*gap+drift;
  return position<.99?position:.06+(position-.99)%.88;
}
