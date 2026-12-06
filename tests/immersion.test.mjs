import assert from 'node:assert/strict';
import test from 'node:test';
import {getPort} from '../src/data/catalog.ts';
import {distance,norm} from '../src/engines/geometry.ts';
import {planRoutes} from '../src/engines/routing.ts';
import {trackPlan} from '../src/engines/simulation.ts';
import {legPath,pathClearance} from '../src/engines/trajectory.ts';
import {chartTransform} from '../src/map/gestures.ts';
import {flightFeedback,flightGalaxy,flightRate,flightScene,fleetPosition} from '../src/map/flightState.ts';
import {projection} from '../src/map/model.ts';
import {flightHeading} from '../src/map/navigation.ts';

const from=getPort('earth-main'),service='express';
const request=(id,event='normal')=>({from,to:getPort(id+'-main'),service,traffic:{event},time:Date.UTC(2026,11,6,5)});
const quote=(id,event)=>planRoutes(request(id,event)).plans[0];
const start=(plan,i)=>plan.boarding+plan.legs.slice(0,i).reduce((sum,leg)=>sum+leg.duration,0);
const find=(plan,phase)=>plan.legs.findIndex(leg=>leg.motion?.phase===phase);
function inPhase(plan,phase,fraction=.50){
  const i=find(plan,phase);
  assert.ok(i>=0,'Expected modeled phase '+phase);
  const leg=plan.legs[i];
  const elapsed=leg.delayMinutes??0;
  return trackPlan(plan,start(plan,i)+elapsed+(leg.duration-elapsed-leg.refuel)*fraction);
}

test('pan, pinch and rotation keep the astronomical anchor under the fingers',()=>{
  const viewport=[390,318],view={x:18,y:-11,zoom:1.17,yaw:.23,pitch:0};
  const position=[.48,.32,-.24],point=projection(...viewport,view)(position);
  const to={x:point.x+18,y:point.y-24};
  const transformed=chartTransform(view,{from:point,to,factor:1.62,roll:.42,rotate:false,fingers:2},...viewport);
  const next=projection(...viewport,transformed)(position);
  assert.ok(Math.hypot(next.x-to.x,next.y-to.y)<1e-8);
  assert.equal(chartTransform(view,{from:point,to:point,factor:70,roll:0,rotate:false,fingers:2},...viewport).zoom,5);
});

test('the fifteen environments are driven by actual order and route phases',()=>{
  const moon=quote('moon'),normal=quote('proxima'),mars=quote('mars','trafficSevere');
  const assist=planRoutes(request('neptune')).plans.find(plan=>plan.mode==='assistRoute');
  const hazard=planRoutes(request('sgr-a')).conventional;
  const cross=quote('m31'),gate=cross.legs.findIndex(leg=>leg.gateId);
  const hold=mars.legs.findIndex(leg=>leg.delayMinutes>0);
  const entry=start(cross,gate),leg=cross.legs[gate],transit=leg.duration-leg.waiting;
  const pairs=[
    ['boarding',trackPlan(moon,0),'boarding'],
    ['launch',inPhase(moon,'launch')],
    ['orbit',inPhase(moon,'orbitSpeed')],
    ['escape',inPhase(moon,'escapeSpeed')],
    ['merge',inPhase(moon,'joinCorridor')],
    ['cruise',inPhase(moon,'cruise')],
    ['assist',inPhase(assist,'gravityAssist')],
    ['traffic',trackPlan(mars,start(mars,hold)+mars.legs[hold].delayMinutes*.4)],
    ['hazard',inPhase(hazard,'detour')],
    ['gate',trackPlan(cross,entry+leg.waiting*.5)],
    ['transit',trackPlan(cross,entry+leg.waiting+transit*.3)],
    ['exit',trackPlan(cross,entry+leg.waiting+transit*.91)],
    ['warp',inPhase(normal,'cruise')],
    ['arrival',inPhase(moon,'deceleration')],
    ['capture',inPhase(moon,'capture')],
  ];
  for(const [scene,track,status] of pairs)assert.equal(flightScene(track,status),scene);
});

