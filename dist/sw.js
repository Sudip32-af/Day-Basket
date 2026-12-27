// DayBasket's public install shell deliberately never caches API, identity, admin, order or catalog responses.
const CACHE='daybasket-install-shell-v1.7.0';
const OFFLINE='/offline.html';
const CUSTOMER_PAGES=new Set(['/','/index.html','/shop.html','/product.html','/orders.html','/checkout.html','/help.html']);
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.add(OFFLINE))));
self.addEventListener('activate',event=>event.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('daybasket-install-shell-')&&k!==CACHE).map(k=>caches.delete(k)))),self.clients.claim()])));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||request.mode!=='navigate'||!CUSTOMER_PAGES.has(url.pathname))return;
  // Always ask the network for fresh HTML; never cache responses containing guest/session information.
  event.respondWith(fetch(request).catch(async()=>await caches.match(OFFLINE)||Response.error()));
});
