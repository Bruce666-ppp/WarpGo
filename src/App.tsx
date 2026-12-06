import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ErrorInfo, type PointerEvent, type ReactNode } from 'react';
import { Bell, CalendarDays, ChevronDown, CircleHelp, Globe2, Languages, MapPin, Orbit, Pause, Play, ReceiptText, Ship, Star, UserRound } from 'lucide-react';
import { DEFAULT_PORT,getBody,PLANCK,solarEpoch } from './data/catalog.ts';
import { ECONOMY } from './data/economy.ts';
import { DEFAULT_IMMERSION } from './data/immersion.ts';
import { loadExtendedCatalog } from './engines/astronomy.ts';
import { computeRoutes } from './engines/compute.ts';
import { createFlightAudio } from './engines/flightAudio.ts';
import type { RouteResults } from './engines/routing.ts';
import { replayPlan,statusTrack,trackPlan } from './engines/simulation.ts';
import { I18n,makeI18n,useI18n } from './i18n.ts';
import { addRecent,balances,book,cancelTrip,clampPassengers,hasStorage,rateTrip,resetSimulation,saveFavorite,
  selectActive,setPort,setPreferences,setTraffic,tick,useData,type Data,type StoreIssue } from './store.ts';
import type { Favorite,Plan,Port,RouteMode,Service,Trip } from './types.ts';
import { AccountPage,FavoriteForm,LanguageDialog,SavedDialog,ShareDialog,WalletDialog } from './components/Account.tsx';
import { Billing } from './components/Billing.tsx';
import { Brand,Dialog,Notice,Values } from './components/common.tsx';
import { OrderDialog,OrdersPage } from './components/Orders.tsx';
import { Picker,type PickerProps } from './components/Picker.tsx';
import { HomeRide,QuotePanel,ShipPicker } from './components/RidePanel.tsx';
import { CaptainDetails,TripPanel } from './components/TripPanel.tsx';
import { GateDialog,TrafficDialog } from './components/Traffic.tsx';
import { flightFeedback,flightScene } from './map/flightState.ts';
import versionInfo from '../package.json' with {type:'json'};

const StarMap = lazy(()=>import('./components/StarMap.tsx').then(module=>({default:module.StarMap})));
const TABS = ['ride','reserve','trips','account'] as const;
type Tab = typeof TABS[number];
type DialogState =
  | {key:'picker';mode:PickerProps['mode'];bodyId?:string}
  | {key:'fare';plan:Plan;trip?:Trip}
  | {key:'captain'|'order'|'cancel'|'rating';id:string}
  | {key:'gate';id:string}
  | {key:'favoriteForm';item:{bodyId:string;portId?:string}}
  | {key:'wallet'|'language'|'traffic'|'ships'|'favorites'|'help'|'sources'|'about'|'reset'|'install'|'share'};
type InstallPrompt = Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};

const tabIcons={ride:Ship,reserve:CalendarDays,trips:ReceiptText,account:UserRound};
function currentTab():Tab {
  const hash=location.hash.slice(1);
  return TABS.includes(hash as Tab)?hash as Tab:'ride';
}
function defaultsDate() {
  const tomorrow=new Date(Date.now()+3_600_000);
  const p=(value:number)=>String(value).padStart(2,'0');
  return {date:tomorrow.getFullYear()+'-'+p(tomorrow.getMonth()+1)+'-'+p(tomorrow.getDate()),time:p(tomorrow.getHours())+':'+p(tomorrow.getMinutes())};
}
function Header({data,tab,go,wallet,language}: {data:Data;tab:Tab;go:(tab:Tab)=>void;wallet:()=>void;language:()=>void}) {
  const {t,money} = useI18n();
  const available=balances(data).spendable;
  return <>
    <header className="topbar">
      <Brand onClick={()=>go('ride')}/>
      <nav className="desktop-nav" aria-label={t('nav')}>{TABS.map(item=>{
        const Icon=tabIcons[item];
        return <a href={'#'+item} key={item} className={tab===item?'nav-active':''} aria-current={tab===item?'page':undefined}
          onClick={e=>{e.preventDefault();go(item);}}><Icon size={17}/>{t(item)}</a>;
      })}</nav>
      <div className="header-account">
        <button type="button" className="language-button" onClick={language} title={t('chooseLanguage')} aria-label={t('chooseLanguage')}>
          <Globe2 size={17}/>{!data.languageChosen&&<span>{data.lang==='en'?'EN':'繁中'}</span>}
        </button>
        <button type="button" className="wallet-button" onClick={wallet} aria-label={t('wallet')} title={t('balance')+' '+money(available,true)}>
          <span className="wallet-spark" aria-hidden="true">✦</span><strong>{money(available).slice(1).replace('✦','')}</strong><small>GCR</small>
        </button>
        <button type="button" className="avatar-button" aria-label={t('account')} title={t('account')} onClick={()=>go('account')}>
          {data.nickname?data.nickname.slice(0,1).toUpperCase():<UserRound size={18}/>}
        </button>
      </div>
    </header>
    <nav className="mobile-nav" aria-label={t('nav')}>{TABS.map(item=>{
      const Icon=tabIcons[item];
      return <a href={'#'+item} key={item} aria-current={tab===item?'page':undefined} className={tab===item?'nav-active':''}
        onClick={e=>{e.preventDefault();go(item);}}><Icon size={21}/><span>{t(item)}</span></a>;
    })}</nav>
  </>;
}

