import { AdditiveBlending, AmbientLight, BoxGeometry, Color, ConeGeometry, DirectionalLight, DynamicDrawUsage,
  Group, IcosahedronGeometry, InstancedMesh, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera, Quaternion,
  Scene, TorusGeometry, Vector3, type BufferGeometry, type Material, type WebGLRenderer } from 'three';
import { getBody } from '../data/catalog.ts';
import type { Immersion } from '../data/immersion.ts';
import { clamp, distance, KM_LY } from '../engines/geometry.ts';
import { STATIONS } from '../engines/network.ts';
import type { Track } from '../engines/simulation.ts';
import { legPath, sampleLeg } from '../engines/trajectory.ts';
import type { Body, Plan, Port, Service, Speed, Status, Traffic, Vec } from '../types.ts';
import { flightFeedback, flightGalaxy, flightScene, fleetPosition, trafficPace, type RideCamera } from './flightState.ts';
import { LINE_STYLES, routeStyle, type View } from './model.ts';
import { flightHeading } from './navigation.ts';
import { BODY_TILES, createBodyPool, createDust, createShip, createSky, noise } from './spaceAssets.ts';

export type FlightFrame={
  plan:Plan; track:Track; status?:Status; pickup:Port; destination?:Port; service:Service; playback:Speed;
  traffic:Traffic; view:RideCamera; control:View; settings:Immersion; reduced:boolean; low:boolean;
  layers:{lanes:boolean;ships:boolean;hazards:boolean;gates:boolean}; playing:boolean;
};

const NORTH=new Vector3(0,1,0);
const theme={boarding:'#33527c',launch:'#31527b',orbit:'#305589',escape:'#284368',merge:'#2d5575',
  cruise:'#274467',assist:'#52618b',traffic:'#524761',hazard:'#71405d',gate:'#42376c',
  transit:'#6e509e',exit:'#4f617d',warp:'#323f7e',arrival:'#455b78',capture:'#3f5676'};
const bodyTones:Record<string,string>={sun:'#ffc76c',mercury:'#aaa5a3',earth:'#5d91d3',mars:'#e78158',
  jupiter:'#d4a278',io:'#e0c477',titan:'#b99058','sgr-a':'#f3a478','m87-black-hole':'#dd8ef1',m31:'#88c9f4'};
function axes(out:Vector3,point:Vec,origin:Vec,unit:number) {
  return out.set((point[0]-origin[0])/unit,(point[2]-origin[2])/unit,(origin[1]-point[1])/unit);
}
function pool(geometry:BufferGeometry,material:MeshBasicMaterial,count:number) {
  const mesh=new InstancedMesh(geometry,material,count);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);mesh.frustumCulled=false;mesh.count=0;
  mesh.setColorAt(0,new Color(0xffffff));mesh.instanceColor!.setUsage(DynamicDrawUsage);
  return mesh;
}
function uploaded(mesh:InstancedMesh,count:number) {
  mesh.count=count;mesh.instanceMatrix.needsUpdate=true;
  if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
}

