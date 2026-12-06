import { useState,type FormEvent } from 'react';
import { BookOpen,Bookmark,Check,ChevronDown,CircleHelp,Compass,Copy,Globe2,History,Languages,MapPin,Plus,Settings2,Share2,Shield,Star,Trash2,UserRound,Wallet } from 'lucide-react';
import { getBody,getPort,solarEpoch } from '../data/catalog.ts';
import { ECONOMY } from '../data/economy.ts';
import { DEFAULT_IMMERSION,type Immersion } from '../data/immersion.ts';
import { parseCredits } from '../engines/pricing.ts';
import { replayPlan } from '../engines/simulation.ts';
import { useI18n } from '../i18n.ts';
import { balances,removeFavorite,setImmersion,setPreferences,type Data,type StoreIssue } from '../store.ts';
import type { Favorite,Port,Quality,Speed } from '../types.ts';
import { Chip,Dialog,ListButton,Notice,Values } from './common.tsx';
import { TopUpPayment, type TopUpAttempt } from './TopUpPayment.tsx';

const DEMO_URL='https://bruce666-ppp.github.io/WarpGo/';
const demoQr=new URL('../../docs/warpgo-qr.png',import.meta.url).href;

export function ShareDialog({close}:{close:()=>void}) {
  const {t}=useI18n();
  const [copied,setCopied]=useState(false);
  return <Dialog title={t('shareDemo')} close={close}><div className="dialog-stack">
    <figure className="demo-qr"><img src={demoQr} width={180} height={180} alt={t('demoQrAlt')}/>
      <figcaption>{t('demoQrHint')}</figcaption>
    </figure>
    <label className="field-label">{t('demoLink')}<input type="url" readOnly value={DEMO_URL} onFocus={event=>event.currentTarget.select()}/></label>
    <div className="demo-actions">
      <a className="primary-button" href={DEMO_URL} target="_blank" rel="noreferrer">{t('openDemo')}</a>
      {navigator.clipboard&&<button className="secondary-button" type="button" onClick={async()=>{
        try{await navigator.clipboard.writeText(DEMO_URL);setCopied(true);}catch{setCopied(false);}
      }}><Copy size={16}/>{t(copied?'copied':'copyDemo')}</button>}
      {typeof navigator.share==='function'&&<button className="secondary-button" type="button"
        onClick={()=>void navigator.share({title:'WarpGo',url:DEMO_URL}).catch(()=>{})}><Share2 size={16}/>{t('shareDemo')}</button>}
    </div>
  </div></Dialog>;
}

