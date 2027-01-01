'use strict';
const key='regards-mobile-'+self.registration.scope+'-0ed2bf42e90f';
const home=self.registration.scope;
const shell=['./','./index.html','./ouvrir.js','./app.webmanifest','./icon-180.png','./icon-192.png','./icon-512.png'].map(file=>new URL(file,home).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const store=await caches.open(key);
 await store.addAll(shell.map(addr=>new Request(addr,{cache:'reload',credentials:'omit',referrerPolicy:'no-referrer'})));
 for(const path of ['./','./index.html','./ouvrir.js']){
   const stored=await store.match(new URL(path,home).href,{ignoreVary:true});
   const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',await stored.arrayBuffer()));
   if(btoa(String.fromCharCode(...bytes))!==(path==='./ouvrir.js'?'Lst1PgbJnt5zqmE2aKh3YGTkYfRAZ5KyrxIOToacttE=':'DtK/QukPo7pxUWE+MBX2+mIWG4HUeRW0tK/Z40RFOls='))throw Error('Mise à jour incomplète')
 }
 await self.skipWaiting()
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{await self.clients.claim();for(const name of await caches.keys())if(name.startsWith('regards-mobile-'+home+'-')&&name!==key)await caches.delete(name)})()));
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET'||!shell.includes(req.url))return;
 event.respondWith(caches.open(key).then(async db=>await db.match(req,{ignoreVary:true})||fetch(req)));
});

// Aucune donnée ni indication sur l’état de déverrouillage.
self.addEventListener('message',event=>{
 const sender=event.source,reply=event.ports[0];
 const reader=c=>c&&c.type==='window'&&c.frameType==='top-level'&&shell.slice(0,2).includes(c.url);
 if(!reply||!reader(sender)||event.data!=='regards.otherWindow')return;
 event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:false}).then(all=>{
    reply.postMessage(all.some(c=>c.id===sender.id&&reader(c))&&all.some(c=>c.id!==sender.id&&reader(c)))
 }).catch(()=>{}))
});

