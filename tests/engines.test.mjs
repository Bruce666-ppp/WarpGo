import assert from 'node:assert/strict';
import test from 'node:test';
import { getBody, getBodies, getPort, getPorts } from '../src/data/catalog.ts';
import { searchBodies } from '../src/engines/astronomy.ts';
import { dispatch, nearbyFleet } from '../src/engines/dispatch.ts';
import { LIGHT_SECONDS, distance, segmentDistance } from '../src/engines/geometry.ts';
import { GATES } from '../src/engines/network.ts';
import { demandMultiplier, parseCredits, quoteFare } from '../src/engines/pricing.ts';
import { planRoutes } from '../src/engines/routing.ts';
import { advanceTrip, replanTrip, trackPlan } from '../src/engines/simulation.ts';
import { makeI18n } from '../src/i18n.ts';

const fixture = (target, traffic={event:'normal'}, service='express') => ({
  from:getPort('earth-main'),to:getPort(target+'-main'),service,traffic,time:Date.UTC(2026,11,6,3),passengers:1,
});
const required=['earth','moon','mars','venus','jupiter','saturn','uranus','neptune','pluto','proxima','alpha','sirius',
  'barnard','trappist','k186','k452','vega','betelgeuse','polaris','m42','m1','sgr-a','lmc','smc','m31','m33','m87'];