export function WalletDialog({data,close}: {data:Data;close:()=>void}) {
  const {t,money,date,n} = useI18n();
  const balance=balances(data);
  const [amount,setAmount] = useState('');
  const [issue,setIssue] = useState<StoreIssue>(null);
  const [payment,setPayment] = useState<TopUpAttempt>();
  const [filter,setFilter] = useState<'all'|'refund'>('all');

  function submit(event:FormEvent) {
    event.preventDefault();
    const cents=parseCredits(amount);
    if (!cents || balance.total+cents>ECONOMY.maxCents) {setIssue('invalidAmount');return;}
    setIssue(null);
    const attempt={id:crypto.randomUUID(),cents};
    setPayment(current=>current??attempt);
  }
  if(payment)return <TopUpPayment attempt={payment} data={data} close={paid=>{
    setPayment(undefined);
    if(paid)setAmount('');
  }}/>;

  return <Dialog title={t('wallet')} close={close}><div className="dialog-stack">
    <div className="wallet-balance"><Wallet size={21}/><span>{t('balance')}</span><strong>{money(balance.spendable,true)}</strong><small>{t('credits')} · GCR</small></div>
    {!!balance.held && <Values rows={[[t('held'),money(balance.held,true)]]}/>}
    <h3>{t('topUp')}</h3><p className="muted compact">{t('topUpDescription')}</p>
    <div className="topup-grid">{ECONOMY.topUps.map(item=><button type="button" key={item} className="secondary-button"
      aria-pressed={amount===String(item)} onClick={()=>{setAmount(String(item));setIssue(null);}}>{money(item*100)}</button>)}</div>
    <form className="inline-form" onSubmit={submit}>
      <label className="sr-only" htmlFor="credit-amount">{t('topUpAmount')}</label>
      <input id="credit-amount" inputMode="decimal" placeholder={t('topUpAmount')} value={amount} onChange={e=>setAmount(e.target.value)} />
      <button type="submit" className="primary-button">{t('topUp')}</button>
    </form>
    {issue&&<Notice>{t(issue)}</Notice>}
    <h3>{t('offers')}</h3>
    <div className="wallet-offer"><Star size={20}/><div><strong>{t('couponTitle')}</strong><small>{data.couponAvailable?t('couponDescription',{amount:money(ECONOMY.couponCents)}):t('usedCoupon')}</small></div></div>
    <div className="section-heading"><h3>{t('paymentHistory')}</h3><div className="chip-row">
      <Chip selected={filter==='all'} onClick={()=>setFilter('all')}>{t('allTrips')}</Chip>
      <Chip selected={filter==='refund'} onClick={()=>setFilter('refund')}>{t('refund')}</Chip></div></div>
    {filter==='refund' && !data.ledger.some(row=>row.type==='refund') && <p className="muted">{t('noRefunds')}</p>}
    <div className="ledger-list">{data.ledger.filter(row=>filter==='all'||row.type==='refund').map(row=><div key={row.id}>
      <span><strong>{t(row.type)}</strong><small>{date(row.at)}{row.tripId?' · '+row.tripId:''}</small></span>
      <b className={row.cents>0?'credit-positive':''}>{row.cents>0?'+':''}{money(row.cents,true)}</b>
    </div>)}</div>
  </div></Dialog>;
}

export function LanguageDialog({data,close}: {data:Data;close:()=>void}) {
  const {t} = useI18n();
  return <Dialog title={t('chooseLanguage')} close={close}><div className="dialog-stack border-rows">
    <ListButton title={t('zhChoice')} icon={<Languages size={19}/>} end={data.lang==='zh-Hant'?<Check size={18}/>:undefined}
      onClick={()=>{void setPreferences({lang:'zh-Hant',languageChosen:true});close();}}/>
    <ListButton title={t('enChoice')} icon={<Languages size={19}/>} end={data.lang==='en'?<Check size={18}/>:undefined}
      onClick={()=>{void setPreferences({lang:'en',languageChosen:true});close();}}/>
  </div></Dialog>;
}

export function SavedDialog({data,close,add,open,pick,drop}: {
  data:Data;close:()=>void;add:()=>void;open:(id:string)=>void;pick:(port:Port)=>void;drop:(port:Port)=>void;
}) {
  const {t,body,names} = useI18n();
  return <Dialog title={t('favorites')} close={close}><div className="dialog-stack">
    <button type="button" className="primary-button" onClick={add}><Plus size={17}/>{t('savePlace')}</button>
    {data.favorites.length===0 && <p className="muted">{t('emptyFavorites')}</p>}
    {data.favorites.map(place=>{
      const port=place.portId?getPort(place.portId):undefined;
      const item=getBody(place.bodyId);
      return <article className="saved-place" key={place.id}>
        <div className="section-heading"><button type="button" className="text-button" onClick={()=>open(place.bodyId)}>
          {place.name||(place.category&&place.category!=='custom'?t(place.category):port?names(port.names):body(item))}
        </button><button type="button" className="icon-button" aria-label={t('removePlace')} onClick={()=>void removeFavorite(place.id)}><Trash2 size={17}/></button></div>
        <p className="muted compact">{port?names(port.names):body(item)}</p>
        {port && <div className="chip-row"><Chip onClick={()=>pick(port)}>{t('usePickup')}</Chip><Chip onClick={()=>drop(port)}>{t('useDrop')}</Chip></div>}
      </article>;
    })}
  </div></Dialog>;
}

