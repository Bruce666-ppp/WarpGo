import assert from 'node:assert/strict';
import test from 'node:test';
import {getPort} from '../src/data/catalog.ts';
import {distance,segmentDistance} from '../src/engines/geometry.ts';
import {liveIncident,replanTrip,trackPlan} from '../src/engines/simulation.ts';
import {planRoutes} from '../src/engines/routing.ts';
import {legPath,pathClearance,pathLength} from '../src/engines/trajectory.ts';
import {levelFor,modelFor} from '../src/map/model.ts';
import {chaseProjection,navigationModel} from '../src/map/navigation.ts';

const from=getPort('earth-main'), clear={event:'normal'};
const request=(target,traffic=clear,extras={})=>({from,to:getPort(target+'-main'),
  service:'express',traffic,time:Date.UTC(2026,11,6,2),...extras});
const route=(target,traffic=clear,extras={})=>planRoutes(request(target,traffic,extras)).plans[0];
const startsAt=(plan,index)=>plan.boarding+plan.legs.slice(0,index).reduce((sum,leg)=>sum+leg.duration,0);
const travelMinutes=leg=>leg.duration-leg.refuel-(leg.delayMinutes??0);
function flight(input,plan){
  return {id:'WG-TEST',from:input.from,to:input.to,service:input.service,plan,quote:plan,status:'traveling',
    createdAt:0,stageAt:0,passengers:1,match:null,speed:1,minute:0,prefix:[],elapsed:0,notices:[],couponUsed:false};
}

test('Moon ride follows gravity-dependent orbital and escape phases through capture and docking',()=>{
  const plan=route('moon');
  const phases=plan.legs.map(leg=>leg.motion?.phase);
  assert.deepEqual(phases.slice(0,6),['launch','orbitalInsertion','orbitSpeed','orbitalRaise','escapeSpeed','departGravity']);
  assert.deepEqual(phases.slice(-4),['approach','deceleration','capture','docking']);
  const earth=plan.legs[2].motion.gravity;
  const lunar=plan.legs.find(leg=>leg.motion?.phase==='capture').motion.gravity;
  assert.ok(earth.orbitKmS>7 && earth.orbitKmS<8);
  assert.ok(earth.escapeKmS>earth.orbitKmS);
  assert.ok(lunar.orbitKmS>1 && lunar.orbitKmS<2);
  for(const phase of ['orbitSpeed','escapeSpeed','deceleration','capture']) {
    const i=phases.indexOf(phase), leg=plan.legs[i], start=startsAt(plan,i);
    const mid=trackPlan(plan,start+leg.duration*.5);
    assert.equal(mid.phase,phase);
    assert.ok(mid.gravityMs2>0);
    if(phase==='deceleration'||phase==='capture')assert.ok(mid.acceleration<0);
    else assert.ok(mid.acceleration>0);
  }
  assert.equal(trackPlan(plan,plan.minutes).phase,'docking');
  assert.deepEqual(trackPlan(plan,plan.minutes).position,getPort('moon-main').position);
});

test('Mars flight position moves along the sampled route, and all leg geometry contributes to range and fare',()=>{
  const plan=route('mars');
  let total=0;
  for(let i=0;i<plan.legs.length;i++){
    const leg=plan.legs[i], points=legPath(leg);
    assert.equal(points[0],leg.from);
    assert.equal(points.at(-1),leg.to);
    if(i)assert.ok(distance(plan.legs[i-1].to,leg.from)<1e-15);
    assert.ok(Math.abs(leg.distanceLy-pathLength(points))<1e-12);
    total+=leg.distanceLy;
  }
  const index=plan.legs.findIndex(leg=>leg.motion?.phase==='cruise');
  const leg=plan.legs[index];
  const track=trackPlan(plan,startsAt(plan,index)+travelMinutes(leg)/2);
  assert.ok(segmentDistance(track.position,leg.from,leg.to)>distance(leg.from,leg.to)*.025);
  assert.ok(Math.abs(plan.conventionalLy-total)<1e-14);
  assert.ok(plan.conventionalLy>plan.referenceLy);
  assert.ok(plan.fare.energy>0);
});

test('Proxima route completes the solar escape burn before joining an interstellar corridor',()=>{
  const plan=route('proxima');
  const burn=plan.legs.findIndex(leg=>leg.motion?.phase==='stellarDeparture');
  const jump=plan.legs.findIndex(leg=>leg.motion?.phase==='joinCorridor');
  assert.ok(burn>0 && jump>burn);
  assert.equal(plan.legs[burn].motion.gravity.bodyId,'sun');
  assert.ok(plan.legs[burn].motion.toKmS>plan.legs[burn].motion.gravity.escapeKmS);
  assert.equal(plan.legs[jump].corridor,'IS-A');
  assert.ok(plan.fare.total>0 && plan.minutes>0);
});

