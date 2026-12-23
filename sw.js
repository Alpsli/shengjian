const CACHE='shengjian-shell-v3';
const scope=self.registration.scope;
const shell=['./','main.css','app.js'];
const code=['engine.js','load.js?v=3','manifest.js','./tokens.json','./index.js','./ort.wasm.min.js','./ort-wasm-simd-threaded.mjs'];
const url=p=>new URL(p,scope).href;
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 await c.addAll(shell.map(p=>new Request(url(p),{cache:'reload'})));
 await self.skipWaiting()
})()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
 const req=e.request;
 if(req.method!=='GET')return;
 const key=req.url===url('index.html')?url('./'):req.url;
 if(![...shell,...code].some(p=>url(p)===key))return;
 e.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  const hit=await cache.match(key);
  if(hit)return hit;
  const r=await fetch(req,{cache:'reload'});
  if(r.ok&&!r.redirected)await cache.put(key,r.clone()).catch(()=>{});
  return r;
 })())
});
