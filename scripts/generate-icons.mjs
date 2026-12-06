import { readFile,writeFile } from 'node:fs/promises';
import { launchBrowser } from './browser-launch.mjs';

const browser=await launchBrowser();
try {
  const page=await browser.newPage();
  const dir=new URL('../public/icons/',import.meta.url);
  const artwork=await readFile(new URL('app.svg',dir));
  const href='data:image/svg+xml;base64,'+artwork.toString('base64');
  for(const [name,w,h,kind] of [
    ['app-192.png',192,192,'icon'],['app-512.png',512,512,'icon'],['app-maskable.png',512,512,'mask'],
    ['launch-750.png',750,1334,'launch'],['launch-1170.png',1170,2532,'launch'],
    ['launch-1179.png',1179,2556,'launch'],['launch-1284.png',1284,2778,'launch'],['launch-1290.png',1290,2796,'launch'],
  ]) {
    const output=await page.evaluate(async ({href,w,h,kind})=>{
      const img=new Image();img.src=href;await img.decode();
      const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');
      const size=kind==='mask'?w*.67:kind==='launch'?w*.21:w;
      if(kind!=='icon'){ctx.fillStyle=kind==='mask'?'#ff7a00':'#ffffff';ctx.fillRect(0,0,w,h);}
      ctx.drawImage(img,(w-size)/2,(h-size)/2,size,size);
      return canvas.toDataURL('image/png').split(',')[1];
    },{href,w,h,kind});
    await writeFile(new URL(name,dir),Buffer.from(output,'base64'));
  }
} finally {await browser.close();}