test('a Jovian flyby is a selectable orbital route with a gravity-derived velocity profile',()=>{
  const result=planRoutes(request('neptune'));
  const plan=result.plans.find(option=>option.mode==='assistRoute');
  assert.ok(plan);
  const leg=plan.legs.find(item=>item.motion?.phase==='gravityAssist');
  assert.equal(leg.motion.gravity.bodyId,'jupiter');
  assert.ok(leg.motion.toKmS>leg.motion.fromKmS);
  assert.ok(leg.distanceLy>distance(leg.from,leg.to));
  assert.ok(plan.minutes>result.plans[0].minutes);
});

test('black-hole bypass checks every 3D flight segment, not only endpoints',()=>{
  const result=planRoutes(request('sgr-a'));
  const plan=result.conventional;
  assert.equal(plan.rejected.zoneId,'sgr-a');
  assert.ok(plan.detourLy>0);
  assert.ok(plan.legs.some(leg=>leg.motion?.phase==='detour'));
  for(const leg of plan.legs)for(const zone of plan.zones) {
    assert.ok(pathClearance(zone.center,legPath(leg))>zone.radius,leg.id+' crosses '+zone.id);
  }
});

test('a gate closure during departure keeps the in-progress maneuver and locks the original fare',()=>{
  const input=request('m31'), initial=planRoutes(input).plans.find(p=>p.mode==='fast');
  const index=initial.legs.findIndex(leg=>leg.motion?.phase==='orbitalInsertion');
  const minute=startsAt(initial,index)+initial.legs[index].duration*.45;
  const originalTrack=trackPlan(initial,minute);
  const gate=initial.legs.find(leg=>leg.gateId).gateId;
  const updated=replanTrip(flight(input,initial),{event:'closure',gateId:gate},minute*60_000);
  assert.equal(updated.status,'traveling');
  assert.equal(updated.quote.fare.total,initial.fare.total);
  assert.ok(updated.plan.legs.every(leg=>leg.gateId!==gate));
  assert.ok(updated.plan.branches.some(branch=>branch.corridor===gate && branch.condition==='closed'));
  const after=trackPlan(updated.plan,updated.minute);
  assert.ok(distance(originalTrack.position,after.position)<1e-15);
  assert.ok(updated.plan.legs.some(leg=>leg.motion?.phase==='escapeSpeed'));
  assert.ok(updated.notices.includes('platformFee'));
  assert.ok(Math.abs(updated.rerouteDeltaMinutes)>.01);
});

test('traffic changes travel time, energy, route color and access while the ship follows safe lanes',()=>{
  const baseline=route('mars');
  const heavy=route('mars',{event:'trafficSevere'});
  const closed=route('mars',{event:'corridorClosed'});
  const to=getPort('mars-main'), layers={lanes:true,gates:true,hazards:true,ships:true};
  assert.ok(heavy.minutes>baseline.minutes);
  assert.ok(heavy.fare.energy>baseline.fare.energy);
  assert.ok(heavy.legs.some(leg=>leg.delayMinutes>0 && ['congested','severe'].includes(leg.condition)));
  assert.ok(heavy.branches.some(branch=>branch.condition==='severe'));
  assert.ok(closed.legs.every(leg=>leg.corridor!=='SOL-A'));
  const heavyMap=modelFor(levelFor(from,to,heavy),from,to,heavy,layers);
  const closedMap=modelFor(levelFor(from,to,closed),from,to,closed,layers);
  assert.ok(heavyMap.lines.some(line=>['congested','severe'].includes(line.style)));
  assert.ok(closedMap.lines.some(line=>line.style==='closed'));
});

test('live traffic produces a corridor incident once and priority docking is reflected in the quote',()=>{
  const normal=route('mars');
  const priority=route('mars',clear,{priorityDocking:true});
  assert.equal(normal.docking-priority.docking,3);
  assert.ok(priority.fare.extras>0 && priority.fare.total>normal.fare.total);
  const index=normal.legs.findIndex(leg=>leg.motion?.phase==='cruise');
  const when=(startsAt(normal,index)+normal.legs[index].duration*.5)*60_000;
  const trip=flight(request('mars'),normal);
  assert.equal(liveIncident(trip,clear,0),null);
  assert.equal(liveIncident(trip,clear,when)?.event,'trafficCongestion');
  assert.equal(liveIncident({...trip,notices:['trafficCongestion']},clear,when),null);
});

test('the 3D chase view projects the same orbit paths into a perspective view',()=>{
  const plan=route('moon');
  const index=plan.legs.findIndex(leg=>leg.motion?.phase==='orbitalInsertion');
  const track=trackPlan(plan,startsAt(plan,index)+plan.legs[index].duration*.42);
  const model=navigationModel(plan,track);
  assert.deepEqual(model.locate(track.position),[0,0,0]);
  assert.ok(model.lines.filter(line=>line.style==='route').some(line=>line.points.length>2));
  const project=chaseProjection(390,310,1);
  const near=project([.25,.3,0]),far=project([.25,1.7,0]);
  assert.ok(far.x<near.x && far.y<near.y);
  assert.equal(project([0,-1.3,0]).clipped,true);
});
