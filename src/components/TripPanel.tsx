import { useState } from 'react';
import { Check,ChevronRight,CircleCheck,Clock3,MapPin,Navigation,Orbit,Radio,ReceiptText,Ship,Star,Ticket,Wallet,Zap } from 'lucide-react';
import { getBody } from '../data/catalog.ts';
import { sharedSeats } from '../data/economy.ts';
import { dispatchDisplayEta,dispatchRadius,replayPlan,tripSpeedLabel,type Track } from '../engines/simulation.ts';
import { useI18n } from '../i18n.ts';
import { board,payTrip,quickComplete,rateTrip,setPreferences,type StoreIssue } from '../store.ts';
import type { Speed,Trip } from '../types.ts';
import { Dialog,Notice,Values } from './common.tsx';
import { CurrentPhase, PhaseTimeline, TrafficSummary } from './FlightPhases.tsx';

export function CaptainRow({trip,open}: {trip:Trip;open:()=>void}) {
  const {t,names,n} = useI18n();
  const match = trip.match;
  if (!match) return null;
  return <button className="captain-row" type="button" onClick={open}>
    <span className="captain-avatar">{match.captain.avatar}</span>
    <span><strong>{names(match.captain.name)}</strong><small>{t('captain')} · ★ {n(match.captain.rating,2)}</small></span>
    <span className={'plate plate-'+match.ship.plate}>{match.ship.registration}</span><ChevronRight size={16}/>
  </button>;
}
export function CaptainDetails({trip,close}: {trip:Trip;close:()=>void}) {
  const {t,body,names,n,dist,duration} = useI18n();
  const match = trip.match;
  if (!match) return null;
  const {captain,ship} = match;
  const home = getBody(captain.homeBodyId);
  return <Dialog title={t('captainProfile')} close={close}><div className="dialog-stack">
    <div className="body-detail-head"><span className="captain-avatar">{captain.avatar}</span><div><strong>{names(captain.name)}</strong><small>★ {n(captain.rating,2)} · {t(trip.service)}</small></div></div>
    <Values rows={[
      [t('registered'),body(home)],[t('homeSystem'),home?.parentSystem?names(home.parentSystem):t('unknown')],
      [t('rank'),t('tier',{n:ship.tier})],[t('captainRank'),t(captain.trips>=3500?'captainSenior':'captainCertified')],
      [t('experience'),t('years',{n:captain.experience})],[t('served'),n(captain.trips)],
      [t('reference'),dist(match.distanceLy)],[t('etaApproach'),duration(match.eta)],
    ]}/>
    <h3>{t('shipInfo')}</h3>
    <Values rows={[
      [t('registration'),<span key={ship.registration} className={'plate plate-'+ship.plate}>{ship.registration}</span>],
      [t('vehicleType'),names(ship.brand)+' '+ship.model],[t('color'),names(ship.color)],[t('built'),ship.year],
      [t('shipClass'),t(ship.service)],[t('passengers'),ship.capacity],[t('propulsion'),t(ship.propulsion==='warp'?'warpDrive':ship.propulsion)],
      [t('energyNow'),ship.energy+'%'],[t('gateAccess'),t('tier',{n:ship.tier})],
    ]}/>
  </div></Dialog>;
}