class ErrorBox extends Component<{children:ReactNode;fallback:(retry:()=>void)=>ReactNode},{failed:boolean;key:number}> {
  state={failed:false,key:0};
  static getDerivedStateFromError() {return {failed:true};}
  componentDidCatch(_error:unknown,_info:ErrorInfo) {}
  render() {
    if (this.state.failed) return this.props.fallback(()=>this.setState({failed:false,key:this.state.key+1}));
    return <div className="boundary-frame" key={this.state.key}>{this.props.children}</div>;
  }
}
function MapError({retry}: {retry:()=>void}) {
  const {t} = useI18n();
  return <div className="map-error"><Orbit size={32}/><strong>{t('mapFallback')}</strong><button type="button" className="secondary-button" onClick={retry}>{t('reloadMap')}</button></div>;
}

function ReplayControls({trip,minute,setMinute,playing,setPlaying,close}: {
  trip:Trip;minute:number;setMinute:(value:number)=>void;playing:boolean;setPlaying:(value:boolean)=>void;close:()=>void;
}) {
  const {t,names,duration,dist} = useI18n();
  const plan=useMemo(()=>replayPlan(trip),[trip]);
  return <>
    <div className="ride-heading"><span className="place-context"><Orbit size={17}/>{trip.id}</span><h1>{t('replay')}</h1><p>{names(trip.to.names)}</p></div>
    <div className="replay-card">
      <label className="sr-only" htmlFor="replay-progress">{t('replaySeek')}</label>
      <input id="replay-progress" type="range" min={0} max={plan.minutes} step=".01" value={minute} onChange={e=>setMinute(Number(e.target.value))}/>
      <div><span>{duration(minute)}</span><span>{duration(plan.minutes)}</span></div>
      <button type="button" className="primary-button" onClick={()=>{if(minute>=plan.minutes)setMinute(0);setPlaying(!playing);}}>
        {playing?<Pause size={17}/>:<Play size={17}/>} {t(playing?'pause':'play')}
      </button>
    </div>
    <Values rows={[[t('conventionalDistance'),dist(plan.conventionalLy)],[t('wormholeSpan'),dist(plan.wormholeLy)]]}/>
    <button type="button" className="secondary-button" onClick={close}>{t('backToRide')}</button>
  </>;
}

