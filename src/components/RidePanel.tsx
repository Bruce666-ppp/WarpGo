import { useState } from 'react';
import { ArrowDownUp, Bookmark, CalendarDays, Check, ChevronRight, CircleDot, Compass, Dot, Globe2, MapPin, Orbit, Radio, Route, Search, Shield, Ship, Sparkles, Wallet, Zap } from 'lucide-react';
import { getBody, getPorts, MILKY_WAY, SOL, SUGGESTED } from '../data/catalog.ts';
import { ECONOMY,SERVICES,SERVICE_IDS } from '../data/economy.ts';
import type { RouteResults } from '../engines/routing.ts';
import { useI18n } from '../i18n.ts';
import { type Data } from '../store.ts';
import type { Plan, Port, RouteMode, Service } from '../types.ts';
import { BodyArt } from './BodyArt.tsx';
import { PhaseTimeline, TrafficSummary } from './FlightPhases.tsx';
import { Chip,Dialog,ListButton,Notice } from './common.tsx';

export function SearchCard({pickup,to,onPickup,onDrop,swap}: {
  pickup:Port;to?:Port;onPickup:()=>void;onDrop:()=>void;swap:()=>void;
}) {
  const {t,names,body} = useI18n();
  return <div className="search-card">
    <span className="search-connector" aria-hidden="true" />
    <button className="journey-field" type="button" onClick={onPickup} aria-label={t('pickTitle')}>
      <span className="field-marker pickup-marker"><CircleDot size={17}/></span>
      <span className="journey-text"><small>{t('pickup')}</small><strong>{names(pickup.names)}</strong></span>
      <span className="journey-tertiary">{body(getBody(pickup.bodyId))}</span>
      {!to&&<ChevronRight className="field-chevron" size={15}/>}
    </button>
    <div className="journey-rule" />
    <button className="journey-field journey-drop" type="button" onClick={onDrop} aria-label={t('dropTitle')}>
      <span className="field-marker drop-marker"><MapPin size={17}/></span>
      <span className="journey-text"><small>{t('dropoff')}</small><strong className={!to?'drop-placeholder':''}>{to?names(to.names):t('searchPrompt')}</strong></span>
      {!to&&<Search className="field-chevron" size={17}/>}
    </button>
    {to&&<button type="button" className="swap-places" onClick={swap} aria-label={t('pickup')+' ↔ '+t('dropoff')} title={t('pickup')+' ↔ '+t('dropoff')}><ArrowDownUp size={16}/></button>}
  </div>;
}

const hint = {moon:'moonHint',mars:'marsHint',m31:'m31Hint'} as const;
export function HomeRide({data,reserve,pickup,search,quick,openCatalog,openTraffic,openFavorites}: {
  data:Data;reserve:boolean;pickup:()=>void;search:()=>void;quick:(port:Port)=>void;
  openCatalog:()=>void;openTraffic:()=>void;openFavorites:()=>void;
}) {
  const {t,names,body,dist} = useI18n();
  return <>
    <div className="ride-heading">
      <span className="place-context"><Globe2 size={15}/>{data.port.bodyId==='earth'
        ? names(MILKY_WAY)+' · '+names(SOL) : body(getBody(data.port.bodyId))}</span>
      <h1>{t(reserve?'startReserve':'where')}</h1>
      <p>{t(reserve?'reserveIntro':'tagline')}</p>
    </div>
    <SearchCard pickup={data.port} onPickup={pickup} onDrop={search} swap={()=>{}}/>
    <button className="primary-button large-action" type="button" onClick={search}>
      <Search size={19}/>{t(reserve?'dropTitle':'planRoute')}
    </button>

    <section className="popular-section">
      <div className="section-heading"><h2>{t('popular')}</h2><button type="button" className="text-button" onClick={openCatalog}>{t('allDest')}<ChevronRight size={15}/></button></div>
      <div className="destination-list">
        {SUGGESTED.map(id=>{
          const item=getBody(id)!;
          return <button type="button" className="destination-row" key={id} onClick={()=>quick(getPorts(id)[0])}>
            <span className="destination-art"><BodyArt id={id} size={52}/></span>
            <span className="destination-copy"><strong>{body(item)}</strong><small>{t(hint[id as keyof typeof hint])}</small></span>
            <span className="destination-distance">{dist(item.distanceFromEarthLy!)}</span><ChevronRight size={16} className="destination-chevron"/>
          </button>;
        })}
      </div>
    </section>

    <div className="ride-links">
      <button type="button" className="ride-utility" onClick={openFavorites}><Bookmark size={17}/><span>{t('favorites')}</span></button>
      {data.recents[0] && <button type="button" className="ride-utility recent-utility" onClick={search}><Compass size={17}/><span>{t('recent')}</span></button>}
    </div>
    <button type="button" className="traffic-card" onClick={openTraffic}>
      <span className={'traffic-card-icon '+(data.traffic.event==='normal'?'':'traffic-card-warning')}><Radio size={20}/></span>
      <span><strong>{t('travelNotice')}</strong><small>{t(data.traffic.event==='normal'?'normalMessage':data.traffic.event)}</small></span><ChevronRight size={17}/>
    </button>
  </>;
}

