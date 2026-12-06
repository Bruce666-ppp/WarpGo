import { useSyncExternalStore } from 'react';
import { DEFAULT_PORT } from './data/catalog.ts';
import { DEFAULT_IMMERSION, type Immersion } from './data/immersion.ts';
import { ECONOMY, SERVICES } from './data/economy.ts';
import { dispatch } from './engines/dispatch.ts';
import { advanceTrip, liveIncident, replanTrip, simulateSpeed } from './engines/simulation.ts';
import type { Favorite, Language, Plan, Port, Quality, Service, Speed, Traffic, Transaction, Trip } from './types.ts';

const KEY = 'warpgo-v1';
export interface Data {
  version: 1;
  lang: Language;
  languageChosen: boolean;
  port: Port;
  nickname: string;
  home?: string;
  quality: Quality;
  speed: Speed;
  sound: boolean;
  liveIncidents?: boolean;
  immersion?: Immersion;
  ledger: Transaction[];
  couponAvailable: boolean;
  trips: Trip[];
  activeId: string | null;
  favorites: Favorite[];
  recents: string[];
  traffic: Traffic;
}

export function freshData(now = Date.now()): Data {
  return {
    version:1,lang:'zh-Hant',languageChosen:false,port:DEFAULT_PORT,nickname:'',quality:'auto',sound:false,speed:100,
    ledger:[{id:'welcome',type:'grant',cents:ECONOMY.initialCents,at:now}],couponAvailable:true,
    trips:[],activeId:null,favorites:[],recents:[],traffic:{event:'normal'},
  };
}
function readData() {
  try {
    const value = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null') as Data | null;
    if (value?.version === 1 && Array.isArray(value.trips) && Array.isArray(value.ledger) && value.port?.id) return value;
  } catch { /* Safari private storage and unavailable storage use the in-memory store. */ }
  return null;
}
let available = true;
let active = readData() ?? freshData();
const listeners = new Set<() => void>();
export const getData = () => active;
export const hasStorage = () => available;
export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {listeners.delete(listener);};
};
function publish(state: Data) {
  active = state;
  for (const listener of listeners) listener();
}
if (typeof window !== 'undefined') window.addEventListener('storage', event => {
  if (event.key === KEY) publish(readData() ?? freshData());
});
export function useData() { return useSyncExternalStore(subscribe,getData); }

type StateChange = (current: Data) => Data;
async function change(mutate: StateChange) {
  const commit = () => {
    const stored = available ? readData() : null;
    const input = stored ?? active;
    const result = mutate(input);
    if (result === input) return;
    try { globalThis.localStorage.setItem(KEY,JSON.stringify(result)); }
    catch {available = false;}
    publish(result);
  };
  if (globalThis.navigator?.locks) await navigator.locks.request(KEY,commit);
  else commit();
}

export const isHeld = (trip: Trip) => !['completed','paid','cancelled'].includes(trip.status);
export function balances(data: Data) {
  const total = data.ledger.reduce((sum,item) => sum + item.cents,0);
  const held = data.trips.filter(isHeld).reduce((sum,trip) => sum + trip.quote.fare.total,0);
  return { total, held, spendable:total - held };
}
const tripOf = (data: Data) => data.trips.find(trip => trip.id === data.activeId);
const replaceTrip = (state: Data, trip: Trip) => ({...state,trips:state.trips.map(old => old.id === trip.id ? trip : old)});
export const selectActive = tripOf;

