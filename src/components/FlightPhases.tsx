import { CircleDot, Timer } from 'lucide-react';
import { getBody } from '../data/catalog.ts';
import type { Track } from '../engines/simulation.ts';
import type { FlightPhase, GravityWell, Plan, RouteCondition } from '../types.ts';
import { useI18n, type Message } from '../i18n.ts';

export const conditionLabels: Record<RouteCondition,Message> = {
  smooth:'conditionSmooth',slow:'conditionSlow',congested:'conditionCongested',severe:'conditionSevere',
  closed:'conditionClosed',wormhole:'conditionWormhole',
};
const phaseNotes: Partial<Record<FlightPhase,Message>> = {
  launch:'phaseNoteLaunch',orbitalInsertion:'phaseNoteLaunch',orbitSpeed:'phaseNoteOrbit',orbitalRaise:'phaseNoteOrbit',
  escapeSpeed:'phaseNoteEscape',departGravity:'phaseNoteEscape',stellarDeparture:'phaseNoteStellar',
  joinCorridor:'phaseNoteCruise',approach:'phaseNoteArrival',deceleration:'phaseNoteArrival',capture:'phaseNoteArrival',docking:'phaseNoteArrival',
};

type PhaseItem = { phase: FlightPhase; minutes: number; note?: string; condition?: RouteCondition; gravity?: GravityWell };
function itinerary(plan: Plan) {
  const entries: PhaseItem[] = [];
  const push=(item:PhaseItem)=>{
    if(item.minutes<=0)return;
    const previous=entries.at(-1);
    if(previous && previous.phase===item.phase && previous.note===item.note && previous.condition===item.condition)previous.minutes+=item.minutes;
    else entries.push(item);
  };
  push({phase:'preflight',minutes:plan.boarding});
  for(const leg of plan.legs){
    if(leg.gateId){
      push({phase:'check',minutes:leg.waiting,note:leg.gateId,condition:'wormhole'});
      push({phase:'jumping',minutes:leg.duration-leg.waiting,note:leg.gateId,condition:'wormhole'});
      continue;
    }
    const delay=leg.delayMinutes??0;
    push({phase:'holdingLane',minutes:delay,note:leg.corridor,condition:leg.condition});
    push({phase:leg.motion?.phase??'cruise',minutes:leg.duration-leg.refuel-delay,
      note:leg.corridor,condition:leg.condition,gravity:leg.motion?.gravity});
    push({phase:'refuel',minutes:leg.refuel});
  }
  push({phase:'docking',minutes:plan.docking});
  return entries;
}

export function ConditionChip({condition}:{condition:RouteCondition}) {
  const {t}=useI18n();
  return <span className="condition-chip" data-condition={condition}><i aria-hidden="true"/>{t(conditionLabels[condition])}</span>;
}

export function TrafficSummary({plan}:{plan:Plan}) {
  const {t,duration}=useI18n();
  const condition=plan.legs.find(leg=>leg.condition && !['smooth','wormhole'].includes(leg.condition))?.condition;
  const delay=plan.legs.reduce((total,leg)=>total+(leg.delayMinutes??0),0);
  return condition ? <div className="route-condition-notice">
    <ConditionChip condition={condition}/>
    {delay>0&&<span data-testid="route-delay">{t('trafficWarning',{time:duration(delay,true)})}</span>}
  </div>:null;
}

export function CurrentPhase({track}:{track:Track}) {
  const {t,duration}=useI18n();
  const station=track.leg?.motion?.terminal && !track.leg.motion.gravity;
  const hint=station?'phaseNoteStation':phaseNotes[track.phase];
  return <section className="phase-current" data-flight-phase={track.phase} aria-label={t('phaseNow')}>
    <header><span className="phase-current-title"><CircleDot size={15}/>{t(track.phase)}</span>
      {track.condition && <ConditionChip condition={track.condition}/>}</header>
    {hint&&<p>{t(hint)}</p>}
    {!!track.waitMinutes && <p className="phase-wait"><Timer size={14}/>{t('remainingQueue',{time:duration(track.waitMinutes,true)})}</p>}
  </section>;
}

export function PhaseTimeline({plan,track}:{plan:Plan;track?:Track}) {
  const {t,n,duration,body}=useI18n();
  const list=itinerary(plan);
  if(!list.length)return null;
  const at=track?track.fraction*plan.minutes:-1;
  const gravity=plan.legs.find(leg=>leg.motion?.gravity && leg.motion.terminal==='departure')?.motion?.gravity;
  let cursor=0;
  return <details className="phase-timeline" data-testid="phase-timeline">
    <summary><span>{t('phaseTimeline')}</span><span>{n(list.length)}</span></summary>
    {gravity&&<div className="phase-reference">
      <strong>{t('physicsDetails')} · {body(getBody(gravity.bodyId))}</strong>
      <span>{t('orbitalReference')} {n(gravity.orbitKmS,2)} {t('kilometersPerSecond')}</span>
      <span>{t('escapeReference')} {n(gravity.escapeKmS,2)} {t('kilometersPerSecond')}</span>
    </div>}
    <ol>{list.map((item,index)=>{
      const start=cursor;
      cursor+=item.minutes;
      const current=at>=start && at<cursor;
      const past=at>=cursor;
      const showThreshold=item.phase==='orbitSpeed'||item.phase==='escapeSpeed';
      const value=item.phase==='orbitSpeed'?item.gravity?.orbitKmS:item.gravity?.escapeKmS;
      return <li key={index} data-route-phase={item.phase} data-condition={item.condition??'smooth'}
        aria-current={current?'step':undefined} className={current?'phase-selected':past?'phase-done':undefined}>
        <i aria-hidden="true"/><div><strong>{t(item.phase)}</strong>
          {(item.note || (showThreshold&&value!==undefined))&&<small>{item.note ?? n(value!,2)+' '+t('kilometersPerSecond')}</small>}</div>
        <small>{duration(item.minutes,true)}</small>
      </li>;
    })}</ol>
  </details>;
}
