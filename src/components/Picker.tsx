import { useEffect,useRef,useState } from 'react';
import { Bookmark, Check, Globe2, MapPin, Search, X } from 'lucide-react';
import { getBody,getPort,getPorts,SUGGESTED } from '../data/catalog.ts';
import { queryCatalog } from '../engines/compute.ts';
import { useI18n } from '../i18n.ts';
import { addRecent,saveFavorite,removeFavorite,type Data } from '../store.ts';
import type { Port } from '../types.ts';
import { BodyArt } from './BodyArt.tsx';
import { Dialog,ListButton,Notice,Values } from './common.tsx';

export type PickerProps = { mode: 'pickup'|'dropoff'|'catalog'|'home'|'favorite'; bodyId?:string; close:()=>void;
  data:Data; select:(port:Port)=>void; selectHome:(id:string)=>void; favorite:(id:string,port?:string)=>void;
};
export function Picker({mode,bodyId,close,data,select,selectHome,favorite}: PickerProps) {
  const {t,body,n,names,dist} = useI18n();
  const [query,setQuery] = useState('');
  const [page,setPage] = useState(0);
  const [ids,setIds] = useState<string[]>([]);
  const [more,setMore] = useState(false);
  const [pending,setPending] = useState(false);
  const [detail,setDetail] = useState(bodyId);
  const [saved,setSaved] = useState(false);
  const request = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const startItems = [...new Set([...data.recents,...data.favorites.map(place=>place.bodyId),...SUGGESTED])].slice(0,9);
  const title = mode === 'pickup' ? t('pickTitle') : mode === 'dropoff' ? t('dropTitle') :
    mode === 'home' ? t('changeHome') : mode === 'favorite' ? t('savePlace') : t('catalogTitle');

  useEffect(() => {
    if (detail) return;
    const version = ++request.current;
    const timer = setTimeout(() => {
      setPending(true);
      void queryCatalog(query,page).then(result => {
        if (version !== request.current) return;
        setIds(list=>page ? [...new Set([...list,...result.ids])] : result.ids);
        setMore(result.more);
        setPending(false);
      });
    },query.trim() ? 110 : 5);
    return () => {clearTimeout(timer);request.current++;};
  },[query,page,detail]);

  function open(id: string) {
    setDetail(id);setSaved(false);void addRecent(id);
  }
  const picked = detail ? getBody(detail) : undefined;
  const isSaved = data.favorites.some(item=>item.id==='body/'+detail);
  const ports = detail ? getPorts(detail) : [];
  const list = query.trim() || mode === 'catalog' ? ids : [...new Set([...startItems,...ids])].slice(0, 12 + page * 12);
  const initialHeading = data.recents.length ? t('recent') : t('popular');
  return <Dialog title={picked?body(picked):title} close={close} back={picked?()=>setDetail(undefined):undefined}>
    {picked ? <div className="dialog-stack">
      <div className="body-detail-head">
        <span className="body-square"><BodyArt id={picked.id} size={54}/></span>
        <div><strong>{picked.officialName}</strong><small>{t(picked.objectType)}{picked.galaxy ? ' · ' + names(picked.galaxy) : ''}</small></div>
        <button type="button" className={'icon-button '+(isSaved?'bookmarked':'')} aria-label={t(isSaved?'removePlace':'savePlace')} aria-pressed={isSaved} onClick={()=>{
          if(isSaved) {void removeFavorite('body/'+picked.id);setSaved(false);}
          else {void saveFavorite({id:'body/'+picked.id,bodyId:picked.id});setSaved(true);}
        }}><Bookmark size={20} fill={isSaved?'currentColor':'none'}/></button>
      </div>
      {saved && <Notice good>{t('saved')}</Notice>}
      {mode === 'home' && <button className="primary-button" type="button" onClick={()=>selectHome(picked.id)}>{t('setHome')}</button>}
      {mode === 'favorite' && <button className="secondary-button" type="button" onClick={()=>favorite(picked.id)}>{t('savePlace')}</button>}
      {ports.length ? <>
        <h3>{t('selectPort')}</h3>
        {ports.some(port=>port.kind!=='surface') && <p className="muted compact">{t('safePort')}</p>}
        <div className="border-rows">{ports.map(port=><ListButton key={port.id}
          icon={<MapPin size={18}/>} title={names(port.names)} sub={t(port.kind)+' · '+t('fictionalPort')+' · ★ '+n(port.rating,1)}
          onClick={()=>mode==='favorite' ? favorite(picked.id,port.id) : mode==='home' ? selectHome(picked.id) : select(port)} />)}</div>
      </> : <Notice>{t('noCoordinates')}</Notice>}
      <h3>{t('science')}</h3>
      <Values rows={[
        [t('referenceEarth'),picked.distanceFromEarthLy===null?t('unknown'):dist(picked.distanceFromEarthLy)],
        [t('distanceType'),t(picked.distanceType)],
        ...(picked.lookbackLy===undefined?[]:[[t('lookback'),dist(picked.lookbackLy)] as [string,string]]),
        ...(picked.redshift===undefined?[]:[[t('redshift'),n(picked.redshift,4)] as [string,string]]),
        [t('coordinate'),picked.rightAscension===null || picked.declination===null?t('unknown'):n(picked.rightAscension,5)+'° / '+n(picked.declination,5)+'°'],
        ...(picked.epoch?[[t('snapshot'),picked.epoch] as [string,string]]:[]),
        ...(picked.distanceUncertainty!==null?[[t('approximate'),'±'+dist(picked.distanceUncertainty)] as [string,string]]:[]),
        ...(picked.radius!==null?[[t('radius'),n(picked.radius,1)+' '+t('km')] as [string,string]]:[]),
        ...(picked.discoveryYear?[[t('discovery'),String(picked.discoveryYear)] as [string,string]]:[]),
        [t('habitability'),t(picked.habitabilityStatus==='inhabited'?'confirmedEarth':'unknown')],
        [t('coordinateQuality'),t(picked.coordinateConfidence)],
        [t('source'),<a key="source" href={picked.dataSource.url} target="_blank" rel="noreferrer">{picked.dataSource.title}</a>],
      ]}/>
    </div> : <div className="dialog-stack">
      <div className="search-field"><Search size={20}/><input ref={input} autoFocus aria-label={t('search')} placeholder={t('searchPrompt')} value={query}
        onChange={e=>{setPage(0);setQuery(e.target.value);}} onKeyDown={e=>{if(e.key==='Enter' && list[0] && !pending)open(list[0]);}} />
        {query && <button type="button" className="icon-button" aria-label={t('close')} onClick={()=>{setPage(0);setQuery('');input.current?.focus();}}><X size={17}/></button>}
      </div>
      {!query && mode !== 'catalog' && data.favorites.length > 0 && <div className="chip-row">
        {data.favorites.slice(0,5).map(place=><button key={place.id} type="button" className="chip" onClick={()=>{
          const port = place.portId ? getPort(place.portId) : undefined;
          if(port && (mode==='pickup'||mode==='dropoff'))select(port);else open(place.bodyId);
        }}><Bookmark size={14}/>{place.name ?? (place.category && place.category!=='custom'?t(place.category):body(getBody(place.bodyId)))}</button>)}
      </div>}
      {!query && <h3>{mode==='catalog'?t('allBodies'):initialHeading}</h3>}
      <div className="search-results" aria-busy={pending}>
        {list.map(id=>{
          const item=getBody(id);
          if(!item)return null;
          return <ListButton key={id} title={body(item)} sub={t(item.objectType)+(item.distanceFromEarthLy===null?'':' · '+dist(item.distanceFromEarthLy))}
            icon={<BodyArt id={id} size={34}/>} onClick={()=>open(id)} end={item.availableSpaceports.length?undefined:<Globe2 size={16}/>} />;
        })}
      </div>
      {pending && <p className="muted compact" role="status">{t('loading')}</p>}
      {!pending && list.length===0 && <p className="muted">{t('noResults')}</p>}
      {more && <button type="button" className="secondary-button" disabled={pending} onClick={()=>setPage(page+1)}>{t('moreResults')}</button>}
    </div>}
  </Dialog>;
}
