'use strict';
const key='regards-mobile-'+self.registration.scope+'-b5491090acb2';
const home=self.registration.scope;
const shell=['./','./index.html','./ouvrir.js','./app.webmanifest','./icon-180.png','./icon-192.png','./icon-512.png'].map(file=>new URL(file,home).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const store=await caches.open(key);
 await store.addAll(shell.map(addr=>new Request(addr,{cache:'reload',credentials:'omit',referrerPolicy:'no-referrer'})));
 for(const path of ['./','./index.html','./ouvrir.js']){
   const stored=await store.match(new URL(path,home).href,{ignoreVary:true});
   const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',await stored.arrayBuffer()));
   if(btoa(String.fromCharCode(...bytes))!==(path==='./ouvrir.js'?'ohnk3FhzCTXDq4r25cC4GnEuHXiYN5uOuIz84Ik3PJA=':'tUkQkKyy4oiD0dkNO6+sQ64wXsYbSRdbs78SCKQnAfk='))throw Error('Mise à jour incomplète')
 }
 await self.skipWaiting()
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{await self.clients.claim();for(const name of await caches.keys())if(name.startsWith('regards-mobile-'+home+'-')&&name!==key)await caches.delete(name)})()));
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET'||!shell.includes(req.url))return;
 event.respondWith(caches.open(key).then(async db=>await db.match(req,{ignoreVary:true})||fetch(req)));
});
