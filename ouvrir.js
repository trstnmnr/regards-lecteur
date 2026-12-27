'use strict';
(()=>{
 const $=s=>document.querySelector(s),root='regards-reader-encrypted-01', te=new TextEncoder(),td=new TextDecoder();
 const approved='21774ba97c22dda7986ce7fc62efddc1785dd78689777da7cd8ea94a8e1496da';
 const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const installed=navigator.standalone===true||matchMedia('(display-mode:standalone)').matches;
 const issue=msg=>{if($('#error'))$('#error').textContent=msg};
 const offline=msg=>{if($('#state'))$('#state').textContent=msg};
 let file,existing='',transient=false,notes=null;
 const rand=n=>crypto.getRandomValues(new Uint8Array(n));
 const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=16000)s+=String.fromCharCode(...bytes.subarray(i,i+16000));return btoa(s)};
 const bin=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
 async function derive(pass,salt){
  const k=await crypto.subtle.importKey('raw',te.encode(pass),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
 }
 async function seal(key,kind,buf){
  const iv=rand(12);
  return [b64(iv),b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:te.encode(kind)},key,buf)))]
 }
 async function read(key,kind,[iv,data]){
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:bin(iv),additionalData:te.encode(kind)},key,bin(data)))
 }
 async function check(buf){
  const sum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),n=>n.toString(16).padStart(2,'0')).join('');
  if(sum!==approved)throw Error('version')
 }
 function mount(bytes,key,values){
  const html=td.decode(bytes),doc=new DOMParser().parseFromString(html,'text/html');
  const app=doc.querySelector('script:not([type])').textContent.replace(/\blocalStorage\b/g,'window.regardsStorage')
    .replace('Enregistré dans ce navigateur.','Enregistrement en cours…')
    .replace('Choix locaux à ce navigateur.','Choix chiffrés sur cet appareil.')
    .replace('Choix importés.','Import effectué. Enregistrement en cours…');
  const css=doc.querySelector('style').textContent+
    '\nbody #navbar,body:not([data-screen=home]) #navbar{padding-top:var(--safe)}#layer,#layer.short{padding-top:0}@media(max-width:740px),(max-height:470px){#layer,#layer.short{padding-top:var(--safe)}#sheet,#sheet[data-kind]{border-radius:0}}';
  let pending=Promise.resolve(),version=0,unsafe=false;
  function warning(){
   unsafe=true;
   const text='Échec de la sauvegarde. Exporte tes choix en JSON avant de fermer.';
   if($('#saved'))$('#saved').textContent=text;
   if($('#toast')){$('#toast').hidden=false;$('#toast').textContent=text}
   if(!$('#saveFail')){const a=document.createElement('p');a.id='saveFail';a.textContent=text;a.style='padding:14px;background:#ffe1b9;color:#663900';$('#root').prepend(a)}
  }
  window.regardsStorage={
   getItem(k){if(!key)throw Error('session');return values[k]??null},
   setItem(k,v){
    if(!key)throw Error('session');
    values[k]=v;
    const i=++version;
    pending=pending.then(async()=>{
     if(i!==version)return;
     const data=await seal(key,'choices',te.encode(JSON.stringify(values)));
     if(localStorage.getItem(root)!==existing||localStorage.getItem(root+'.notes')!==notes)throw Error('conflit');
     const saved=JSON.stringify(data);localStorage.setItem(root+'.notes',saved);notes=saved;
     unsafe=false;$('#saveFail')?.remove();
     if(i===version&&$('#saved'))$('#saved').textContent='Choix chiffrés sur cet appareil.'
    }).catch(warning);
   }
  };
  document.querySelector('style').textContent=css;
  document.body.replaceChildren(...Array.from(doc.body.childNodes).filter(n=>n.nodeName!=='SCRIPT'||n.id==='dataset'));
  const child=document.createElement('script');child.textContent=app;document.body.appendChild(child);
  function insertLock(){
   const footer=$('.foot');if(!footer||!key||$('#lockReader'))return;
   const b=document.createElement('button');b.id='lockReader';b.textContent='Verrouiller';
   b.onclick=async()=>{await pending;if(unsafe)return warning();if(confirm('Verrouiller Regards ? Les brouillons non enregistrés seront perdus.'))location.reload()};
   footer.append(b)
  }
  new MutationObserver(insertLock).observe($('#main'),{childList:true});
  insertLock();window.scrollTo(0,0);requestAnimationFrame(()=>window.scrollTo(0,0));
 }
 async function choose(e){
  const f=e.target.files[0];e.target.value='';if(!f)return;
  issue('');$('#heading').textContent='Ouvrir mes projets';$('#load>p').hidden=false;file=null;$('#init').hidden=true;$('#picked').textContent='';
  try{
   if(f.size!==265664)throw Error('version');
   let b=new Uint8Array(await f.arrayBuffer());await check(b);file=b;
   $('#heading').textContent='Fichier vérifié';$('#load>p').hidden=true;$('#pick').className='change';$('#init').hidden=false;$('#pick').textContent='Changer de fichier';window.scrollTo(0,0);
   $('#keep').checked=!transient;$('#keep').disabled=transient;toggle()
  }catch{issue('Fichier non reconnu. Utilise le téléchargement original de Regards.html, sans le modifier.')}
 }
 function toggle(){
  const keep=$('#keep').checked;
  $('#signup').hidden=!keep;$('#temporary').hidden=keep;
  $('#enter').textContent=keep?'Chiffrer et ouvrir':'Ouvrir pour cette session'
 }
 async function enter(e){
  e.preventDefault();issue('');
  if(!file)return;
  if(!$('#keep').checked||transient)return mount(file,null,{});
  const pass=$('#first').value;
  if(pass.length<12)return issue('Choisis au moins 12 caractères.');
  if(pass!==$('#again').value)return issue('Les deux mots de passe diffèrent.');
  $('#enter').disabled=true;$('#enter').textContent='Chiffrement local…';
  try{
   const salt=rand(16),key=await derive(pass,salt),box=await seal(key,'document',file);
   if(localStorage.getItem(root)!==null||localStorage.getItem(root+'.notes')!==null)throw Error();
   existing=JSON.stringify([b64(salt),box]);localStorage.setItem(root,existing);
   mount(file,key,{});
  }catch{if($('#enter')){$('#enter').disabled=false;toggle();issue('Impossible de conserver une nouvelle copie. Rouvre le lecteur ou choisis la session temporaire.')}}
 }
 async function open(e){
  e.preventDefault();issue('');
  const button=$('#unlock button');button.disabled=true;button.textContent='Ouverture…';
  try{
   const [salt,box]=JSON.parse(existing),key=await derive($('#password').value,bin(salt));
   const b=await read(key,'document',box);await check(b);
   notes=localStorage.getItem(root+'.notes');
   const values=notes?JSON.parse(td.decode(await read(key,'choices',JSON.parse(notes)))):{};
   mount(b,key,values)
  }catch{button.disabled=false;button.textContent='Ouvrir Regards';issue('Mot de passe incorrect ou copie illisible. Tes données restent intactes.')}
 }
 function init(){
  if('scrollRestoration' in history)history.scrollRestoration='manual';
  if(!window.isSecureContext||!crypto.subtle||location.protocol==='file:'){offline('Ce lecteur doit être ouvert depuis son adresse HTTPS.');return}
  if('serviceWorker' in navigator){
   navigator.serviceWorker.register('./hors-ligne.js',{scope:'./'}).then(()=>navigator.serviceWorker.ready).then(()=>offline('Lecteur disponible hors connexion.')).catch(()=>offline('Mode hors connexion indisponible.'))
  }else offline('Mode hors connexion indisponible.');
  if(ios&&!installed){$('#heading').textContent='Installer Regards';$('#install').hidden=false;return}
  try{existing=localStorage.getItem(root);if(!existing&&localStorage.getItem(root+'.notes'))transient=true}catch{transient=true}
  $('#unlock').hidden=!existing;$('#load').hidden=!!existing;
  if(existing)$('#heading').textContent='Retrouver mes projets';
  $('#once').onclick=()=>{transient=true;$('#unlock').hidden=true;$('#load').hidden=false;issue('')};
  $('#source').onchange=choose;$('#pick').onclick=()=>$('#source').click();
  $('#keep').onchange=toggle;$('#init').onsubmit=enter;$('#unlock').onsubmit=open
 }
 init()
})();
