/* Guarda la aplicación y la foto satelital para abrir sin internet. */
const CACHE='restricciones-v1798712478420';
const SAT='restricciones-satelite';
const ARCHIVOS=['./','./index.html','./app.js','./manifest.webmanifest','./icono.svg',
'./datos/reglas.json','./datos/geo_mapa.json','./datos/esquema.json','./datos/flota.json','./datos/piso.json','./datos/aviones.json'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ARCHIVOS.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE&&k!==SAT).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(/arcgisonline|tile\.openstreetmap|\/piso\//.test(u.href)){
    e.respondWith(caches.open(SAT).then(c=>c.match(e.request).then(r=>r||fetch(e.request).then(res=>{
      if(res&&(res.ok||res.type==='opaque'))c.put(e.request,res.clone());return res;}).catch(()=>r))));
    return;
  }
  if(u.origin===location.origin){e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)));return;}
});