export function FavoriteForm({item,onSave,close}: {item:{bodyId:string;portId?:string};onSave:(favorite:Favorite)=>void;close:()=>void}) {
  const {t,body} = useI18n();
  const [category,setCategory] = useState<'home'|'work'|'custom'>('custom');
  const [name,setName] = useState('');
  function submit(e:FormEvent) {
    e.preventDefault();
    onSave({...item,id:item.portId?'port/'+item.portId:'body/'+item.bodyId,category,name:name.trim()||undefined});
  }
  return <Dialog title={t('savePlace')} close={close}><form className="dialog-stack" onSubmit={submit}>
    <strong>{body(getBody(item.bodyId))}</strong>
    <div className="chip-row">{(['home','work','custom'] as const).map(key=><Chip key={key} onClick={()=>setCategory(key)} selected={category===key}>{t(key)}</Chip>)}</div>
    <label className="field-label">{t('customName')}<input value={name} maxLength={50} onChange={e=>setName(e.target.value)}/></label>
    <button type="submit" className="primary-button">{t('save')}</button>
  </form></Dialog>;
}

function ImmersionSettings({data}:{data:Data}) {
  const {t,n}=useI18n();
  const options={...DEFAULT_IMMERSION,...data.immersion};
  const switches=['dynamicSpace','speedLines','cameraShake','engineTrail','autoFollow','reducedMotion','lowPower'] as const;
  return <details className="immersion-settings">
    <summary><span>{t('immersionSettings')}</span><ChevronDown size={16}/></summary>
    {switches.map(key=><label className="settings-line" key={key}>{t(key==='reducedMotion'?'reduceMotion':key)}
      <input type="checkbox" role="switch" checked={options[key]} onChange={e=>void setImmersion({[key]:e.target.checked})}/>
    </label>)}
    <label className="settings-line">{t('jumpEffects')}<select value={options.jumpEffects}
      onChange={e=>void setImmersion({jumpEffects:Number(e.target.value) as Immersion['jumpEffects']})}>
      {(['jumpOff','jumpStandard','jumpStrong'] as const).map((key,index)=><option value={index} key={key}>{t(key)}</option>)}
    </select></label>
    <label className="settings-line volume-setting"><span>{t('ambientVolume')}</span><input type="range" min={0} max={100} step={5}
      value={options.ambientVolume} onChange={e=>void setImmersion({ambientVolume:Number(e.target.value)})}/>
      <output>{n(options.ambientVolume)}%</output>
    </label>
  </details>;
}

