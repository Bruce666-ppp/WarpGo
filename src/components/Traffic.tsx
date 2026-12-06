import { useState } from 'react';
import { CircleDot,Radio } from 'lucide-react';
import { EVENTS,getTrafficGates } from '../engines/network.ts';
import { useI18n } from '../i18n.ts';
import type { Traffic,TrafficEvent } from '../types.ts';
import { Dialog,Values } from './common.tsx';

const gateEvents=['closure','queue','unstable','maintenance','rush'];
export function TrafficDialog({traffic,nextGate,close,apply}: {traffic:Traffic;nextGate?:string;close:()=>void;apply:(value:Traffic)=>void}) {
  const {t} = useI18n();
  const [event,setEvent] = useState<TrafficEvent>(traffic.event);
  const [gateId,setGate] = useState(traffic.gateId??nextGate??'');
  const gates=getTrafficGates({event:'normal'});
  return <Dialog title={t('travelNotice')} close={close}>
    <form className="dialog-stack" onSubmit={e=>{e.preventDefault();apply({event,gateId:gateEvents.includes(event)?gateId||undefined:undefined});}}>
      <p className="muted">{t('trafficIntro')}</p>
      <label className="field-label">{t('event')}<select aria-label={t('event')} value={event} onChange={e=>setEvent(e.target.value as TrafficEvent)}>
        {EVENTS.map(key=><option value={key} key={key}>{t(key)}</option>)}
      </select></label>
      {gateEvents.includes(event)&&<label className="field-label">{t('gateAffected')}<select aria-label={t('gateAffected')} value={gateId} onChange={e=>setGate(e.target.value)}>
        <option value="">{t('allGates')}</option>{gates.map(gate=><option value={gate.id} key={gate.id}>{gate.id}</option>)}
      </select></label>}
      <button type="submit" className="primary-button"><Radio size={17}/>{t('applyEvent')}</button>
    </form>
  </Dialog>;
}

export function GateDialog({id,traffic,close}: {id:string;traffic:Traffic;close:()=>void}) {
  const {t,n,money,dist,duration} = useI18n();
  const gate=getTrafficGates(traffic).find(gate=>gate.id===id);
  return gate ? <Dialog title={gate.id} close={close}><div className="dialog-stack">
    <div className="body-detail-head"><span className="utility-icon"><CircleDot size={22}/></span><div><strong>{t('gate')}</strong><small>{t(gate.open?'gateOpen':'gateClosed')}</small></div></div>
    <Values rows={[
      [t('wormholeSpan'),dist(gate.spanLy)],[t('gateTimes'),duration(gate.wait)+' / '+duration(gate.transit)],
      [t('fixedFee'),money(gate.fixedFee*100)],[t('spanFee'),money(gate.perLyFee*100,true)+' / '+t('ly')],
      [t('gateStability'),n(gate.stable*100,1)+'%'],[t('gateAccess'),t('tier',{n:gate.maxShipTier})],
      [t('shipClass'),gate.supportedServices.map(service=>t(service)).join(' · ')],
    ]}/>
  </div></Dialog>:null;
}