const icons = { smart: Sparkles, fast:Zap, budget:Wallet, safe:Shield, assistRoute:Orbit };
export function QuotePanel({pickup,to,searchPickup,searchDrop,swap,reserve,plan,results,mode,setMode,compare,setCompare,service,onChooseShip,
  passengers,onPassenger,includeCoupon,onCoupon,couponAvailable,priorityDocking,onPriorityDocking,
  amountAvailable,problem,onWallet,onDetails,onSubmit,busy,departure,setDeparture,back}: {
  pickup:Port;to:Port;searchPickup:()=>void;searchDrop:()=>void;swap:()=>void;reserve:boolean;plan?:Plan;results?:RouteResults;
  mode:RouteMode;setMode:(mode:RouteMode)=>void;compare:boolean;setCompare:(value:boolean)=>void;
  service:Service;onChooseShip:()=>void;passengers:number;onPassenger:(value:number)=>void;
  includeCoupon:boolean;onCoupon:(value:boolean)=>void;couponAvailable:boolean;amountAvailable:number;
  priorityDocking:boolean;onPriorityDocking:(value:boolean)=>void;
  problem?:string;onWallet:()=>void;onDetails:()=>void;onSubmit:()=>void;busy:boolean;departure:{date:string;time:string};
  setDeparture:(value:{date:string;time:string})=>void;back:()=>void;
}) {
  const {t,names,money,dist,duration} = useI18n();
  const insufficient = !!plan && plan.fare.total > amountAvailable;
  return <>
    <header className="panel-section-title">
      <button type="button" className="subtle-button" onClick={back}>{t('back')}</button>
      <h1>{t(reserve?'startReserve':'routes')}</h1>
    </header>
    <SearchCard pickup={pickup} to={to} onPickup={searchPickup} onDrop={searchDrop} swap={swap}/>
    {reserve && <div className="reservation-fields">
      <label>{t('reserveDate')}<input type="date" value={departure.date} onChange={event=>setDeparture({...departure,date:event.target.value})}/></label>
      <label>{t('reserveTime')}<input type="time" value={departure.time} onChange={event=>setDeparture({...departure,time:event.target.value})}/></label>
    </div>}
    <div className="ship-chooser">
      <button type="button" onClick={onChooseShip}><span className="ship-icon"><Ship size={20}/></span><span><small>{t('shipClass')}</small><strong>{t(service)}</strong></span><ChevronRight size={18}/></button>
      <label className="seat-control">{t('passengers')}
        <select value={passengers} onChange={event=>onPassenger(Number(event.target.value))}>
          {Array.from({length:SERVICES[service].seats},(_,i)=><option value={i+1} key={i+1}>{i+1}</option>)}
        </select>
      </label>
    </div>
    {!results && <div className="route-loading" role="status"><Orbit size={20}/>{t('routeLoading')}</div>}
    {results?.reason && <Notice>{t(results.reason)}</Notice>}
    {!!results?.plans.length && <fieldset className="route-options">
      <legend className="sr-only">{t('routes')}</legend>
      {results.plans.map(option=>{
        const Icon=icons[option.mode];
        const selected=mode===option.mode&&!compare;
        return <label className={'route-option '+(selected?'route-selected':'')} key={option.mode}>
          <input type="radio" name="route-option" value={option.mode} checked={selected} onChange={()=>{setCompare(false);setMode(option.mode);}}/>
          <span className="route-icon"><Icon size={16}/></span>
          <span><strong>{t(option.mode)}</strong><small>{option.coincidesWith?t('sharedRoute',{route:t(option.coincidesWith)}):duration(option.minutes)}</small></span>
          <b>{money(option.fare.total)}</b>
        </label>;
      })}
    </fieldset>}
    {results?.conventional && results.plans.some(route=>route.wormholeLy>0) && <label className="check-line">
      <input type="checkbox" checked={compare} onChange={event=>setCompare(event.target.checked)}/>{t('conventionalOnly')}
    </label>}
    {plan && <div className="quote-summary">
      <div><span>{t('reference')}</span><strong>{dist(plan.referenceLy)}</strong></div>
      <div><span>{t('duration')}</span><strong>{duration(plan.minutes)}</strong></div>
      {plan.wormholeLy>0 && <div><span>{t('gateLine')}</span><strong>{t('jumpCount',{n:plan.legs.filter(leg=>leg.gateId).length})}</strong></div>}
      {plan.rejected && <div className="quote-detour"><Shield size={15}/><span>{t('detourMore',{distance:dist(plan.detourLy),time:duration(plan.detourMinutes)})}</span></div>}
      <button type="button" className="text-button" onClick={onDetails}>{t('routeDetails')}<ChevronRight size={14}/></button>
    </div>}
    {plan && <><TrafficSummary plan={plan}/><PhaseTimeline plan={plan}/></>}
    {(plan || priorityDocking) && <label className="check-line" title={t('priorityDockingDetails')}>
      <input type="checkbox" checked={priorityDocking} onChange={event=>onPriorityDocking(event.target.checked)}/>
      {t('priorityDocking')} · {money(ECONOMY.priorityDockingCents,true)}
    </label>}
    {couponAvailable && plan && <label className="check-line">
      <input type="checkbox" checked={includeCoupon} onChange={event=>onCoupon(event.target.checked)}/>{t('applyCoupon')}
    </label>}
    {insufficient && <Notice>{t('insufficient')} <button className="text-button" type="button" onClick={onWallet}>{t('topUp')}</button></Notice>}
    {problem && <Notice>{problem}</Notice>}
    <div className="quote-checkout">
      {plan && <div><span>{t('estimate')}</span><strong>{money(plan.fare.total,true)}</strong></div>}
      <button type="button" className="primary-button" disabled={!plan||busy} onClick={insufficient?onWallet:onSubmit}>
        {t(insufficient?'topUp':reserve?'confirmReserve':'request')}
      </button>
    </div>
    <p className="muted compact">{t(reserve?'reserveLocal':'routeHelp')}</p>
  </>;
}

export function ShipPicker({service,select,close}: {service:Service;select:(service:Service)=>void;close:()=>void}) {
  const {t,n,names} = useI18n();
  return <Dialog title={t('selectShip')} close={close}><div className="dialog-stack ship-options">
    {SERVICE_IDS.map(id=><ListButton key={id} icon={<Ship size={21}/>} title={t(id)}
      sub={t((id+'Desc') as 'expressDesc')+' · '+t('seats',{n:SERVICES[id].seats})+' · '+n(SERVICES[id].factor,2)+'×'}
      end={id===service?<Check size={18}/>:undefined} onClick={()=>select(id)}/>)}
  </div></Dialog>;
}
