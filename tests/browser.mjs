import assert from 'node:assert/strict';
import { access, mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { webkit } from 'playwright';
import { launchBrowser } from '../scripts/browser-launch.mjs';
import { legPath, pathClearance } from '../src/engines/trajectory.ts';

const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
const root=resolve('dist'),scope='/WarpGo/';
const hosted=process.env.WARPGO_TEST_URL ? new URL(process.env.WARPGO_TEST_URL) : null;
if (hosted && (hosted.protocol !== 'https:' || hosted.search || hosted.hash || !hosted.pathname.endsWith('/'))) {
  throw new Error('WARPGO_TEST_URL must be an HTTPS site root ending in /.');
}
const server=hosted ? null : createServer(async (req,res)=>{
  try {
    const path=new URL(req.url,'http://localhost').pathname;
    if (!path.startsWith(scope)) {res.writeHead(404).end();return;}
    const name=path.slice(scope.length)||'index.html';
    const location=resolve(root,name);
    if(!location.startsWith(root+sep)){res.writeHead(404).end();return;}
    let file=location,status=200;
    try {await access(file);} catch {
      if (name.includes('.') && !name.endsWith('.html')) {res.writeHead(404).end();return;}
      file=join(root,'404.html');status=404;
    }
    const body=await readFile(file);
    res.writeHead(status,{'Content-Type':mime[extname(file)]??'application/octet-stream'}).end(body);
  } catch {res.writeHead(500).end();}
});
await mkdir('test-results',{recursive:true});
if (server) await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
const base=hosted?.href ?? 'http://127.0.0.1:'+server.address().port+scope;
console.log('Testing '+base);
const browser=await launchBrowser();
let failed=false;
let currentPage;
const errors=[];
const summary=[];
const mobile=(width,height)=>({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true});
async function create(options={}) {
  const context=await browser.newContext({viewport:{width:1440,height:900},...options});
  const page=await context.newPage();
  currentPage=page;
  page.setDefaultTimeout(15000);
  page.on('pageerror',error=>errors.push(error.message));
  const response=await page.goto(base);
  assert.equal(response?.status(),200,'The homepage is publicly available');
  await page.getByRole('heading',{name:'下一站，去哪裡？'}).waitFor();
  return {page,context};
}
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const dialog=page=>page.getByRole('dialog');
const state=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('warpgo-v1')));
const status=(page,key)=>page.locator('[data-order-status="'+key+'"]');
const press=(locator,touch)=>touch?locator.tap():locator.click();
const travelNav=(page,name)=>page.locator('nav:visible').getByRole('link',{name,exact:true});
const active=db=>db.trips.find(trip=>trip.id===db.activeId);
async function pickBody(page,{query,title,port,pickup=false,touch=false}) {
  await press(button(page,pickup?'選擇上船點':'選擇下船點'),touch);
  await dialog(page).getByRole('textbox',{name:'搜尋',exact:true}).fill(query);
  await press(dialog(page).getByRole('button',{name:new RegExp('^'+title+'\\s')}),touch);
  await press(dialog(page).getByRole('button',{name:new RegExp('^'+port+'\\s')}),touch);
}
async function requestRide(page,touch=false) {
  await press(button(page,'呼叫飛船'),touch);
  await status(page,'boarding').waitFor();
  await press(button(page,'確認登船'),touch);
  await status(page,'traveling').waitFor();
}
async function settleRide(page,touch=false,rating=true) {
  await press(button(page,'快速完成'),touch);
  await payAndRate(page,touch,rating);
}
async function payAndRate(page,touch=false,rating=true) {
  await status(page,'arrived').waitFor();
  await press(button(page,'支付星元'),touch);
  await status(page,'paid').waitFor();
  if(rating){
    await press(button(page,'5 星'),touch);
    await press(button(page,'提交評價'),touch);
    await status(page,'completed').waitFor();
  }
}
async function checkDimensions(page,width) {
  const measured=await page.evaluate(()=>{
    const map = document.querySelector('.star-map').getBoundingClientRect();
    const panel = document.querySelector('.ride-panel').getBoundingClientRect();
    const nav = document.querySelector(window.innerWidth<900?'.mobile-nav':'.desktop-nav').getBoundingClientRect();
    const controls = document.querySelector('.map-right-controls').getBoundingClientRect();
    const scale = document.querySelector('.map-meta').getBoundingClientRect();
    const scaleObstructed = scale.width > 0 && scale.height > 0 && controls.left < scale.right &&
      controls.right > scale.left && controls.top < scale.bottom && controls.bottom > scale.top;
    return {width:document.documentElement.scrollWidth,inner:window.innerWidth,map:map.width,panel:panel.width,
      mapHeight:map.height,bottom:nav.bottom,height:window.innerHeight,scaleObstructed};
  });
  assert.equal(measured.inner,width);
  assert.ok(measured.width<=width+1,'page overflows at '+width);
  assert.ok(measured.map>200 && measured.mapHeight>=85 && measured.panel>235);
  assert.ok(measured.bottom<=measured.height+1,'navigation clipped at '+width);
  assert.equal(measured.scaleObstructed,false,'map controls cover the scale label at '+width);
}
async function checkNavigationLayout(page) {
  const measured=await page.evaluate(()=>{
    const box=selector=>document.querySelector(selector).getBoundingClientRect();
    const map=box('.star-map'),hud=box('.nav-hud');
    const overlap=(a,b)=>a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top;
    const controls=['.map-title-stack','.map-top-actions','.map-legend','.map-right-controls'];
    return {
      size:innerWidth+'×'+innerHeight,
      hudVisible:hud.width>0 && hud.left>=map.left && hud.right<=map.right && hud.top>=map.top && hud.bottom<=map.bottom,
      hudConflicts:controls.filter(control=>overlap(hud,box(control))),
      switchConflict:overlap(box('.map-scene-switch'),box('.map-top-actions')),
    };
  });
  assert.ok(measured.hudVisible,'3D phase readout is clipped at '+measured.size);
  assert.deepEqual(measured.hudConflicts,[],'3D phase readout overlaps controls at '+measured.size);
  assert.equal(measured.switchConflict,false,'3D mode switch overlaps traffic controls at '+measured.size);
}
async function stage(name,action) {
  if (process.env.WARPGO_BROWSER_CHECK && !name.includes(process.env.WARPGO_BROWSER_CHECK)) return;
  await action();
  summary.push(name);
  console.log('PASS '+name);
}
try {
  await stage('Responsive Chromium viewports 320×568, 375×667, 390×844, 393×852, 430×932, 768×1024, 1440×900 and landscape',async()=>{
    for(const [width,height] of [[320,568],[375,667],[390,844],[393,852],[430,932],[768,1024],[1440,900],[844,390]]) {
      const {page,context}=await create(width<900?mobile(width,height):{viewport:{width,height}});
      await page.locator('[data-map-mode]').waitFor();
      await checkDimensions(page,width);
      if(width===390||width===1440||width===320) {
        await page.waitForTimeout(450);
        await page.screenshot({path:'test-results/warpgo-'+width+'.png'});
      }
      if(width===320){
        await button(page,'規劃航線').tap();
        const input=dialog(page).getByRole('textbox',{name:'搜尋',exact:true});
        await input.fill('M104');
        await dialog(page).getByRole('button',{name:/^草帽星系 /}).waitFor();
        const box=await input.boundingBox();
        assert.ok(box.y>=0&&box.y+box.height<=height);
      }
      await context.close();
    }
  });
  await stage('3D phase readout and map controls on compact phones and in landscape',async()=>{
    for(const [width,height] of [[320,568],[375,667],[844,390]]) {
      const {page,context}=await create(mobile(width,height));
      await pickBody(page,{query:'Moon',title:'月球',port:'靜海太空港',touch:true});
      await page.locator('[data-map-mode="3d"]').waitFor();
      await button(page,'3D 領航').tap();
      await page.locator('[data-map-scene="navigation"]').waitFor();
      await checkNavigationLayout(page);
      if(width===320) {
        await button(page,'選擇顯示語言').tap();
        await button(dialog(page),'English').tap();
        await page.waitForFunction(()=>document.documentElement.lang==='en');
        await checkNavigationLayout(page);
        await page.setViewportSize({width,height:488});
        await checkNavigationLayout(page);
      }
      await context.close();
    }
  });
  await stage('A · Earth → Moon through launch, orbital flight, approach and docking',async()=>{
    const {page,context}=await create(mobile(390,844));
    await pickBody(page,{query:'Moon',title:'月球',port:'靜海太空港',touch:true});
    await page.getByRole('radio',{name:/^智能推薦/}).waitFor();
    const timeline=page.getByTestId('phase-timeline');
    assert.equal(await timeline.locator('[data-route-phase="orbitSpeed"]').count(),1);
    assert.equal(await timeline.locator('[data-route-phase="escapeSpeed"]').count(),1);
    assert.equal(await timeline.locator('[data-route-phase="capture"]').count(),1);
    await page.locator('[data-map-mode="3d"][data-map-scene="top-down"]').waitFor();
    await button(page,'3D 領航').tap();
    await page.locator('[data-map-scene="navigation"]').waitFor();
    await page.screenshot({path:'test-results/warpgo-navigation.png'});
    await requestRide(page,true);
    await page.locator('[data-map-scene="navigation"]').waitFor();
    const phases=page.locator('[data-flight-phase]');
    await phases.and(page.locator('[data-flight-phase="launch"]')).waitFor({state:'attached'});
    await page.getByLabel('模擬速度',{exact:true}).selectOption('1000');
    await phases.and(page.locator('[data-flight-phase="orbitalInsertion"],[data-flight-phase="orbitSpeed"],[data-flight-phase="orbitalRaise"],[data-flight-phase="escapeSpeed"]'))
      .first().waitFor({state:'attached'});
    await phases.and(page.locator('[data-flight-phase="approach"],[data-flight-phase="deceleration"],[data-flight-phase="capture"],[data-flight-phase="docking"]'))
      .first().waitFor({state:'attached'});
    await payAndRate(page,true);
    assert.equal((await state(page)).port.bodyId,'moon');
    await context.close();
  });
  await stage('B, H, I · Earth → Mars touch flight, pickup edit, reload and idempotent payment',async()=>{
    const {page,context}=await create(mobile(390,844));
    await pickBody(page,{query:'Earth',title:'地球',port:'太平洋軌道太空港',pickup:true,touch:true});
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('warpgo-v1'))?.port.id==='earth-pacific');
    assert.equal((await state(page)).port.id,'earth-pacific');
    await pickBody(page,{query:'地球',title:'地球',port:'香港星際太空港',pickup:true,touch:true});
    await pickBody(page,{query:'Mars',title:'火星',port:'奧林帕斯太空港',touch:true});
    await page.getByRole('radio',{name:/^智能推薦/}).waitFor();
    await page.locator('[data-map-scene="top-down"]').waitFor();
    await checkDimensions(page,390);
    await page.screenshot({path:'test-results/warpgo-route-overview.png'});
    await requestRide(page,true);
    await page.getByLabel('模擬速度',{exact:true}).selectOption('1');
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('warpgo-v1'))?.speed===1);
    const before=active(await state(page));
    assert.ok(before.plan.legs.some(leg=>leg.motion?.phase==='orbitalRaise'));
    assert.ok(before.plan.legs.some(leg=>leg.corridor?.startsWith('SOL-') && legPath(leg).length>2));
    await page.reload();
    await status(page,'traveling').waitFor();
    let restored=await state(page);
    assert.equal(active(restored).id,before.id);
    assert.deepEqual(active(restored).plan.legs,before.plan.legs);
    assert.equal(restored.ledger.length,1);
    await settleRide(page,true);
    await page.reload();
    await status(page,'completed').waitFor();
    restored=await state(page);
    assert.equal(restored.port.bodyId,'mars');
    assert.equal(active(restored).quote.fare.local,true);
    assert.equal(active(restored).rating,5);
    assert.equal(restored.ledger.filter(row=>row.type==='payment').length,1);
    assert.equal(restored.ledger.find(row=>row.type==='payment').cents,-active(restored).quote.fare.total);
    await travelNav(page,'訂單').tap();
    await page.getByRole('button',{name:/奧林帕斯太空港/}).tap();
    await dialog(page).getByRole('button',{name:'回放行程',exact:true}).tap();
    await page.getByRole('heading',{name:'回放行程',exact:true}).waitFor();
    assert.ok(await page.locator('#replay-progress').isVisible());
    await context.close();
  });
  await stage('C · Earth → Proxima Centauri through stellar escape and an interstellar corridor',async()=>{
    const {page,context}=await create();
    await pickBody(page,{query:'比邻星',title:'比鄰星',port:'曙光軌道站'});
    await requestRide(page);
    const trip=active(await state(page));
    assert.ok(trip.quote.referenceLy>4 && trip.quote.referenceLy<4.4);
    assert.equal(trip.quote.distanceType,'geometric');
    assert.ok(trip.quote.legs.some(leg=>leg.motion?.phase==='stellarDeparture'));
    assert.ok(trip.quote.legs.some(leg=>leg.corridor?.startsWith('IS-')));
    assert.ok(trip.quote.minutes>0 && trip.quote.fare.total>0);
    await settleRide(page);
    assert.equal((await state(page)).port.bodyId,'proxima');
    await context.close();
  });
  await stage('E · Galactic Centre observatory with verified 3D Sagittarius A* avoidance',async()=>{
    const {page,context}=await create(mobile(393,852));
    await pickBody(page,{query:'Sgr A*',title:'人馬座 A\\*',port:'銀心外環觀測站',touch:true});
    await page.getByRole('radio',{name:/^最快抵達/}).check();
    await requestRide(page,true);
    const plan=active(await state(page)).quote;
    assert.equal(plan.rejected.zoneId,'sgr-a');
    assert.ok(plan.detourLy>0);
    for(const leg of plan.legs.filter(leg=>!leg.gateId)) for(const zone of plan.zones) {
      assert.ok(pathClearance(zone.center,legPath(leg))>zone.radius);
    }
    await settleRide(page,true);
    assert.equal((await state(page)).port.bodyId,'sgr-a');
    await context.close();
  });
  await stage('D, F · Andromeda comparison, multi-jump quote, gate closure and locked fare',async()=>{
    const {page,context}=await create(mobile(430,932));
    await pickBody(page,{query:'M31',title:'仙女座星系',port:'仙女座中央太空港',touch:true});
    const checkbox=page.getByRole('checkbox',{name:'比較全程普通航行',exact:true});
    await checkbox.check();
    const conventional=await page.locator('.quote-checkout strong').textContent();
    await checkbox.uncheck();
    await page.getByRole('radio',{name:/^最快抵達/}).check();
    const wormhole=await page.locator('.quote-checkout strong').textContent();
    assert.notEqual(wormhole,conventional);
    await requestRide(page,true);
    await page.getByLabel('模擬速度',{exact:true}).selectOption('1');
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('warpgo-v1'))?.speed===1);
    const original=active(await state(page));
    const plannedGates=original.plan.legs.flatMap(leg=>leg.gateId??[]);
    assert.ok(plannedGates.length>=2);
    const cruise=original.plan.legs.findIndex(leg=>leg.motion?.phase==='cruise');
    assert.ok(cruise>0);
    const elapsed=original.plan.boarding+original.plan.legs.slice(0,cruise).reduce((sum,leg)=>sum+leg.duration,0)
      +original.plan.legs[cruise].duration*.35;
    await page.clock.setFixedTime(new Date(original.stageAt+(elapsed-original.minute)*60_000/original.speed));
    await page.locator('[data-flight-phase="cruise"]').waitFor({state:'attached'});
    await button(page,'星際交通動態').click();
    await dialog(page).getByLabel('交通事件',{exact:true}).selectOption('closure');
    await dialog(page).getByLabel('受影響蟲洞',{exact:true}).selectOption(plannedGates[0]);
    await dialog(page).getByRole('button',{name:'套用交通事件',exact:true}).click();
    await page.getByText('已按最新交通情況重新規劃航線。',{exact:true}).waitFor();
    await page.getByTestId('reroute-eta').waitFor();
    await page.locator('[data-route-conditions~="closed"]').waitFor();
    const recalculated=active(await state(page));
    assert.equal(recalculated.quote.fare.total,original.quote.fare.total);
    assert.ok(recalculated.quote.fare.total>=100_000_000);
    assert.ok(Math.abs(recalculated.rerouteDeltaMinutes)>.05);
    assert.equal(recalculated.prefix.at(-1).corridor,original.plan.legs[cruise].corridor);
    assert.ok(recalculated.prefix.at(-1).distanceLy>0);
    assert.ok(recalculated.plan.legs.every(leg=>leg.gateId!==plannedGates[0]));
    await page.screenshot({path:'test-results/warpgo-reroute.png'});
    await settleRide(page,true);
    assert.equal((await state(page)).port.bodyId,'m31');
    await context.close();
  });
  await stage('G · Corridor congestion changes map color, warning and in-flight ETA',async()=>{
    const {page,context}=await create(mobile(390,844));
    await pickBody(page,{query:'Mars',title:'火星',port:'奧林帕斯太空港',touch:true});
    await requestRide(page,true);
    await page.getByLabel('模擬速度',{exact:true}).selectOption('1');
    const before=active(await state(page));
    await button(page,'星際交通動態').tap();
    await dialog(page).getByLabel('交通事件',{exact:true}).selectOption('trafficSevere');
    await button(dialog(page),'套用交通事件').tap();
    await page.getByTestId('reroute-eta').waitFor();
    await page.getByTestId('route-delay').first().waitFor();
    await page.locator('[data-route-conditions~="severe"]').waitFor();
    const after=active(await state(page));
    assert.ok(after.rerouteDeltaMinutes>0);
    assert.ok(after.plan.minutes>before.plan.minutes);
    assert.equal(after.quote.fare.total,before.quote.fare.total);
    await context.close();
  });
  await stage('Quasar 3C 273 comoving distance, large fare and simulated top-up',async()=>{
    const {page,context}=await create();
    await pickBody(page,{query:'3C 273',title:'類星體 3C 273',port:'深空 273 觀測站'});
    await page.getByText('可用餘額不足。請先模擬充值。',{exact:false}).first().waitFor();
    await page.locator('.quote-checkout').getByRole('button',{name:'模擬充值',exact:true}).click();
    await dialog(page).getByRole('textbox',{name:'自訂充值金額',exact:true}).fill('30000000000.05');
    await dialog(page).getByRole('button',{name:'模擬充值',exact:true}).click();
    await dialog(page).getByText('星元已存入錢包',{exact:true}).waitFor();
    assert.equal((await state(page)).ledger.find(row=>row.type==='topup').cents,3_000_000_000_005);
    await dialog(page).getByRole('button',{name:'關閉',exact:true}).click();
    await requestRide(page);
    const trip=active(await state(page));
    assert.ok(trip.quote.referenceLy>2e9);
    assert.equal(trip.quote.distanceType,'comoving');
    assert.ok(trip.quote.fare.total>1e11);
    await settleRide(page);
    assert.equal((await state(page)).port.bodyId,'3c273');
    await context.close();
  });
  await stage('Traditional Chinese and English, reservations, cancellation and demo sharing',async()=>{
    const {page,context}=await create(mobile(375,667));
    await button(page,'選擇顯示語言').tap();
    await dialog(page).getByRole('button',{name:'English',exact:true}).tap();
    await page.getByRole('heading',{name:'Where to next?',exact:true}).waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'),'en');
    await travelNav(page,'Reserve').tap();
    await page.getByRole('heading',{name:'Reserve a ride',exact:true}).waitFor();
    await page.getByRole('button',{name:/^Moon Solar System/}).tap();
    await page.getByRole('button',{name:'Confirm reservation',exact:true}).tap();
    await page.getByRole('heading',{name:'Interstellar trips',exact:true}).waitFor();
    const trip=(await state(page)).trips[0];
    assert.equal(trip.status,'scheduled');
    await page.getByRole('button',{name:/Tranquility Port/}).tap();
    await dialog(page).getByRole('button',{name:'Cancel trip',exact:true}).tap();
    await dialog(page).getByRole('button',{name:'Cancel trip',exact:true}).tap();
    await page.locator('.order-item').getByText('Cancelled',{exact:true}).waitFor();
    assert.equal((await state(page)).trips[0].status,'cancelled');
    await travelNav(page,'Account').tap();
    await page.getByRole('heading',{name:'My WarpGo',exact:true}).waitFor();
    await page.getByRole('button',{name:/^Share WarpGo/}).tap();
    const share=dialog(page);
    const url='https://bruce666-ppp.github.io/WarpGo/';
    assert.equal(await share.getByLabel('Live demo link',{exact:true}).inputValue(),url);
    assert.equal(await share.getByRole('link').getAttribute('href'),url);
    assert.ok(await share.getByAltText('QR code for the WarpGo live demo').evaluate(img=>img.decode().then(()=>img.naturalWidth>=180)));
    await button(share,'Close').tap();
    await page.getByRole('button',{name:/^Language/}).tap();
    await dialog(page).getByRole('button',{name:'繁體中文',exact:true}).tap();
    await page.getByRole('heading',{name:'我的躍行',exact:true}).waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'),'zh-Hant');
    await context.close();
  });
  await stage('WebGL context loss, Canvas 2D fallback and trip access',async()=>{
    const {page,context}=await create();
    await page.locator('[data-map-mode="3d"]').waitFor();
    const forced=await page.locator('.map-canvas').first().evaluate(canvas=>{
      const renderer=canvas.getContext('webgl2')??canvas.getContext('webgl');
      const lose=renderer?.getExtension('WEBGL_lose_context');
      lose?.loseContext();
      return !!lose;
    });
    assert.equal(forced,true);
    await page.locator('[data-map-mode="2d"]').waitFor();
    await pickBody(page,{query:'Moon',title:'月球',port:'靜海太空港'});
    assert.ok(await button(page,'3D 領航').isDisabled());
    await requestRide(page);
    await settleRide(page);
    await context.close();
  });
  await stage('Touch pan, pinch, rotation, and draggable ride sheet',async()=>{
    const {page,context}=await create(mobile(390,844));
    await page.locator('[data-map-mode]').waitFor();
    const cdp=await context.newCDPSession(page);
    const touch=async (type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y,id])=>({x,y,id}))});
    const marker=page.locator('.planet-earth');
    const markerMoved=previous=>page.waitForFunction(oldStyle=>{
      const newStyle=document.querySelector('.planet-earth')?.getAttribute('style');
      return Boolean(newStyle && newStyle!==oldStyle);
    },previous);
    const before=await marker.getAttribute('style');
    await touch('touchStart',[[51,239,1]]);
    await touch('touchMove',[[80,254,1]]);
    await touch('touchEnd',[]);
    await markerMoved(before);
    const panned=await marker.getAttribute('style');
    await touch('touchStart',[[56,220,1],[115,219,2]]);
    await touch('touchMove',[[51,220,1],[122,220,2]]);
    await touch('touchMove',[[43,225,1],[136,231,2]]);
    await touch('touchEnd',[]);
    await markerMoved(panned);
    const rotated=await marker.getAttribute('style');
    await button(page,'旋轉星圖').tap();
    await markerMoved(rotated);
    const handle=await page.locator('.sheet-handle').boundingBox();
    const initial=(await page.locator('.ride-panel').boundingBox()).height;
    await touch('touchStart',[[Math.round(handle.width/2),Math.round(handle.y+10),1]]);
    await touch('touchMove',[[Math.round(handle.width/2),Math.round(handle.y-64),1]]);
    await touch('touchEnd',[]);
    await page.waitForFunction(oldHeight => document.querySelector('.ride-panel').getBoundingClientRect().height > oldHeight,initial);
    await context.close();
  });
  await stage('PWA install metadata, project subpath and offline reload',async()=>{
    const {page,context}=await create(mobile(393,852));
    if (hosted || (await readFile('dist/404.html','utf8')).includes('root="/WarpGo/"')) {
      await page.goto(base+'legacy/trips');
      await page.waitForURL(base+'#trips');
      await page.getByRole('heading',{name:'星際出行紀錄',exact:true}).waitFor();
      await travelNav(page,'搭船').tap();
    }
    await page.evaluate(()=>navigator.serviceWorker.ready);
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    const manifest=await page.evaluate(async()=>await (await fetch('manifest.webmanifest')).json());
    assert.equal(manifest.display,'standalone');
    assert.ok(manifest.icons.some(icon=>icon.sizes==='192x192'));
    await context.setOffline(true);
    await page.reload();
    await page.getByText('已離線，仍可使用已快取的星圖和本機訂單。',{exact:true}).waitFor();
    await pickBody(page,{query:'M104',title:'草帽星系',port:'草帽星系軌道站',touch:true});
    await page.locator('.quote-checkout').getByRole('button',{name:'模擬充值',exact:true}).tap();
    await dialog(page).getByRole('button',{name:'✦1,000,000,000',exact:true}).tap();
    await dialog(page).getByText('星元已存入錢包',{exact:true}).waitFor();
    await dialog(page).getByRole('button',{name:'關閉',exact:true}).tap();
    await button(page,'呼叫飛船').waitFor();
    await context.close();
  });
  if(process.env.WARPGO_WEBKIT==='1') await stage('WebKit mobile viewport, search and full short-haul booking',async()=>{
    const webkitBrowser=await webkit.launch({headless:true});
    try {
      const context=await webkitBrowser.newContext(mobile(390,844));
      const page=await context.newPage();
      currentPage=page;
      page.setDefaultTimeout(18000);
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(base);
      await page.getByRole('heading',{name:'下一站，去哪裡？'}).waitFor();
      await page.locator('[data-map-mode]').waitFor();
      await checkDimensions(page,390);
      await pickBody(page,{query:'Moon',title:'月球',port:'靜海太空港',touch:true});
      await requestRide(page,true);
      await settleRide(page,true);
      await context.close();
    } finally {await webkitBrowser.close();}
  });
  assert.deepEqual(errors,[], 'Unexpected browser page errors');
  console.log(summary.length+' browser checks passed.');
} catch(error) {
  failed=true;
  console.error(error);
  if(currentPage&&!currentPage.isClosed())await currentPage.screenshot({path:'test-results/failure.png'}).catch(()=>{});
} finally {
  await browser.close();
  if (server) await new Promise(resolve=>server.close(resolve));
}
if(failed)process.exitCode=1;