test('physical speed, motion intensity and playback rate respond independently',()=>{
  const plan=quote('moon');
  const early=inPhase(plan,'launch',.13),late=inPhase(plan,'launch',.85);
  const airA=flightFeedback(early,'launch',service,1);
  const airB=flightFeedback(late,'launch',service,1);
  assert.ok(airA.kmPerSecond<airB.kmPerSecond && airA.intensity<airB.intensity);
  const fast=flightFeedback(late,'launch',service,1000);
  assert.equal(fast.kmPerSecond,airB.kmPerSecond);
  assert.equal(fast.intensity,airB.intensity);
  assert.ok(fast.playbackScale>airB.playbackScale && airB.streaks<.20);
  const braking=flightFeedback(inPhase(plan,'deceleration',.60),'arrival',service,10);
  assert.ok(braking.acceleration<0 && braking.streaks<.2);
  assert.equal(flightFeedback(late,'hazard',service,1000,'paused').intensity,0);
});

test('departure and arrival terrain share the flight origin and route heading',()=>{
  const port=getPort('mars-main');
  const plan=quote('mars'),early=inPhase(plan,'launch',.30),arrival=inPhase(plan,'approach',.50);
  assert.ok(distance(early.position,from.position)<distance(arrival.position,from.position));
  assert.ok(distance(early.position,port.position)>distance(arrival.position,port.position));
  const a=flightHeading(plan,inPhase(plan,'orbitalInsertion',.20));
  const b=flightHeading(plan,inPhase(plan,'orbitalRaise',.77));
  assert.ok(distance(a,b)>.1 && Math.abs(norm(a)-1)<1e-12);
  const detour=planRoutes(request('sgr-a')).conventional,track=inPhase(detour,'detour',.64);
  for(const zone of detour.zones){
    assert.ok(pathClearance(zone.center,legPath(track.leg))>zone.radius);
    assert.ok(distance(zone.center,track.position)>zone.radius);
  }
});

test('gate tunnel progress stays at the physical entry, then moves once to the exit',()=>{
  const plan=quote('m31'),i=plan.legs.findLastIndex(leg=>leg.gateId);
  const leg=plan.legs[i],at=start(plan,i),transit=leg.duration-leg.waiting;
  const queued=trackPlan(plan,at+leg.waiting*.5);
  const early=trackPlan(plan,at+leg.waiting+transit*.20),later=trackPlan(plan,at+leg.waiting+transit*.63);
  const exit=trackPlan(plan,at+leg.waiting+transit*.92);
  assert.equal(queued.jumpProgress,0);
  assert.deepEqual(early.position,leg.from);
  assert.deepEqual(later.position,leg.from);
  assert.ok(later.jumpProgress>early.jumpProgress);
  assert.equal(flightRate(later).lyPerMinute,0);
  assert.equal(exit.jumpProgress,1);
  assert.deepEqual(exit.position,leg.to);
  assert.equal(exit.jumps,early.jumps+1);
  assert.notDeepEqual(flightGalaxy(early.position,from,getPort('m31-main')),flightGalaxy(exit.position,from,getPort('m31-main')));
  assert.equal(plan.legs.filter(item=>item.gateId).length,plan.fare.tolls.length);
});

test('congestion delays the plan, slows fleet traffic and leaves a stationary hold without movement',()=>{
  const normal=quote('mars'),heavy=quote('mars','trafficSevere');
  assert.ok(heavy.minutes>normal.minutes);
  const i=heavy.legs.findIndex(leg=>leg.delayMinutes>0),leg=heavy.legs[i];
  const t=trackPlan(heavy,start(heavy,i)+leg.delayMinutes*.5);
  assert.equal(flightRate(t).kmPerSecond,0);
  const clear={...leg,condition:'smooth',delayMinutes:0};
  const elapsed=leg.duration*.25;
  assert.ok(fleetPosition(leg,elapsed,2,5)-fleetPosition(leg,0,2,5)
    < fleetPosition(clear,elapsed,2,5)-fleetPosition(clear,0,2,5));
});
