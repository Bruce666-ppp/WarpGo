import type { ReactNode } from 'react';
import { useI18n } from '../i18n.ts';
import type { Fare,Plan,Trip } from '../types.ts';
import { Dialog,Values } from './common.tsx';
import { PhaseTimeline, TrafficSummary } from './FlightPhases.tsx';

export function FareRows({fare}: {fare:Fare}) {
  const {t,money,n} = useI18n();
  const line = (name:ReactNode,amount:number):[ReactNode,ReactNode]=>[name,money(amount,true)];
  return <div className="fare-rows">
    <Values rows={[
      line(t('baseFare'),fare.base),line(t('conventionalFare'),fare.conventional),line(t('transportFare'),fare.transport),
      ...fare.tolls.map(toll=>line(t('gateFee')+' · '+toll.id,toll.total)),
      ...fare.tolls.flatMap(toll=>[line('↳ '+t('fixedFee')+' · '+toll.id,toll.fixed),line('↳ '+t('spanFee')+' · '+toll.id,toll.variable)]),
      line(t('energyFare'),fare.energy),line(t('portFee'),fare.ports),line(t('extras'),fare.extras),
      line(t('shipAdjustment')+' ('+n(fare.shipFactor,2)+'×)',fare.shipAdjustment),
      line(t('demandAdjustment')+' ('+n(fare.demandFactor,2)+'×)',fare.demandAdjustment),line(t('discount'),-fare.discount),
    ]}/>
    <div className="fare-total"><span>{t('total')}</span><strong>{money(fare.total,true)}</strong></div>
  </div>;
}
export function RouteValues({plan}: {plan:Plan}) {
  const {t,n,dist,duration} = useI18n();
  return <Values rows={[
    [t('reference')+' · '+t(plan.distanceType),dist(plan.referenceLy)],
    [t('conventionalDistance'),dist(plan.conventionalLy)],[t('wormholeSpan'),dist(plan.wormholeLy)],
    [t('jumps'),n(plan.legs.filter(leg=>leg.gateId).length)],[t('stops'),n(plan.legs.filter(leg=>leg.refuel).length)],
    [t('duration'),duration(plan.minutes)],[t('risk'),n(plan.risk,3)],
    ...(plan.rejected ? [[t('detour'),t('detourMore',{distance:dist(plan.detourLy),time:duration(plan.detourMinutes)})] as [string,string]] : []),
  ]}/>;
}
export function Billing({plan,trip,close}: {plan:Plan;trip?:Trip;close:()=>void}) {
  const {t,names} = useI18n();
  return <Dialog title={t(trip?'receipt':'routeDetails')} close={close}>
    <div className="dialog-stack">
      {trip && <div className="ticket-header"><span>{trip.id}</span><strong>{names(trip.from.names)} · {names(trip.to.names)}</strong></div>}
      <RouteValues plan={plan}/>
      <TrafficSummary plan={plan}/>
      <PhaseTimeline plan={plan}/>
      {plan.rejected && <p className="muted compact">{t('hazardModel')}</p>}
      <h3>{t('fareBreakdown')}</h3><FareRows fare={trip?.quote.fare??plan.fare}/>
    </div>
  </Dialog>;
}