export function TripPanel({trip,now,track,onBill,onCaptain,onCancel,onTraffic,onClose,onWallet}: {
  trip:Trip;now:number;track?:Track;onBill:()=>void;onCaptain:()=>void;onCancel:()=>void;onTraffic:()=>void;onClose:()=>void;onWallet:()=>void;
}) {
  const {t,dist,duration,n,names,money} = useI18n();
  const [rating,setRating] = useState(0);
  const [issue,setIssue] = useState<StoreIssue>(null);
  const [paying,setPaying] = useState(false);
  const status=trip.status;
  const dispatching=status==='matching';
  const approaching=status==='approaching';
  const onBoard=status==='traveling'||status==='paused';
  const finished=['arrived','paid','completed'].includes(status);
  const operable=['matching','approaching','boarding','paused'].includes(status);
  const icon=dispatching?<Radio/>:onBoard?<Navigation/>:finished?<CircleCheck/>:<Ship/>;
  const recent = [...new Set(trip.notices)].filter(event=>event!=='normal').slice(-5);
  const inGalaxy = (track?.remainingLy??0) < 100_000 ? getBody(trip.to.bodyId)?.galaxy : undefined;
  const launchGalaxy = (track?.fraction??1) < .12 ? getBody(trip.from.bodyId)?.galaxy : undefined;
  const battery=trip.match?.ship.energy??80;
  const bookedEnergy=trip.quote.legs.reduce((sum,leg)=>sum+leg.energy,0);
  const usedEnergy=trip.prefix.reduce((sum,leg)=>sum+leg.energy,track?.energyUsed??0);
  const energyLeft=Math.max(0,battery-43*usedEnergy/Math.max(bookedEnergy,1));
  const speed=track?.speedKmS!==undefined ? n(status==='paused'?0:track.speedKmS,2)+' '+t('kilometersPerSecond')
    : track ? dist(status==='paused'?0:tripSpeedLabel(trip,track))+t('perMinute') : '—';
  return <div className="active-trip" data-order-status={status}>
    <div className="trip-heading">
      <div className={'trip-state-icon '+(status==='cancelled'?'state-neutral':'')}>{icon}</div>
      <span className="trip-id">{trip.id}</span><h1>{t(status)}</h1>
      <p>{dispatching?t(dispatchRadius(trip,now)>5?'findingExpanded':'findingText',{distance:dist(dispatchRadius(trip,now))}):
        approaching?t('pickupEta',{time:duration(dispatchDisplayEta(trip,now))}):status==='cancelled'&&trip.cancelReason==='unavailable'?t('unavailable'):
          status==='paused'?t('noSafeRoute'):status==='arrived'?t('safeArrival'):t(trip.service)}</p>
    </div>
    <div className="trip-stops">
      <div><CircleCheck size={16}/><span><small>{t('pickup')}</small><strong>{names(trip.from.names)}</strong></span></div>
      <div><MapPin size={16}/><span><small>{t('dropoff')}</small><strong>{names(trip.to.names)}</strong></span></div>
    </div>
    {trip.match && !dispatching && <CaptainRow trip={trip} open={onCaptain}/>}
    {trip.service==='shared' && !dispatching && <Values rows={[[t('shareRiders'),n(sharedSeats(trip.service,trip.passengers))]]}/>}
    {status==='boarding' && <button type="button" className="primary-button" onClick={()=>void board(trip.id)}>{t('board')}</button>}
    {onBoard && track && <>
      {status==='traveling'&&<CurrentPhase track={track}/>}
      <TrafficSummary plan={trip.plan}/>
      <div className="flight-metrics">
        <div><span>{t('remainingTime')}</span><strong>{duration(track.remainingMinutes)}</strong></div>
        <div><span>{t('remainingDistance')}</span><strong>{dist(track.remainingLy)}</strong></div>
        <div><span>{t('speedNow')}</span><strong>{speed}</strong></div>
        <div><span>{t('energyNow')}</span><strong>{n(energyLeft)}%</strong></div>
        {track.acceleration!==undefined&&<div><span>{t('accelerationNow')}</span><strong>{n(status==='paused'?0:track.acceleration,2)} {t('accelerationUnit')}</strong></div>}
        {track.gravityMs2!==undefined&&<div><span>{t('gravityNow')}</span><strong>{n(track.gravityMs2,2)} {t('accelerationUnit')}</strong></div>}
      </div>
      <progress className="flight-progress" aria-label={t('replaySeek')} value={track.fraction} max={1}/>
      <PhaseTimeline plan={trip.plan} track={track}/>
      <Values rows={[
        [t('jumps'),n(track.jumps)],[t('nextGate'),track.nextGate??'—'],
        [t('galaxyNow'),inGalaxy||launchGalaxy?names((inGalaxy??launchGalaxy)!):t('intergalactic')],
      ]}/>
      {status==='traveling' && <div className="simulation-actions">
        <label>{t('speedSetting')} <select aria-label={t('speedSetting')} value={trip.speed} onChange={e=>void setPreferences({speed:Number(e.target.value) as Speed})}>
          {[1,10,100,1000].map(speed=><option value={speed} key={speed}>{speed}×</option>)}
        </select></label>
        <button type="button" className="secondary-button" onClick={()=>void quickComplete(trip.id)}><Zap size={15}/>{t('finishFast')}</button>
      </div>}
      <button type="button" className="text-button" onClick={onTraffic}><Radio size={16}/>{t('travelNotice')}</button>
    </>}
    {recent.length>0 && <div className="trip-notices" aria-live="polite">
      {trip.rerouteDeltaMinutes!==undefined&&Math.abs(trip.rerouteDeltaMinutes)>.05&&
        <p data-testid="reroute-eta"><span/><span>{t(trip.rerouteDeltaMinutes>0?'longerEta':'shorterEta',{time:duration(Math.abs(trip.rerouteDeltaMinutes))})}</span></p>}
      {recent.map(notice=><p key={notice}><span/><span>{t(notice)}</span></p>)}
    </div>}
    <button type="button" className="receipt-link" onClick={onBill}><ReceiptText size={19}/><span>{t(status==='paid'||status==='completed'?'receipt':'lockedFare')}</span><b>{money(trip.quote.fare.total,true)}</b><ChevronRight size={14}/></button>
    {issue && <Notice>{t(issue)}{issue==='insufficient'&& <button type="button" className="text-button" onClick={onWallet}>{t('topUp')}</button>}</Notice>}
    {status==='arrived' && <button type="button" className="primary-button" disabled={paying} onClick={async()=>{
      setPaying(true);try{setIssue(await payTrip(trip.id));}finally{setPaying(false);}
    }}><Wallet size={18}/>{t('pay')}</button>}
    {status==='paid' && <div className="rating-card">
      <h2>{t('rate')}</h2><p>{t('rateHint')}</p>
      <div className="stars" role="group" aria-label={t('rate')}>
        {[1,2,3,4,5].map(star=><button key={star} type="button" aria-label={t('starLabel',{n:star})} aria-pressed={rating===star} onClick={()=>setRating(star)}>
          <Star size={26} fill={star<=rating?'currentColor':'none'}/>
        </button>)}
      </div>
      <button type="button" className="primary-button" disabled={!rating} onClick={()=>void rateTrip(trip.id,rating)}>{t('saveRating')}</button>
      <button type="button" className="text-button" onClick={()=>void rateTrip(trip.id)}>{t('skipRating')}</button>
    </div>}
    {operable && <button type="button" className="text-button cancel-action" onClick={onCancel}>{t('cancelTrip')}</button>}
    {['cancelled','completed'].includes(status)&&<button type="button" className="primary-button" onClick={onClose}>{t('backToRide')}</button>}
  </div>;
}
