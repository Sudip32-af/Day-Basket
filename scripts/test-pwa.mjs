import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import worker from '../dist/server/index.js';
const base='https://day-basket.netlify.app';
let n=0;const check=(val,msg)=>{assert.ok(val,msg);n++};
const manifestResponse=await worker.fetch(new Request(base+'/manifest.webmanifest'),{});check(manifestResponse.ok,'manifest response');check(manifestResponse.headers.get('content-type').includes('application/manifest+json'),'manifest MIME');
const manifest=await manifestResponse.json();
check(manifest.id==='/'&&manifest.scope==='/'&&manifest.start_url.startsWith('/?')&&manifest.display==='standalone','identity, scope, launch URL, display mode');
for(const item of manifest.icons){const r=await worker.fetch(new Request(base+item.src),{}),b=Buffer.from(await r.arrayBuffer());check(r.ok&&r.headers.get('content-type')==='image/png','icon MIME');check(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),'valid PNG');check(item.sizes===b.readUInt32BE(16)+'x'+b.readUInt32BE(20),'icon dimensions')}
const apple=await worker.fetch(new Request(base+'/assets/apple-touch-icon.png'),{});const appleBytes=Buffer.from(await apple.arrayBuffer());check(apple.ok&&appleBytes.readUInt32BE(16)===180&&appleBytes.readUInt32BE(20)===180,'Apple touch icon');
for(const url of ['/','/shop.html','/product.html','/checkout.html','/orders.html','/help.html']){const r=await worker.fetch(new Request(base+url),{});const t=await r.text();check(r.ok&&t.includes('rel="manifest"')&&t.includes('rel="apple-touch-icon"')&&t.includes('/pwa.js'),'public page PWA markup '+url)}
const admin=await worker.fetch(new Request(base+'/admin'),{});check(!(await admin.text()).includes('rel="manifest"'),'no admin install prompt');
const sw=await worker.fetch(new Request(base+'/sw.js'),{});check(sw.ok&&sw.headers.get('content-type').includes('javascript'),'service worker MIME');
const offline=await worker.fetch(new Request(base+'/offline.html'),{});check(offline.ok&&(await offline.text()).includes('does not place orders'),'offline warning');
const listeners={},calls=[],existing=['unrelated','daybasket-install-shell-v1.6.0'];let failNetwork=false;
const fakeCaches={open:async key=>({add:async url=>calls.push(['cache',key,url])}),keys:async()=>existing,delete:async key=>calls.push(['delete',key]),match:async url=>url==='/offline.html'?new Response('offline'):undefined};
const ctx={URL,Response,self:{location:{origin:base},clients:{claim:async()=>calls.push(['claim'])},addEventListener:(key,handler)=>listeners[key]=handler},caches:fakeCaches,fetch:async req=>{calls.push(['network',req.url]);if(failNetwork)throw Error('offline');return new Response('live')}};
vm.runInNewContext(await fs.readFile('dist/sw.js','utf8'),ctx);
let waited;listeners.install({waitUntil:p=>waited=p});await waited;check(calls.some(c=>c[0]==='cache'&&c[2]==='/offline.html')&&calls.filter(c=>c[0]==='cache').length===1,'only public offline shell cached');
listeners.activate({waitUntil:p=>waited=p});await waited;check(calls.some(c=>c[0]==='delete'&&c[1].endsWith('1.6.0'))&&!calls.some(c=>c[0]==='delete'&&c[1]==='unrelated'),'only old app caches cleaned');
function fetchEvent(path,mode='navigate',method='GET'){let response;listeners.fetch({request:{method,mode,url:new URL(path,base).href},respondWith:p=>response=p});return response}
check(await (await fetchEvent('/checkout.html')).text()==='live','online checkout network first');
failNetwork=true;check(await (await fetchEvent('/orders.html')).text()==='offline','offline fallback no customer records');
for(const [url,mode,method] of [['/api/orders','cors','GET'],['/api/orders','cors','POST'],['/catalog.js','no-cors','GET'],['/admin','navigate','GET'],['/api/me','navigate','GET'],['https://tile.openstreetmap.org/14/1/1.png','no-cors','GET']])check(fetchEvent(url,mode,method)===undefined,'never intercept '+url);
console.log('PASS '+n+' PWA checks including manifest, icons, offline shell and no API/admin caching.');
