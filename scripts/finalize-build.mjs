import { createHash } from 'node:crypto';
import { readdir,readFile,writeFile,copyFile } from 'node:fs/promises';

const root=new URL('../dist/',import.meta.url);
const index=await readFile(new URL('index.html',root));
const pagesBase=process.env.WARPGO_PAGES_BASE;
if (pagesBase !== undefined) {
  if (!/^(?:\/[A-Za-z0-9._~-]+)*\/?$/.test(pagesBase)) throw new Error('Invalid Pages base path');
  const base=pagesBase.replace(/\/$/,'')+'/';
  const routeScript="const root="+JSON.stringify(base)+"; const valid=['ride','reserve','trips','account']; const suffix=location.pathname.split('/').filter(Boolean).pop(); const hash=location.hash.slice(1); location.replace(root+'#'+(valid.includes(hash)?hash:valid.includes(suffix)?suffix:'ride'));";
  await writeFile(new URL('404.html',root),'<!doctype html><meta charset="utf-8"><title>WarpGo 躍行</title><script>'+routeScript+'</script>');
} else {
  await copyFile(new URL('index.html',root),new URL('404.html',root));
}
await writeFile(new URL('.nojekyll',root),'');
const folders=['assets','icons','media','astronomical-data'];
const files=['./','./index.html','./manifest.webmanifest'];
const hash=createHash('sha256').update(index);
for(const folder of folders) {
  for(const file of (await readdir(new URL(folder+'/',root))).sort()) {
    files.push('./'+folder+'/'+file);
    hash.update(await readFile(new URL(folder+'/'+file,root)));
  }
}
hash.update(await readFile(new URL('manifest.webmanifest',root)));
const version='warpgo-' + hash.digest('hex').slice(0,14);
const worker = [
  'const PREFIX = ' + JSON.stringify(version) + ';',
  'const FILES = ' + JSON.stringify(files) + ';',
  "self.addEventListener('install', event => event.waitUntil(caches.open(PREFIX).then(cache => cache.addAll(FILES))));",
  "self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(id => id.startsWith('warpgo-') && id !== PREFIX).map(id => caches.delete(id)))).then(() => self.clients.claim())));",
  "self.addEventListener('fetch', event => {",
  "  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin || !event.request.url.startsWith(self.registration.scope)) return;",
  "  if (event.request.mode === 'navigate') {",
  "    event.respondWith(fetch(event.request).catch(() => {",
  "      const root = new URL(self.registration.scope);",
  "      const requested = new URL(event.request.url);",
  "      if (requested.pathname !== root.pathname && requested.pathname !== root.pathname + 'index.html') {",
  "        const tail = requested.pathname.split('/').filter(Boolean).pop();",
  "        root.hash = ['ride','reserve','trips','account'].includes(tail) ? tail : 'ride';",
  "        return Response.redirect(root.href, 302);",
  "      }",
  "      return caches.match(new URL('./index.html', root).href);",
  "    }));",
  "    return;",
  "  }",
  "  event.respondWith(caches.open(PREFIX).then(cache => cache.match(event.request).then(hit => hit || fetch(event.request))));",
  "});",
].join('\n');
await writeFile(new URL('sw.js',root),worker);