export function AccountPage({data,open,goTrips,install,activateSound}: {data:Data;open:(dialog:'language'|'wallet'|'favorites'|'home'|'help'|'sources'|'about'|'reset'|'share')=>void;goTrips:()=>void;install:()=>void;activateSound:()=>void}) {
  const {t,n,names,body,dist,money} = useI18n();
  const balance=balances(data);
  const [name,setName] = useState(data.nickname);
  const paid=data.trips.filter(trip=>!!trip.paidAt);
  const memberLevel=paid.length>=20?'memberPioneer':paid.length>=5?'memberNavigator':'memberExplorer';
  const plans=paid.map(replayPlan);
  const into=paid.map(trip=>getBody(trip.to.bodyId));
  const stats=[
    [t('statDistance'),dist(plans.reduce((sum,plan)=>sum+plan.conventionalLy,0))],
    [t('statBodies'),n(new Set(into.flatMap(item=>item?[item.id]:[])).size)],
    [t('statSystems'),n(new Set(into.flatMap(item=>item?.parentSystem?[item.parentSystem.en]:[])).size)],
    [t('statGalaxies'),n(new Set(into.flatMap(item=>item?.galaxy?[item.galaxy.en]:item?.objectType==='galaxy'?[item.officialName]:[])).size)],
    [t('statJumps'),n(plans.reduce((sum,plan)=>sum+plan.legs.filter(leg=>leg.gateId).length,0))],
    [t('statSpent'),money(paid.reduce((sum,trip)=>sum+trip.quote.fare.total,0))],
    [t('statLongest'),dist(Math.max(0,...paid.map(trip=>trip.quote.referenceLy)))],
  ];
  const qualityLabels={auto:'auto',high:'high',low:'low','2d':'twoD'} as const;
  return <section className="utility-page">
    <header className="utility-heading"><span className="utility-icon"><UserRound size={22}/></span><h1>{t('myAccount')}</h1>
      <p>{t('currentPosition')} · {names(data.port.names)}</p></header>
    <div className="account-grid">
      <div className="paper-card">
        <div className="profile-hero"><span aria-label={t('avatar')} className="profile-avatar">{(data.nickname||t('defaultName')).slice(0,data.lang==='en'?2:1).toUpperCase()}</span>
        <div><h2>{data.nickname||t('defaultName')}</h2><p>{body(getBody(data.port.bodyId))} · {t(memberLevel)}</p></div></div>
        <form className="inline-form" onSubmit={e=>{e.preventDefault();void setPreferences({nickname:name.trim()});}}>
          <input maxLength={30} value={name} onChange={e=>setName(e.target.value)} placeholder={t('nickname')} aria-label={t('nickname')}/>
          <button className="secondary-button" type="submit">{t('save')}</button>
        </form>
        <div className="border-rows">
          <ListButton title={t('wallet')} sub={money(balance.spendable,true)+' GCR'} icon={<Wallet size={19}/>} onClick={()=>open('wallet')}/>
          <ListButton title={t('homeBody')} sub={data.home?body(getBody(data.home)):t('notSet')} icon={<Globe2 size={19}/>} onClick={()=>open('home')}/>
          <ListButton title={t('favorites')} icon={<Bookmark size={19}/>} onClick={()=>open('favorites')}/>
          <ListButton title={t('pastTrips')} icon={<History size={19}/>} onClick={goTrips}/>
        </div>
      </div>
      <div className="paper-card">
        <h2>{t('stats')}</h2>
        <dl className="stat-grid">{stats.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {paid.length<20&&<p className="muted compact member-progress">{t('memberProgress',{n:paid.length,target:paid.length<5?5:20})}</p>}
      </div>
      <div className="paper-card">
        <h2>{t('settings')}</h2>
        <ListButton title={t('language')} sub={data.lang==='en'?t('enChoice'):t('zhChoice')} icon={<Languages size={19}/>} onClick={()=>open('language')}/>
        <label className="settings-line">{t('quality')}<select value={data.quality} onChange={e=>void setPreferences({quality:e.target.value as Quality})}>
          {Object.entries(qualityLabels).map(([key,label])=><option value={key} key={key}>{t(label)}</option>)}
        </select></label>
        <label className="settings-line">{t('speedSetting')}<select value={data.speed} onChange={e=>void setPreferences({speed:Number(e.target.value) as Speed})}>
          {[1,10,100,1000].map(speed=><option value={speed} key={speed}>{speed}×</option>)}
        </select></label>
        <label className="settings-line">{t('sound')}<input type="checkbox" role="switch" checked={data.sound} onChange={e=>{
          if(e.target.checked)activateSound();
          void setPreferences({sound:e.target.checked});
        }}/></label>
        <label className="settings-line" title={t('liveIncidentsHint')}>{t('liveIncidents')}<input type="checkbox" role="switch"
          checked={data.liveIncidents??false} onChange={e=>void setPreferences({liveIncidents:e.target.checked})}/></label>
        <ImmersionSettings data={data}/>
      </div>
      <div className="paper-card">
        <h2>{t('help')}</h2>
        <ListButton title={t('help')} icon={<CircleHelp size={19}/>} onClick={()=>open('help')}/>
        <ListButton title={t('dataSource')} icon={<BookOpen size={19}/>} onClick={()=>open('sources')}/>
        <ListButton title={t('about')} icon={<Compass size={19}/>} onClick={()=>open('about')}/>
        <ListButton title={t('shareDemo')} sub={t('demoLink')} icon={<Share2 size={19}/>} onClick={()=>open('share')}/>
        <ListButton title={t('install')} icon={<Plus size={19}/>} onClick={install}/>
        <ListButton title={t('reset')} icon={<Trash2 size={19}/>} onClick={()=>open('reset')}/>
      </div>
    </div>
  </section>;
}
