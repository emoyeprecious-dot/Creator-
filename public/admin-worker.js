const CACHE='dense-admin-shell-v1';
self.addEventListener('install',event=>{event.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(['/admin/','/admin-manifest.webmanifest','/admin-app-icon.svg']);await self.skipWaiting();})());});
self.addEventListener('activate',event=>{event.waitUntil((async()=>{for(const key of await caches.keys()){if(key.startsWith('dense-admin-shell-')&&key!==CACHE)await caches.delete(key);}await self.clients.claim();})());});
self.addEventListener('fetch',event=>{const req=event.request,url=new URL(req.url);if(req.method!=='GET'||url.origin!==self.location.origin||req.mode!=='navigate')return;event.respondWith(fetch(req,{cache:'no-store'}).catch(()=>caches.match('/admin/').then(r=>r||Response.error())));});
