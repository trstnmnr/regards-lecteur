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
  document.querySelector('style').textContent=css+"#newsEntry{display:flex;align-items:center;gap:12px;width:100%;margin:0 0 18px;border:1px solid #d5e0dc;border-radius:16px;padding:12px 16px;min-height:50px;background:#fff;color:#135944}\n#newsEntry.new{background:#e5f3ed;border-color:#98c9b3}\n#newsEntry span{flex:1;line-height:1.28;font-size:.95rem;color:#364f49}\n#newsEntry b{font-size:1.6rem;line-height:1}\n#newsEntry:hover,#newsPanel button:hover{border-color:#096351}\nhtml.newsOpen{overflow:hidden}\n#newsPanel{color:#172e30;position:fixed;z-index:110;inset:0;margin:auto;max-height:88vh;overscroll-behavior:contain;overflow-y:auto;max-width:100%;width:35rem;background:#fffefa;padding:0;border:0;border-radius:24px;box-shadow:0 12px 70px #112c2738;line-height:1.5}\n#newsPanel::backdrop{background:#162e2c70}\n#newsPanel .feedTop,#newsPanel .feedHead{display:flex;align-items:center;justify-content:space-between;gap:12px}\n#newsPanel .feedTop{position:sticky;top:0;z-index:1;background:#fffefa;border-bottom:1px solid #d5e0dc;padding:10px 24px}\n#newsPanel .feedTop h2{font:normal 1.8rem Georgia,serif;letter-spacing:-.04em}\n#newsPanel .feedInner{padding:10px 24px 30px}\n#newsPanel h3{margin:18px 0 10px}\n#newsPanel p{margin:10px 0 14px}\n#newsPanel button{display:block;color:#115d4e;background:white;border-radius:12px;border:1px solid #c1d3cb;min-height:46px;padding:10px 14px;font-weight:625;margin:8px 0;width:100%;text-align:center;line-height:1.3}\n#newsPanel button.primaryFeed{background:#096351;color:white;border-color:#096351}\n#newsPanel button.dangerFeed{color:#8f2f25;border-color:#e1c0b9}\n#newsPanel button.textFeed,#newsPanel button.smallFeed{width:auto;border:none;background:transparent;margin:0;padding:7px 0;text-align:left;text-decoration:underline;text-underline-offset:3px}\n#newsPanel button.smallFeed{display:inline-block;padding:8px 14px;border:1px solid #c1d3cb;text-decoration:none}\n#newsPanel button:disabled{opacity:.6}\n#newsPanel details{border-top:1px solid #dce2db;margin-top:12px}\n#newsPanel .feedState:not(:empty),#newsPanel .emptyFeed{background:#e3f2eb;padding:12px 15px;border-radius:13px;font-size:.94rem;margin:10px 0}\n#newsPanel .feedState.bad{background:#fff0d6;color:#78351b}\n#newsPanel label{display:block;margin:10px 0;font-weight:600}\n#newsPanel input:not([type=checkbox]),#newsPanel textarea{padding:10px;margin:6px 0;display:block;width:100%;font-size:max(16px,1rem);background:#fff;border:1px solid #839c94;border-radius:10px}\n#newsPanel .optFeed{display:flex;gap:12px;min-height:44px;align-items:center}\n#newsPanel input[type=checkbox]{width:22px;height:22px;flex-shrink:0;accent-color:#096351}\n#newsPanel article{padding:16px;border:1px solid #c6d9d2;background:white;border-radius:16px;margin:8px 0 15px}\n#newsPanel article strong{font:normal 1.4rem/1.2 Georgia,serif;color:#164e45}\n#newsPanel .hintFeed{padding-left:12px;border-left:3px solid #aa792e}\n#newsPanel .linksFeed{display:flex;gap:0 20px;align-items:center;flex-wrap:wrap}\n#newsPanel a{display:inline-flex;align-items:center;font-weight:600}\n@media(max-width:620px),(max-height:460px){\n #newsPanel{width:100%;max-height:100%;height:100%;border-radius:0}\n #newsPanel .feedTop{padding:calc(6px + env(safe-area-inset-top)) calc(16px + env(safe-area-inset-right)) 6px calc(16px + env(safe-area-inset-left))}\n #newsPanel .feedInner{padding:10px calc(16px + env(safe-area-inset-right)) calc(26px + env(safe-area-inset-bottom)) calc(16px + env(safe-area-inset-left))}\n #newsEntry{gap:9px;padding:10px 11px;font-size:.94rem}\n #newsEntry span{font-size:.87rem}\n}\n#newsPanel summary{list-style:none;padding-inline-start:0}\n#newsPanel summary::-webkit-details-marker{display:none}\n#newsPanel summary::before{content:'＋';color:#13604f;padding-right:6px}\n#newsPanel details[open]>summary::before{content:'−'}\n#newsPanel label input{max-width:100%}\n#newsPanel .linksFeed a{line-height:1.35}\n@media(max-height:540px){#newsPanel .feedInner{padding-top:2px}#newsPanel h3{margin:8px 0}#newsPanel .feedState{margin:6px 0;padding:7px 10px}#newsPanel article{padding:12px}}\n";
  document.body.replaceChildren(...Array.from(doc.body.childNodes).filter(n=>n.nodeName!=='SCRIPT'||n.id==='dataset'));
  const child=document.createElement('script');child.textContent=app;document.body.appendChild(child);
  function insertLock(){
   const footer=$('.foot');if(!footer||!key||$('#lockReader'))return;
   const b=document.createElement('button');b.id='lockReader';b.textContent='Verrouiller';
   b.onclick=async()=>{await pending;if(unsafe)return warning();if(confirm('Verrouiller Regards ? Les brouillons non enregistrés seront perdus.'))location.reload()};
   footer.append(b)
  }
  new MutationObserver(insertLock).observe($('#main'),{childList:true});
  insertLock();startNews(key,async()=>{await pending;return !unsafe});window.scrollTo(0,0);requestAnimationFrame(()=>window.scrollTo(0,0));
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