export function createFlightRenderer(renderer:WebGLRenderer) {
  const scene=new Scene(), camera=new PerspectiveCamera(59,1,.025,170);
  const cameraTarget=new PerspectiveCamera(), light=new DirectionalLight(0xd2e6ff,3.6);
  light.position.set(-4,6,1);scene.add(light,new AmbientLight(0x9db7dd,1.55));
  const sky=createSky(), orbs=createBodyPool(), dust=createDust(), vehicle=createShip();
  const particles=new Group(), streaks=new LineSegments(dust.streakGeometry,dust.streakMaterial);
  streaks.frustumCulled=false;
  particles.add(dust.dots,streaks);
  const lightMaterial=(opacity:number)=>new MeshBasicMaterial({color:0xffffff,transparent:true,opacity,depthWrite:false});
  const route=pool(new BoxGeometry(1,1,1),lightMaterial(.50),310);
  const trackLights=pool(new BoxGeometry(1,1,1),lightMaterial(.92),120);
  const fleet=pool(new ConeGeometry(.09,.32,4),new MeshBasicMaterial({color:0xffffff}),12);
  let rubble:InstancedMesh|undefined,tunnel:InstancedMesh|undefined;
  const portal=new Group();
  const portalRim=new Mesh(new TorusGeometry(.87,.027,8,60),new MeshBasicMaterial({color:0xa496f4}));
  const portalOuter=new Mesh(new TorusGeometry(.99,.012,6,48),new MeshBasicMaterial({color:0x6d75b1}));
  portal.add(portalRim,portalOuter);
  const station=new Group();
  const portRing=new Mesh(new TorusGeometry(.59,.037,8,36),new MeshBasicMaterial({color:0x83b6d0}));
  const portRail=new Mesh(new BoxGeometry(1.3,.14,.26),new MeshStandardMaterial({color:0x7593a5,roughness:.58}));
  station.add(portRing,portRail);
  scene.add(sky.group,...orbs.bodies,particles,route,trackLights,fleet,portal,station,vehicle.ship);

  const forward=new Vector3(),right=new Vector3(),up=new Vector3(),radial=new Vector3(),a=new Vector3(),b=new Vector3(),
    offset=new Vector3(),look=new Vector3(),axis=new Vector3(),local=new Vector3();
  const pose=new Object3D(), attitude=new Quaternion(), startingAttitude=new Quaternion(), vesselBasis=new Matrix4();
  const tint=new Color(),regionTint=new Color();
  const freeForward=new Vector3(),freeRight=new Vector3(),freeUp=new Vector3();
  let lastView:RideCamera|undefined,lastScene:string|undefined,lastTime=0,unit=0,motion=0,initial=true;

  function lights(points:readonly Vec[],origin:Vec,relative:number,color:string,width:number,laneOffset:number,start:number,dashed:boolean) {
    let count=start;
    tint.set(color);
    for(let index=1;index<points.length && count<route.instanceMatrix.count;index++){
      if(dashed && index%2===0)continue;
      axes(a,points[index-1],origin,relative).addScaledVector(right,laneOffset);
      axes(b,points[index],origin,relative).addScaledVector(right,laneOffset);
      if(a.lengthSq()>750 && b.lengthSq()>750)continue;
      axis.subVectors(b,a);
      const length=axis.length();
      if(length<.00001)continue;
      pose.position.copy(a).addScaledVector(axis,.5);
      pose.quaternion.setFromUnitVectors(NORTH,axis.multiplyScalar(1/length));
      pose.scale.set(width,length,width);
      pose.updateMatrix();route.setMatrixAt(count,pose.matrix);route.setColorAt(count++,tint);
    }
    return count;
  }

  function render(width:number,height:number,frame:FlightFrame,now:number) {
    const {plan,track,status,pickup,destination,service,playback,traffic,view,control,settings,layers,playing}=frame;
    const type=flightScene(track,status,traffic.event), feedback=flightFeedback(track,type,service,playback,status);
    const transitFx=type==='transit'?settings.jumpEffects/1.65:1;
    const reduced=frame.reduced, low=frame.low;
    const dt=lastTime?clamp((now-lastTime)/1000,.001,.065):.030;
    lastTime=now;
    const index=Math.max(0,Math.min(track.legIndex,plan.legs.length-1));
    const active=track.leg??plan.legs[index];
    const neighbors=plan.legs.slice(Math.max(0,index-1),index+5);
    const well=active?.motion?.gravity;
    const approach=active?.motion?.terminal;
    const landmark=well && active?.motion?.phase!=='stellarDeparture';
    const origin=track.position;
    const legRange=active?.distanceLy || neighbors.find(leg=>leg.distanceLy>0)?.distanceLy || plan.referenceLy*.1 || 1e-7;
    const targetUnit=Math.max(1e-14,Math.abs(origin[0])*Number.EPSILON*6,
      landmark ? well.surfaceRadiusKm*.80*KM_LY : legRange*(approach?.length?1.06:.23));
    if(initial||type==='exit'&&lastScene!=='exit'||unit/targetUnit>80||targetUnit/unit>80)unit=targetUnit;
    else unit*=Math.pow(targetUnit/unit,1-Math.exp(-dt*3.5));

    const heading=flightHeading(plan,track);
    forward.set(heading[0],heading[2],-heading[1]);
    if(landmark)axes(radial,origin,well.center,unit).normalize();
    else radial.copy(NORTH);
    if(Math.abs(radial.dot(forward))>.96)radial.set(.19,1,.22);
    right.crossVectors(forward,radial).normalize();
    if(right.lengthSq()<.01)right.crossVectors(forward,axis.set(1,0,0)).normalize();
    up.crossVectors(right,forward).normalize();
    attitude.setFromRotationMatrix(vesselBasis.makeBasis(right,up,axis.copy(forward).negate()));
    startingAttitude.slerp(attitude,initial?1:1-Math.exp(-dt*13));

    const distanceFactor=1/Math.max(.64,control.zoom);
    if(view==='free') {
      if(lastView!=='free'){freeForward.copy(forward);freeRight.copy(right);freeUp.copy(up);}
      const yaw=control.yaw+.52,pitch=clamp(control.pitch+.48,-.82,1.22);
      offset.copy(freeForward).multiplyScalar(-Math.cos(yaw)*Math.cos(pitch)*2.6)
        .addScaledVector(freeRight,Math.sin(yaw)*Math.cos(pitch)*2.6).addScaledVector(freeUp,Math.sin(pitch)*2.6).multiplyScalar(distanceFactor);
      look.copy(freeForward).multiplyScalar(.40);
    } else if(view==='passenger') {
      offset.copy(forward).multiplyScalar(.19).addScaledVector(up,.11);look.copy(forward).multiplyScalar(5);
    } else if(view==='navigation') {
      offset.copy(forward).multiplyScalar(-1.75*distanceFactor).addScaledVector(up,1.08*distanceFactor).addScaledVector(right,-.19);
      look.copy(forward).multiplyScalar(2.0).addScaledVector(up,.05);
    } else {
      offset.copy(forward).multiplyScalar(-1.78*distanceFactor).addScaledVector(up,.77*distanceFactor).addScaledVector(right,-.29);
      look.copy(forward).multiplyScalar(2.2).addScaledVector(up,.09);
    }
    if(type==='boarding' && view!=='passenger' && view!=='free')offset.addScaledVector(right,-.18).addScaledVector(up,.19);
    if(settings.cameraShake&&!reduced&&playing) {
      const vibration=feedback.transit*transitFx*.012+Math.min(.005,Math.abs(feedback.acceleration)*.001);
      offset.addScaledVector(right,Math.sin(now*.018)*vibration);
    }
    cameraTarget.position.copy(offset);cameraTarget.up.copy(view==='free'?freeUp:up);cameraTarget.lookAt(look);
    const blend=initial?1:1-Math.exp(-dt*(view!==lastView?5.5:9));
    camera.position.lerp(cameraTarget.position,blend);
    camera.quaternion.slerp(cameraTarget.quaternion,blend);
    camera.aspect=width/Math.max(1,height);
    const baseFov=view==='passenger'?65:view==='navigation'?58:61;
    const portrait=height/width>1.0?5:0;
    const fov=baseFov+portrait+(reduced?0:feedback.streaks*9*transitFx)-Math.log(control.zoom)*6;
    camera.fov+=(fov-camera.fov)*(initial?1:1-Math.exp(-dt*7));
    camera.setViewOffset(width,height,-clamp(control.x,-width*.28,width*.28),-clamp(control.y,-height*.28,height*.28),width,height);
    sky.group.position.copy(camera.position);
    if(settings.dynamicSpace)sky.group.quaternion.identity();
    else sky.group.quaternion.copy(camera.quaternion);
    regionTint.set(transitFx?theme[type]:theme.gate);
    if(type==='exit' || type==='warp') {
      const galaxy=flightGalaxy(origin,pickup,destination)?.en;
      if(galaxy && galaxy!=='Milky Way')regionTint.set(0x635d94);
      else if(!galaxy) regionTint.set(0x443a69);
    }
    sky.tint.lerp(regionTint,initial?1:1-Math.exp(-dt*3));
    sky.stars.geometry.setDrawRange(0,low?380:820);

    vehicle.ship.visible=view!=='passenger';
    vehicle.ship.quaternion.copy(startingAttitude);
    vehicle.ship.scale.setScalar(view==='navigation'?.45:.62);
    for(const plume of vehicle.flames) {
      plume.visible=settings.engineTrail&&!reduced&&transitFx>0&&feedback.intensity>.025;
      plume.scale.y=.43+feedback.intensity*.95;
      plume.material.uniforms.thrust.value=feedback.intensity*.86;
    }

    const jump=type==='transit'?track.jumpProgress??0:0;
    const canAnimate=playing&&settings.dynamicSpace&&!reduced;
    if(canAnimate && type!=='transit')motion=(motion+dt*feedback.intensity*feedback.playbackScale*.135)%1000;
    const strength=canAnimate&&settings.speedLines ? feedback.streaks*(view==='navigation'?.62:1)*transitFx : 0;
    dust.dots.visible=settings.dynamicSpace&&!reduced&&transitFx>0&&(feedback.intensity>.01||playing);
    dust.dots.geometry.setDrawRange(0,low?145:460);
    streaks.visible=strength>.04;
    streaks.geometry.setDrawRange(0,low?82:240);
    particles.quaternion.copy(startingAttitude);
    dust.uniforms.travel.value=type==='transit'?jump*2.8:motion;
    dust.uniforms.intensity.value=canAnimate?feedback.intensity:0;
    dust.uniforms.phase.value=type==='transit'?1:0;
    dust.streakMaterial.uniforms.strength.value=strength;

    let segments=0, beaconCount=0, shipCount=0, rings=0, rockCount=0;
    if(type!=='transit') {
      for(const leg of neighbors){
        if(leg.gateId)continue;
        const points=legPath(leg);
        const color=LINE_STYLES[routeStyle(leg.condition)].color;
        segments=lights(points,origin,unit,color,view==='navigation'?.018:.011,0,segments,false);
        if(layers.lanes){
          segments=lights(points,origin,unit,color,.007,.27,segments,true);
          segments=lights(points,origin,unit,color,.007,-.27,segments,true);
        }
      }
      if(layers.lanes)for(const branch of plan.branches??[]){
        if(branch.condition==='smooth')continue;
        segments=lights(branch.path,origin,unit,LINE_STYLES[routeStyle(branch.condition)].color,.009,0,segments,true);
      }
      if(active&&!active.gateId&&active.distanceLy>0 && layers.lanes) {
        const intervals=Math.max(2,Math.min(450,Math.ceil(active.distanceLy/unit/.31)));
        const fraction=track.distanceProgress??0;
        const near=Math.floor(fraction*intervals);
        tint.set(LINE_STYLES[routeStyle(active.condition)].color);
        for(let slot=Math.max(0,near-3);slot<=Math.min(intervals,near+(low?14:26));slot++){
          const mark=sampleLeg(active,slot/intervals);
          axes(a,mark.position,origin,unit);
          if(a.lengthSq()>230)continue;
          for(const side of [-1,1]){
            pose.position.copy(a).addScaledVector(right,side*.29).addScaledVector(up,.033);
            pose.scale.set(.033,.082,.033);pose.quaternion.copy(startingAttitude);
            pose.updateMatrix();trackLights.setMatrixAt(beaconCount,pose.matrix);trackLights.setColorAt(beaconCount++,tint);
          }
        }
      }
      if(layers.ships&&active?.corridor&&!active.gateId&&active.distanceLy>0){
        const pace=trafficPace[active.condition??'smooth'];
        const amount=type==='traffic'?(low?5:9):(low?3:5);
        for(let slot=0;slot<amount;slot++){
          const along=fleetPosition(active,track.legMinute,slot,amount);
          const mark=sampleLeg(active,along);
          axes(a,mark.position,origin,unit);
          if(a.lengthSq()>320)continue;
          pose.position.copy(a).addScaledVector(right,(slot%2===0?1:-1)*(.20+slot%3*.095)).addScaledVector(up,.07);
          axes(b,mark.heading??active.to,mark.position,unit).normalize();
          pose.quaternion.setFromUnitVectors(NORTH,b.lengthSq()>.1?b:forward);
          const scale=.38+slot%3*.11;
          pose.scale.setScalar(scale);pose.updateMatrix();
          fleet.setMatrixAt(shipCount,pose.matrix);fleet.setColorAt(shipCount++,tint.set(pace<.6?'#ffaf76':'#9bd3ee'));
        }
      }
      const belt=layers.hazards&&plan.zones.find(zone=>zone.id==='asteroid');
      if(belt&&distance(belt.center,origin)<unit*22+belt.radius) {
        if(!rubble){rubble=pool(new IcosahedronGeometry(1,0),lightMaterial(.63),32);scene.add(rubble);}
        axes(a,belt.center,origin,unit);
        const spread=belt.radius/unit;
        for(let slot=0;slot<(low?12:32);slot++){
          const angle=noise(slot+2001)*Math.PI*2,span=spread*(.22+noise(slot+2021)*.7);
          pose.position.copy(a).addScaledVector(right,Math.cos(angle)*span).addScaledVector(forward,Math.sin(angle)*span)
            .addScaledVector(up,(noise(slot+2041)-.5)*spread*.39);
          const size=clamp(spread*(.015+noise(slot+2072)*.05),.02,.35);
          pose.scale.set(size,size*.76,size*.93);pose.rotation.set(angle*.37,angle,angle*.22);
          pose.updateMatrix();rubble.setMatrixAt(rockCount,pose.matrix);rubble.setColorAt(rockCount++,tint.set('#a89082'));
        }
      }
    } else if(settings.jumpEffects && !reduced) {
      if(!tunnel){
        tunnel=pool(new TorusGeometry(1,.012,5,56),new MeshBasicMaterial({
          color:0xffffff,transparent:true,opacity:.55,blending:AdditiveBlending,depthWrite:false,
        }),36);
        scene.add(tunnel);
      }
      const detail=low?14:settings.jumpEffects===2?34:24;
      for(let slot=0;slot<detail;slot++){
        const depth=.36+((slot/detail+1-jump*2.4%1)%1)*17;
        pose.position.copy(forward).multiplyScalar(depth).addScaledVector(right,Math.sin(depth*.34+jump*7)*.38)
          .addScaledVector(up,Math.cos(depth*.25+jump*6)*.34);
        pose.quaternion.copy(startingAttitude);
        const radius=1.30+Math.sin(depth*.44-jump*9)*.24;
        pose.scale.set(radius,radius*(.82+Math.sin(depth*.20)*.12),1);
        pose.updateMatrix();tunnel.setMatrixAt(rings,pose.matrix);tunnel.setColorAt(rings++,tint.set(slot%3===0?'#83cbff':'#a580f8'));
      }
    }
    uploaded(route,segments);uploaded(trackLights,beaconCount);uploaded(fleet,shipCount);
    if(rubble)uploaded(rubble,rockCount);
    if(tunnel)uploaded(tunnel,rings);

    const gate=plan.legs.slice(index,index+4).find(leg=>leg.gateId);
    portal.visible=false;
    if(gate&&layers.gates&&type!=='transit') {
      axes(portal.position,type==='exit'?gate.to:gate.from,origin,unit);
      if(portal.position.lengthSq()<105) {
        const landed=portal.position.lengthSq()<.10;
        if(landed)portal.position.addScaledVector(forward,type==='exit'?-.52:.90);
        portal.quaternion.copy(startingAttitude);portal.scale.setScalar(type==='gate'?.55:.40);
        portal.visible=true;
      }
    }
    station.visible=false;
    if(type==='boarding'||type==='capture'||track.phase==='refuel'){
      const berth=type==='boarding'?pickup.position:track.phase==='refuel'?active?.to:destination?.position;
      if(berth){
        axes(station.position,berth,origin,unit).addScaledVector(right,.54).addScaledVector(up,-.18);
        station.quaternion.copy(startingAttitude);station.scale.setScalar(.43);
        station.visible=station.position.lengthSq()<62;
      }
    } else if(layers.lanes && (type==='cruise'||type==='warp')){
      const stop=STATIONS.find(port=>distance(port.position,origin)<unit*3);
      if(stop){axes(station.position,stop.position,origin,unit);station.quaternion.copy(startingAttitude);station.scale.setScalar(.4);station.visible=true;}
    }

    let visibleBodies=0;
    let bodyHint='';
    sky.lens.radius.value=0;
    const shown=new Set<string>();
    function drawBody(body:Body|undefined,center:Vec,visual:number,hazard=false) {
      if(visibleBodies>=orbs.bodies.length || (body && shown.has(body.id)))return;
      axes(local,center,origin,unit);
      if(local.lengthSq()<1e-12)return;
      const depth=local.length();
      if(local.dot(forward)<-3 && view!=='free')return;
      const object=orbs.bodies[visibleBodies++];
      if(body)shown.add(body.id);
      const star=body && ['star','binary','redDwarf','whiteDwarf','neutron','pulsar'].includes(body.objectType);
      const tile=body && BODY_TILES[body.id];
      const tileUniform=object.material.uniforms.tile.value;
      tileUniform.set(tile?.[0]??-1,tile?.[1]??-1);
      object.material.uniforms.kind.value=hazard?(body?.objectType==='blackHole'?2:3):star?1:0;
      object.material.uniforms.tone.value.set(bodyTones[body?.id??'']??(star?'#e1c49a':'#7d9ec7'));
      const optical=clamp(48/depth,0,1);
      object.position.copy(local).multiplyScalar(optical);object.quaternion.copy(camera.quaternion);
      object.scale.setScalar(Math.max(visual*optical,.084)*1.53);
      object.visible=true;
      if(body&&(body.id===pickup.bodyId||body.id===destination?.bodyId)) {
        bodyHint+=(bodyHint?',':'')+body.id+':'+(visual/depth).toFixed(4);
      }
      if(hazard&&body?.objectType==='blackHole'&&settings.dynamicSpace&&!low) {
        sky.lens.vector.copy(local).sub(camera.position).normalize();
        sky.lens.radius.value=clamp(visual/depth,.035,.19);
      }
    }
    if(type!=='transit'){
      const ids=[well?.bodyId,pickup.bodyId,destination?.bodyId,'sun',...(low?[]:['moon','saturn','jupiter','proxima'])];
      for(const id of ids) {
        const body=id?getBody(id):undefined;
        if(!body?.position)continue;
        const separation=distance(body.position,origin)/unit;
        const size=(body.radius??0)*KM_LY/unit;
        const primary=id===pickup.bodyId||id===destination?.bodyId;
        const prominence=primary?.095+Math.min(separation,35)*.028:.045+Math.min(separation,28)*.012;
        drawBody(body,body.position,clamp(Math.max(size,prominence),.065,32));
      }
      if(layers.hazards)for(const zone of plan.zones) {
        if(zone.sourceId==='sun'||distance(zone.center,origin)>unit*37+zone.radius)continue;
        const body=zone.sourceId?getBody(zone.sourceId):undefined;
        drawBody(body,zone.center,clamp(zone.radius/unit*.39,.23,3.6),true);
      }
    }
    for(let slot=visibleBodies;slot<orbs.bodies.length;slot++)orbs.bodies[slot].visible=false;
    const navigationHeading=Math.atan2(forward.x,-forward.z);
    lastView=view;lastScene=type;initial=false;
    renderer.render(scene,camera);
    return {scene:type,heading:navigationHeading,flow:canAnimate?feedback.intensity*transitFx:0,beacons:beaconCount,ships:shipCount,
      jump,rings,bodies:bodyHint};
  }
  return {render,dispose(){
    const geometry=new Set<BufferGeometry>(),materials=new Set<Material>();
    scene.traverse(object=>{
      if(object instanceof InstancedMesh)object.dispose();
      const drawable=object as Mesh;
      if(drawable.geometry)geometry.add(drawable.geometry);
      if(drawable.material)for(const mat of [drawable.material].flat())materials.add(mat);
    });
    geometry.forEach(entry=>entry.dispose());materials.forEach(entry=>entry.dispose());
    sky.dispose();orbs.dispose();
  }};
}
