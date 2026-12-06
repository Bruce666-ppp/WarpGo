import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointer } from 'react';
import { CircleDot, Compass, Crosshair, Layers3, LocateFixed, Map as MapIcon, MapPin, Minus, Navigation, Plus, Radio, RotateCw, Satellite, Ship, TriangleAlert, Waypoints } from 'lucide-react';
import { SOLAR_IDS } from '../data/catalog.ts';
import { clamp } from '../engines/geometry.ts';
import { trackPlan, type Track } from '../engines/simulation.ts';
import { useI18n, type Message } from '../i18n.ts';
import { levelFor, LINE_STYLES, modelFor, projection, routeStyle, type View } from '../map/model.ts';
import { chaseProjection, navigationModel } from '../map/navigation.ts';
import type { createRenderer, ChartDot, Segment } from '../map/webgl.ts';
import type { Plan, Port, Quality, RouteCondition, Traffic } from '../types.ts';
import { BodyArt } from './BodyArt.tsx';
import { conditionLabels } from './FlightPhases.tsx';

type Renderer = ReturnType<typeof createRenderer>;
type ScreenBounds = { left:number; right:number; top:number; bottom:number };
const BASE: View = {zoom:1,x:0,y:0,yaw:0,pitch:0};
const SCALES = ['scale0','scale1','scale2','scale3','scale4','scale5','scale6','scale7'] as const;
const MAP_KEYS = ['scaleUnit0','scaleUnit1','scaleUnit2','scaleUnit3','scaleUnit4','scaleUnit5','scaleUnit6','scaleUnit7'] as const;