export type StoreIssue = 'activeExists' | 'insufficient' | 'invalidAmount' | 'invalidTime' | 'unavailable' | 'quoteChanged' | null;
export async function book(input: {from: Port; to: Port; service: Service; passengers: number; plan: Plan;
  scheduledAt?: number; coupon: boolean; traffic?: Traffic}): Promise<StoreIssue> {
  let result: StoreIssue = null;
  await change(state => {
    const now = Date.now();
    const ongoing = tripOf(state);
    if (!input.scheduledAt && ongoing && isHeld(ongoing)) {result = 'activeExists';return state;}
    if (input.scheduledAt !== undefined && input.scheduledAt <= now) {result = 'invalidTime';return state;}
    if (balances(state).spendable < input.plan.fare.total) {result = 'insufficient';return state;}
    if ((input.coupon && !state.couponAvailable)
      || (input.traffic && (input.traffic.event !== state.traffic.event || input.traffic.gateId !== state.traffic.gateId))) {
      result = 'quoteChanged';
      return state;
    }
    const id = 'WG-' + crypto.randomUUID().slice(0,8).toUpperCase();
    const trip: Trip = {
      id, from:input.from, to:input.to, service:input.service, passengers:input.passengers, plan:input.plan, quote:input.plan,
      status:input.scheduledAt ? 'scheduled' : 'matching', createdAt:now, stageAt:now, scheduledAt:input.scheduledAt,
      match:input.scheduledAt ? null : dispatch(input.from,input.service,input.passengers,input.plan,state.traffic,id),
      speed:state.speed, minute:0, prefix:[], elapsed:0, notices:input.plan.rejected ? ['riskAvoided'] : [],
      couponUsed:input.coupon,
    };
    return {...state,trips:[trip,...state.trips],activeId:input.scheduledAt ? state.activeId : trip.id,
      couponAvailable:input.coupon ? false : state.couponAvailable};
  });
  return result;
}

export function tick(now = Date.now()) {
  const activeTrip = tripOf(active);
  const preflight = activeTrip && ['matching','approaching','traveling'].includes(activeTrip.status)
    ? advanceTrip(activeTrip,now,active.traffic) : undefined;
  const due = (!activeTrip || !isHeld(activeTrip)) && active.trips.some(trip => trip.status === 'scheduled' && trip.scheduledAt! <= now);
  const incident = active.liveIncidents && activeTrip && liveIncident(activeTrip,active.traffic,now);
  if (!incident && !due && (!preflight || preflight === activeTrip)) return;
  void change(state => {
    const trip = tripOf(state);
    if (trip && isHeld(trip)) {
      const advanced = advanceTrip(trip,now,state.traffic);
      const event=state.liveIncidents?liveIncident(advanced,state.traffic,now):null;
      const next=event?replanTrip(advanced,event,now):advanced;
      if (next === trip) return state;
      const updated = replaceTrip(state,next);
      return {...updated,traffic:event??state.traffic,port:next.status === 'arrived' ? next.to : state.port,
        couponAvailable: next.status === 'cancelled' && next.couponUsed ? true : state.couponAvailable };
    }
    const due = state.trips.filter(t => t.status === 'scheduled' && t.scheduledAt! <= now)
      .sort((a,b) => a.scheduledAt! - b.scheduledAt!)[0];
    if (!due) return state;
    const next = advanceTrip(due,now,state.traffic);
    return {...replaceTrip(state,next),activeId:next.id,
      couponAvailable: next.status === 'cancelled' && next.couponUsed ? true : state.couponAvailable};
  });
}

export async function topUp(amount: number, id: string = crypto.randomUUID(), signal?: AbortSignal): Promise<StoreIssue> {
  let result: StoreIssue = null;
  await change(state => {
    if (signal?.aborted) return state;
    const existing = state.ledger.find(item => item.id === id);
    if (existing) {
      if (existing.type !== 'topup' || existing.cents !== amount) result = 'invalidAmount';
      return state;
    }
    if (!Number.isSafeInteger(amount) || amount <= 0 || balances(state).total + amount > ECONOMY.maxCents) {
      result = 'invalidAmount';
      return state;
    }
    return {...state,ledger:[{id,type:'topup',cents:amount,at:Date.now()},...state.ledger]};
  });
  return result;
}

