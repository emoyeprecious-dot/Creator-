const CACHE_NAME="creator-pwa-v12";
const APP_SHELL=[
  "/creator-portal.html",
  "/creator-studio.html",
  "/index.html",
  "/manifest.webmanifest",
  "/studio-manifest.webmanifest",
  "/app-icon.svg"
];

self.addEventListener("install",event=>{
  event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith("creator-pwa-")&&key!==CACHE_NAME).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch",event=>{
  const request=event.request;
  const url=new URL(request.url);
  if(request.method!=="GET"||url.origin!==self.location.origin)return;
  if(request.mode==="navigate"){
    event.respondWith((async()=>{
      try{
        return await fetch(request,{cache:"no-store"});
      }catch(_){
        const cache=await caches.open(CACHE_NAME);
        const cached=await cache.match(request)||await cache.match(url.pathname);
        if(cached)return cached;
        if(url.pathname==="/")return (await cache.match("/creator-portal.html"))||Response.error();
        return Response.error();
      }
    })());
  }
});