function LayerButton({label,children,onClick,pressed}: {label:string;children:React.ReactNode;onClick:()=>void;pressed?:boolean}) {
  return <button className="map-control" type="button" title={label} aria-label={label} aria-pressed={pressed} onClick={onClick}>{children}</button>;
}
function segmentList(lines: ReturnType<typeof modelFor>['lines'], project: ReturnType<typeof projection>,
  width: number,height: number) {
  const segments: Segment[] = [];
  for (const line of lines) {
    for (let i = 1; i < line.points.length; i++) {
      const a = project(line.points[i-1]), b = project(line.points[i]);
      if(a.clipped||b.clipped)continue;
      if ((a.x < -40 && b.x < -40) || (a.x > width + 40 && b.x > width + 40)
        || (a.y < -40 && b.y < -40) || (a.y > height + 40 && b.y > height + 40)) continue;
      segments.push({x1:a.x,y1:a.y,x2:b.x,y2:b.y,z:(a.z+b.z)/2,style:line.style});
    }
  }
  return segments;
}
function drawFallback(canvas: HTMLCanvasElement, width: number,height: number, segments: Segment[],dots:ChartDot[]) {
  const ctx = canvas.getContext('2d');
  if (!ctx || !width || !height) return;
  const ratio = Math.min(devicePixelRatio || 1,1.5);
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);canvas.height = Math.round(height * ratio);
  }
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,width,height);
  for (const [style,opts] of Object.entries(LINE_STYLES)) {
    ctx.strokeStyle = opts.color;
    ctx.globalAlpha = opts.opacity;
    ctx.lineWidth = opts.width;
    ctx.setLineDash(opts.dash ?? []);
    ctx.beginPath();
    for (const segment of segments) if (segment.style === style) {
      ctx.moveTo(segment.x1,segment.y1);
      ctx.lineTo(segment.x2,segment.y2);
    }
    ctx.stroke();
  }
  ctx.globalAlpha=.56;
  for(const point of dots){
    ctx.fillStyle=point.color;
    ctx.beginPath();ctx.arc(point.x,point.y,2,0,Math.PI*2);ctx.fill();
  }
}
interface Props {
  pickup: Port; destination?: Port; plan?: Plan; track?: Track; quality: Quality; traffic: Traffic;
  catalogRevision: number;
  visible: boolean; onBody: (id: string) => void; onTraffic: ()=>void; onGate: (id: string)=>void;
}
export function StarMap({pickup,destination,plan,track,quality,traffic,visible,onBody,onTraffic,onGate,catalogRevision}: Props) {
  const {t,body,names,duration,n} = useI18n();
  const region = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLDivElement>(null);
  const fallback = useRef<HTMLCanvasElement>(null);
  const surface = useRef<HTMLCanvasElement>(null);
  const object = useRef<Renderer | null>(null);
  const [size,setSize] = useState({w:0,h:0,controls:[] as ScreenBounds[]});
  const [mode,setMode] = useState<'3d'|'2d'>('2d');
  const [attempt,setAttempt] = useState(0);
  const [lost,setLost] = useState(false);
  const [view,setView] = useState(BASE);
  const [level,setLevel] = useState(() => levelFor(pickup,destination,plan));
  const [layers,setLayers] = useState({lanes:true,ships:true,hazards:true,gates:true});
  const [popover,setPopover] = useState<'scale'|'layers'|null>(null);
  const [keyOpen,setKeyOpen] = useState(false);
  const [follow,setFollow] = useState(false);
  const [scene,setScene] = useState<'map'|'navigation'>('map');
  const navigating = !!plan && mode==='3d' && scene==='navigation';
  const fingers = useRef(new Map<number,{x:number;y:number}>());
  const wasTracking = useRef(false);
  const gesture = useRef<{distance:number;angle:number;x:number;y:number} | null>(null);
  const desiredLevel = levelFor(pickup,destination,plan);
  const activeView = useRef({level,view});
  activeView.current = {level,view};

  useEffect(() => {
    const wrapper = region.current;
    if (!wrapper) return;
    const overlays = Array.from(wrapper.querySelectorAll('.map-title-stack, .map-top-actions, .map-right-controls, .map-bottom > div, .nav-hud'));
    const sync = () => {
      const frame = wrapper.getBoundingClientRect();
      const controls = overlays.map(node => node.getBoundingClientRect()).filter(rect => rect.width && rect.height)
        .map(rect => ({
          left:rect.left-frame.left-3, right:rect.right-frame.left+3,
          top:rect.top-frame.top-3, bottom:rect.bottom-frame.top+3,
        }));
      setSize({w:Math.round(frame.width),h:Math.round(frame.height),controls});
    };
    const observer = new ResizeObserver(sync);
    observer.observe(wrapper);
    overlays.forEach(node => observer.observe(node));
    sync();
    return () => observer.disconnect();
  },[!!plan,navigating]);
  useEffect(() => {
    setLevel(desiredLevel);
    setView(BASE);
  },[pickup.id,destination?.id,desiredLevel]);
  useEffect(()=>{if(!plan)setScene('map');},[!!plan]);

  const resetRender = useCallback(() => {
    setMode('2d');
    setLost(true);
  },[]);
  useEffect(() => {
    let disposed = false;
    if (quality !== '2d') {
      setLost(false);
      const low = quality === 'low' || (quality === 'auto' && ((navigator.hardwareConcurrency || 4) <= 4 ||
        ((navigator as Navigator & {deviceMemory?:number}).deviceMemory ?? 8) <= 4));
      import('../map/webgl.ts').then(({createRenderer}) => {
        if (disposed || !surface.current) return;
        try {
          object.current = createRenderer(surface.current,low,resetRender);
          setMode('3d');
        } catch {
          if (!disposed) resetRender();
        }
      }).catch(resetRender);
    } else setMode('2d');
    return () => {
      disposed = true;
      object.current?.dispose();
      object.current = null;
    };
  },[quality,attempt,resetRender]);

  const zoom = useCallback((factor: number) => {
    const active = activeView.current;
    const scale = active.view.zoom * factor;
    if (scale < .64 && active.level < 7) {
      setLevel(active.level + 1);setView({...BASE,zoom:1.10,yaw:active.view.yaw,pitch:active.view.pitch});
    } else if (scale > 1.9 && active.level > 0) {
      setLevel(active.level - 1);setView({...BASE,zoom:.91,yaw:active.view.yaw,pitch:active.view.pitch});
    } else setView(previous => ({...previous,zoom:clamp(previous.zoom * factor,.55,4)}));
  },[]);
  useEffect(() => {
    const hit = input.current;
    const wheel = (e: WheelEvent) => {e.preventDefault();zoom(e.deltaY < 0 ? 1.13 : .88);};
    hit?.addEventListener('wheel',wheel,{passive:false});
    return () => hit?.removeEventListener('wheel',wheel);
  },[zoom]);
  useEffect(() => {
    if (track && !wasTracking.current) setFollow(!!plan && plan.referenceLy >= .01);
    if (!track) setFollow(false);
    wasTracking.current = !!track;
  },[!!track,!!plan]);

  function down(event: ReactPointer<HTMLDivElement>) {
    if (event.button !== 0 && event.button !== 2 && event.pointerType !== 'touch') return;
    if(navigating)setScene('map');
    setFollow(false);
    event.currentTarget.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId,{x:event.clientX,y:event.clientY});
    gesture.current = null;
  }
  function move(event: ReactPointer<HTMLDivElement>) {
    const previous = fingers.current.get(event.pointerId);
    if (!previous) return;
    const point = {x:event.clientX,y:event.clientY};
    fingers.current.set(event.pointerId,point);
    if (fingers.current.size > 1) {
      const [a,b] = [...fingers.current.values()];
      const latest = {distance:Math.hypot(a.x-b.x,a.y-b.y),angle:Math.atan2(b.y-a.y,b.x-a.x),x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      const previousGesture = gesture.current;
      if (previousGesture) {
        if (previousGesture.distance > 5) zoom(clamp(latest.distance / previousGesture.distance,.76,1.25));
        let angular = latest.angle - previousGesture.angle;
        if (Math.abs(angular) > Math.PI) angular -= Math.sign(angular) * Math.PI * 2;
        setView(view => ({...view,yaw:view.yaw-angular,x:view.x+latest.x-previousGesture.x,y:view.y+latest.y-previousGesture.y}));
      }
      gesture.current = latest;
      return;
    }
    const dx = point.x - previous.x, dy = point.y - previous.y;
    const rotate = event.shiftKey || (event.buttons & 2);
    setView(v => rotate ? {...v,yaw:v.yaw+dx*.01,pitch:v.pitch+dy*.013}
      : {...v,x:clamp(v.x+dx,-size.w*3,size.w*3),y:clamp(v.y+dy,-size.h*3,size.h*3)});
  }
  function up(event: ReactPointer<HTMLDivElement>) {
    fingers.current.delete(event.pointerId);
    gesture.current = null;
  }

  const previewTrack=useMemo(()=>{
    if(!plan)return undefined;
    const orbitIndex=plan.legs.findIndex(leg=>leg.motion?.phase==='orbitalInsertion');
    const index=Math.max(0,orbitIndex);
    const time=plan.boarding+plan.legs.slice(0,index).reduce((total,leg)=>total+leg.duration,0)+(plan.legs[index]?.duration??0)*.56;
    return trackPlan(plan,time);
  },[plan]);
  const navTrack=track??previewTrack;
  const routeOverview=useMemo(()=>modelFor(level,pickup,destination,plan,layers),[level,pickup,destination,plan,layers,catalogRevision]);
  const navModel=useMemo(()=>navigating&&plan&&navTrack?navigationModel(plan,navTrack,layers):undefined,[navigating,plan,navTrack,layers]);
  const model=navModel??routeOverview;
  const visibleTrack=navModel?navTrack:track;
  const focused = !navModel && follow && track ? model.locate(track.position) : undefined;
  const w = size.w || 720, h = size.h || 520;
  const project = useMemo(() => navModel?chaseProjection(w,h,view.zoom)
    : projection(w,h,plan?{...view,pitch:0}:view,focused),[w,h,view,focused,!!navModel,!!plan]);
  const geometry = useMemo(() => segmentList(model.lines,project,w,h),[model,project,w,h]);
  const dots = useMemo(()=>model.markers.filter(marker=>marker.kind==='gate'||marker.kind==='station'||marker.kind==='ship')
    .map(marker=>({...project(marker.position),color:marker.kind==='gate'?'#9e96f4':'#92d3f5'}))
    .filter(point=>!point.clipped&&point.x>=0&&point.x<=w&&point.y>=0&&point.y<=h),[model,project,w,h]);

  useEffect(() => {
    if (!visible || !size.w || !size.h) return;
    const paint = () => {
      if (document.hidden) return;
      if (mode === '3d' && object.current) {
        try {object.current.render(size.w,size.h,geometry,dots);}
        catch {resetRender();}
      } else if (fallback.current) drawFallback(fallback.current,size.w,size.h,geometry,dots);
    };
    const frame = requestAnimationFrame(paint);
    document.addEventListener('visibilitychange',paint);
    return () => {cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',paint);};
  },[mode,geometry,dots,size,visible,resetRender]);

  const shipPoint = visibleTrack && plan ? project(model.locate(visibleTrack.position)) : undefined;
  const facing = visibleTrack?.heading && shipPoint ? project(model.locate(visibleTrack.heading)) : undefined;
  const heading = navigating ? -45 : facing && shipPoint ? Math.atan2(facing.y-shipPoint.y,facing.x-shipPoint.x) * 180 / Math.PI + 45 : 12;
  const activeSource = model.markers.find(m => m.body?.id === pickup.bodyId && m.kind === 'body');
  const portPin = activeSource ? project(activeSource.position) : undefined;
  const markerScale = w < 520 ? .62 : w < 740 ? .84 : 1;
  const inFrame = (x: number,y: number) => x >= -28 && x <= w + 28 && y >= -28 && y <= h + 28;
  const bodyMarkers = model.markers.filter(marker=>marker.kind==='body');
  const bodyOrder = (id:string) => id===pickup.bodyId ? 0 : id===destination?.bodyId ? 1 : 2;
  bodyMarkers.sort((a,b)=>bodyOrder(a.id)-bodyOrder(b.id));
  const visibleBodies = new Set<string>();
  const visibleLabels = new Set<string>();
  const markerCenters:{x:number;y:number}[]=[];
  const labelBounds:ScreenBounds[]=[];
  const compactChart = w < 560;
  for (const marker of bodyMarkers) {
    const {x,y,z,clipped}=project(marker.position);
    if(clipped || !inFrame(x,y))continue;
    const priority=bodyOrder(marker.id)<2;
    if(level>=2&&!priority&&markerCenters.some(point=>Math.hypot(x-point.x,y-point.y)<19))continue;
    visibleBodies.add(marker.id);
    markerCenters.push({x,y});
    if(marker.id === pickup.bodyId) continue;
    if(level<2 && !compactChart) {visibleLabels.add(marker.id);continue;}
    const diameter=(marker.size??27)*markerScale*clamp(view.zoom,.65,1.6)*clamp(1+z*.14,.7,1.3);
    const width=Math.min(151,Array.from(body(marker.body)).reduce((sum,c)=>sum+(c.charCodeAt(0)>255?12:6.6),0));
    const top=y+Math.max(8,diameter*.38);
    const label={left:x-width/2-4,right:x+width/2+4,top,bottom:top+16};
    const missesLabel = (existing:ScreenBounds) => existing.right<label.left||existing.left>label.right||
      existing.top>label.bottom||existing.bottom<label.top;
    const clearsControls = !compactChart || size.controls.every(missesLabel);
    if((priority || labelBounds.every(missesLabel)) && clearsControls &&
      label.left>=1 && label.right<=w-1 && top>(compactChart?0:51) && top<h-20) {
      visibleLabels.add(marker.id);
      labelBounds.push(label);
    }
  }
  const selectedScale = level === 1 && !SOLAR_IDS.includes(pickup.bodyId) ? 'scaleOtherSystem' : SCALES[level];
  const selectedScaleName = t(selectedScale);
  const gateName = (id: string) => id.replace(/-(?:active-)?exit$|-active$/,'');
  const changeLevel = (next: number) => {setLevel(next);setView(BASE);setFollow(false);setPopover(null);};
  const chooseScene = (next:'map'|'navigation')=>{setScene(next);setView(BASE);setFollow(false);setPopover(null);};
  const changeZoom = (factor:number)=>navigating?setView(current=>({...current,zoom:clamp(current.zoom*factor,.68,1.75)})):zoom(factor);
  const layerLabels: Record<keyof typeof layers,Message> = {lanes:'layerLanes',ships:'shipLayer',hazards:'layerHazards',gates:'layerGates'};
  const laneConditions:RouteCondition[]=['slow','congested','severe','closed'];
  const usedConditions=new Set([...plan?.legs.map(leg=>leg.condition)??[],...plan?.branches?.map(branch=>branch.condition)??[]]);

  return <section className="star-map" aria-label={t('map')} ref={region} data-map-mode={mode}
    data-map-scene={navigating?'navigation':plan?'top-down':'explore'}
    data-route-conditions={laneConditions.filter(condition=>usedConditions.has(condition)).join(' ')}>
    <div className="chart-space" />
    <canvas key={attempt} ref={surface} className={'map-canvas ' + (mode === '3d' ? '' : 'canvas-hidden')} aria-hidden="true" />
    <canvas ref={fallback} className={'map-canvas ' + (mode === '2d' ? '' : 'canvas-hidden')} aria-hidden="true" />
    <div className="chart-hit" data-testid="chart-gesture" ref={input} role="img" aria-label={t('chartDesc')}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onContextMenu={e=>e.preventDefault()} />
    {model.markers.map((marker,index) => {
      const {x,y,z,clipped} = project(marker.position);
      if (clipped || !inFrame(x,y)) return null;
      const style = {left:x,top:y,zIndex:Math.round(12 + clamp(z,-1,1)*3)} as CSSProperties;
      if (marker.kind === 'ship') return <span key={marker.id} className="map-marker nearby-ship" style={style} title={t('shipLayer')}><Navigation size={13}/></span>;
      if (marker.kind === 'hazard') return <span key={marker.id} className="map-marker hazard-marker" style={{...style,'--zone-size':(marker.radius ?? .07) * Math.min(w / 2.5,h / 1.87) * view.zoom * 2 + 'px'} as CSSProperties}
        title={marker.body ? body(marker.body) : t('hazardLine')}><span /><TriangleAlert size={15}/></span>;
      if (marker.kind === 'gate') return <button key={marker.id+index} className="map-marker gate-marker" style={style} type="button" onClick={()=>onGate(gateName(marker.id))} title={gateName(marker.id)}
        aria-label={t('gate') + ' ' + gateName(marker.id)}><CircleDot size={17}/></button>;
      if (marker.kind === 'station') return <span key={marker.id} className="map-marker station-marker" style={style} title={t('station')}><Satellite size={14}/></span>;
      if (marker.kind === 'waypoint') return <span key={marker.id} className="map-marker corridor-waypoint"
        style={{...style,color:LINE_STYLES[routeStyle(marker.condition)].color}} title={marker.phase?t(marker.phase):t('directions')}/>;
      if (!visibleBodies.has(marker.id)) return null;
      const artSize = Math.round(Math.max(11,(marker.size ?? 27) * markerScale * clamp(view.zoom,.65,1.6) * clamp(1+z*.14,.7,1.3)));
      const name = body(marker.body);
      const pickupBody = marker.body?.id === pickup.bodyId;
      return <button key={marker.id} style={{...style,'--object-size':artSize+'px'} as CSSProperties}
        className={'map-marker planet-marker ' + (pickupBody ? ' planet-current' : '') + ' planet-' + marker.id}
        type="button" title={name} aria-label={name} onClick={()=>onBody(marker.id)}>
        <BodyArt id={marker.id} size={artSize}/>
        {visibleLabels.has(marker.id)&&<span className="chart-name">{name}</span>}
      </button>;
    })}
    {portPin && !plan && inFrame(portPin.x,portPin.y) && <button type="button" className="map-pickup" style={{left:portPin.x,top:portPin.y}} onClick={()=>onBody(pickup.bodyId)}>
      <span className="map-pin-icon"><MapPin size={15}/></span><span><small>{t('pickup')}</small><strong>{names(pickup.names)}</strong></span>
    </button>}
    {!navigating && plan && plan.legs.length > 0 && [plan.legs[0].from,plan.legs[plan.legs.length-1].to].map((item,index) => {
      const p = project(model.locate(item));
      if (!inFrame(p.x,p.y)) return null;
      return <span key={index} className={'map-marker endpoint '+(index ? 'endpoint-end' : '')} style={{left:p.x,top:p.y}} title={t(index ? 'dropoff' : 'pickup')}><MapPin size={14}/></span>;
    })}
    {shipPoint && inFrame(shipPoint.x,shipPoint.y) && <span className={'map-marker tracking-ship ' + (visibleTrack?.phase === 'jumping' ? 'ship-jump' : '')}
      style={{left:shipPoint.x,top:shipPoint.y}} title={t('activeShip')}><Navigation size={19} style={{transform:'rotate('+heading+'deg)'}} /></span>}
    <div className="map-top">
      <div className="map-title-stack"><div className="map-title">
        <div className="map-kicker"><Compass size={15}/><span>{t('map')}</span></div>
        <button type="button" aria-expanded={popover === 'scale'} className="map-scale" onClick={()=>setPopover(popover === 'scale' ? null : 'scale')} aria-label={t('mapScale')}>
          <span>{selectedScaleName}</span><span className="down-chevron" />
        </button>
        {popover === 'scale' && <div className="map-popover scale-popover">
          {SCALES.map((value,index)=><button type="button" key={value} className={index === level ? 'selected' : ''} onClick={()=>changeLevel(index)}>{t(value)}{index===level && <CircleDot size={13}/>}</button>)}
        </div>}
      </div>
      {plan&&<div className="map-scene-switch" role="group" aria-label={t('sceneMode')}>
        <button type="button" aria-pressed={!navigating} onClick={()=>chooseScene('map')}><MapIcon size={14}/>{t('routeMap')}</button>
        <button type="button" aria-pressed={navigating} disabled={mode!=='3d'}
          title={mode!=='3d'?t('mapFallback'):undefined} onClick={()=>chooseScene('navigation')}><Navigation size={14}/>{t('navScene')}</button>
      </div>}</div>
      <div className="map-top-actions">
        <button type="button" className={'traffic-pill '+(traffic.event === 'normal' ? '' : 'traffic-alert')} onClick={onTraffic}
          aria-label={t(traffic.event === 'normal' ? 'normalShort' : 'trafficShort')}>
          <span className="traffic-dot" aria-hidden="true"/><span className="traffic-label">{t(traffic.event === 'normal' ? 'normalShort' : 'trafficShort')}</span>
        </button>
        <LayerButton label={t('mapLayers')} onClick={()=>setPopover(popover === 'layers' ? null : 'layers')} pressed={popover === 'layers'}><Layers3 size={17}/></LayerButton>
        {popover === 'layers' && <div className="map-popover layers-popover">
          {(Object.keys(layers) as (keyof typeof layers)[]).map(key=><label key={key}><input type="checkbox" checked={layers[key]} onChange={e=>setLayers({...layers,[key]:e.target.checked})}/>{t(layerLabels[key])}</label>)}
        </div>}
      </div>
    </div>
    <div className="map-right-controls">
      <div className="map-control-group">
        <LayerButton label={t('zoomIn')} onClick={()=>changeZoom(1.31)}><Plus size={19}/></LayerButton>
        <LayerButton label={t('zoomOut')} onClick={()=>changeZoom(.765)}><Minus size={19}/></LayerButton>
      </div>
      {!navigating&&<LayerButton label={t('rotate')} onClick={()=>{setFollow(false);setView(v=>({...v,yaw:v.yaw+.32,pitch:v.pitch+.12}));}}><Compass size={18}/></LayerButton>}
      <LayerButton label={t('recenter')} onClick={()=>changeLevel(desiredLevel)}><LocateFixed size={18}/></LayerButton>
      {track && !navigating && <LayerButton label={t(follow?'following':'follow')} pressed={follow} onClick={()=>{setView(BASE);setFollow(!follow);}}><Crosshair size={17}/></LayerButton>}
    </div>
    <div className="map-bottom">
      <div className={'map-legend '+(keyOpen?'key-open':'')}>
        <button type="button" onClick={()=>setKeyOpen(!keyOpen)} aria-expanded={keyOpen}><Waypoints size={15}/>{t('legend')}</button>
        <ul>
          <li><i className="legend-route"/>{t('safeLine')}</li><li><i className="legend-wormhole"/>{t('gateLine')}</li><li><i className="legend-hazard"/>{t('hazardLine')}</li>
          {plan&&laneConditions.filter(condition=>keyOpen||usedConditions.has(condition)).map(condition=>
            <li key={condition}><i className="legend-condition" style={{borderColor:LINE_STYLES[routeStyle(condition)].color}}/>{t(conditionLabels[condition])}</li>)}
        </ul>
      </div>
      {navigating&&navTrack&&<div className="nav-hud">
        <small>{t(track?'phaseNow':'navPreview')}</small><strong>{t(navTrack.phase)}</strong>
        {navTrack.speedKmS!==undefined&&<span>{n(navTrack.speedKmS,2)} {t('kilometersPerSecond')}</span>}
        {(track || navTrack.speedKmS===undefined)&&<span>{t('remainingTime')} · {duration(navTrack.remainingMinutes)}</span>}
      </div>}
      <div className="map-meta">
        <span className="map-scale-caption">{t(!navigating&&plan?'phaseScale':MAP_KEYS[level])}</span>
        <span className="scale-ruler" />
        {lost && quality !== '2d'
          ? <button type="button" className="map-mode" onClick={()=>{setAttempt(i=>i+1);setLost(false);}} aria-label={t('reloadMap')} title={t('mapFallback')}><RotateCw size={12}/>{t('map2d')}</button>
          : <span className="map-mode"><Radio size={12}/>{t(mode==='3d'?'map3d':'map2d')}</span>}
      </div>
    </div>
    {track?.phase === 'jumping' && <div className="jump-wash" aria-hidden="true" />}
  </section>;
}
