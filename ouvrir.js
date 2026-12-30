'use strict';
(()=>{
 const $=s=>document.querySelector(s),baseKey='regards-reader-encrypted-01', te=new TextEncoder(),td=new TextDecoder();
 const approved='21774ba97c22dda7986ce7fc62efddc1785dd78689777da7cd8ea94a8e1496da';
 const readerVersion=$('#readerVersion').textContent,readerArt=$('#vista').src;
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
// Une seule écriture bascule la copie active, après contrôle des nouvelles données.
 const slots=baseKey+'.slots', choiceKey='regards-memoire-1';
 const hex=a=>Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');
 const encodeJSON=v=>te.encode(JSON.stringify(v));
 const parseJSON=v=>JSON.parse(td.decode(v));
 const insist=(x,msg)=>{if(!x)throw Error(msg||'Copie non reconnue.')};
 const stamp=()=>new Date().toISOString();
 const moment=t=>new Date(t).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
 let pointer=null, roots=[baseKey], root=baseKey;
 const parts=['','.notes','.feed'];
 function unchanged(){
   return localStorage.getItem(slots)===pointer&&localStorage.getItem(root)===existing
 }
 function forgetSlot(k){for(const suf of parts)localStorage.removeItem(k+suf)}
 function updateRoots(rs){
   insist(pointer===localStorage.getItem(slots),'Une autre fenêtre a changé la copie. Rouvre Regards.');
   const v=JSON.stringify(rs);localStorage.setItem(slots,v);pointer=v;roots=rs
 }
 function pwValid(p,q){
   insist(p.length>=12&&p.trim()===p,'Choisis 12 caractères ou plus, sans espace au début ni à la fin.');
   insist(p===q,'Les mots de passe diffèrent.')
 }
 async function switchTo(buf,obj,account,pass,keepOld,same){
   await check(buf);
   const id=baseKey+'-'+hex(rand(12)),salt=rand(16),k=await derive(pass,salt);
   const encrypted=[JSON.stringify([b64(salt),await seal(k,'document',buf)]),JSON.stringify(await seal(k,'choices',encodeJSON(obj))),account?JSON.stringify(await seal(k,'feed.local.v1',encodeJSON(account))):null];
   const safe=()=>{insist(unchanged()&&same(),'Une autre fenêtre a modifié la copie. Rouvre Regards.')};
   safe();
   try{
     encrypted.forEach((v,i)=>{if(v!==null)localStorage.setItem(id+parts[i],v)});
     const values=parts.map(s=>localStorage.getItem(id+s));
     const [t,doc]=JSON.parse(values[0]),probe=await derive(pass,bin(t));
     await check(await read(probe,'document',doc));
     for(const i of [1,2])if(encrypted[i]!==null){
       const test=await read(probe,i===1?'choices':'feed.local.v1',JSON.parse(values[i]));
       insist(td.decode(test)===JSON.stringify(i===1?obj:account))
     }
     safe();
     const rs=roots.filter(x=>x!==root&&localStorage.getItem(x));
     updateRoots([id,...(keepOld&&existing?[root]:[]),...rs])
   }catch(e){forgetSlot(id);throw e}
   if(!keepOld&&existing)forgetSlot(root);
   location.reload()
 }
 function localData(data){
   insist(data&&data.v===3&&data.values&&typeof data.values==='object'&&!Array.isArray(data.values));
   const obj=data.values;
   for(const name of [choiceKey,choiceKey+'-avant']){
     if(obj[name]!==undefined){
       const p=JSON.parse(obj[name]);
       insist(p.version===2&&Array.isArray(p.pinned)&&p.pinned.length<=3&&p.marks&&p.ratings&&p.mix)
     }
   }
   const a=data.account;
   if(a){
     insist(a.v===1&&typeof a.pub==='string'&&typeof a.secret==='string'&&a.pub.length===564&&typeof a.token==='string'&&Number.isSafeInteger(a.rev)&&Array.isArray(a.feed)&&a.feed.length<=30);
     insist(!a.rev||(/^github_pat_[A-Za-z0-9_]{40,200}$/.test(a.token)&&Number.isSafeInteger(a.repo)));
     // Le retour en ligne reste volontaire. Le cache des nouvelles sera relu.
     a.feed=[];a.checked=0;a.seen='';a.local=true;a.write=false
   }
   if(a&&obj.sync3?.base&&obj.sync3?.space)obj.sync3.on=false;else delete obj.sync3;
   return data
 }
 function initRescue(){
   $('#restorePanel').hidden=false;
   const restore=async (e,test=false)=>{
     e.preventDefault();issue('');
     const msg=$('#rescueMsg'),f=$('#restoreFile').files[0],pass=$('#rFirst').value,code=$('#restoreKey').value.replace(/[\s-]/g,'').toLowerCase();
     const save=$('#restoreGo'),testBtn=$('#testRestore');save.disabled=testBtn.disabled=true;msg.textContent='Contrôle en cours…';
     try{
       if(!test)pwValid(pass,$('#rAgain').value);
       insist(f&&f.size<4700000&&/^[0-9a-f]{40}$/.test(code),'Choisis un secours Regards et sa clé de 10 groupes.');
       const oldNotes=localStorage.getItem(root+'.notes'),oldAccount=localStorage.getItem(root+'.feed');
       let b,d;
       try{
         const a=JSON.parse(await f.text());
         insist(a.format==='Regards-3'&&bin(a.salt).length===16);
         const k=await derive(code,bin(a.salt));
         d=localData(parseJSON(await read(k,'recovery.v3',a.box)));
         b=bin(d.document);await check(b)
       }catch{throw Error('Clé ou fichier de secours incorrect. Ta copie actuelle reste intacte.')}
       if(test){
          msg.textContent='Secours du '+moment(d.time)+' vérifié. '+(d.account?'Jumelage inclus.':'Sans jumelage.')+' Aucune donnée modifiée.';
          $('#restoreKey').value='';return
       }
       if(!confirm('Restaurer la sauvegarde du '+moment(d.time)+' avec un nouveau mot de passe ? '+(existing?'Ta copie précédente restera disponible avec son ancien mot de passe. ':'')+'La synchronisation sera en pause.')){msg.textContent='Restauration annulée.';return}
       await switchTo(b,d.values,d.account,pass,true,()=>oldNotes===localStorage.getItem(root+'.notes')&&oldAccount===localStorage.getItem(root+'.feed'))
     }catch(e){msg.textContent=e.name==='Error'?e.message:'Restauration impossible. Vérifie l’espace libre.'}
     finally{save.disabled=testBtn.disabled=false}
   };
   $('#rescueForm').onsubmit=e=>restore(e);
   $('#testRestore').onclick=e=>restore(e,true);
   const list=$('#previous');
   roots.slice(1).forEach((id,i)=>{
     if(!localStorage.getItem(id))return;
     const el=document.createElement('button');el.type='button';el.textContent='Revenir à la copie précédente'+(i?' ('+(i+1)+')':'');
     el.onclick=()=>{if(confirm('Ouvrir cette copie avec son ancien mot de passe ? La copie actuelle sera conservée.')){
       try{updateRoots([id,...roots.filter(x=>x!==id)]);location.reload()}catch{issue('Rouvre cette page.')}
     }};
     list.append(el)
   })
 }



// Les pistes restent indépendantes des décisions et des notes synchronisables.
function ouvrirPistes({mode, readLocal, writeLocal}) {
  const format='de-fil-en-fil.vers-regards', max=32768, enc=new TextEncoder();
  const hereId=()=>lastDialog()?.k==='project'?lastDialog().x:'';
  const exact=(obj,keys)=>obj && !Array.isArray(obj) && typeof obj==='object' &&
    Object.keys(obj).sort().join('|')===keys.slice().sort().join('|') &&
    keys.every(k=>Object.prototype.hasOwnProperty.call(obj,k));
  const requireOk=ok=>{if(!ok)throw Error('Piste incompatible')};
  function valid(p){
    requireOk(exact(p,['format','version','titre','url','date','source','question'])&&p.format===format&&p.version===1);
    for(const [k,n] of Object.entries({titre:500,url:2048,source:300,question:1200})){
      const s=p[k];
      requireOk(typeof s==='string' && s.trim() && s.length<=n && !/[\x00-\x09\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/.test(s));
      if(k!=='question')requireOk(!/[\r\n]/.test(s));
    }
    const u=new URL(p.url);
    requireOk(/^https:\/\/[^/]/i.test(p.url) && !/[\s\\]/.test(p.url) && u.protocol==='https:' && u.hostname && !u.username && !u.password);
    requireOk(typeof p.date==='string' && (!p.date||(/^\d{4}-\d{2}-\d{2}$/.test(p.date)&&new Date(p.date+'T00:00:00Z').toISOString().slice(0,10)===p.date)));
    return p;
  }
  function canon(p){
    const u=new URL(p.url);
    for(const k of [...u.searchParams.keys()])if(/^(utm_.*|fbclid|gclid)$/i.test(k))u.searchParams.delete(k);
    return u.href;
  }
  let disk=null,items=[],blocked=false,busy=false;
  try{
    disk=readLocal();
    if(disk!==null){
      const arr=JSON.parse(disk);
      requireOk(Array.isArray(arr)&&arr.length<=500);
      for(const r of arr)requireOk(exact(r,['projet','piste'])&&get(r.projet)&&valid(r.piste));
      items=arr;
    }
  }catch{blocked=true}
  const scope=mode==='chiffre'?'Pistes chiffrées sur cet appareil, incluses dans le secours complet. Hors synchronisation et export des choix.':
    mode==='local'?'Pistes locales dans ce navigateur, en clair et distinctes des choix. Garde tes fichiers JSON.':
    'Session temporaire. Tes pistes disparaîtront à la fermeture. Garde tes fichiers JSON.';
  const css=document.createElement('style');
  css.textContent=`
    .filEntry{width:100%;display:flex;align-items:center;text-align:left;gap:12px;background:#f1f6f1;border-radius:14px;border:1px solid #c9ded4;color:#135944;padding:12px 16px;min-height:48px;line-height:1.35}
    .filEntry span{flex:1}.filEntry small{display:block;color:#385854;font-size:.92rem;margin-top:2px}.filEntry b{font-size:1.03rem}
    .filEntry:hover{border-color:#096351}.filEntry.filHome{margin:18px 0}
    #filBox{display:grid;gap:14px;overflow-wrap:anywhere;line-height:1.4}
    #filBox .filCard{display:grid;gap:6px;border:1px solid #c8dcd4;background:#f4f9f4;padding:15px;border-radius:14px}
    #filBox .filCard h3{font:normal 1.4rem/1.16 var(--serif);color:#14433b}
    #filBox .filCard p{white-space:pre-wrap;line-height:1.4}
    #filBox a{display:block;min-height:44px;line-height:1.36;word-break:break-word;padding:8px 0}
    #filBox label{display:grid;gap:6px;font-weight:650}#filBox select{font-weight:400;min-height:46px}
    #filBox .btn{width:100%}#filBox textarea{margin-block:0 10px}
    #filBox [role=status]:empty,#filBox [role=alert]:empty{display:none}
    #filBox [role=status]{border-left:4px solid #096351;padding:6px 12px;color:#0b5746}
    #filBox [role=alert],#filBox .filDanger{color:#8f2f25}
    #filBox .filMinor{display:flex;flex-wrap:wrap;gap:4px 15px}
    #filBox .filChoice{font-weight:600;color:#104536}
    #filBox .filCard button.text{justify-content:flex-start;text-align:left}
  `;
  document.head.append(css);
  function paint(){
    const anchor=document.querySelector('#main .minis'), journal=document.querySelector('#main .journal aside');
    const project=hereId(),inside=document.querySelector('#sheet [data-record]')?.parentElement;
    const slot=(a,kind,id='')=>{
      if(!a)return;
      const n=items.filter(x=>!id||x.projet===id).length;
      let btn=document.querySelector('#fil'+kind);
      if(!btn){
        btn=document.createElement('button');btn.id='fil'+kind;btn.type='button';
        btn.className='filEntry fil'+kind;
        btn.onclick=()=>open(id);
        if(kind==='Journal')a.append(btn);else a.after(btn);
      }
      const sub=blocked?'Stockage à vérifier':n?n+' piste'+(n>1?'s':'')+(id?' pour ce projet':' à retrouver'):'Rattacher une découverte'+(id?' à ce projet':'');
      btn.innerHTML='<span><b>De fil en fil</b><small>'+esc(sub)+'</small></span>'+icon('arrow');
    };
    slot(anchor,'Home');slot(journal,'Journal');
    if(project)slot(inside,'ProjectEntry',project);
    const panel=document.querySelector('#filBox');
    if(panel&&!panel.hasAttribute('data-fil-loaded'))hydrate(lastDialog().x.filStart || '');
  }
  const obs=new MutationObserver(paint);
  for(const id of ['main','sheet'])obs.observe(document.getElementById(id),{childList:true});
  paint();
  function open(start){
    dialog('pick',{title:'De fil en fil',filStart:start,body:'<div id="filBox" tabindex="-1"></div>'});
    hydrate(start);
  }
  function hydrate(start){
    const box=document.getElementById('filBox'), find=s=>box.querySelector(s);
    box.dataset.filLoaded='yes';
    let preferred=start,temp=0;
    function frame(body){
      ++temp;
      box.innerHTML=body;
      document.getElementById('sheet').scrollTop=0;box.focus({preventScroll:true});
    }
    function source(p){
      const host=new URL(p.url).hostname;
      return `<small>${esc(p.source)}${p.date?' · '+esc(dateOf(p.date)):''}</small><h3>${esc(p.titre)}</h3>
        <p>${esc(p.question)}</p><a target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" href="${esc(p.url)}">Ouvrir ${esc(host)} ${icon('external')}</a>
        <details><summary>Adresse complète</summary><small>${esc(p.url)}</small></details>`;
    }
    async function save(next,msg){
      if(busy||blocked||!box.isConnected)return;
      busy=true;
      const buttons=[...box.querySelectorAll('button')].filter(b=>!b.disabled);
      buttons.forEach(b=>b.disabled=true);
      try{
        const s=JSON.stringify(next);
        if(next.length>500||enc.encode(s).length>600000){
          find('[role=alert]').textContent='Trop de pistes. Exporte et retire les plus anciennes avant de recommencer.';return;
        }
        await writeLocal(disk,s);
        disk=s;items=next;paint();
        if(box.isConnected)list(msg);else notify(msg);
      }catch{
        const error='Écriture impossible. Vérifie l’espace libre ou rouvre la copie la plus récente. Aucun changement appliqué.';
        if(box.isConnected)find('[role=alert]').textContent=error;else notify(error);
      }finally{busy=false;buttons.forEach(b=>b.disabled=false)}
    }
    function list(msg=''){
      if(blocked)return frame('<p role="alert">Lecture des pistes impossible. La copie a été laissée intacte. Rouvre le lecteur ou vérifie ton secours.</p>');
      const shown=items.filter(r=>!preferred||r.projet===preferred);
      frame(`<p role="status">${esc(msg)}</p>${preferred?'<p class="filChoice">'+esc(nameOf(get(preferred)))+'</p>':''}
        <p>Choisis le fichier JSON de De fil en fil. Vérifie la source et la question avant de les rattacher.</p>
        <input hidden type="file" id="filFile" accept=".json,application/json">
        <button class="btn solid" id="filPick">Choisir une piste</button>
        <details><summary>Coller le JSON</summary><textarea id="filText" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Piste au format JSON" maxlength="32768"></textarea><button class="btn" id="filRead">Voir l’aperçu</button></details>
        <p role="alert"></p><small>${esc(scope)}</small>
        ${preferred?'<button class="text" id="filAll">Voir tous les projets</button>':''}
        ${shown.length?'<h3>Pistes rattachées</h3>':''}
        ${shown.map(r=>`<article class="filCard"><button class="text" data-open="${esc(r.projet)}">${esc(nameOf(get(r.projet)))} ${icon('arrow')}</button>
          ${source(r.piste)}<div class="filMinor"><button class="text" data-fil-dl>Exporter la piste</button><button class="text filDanger" data-fil-remove>Retirer</button></div></article>`).join('')}`);
      if(preferred)find('#filAll').onclick=()=>{preferred='';list()};
      [...box.querySelectorAll('.filCard')].forEach((el,i)=>{
        const row=shown[i];
        el.querySelector('[data-fil-dl]').onclick=()=>download(JSON.stringify(row.piste,null,2),'Piste-De-fil-en-fil.json','application/json');
        el.querySelector('[data-fil-remove]').onclick=()=>{
          frame(`<p>Retirer cette piste de « ${esc(nameOf(get(row.projet)))} » ? Seul ce rattachement sera supprimé.</p><article class="filCard">${source(row.piste)}</article>
            <button class="btn" id="filCancel">Annuler</button><button class="btn filDanger" id="filRemove">Confirmer le retrait</button><p role="alert"></p>`);
          find('#filCancel').onclick=()=>list();
          find('#filRemove').onclick=()=>save(items.filter(t=>t!==row),'Rattachement retiré.');
        };
      });
      const invalid='Piste refusée. Vérifie le format JSON de De fil en fil, l’adresse HTTPS et la limite de 32 Kio. Aucun ajout.';
      function load(s){
        try{
          requireOk(enc.encode(s).length<=max);
          preview(valid(JSON.parse(s.trim())));
        }catch{find('[role=alert]').textContent=invalid}
      }
      find('#filPick').onclick=()=>find('#filFile').click();
      find('#filRead').onclick=()=>load(find('#filText').value);
      find('#filFile').onchange=async e=>{
        const f=e.target.files[0];e.target.value='';if(!f)return;
        const task=++temp;
        try{
          requireOk(f.size<=max);
          const data=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
          if(box.isConnected&&task===temp)load(data);
        }catch{if(box.isConnected&&task===temp)find('[role=alert]').textContent=invalid}
      };
    }
    function preview(p){
      const grouped=domains.map(d=>`<optgroup label="${esc(d)}">${rows.filter(r=>r.domain===d).map(r=>`<option value="${esc(r.id)}">${esc(nameOf(r))}</option>`).join('')}</optgroup>`).join('');
      frame(`<p class="filChoice">Aperçu avant ajout</p><article class="filCard">${source(p)}</article>
        <label>Projet à relier<select id="filProject"><option value="">Choisir un projet…</option>${grouped}</select></label>
        <p role="status"></p><p role="alert"></p>
        <button class="btn solid" id="filCommit" disabled>Rattacher la piste</button><button class="btn" id="filCancel">Annuler</button>
        <small>${esc(scope)} Aucun choix ni mémo ne sera modifié.</small>`);
      const sel=find('#filProject'),apply=find('#filCommit');
      const check=()=>{
        const project=sel.value;
        const dup=items.some(r=>r.projet===project&&canon(r.piste)===canon(p));
        apply.disabled=!get(project)||dup;
        find('[role=status]').textContent=dup?'Cette source est déjà rattachée à ce projet. Sa question est conservée.':project&&nameOf(get(project)).length>32?nameOf(get(project)):'';
        return !apply.disabled;
      };
      sel.value=preferred;sel.onchange=check;check();
      apply.onclick=()=>{
        if(!check())return;
        const project=sel.value;
        save([{projet:project,piste:p},...items],'Piste rattachée à « '+nameOf(get(project))+' »'+(mode==='temp'?' pour cette session.':'.'));
      };
      find('#filCancel').onclick=()=>list('Ajout annulé.');
    }
    list();
  }
}

 function mount(bytes,key,values){
  let afterEdit=()=>{};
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
    if(k===choiceKey)afterEdit(values[k],v);
    values[k]=v;
    const i=++version;
    pending=pending.then(async()=>{
     if(i!==version)return;
     const data=await seal(key,'choices',te.encode(JSON.stringify(values)));
     if(!unchanged()||localStorage.getItem(root+'.notes')!==notes)throw Error('conflit');
     const saved=JSON.stringify(data);localStorage.setItem(root+'.notes',saved);notes=saved;
     unsafe=false;$('#saveFail')?.remove();
     if(i===version&&$('#saved'))$('#saved').textContent='Choix chiffrés sur cet appareil.'
    }).catch(warning);
   }
  };
  document.querySelector('style').textContent=css+"#newsEntry{display:flex;align-items:center;gap:12px;width:100%;margin:0 0 18px;border:1px solid #d5e0dc;border-radius:16px;padding:12px 16px;min-height:50px;background:#fff;color:#135944}\n#newsEntry.new{background:#e5f3ed;border-color:#98c9b3}\n#newsEntry span{flex:1;line-height:1.28;font-size:.95rem;color:#364f49}\n#newsEntry b{font-size:1.6rem;line-height:1}\n#newsEntry:hover,#newsPanel button:hover{border-color:#096351}\nhtml.newsOpen{overflow:hidden}\n#newsPanel{color:#172e30;position:fixed;z-index:110;inset:0;margin:auto;max-height:88vh;overscroll-behavior:contain;overflow-y:auto;max-width:100%;width:35rem;background:#fffefa;padding:0;border:0;border-radius:24px;box-shadow:0 12px 70px #112c2738;line-height:1.5}\n#newsPanel::backdrop{background:#162e2c70}\n#newsPanel .feedTop,#newsPanel .feedHead{display:flex;align-items:center;justify-content:space-between;gap:12px}\n#newsPanel .feedTop{position:sticky;top:0;z-index:1;background:#fffefa;border-bottom:1px solid #d5e0dc;padding:10px 24px}\n#newsPanel .feedTop h2{font:normal 1.8rem Georgia,serif;letter-spacing:-.04em}\n#newsPanel .feedInner{padding:10px 24px 30px}\n#newsPanel h3{margin:18px 0 10px}\n#newsPanel p{margin:10px 0 14px}\n#newsPanel button{display:block;color:#115d4e;background:white;border-radius:12px;border:1px solid #c1d3cb;min-height:46px;padding:10px 14px;font-weight:625;margin:8px 0;width:100%;text-align:center;line-height:1.3}\n#newsPanel button.primaryFeed{background:#096351;color:white;border-color:#096351}\n#newsPanel button.dangerFeed{color:#8f2f25;border-color:#e1c0b9}\n#newsPanel button.textFeed,#newsPanel button.smallFeed{width:auto;border:none;background:transparent;margin:0;padding:7px 0;text-align:left;text-decoration:underline;text-underline-offset:3px}\n#newsPanel button.smallFeed{display:inline-block;padding:8px 14px;border:1px solid #c1d3cb;text-decoration:none}\n#newsPanel button:disabled{opacity:.66}#newsPanel #collectBox{margin:0 0 16px;padding:4px 14px 0;background:#edf5ef;border:1px solid #d5e0dc;border-radius:16px}#newsPanel #collectBox summary{cursor:pointer;line-height:1.35;min-height:44px;padding:11px 0;font-weight:600;font-size:.92rem;color:#175545}#newsPanel #collectBox .fine{line-height:1.45;color:#354d44;font-size:.94rem}#newsPanel #collectBox button:disabled{opacity:1;color:#3d574f;background:#d8e6e1;border-color:#b7cfc4}#newsPanel .feedHead{margin:4px 0;gap:8px}#newsPanel .feedHead .textFeed{flex-shrink:0;white-space:nowrap}#newsPanel .feedHead .fine{line-height:1.35}#newsPanel #collectBox details{margin-top:8px}\n#newsPanel details{border-top:1px solid #dce2db;margin-top:12px}\n#newsPanel .feedState:not(:empty),#newsPanel .emptyFeed{background:#e3f2eb;padding:12px 15px;border-radius:13px;font-size:.94rem;margin:10px 0}\n#newsPanel .feedState.bad{background:#fff0d6;color:#78351b}\n#newsPanel label{display:block;margin:10px 0;font-weight:600}\n#newsPanel input:not([type=checkbox]),#newsPanel textarea{padding:10px;margin:6px 0;display:block;width:100%;font-size:max(16px,1rem);background:#fff;border:1px solid #839c94;border-radius:10px}\n#newsPanel .optFeed{display:flex;gap:12px;min-height:44px;align-items:center}\n#newsPanel input[type=checkbox]{width:22px;height:22px;flex-shrink:0;accent-color:#096351}\n#newsPanel article{padding:16px;border:1px solid #c6d9d2;background:white;border-radius:16px;margin:8px 0 15px}\n#newsPanel article strong{font:normal 1.4rem/1.2 Georgia,serif;color:#164e45}\n#newsPanel .hintFeed{padding-left:12px;border-left:3px solid #aa792e}\n#newsPanel .linksFeed{display:flex;gap:0 20px;align-items:center;flex-wrap:wrap}\n#newsPanel a{display:inline-flex;align-items:center;font-weight:600}\n@media(max-width:620px),(max-height:460px){\n #newsPanel{width:100%;max-height:100%;height:100%;border-radius:0}\n #newsPanel .feedTop{padding:calc(6px + env(safe-area-inset-top)) calc(16px + env(safe-area-inset-right)) 6px calc(16px + env(safe-area-inset-left))}\n #newsPanel .feedInner{padding:10px calc(16px + env(safe-area-inset-right)) calc(26px + env(safe-area-inset-bottom)) calc(16px + env(safe-area-inset-left))}\n #newsEntry{gap:9px;padding:10px 11px;font-size:.94rem}\n #newsEntry span{font-size:.87rem}\n}\n#newsPanel summary{list-style:none;padding-inline-start:0}\n#newsPanel summary::-webkit-details-marker{display:none}\n#newsPanel summary::before{content:'＋';color:#13604f;padding-right:6px}\n#newsPanel details[open]>summary::before{content:'−'}\n#newsPanel label input{max-width:100%}\n#newsPanel .linksFeed a{line-height:1.35}\n@media(max-height:540px){#newsPanel .feedInner{padding-top:2px}#newsPanel h3{margin:8px 0}#newsPanel .feedState{margin:6px 0;padding:7px 10px}#newsPanel article{padding:12px}}\n";
  document.querySelector("style").textContent+="#openVault{display:flex;width:100%;margin:-8px 0 18px;gap:8px;align-items:center;justify-content:space-between;background:#f1f3eb;border:1px solid #d5e0dc;border-radius:14px;min-height:48px;color:#0b5746;padding:10px 15px;text-align:left;font-size:.95rem}#openVault small{text-align:right;font-size:.84rem;max-width:60%;line-height:1.3}\n#openVault.alert small{color:#8f2f25}#newsPanel .panelBlock{margin:8px 0 18px;background:#eff4ed;padding:12px 14px;border-radius:14px}\n#newsPanel h3{line-height:1.28}#newsPanel .panelBlock p{margin:3px 0 9px}\n#newsPanel .panelBlock h3{margin:0 0 6px}\n#newsPanel .fine{font-size:.92rem;color:#425657}\n#newsPanel .feedInner{overflow-wrap:anywhere}\n#newsPanel .candidate{white-space:pre-wrap;max-height:30vh;overflow:auto;background:#fff;padding:8px 10px;border:1px solid #d6dfdb;border-radius:9px}\n#newsPanel .optFeed{padding:5px 0}\n#newsPanel input[type=checkbox]{width:22px;flex-shrink:0}\n#newsPanel #rescueCode{line-height:1.5;font:600 1.1rem/1.5 ui-monospace,monospace;text-align:left;overflow-wrap:normal;word-spacing:.35rem;background:#fff;border-radius:8px;padding:12px;user-select:all;-webkit-user-select:all}\n#newsPanel #headingFeed{font-size:clamp(1.3rem,6vw,1.7rem)}\n#newsPanel .feedState:empty{display:none}\n#newsPanel .feedTop{position:sticky;top:0}\n#newsPanel .syncStatus{color:#145142;margin:6px 0;font-weight:600}\n#newsPanel .choiceTitle{font-size:1.07rem;font-weight:700}\n#newsPanel .bad{color:#8c271c}#newsPanel .feedInner summary{cursor:pointer;min-height:46px;padding:10px 0}\n#newsPanel .feedInner summary button{margin:0}\n#newsPanel input[type=password]{font-family:system-ui,sans-serif}\n#newsPanel .choiceBtns{display:flex;flex-wrap:wrap;gap:5px}\n#newsPanel .choiceBtns button{flex:1;margin:2px 0}\n";
  document.body.replaceChildren(...Array.from(doc.body.childNodes).filter(n=>n.nodeName!=='SCRIPT'||n.id==='dataset'));
  const child=document.createElement('script');child.textContent=app;document.body.appendChild(child);
  // Les repères restent hors du contenu chargé et des commandes du projet.
  const signature=document.createElement('style');
  signature.textContent=`
    .rgEdition{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;margin:0 0 12px;box-sizing:border-box;font:650 14px/1.35 -apple-system,system-ui,sans-serif;color:#103c30}
    .rgEdition:before{content:'';display:block;width:74px;height:36px;border-radius:50%;transform:rotate(-12deg);background:center/cover url("${readerArt}")}
    .rgEdition span{padding:5px 10px;background:#103c30;color:#f6fff4;border-radius:6px;white-space:nowrap}
    @media(prefers-reduced-motion:no-preference){.rgEdition:before{animation:rgLight .18s ease-out}@keyframes rgLight{from{filter:brightness(1.22)}}}
  `;
  document.head.append(signature);
  function editionMark(host,target){
    if(!host||!target||target===host||!host.contains(target)||host.querySelector('.rgEdition'))return;
    const mark=document.createElement('div'),label=document.createElement('span');
    mark.className='rgEdition';label.textContent=readerVersion;mark.append(label);target.before(mark)
  }
  function markProject(){
    const sheet=$('#sheet');
    if(sheet?.querySelector('[data-record]'))editionMark(sheet,sheet.querySelector('h1,h2')||sheet.querySelector('[data-record]')?.parentElement)
  }
  if($('#sheet'))new MutationObserver(markProject).observe($('#sheet'),{childList:true});
  markProject();
  function insertLock(){
   editionMark($('#main'),$('#main .opening')||$('#main h1')||$('#main .journal'));
   const footer=$('.foot');if(!footer||!key||$('#lockReader'))return;
   const b=document.createElement('button');b.id='lockReader';b.textContent='Verrouiller';
   b.onclick=async()=>{await pending;if(unsafe)return warning();if(confirm('Verrouiller Regards ? Les brouillons non enregistrés seront perdus.'))location.reload()};
   footer.append(b)
  }
  new MutationObserver(insertLock).observe($('#main'),{childList:true});

  ouvrirPistes({
    mode:key?'chiffre':'temp',
    readLocal:()=>values.pistesDff1??null,
    async writeLocal(before,next){
      if(!key){values.pistesDff1=next;return}
      // Même chiffrement et même contrôle de concurrence que les choix locaux.
      // Aucun changement de choiceKey, aucun appel à afterEdit ou à la synchro.
      await pending;
      const base=notes, previous=version;
      const fresh=()=>!unsafe && unchanged() && version===previous && base===notes &&
        localStorage.getItem(root+'.notes')===base && (values.pistesDff1??null)===before;
      if(!fresh())throw Error('Copie modifiée');
      const data=await seal(key,'choices',te.encode(JSON.stringify({...values,pistesDff1:next})));
      if(!fresh())throw Error('Copie modifiée');
      const saved=JSON.stringify(data);
      localStorage.setItem(root+'.notes',saved);
      notes=saved;values.pistesDff1=next
    }
  });
  insertLock();startNews(key,async()=>{await pending;return !unsafe},bytes,values,f=>afterEdit=f);window.scrollTo(0,0);requestAnimationFrame(()=>window.scrollTo(0,0));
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
  if(pass.length<12||pass.trim()!==pass)return issue('Choisis au moins 12 caractères, sans espace au début ni à la fin.');
  if(pass!==$('#again').value)return issue('Les deux mots de passe diffèrent.');
  $('#enter').disabled=true;$('#enter').textContent='Chiffrement local…';
  try{
   const salt=rand(16),key=await derive(pass,salt),box=await seal(key,'document',file);
   if(!unchanged()||existing!==null||localStorage.getItem(root+'.notes')!==null||localStorage.getItem(root+'.feed')!==null)throw Error();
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
function startNews(key, flush,bytes,values,onEdit){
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
   if(!p){
     stopWatch();job=null;jobRead='';ownRequest='';jobChanged=false;signalMessage='';
     clearTimeout(timer);
     if(sync())await saveSync(null);
     cases=null;remoteHistory=[];syncError=''
   }
   const value=p?JSON.stringify(await seal(key,'feed.local.v1',json(p))):null;
   if(!unchanged()||current!==localStorage.getItem(storeKey)){conflict=true;fail('Une autre fenêtre a changé la copie. Rouvre Regards.')}
   if(p)localStorage.setItem(storeKey,value);else localStorage.removeItem(storeKey);
   current=value;pack=p
 }
 function validUrl(s){
   if(typeof s!=='string'||s.length>330)return false;
   return /^https:\/\/chatgpt\.com\/library\?file_id=libfile[_-][A-Za-z0-9_-]+&account_id=personal$/.test(s)||new RegExp('^https://github[.]com/'+owner+'/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*/commit/[a-f0-9]{40}$').test(s)
 }
 function validateFeed(x,day){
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
   let count=0;
   for(const group of doc.batches){
      const day=group.day;
      req(typeof day==='string'&&/^20\d\d-\d\d-\d\d$/.test(day)&&new Date(day).toISOString().slice(0,10)===day&&!days.has(day));
      days.add(day);
      const older=group.earlier===undefined?[]:group.earlier;
      req(Array.isArray(older)&&(count+=older.length+1)<=30);
      const news=[],facts=new Set(),commits=new Set();
      let previous=Infinity;
      for(const b of [group,...older.slice().reverse()]){
        req(b.day===day);
        req([b.iv,b.wrap,b.ct].every(t=>typeof t==='string'&&pattern.test(t))&&b.iv.length===16&&b.wrap.length===512&&b.ct.length<18000);
        const raw=await subtle.decrypt({name:'RSA-OAEP'},k,bin(b.wrap));
        req(raw.byteLength===32);
        const batchKey=await subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
        const bytes=await subtle.decrypt({name:'AES-GCM',iv:bin(b.iv),additionalData:te.encode('regards-1|'+b.day)},batchKey,bin(b.ct));
  
        const part=validateFeed(decode(bytes),day);
        req(part.until===b.until);
        if(part.until!==undefined){
          const t=Date.parse(part.until);
          req(typeof part.until==='string'&&part.until.endsWith('Z')&&Number.isFinite(t)&&t<previous);
          previous=t
        }else previous=-Infinity;
        for(const n of part.news){
          const fact=n.project+'|'+n.fact.trim().normalize('NFC').replace(/\s+/g,' ').toLowerCase();
          if(facts.has(fact))continue;
          const links=n.links.filter(l=>!l.url.startsWith('https://github.com/')||!commits.has(l.url));
          if(n.links.length&&!links.length)continue;
          links.forEach(l=>commits.add(l.url));facts.add(fact);news.push({...n,links})
        }
      }
      req(news.length>0);
      out.push({v:1,day,news,until:group.until})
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
    const raw=await res.text();req(raw.length<(path.startsWith('/contents/reperes.json')?1450000:980000));return JSON.parse(raw)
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
   if(r.doc.state==='live')schedule(450);
   resetStatus(r.doc.state==='paused'?'Collecte en pause pour tous.':'Dernier bulletin vérifié.');
 }
 
 const receipt=x=>x.day+(x.until?'@'+x.until:'');
 function summary(){
   if(conflict)return 'Rouvre le lecteur';
   if(!pack)return key?'Associer cet appareil':'Copie temporaire';
   if(pack.local)return 'En pause ici';
   if(pack.state==='paused')return 'Collecte en pause';
   if(!pack.token||!pack.rev)return 'Terminer l’association';
   const last=pack.feed[0];
   return last?(receipt(last)>pack.seen?'Nouveau · ':'')+last.news[0].title:'Aucune nouveauté'
 }
 function paint(){
    const anchor=$('.opening');if(!anchor)return;
    let b=$('#newsEntry');
    if(!b){b=document.createElement('button');b.id='newsEntry';b.dataset.feed='show';anchor.after(b)}
    b.innerHTML='<strong>Nouveautés</strong><span>'+esc(summary())+'</span><b aria-hidden="true">›</b>';
    if(key){
      let v=$('#openVault');
      if(!v){v=document.createElement('button');v.id='openVault';v.dataset.feed='manage';b.after(v)}
      v.innerHTML='<strong>Réglages</strong><small>'+esc(syncLabel())+'</small>';
      v.classList.toggle('alert',!!syncError||!!cases)
    }
    b.classList.toggle('new',!!(pack?.feed?.length&&receipt(pack.feed[0])>pack.seen&&!pack.local));
 }
 function feedHtml(){
   if(!pack?.feed?.length)return '<div class="emptyFeed"><h3>Rien à reprendre pour l’instant</h3><p>Les nouvelles traces apparaîtront ici après la prochaine collecte utile. Tes notes restent séparées.</p></div>';
   return pack.feed.map(batch=>'<section><h3>'+esc(date(batch.day))+'</h3>'+batch.news.map(n=>{
     const has=JSON.parse($('#dataset').textContent).rows.some(x=>x.id===n.project);
     return '<article><strong>'+esc(n.title)+'</strong><p>'+esc(n.fact)+'</p>'+(n.hint?'<p class="hintFeed">Piste · '+esc(n.hint)+'</p>':'')+'<div class="linksFeed">'+n.links.map(l=>a(l.url,l.label)).join('')+(has?say('see-'+n.project,'Voir le projet','textFeed'):'')+'</div></article>'
   }).join('')+'</section>').join('')
 }
 function tokenBox(){
   return '<h3>Accès à GitHub</h3><p>'+a(tokenURL,'Créer un jeton à permissions fines')+'</p><p>Choisis <b>Only select repositories</b>, uniquement <b>regards-sync</b>. Pour <b>Contents</b>, choisis <b>Read-only</b>. Ce niveau suffit pour recevoir les nouveautés. Pour demander une collecte ou partager tes repères, choisis Read and write pour Contents. Garde uniquement les métadonnées obligatoires en plus.</p><details><summary>Commander la pause depuis Regards</summary><p>Facultatif. Pour agir sur les deux appareils, choisis <b>Read and write</b> pour Contents du seul dépôt privé. Un tel jeton peut modifier tous les fichiers de ce dépôt. La case des commandes globales concerne la pause, la reprise et l’arrêt. Les demandes de collecte et le partage des repères sont indépendants. En lecture seule, demande la pause de la collecte à ChatGPT.</p></details><label>Jeton GitHub réservé à ce dépôt<input type="password" id="feedToken" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="github_pat_…"></label><label class="optFeed"><input id="feedWrite" type="checkbox">Autoriser les commandes globales en écriture</label><p class="fine">Le jeton est chiffré sur cet appareil. Quand il expire, utilise « Renouveler le jeton ». Il est envoyé exclusivement à l’API GitHub. Ne le colle jamais dans une conversation.</p>'+say('link','Vérifier et connecter','primaryFeed')
 }
 const eraseLocal=()=>'<details><summary>Effacer la copie locale de Regards</summary><p>Supprime de ce navigateur toutes les copies de la galerie, les notes, les épingles et l’association. Exporte tes choix avant cette opération. Le fichier original et les autres appareils restent intacts.</p>'+say('wipe','Effacer mes copies sur cet appareil','dangerFeed')+'</details>';
 function cleanup(){
   return '<h3>Terminer la suppression</h3><p>Dans les tâches de ChatGPT, supprime « Regards · Nouveautés » et « Regards · À la demande ». Les comptes rendus passés restent dans la conversation.</p><p>'+a('https://github.com/settings/personal-access-tokens','Révoquer le jeton dédié')+'</p><p>Git conserve les anciennes versions chiffrées. Pour retirer cet historique, supprime uniquement le dépôt privé <b>regards-sync</b> dans ses '+a(repository+'/settings','réglages GitHub')+'. Des délais de rétention peuvent s’appliquer.</p><p>Sur chaque appareil, utilise « Dissocier » si l’accès est encore présent. Supprime aussi les fichiers de jumelage, les secours et leurs clés, y compris les copies dans la corbeille. Les téléchargements et sauvegardes sont indépendants.</p>'+eraseLocal()
 }
 function setup(){
   if(!key)return '<h3>Ouvre une copie chiffrée</h3><p>Les nouveautés demandent une copie protégée. Exporte tes choix temporaires avant de rouvrir le lecteur.</p>';
   if(!pack)return '<h3>Un même fil sur tes appareils</h3><p>Retrouve les dernières productions et décisions repérées. Le partage de tes repères reste facultatif.</p>'+say('new','Configurer le premier appareil','primaryFeed')+say('receive','Associer le second appareil')+'<details><summary>Comment cela fonctionne</summary><p>Tes appareils déchiffrent les nouveautés transmises par ChatGPT via un dépôt GitHub privé. Le contenu envoyé est chiffré, les dates de transmission restent visibles par GitHub. Aucune connexion au dépôt avant ton accord.</p></details>'+say('cleanup','Arrêt et suppression','textFeed')+eraseLocal();
   if(!pack.rev)return '<h3>1 · Autoriser le destinataire</h3><p>Envoie uniquement cette demande à ChatGPT dans la conversation Regards. Elle contient une clé publique qui permet de chiffrer les nouveautés pour tes appareils.</p><textarea id="publicRequest" aria-label="Demande d’association sans secret" readonly rows="3" spellcheck="false">Activer mon flux Regards avec cette clé publique RSA-OAEP SHA-256 '+esc(pack.pub)+'</textarea>'+say('copy','Copier la demande','primaryFeed')+'<p class="fine">Après confirmation de ChatGPT, passe à la connexion. Si tu as déjà associé un autre appareil, utilise son fichier de jumelage à la place.</p>'+say('token','2 · Connecter ce lecteur')+say('forget','Annuler cette association','dangerFeed');
   const pause=pack.state==='paused';
   return '<h3>Cet appareil</h3><p>'+ (pack.local?'Aucune vérification automatique.':'À l’ouverture et au retour dans Regards, les nouveautés sont vérifiées si le réseau est disponible.')+'</p>'+say('local',pack.local?'Reprendre ici':'Suspendre sur cet appareil')+say('send','Associer un autre appareil')+say('token','Renouveler le jeton','textFeed')+'<h3>Tous les appareils</h3><p>Les commandes globales agissent sur la collecte de 20 h et les prochaines demandes et se propagent à la prochaine connexion. Une tâche déjà lancée peut finir.</p>'+(pack.write?say(pause?'resume':'pause',pause?'Tout reprendre':'Tout suspendre partout','primaryFeed'):'<p>Pour tout suspendre depuis Regards, active les commandes globales. En lecture seule, demande à ChatGPT de suspendre la collecte.</p>')+say('control',pack.write?'Masquer les commandes globales':'Autoriser les commandes globales en écriture','textFeed')+'<p class="fine">Cette commande nécessite le droit Contents en écriture. La pause globale suspend aussi le partage des repères. Pour arrêter aussi les vérifications de l’état du flux, suspends « Regards · Nouveautés » et « Regards · À la demande » dans les tâches ChatGPT.</p><details><summary>Déconnexion et suppression</summary><p>Dissocier retire de la copie active les nouveautés, les clés du flux et le jeton. Les copies antérieures et les secours sont indépendants. Tes notes sont conservées. Pense au jumelage avant de retirer ton dernier appareil.</p>'+say('forget','Dissocier cet appareil','dangerFeed')+(pack.write?'<p>Vider arrête les futures collectes et retire les nouveautés du flux courant. Vide d’abord les repères distants si tu les partages. Les anciennes versions chiffrées restent dans Git et les appareils hors ligne gardent leur copie.</p>'+say('erase','Vider le flux et arrêter partout','dangerFeed'):'')+say('cleanup','Guide de suppression complète','textFeed')+'</details>'+eraseLocal()
 }
let rescue=null;
 const warnBackup='Le fichier et la clé réunis donnent accès à ta sauvegarde. Garde-les séparément. Ne les envoie ni à ChatGPT ni à GitHub.';
 function protection(){
   if(activeTab==='password')return '<h3>Changer mon mot de passe</h3><p>Sur cet appareil uniquement. La galerie, les repères et le jumelage sont conservés. Les fichiers exportés et les autres copies gardent leur ancien mot de passe ou leur clé.</p><label>Nouveau mot de passe<input id="nextPass" type="password" autocomplete="new-password" placeholder="12 caractères minimum"></label><label>Confirme-le<input id="confirmPass" type="password" autocomplete="new-password"></label><p class="fine">Enregistre-le dans ton gestionnaire de mots de passe. Après vérification, Regards se verrouillera.</p>'+say('rekey','Enregistrer et verrouiller','primaryFeed');
   if(activeTab==='kit'){
     if(!rescue)return '<h3>Secours et transfert</h3><p>Une copie chiffrée de ta galerie, de tes choix et de leur historique, lisible même si tu perds tes deux appareils.</p>'+(pack?.rev?'<label class="optFeed"><input id="withAccess" type="checkbox">Inclure le jumelage et le jeton GitHub</label><p class="fine">Coche cette case pour retrouver aussi le flux ou ajouter un appareil sans ressaisir le jeton. Les droits du jeton sont transférés avec lui.</p>':'')+'<p>'+warnBackup+'</p>'+say('prepare','Créer ma clé de secours','primaryFeed')+'<p class="fine">Chaque fichier a sa propre clé. Le secours est un instantané. Renouvelle-le après les changements importants.</p>';
     return '<h3>1. Garde cette clé à part</h3><p>Dans un gestionnaire de mots de passe ou sur papier. Elle ne s’affichera plus après fermeture.</p><div class="panelBlock"><div id="rescueCode">'+rescue.code.match(/.{4}/g).join(' ')+'</div><p class="fine">'+(rescue.access?'Jumelage et jeton inclus.':'Sans accès au dépôt.')+'</p></div><h3>2. Enregistre le fichier</h3><label>Recopie le dernier groupe de la clé<input id="checkCode" maxlength="4" type="text" autocapitalize="off" spellcheck="false" autocomplete="off"></label>'+say('getKit','Télécharger le secours','primaryFeed')+'<p class="fine">Garde le fichier sur un autre support. Pour le tester, utilise « Restaurer un secours ou un transfert » puis « Vérifier seulement » sur l’écran de déverrouillage.</p><p class="fine">Pour un transfert, envoie seulement le fichier par AirDrop et saisis la clé directement sur l’autre appareil. Supprime les copies de transit ensuite.</p>'
   }
   return null
 }
 async function protectedActions(id){
   if(id==='rekey'){
     const p=$('#nextPass').value;
     pwValid(p,$('#confirmPass').value);
     req(!broken&&await flush(),'Vérifie tes notes avant de continuer.');
     const old=notes,oldChoices=values[choiceKey];
     await switchTo(bytes,values,pack,p,false,()=>!conflict&&values[choiceKey]===oldChoices&&localStorage.getItem(storeKey)===current&&notes===old&&localStorage.getItem(root+'.notes')===old);
     return
   }
   if(id==='prepare'){
     req(!broken&&await flush()&&unchanged()&&localStorage.getItem(storeKey)===current&&localStorage.getItem(root+'.notes')===notes,'Rouvre la copie la plus récente.');
     const access=!!(pack?.rev&&$('#withAccess')?.checked),code=hex(rand(20)),salt=rand(16),k=await derive(code,salt);
     const data={v:3,time:stamp(),document:b64(bytes),values,account:access?{...pack,feed:[],seen:'',local:true,checked:0}:null};
     const raw=encodeJSON(data),box=await seal(k,'recovery.v3',raw);
     req(box[1].length<4600000&&td.decode(await read(k,'recovery.v3',box))===td.decode(raw),'Secours volumineux. Exporte tes choix en JSON en lieu sûr.');
     if(modal&&activeTab==='kit')rescue={code,access,file:{format:'Regards-3',salt:b64(salt),box}};
     return
   }
   if(id==='getKit'){
     req(rescue&&$('#checkCode').value.toLowerCase()===rescue.code.slice(-4),'Vérifie le dernier groupe de la clé.');
     downloadFile(rescue.file,'Regards-secours-'+stamp().slice(0,19).replace(/:/g,'-')+'.json');
     resetStatus('Téléchargement demandé. Vérifie le fichier avant de quitter.');return
   }
   if(id==='prune'&&confirm('Effacer les anciennes copies locales de cet appareil ? La copie active reste intacte.')){
     const old=roots.slice(1);updateRoots([root]);old.forEach(forgetSlot);resetStatus('Anciennes copies locales retirées.')
   }
 }
 function vaultMenu(){
   return '<div class="panelBlock"><h3>Protéger mes données</h3>'+say('kit','Secours et transfert','primaryFeed')+say('password','Changer mon mot de passe')+say('history','Versions de mes repères')+'</div>'+syncMenu()+
   (roots.length>1?'<details><summary>Copies antérieures · '+(roots.length-1)+'</summary><p>Depuis l’écran de déverrouillage, tu peux y revenir avec leur mot de passe. Elles peuvent encore contenir les anciens jetons. Vérifie la nouvelle copie avant de les effacer.</p>'+say('prune','Effacer les anciennes copies','dangerFeed')+'</details>':'')
 }


// Fusion à partir de la dernière version réellement partagée, sans dépendre des horloges.
function mergeChoices(base, local, remote) {
  const merged = {...local, mix: {...local.mix}, ratings: {...local.ratings}, marks: {}};
  const conflicts = [];
  const empty = {note: '', usage: 'Non renseigné', decision: 'Non décidé', updated: ''};
  const fields = ['note', 'usage', 'decision'];
  const differs = (a, b) => fields.some(k => a[k] !== b[k]);
  const ids = new Set([...Object.keys(local.marks), ...Object.keys(remote.marks)]);
  const lastDate = (a, b) => {
    const time = s => /^\d{4}-\d\d-\d\dT/.test(s) && Number.isFinite(Date.parse(s)) ? Date.parse(s) : -Infinity;
    const ta = time(a), tb = time(b);
    return ta === tb ? (a > b ? a : b) : (ta > tb ? a : b);
  };
  for (const id of [...ids].sort()) {
    const old = base.marks[id], here = local.marks[id], there = remote.marks[id];
    // Si l’autre côté est inchangé, une suppression explicite l’emporte.
    if (old && (!here || !there) && !differs(here || there, old)) continue;
    const b = old || empty, l = here || empty, r = there || empty;
    const entry = {};
    let conflicting = false;
    for (const field of fields) {
      const left = l[field], right = r[field];
      entry[field] = left === b[field] ? right : left;
      if (left !== right && left !== b[field] && right !== b[field]) {
        conflicts.push({id, field, local: left, remote: right});
        conflicting = true;
      }
    }
    if (old && (!here || !there) && !conflicting && !differs(entry, empty)) continue;
    // La date décrit la contribution retenue et ne choisit jamais la valeur.
    const fromLeft = differs(l, b), fromRight = differs(r, b);
    entry.updated = conflicting ? l.updated : fromLeft === fromRight ? lastDate(l.updated, r.updated)
      : fromLeft ? l.updated : r.updated;
    merged.marks[id] = entry;
  }

  // Une épingle commune est retirée dès qu’un côté la retire. Les nouvelles se cumulent.
  const b = base.pinned, l = local.pinned, r = remote.pinned;
  const same = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
  if (same(l, r) || same(r, b)) merged.pinned = [...l];
  else if (same(l, b)) merged.pinned = [...r];
  else {
    const survives = id => !b.includes(id) || (l.includes(id) && r.includes(id));
    const a = l.filter(survives), z = r.filter(survives);
    // Ordre identique quel que soit l’appareil qui effectue la fusion.
    const pins = [...new Set(JSON.stringify(a) < JSON.stringify(z) ? [...a, ...z] : [...z, ...a])];
    if (pins.length <= 3) merged.pinned = pins;
    else {
      conflicts.push({id: '', field: 'pinned', local: [...l], remote: [...r]});
      merged.pinned = [...l];
    }
  }
  return {merged, conflicts};
}

// Repères. La base commune reste locale, séparée des préférences.
 let cases=null,syncError='',timer=0,sendPending=false,stampTry=0,remoteHistory=[];
 const sync=()=>values.sync3||null;
 function compact(x){
   return {marks:Object.fromEntries(Object.keys(x.marks).sort().map(id=>{
     const {note,usage,decision,updated}=x.marks[id];return [id,{note,usage,decision,updated}]
   })),pinned:x.pinned.slice()}
 }
 const expand=x=>validate({...fresh(),marks:x.marks,pinned:x.pinned});
 const same=(x,y)=>JSON.stringify(compact(x))===JSON.stringify(compact(y));
 const clone=x=>JSON.parse(JSON.stringify(x));
 const trimList=(arr,limit=390000)=>{
   const result=[];
   for(const item of arr.slice(0,10)){
     if(json([...result,item]).length>limit)break;
     result.push(item)
   }
   return result
 };
 function keep(obj,x,why,force=false){
   const list=obj.prior3||[],t=stamp();
   if(!force&&list[0]&&Date.now()-Date.parse(list[0].at)<90000&&list[0].why===why)return;
   if(list[0]&&same(x,list[0].data))return;
   obj.prior3=trimList([{data:compact(x),at:t,why},...list],640000)
 }
 function onChange(old,v){
   if(broken)return;
   try{
     const before=old?validate(JSON.parse(old)):fresh(),after=validate(JSON.parse(v));
     if(same(before,after))return;
     keep(values,before,'Avant modification',values[choiceKey+'-avant']===old);
     cases=null;
     if(sync()?.on){sendPending=true;schedule(3600)}
     paint()
   }catch{}
 }
 onEdit(onChange);
 function syncLabel(){
   if(conflict)return 'Rouvre le lecteur';
   if(cases)return 'Versions à comparer';
   if(syncError)return 'Repères à vérifier';
   const s=sync();
   if(!s)return 'Secours et synchronisation';
   if(!s.on||pack?.local||pack?.state==='paused')return 'Repères en pause';
   if(sendPending||!s.rev||!stampTry)return 'Repères en attente';
   return 'Repères synchronisés'
 }
 const notePath='/contents/reperes.json';
 // Domaine séparé pour le chiffrement symétrique. Le secret partagé du
 // jumelage reste local, la clé publique du producteur ne donne aucun accès.
 async function noteKey(p,salt){
   const secret=await subtle.importKey('raw',bin(p.secret),'HKDF',false,['deriveKey']);
   return subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt,info:te.encode('Regards/choices/v1/'+p.repo)},secret,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
 }
 async function wrapNotes(p,d){
   const salt=rand(32),k=await noteKey(p,salt),raw=json(d);
   req(raw.length<=680000,'Repères trop volumineux. La copie locale reste disponible.');
   const envelope={v:1,salt:b64(salt),box:await seal(k,'reperes.v1.'+p.repo,raw)};
   return b64(json(envelope))
 }
 async function readNotes(p){
   const f=await gh(p.token,notePath+'?ref=main',null,true);
   if(!f)return null;
   try{
     req(f.path==='reperes.json'&&f.type==='file'&&f.encoding==='base64'&&/^[a-f0-9]{40}$/.test(f.sha));
     const o=decode(bin(f.content)),salt=bin(o.salt);
     req(o.v===1&&salt.length===32&&bin(o.box[0]).length===12);
     const d=decode(await read(await noteKey(p,salt),'reperes.v1.'+p.repo,o.box));
     req(d.v===1&&typeof d.space==='string'&&/^[a-f0-9]{32}$/.test(d.space)&&Number.isSafeInteger(d.rev)&&d.rev>0&&['live','erased'].includes(d.state)&&Array.isArray(d.history)&&d.history.length<=10);
     req(!sync()?.rev||sync().rev<d.rev||sync().rev===d.rev&&sync().sha===f.sha);
     expand(d.data);
     for(const a of d.history){expand(a.data);req(typeof a.at==='string'&&Number.isFinite(Date.parse(a.at)))}
     return {d,sha:f.sha}
   }catch{fail('Version illisible, ancienne ou issue d’un autre jumelage. Tes repères sont conservés.')}
 }
 function ensureActive(){
   req(!conflict&&unchanged()&&current===localStorage.getItem(storeKey)&&notes===localStorage.getItem(root+'.notes'),'Autre fenêtre modifiée. Rouvre Regards.');
   req(!broken,'Repères locaux illisibles. Aucun envoi.')
 }
 async function commitLocal(obj,choice,tag){
   const base=notes,prev=values[choiceKey];
   let redraw=false;
   if(choice&&!same(prefs,choice)){
     const next=validate(choice);
     keep(obj,prefs,tag,true);
     obj[choiceKey]=JSON.stringify({...next,dated:stamp()});redraw=true
   }
   const data=JSON.stringify(await seal(key,'choices',json(obj)));
   ensureActive();
   req(base===notes&&prev===values[choiceKey]&&(!redraw||!dialogs.length),'Modification en cours. Ferme la fiche pour reprendre la synchronisation.');
   try{localStorage.setItem(root+'.notes',data)}catch{fail('Espace insuffisant. Exporte un secours sur cet appareil.')}
   notes=data;
   for(const k of Object.keys(values))if(!(k in obj))delete values[k];
   Object.assign(values,obj);
   if(redraw){prefs=validate(choice);render()}
 }
 async function saveSync(cfg){
   req(await flush(),'Vérifie tes notes avant de continuer.');
   await commitLocal({...values,sync3:cfg},null);
   cases=null;syncError='';sendPending=false;paint()
 }
 function failClosed(text){syncError=text;sendPending=!!sync()?.on;fail(text)}
 async function checkFeed(p,purge=false){
   await verifyRepo(p);
   const f=await gh(p.token,'/contents/flux.json?ref=main');
   const d=decode(bin(f.content));
   req(f.path==='flux.json'&&d.v===1&&d.rev>=p.rev&&d.key===p.pub,'Vérifie le jumelage avant tout partage.');
   req(d.state==='live'||purge&&d.state==='paused','Collecte en pause. Actualise les nouveautés pour vérifier son état.');
   return d.since
 }
 async function sendNotes(p,r,d){
   const content=await wrapNotes(p,d);
   const body={branch:'main',message:'Actualiser les repères',content};
   if(r)body.sha=r.sha;
   await checkFeed(p,d.state==='erased');
   ensureActive();
   await gh(p.token,notePath,body);
   const result=await readNotes(p);
   req(result&&result.d.rev===d.rev&&JSON.stringify(result.d)===JSON.stringify(d),'Le dépôt a changé. Vérifie la dernière version avant de poursuivre.');
   return result
 }
 async function syncNow(mode='auto',attempt=0){
   const p=pack,config=sync();
   req(p?.rev&&p.repo&&(!p.local||mode==='purge'),'Reprends la synchronisation sur cet appareil.');
   req(await flush(),'Vérifie l’enregistrement de tes repères.');
   if(dialogs.length){schedule(2000);return}
   ensureActive();stampTry=Date.now();
   const snapshot=values[choiceKey],local=clone(prefs),old=config?.base?expand(config.base):fresh();
   const valid=()=>snapshot===values[choiceKey]&&!dialogs.length;
   try{
     await checkFeed(p,mode==='purge');
     let r=await readNotes(p);
     if(!r&&mode!=='start')fail('Fichier absent. Aucun envoi automatique. Vérifie les accès au dépôt.');
     if(!r&&mode==='start')req(!config?.rev&&confirm('Créer le fichier chiffré de tes repères dans le dépôt privé regards-sync ?'),'Activation annulée.');
     const erased=r?.d.state==='erased';
     const different=r&&config?.space&&r.d.space!==config.space;
     if(erased&&mode==='start'&&!config){
       req(confirm('Un ancien partage a été vidé. Démarrer un nouveau partage avec les repères de cet appareil ? Les autres appareils devront le rejoindre à nouveau.'),'Activation annulée.')
     }else if(erased||different){
       if(config)await saveSync(null);
       remoteHistory=[];cases=null;sendPending=false;
       syncError=different?'Partage remplacé. Reviens dans les réglages pour le rejoindre.':'';
       resetStatus('Partage arrêté. Tes choix locaux restent disponibles.');return
     }
     if(mode==='purge'){
       req(!!r,'Aucun fichier de repères à vider.');
       await sendNotes(p,r,{v:1,state:'erased',space:r.d.space,rev:r.d.rev+1,data:compact(fresh()),history:[],at:stamp()});
       await saveSync(null);remoteHistory=[];resetStatus('Repères distants vidés. Les copies locales et l’historique Git sont conservés.');return
     }
     const remoteChoice=r?expand(r.d.data):fresh();
     let {merged,conflicts}=mergeChoices(old,local,remoteChoice);
     if(!valid()){schedule(1700);return}
     if(mode==='resolved'&&cases&&cases.sha===r?.sha&&same(local,cases.local)){
       merged=cases.merged;conflicts=[]
     }
     if(conflicts.length){
       cases={merged,conflicts,local,remote:remoteChoice,sha:r.sha,index:0};
       sendPending=true;syncError='';
       if(modal)activeTab='resolve';
       resetStatus('');return
     }
     merged=validate(merged);
     let history=r?.d.history||[],newData=compact(merged);
     if(!r||erased||!same(merged,remoteChoice)){
       if(!config&&r&&!erased&&mode==='start'){
         const count=Object.keys(merged.marks).length;
         req(confirm('Réunir les choix des deux appareils ? Après fusion, '+count+' fiche(s) personnelle(s) et '+merged.pinned.length+' épingle(s). Les éléments présents sur cet appareil seulement seront aussi partagés.'),'Activation annulée.')
       }
       if(r&&!erased)history=[{at:r.d.at,data:r.d.data},...history];
       history=trimList(history,Math.max(0,673000-json(newData).length));
       const d={v:1,space:(!r||erased)?hex(rand(16)):r.d.space,rev:(r?.d.rev||0)+1,at:stamp(),state:'live',data:newData,history};
       r=await sendNotes(p,r,d)
     }
     remoteHistory=r.d.history;
     if(!valid()){schedule(2000);return}
     const next={on:true,space:r.d.space,rev:r.d.rev,sha:r.sha,base:newData,at:stamp()};
     if(!config?.on||r.sha!==config.sha||!same(merged,local))
       await commitLocal({...values,sync3:next},merged,'Avant synchronisation');
     cases=null;syncError='';sendPending=false;
     if(activeTab==='resolve')activeTab='rep';
     resetStatus('Repères à jour · '+moment(stamp()))
   }catch(e){
     if(mode!=='purge'&&!attempt&&/^(Le flux a changé|GitHub a refusé la modification|Le dépôt a changé)/.test(e.message)&&valid())return syncNow(mode,1);
     if(mode==='resolved'&&cases)cases.index=0;
     if(e.message==='Activation annulée.')throw e;
     failClosed(e.name==='Error'&&/^[A-ZÉÀ]/.test(e.message)?e.message:'Hors ligne ou dépôt inaccessible. Tes choix restent sur cet appareil.')
   }
 }

 function schedule(ms){
   clearTimeout(timer);
   if(!sync()?.on||!pack?.rev||pack.local||pack.state==='paused'||cases||conflict)return;
   timer=setTimeout(()=>{
     if(document.visibilityState!=='visible')return;
     if(busy||modal||dialogs.length){schedule(2000);return}
     work(()=>syncNow())
   },ms)
 }
 function syncMenu(){
   if(!pack?.rev)return '';
   const s=sync();
   return '<div class="panelBlock"><h3>Mes repères</h3><div class="syncStatus">'+(cases?'Deux versions à comparer':!s?'Sur cet appareil uniquement':esc(syncLabel()))+'</div>'+(syncError?'<p class="bad">'+esc(syncError)+'</p>':'')+(cases?say('resolve','Comparer maintenant','primaryFeed'):'')+say('rep',s?'Gérer le partage':'Synchroniser mes repères',s?'':'primaryFeed')+'</div>'
 }
 const safeShow=x=>esc(Array.isArray(x)?x.map(id=>nameOf(get(id))).join(' · ')||'Aucune épingle':x||'Vide');
 function syncPanel(){
   if(activeTab==='rep'){
     const s=sync(),paused=pack.local||pack.state==='paused';
     const go=paused?'<p>Reprends la synchronisation dans les réglages pour continuer.</p>':!s?say('sync-start','Activer sur cet appareil','primaryFeed'):s.on?say('sync-now','Synchroniser maintenant','primaryFeed')+say('sync-off','Suspendre mes repères ici'):say('sync-on','Reprendre mes repères ici','primaryFeed');
     return '<h3>Retrouver mes choix sur mes appareils</h3><p>Notes, épingles, décisions et usages sont chiffrés avant envoi. Les préférences et brouillons restent locaux.</p>'+
      (s?'<p class="fine">Dernière version commune · '+esc(moment(s.at))+'</p>':'<div class="panelBlock"><p><b>Une seule fois pour les deux appareils</b></p><p>'+a('https://github.com/settings/personal-access-tokens','Modifier mon jeton GitHub')+'</p><p>Ouvre le jeton Regards. Vérifie que seul <b>regards-sync</b> est sélectionné. Dans les permissions du dépôt, règle <b>Contents</b> sur <b>Read and write</b>, puis enregistre. Ne régénère pas le jeton.</p><p class="fine">Ce droit couvre tous les fichiers de ce dépôt privé. Le lecteur ne modifie les nouveautés que sur commande séparée. Ne communique jamais ton jeton.</p></div><p>Puis active ce réglage sur chaque appareil. Conserve au préalable un secours si tu as des choix importants.</p>')+
      (syncError?'<p class="bad">'+esc(syncError)+'</p>':'')+(cases?say('resolve','Comparer les versions','primaryFeed'):'')+go+
      '<p class="fine">Les changements partent après quelques secondes, une fois la fiche fermée. À la réouverture, les modifications hors ligne seront rapprochées. Si deux versions divergent, tu pourras choisir.</p>'+
      '<details><summary>Confidentialité et suppression</summary><p>GitHub voit la taille et la date des mises à jour. Le fichier privé reperes.json contient jusqu’à dix versions précédentes selon la place disponible. Git conserve aussi ses anciens états chiffrés. Le lecteur ne transmet pas tes notes à ChatGPT.</p><p>Vider empêche les autres appareils de republier les données à leur prochaine connexion. Les copies locales restent disponibles. Pour supprimer aussi l’historique, consulte le guide de suppression complète.</p>'+say('sync-purge','Vider les repères distants et arrêter','dangerFeed')+say('cleanup','Guide de suppression complète','textFeed')+'</details>'
   }
   if(activeTab==='resolve'&&cases){
     const x=cases.conflicts[cases.index],both=x.field==='note'&&x.local&&x.remote&&(x.local.length+x.remote.length+2)<=2000;
     return '<h3>'+esc(({note:'Note',pinned:'Trois épingles au maximum',decision:'Décision',usage:'Usage'})[x.field])+' · '+(cases.index+1)+' / '+cases.conflicts.length+'</h3>'+(x.id?'<p class="choiceTitle">'+esc(nameOf(get(x.id)))+'</p>':'')+'<p>Choisis une version ou compare les deux ci-dessous.</p><div class="panelBlock">Cet appareil<div class="candidate">'+safeShow(x.local)+'</div>'+say('sync-left','Garder celle-ci')+'</div><div class="panelBlock">Version synchronisée<div class="candidate">'+safeShow(x.remote)+'</div>'+say('sync-right','Garder la version synchronisée')+'</div>'+(both?say('sync-both','Réunir les deux notes','primaryFeed'):'')
   }
   if(activeTab==='history'){
     const list=versions();
     return '<h3>Retrouver une version</h3><p class="fine">Choix personnels uniquement. La version actuelle est conservée avant chaque retour. La synchronisation des repères se met en pause ici.</p>'+(list.length?list.map((it,i)=>{
       const d=expand(it.data);
       return '<details><summary>'+esc(moment(it.at))+' · '+esc(it.why||'Dépôt privé')+'</summary><p>Épingles · '+safeShow(d.pinned)+'</p>'+Object.entries(d.marks).map(([id,m])=>'<p class="choiceTitle">'+esc(nameOf(get(id)))+'</p><p>'+esc(m.decision)+' · '+esc(m.usage)+'</p>'+(m.note?'<div class="candidate">'+esc(m.note)+'</div>':'')).join('')+say('sync-restore'+i,'Revenir à cette version')+'</details>'
     }).join(''):'<p>Pas encore de version antérieure. Les changements rapprochés sont regroupés.</p>')+'<p class="fine">Jusqu’à dix versions locales et dix versions du dépôt après synchronisation, selon leur taille.</p>'
   }
   return null
 }
 const versions=()=>[...(values.prior3||[]),...remoteHistory];
 async function syncAction(cmd){
   if(cmd==='purge'){
     if(confirm('Vider les repères du dépôt pour tous les appareils ? Tes copies locales et l’historique Git seront conservés.')&&prompt('Écris VIDER pour confirmer.')==='VIDER')await syncNow('purge');
     return
   }
   if(cmd==='off'){
     clearTimeout(timer);await saveSync({...sync(),on:false});resetStatus('Repères suspendus ici.');return
   }
   if(cmd.startsWith('restore')){
     const it=versions()[Number(cmd.slice(7))];
     if(!it||!confirm('Remplacer les repères de cet appareil par la version du '+moment(it.at)+' et mettre leur partage en pause ici ?'))return;
     req(await flush(),'Vérifie tes notes.');
     const next={...values};if(next.sync3)next.sync3={...next.sync3,on:false};
     await commitLocal(next,validate({...prefs,...compact(expand(it.data))}),'Avant restauration');
     cases=null;syncError='';activeTab='settings';resetStatus('Version restaurée ici. Reprends le partage quand tu le souhaites.');return
   }
   if(['left','right','both'].includes(cmd)&&cases){
     const v=cases.conflicts[cases.index],value=cmd==='both'?v.local+'\n\n'+v.remote:cmd==='right'?v.remote:v.local;
     if(v.field==='pinned')cases.merged.pinned=value;
     else cases.merged.marks[v.id]={...cases.merged.marks[v.id],[v.field]:value,updated:stamp()};
     if(cases.index+1<cases.conflicts.length){cases.index++;return}
     cases.index=0;return syncNow('resolved')
   }
   if(['start','now','on'].includes(cmd)){await syncNow(cmd);if(!cases&&sync()?.on)activeTab='settings'}
 }


 // Les signaux et les réponses sont indépendants du contenu chiffré.
 const ttl=20*60*1000;
 let job=null,jobTimer,jobEpoch=0,jobRead='',jobChanged=false,ownRequest='',signalMessage='';
 const jobStamp=t=>new Date(t).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
 const connected=()=>!!(pack?.rev&&pack.state==='live'&&!pack.local&&!conflict&&key);
 const panelLive=()=>connected()&&modal&&activeTab==='news'&&document.visibilityState==='visible'&&navigator.onLine;
 const pending=()=>job?.status==='pending'&&Date.now()-Date.parse(job.at)<ttl;
 function stopWatch(){clearTimeout(jobTimer);jobEpoch++}
 function jobText(){
   if(!navigator.onLine)return 'Hors connexion. Tu peux relire les bulletins enregistrés.';
   if(signalMessage)return signalMessage;
   if(!job)return 'Lance une collecte avec ChatGPT sans attendre celle de 20 h.';
   const when=jobStamp(job.at);
   if(pending())return (job.id===ownRequest?'Demande envoyée le ':'Demande déjà en cours depuis le ')+when+'. Tu peux fermer Regards et revenir dans quelques minutes.';
   if(job.status==='pending')return 'Demande du '+when+' sans confirmation. Vérifie la tâche « Regards · À la demande » dans ChatGPT avant de réessayer.';
   const label={empty:'Aucune nouveauté à ajouter',done:jobRead===job.id?(jobChanged?'Nouveau bulletin reçu':'Collecte terminée, bulletin déjà à jour'):'Nouveau bulletin disponible. Utilise « Actualiser » pour le lire',partial:'Vérification incomplète. Réessaie plus tard',error:'Collecte interrompue. Réessaie plus tard'};
   return label[job.status]+' · '+when+'.'
 }
 function jobPanel(){
   if(!connected())return '';
   return '<div id="collectBox">'+say('collect','Rechercher des nouveautés','primaryFeed')+'<div role="status" id="collectState" class="fine"></div><details><summary>Que font les deux boutons ?</summary><p>« Actualiser » lit le dernier bulletin chiffré. « Rechercher des nouveautés » demande une collecte à ChatGPT. Le résultat apparaît ici dès réception.</p><p>Seuls un identifiant aléatoire et l’heure sont transmis avec la demande au dépôt privé. GitHub conserve son historique. Le droit Contents en écriture déjà utilisé pour les repères suffit.</p><p>Pour désactiver la collecte à la demande, suspends « Regards · À la demande » dans ChatGPT. Laisse la demande de fusion privée ouverte, sans la fusionner.</p></details></div>'
 }
 function paintJob(){
   const b=modal?.querySelector('[data-feed="collect"]'),target=modal?.querySelector('#collectState');
   if(!b||!target)return;
   b.disabled=busy||!connected()||pending()||!navigator.onLine;
   b.textContent=pending()?'Réponse en attente':'Rechercher des nouveautés';
   const message=jobText();if(target.textContent!==message)target.textContent=message
 }
 async function controlFile(p,ask){
   const path=ask?'demande.json':'etat.json',branch=ask?'regards-signal':'regards-relais';
   const f=await gh(p.token,'/contents/'+path+'?ref='+branch);
   req(f.type==='file'&&f.path===path&&f.encoding==='base64'&&f.content.length<800&&/^[a-f0-9]{40}$/.test(f.sha));
   const obj=decode(bin(f.content));
   const fields=ask?(obj.probe===true?'at,id,probe,v':'at,id,v'):'at,id,status,v';
   req(obj.v===1&&Object.keys(obj).sort().join(',')===fields&&typeof obj.id==='string'&&typeof obj.at==='string');
   if(!obj.id)req(!obj.at&&(ask?!obj.probe:obj.status==='idle'));
   else{
     req(/^[0-9a-f]{32}$/.test(obj.id)&&/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(obj.at)&&Number.isFinite(Date.parse(obj.at))&&Date.parse(obj.at)<=Date.now()+120000,'Heure de la demande incohérente. Vérifie la date de cet appareil.');
     req(ask||['done','empty','partial','error','probe'].includes(obj.status))
   }
   return {obj,sha:f.sha}
 }
 async function readJob(p){
   const [{obj:d,sha},{obj:a}]=await Promise.all([controlFile(p,true),controlFile(p,false)]);
   if(!d.id||d.probe)return {sha,entry:null};
   if(d.id===a.id){
     req(a.status!=='probe'&&Date.parse(a.at)>=Date.parse(d.at)-120000);
     return {sha,entry:a}
   }
   return {sha,entry:{...d,status:'pending'}}
 }
 function watchJob(delay=0){
   stopWatch();paintJob();
   if(!panelLive())return;
   const epoch=jobEpoch;
   jobTimer=setTimeout(async()=>{
     if(epoch!==jobEpoch||!panelLive())return;
     if(busy){watchJob(3000);return}
     const p=pack;
     try{
       await verifyRepo(p);
       const {entry}=await readJob(p);
       if(epoch!==jobEpoch||!panelLive())return;
       if(p!==pack||busy){watchJob(3000);return}
       if(pending()&&(!entry||entry.id!==job.id&&Date.parse(entry.at)<=Date.parse(job.at))){watchJob(15000);return}
       job=entry;signalMessage='';
       if(job?.status==='done'&&jobRead!==job.id){
         const id=job.id,before=p.feed[0]&&receipt(p.feed[0]);
         await work(async()=>{
           await refresh();
           if(connected()){
             jobRead=id;jobChanged=!!pack.feed[0]&&receipt(pack.feed[0])!==before;
             resetStatus('')
           }
         },true);
         return
       }
     }catch{
       if(epoch!==jobEpoch||!panelLive())return;
       if(p!==pack||busy){watchJob(3000);return}
       signalMessage=pending()?'Demande envoyée. Réponse momentanément inaccessible.':'État de la demande inaccessible. Utilise « Actualiser » pour vérifier la connexion.'
     }
     paintJob();
     if(pending())watchJob(Math.min(20000,Math.max(500,ttl+Date.parse(job.at)-Date.now()+50)))
   },delay)
 }
 async function requestScan(){
   req(panelLive(),'Ouvre les nouveautés en ligne et vérifie que la collecte est active.');
   const p=pack;
   stopWatch();signalMessage='Vérification de la dernière demande…';resetStatus('');paintJob();
   try{
     await verifyRepo(p);
     const {sha,entry}=await readJob(p);
     job=entry;signalMessage='';
     if(pending())return;
     if(job&&Date.now()-Date.parse(job.at)<15000)fail('Une réponse vient d’arriver. Patiente quelques secondes avant une nouvelle demande.');
     const since=await checkFeed(p);
     req(unchanged()&&current===localStorage.getItem(storeKey),'Autre fenêtre modifiée. Rouvre Regards.');
     req(p===pack&&panelLive()&&Date.parse(since)<=Date.now(),'Demande annulée. Actualise les nouveautés.');
     const d={v:1,id:hex(rand(16)),at:new Date().toISOString()};
     ownRequest=d.id;signalMessage='Envoi de la demande…';paintJob();
     try{
       await gh(p.token,'/contents/demande.json',{branch:'regards-signal',sha,content:b64(json(d)),message:'Demander une collecte'});
       job={...d,status:'pending'};
     }catch(e){
       let remoteJob;
       try{remoteJob=(await controlFile(p,true)).obj}catch{}
       if(!remoteJob||remoteJob.id!==d.id){
         if(remoteJob&&!remoteJob.probe&&remoteJob.id&&remoteJob.id!==entry?.id){
           job={...remoteJob,status:'pending'};return
         }
         if(e.message.startsWith('Accès refusé'))fail('Écriture refusée ou limite GitHub atteinte. Vérifie le droit Contents en écriture sur le seul dépôt privé.');
         fail('Envoi non confirmé. Utilise « Actualiser » avant de réessayer.')
       }
       job={...d,status:'pending'}
     }
   }finally{
     signalMessage='';watchJob(2000)
   }
 }
 const revisitJob=()=>watchJob();
 document.addEventListener('visibilitychange',revisitJob);window.addEventListener('online',revisitJob);window.addEventListener('offline',revisitJob);

 function panel(){
   if(conflict)return '<p>La copie locale a changé ou est illisible. Rouvre le lecteur sans effacer tes notes.</p>';
   if(activeTab==='cleanup')return cleanup();
   if(activeTab==='settings')return (key?vaultMenu():'')+setup();
   if(key){const extra=protection()||syncPanel();if(extra!==null)return extra}
   if(activeTab==='token')return tokenBox();
   if(activeTab==='send')return '<h3>Nouvel appareil</h3><p>En une seule fois, transfère ta galerie, tes choix et le jumelage. Dans le secours, coche « Inclure le jumelage et le jeton GitHub ». Sur le nouvel appareil, choisis « Restaurer un secours ou un transfert » et crée son propre mot de passe.</p>'+say('kit','Préparer le transfert','primaryFeed')+'<details><summary>Déjà une copie sur l’autre appareil ?</summary><p>Pour conserver ses choix et associer uniquement les nouveautés, envoie un jumelage classique.</p><p>Le fichier de jumelage contient la clé du flux et le jeton, protégés par le mot de passe Regards de cet appareil. Il ne contient pas tes projets ni tes notes.</p><p>Transmets-le uniquement à ton autre appareil, par AirDrop. Dans le lecteur sur cet appareil, ouvre ta copie chiffrée puis choisis « Nouveautés » et « Associer le second appareil ».</p>'+say('download','Enregistrer le jumelage chiffré','primaryFeed')+'<p class="fine">Après association, efface le fichier des deux appareils. Ne le dépose pas sur GitHub ou dans ChatGPT.</p></details>';
   if(activeTab==='receive')return '<h3>Recevoir le jumelage</h3><p>Un fichier de secours avec sa clé ? Utilise « Restaurer un secours ou un transfert » sur l’écran de déverrouillage. Ici, choisis uniquement un fichier Regards-jumelage.json.</p><p>Depuis le premier appareil, ouvre Nouveautés puis Réglages et « Associer un autre appareil ». Transmets le fichier par AirDrop.</p><label>Fichier de jumelage chiffré<input type="file" id="pairFile"></label><label>Mot de passe Regards du premier appareil<input type="password" id="pairPass" autocomplete="off"></label>'+say('import','Vérifier et associer','primaryFeed');
   return '<div class="feedHead"><span class="fine">'+(pack.checked?'Vérifié le '+esc(new Date(pack.checked).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})):'')+'</span>'+say(pack.local?'local':'refresh',pack.local?'Reprendre ici':'Actualiser','textFeed')+'</div>'+jobPanel()+feedHtml()
 }
 function draw(keep=false){
   stopWatch();paint();if(!modal)return;
   const top=modal.scrollTop,last=modal.querySelector(':focus')?.dataset.feed,expanded=modal.querySelector('#collectBox details')?.open;
   const news=pack?.rev>0;
   modal.innerHTML='<div class="feedTop"><h2 id="headingFeed">'+(activeTab==='news'?'Nouveautés':activeTab==='kit'?'Secours':activeTab==='history'?'Versions':'Réglages')+'</h2>'+say('close','Fermer','textFeed')+'</div><div class="feedInner">'+(news&&activeTab==='news'?say('settings','Réglages et pause','smallFeed'):activeTab==='settings'?(news?say('news','Retour aux nouveautés','textFeed'):''):say('settings','Retour aux réglages','textFeed'))+'<div class="feedState" role="status"></div><div id="feedBody">'+panel()+'</div></div>';
   paintStatus();
   if(keep&&expanded&&modal.querySelector('#collectBox details'))modal.querySelector('#collectBox details').open=true;
   modal.scrollTop=keep?top:0;
   const focus=keep&&last&&Array.from(modal.querySelectorAll('button')).find(el=>el.dataset.feed===last&&!el.disabled);
   (focus||modal.querySelector('button')).focus({preventScroll:true});
   if(panelLive())watchJob(pending()?18000:0)
 }
 function paintStatus(){
   if(!modal)return;
   const el=modal.querySelector('.feedState');
   el.textContent=busy?'Vérification en cours…':error||status||(pack?.local?'Suspendu ici.':pack?.state==='paused'?'Collecte en pause.':'');
   el.classList.toggle('bad',!!error&&!busy);
   modal.querySelectorAll('button').forEach(b=>b.disabled=busy&&(b.dataset.feed!=='close'||['password','kit','history','rep','resolve','settings'].includes(activeTab)));
   paintJob()
 }
 function show(settings=false){
   if(!busy&&!conflict){status='';if(settings)error=''}
   focusBack=document.activeElement;activeTab=!settings&&pack?.rev?'news':'settings';
   modal=document.createElement('dialog');modal.id='newsPanel';modal.setAttribute('aria-labelledby','headingFeed');document.body.appendChild(modal);
   modal.addEventListener('cancel',e=>{e.preventDefault();closePanel()});
   modal.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();closePanel()}});
   document.documentElement.classList.add('newsOpen');
   if(modal.showModal)modal.showModal();else modal.setAttribute('open','');
   draw()
 }
 function closePanel(){
   if(busy&&['password','kit','history','rep','resolve','settings'].includes(activeTab))return;
   rescue=null;if(!modal)return;stopWatch();jobChanged=false;modal.remove();modal=null;if(sendPending)schedule(800);
   document.documentElement.classList.remove('newsOpen');if(focusBack?.isConnected)focusBack.focus({preventScroll:true});
   if(!busy&&pack?.feed?.length&&activeTab==='news'&&pack.seen<receipt(pack.feed[0]))work(()=>save({...pack,seen:receipt(pack.feed[0])}))
 }

 async function work(fn,keep=false){
   if(busy)return;
   busy=true;error='';paintStatus();
   try{await fn()}catch(e){
     error=e.name==='Error'&&/^[A-ZÉÀ]/.test(e.message)?e.message:'Connexion interrompue ou données illisibles. Copie précédente conservée.';
     if(modal&&!conflict){if(!keep)modal.scrollTop=0;return}
   }finally{busy=false;paintStatus();paint();if(error&&pending()&&panelLive())watchJob(5000)}
   draw(keep)
 }
 function downloadFile(obj,filename='Regards-jumelage.json'){
   const el=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(obj)],{type:'application/json'}));
   el.download=filename;el.href=url;document.body.appendChild(el);el.click();el.remove();setTimeout(()=>URL.revokeObjectURL(url),40000)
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
   }catch{fail('Vérifie le fichier et le mot de passe Regards du premier appareil en ouvrant un second onglet sur celui-ci. Le jeton GitHub ne sert pas au déverrouillage.')}
   await useToken(p)
 }
 async function action(id){
   if(id==='show'||id==='manage'){if(!modal)show(id==='manage');return}
   if(id==='close'){closePanel();return}
   if(!modal)return;
   if(id!=='getKit')rescue=null;
   if(key&&!conflict&&['kit','password','history','rep','resolve'].includes(id)){activeTab=id;error='';status='';return}
   if(key&&!conflict&&['rekey','prepare','getKit','prune'].includes(id))return protectedActions(id);
   if(key&&!conflict&&id.startsWith('sync-'))return syncAction(id.slice(5));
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
   if(id==='collect')return requestScan();
   if(id==='refresh')await refresh();
   if(id==='local'){
     await save({...pack,local:!pack.local});resetStatus(pack.local?'Synchronisation suspendue ici.':'Synchronisation reprise ici.');
     if(!pack.local){await refresh();schedule(500)}
   }
   if(id==='control'){
      const enable=!pack.write;
      if(enable&&!confirm('Autoriser les commandes de pause et d’arrêt globales avec le jeton de ce dépôt privé ?'))return;
      await save({...pack,write:enable});
      resetStatus(enable?'Commandes globales disponibles.':'Commandes globales masquées.');return
   }
   if(id==='pause'&&confirm('Suspendre la collecte et le partage des repères sur tous les appareils au prochain contrôle ?'))await refresh('paused');
   if(id==='resume'&&confirm('Relancer le flux sans rattraper les jours suspendus ?'))await refresh('live');
   if(id==='erase'&&confirm('Arrêter le flux et retirer les jumelages à la prochaine connexion ? Les repères locaux et l’historique Git restent intacts.')){
     await verifyRepo(pack);
     const f=await readNotes(pack);
     req(!f||f.d.state==='erased','Vide d’abord les repères distants dans Mes repères → Confidentialité et suppression.');
     await refresh('erased')
   }
   if(id==='forget'&&confirm('Supprimer ici la clé, le jeton et les nouveautés ? Sans autre appareil ou fichier de jumelage, les anciennes nouveautés seront illisibles. La collecte à distance reste indépendante.')){
     await save(null);resetStatus('Appareil dissocié. Tes notes sont conservées.');activeTab='settings'
   }
   if(id==='wipe'&&confirm('Effacer la copie, les notes, les épingles, le jumelage et toutes les copies antérieures sur cet appareil ? Cette opération ne suspend pas la collecte.')) {
     req(await flush(),'Sauvegarde en attente. Exporte tes notes avant de fermer.');
     if(prompt('Pour confirmer la perte de tes choix locaux, écris EFFACER.')==='EFFACER'){
       req(unchanged()&&current===localStorage.getItem(storeKey)&&localStorage.getItem(root+'.notes')===notes,'Une autre fenêtre a changé tes données. Rouvre Regards.');
       roots.forEach(forgetSlot);localStorage.removeItem(slots);location.reload()
     }
   }
 }
 document.addEventListener('click',e=>{
   const item=e.target.closest('button[data-feed]');
   if(!item||item.disabled)return;
   e.stopImmediatePropagation();const id=item.dataset.feed;
   if(['show','manage','close','copy','settings','token','receive','news','cleanup','send'].includes(id)||id.startsWith('see-'))action(id);
   else work(()=>action(id))
 },true);
 new MutationObserver(paint).observe(main,{childList:true});
 window.addEventListener('storage',e=>{if([storeKey,root,slots,root+'.notes',null].includes(e.key)){conflict=true;error='Autre fenêtre modifiée. Rouvre le lecteur.';draw()}});
 const auto=()=>{if(!busy&&!conflict&&!modal&&pack?.rev&&!pack.local&&document.visibilityState==='visible'&&Date.now()-lastChecked>60000)work(()=>refresh())};
 document.addEventListener('visibilitychange',auto);window.addEventListener('online',auto);window.addEventListener('pageshow',auto);
 const wakeSync=()=>{if(document.visibilityState==='visible')schedule(900)};
 document.addEventListener('visibilitychange',wakeSync);window.addEventListener('online',wakeSync);
 window.addEventListener('pageshow',wakeSync);
 setInterval(()=>{if(sync()?.on&&!busy&&!modal&&!dialogs.length&&document.visibilityState==='visible'&&Date.now()-stampTry>240000)schedule(500)},45000);
 
 async function load(){
   if(key){
     current=localStorage.getItem(storeKey);
     if(current){pack=decode(await read(key,'feed.local.v1',JSON.parse(current)));if(pack.rev)verifyKey(pack)}
   }
   if(sync()?.on&&(!sync().base||!same(prefs,sync().base)))sendPending=true;
   paint();auto();schedule(1000)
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
  try{
    pointer=localStorage.getItem(slots);
    roots=pointer?JSON.parse(pointer):[baseKey];
    insist(Array.isArray(roots)&&roots.length>0&&roots.every(x=>typeof x==='string'&&/^regards-reader-encrypted-01(-[a-f0-9]{24})?$/.test(x))&&new Set(roots).size===roots.length);
    root=roots[0];existing=localStorage.getItem(root);
    if(!existing&&(localStorage.getItem(root+'.notes')||localStorage.getItem(root+'.feed')))transient=true;
    initRescue()
  }catch{transient=true;issue('Stockage local indisponible. Garde tes sauvegardes.')}
  $('#unlock').hidden=!existing;$('#load').hidden=!!existing;
  if(existing)$('#heading').textContent='Retrouver mes projets';
  $('#once').onclick=()=>{transient=true;$('#unlock').hidden=true;$('#load').hidden=false;issue('')};
  $('#source').onchange=choose;$('#pick').onclick=()=>$('#source').click();
  $('#keep').onchange=toggle;$('#init').onsubmit=enter;$('#unlock').onsubmit=open
 }
 init()
})();
