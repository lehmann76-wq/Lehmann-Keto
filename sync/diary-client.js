/* Opt-in device sync. No secret in source, no production requests before pairing. */
(() => {
  "use strict";
  const C=globalThis.KetoDiaryCore, $=id=>document.getElementById(id);
  const META="lehmanns-keto-device-base-v1", CODE="lehmanns-keto-device-code-v1", RECOVERY="lehmanns-keto-device-recovery-v1";
  const ENDPOINT="https://lehmann-keto-diary-sync.lehmann76.workers.dev/v1/diary";
  const labels={foods:"Mad og importhistorik",training:"Træning",weights:"Vægt",saved:"Favoritter",recent:"Seneste fødevarer",preferred:"Portioner",meals:"Gemte måltider",photoFoods:"Fotofødevarer",goalHistory:"Målhistorik"};
  let credentials=null,busy=false,pending=null,timer=null,generation=0,applying=false;
  const status=t=>$("deviceSyncStatus").textContent=t;
  const snapshot=()=>JSON.parse(JSON.stringify(S));
  const check=s=>{C.canonical(s);readBackup(JSON.stringify({format:"Lehmanns Keto",schema:1,date:today(),diary:s}));KetoInbox.ledger(s);return s};
  const consistent=()=>localStorage.getItem(KEY)===lastSaved;
  const safe=()=>!document.hidden&&!document.querySelector("dialog[open]")&&["today","overview"].some(k=>$(k)?.classList.contains("on"))&&consistent();
  const base=()=>JSON.parse(localStorage.getItem(META)||"null");
  const setBase=(revision,payload)=>localStorage.setItem(META,JSON.stringify({revision,payload}));
  const asBackup=s=>JSON.stringify({format:"Lehmanns Keto",schema:1,date:today(),diary:s},null,2);
  function download(s,name){const url=URL.createObjectURL(new Blob([asBackup(s)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000)}
  function showState(){
    $("deviceSyncConnect").disabled=!!credentials;
    $("deviceSyncDisconnect").disabled=!credentials;
    $("deviceSyncNow").disabled=!credentials;
  }
  async function req(method,creds,body){
    const res=await fetch(ENDPOINT,{method,headers:{Authorization:"Bearer "+creds.auth,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(20000)});
    if(res.status===409)return null;
    if(res.status===401)throw Error("Synkroniseringskoden blev afvist.");
    if(!res.ok)throw Error("Serveren svarede "+res.status+".");
    return await res.json();
  }
  function schedule(delay=1500){if(!credentials)return;clearTimeout(timer);timer=setTimeout(()=>run(),delay)}
  function clearPending(){pending=null;$("deviceSyncConflicts").replaceChildren()}
  function conflict(local,remote,ancestor,revision,payload,items){
    pending={local,remote,ancestor,revision,payload};
    const box=$("deviceSyncConflicts");box.replaceChildren();
    const p=document.createElement("p");p.textContent="Forskellige oplysninger fundet. Hent begge sikkerhedskopier, gennemgå dem, og vælg en løsning for hver kategori. Valg af én version erstatter hele kategorien. Ved første sammenkobling kan visse lister kombineres; kontrollér mulige dobbelte poster.";box.append(p);
    for(const [s,n] of [[local,"lokal"],[remote,"sky"]]){
      const b=document.createElement("button");b.type="button";b.className="btn full";b.textContent="Hent "+n+" sikkerhedskopi";b.onclick=()=>download(s,"Lehmanns-Keto-"+n+"-"+today()+".json");box.append(b);
    }
    const inputs=[];
    for(const item of items){
      const label=document.createElement("label");label.textContent=labels[item.key]||item.key;
      const select=document.createElement("select");
      const count=o=>Array.isArray(o[item.key])?" ("+o[item.key].length+" poster)":"";
      const options=[["","Vælg…"],["local","Behold denne enhed"+count(item.local)],["remote","Behold skyen"+count(item.remote)]];
      if(item.canCombine)options.push(["combine","Kombinér begge (identiske poster samles)"]);
      for(const [v,t] of options){
        const opt=document.createElement("option");opt.value=v;opt.textContent=t;select.append(opt);
      }
      label.append(select);box.append(label);inputs.push([item.key,select]);
    }
    const b=document.createElement("button");b.type="button";b.className="btn primary full";b.textContent="Godkend konfliktvalg";
    b.onclick=()=>{if(inputs.some(([,s])=>!s.value)){status("Vælg en løsning for hver kategori.");return}
      if(!confirm("Anvend de valgte løsninger? Gem begge sikkerhedskopier først."))return;
      run(Object.fromEntries(inputs.map(([k,s])=>[k,s.value])));
    };box.append(b);status("Afventer din beslutning. Ingen data overskrives.");
  }
  async function sync(creds,seq,choices){
    if(!safe()){status("Venter til I dag eller Overblik er åbent, uden redigering.");return}
    const local=check(snapshot()),meta=base();
    const cloud=await req("GET",creds);
    if(seq!==generation)return;
    if(!cloud||!Number.isSafeInteger(cloud.revision)||cloud.revision<0||(cloud.revision===0&&cloud.payload!==null))throw Error("Ugyldigt serversvar.");
    if(meta&&cloud.revision<meta.revision)throw Error("Skyens historik er ældre end denne enhed. Synkronisering stoppet.");
    let ancestor=null,remote=null,merged;
    if(meta){
      if(!Number.isSafeInteger(meta.revision)||meta.revision<=0)throw Error("Ugyldig lokal synkroniseringshistorik.");
      ancestor=check(await C.open(meta.payload,creds.key,meta.revision));
    }
    if(!cloud.revision){
      if(!confirm("Skyen er tom. Start synkronisering med denne enheds dagbog? Tag først en sikkerhedskopi.")){disconnect();status("Oprettelse annulleret.");return}
      merged=local;
    }else{
      remote=check(await C.open(cloud.payload,creds.key,cloud.revision));
      if(meta&&meta.revision===cloud.revision&&!C.eq(ancestor,remote))throw Error("Skyens revision er ændret uventet.");
      if(choices&&(!pending||pending.revision!==cloud.revision||!C.eq(local,pending.local)||!C.eq(remote,pending.remote)))choices=null;
      const m=C.merge(ancestor,local,remote,choices||{});
      if(m.conflicts.length){if(safe()&&C.eq(local,snapshot()))conflict(local,remote,ancestor,cloud.revision,cloud.payload,m.conflicts);else schedule();return}
      merged=check(m.result);
    }
    if(seq!==generation||!safe()||!C.eq(local,snapshot())){schedule();return}
    let rev=cloud.revision,payload=cloud.payload;
    const changingLocal=!C.eq(local,merged);
    if(changingLocal){
      // Save recovery before either local overwrite or a conflict resolution is sent.
      localStorage.setItem(RECOVERY,asBackup(local));
    }
    if(!remote||!C.eq(remote,merged)){
      payload=await C.seal(merged,creds.key,rev+1);
      if(seq!==generation||!safe()||!C.eq(local,snapshot())){schedule();return}
      const ack=await req("PUT",creds,{base:rev,payload});
      if(seq!==generation)return;
      if(!ack){clearPending();schedule(500);status("Ny ændring i skyen. Prøver igen.");return}
      if(ack.revision!==rev+1)throw Error("Ugyldig kvittering.");
      rev=ack.revision;
      // If local changed during PUT, the accepted merged version may contain remote
      // changes not present locally. Do not mark it as our base until applied.
      if(!safe()||!C.eq(local,snapshot())){clearPending();schedule();return}
    }
    if(changingLocal){
      const before=S;applying=true;
      try{S=merged;storeDiary()}catch(e){S=before;throw e}finally{applying=false}
      render();if(typeof renderPhotos==="function")renderPhotos();
    }
    // A crash before this write leaves the old base, which triggers a conservative
    // remerge or conflict, never a blind overwrite.
    setBase(rev,payload);
    clearPending();status("Synkroniseret · "+new Date().toLocaleTimeString("da-DK",{hour:"2-digit",minute:"2-digit"})+" · revision "+rev);
  }
  async function run(choices){
    if(!credentials||busy||(!choices&&pending))return;
    if(!navigator.locks){status("Denne browser understøtter ikke sikker synkronisering mellem faner.");return}
    busy=true;const creds=credentials,seq=generation;
    try{await navigator.locks.request("lehmann-keto-device-sync",{ifAvailable:true},async lock=>{
      if(!lock){schedule();return}if(seq===generation)await sync(creds,seq,choices);
    })}catch(e){if(seq===generation)status("Synkronisering sat på pause: "+(e?.name==="OperationError"?"Krypteringskoden passer ikke.":e.message||"forbindelsesfejl")+". Lokale data er bevaret.")}
    finally{busy=false}
  }
  function disconnect(){
    ++generation;credentials=null;clearTimeout(timer);clearPending();localStorage.removeItem(CODE);$("deviceSyncCode").value="";showState();status("Frakoblet. Lokale data og skydata bevares.");
  }
  async function connect(code,remember){
    try{
      const k=await C.keys(code.trim());if(remember)localStorage.setItem(CODE,code.trim());else localStorage.removeItem(CODE);
      credentials=k;++generation;$("deviceSyncCode").value="";showState();status("Forbinder…");await run();
    }catch(e){status(e.message)}
  }
  $("deviceSyncConnect").onclick=()=>connect($("deviceSyncCode").value,$("deviceSyncRemember").checked);
  $("deviceSyncDisconnect").onclick=disconnect;
  $("deviceSyncNow").onclick=()=>{clearPending();return run()};
  $("deviceSyncRecovery").onclick=()=>{try{const raw=localStorage.getItem(RECOVERY);if(!raw){status("Ingen automatisk sikkerhedskopi endnu.");return}download(readBackup(raw).diary,"Lehmanns-Keto-foer-sync-"+today()+".json")}catch{status("Sikkerhedskopi kunne ikke læses.")}};
  globalThis.KetoDiarySync={
    localChanged(){if(!applying){clearPending();schedule()}},
    beforeRestore(){
      if(credentials||busy){alert("Frakobl enhedssynkronisering før gendannelse.");return false}
      try{localStorage.removeItem(META);return true}catch{return false}
    }
  };
  window.addEventListener("online",()=>schedule(0));window.addEventListener("focus",()=>schedule(0));
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)schedule(0)});
  window.addEventListener("storage",e=>{if(e.key===CODE&&!e.newValue&&credentials)disconnect();if(e.key===KEY&&e.newValue!==lastSaved)status("Dagbogen er ændret i en anden fane. Genindlæs.")});
  setInterval(()=>{if(!document.hidden)schedule(0)},30000);
  showState();
  try{const saved=localStorage.getItem(CODE);if(saved){$("deviceSyncRemember").checked=true;connect(saved,true)}}catch{status("Kunne ikke åbne lokale synkroniseringsindstillinger.")}
})();
