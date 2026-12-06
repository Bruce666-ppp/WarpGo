import { useState } from 'react';
import { CalendarDays,ChevronRight,Clock3,MapPin,Play,ReceiptText,RefreshCw,Ship,Ticket } from 'lucide-react';
import { replayPlan } from '../engines/simulation.ts';
import { useI18n } from '../i18n.ts';
import type { Trip } from '../types.ts';
import { RouteValues } from './Billing.tsx';
import { Chip,Dialog,Values } from './common.tsx';

const tabs=['allTrips','ongoingTrips','pastTrips','cancelledTrips','reservedTrips'] as const;
function paymentKey(trip:Trip) {
  return trip.paidAt ? 'paidLabel' : trip.status==='arrived'?'unpaidLabel':trip.status==='cancelled'?'noPayment':'heldLabel';
}

export function OrdersPage({trips,open,onRide}: {trips:Trip[];open:(trip:Trip)=>void;onRide:()=>void}) {
  const {t,date,names,money} = useI18n();
  const [tab,setTab] = useState<typeof tabs[number]>('allTrips');
  const list=trips.filter(trip=>tab==='allTrips' || (tab==='reservedTrips'&&trip.status==='scheduled') ||
    (tab==='cancelledTrips'&&trip.status==='cancelled') || (tab==='pastTrips'&&!!trip.paidAt) ||
    (tab==='ongoingTrips'&&!['scheduled','cancelled','paid','completed'].includes(trip.status)));
  return <section className="utility-page orders-page">
    <header className="utility-heading"><span className="utility-icon"><ReceiptText size={22}/></span><h1>{t('orderCenter')}</h1><p>{t('orderIntro')}</p></header>
    <div className="chip-row order-filter">{tabs.map(key=><Chip key={key} selected={tab===key} onClick={()=>setTab(key)}>{t(key)}</Chip>)}</div>
    {!list.length ? <div className="empty-page paper-card">
      <Ticket size={30}/><h2>{t('emptyTrips')}</h2><p>{t('emptyTripsHint')}</p><button type="button" className="primary-button" onClick={onRide}>{t('startRide')}</button>
    </div> : <div className="order-list">{list.map(trip=><button type="button" key={trip.id} className="order-item" onClick={()=>open(trip)}>
      <span className="order-icon">{trip.status==='scheduled'?<CalendarDays size={22}/>:<Ship size={22}/>}</span>
      <span className="order-text"><small>{trip.id} · {date(trip.scheduledAt??trip.createdAt)}</small><strong>{names(trip.to.names)}</strong><small>{names(trip.from.names)} · {t(trip.service)}</small></span>
      <span className="order-price"><span className={'status-tag '+(trip.status==='cancelled'?'status-cancelled':'')}>{t(trip.status)}</span>
        <b>{money(trip.quote.fare.total,true)}</b><small>{t(paymentKey(trip))}</small></span><ChevronRight size={18}/>
    </button>)}</div>}
  </section>;
}
export function OrderDialog({trip,close,replay,bill,resume,rebook,onCancel,onRate}: {
  trip:Trip;close:()=>void;replay:()=>void;bill:()=>void;resume:()=>void;rebook:()=>void;onCancel:()=>void;onRate:()=>void;
}) {
  const {t,n,names,date,duration,money} = useI18n();
  return <Dialog title={t('tripDetail')} close={close}><div className="dialog-stack">
    <div className="ticket-header"><span>{trip.id} · {t(trip.status)}</span><strong>{names(trip.to.names)}</strong></div>
    <Values rows={[
      [t('pickup'),names(trip.from.names)],[t('dropoff'),names(trip.to.names)],
      [t('bookingTime'),date(trip.createdAt)],[t('shipClass'),t(trip.service)],
      ...(trip.scheduledAt?[[t('scheduled'),date(trip.scheduledAt)] as [string,string]]:[]),
      ...(trip.arrivalMinutes?[[t('actualTime'),duration(trip.arrivalMinutes)] as [string,string]]:[]),
      ...(trip.match?[[t('captain'),names(trip.match.captain.name)],[t('registration'),trip.match.ship.registration]] as [string,string][]:[]),
      [t(paymentKey(trip)),money(trip.quote.fare.total,true)],[t('rate'),trip.rating?'★ '+n(trip.rating):t('notSet')],
    ]}/>
    <RouteValues plan={replayPlan(trip)}/>
    <div className="order-actions">
      {!!trip.paidAt&&<button type="button" className="secondary-button" onClick={replay}><Play size={16}/>{t('replay')}</button>}
      <button type="button" className="secondary-button" onClick={bill}><ReceiptText size={16}/>{t('receipt')}</button>
      {trip.paidAt&&!trip.rating&&<button type="button" className="secondary-button" onClick={onRate}>{t('rate')}</button>}
      {['scheduled','matching','approaching','boarding','paused'].includes(trip.status)&&<button type="button" className="secondary-button" onClick={onCancel}>{t('cancelTrip')}</button>}
      {!['scheduled','paid','completed','cancelled'].includes(trip.status)&&<button type="button" className="primary-button" onClick={resume}>{t('openTrip')}</button>}
      {['paid','completed','cancelled'].includes(trip.status)&&<button type="button" className="primary-button" onClick={rebook}><RefreshCw size={16}/>{t('rebook')}</button>}
    </div>
  </div></Dialog>;
}