export const setImmersion = (settings: Partial<Immersion>) =>
  change(state=>({...state,immersion:{...DEFAULT_IMMERSION,...state.immersion,...settings}}));

export const setPreferences = (settings: Partial<Pick<Data,'lang'|'languageChosen'|'nickname'|'home'|'quality'|'speed'|'sound'|'liveIncidents'>>) =>
  change(state => {
    const trip = tripOf(state);
    const changed = settings.speed && trip ? replaceTrip(state,simulateSpeed(trip,settings.speed,Date.now())) : state;
    return {...changed,...settings};
  });
export const setPort = (port: Port) => change(state => ({...state,port}));
export const addRecent = (bodyId: string) => change(state => ({...state,recents:[bodyId,...state.recents.filter(id => id !== bodyId)].slice(0,8)}));
export const saveFavorite = (favorite: Favorite) => change(state => ({
  ...state,favorites:[favorite,...state.favorites.filter(old => old.id !== favorite.id &&
    (!favorite.category || favorite.category === 'custom' || old.category !== favorite.category))],
}));
export const removeFavorite = (id: string) => change(state => ({...state,favorites:state.favorites.filter(f => f.id !== id)}));
export const resetSimulation = () => change(() => freshData());
export const board = (id: string) => change(state => {
  const trip = state.trips.find(t => t.id === id);
  return trip?.status === 'boarding' ? replaceTrip(state,{...trip,status:'traveling',stageAt:Date.now()}) : state;
});
export const quickComplete = (id: string) => change(state => {
  const trip = state.trips.find(t => t.id === id);
  if (trip?.status !== 'traveling') return state;
  const now = Date.now();
  const next = advanceTrip({...trip,minute:trip.plan.minutes,stageAt:now},now,state.traffic);
  return {...replaceTrip(state,next),port:next.to};
});
export const cancelTrip = (id: string) => change(state => {
  const trip = state.trips.find(t => t.id === id);
  if (!trip || !['scheduled','matching','approaching','boarding','paused'].includes(trip.status)) return state;
  return {...replaceTrip(state,{...trip,status:'cancelled',cancelReason:'user',stageAt:Date.now()}),
    couponAvailable:trip.couponUsed ? true : state.couponAvailable};
});
export async function payTrip(id: string): Promise<StoreIssue> {
  let result: StoreIssue = null;
  await change(state => {
    const trip = state.trips.find(t => t.id === id);
    if (trip?.status !== 'arrived' || state.ledger.some(item => item.id === 'pay/' + id)) return state;
    if (balances(state).total < trip.quote.fare.total) {result = 'insufficient';return state;}
    const now = Date.now();
    const paid = replaceTrip(state,{...trip,status:'paid',paidAt:now,stageAt:now});
    return {...paid,port:trip.to,ledger:[
      {id:'pay/' + id,type:'payment',cents:-trip.quote.fare.total,at:now,tripId:id},...paid.ledger,
    ]};
  });
  return result;
}
export const rateTrip = (id: string, rating?: number) => change(state => {
  const trip = state.trips.find(t => t.id === id);
  if (!trip || !['paid','completed'].includes(trip.status)) return state;
  return replaceTrip(state,{...trip,status:'completed',rating:rating ? Math.min(5,Math.max(1,rating)) : trip.rating});
});
export const setTraffic = (traffic: Traffic) => change(state => {
  if (traffic.event === state.traffic.event && traffic.gateId === state.traffic.gateId) return state;
  const trip = tripOf(state);
  const next = trip ? replanTrip(advanceTrip(trip,Date.now(),state.traffic),traffic,Date.now()) : null;
  return {...(next ? replaceTrip(state,next) : state),traffic,port:next?.status === 'arrived' ? next.to : state.port,
    couponAvailable:next?.status==='cancelled'&&next.couponUsed?true:state.couponAvailable};
});
export const clampPassengers = (service: Service, passengers: number) => Math.max(1,Math.min(SERVICES[service].seats,passengers));