// Flux privé. Le document, les choix et la clé privée ne sont jamais envoyés.
function startNews(key, flush){
 const storeKey=root+'.feed', main=$('#main'), addr=new URL(location.href);
 const owner=addr.hostname.split('.')[0];
 const api='https://api.github.com/repos/'+owner+'/regards-sync';
 const repository='https://github.com/'+owner+'/regards-sync';
 const tokenURL='https://github.com/settings/personal-access-tokens/new?name=Regards&target_name='+owner+'&contents=read';
 const subtle=crypto.subtle, json=x=>te.encode(JSON.stringify(x)), decode=b=>JSON.parse(td.decode(b));

 const fail=s=>{throw new Error(s)};
 const req=(valid,s='Format du flux refusé. La copie locale reste disponible.')=>valid||fail(s);
 const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const a=(url,t)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(t)+' ↗</a>';
 const date=d=>new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'});
 const say=(id,t,cls='')=>'<button type="button" class="'+cls+'" data-feed="'+id+'">'+esc(t)+'</button>';
 const algorithm={name:'RSA-OAEP',hash:'SHA-256'};
 let pack=null, current=null, modal=null, focusBack=null, busy=false, status='', conflict=false, activeTab='news', error='';
 let lastChecked=0;
 const ctrl=new Set(['live','paused','erased']);
 const pattern=/^[a-zA-Z0-9+/]+={0,2}$/;
 function verifyKey(p){
   req(p&&p.v===1&&typeof p.pub==='string'&&pattern.test(p.pub)&&p.pub.length===564&&typeof p.secret==='string'&&pattern.test(p.secret)&&p.secret.length<3500&&p.secret.length>2100,'Clés d’association illisibles.');
   req(typeof p.token==='string'&&/^github_pat_[A-Za-z0-9_]{40,200}$/.test(p.token),'Utilise un jeton GitHub à permissions fines.');
 }
 async function privateKey(p){return subtle.importKey('pkcs8',bin(p.secret),algorithm,false,['decrypt'])}
 async function checkPair(p){
   verifyKey(p);
   const pub=await subtle.importKey('spki',bin(p.pub),algorithm,false,['encrypt']);
   const r=rand(32),enc=await subtle.encrypt({name:'RSA-OAEP'},pub,r);
   req(b64(new Uint8Array(await subtle.decrypt({name:'RSA-OAEP'},await privateKey(p),enc)))===b64(r));
 }
 async function save(p){
   const value=p?JSON.stringify(await seal(key,'feed.local.v1',json(p))):null;
   if(localStorage.getItem(root)!==existing||current!==localStorage.getItem(storeKey)){conflict=true;fail('Une autre fenêtre a changé la copie. Rouvre Regards.')}
   if(p)localStorage.setItem(storeKey,value);else localStorage.removeItem(storeKey);
   current=value;pack=p
 }
 function validUrl(s){
   if(typeof s!=='string'||s.length>330)return false;
   return /^https:\/\/chatgpt\.com\/library\?file_id=libfile[_-][A-Za-z0-9_-]+&account_id=personal$/.test(s)||new RegExp('^https://github[.]com/'+owner+'/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*/commit/[a-f0-9]{40}$').test(s)
 }
 function validate(x,day){
   const s=(t,n)=>typeof t==='string'&&t.trim()&&t.length<=n&&!/[\x00-\x1f\u202a-\u202e\u2066-\u2069<>]/.test(t);
   req(x&&x.v===1&&x.day===day&&Array.isArray(x.news)&&x.news.length>0&&x.news.length<=3);
   for(const n of x.news){
     req(n&&Object.keys(n).every(k=>['project','title','fact','hint','links'].includes(k))&&typeof n.project==='string'&&/^[A-Z]\d\d$/.test(n.project)&&s(n.title,80)&&s(n.fact,220)&&(!n.hint||s(n.hint,140))&&Array.isArray(n.links)&&n.links.length<=2);
     for(const link of n.links)req(s(link.label,48)&&validUrl(link.url))
   }
   return x
 }
 async function unpack(p,doc){
   req(doc&&doc.v===1&&ctrl.has(doc.state)&&Number.isSafeInteger(doc.rev)&&doc.rev>0&&Array.isArray(doc.batches)&&doc.batches.length<=30&&typeof doc.since==='string'&&Number.isFinite(Date.parse(doc.since)));
   req(doc.rev>=p.rev,'Version ancienne refusée. Copie locale conservée.');
   if(doc.state==='erased'){req(doc.key===''&&doc.batches.length===0);return []}
   req(doc.key===p.pub,'La clé du dépôt est différente. Aucun remplacement automatique.');
   const k=await privateKey(p),out=[],days=new Set();
   for(const b of doc.batches){
      req(b&&typeof b.day==='string'&&/^20\d\d-\d\d-\d\d$/.test(b.day)&&new Date(b.day).toISOString().slice(0,10)===b.day&&!days.has(b.day));
      days.add(b.day);
      req([b.iv,b.wrap,b.ct].every(t=>typeof t==='string'&&pattern.test(t))&&b.iv.length===16&&b.wrap.length===512&&b.ct.length<18000);
      const raw=await subtle.decrypt({name:'RSA-OAEP'},k,bin(b.wrap));
      req(raw.byteLength===32);
      const batchKey=await subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
      const bytes=await subtle.decrypt({name:'AES-GCM',iv:bin(b.iv),additionalData:te.encode('regards-1|'+b.day)},batchKey,bin(b.ct));
      out.push(validate(decode(bytes),b.day))
   }
   return out.sort((a,b)=>b.day.localeCompare(a.day))
 }
 async function gh(token,path='',body=null,empty=false){
   req(/^[a-z0-9-]+$/.test(owner)&&addr.protocol==='https:'&&addr.hostname===owner+'.github.io'&&addr.pathname.startsWith('/regards-lecteur/'),'Utilise le lecteur installé depuis GitHub Pages.');
   const timeout=new AbortController(),timer=setTimeout(()=>timeout.abort(),18000);
   try{
    const options={cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',credentials:'omit',signal:timeout.signal,headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'}};
    if(body){options.method='PUT';options.headers['Content-Type']='application/json';options.body=JSON.stringify(body)}
    const res=await fetch(api+path,options);
    if(res.status===404&&empty)return null;
    req(res.ok,({401:'Jeton expiré ou incorrect. Renouvelle le jeton.',403:'Accès refusé ou limite GitHub atteinte. Vérifie le jeton.',404:'Dépôt privé inaccessible. Vérifie le dépôt et le jeton.',409:'Le flux a changé. Actualise avant de réessayer.',422:'GitHub a refusé la modification. Actualise et vérifie les droits.'})[res.status]||'GitHub indisponible. Réessaie plus tard.');
    if(body)return true;
    const raw=await res.text();req(raw.length<980000);return JSON.parse(raw)
   }finally{clearTimeout(timer)}
 }
 async function verifyRepo(p){
   const info=await gh(p.token);
   req(info.private===true&&info.visibility==='private'&&info.full_name===owner+'/regards-sync'&&info.owner.login===owner&&info.owner.type==='User'&&!info.fork&&info.default_branch==='main'&&Number.isSafeInteger(info.id)&&(!p.repo||info.id===p.repo),'Le dépôt doit être privé, indépendant et sur main. Vérifie également son propriétaire.');
   return info.id;
 }
 async function remote(p,empty=false){
   verifyKey(p);
   await verifyRepo(p);
   const file=await gh(p.token,'/contents/flux.json?ref=main',null,empty);
   if(!file)return null;
   req(file.type==='file'&&file.path==='flux.json'&&file.encoding==='base64'&&file.content.length<870000&&/^[a-f0-9]{40}$/.test(file.sha));
   const doc=decode(bin(file.content));if(empty&&doc.v===1&&doc.state==='waiting'&&doc.rev===0)return null;
   const feed=await unpack(p,doc);
   return {doc,feed,sha:file.sha}
 }
 function resetStatus(t){status=t;error=''}
 async function refresh(command=''){
   const p=pack;
   if(!p||conflict)return;
   lastChecked=Date.now();
   const r=await remote(p,!p.rev);
   if(!r){resetStatus('En attente d’activation dans ChatGPT.');return}
   if(r.doc.state==='erased'){await save(null);resetStatus('Arrêt reçu. Nouveautés et accès locaux supprimés.');activeTab='settings';return}
   if(command){
     req(p.write,'La commande globale demande un jeton en écriture. Tu peux aussi demander la pause dans ChatGPT.');
     req(command==='paused'&&r.doc.state==='live'||command==='live'&&r.doc.state==='paused'||command==='erased','État modifié sur un autre appareil. Actualise.');
     const next={v:1,state:command,rev:r.doc.rev+1,key:command==='erased'?'':r.doc.key,since:command==='live'?new Date().toISOString():r.doc.since,batches:command==='erased'?[]:r.doc.batches};
     await verifyRepo(p);
     await gh(p.token,'/contents/flux.json',{branch:'main',sha:r.sha,message:'Réglage du flux',content:b64(json(next))});
     if(command==='erased'){await save(null);activeTab='cleanup';resetStatus('Flux vidé et arrêté. Accès supprimé ici.');return}
     r.doc=next
   }
   await save({...p,rev:r.doc.rev,state:r.doc.state,feed:r.feed,checked:Date.now()});
   resetStatus(r.doc.state==='paused'?'Collecte en pause pour tous.':'À jour sur cet appareil.');
 }
 
 function summary(){
   if(conflict)return 'Rouvre le lecteur';
   if(!pack)return key?'Associer cet appareil':'Copie temporaire';
   if(pack.local)return 'En pause ici';
   if(pack.state==='paused')return 'Collecte en pause';
   if(!pack.token||!pack.rev)return 'Terminer l’association';
   const last=pack.feed[0];
   return last?(last.day>pack.seen?'Nouveau · ':'')+last.news[0].title:'Aucune nouveauté'
 }
 function paint(){
    const anchor=$('.opening');if(!anchor)return;
    let b=$('#newsEntry');
    if(!b){b=document.createElement('button');b.id='newsEntry';b.dataset.feed='show';anchor.after(b)}
    b.innerHTML='<strong>Nouveautés</strong><span>'+esc(summary())+'</span><b aria-hidden="true">›</b>';
    b.classList.toggle('new',!!(pack?.feed?.length&&pack.feed[0].day>pack.seen&&!pack.local));
 }
 function feedHtml(){
   if(!pack?.feed?.length)return '<div class="emptyFeed"><h3>Rien à reprendre pour l’instant</h3><p>Les nouvelles traces apparaîtront ici après la prochaine collecte utile. Tes notes restent séparées.</p></div>';
   return pack.feed.map(batch=>'<section><h3>'+esc(date(batch.day))+'</h3>'+batch.news.map(n=>{
     const has=JSON.parse($('#dataset').textContent).rows.some(x=>x.id===n.project);
     return '<article><strong>'+esc(n.title)+'</strong><p>'+esc(n.fact)+'</p>'+(n.hint?'<p class="hintFeed">Piste · '+esc(n.hint)+'</p>':'')+'<div class="linksFeed">'+n.links.map(l=>a(l.url,l.label)).join('')+(has?say('see-'+n.project,'Voir le projet','textFeed'):'')+'</div></article>'
   }).join('')+'</section>').join('')
 }
 function tokenBox(){
   return '<h3>Accès à GitHub</h3><p>'+a(tokenURL,'Créer un jeton à permissions fines')+'</p><p>Choisis <b>Only select repositories</b>, uniquement <b>regards-sync</b>. Pour <b>Contents</b>, choisis <b>Read-only</b>. Ne donne aucun autre droit que les métadonnées obligatoires.</p><details><summary>Commander la pause depuis Regards</summary><p>Facultatif. Pour agir sur les deux appareils, choisis <b>Read and write</b> pour Contents du seul dépôt privé. Un tel jeton peut modifier tous les fichiers de ce dépôt. Regards écrit uniquement le réglage du flux. En lecture seule, demande la pause à ChatGPT.</p></details><label>Jeton GitHub réservé à ce dépôt<input type="password" id="feedToken" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="github_pat_…"></label><label class="optFeed"><input id="feedWrite" type="checkbox">Autoriser les commandes globales en écriture</label><p class="fine">Le jeton est chiffré sur cet appareil. Quand il expire, utilise « Renouveler le jeton ». Il est envoyé exclusivement à l’API GitHub. Ne le colle jamais dans une conversation.</p>'+say('link','Vérifier et connecter','primaryFeed')
 }
 const eraseLocal=()=>'<details><summary>Effacer la copie locale de Regards</summary><p>Supprime de ce navigateur la galerie chiffrée, les notes, les épingles et l’association. Exporte tes choix avant cette opération. Le fichier original et les autres appareils restent intacts.</p>'+say('wipe','Effacer toute la copie locale','dangerFeed')+'</details>';
 function cleanup(){
   return '<h3>Terminer la suppression</h3><p>Dans les tâches planifiées de ChatGPT, supprime « Regards · Nouveautés ». Les comptes rendus passés restent dans la conversation.</p><p>'+a('https://github.com/settings/personal-access-tokens','Révoquer le jeton dédié')+'</p><p>Git conserve les anciennes versions chiffrées. Pour retirer cet historique, supprime uniquement le dépôt privé <b>regards-sync</b> dans ses '+a(repository+'/settings','réglages GitHub')+'. Des délais de rétention peuvent s’appliquer.</p><p>Sur chaque appareil, utilise « Dissocier » si l’accès est encore présent. Supprime les fichiers de jumelage, y compris les copies dans la corbeille. Les téléchargements et sauvegardes sont indépendants.</p>'+eraseLocal()
 }
 function setup(){
   if(!key)return '<h3>Ouvre une copie chiffrée</h3><p>Les nouveautés demandent une copie protégée. Exporte tes choix temporaires avant de rouvrir le lecteur.</p>';
   if(!pack)return '<h3>Un même fil sur tes appareils</h3><p>Retrouve les dernières productions et décisions repérées. Tes notes et épingles restent sur chaque appareil.</p>'+say('new','Configurer le premier appareil','primaryFeed')+say('receive','Associer le second appareil')+'<details><summary>Comment cela fonctionne</summary><p>Tes appareils déchiffrent les nouveautés transmises par ChatGPT via un dépôt GitHub privé. Le contenu envoyé est chiffré, les dates de transmission restent visibles par GitHub. Aucune connexion au dépôt avant ton accord.</p></details>'+say('cleanup','Arrêt et suppression','textFeed')+eraseLocal();
   if(!pack.rev)return '<h3>1 · Autoriser le destinataire</h3><p>Envoie uniquement cette demande à ChatGPT dans la conversation Regards. Elle contient une clé publique qui permet de chiffrer les nouveautés pour tes appareils.</p><textarea id="publicRequest" aria-label="Demande d’association sans secret" readonly rows="3" spellcheck="false">Activer mon flux Regards avec cette clé publique RSA-OAEP SHA-256 '+esc(pack.pub)+'</textarea>'+say('copy','Copier la demande','primaryFeed')+'<p class="fine">Après confirmation de ChatGPT, passe à la connexion. Si tu as déjà associé un autre appareil, utilise son fichier de jumelage à la place.</p>'+say('token','2 · Connecter ce lecteur')+say('forget','Annuler cette association','dangerFeed');
   const pause=pack.state==='paused';
   return '<h3>Cet appareil</h3><p>'+ (pack.local?'Aucune vérification automatique.':'À l’ouverture et au retour dans Regards, les nouveautés sont vérifiées si le réseau est disponible.')+'</p>'+say('local',pack.local?'Reprendre ici':'Suspendre sur cet appareil')+say('send','Associer un autre appareil')+say('token','Renouveler le jeton','textFeed')+'<h3>Tous les appareils</h3><p>Les commandes globales agissent sur les prochaines collectes et se propagent à la prochaine connexion. Une tâche déjà lancée peut finir.</p>'+(pack.write?say(pause?'resume':'pause',pause?'Reprendre la collecte':'Suspendre la collecte partout','primaryFeed'):'<p>Lecture seule. Dis à ChatGPT « Mets Regards en pause » ou « Reprends Regards » pour gérer la tâche.</p>')+'<p class="fine">La tâche ChatGPT reste programmée en cas de pause du flux. Elle vérifie son état. Pour arrêter aussi ces vérifications, suspends la tâche dans ChatGPT.</p><details><summary>Déconnexion et suppression</summary><p>Dissocier efface ici les nouveautés, les clés du flux et le jeton. Tes notes sont conservées. Pense au jumelage avant de retirer ton dernier appareil.</p>'+say('forget','Dissocier cet appareil','dangerFeed')+(pack.write?'<p>Vider arrête les futures collectes et retire les nouveautés du flux courant. Les anciennes versions chiffrées restent dans Git et les appareils hors ligne gardent leur copie.</p>'+say('erase','Vider le flux et arrêter partout','dangerFeed'):'')+say('cleanup','Guide de suppression complète','textFeed')+'</details>'+eraseLocal()
 }
 function panel(){
   if(conflict)return '<p>La copie locale a changé ou est illisible. Rouvre le lecteur sans effacer tes notes.</p>';
   if(activeTab==='cleanup')return cleanup();
   if(activeTab==='settings')return setup();
   if(activeTab==='token')return tokenBox();
   if(activeTab==='send')return '<h3>Transférer par AirDrop</h3><p>Le fichier de jumelage contient la clé du flux et le jeton, protégés par le mot de passe Regards de cet appareil. Il ne contient pas tes projets ni tes notes.</p><p>Transmets-le uniquement à ton autre appareil, par AirDrop. Dans le lecteur sur cet appareil, ouvre ta copie chiffrée puis choisis « Nouveautés » et « Associer le second appareil ».</p>'+say('download','Enregistrer le jumelage chiffré','primaryFeed')+'<p class="fine">Après association, efface le fichier des deux appareils. Ne le dépose pas sur GitHub ou dans ChatGPT.</p>';
   if(activeTab==='receive')return '<h3>Recevoir le jumelage</h3><p>Depuis le premier appareil, ouvre Nouveautés puis Réglages et « Associer un autre appareil ». Transmets le fichier par AirDrop.</p><label>Fichier de jumelage chiffré<input type="file" id="pairFile"></label><label>Mot de passe Regards du premier appareil<input type="password" id="pairPass" autocomplete="off"></label>'+say('import','Vérifier et associer','primaryFeed');
   return '<div class="feedHead"><span class="fine">'+(pack.checked?'Vérifié le '+esc(new Date(pack.checked).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})):'')+'</span>'+say(pack.local?'local':'refresh',pack.local?'Reprendre ici':'Actualiser','textFeed')+'</div>'+feedHtml()
 }
 function draw(){
   paint();if(!modal)return;
   const news=pack?.rev>0;
   modal.innerHTML='<div class="feedTop"><h2 id="headingFeed">Nouveautés</h2>'+say('close','Fermer','textFeed')+'</div><div class="feedInner">'+(news&&activeTab==='news'?say('settings','Réglages et pause','smallFeed'):activeTab==='settings'?(news?say('news','Retour aux nouveautés','textFeed'):''):say('settings','Retour aux réglages','textFeed'))+'<div class="feedState" role="status"></div><div id="feedBody">'+panel()+'</div></div>';
   paintStatus();modal.scrollTop=0;modal.querySelector('button').focus({preventScroll:true})
 }
 function paintStatus(){
   if(!modal)return;
   const el=modal.querySelector('.feedState');
   el.textContent=busy?'Vérification en cours…':error||status||(pack?.local?'Suspendu ici.':pack?.state==='paused'?'Collecte en pause.':'');
   el.classList.toggle('bad',!!error&&!busy);
   modal.querySelectorAll('button:not([data-feed=close])').forEach(b=>b.disabled=busy)
 }
 function show(){
   focusBack=document.activeElement;activeTab=pack?.rev?'news':'settings';
   modal=document.createElement('dialog');modal.id='newsPanel';modal.setAttribute('aria-labelledby','headingFeed');document.body.appendChild(modal);
   modal.addEventListener('cancel',e=>{e.preventDefault();closePanel()});
   modal.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();closePanel()}});
   document.documentElement.classList.add('newsOpen');
   if(modal.showModal)modal.showModal();else modal.setAttribute('open','');
   draw()
 }
 function closePanel(){
   if(!modal)return;modal.remove();modal=null;
   document.documentElement.classList.remove('newsOpen');if(focusBack?.isConnected)focusBack.focus({preventScroll:true});
   if(!busy&&pack?.feed?.length&&activeTab==='news'&&pack.seen<pack.feed[0].day)work(()=>save({...pack,seen:pack.feed[0].day}))
 }

 async function work(fn){
   if(busy)return;
   busy=true;error='';paintStatus();
   try{await fn()}catch(e){
     error=e.name==='Error'&&/^[A-ZÉÀ]/.test(e.message)?e.message:'Connexion interrompue ou données illisibles. Copie précédente conservée.';
     if(modal&&!conflict){modal.scrollTop=0;return}
   }finally{busy=false;paintStatus();paint()}
   draw()
 }
 function downloadFile(obj){
   const el=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(obj)],{type:'application/json'}));
   el.download='Regards-jumelage.json';el.href=url;document.body.appendChild(el);el.click();el.remove();setTimeout(()=>URL.revokeObjectURL(url),40000)
 }
 function empty(p){return {v:1,pub:p.pub,secret:p.secret,repo:p.repo||0,token:p.token||'',write:p.write===true,rev:0,state:'live',feed:[],seen:'',local:false,checked:0}}
 async function useToken(p){
   verifyKey(p);
   const id=await verifyRepo(p);
   const q={...p,repo:id};
   const r=await remote(q,!q.rev);
   req(r,'Clé publique en attente. Demande à ChatGPT de l’activer avant de connecter Regards.');
   req(r.doc.state!=='erased','Ce flux a été effacé.');
   await save({...q,rev:r.doc.rev,state:r.doc.state,feed:r.feed,checked:Date.now()});
   activeTab='news';resetStatus(r.doc.state==='paused'?'Collecte en pause.':'Appareil associé.')
 }
 async function receive(){
   const f=$('#pairFile').files[0],pass=$('#pairPass').value;
   req(f&&f.size<18000&&pass,'Sélectionne le fichier et saisis le mot de passe.');
   let p;
   try{
     const o=JSON.parse(await f.text());
     req(o.v===1&&o.salt.length===24&&bin(o.salt).length===16);
     const k=await derive(pass,bin(o.salt));
     p=empty(decode(await read(k,'feed.transfer.v1',o.box)));await checkPair(p);
   }catch{fail('Mot de passe ou fichier de jumelage incorrect.')}
   await useToken(p)
 }
 async function action(id){
   if(id==='show'){if(!modal)show();return}
   if(id==='close'){closePanel();return}
   if(!modal)return;
   if(id.startsWith('see-')){
     const project=id.slice(4);closePanel();
     const b=document.createElement('button');b.dataset.open=project;b.hidden=true;main.append(b);b.click();b.remove();return
   }
   if(['settings','token','receive','news','cleanup','send'].includes(id)){activeTab=id;error='';status='';draw();return}
   if(id==='copy'){
     const el=$('#publicRequest');
     try{await navigator.clipboard.writeText(el.value);resetStatus('Demande copiée. Colle-la dans la conversation Regards.')}
     catch{el.focus();el.select();resetStatus('Sélectionne et copie la demande ci-dessous.')}
     paintStatus();return
   }
   if(!key||conflict)return;
   if(id==='new'&&!pack){
     const keys=await subtle.generateKey({...algorithm,modulusLength:3072,publicExponent:new Uint8Array([1,0,1])},true,['encrypt','decrypt']);
     const pub=b64(new Uint8Array(await subtle.exportKey('spki',keys.publicKey)));
     const secret=b64(new Uint8Array(await subtle.exportKey('pkcs8',keys.privateKey)));
     await save(empty({pub,secret}));activeTab='settings';resetStatus('Clés créées sur cet appareil.');
   }
   if(id==='link'){
     const token=$('#feedToken').value.trim(),write=$('#feedWrite').checked;
     await useToken({...pack,token,write})
   }
   if(id==='import'&&!pack)await receive();
   if(id==='download'){
     const {v,pub,secret,repo,token,write}=pack;
     downloadFile({v:1,salt:JSON.parse(existing)[0],box:await seal(key,'feed.transfer.v1',json({v,pub,secret,repo,token,write}))});
     resetStatus('Fichier préparé. Garde-le privé.')
   }
   if(id==='refresh')await refresh();
   if(id==='local'){
     await save({...pack,local:!pack.local});resetStatus(pack.local?'Synchronisation suspendue ici.':'Synchronisation reprise ici.');
     if(!pack.local)await refresh()
   }
   if(id==='pause'&&confirm('Suspendre la collecte sur tous les appareils au prochain contrôle ?'))await refresh('paused');
   if(id==='resume'&&confirm('Relancer le flux sans rattraper les jours suspendus ?'))await refresh('live');
   if(id==='erase'&&confirm('Vider définitivement le flux courant et dissocier les appareils à leur prochaine synchronisation ? Les notes et l’historique Git restent intacts.'))await refresh('erased');
   if(id==='forget'&&confirm('Supprimer ici la clé, le jeton et les nouveautés ? Sans autre appareil ou fichier de jumelage, les anciennes nouveautés seront illisibles. La collecte à distance reste indépendante.')){
     await save(null);resetStatus('Appareil dissocié. Tes notes sont conservées.');activeTab='settings'
   }
   if(id==='wipe'&&confirm('Effacer la copie, les notes, les épingles et le jumelage sur cet appareil ? Cette opération ne suspend pas la collecte.')) {
     req(await flush(),'Sauvegarde en attente. Exporte tes notes avant de fermer.');
     if(prompt('Pour confirmer la perte de tes choix locaux, écris EFFACER.')==='EFFACER'){
       req(localStorage.getItem(root)===existing&&current===localStorage.getItem(storeKey)&&localStorage.getItem(root+'.notes')===notes,'Une autre fenêtre a changé tes données. Rouvre Regards.');
       [storeKey,root+'.notes',root].forEach(k=>localStorage.removeItem(k));location.reload()
     }
   }
 }
 document.addEventListener('click',e=>{
   const item=e.target.closest('button[data-feed]');
   if(!item||item.disabled)return;
   e.stopImmediatePropagation();const id=item.dataset.feed;
   if(['show','close','copy','settings','token','receive','news','cleanup','send'].includes(id)||id.startsWith('see-'))action(id);
   else work(()=>action(id))
 },true);
 new MutationObserver(paint).observe(main,{childList:true});
 window.addEventListener('storage',e=>{if([storeKey,root,null].includes(e.key)){conflict=true;error='Autre fenêtre modifiée. Rouvre le lecteur.';draw()}});
 const auto=()=>{if(!busy&&!conflict&&!modal&&pack?.rev&&!pack.local&&document.visibilityState==='visible'&&Date.now()-lastChecked>60000)work(()=>refresh())};
 document.addEventListener('visibilitychange',auto);window.addEventListener('online',auto);window.addEventListener('pageshow',auto);
 async function load(){
   if(key){
     current=localStorage.getItem(storeKey);
     if(current){pack=decode(await read(key,'feed.local.v1',JSON.parse(current)));if(pack.rev)verifyKey(pack)}
   }
   paint();auto()
 }
 load().catch(()=>{conflict=true;paint()})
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