test('catalogue supports all required destinations and multilingual aliases', () => {
  for (const id of required) assert.ok(getBody(id)?.availableSpaceports.length,id);
  assert.equal(searchBodies('半人马座').ids.includes('alpha'),true);
  assert.equal(searchBodies('Kepler-186f').ids[0],'k186');
  assert.equal(searchBodies('靜海太空港').ids[0],'moon');
  assert.equal(searchBodies('NGC 224').ids[0],'m31');
  assert.ok(getBodies().length>required.length);
  assert.equal(getPorts('laniakea').length,0);
  assert.equal(getBody('laniakea').isFictional,false);
  const first=searchBodies('',0,4),second=searchBodies('',1,4);
  assert.ok(first.more && second.more);
  assert.ok(first.ids.every(id=>!second.ids.includes(id)));
});
test('two geocentric ports allow direction reversal and same-port is rejected', () => {
  assert.equal(getPorts('earth').length,2);
  assert.equal(getPorts('jupiter')[0].kind,'orbital');
  assert.equal(getPorts('sgr-a')[0].kind,'observatory');
  const args=fixture('mars');
  assert.equal(planRoutes({...args,to:args.from}).reason,'samePort');
  const route=planRoutes({...args,from:getPort('earth-pacific')});
  assert.equal(route.plans.length,4);
  assert.deepEqual(route.plans[0].legs[0].from,getPort('earth-pacific').position);
});
test('short fare uses logarithm and no conventional distance charge', () => {
  const moon=planRoutes(fixture('moon')).plans[0];
  const mars=planRoutes(fixture('mars')).plans[0];
  const neptune=planRoutes(fixture('neptune')).plans[0];
  assert.ok(moon.referenceLy*LIGHT_SECONDS>1 && moon.referenceLy*LIGHT_SECONDS<1.5);
  assert.equal(moon.fare.base,Math.round((80+120*Math.log10(1+moon.conventionalLy*LIGHT_SECONDS))*100));
  assert.equal(moon.fare.conventional,0);
  assert.ok(moon.fare.total>10_000 && moon.fare.total<30_000);
  assert.ok(mars.fare.total>moon.fare.total && neptune.fare.total>mars.fare.total);
  assert.ok(moon.minutes>=7);
});
test('interstellar reference uses positional geometry', () => {
  const plan=planRoutes(fixture('proxima')).plans[0];
  assert.ok(Math.abs(plan.referenceLy-4.2465)<1e-9);
  assert.equal(plan.distanceType,'geometric');
  assert.ok(plan.conventionalLy>4 && plan.wormholeLy===0);
  assert.equal(plan.fare.conventional,Math.round(plan.conventionalLy*800));
});
test('route modes minimize their costs and truthfully identify overlap', () => {
  const {plans,conventional}=planRoutes(fixture('m31'));
  const budget=plans.find(plan=>plan.mode==='budget');
  const fast=plans.find(plan=>plan.mode==='fast');
  assert.equal(plans.length,4);
  assert.equal(budget.fare.total,Math.min(...plans.map(plan=>plan.fare.total)));
  assert.equal(fast.minutes,Math.min(...plans.map(plan=>plan.minutes)));
  assert.ok(conventional.noWormholes && conventional.minutes>fast.minutes && conventional.wormholeLy===0);
  const same=planRoutes(fixture('moon')).plans;
  assert.equal(same[1].coincidesWith,'smart');
});
test('3D hazard detection rejects a near plane hit and preserves clearance above it', () => {
  assert.equal(segmentDistance([0,0,0],[-2,.1,0],[2,.1,0]),.1);
  assert.ok(segmentDistance([0,0,0],[-2,.1,9],[2,.1,9])>9);
  assert.equal(segmentDistance([2,0,0],[0,0,0],[0,0,0]),2);
  const {plans,conventional}=planRoutes(fixture('sgr-a'));
  for (const plan of [...plans,conventional]) {
    assert.equal(plan.rejected.zoneId,'sgr-a');
    for (const leg of plan.legs.filter(leg=>!leg.gateId)) {
      for (const zone of plan.zones) assert.ok(segmentDistance(zone.center,leg.from,leg.to)>zone.radius,leg.id);
    }
  }
  assert.ok(conventional.detourLy>0 && conventional.detourMinutes>0);
  const result=planRoutes({...fixture('sgr-a'),origin:getBody('sgr-a').position});
  assert.equal(result.reason,'noSafeRoute');
});
test('wormholes connect measured spans between fictional gates and charge each toll', () => {
  assert.equal(new Set(GATES.map(gate=>gate.id)).size,GATES.length);
  const {plans}=planRoutes(fixture('m31'));
  const route=plans.find(plan=>plan.mode==='fast');
  const jumps=route.legs.filter(leg=>leg.gateId);
  assert.ok(jumps.length>=2);
  assert.equal(route.fare.tolls.length,jumps.length);
  assert.equal(route.fare.transport,Math.round(route.wormholeLy*300));
  for (let i=0;i<jumps.length;i++) {
    const leg=jumps[i],toll=route.fare.tolls[i];
    assert.equal(leg.distanceLy,0);
    assert.equal(leg.spanLy,distance(leg.from,leg.to));
    assert.equal(toll.total,Math.round(leg.fixedToll*100)+Math.round(leg.spanLy*150));
  }
});
test('large coordinates use the comoving distance and monetary amounts are integer cents', () => {
  const cosmic=getBody('3c273');
  assert.ok(cosmic.distanceFromEarthLy>2e9 && cosmic.distanceFromEarthLy>cosmic.lookbackLy);
  const {plans}=planRoutes(fixture('3c273'));
  assert.equal(plans[0].distanceType,'comoving');
  assert.ok(plans[0].fare.total>1e11);
  assert.ok(Number.isSafeInteger(plans[0].fare.total));
  assert.equal(parseCredits('12,492,343,066.05'),1_249_234_306_605);
  assert.equal(parseCredits('1e9'),null);
  assert.equal(parseCredits('12.123'),null);
  assert.equal(makeI18n('en').money(1_249_234_306_605,true),'✦12,492,343,066.05');
});
test('fare supports configurable multipliers, demand boundaries and a zero-floor discount', () => {
  const request=fixture('mars');
  const legs=planRoutes(request).plans[0].legs;
  const opts={...request,referenceLy:distance(request.from.position,request.to.position),legs,demand:1};
  const simple=quoteFare(opts), luxury=quoteFare({...opts,service:'luxury'});
  assert.ok(Math.abs(Math.round(simple.total*2.4)-luxury.total)<=1);
  assert.equal(quoteFare({...opts,discount:999_999_999}).total,0);
  assert.equal(demandMultiplier(0,100),.8);
  assert.equal(demandMultiplier(100,1),3);
  const calm=planRoutes(fixture('m31')).plans[0],rush=planRoutes(fixture('m31',{event:'rush'})).plans[0];
  assert.ok(rush.fare.demandFactor>calm.fare.demandFactor);
});
test('dispatch uses seat, tier, supply and search radius and has unique varied ships', () => {
  const input=fixture('m31');
  const plan=planRoutes(input).plans[0];
  const fleet=nearbyFleet(input.from,'qa',{event:'normal'});
  assert.equal(fleet.length,new Set(fleet.map(item=>item.ship.registration)).size);
  const rush=dispatch(input.from,'express',4,plan,{event:'rush'},'qa');
  assert.ok(rush.searchLy>=50 && rush.ship.capacity>=4);
  assert.equal(dispatch(input.from,'economy',5,plan,input.traffic,'qa'),null);
  const roster=new Set(Array.from({length:16},(_,i)=>dispatch(input.from,'express',1,plan,input.traffic,'ride-'+i).captain.id));
  assert.ok(roster.size>1);
});
function simulatedTrip(input,plan,overrides={}) {
  return {id:'WG-TEST',from:input.from,to:input.to,service:input.service,plan,quote:plan,
    status:'traveling',createdAt:0,stageAt:0,passengers:1,match:null,speed:1,minute:0,prefix:[],elapsed:0,notices:[],couponUsed:false,...overrides};
}
test('wormhole ship waits at entry and emerges at exit without crossing ordinary space', () => {
  const plan=planRoutes(fixture('m31')).plans.find(plan=>plan.mode==='fast');
  const index=plan.legs.findIndex(leg=>leg.gateId);
  const jump=plan.legs[index];
  const start=plan.boarding+plan.legs.slice(0,index).reduce((sum,leg)=>sum+leg.duration,0);
  assert.deepEqual(trackPlan(plan,start+jump.waiting-.01).position,jump.from);
  assert.deepEqual(trackPlan(plan,start+jump.waiting+.1).position,jump.from);
  assert.deepEqual(trackPlan(plan,start+jump.duration-.01).position,jump.to);
});
test('closing a planned jump reroutes from the current position without changing its fare', () => {
  const input=fixture('m31');
  const plan=planRoutes(input).plans.find(plan=>plan.mode==='fast');
  const gate=plan.legs.find(leg=>leg.gateId).gateId;
  const trip=simulatedTrip(input,plan);
  const next=replanTrip(trip,{event:'closure',gateId:gate},60_000);
  assert.equal(next.status,'traveling');
  assert.ok(next.plan.legs.every(leg=>leg.gateId!==gate));
  assert.equal(next.quote.fare.total,trip.quote.fare.total);
  assert.deepEqual(next.plan.legs[0].from,trackPlan(plan,1).position);
  assert.ok(next.notices.includes('platformFee'));
  assert.equal(advanceTrip(next,10_000_000,{event:'normal'}).status,'arrived');
});
test('a prohibited region pauses before boarding and resuming preserves the boarding step', () => {
  const input=fixture('sgr-a');
  const plan=planRoutes(input).plans[0];
  const trip=simulatedTrip(input,plan,{status:'boarding'});
  const empty={...trip,to:{...trip.to,position:getBody('sgr-a').position}};
  const blocked=replanTrip(empty,{event:'gravity'},1);
  assert.equal(blocked.status,'paused');
  assert.equal(blocked.pausedFrom,'boarding');
  const resumed=replanTrip({...blocked,to:trip.to},{event:'normal'},2);
  assert.equal(resumed.status,'boarding');
});
test('time multiplier completes playback without changing the quoted minutes', () => {
  const input=fixture('mars');
  const plan=planRoutes(input).plans[0];
  const trip=simulatedTrip(input,plan,{speed:1000});
  const end=advanceTrip(trip,Math.ceil(plan.minutes*60),input.traffic);
  assert.equal(end.status,'arrived');
  assert.equal(end.arrivalMinutes,plan.minutes);
  assert.equal(end.quote.minutes,plan.minutes);
});
