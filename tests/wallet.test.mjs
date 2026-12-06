import assert from 'node:assert/strict';
import test from 'node:test';
import { getPort } from '../src/data/catalog.ts';
import { planRoutes } from '../src/engines/routing.ts';

const db=new Map();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v)}});
const api=await import('../src/store.ts');
const from=getPort('earth-main'),to=getPort('mars-main');
const request={from,to,service:'express',passengers:1,time:Date.now(),traffic:{event:'normal'}};
const plan=planRoutes(request).plans[0];

test('book, reserve, cancel and release the wallet hold',async()=>{
  await api.resetSimulation();
  const baseline=api.balances(api.getData()).total;
  assert.equal(await api.book({...request,plan,scheduledAt:Date.now()+5_000,coupon:false}),null);
  const reservation=api.getData().trips[0];
  assert.equal(reservation.status,'scheduled');
  assert.equal(api.balances(api.getData()).held,plan.fare.total);
  await api.cancelTrip(reservation.id);
  assert.equal(api.balances(api.getData()).spendable,baseline);
  assert.equal(api.getData().trips[0].status,'cancelled');
  assert.equal(api.getData().ledger.some(row=>row.type==='payment'),false);
});
test('a due reservation advances on reopen and can be boarded',async()=>{
  await api.resetSimulation();
  const start=Date.now();
  await api.book({...request,plan,scheduledAt:start+50,coupon:false});
  api.tick(start+55);
  const id=api.getData().activeId;
  assert.equal(api.getData().trips[0].status,'matching');
  api.tick(start+10000);
  assert.equal(api.getData().trips[0].status,'boarding');
  await api.board(id);
  assert.equal(api.getData().trips[0].status,'traveling');
});
test('payment is atomic and idempotent across repeat clicks and reload',async()=>{
  await api.resetSimulation();
  const initial=api.balances(api.getData()).total;
  await api.book({...request,plan,coupon:false});
  const id=api.getData().activeId;
  api.tick(Date.now()+10000);
  assert.equal(api.getData().trips[0].status,'boarding');
  await api.board(id);
  await api.quickComplete(id);
  await Promise.all([api.payTrip(id),api.payTrip(id),api.payTrip(id)]);
  const recovered=JSON.parse(db.get('warpgo-v1'));
  assert.equal(recovered.ledger.filter(row=>row.type==='payment').length,1);
  assert.equal(api.balances(recovered).total,initial-plan.fare.total);
  assert.equal(api.balances(recovered).held,0);
  assert.equal(recovered.port.bodyId,'mars');
  assert.equal(recovered.trips[0].status,'paid');
  await api.rateTrip(id,5);
  assert.equal(api.getData().trips[0].rating,5);
});
test('wallet rejects an unaffordable cosmic order then accepts simulated top-up',async()=>{
  await api.resetSimulation();
  const far={...request,to:getPort('3c273-main')};
  const plan=planRoutes(far).plans[0];
  assert.equal(await api.book({...far,plan,coupon:false}),'insufficient');
  await api.topUp(plan.fare.total);
  assert.equal(await api.book({...far,plan,coupon:false}),null);
  assert.ok(api.balances(api.getData()).held>100_000_000_00);
  assert.equal(await api.topUp(9_000_000_000_000_000),'invalidAmount');
});

test('a top-up attempt adds one credit record, and an aborted attempt adds none',async()=>{
  await api.resetSimulation();
  const initial=api.balances(api.getData()).total;
  const amount=365_025,id='topup-test';
  const abandoned=new AbortController();
  abandoned.abort();
  await api.topUp(amount,'abandoned-topup',abandoned.signal);
  assert.equal(api.balances(api.getData()).total,initial);

  await Promise.all([api.topUp(amount,id),api.topUp(amount,id),api.topUp(amount,id)]);
  assert.equal(await api.topUp(amount+1,id),'invalidAmount');
  const recovered=JSON.parse(db.get('warpgo-v1'));
  const records=recovered.ledger.filter(row=>row.type==='topup');
  assert.equal(records.length,1);
  assert.deepEqual(records[0],{id,type:'topup',cents:amount,at:records[0].at});
  assert.equal(api.balances(recovered).total,initial+amount);
});