function WarpGo({data}: {data:Data}) {
  const {t,n,names,body,money} = useI18n();
  const [tab,setTab] = useState<Tab>(currentTab);
  const [destination,setDestination] = useState<Port>();
  const [dialog,setDialog] = useState<DialogState>();
  const [service,setService] = useState<Service>('express');
  const [passengers,setPassengers] = useState(1);
  const [mode,setMode] = useState<RouteMode>('smart');
  const [compare,setCompare] = useState(false);
  const [coupon,setCoupon] = useState(false);
  const [priorityDocking,setPriorityDocking] = useState(false);
  const [departure,setDeparture] = useState(defaultsDate);
  const [quote,setQuote] = useState<{key:string;results:RouteResults}>();
  const [busy,setBusy] = useState(false);
  const [issue,setIssue] = useState<StoreIssue>(null);
  const [toast,setToast] = useState('');
  const [now,setNow] = useState(Date.now);
  const [online,setOnline] = useState(navigator.onLine);
  const [mutedTrip,setMutedTrip] = useState<string>();
  const [replay,setReplay] = useState<{id:string;minute:number;playing:boolean}>();
  const [sheet,setSheet] = useState<number>();
  const [installPrompt,setInstallPrompt] = useState<InstallPrompt>();
  const [catalogRevision,setCatalogRevision] = useState(0);
  const active=selectActive(data);
  const playedTrip=replay?data.trips.find(trip=>trip.id===replay.id):undefined;
  const historicalPlan=useMemo(()=>playedTrip?replayPlan(playedTrip):undefined,[playedTrip]);
  const shownTrip=tab==='ride'&&!replay&&active?.id!==mutedTrip?active:undefined;
  const visibleMap=tab==='ride'||tab==='reserve';
  const immersion=useMemo(()=>({...DEFAULT_IMMERSION,...data.immersion}),[data.immersion]);
  const workingArea=useRef<HTMLElement>(null);
  const panel=useRef<HTMLElement>(null);
  const drag=useRef<{y:number;size:number;min:number;max:number;moved:boolean}|undefined>(undefined);
  const dialogTrip=dialog&&('id' in dialog)?data.trips.find(trip=>trip.id===dialog.id):undefined;

  useEffect(()=>{
    document.documentElement.lang=data.lang;
    document.title='WarpGo 躍行';
  },[data.lang]);
  useEffect(()=>{
    const update=()=>setTab(currentTab());
    const connection=()=>setOnline(navigator.onLine);
    const install=(event:Event)=>{event.preventDefault();setInstallPrompt(event as InstallPrompt);};
    const viewport=()=>{
      const visibleViewport=window.visualViewport;
      const height=visibleViewport?.height??window.innerHeight;
      const covered=Math.max(0,window.innerHeight-height-(visibleViewport?.offsetTop??0));
      document.documentElement.style.setProperty('--view-height',Math.round(height)+'px');
      document.documentElement.style.setProperty('--view-covered',Math.round(covered)+'px');
    };
    window.addEventListener('hashchange',update);
    window.addEventListener('online',connection);
    window.addEventListener('offline',connection);
    window.addEventListener('beforeinstallprompt',install);
    window.visualViewport?.addEventListener('resize',viewport);
    window.visualViewport?.addEventListener('scroll',viewport);
    viewport();void loadExtendedCatalog().then(setCatalogRevision);
    return ()=>{
      window.removeEventListener('hashchange',update);
      window.removeEventListener('online',connection);
      window.removeEventListener('offline',connection);
      window.removeEventListener('beforeinstallprompt',install);
      window.visualViewport?.removeEventListener('resize',viewport);
      window.visualViewport?.removeEventListener('scroll',viewport);
    };
  },[]);
  useEffect(()=>{
    const update=()=>{
      const time=Date.now();
      tick(time);
      if (!document.hidden && active && ['matching','approaching','traveling'].includes(active.status)) setNow(time);
    };
    update();
    const timer=setInterval(update,active?.status==='traveling'?230:370);
    document.addEventListener('visibilitychange',update);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',update);};
  },[active?.id,active?.status]);
  useEffect(()=>{
    if(!replay?.playing||!historicalPlan)return;
    const timer=setInterval(()=>setReplay(value=>{
      if(!value)return value;
      const next=Math.min(historicalPlan.minutes,value.minute+historicalPlan.minutes/135);
      return {...value,minute:next,playing:next<historicalPlan.minutes};
    }),120);
    return ()=>clearInterval(timer);
  },[replay?.id,replay?.playing,historicalPlan]);
  useEffect(()=>{
    if(!toast)return;
    const timer=setTimeout(()=>setToast(''),3100);
    return ()=>clearTimeout(timer);
  },[toast]);
  const beepContext=useRef<AudioContext|null>(null);
  const ambient=useRef<ReturnType<typeof createFlightAudio>|null>(null);
  const previousStatus=useRef(active?.status);
  useEffect(()=>{
    if(data.sound && active?.status!==previousStatus.current && ['boarding','arrived','paid'].includes(active?.status??'')) {
      try {
        const context=beepContext.current;
        if (context?.state==='running') {
          const tone=context.createOscillator(),gain=context.createGain();
          tone.type='sine';tone.frequency.value=660;
          gain.gain.setValueAtTime(.07,context.currentTime);
          gain.gain.exponentialRampToValueAtTime(.001,context.currentTime+.33);
          tone.connect(gain).connect(context.destination);tone.start();tone.stop(context.currentTime+.34);
        }
      } catch {}
    }
    previousStatus.current=active?.status;
  },[data.sound,active?.status]);
  useEffect(()=>()=>{
    ambient.current?.dispose();
    void beepContext.current?.close().catch(()=>{});
  },[]);
  function enableSound(enabled=data.sound) {
    if(!enabled || beepContext.current?.state==='running')return;
    try {
      beepContext.current??=new AudioContext();
      ambient.current??=createFlightAudio(beepContext.current);
      void beepContext.current.resume().catch(()=>{});
    } catch {}
  }

  const reserve=tab==='reserve';
  const discounted=coupon&&data.couponAvailable;
  const timeCode=reserve?departure.date+'T'+departure.time:'now';
  const quoteKey=[data.port.id,destination?.id,service,passengers,data.traffic.event,data.traffic.gateId,discounted,priorityDocking,timeCode].join('|');
  useEffect(()=>{
    if(!destination)return;
    let stale=false;
    const time=reserve?Date.parse(timeCode):Date.now();
    const priceTime=Number.isFinite(time)?time:Date.now();
    void computeRoutes({from:data.port,to:destination,service,passengers,traffic:data.traffic,time:priceTime,
      discount:discounted?ECONOMY.couponCents:0,priorityDocking}).then(results=>{if(!stale)setQuote({key:quoteKey,results});});
    return ()=>{stale=true;};
  },[quoteKey]);
  const results=quote?.key===quoteKey?quote.results:undefined;
  const selected=compare&&results?.conventional?results.conventional:results?.plans.find(plan=>plan.mode===mode);

  function go(next:Tab) {
    setTab(next);setDialog(undefined);setIssue(null);
    if(location.hash!=='#'+next)location.hash=next;
    if(next!=='ride')setReplay(undefined);
    panel.current?.scrollTo(0,0);
  }
  function clearDraft() {
    setDestination(undefined);setQuote(undefined);setCompare(false);setMode('smart');setCoupon(false);setPriorityDocking(false);setIssue(null);setReplay(undefined);
    panel.current?.scrollTo(0,0);
  }
  function target(port:Port) {
    setDestination(port);setIssue(null);setCompare(false);setMode('smart');setReplay(undefined);
    setDialog(undefined);void addRecent(port.bodyId);panel.current?.scrollTo(0,0);
  }
  function usePickup(port:Port) {void setPort(port);setIssue(null);setDialog(undefined);}
  function chooseBody(id:string) {setDialog({key:'picker',mode:shownTrip?'catalog':'dropoff',bodyId:id});}
  function pick(mode:PickerProps['mode']) {setDialog({key:'picker',mode});}
  const close=()=>setDialog(undefined);
  const showBill=(plan:Plan,trip?:Trip)=>setDialog({key:'fare',plan,trip});
  function startDraft() {if(active)setMutedTrip(active.id);clearDraft();}
  async function submit() {
    if(!destination||!selected||busy)return;
    enableSound();
    const scheduledAt=reserve?Date.parse(timeCode):undefined;
    if(reserve&&(!Number.isFinite(scheduledAt)||scheduledAt!<=Date.now())) {setIssue('invalidTime');return;}
    setBusy(true);
    try {
      const problem=await book({from:data.port,to:destination,service,passengers,plan:selected,scheduledAt,
        coupon:discounted,traffic:data.traffic});
      setIssue(problem);
      if(problem)return;
      setMutedTrip(undefined);clearDraft();
      if(reserve) {go('trips');setToast(t('reserveSaved'));}
      else go('ride');
    } finally {setBusy(false);}
  }
  function rebook(trip:Trip) {
    if(active)setMutedTrip(active.id);
    clearDraft();go('ride');void setPort(trip.from);setService(trip.service);setPassengers(trip.passengers);target(trip.to);
  }
  const tracked=shownTrip && ['approaching','boarding','traveling','paused','arrived'].includes(shownTrip.status)
    ? statusTrack(shownTrip,Math.max(now,shownTrip.stageAt)) : undefined;
  const plotPlan=historicalPlan??shownTrip?.plan??selected;
  const plotTrack=replay&&historicalPlan?trackPlan(historicalPlan,replay.minute):tracked;
  const plotFrom=playedTrip?.from??shownTrip?.from??data.port;
  const plotTo=playedTrip?.to??shownTrip?.to??destination;
  useEffect(()=>{
    const update=()=>{
      if(!ambient.current)return;
      const playing=data.sound&&!!tracked&&shownTrip?.status==='traveling'&&!document.hidden;
      const scene=playing?flightScene(tracked,shownTrip.status,data.traffic.event):undefined;
      const feedback=scene&&tracked&&shownTrip?flightFeedback(tracked,scene,shownTrip.service,shownTrip.speed,shownTrip.status):undefined;
      ambient.current.update(feedback?.intensity??0,immersion.ambientVolume,scene==='transit',playing);
    };
    update();document.addEventListener('visibilitychange',update);
    return ()=>document.removeEventListener('visibilitychange',update);
  },[tracked,shownTrip,data.sound,data.traffic.event,immersion.ambientVolume]);
  function openTraffic(){setDialog({key:'traffic'});}
  function changeClass(value:Service) {setService(value);setPassengers(clampPassengers(value,passengers));setCompare(false);close();}
  function openAccount(key:'language'|'wallet'|'favorites'|'home'|'help'|'sources'|'about'|'reset'|'share'){
    if(key==='home')pick('home');else setDialog({key});
  }
  async function requestInstall() {
    if(!installPrompt) {setDialog({key:'install'});return;}
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(undefined);
  }

  function sheetLimits() {
    const available=workingArea.current?.clientHeight??530;
    return {min:Math.min(214,available*.5),max:Math.max(180,available-124)};
  }
  function gripDown(event:PointerEvent<HTMLButtonElement>) {
    if(event.button!==0&&event.pointerType!=='touch')return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current={y:event.clientY,size:panel.current?.clientHeight??320,...sheetLimits(),moved:false};
  }
  function gripMove(event:PointerEvent<HTMLButtonElement>) {
    if(!drag.current)return;
    const delta=drag.current.y-event.clientY;
    if(Math.abs(delta)>5)drag.current.moved=true;
    if(drag.current.moved)setSheet(Math.max(drag.current.min,Math.min(drag.current.max,drag.current.size+delta)));
  }
  function gripUp() {
    const value=drag.current;
    if(!value)return;
    if(!value.moved)setSheet((panel.current?.clientHeight??0)>value.max*.85?value.min:value.max);
    drag.current=undefined;
  }
  const mapView={pickup:plotFrom,destination:plotTo,plan:plotPlan,track:plotTrack,quality:data.quality,catalogRevision,
    trip:shownTrip,service:playedTrip?.service??shownTrip?.service??service,playback:shownTrip?.speed??data.speed,
    replayPlaying:replay?.playing,immersion,traffic:data.traffic,visible:visibleMap,onBody:chooseBody,onTraffic:openTraffic,
    onGate:(id:string)=>setDialog({key:'gate',id})};
  return <div className="app-shell" onPointerUp={()=>enableSound()}>
    <Header data={data} tab={tab} go={go} wallet={()=>setDialog({key:'wallet'})} language={()=>setDialog({key:'language'})}/>
    {!online&&<div className="offline-banner" role="status">{t('offline')}</div>}
    {!hasStorage()&&<div className="offline-banner" role="alert">{t('noStorage')}</div>}
    <main className={'workbench '+(visibleMap?'':'workbench-hidden')} ref={workingArea} data-testid="workspace">
      <aside className="ride-panel" ref={panel} style={sheet?{'--sheet-height':sheet+'px'} as React.CSSProperties:undefined}>
        <button type="button" className="sheet-handle" aria-label={t('panelHandle')} onPointerDown={gripDown} onPointerMove={gripMove}
          onPointerUp={gripUp} onPointerCancel={()=>{drag.current=undefined;}} onKeyDown={e=>{
            if(e.key==='Enter'||e.key===' '){e.preventDefault();const bounds=sheetLimits();setSheet((panel.current?.clientHeight??0)>bounds.max*.85?bounds.min:bounds.max);}
          }}><span/></button>
        <div className="ride-panel-content">
          {playedTrip&&replay ? <ReplayControls trip={playedTrip} minute={replay.minute} playing={replay.playing}
            setMinute={minute=>setReplay({...replay,minute})} setPlaying={playing=>setReplay(current=>current?{...current,playing}:current)} close={()=>setReplay(undefined)}/>
          : shownTrip ? <TripPanel key={shownTrip.id} trip={shownTrip} track={tracked} traffic={data.traffic} now={Math.max(now,shownTrip.stageAt)}
            onBill={()=>showBill(replayPlan(shownTrip),shownTrip)} onCaptain={()=>setDialog({key:'captain',id:shownTrip.id})}
            onCancel={()=>setDialog({key:'cancel',id:shownTrip.id})} onTraffic={openTraffic} onClose={startDraft} onWallet={()=>setDialog({key:'wallet'})}/>
          : destination ? <QuotePanel pickup={data.port} to={destination} searchPickup={()=>pick('pickup')} searchDrop={()=>pick('dropoff')}
            swap={()=>{void setPort(destination);target(data.port);}} reserve={reserve} results={results} plan={selected} mode={mode}
            setMode={setMode} compare={compare} setCompare={setCompare} service={service} onChooseShip={()=>setDialog({key:'ships'})}
            passengers={passengers} onPassenger={setPassengers} includeCoupon={discounted} onCoupon={setCoupon} couponAvailable={data.couponAvailable}
            priorityDocking={priorityDocking} onPriorityDocking={setPriorityDocking}
            problem={issue?t(issue):undefined} amountAvailable={balances(data).spendable} onWallet={()=>setDialog({key:'wallet'})}
            onDetails={()=>{if(selected)showBill(selected);}} onSubmit={()=>void submit()} busy={busy} departure={departure}
            setDeparture={setDeparture} back={clearDraft}/>
          : <HomeRide data={data} reserve={reserve} pickup={()=>pick('pickup')} search={()=>pick('dropoff')} quick={target}
            openCatalog={()=>pick('catalog')} openTraffic={openTraffic} openFavorites={()=>setDialog({key:'favorites'})}/>}
        </div>
      </aside>
      <div className="map-pane">
        <ErrorBox fallback={retry=><MapError retry={retry}/>}><Suspense fallback={<div className="map-error"><Orbit size={24}/>{t('loading')}</div>}>
          <StarMap {...mapView}/>
        </Suspense></ErrorBox>
      </div>
    </main>
    {tab==='trips'&&<OrdersPage trips={data.trips} open={trip=>setDialog({key:'order',id:trip.id})} onRide={()=>go('ride')}/>}
    {tab==='account'&&<AccountPage data={data} open={openAccount} goTrips={()=>go('trips')} install={()=>void requestInstall()} activateSound={()=>enableSound(true)}/>}
    {dialog?.key==='share'&&<ShareDialog close={close}/>}
    {toast&&<div className="toast" role="status"><Star size={15}/>{toast}</div>}
    {dialog?.key==='picker'&&<Picker key={dialog.mode+'/'+(dialog.bodyId??'')} mode={dialog.mode} bodyId={dialog.bodyId} close={close} data={data}
      select={port=>{if(dialog.mode==='pickup')usePickup(port);else {if(tab!=='reserve')go('ride');target(port);}}}
      selectHome={id=>{void setPreferences({home:id});close();}} favorite={(bodyId,portId)=>setDialog({key:'favoriteForm',item:{bodyId,portId}})}/>}
    {dialog?.key==='ships'&&<ShipPicker service={service} select={changeClass} close={close}/>}
    {dialog?.key==='wallet'&&<WalletDialog data={data} close={close}/>}
    {dialog?.key==='language'&&<LanguageDialog data={data} close={close}/>}
    {dialog?.key==='traffic'&&<TrafficDialog traffic={data.traffic} nextGate={plotTrack?.nextGate??plotPlan?.legs.find(leg=>leg.gateId)?.gateId} close={close}
      apply={value=>{void setTraffic(value);setToast(t('eventApplied'));close();}}/>}
    {dialog?.key==='gate'&&<GateDialog id={dialog.id} traffic={data.traffic} close={close}/>}
    {dialog?.key==='fare'&&<Billing plan={dialog.plan} trip={dialog.trip} close={close}/>}
    {dialog?.key==='captain'&&dialogTrip&&<CaptainDetails trip={dialogTrip} close={close}/>}
    {dialog?.key==='order'&&dialogTrip&&<OrderDialog trip={dialogTrip} close={close} bill={()=>showBill(replayPlan(dialogTrip),dialogTrip)}
      resume={()=>{setMutedTrip(undefined);go('ride');}} replay={()=>{go('ride');setReplay({id:dialogTrip.id,minute:0,playing:true});}}
      rebook={()=>rebook(dialogTrip)} onCancel={()=>setDialog({key:'cancel',id:dialogTrip.id})} onRate={()=>setDialog({key:'rating',id:dialogTrip.id})}/>}
    {dialog?.key==='cancel'&&dialogTrip&&<Dialog title={t('cancelTrip')} close={close}><div className="dialog-stack">
      <p>{t('cancelConfirm')}</p><button type="button" className="danger-button" onClick={()=>{void cancelTrip(dialogTrip.id);close();}}>{t('cancelTrip')}</button>
      <button type="button" className="secondary-button" onClick={close}>{t('back')}</button>
    </div></Dialog>}
    {dialog?.key==='rating'&&dialogTrip&&<Dialog title={t('rate')} close={close}><div className="dialog-stack">
      <p>{t('rateHint')}</p><div className="stars">{[1,2,3,4,5].map(star=><button type="button" key={star} aria-label={t('starLabel',{n:star})}
        onClick={()=>{void rateTrip(dialogTrip.id,star);close();}}><Star size={25}/></button>)}</div>
    </div></Dialog>}
    {dialog?.key==='favorites'&&<SavedDialog data={data} close={close} add={()=>pick('favorite')}
      open={id=>setDialog({key:'picker',mode:'dropoff',bodyId:id})} pick={port=>{go('ride');usePickup(port);}}
      drop={port=>{go('ride');if(active)setMutedTrip(active.id);target(port);}}/>}
    {dialog?.key==='favoriteForm'&&<FavoriteForm item={dialog.item} close={close} onSave={(item:Favorite)=>{
      void saveFavorite(item);if(item.category==='home')void setPreferences({home:item.bodyId});setDialog({key:'favorites'});
    }}/>}
    {dialog&&['help','sources','about','reset','install'].includes(dialog.key)&&
      <Dialog title={t(dialog.key==='sources'?'dataSource':dialog.key as 'help'|'about'|'reset'|'install')} close={close}>
      <div className="dialog-stack">
        {dialog.key==='help'&&<ol className="help-list"><li>{t('help1')}</li><li>{t('help2')}</li><li>{t('help3')}</li></ol>}
        {dialog.key==='sources'&&<><p>{t('sourceText')}</p><p>{t('sourceGravity')}</p><Values rows={[[t('snapshot'),solarEpoch]]}/>
          <ul className="help-list"><li><a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noreferrer">NASA / JPL Horizons</a></li>
            <li><a href="https://exoplanetarchive.ipac.caltech.edu/" target="_blank" rel="noreferrer">NASA Exoplanet Archive</a></li>
            <li><a href="https://simbad.cds.unistra.fr/simbad/" target="_blank" rel="noreferrer">CDS SIMBAD</a></li>
            <li><a href="https://ssd.jpl.nasa.gov/astro_par.html" target="_blank" rel="noreferrer">NASA / JPL Astrodynamics</a></li>
            <li><a href={PLANCK.url} target="_blank" rel="noreferrer">{PLANCK.title}</a></li></ul></>}
        {dialog.key==='about'&&<><h3>WarpGo {versionInfo.version}</h3><p>{t('tagline')}</p><p>{t('aboutText')}</p></>}
        {dialog.key==='install'&&<p>{t('installHint')}</p>}
        {dialog.key==='reset'&&<><p>{t('resetConfirm')}</p><button type="button" className="danger-button" onClick={async()=>{
          await resetSimulation();setMutedTrip(undefined);clearDraft();go('ride');
        }}>{t('reset')}</button></>}
      </div></Dialog>}
  </div>;
}

export function App() {
  const data=useData();
  const language=useMemo(()=>makeI18n(data.lang),[data.lang]);
  return <I18n.Provider value={language}><ErrorBox fallback={()=> <div className="fatal-state"><h1>WarpGo</h1>
    <p>{language.t('appError')}</p><button type="button" className="primary-button" onClick={()=>location.reload()}>{language.t('tryAgain')}</button></div>}>
    <WarpGo data={data}/>
  </ErrorBox></I18n.Provider>;
}
