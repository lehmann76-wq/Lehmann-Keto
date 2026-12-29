/* Opt-in import from the private Sheets inbox. */
(() => {
  "use strict";
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const HASH = /^[0-9a-f]{64}$/;
  const MEALS = ["Morgenmad","Frokost","Aftensmad","Mellemmåltid","Shake"];
  const ENDPOINT = "https://lehmann-keto-sheets-sync.lehmann76.workers.dev/v1/inbox";
  function ledger(diary) {
    const value = diary.ketoSyncLedger ?? [];
    if (!Array.isArray(value)) throw Error("Ugyldig importhistorik");
    const result = new Map();
    for (const pair of value) {
      if (!Array.isArray(pair) || pair.length !== 2 ||
          typeof pair[0] !== "string" || !UUID.test(pair[0]) ||
          typeof pair[1] !== "string" || !HASH.test(pair[1]) ||
          result.has(pair[0].toLowerCase())) throw Error("Ugyldig importhistorik");
      result.set(pair[0].toLowerCase(), pair[1]);
    }
    return result;
  }
  async function parse(row, today) {
    if (!Array.isArray(row) || row.length !== 14) throw Error("Manglende felter");
    const [id,version,day,meal,name,amount,unit,basis,k,p,f,c,fi,status] = row;
    const validDate = typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
      !isNaN(Date.parse(day+"T12:00:00Z")) && new Date(day+"T12:00:00Z").toISOString().slice(0,10) === day && day <= today;
    if (typeof id !== "string" || !UUID.test(id) || version !== 1 || !validDate ||
      !MEALS.includes(meal) || typeof name !== "string" || !name.trim() || name.length > 100 ||
      !["g","ml"].includes(unit) || basis !== "100"+unit || status !== "APPROVED" ||
      !Number.isFinite(amount) || amount <= 0 || amount > 100000 ||
      ![k,p,f,c,fi].every(n => Number.isFinite(n) && n >= 0 && n <= 10000)) throw Error("Ugyldig eller ufuldstændig registrering");
    const normalized = [id.toLowerCase(),version,day,meal,name.trim(),amount,unit,basis,k,p,f,c,fi,status];
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(normalized))))]
      .map(n=>n.toString(16).padStart(2,"0")).join("");
    const scale=amount/100;
    return {id:normalized[0],hash,food:{day,meal,name:name.trim(),amount,unit,
      display:amount.toLocaleString("da-DK",{maximumFractionDigits:3})+" "+unit,
      k:k*scale,p:p*scale,f:f*scale,c:c*scale,fi:fi*scale}};
  }
  async function prepare(rows, diary, today) {
    if (!Array.isArray(rows) || rows.length > 1000) throw Error("Ugyldig indbakke");
    const seen=ledger(diary), candidates=new Map(), conflicts=new Set(), errors=[];
    let already=0;
    for (let i=0;i<rows.length;i++) {
      let entry;
      try { entry=await parse(rows[i],today); } catch { errors.push(i+1); const id=rows[i]?.[0]; if(typeof id==="string"&&UUID.test(id))conflicts.add(id.toLowerCase()); continue; }
      if (seen.has(entry.id)) {
        if (seen.get(entry.id) !== entry.hash) conflicts.add(entry.id);
        else already++;
        continue;
      }
      const previous=candidates.get(entry.id);
      if (previous && previous.hash !== entry.hash) conflicts.add(entry.id);
      else if (!previous) candidates.set(entry.id,entry);
    }
    for (const id of conflicts) candidates.delete(id);
    return {entries:[...candidates.values()],already,errors,conflicts:conflicts.size};
  }
  function apply(diary, entries) {
    const seen=ledger(diary), added=[];
    for (const x of entries) {
      if (seen.has(x.id)) {
        if (seen.get(x.id)!==x.hash) throw Error("Konflikt i importhistorik");
        continue;
      }
      seen.set(x.id,x.hash);
      added.push({...x.food});
    }
    diary.foods.push(...added);
    diary.ketoSyncLedger=[...seen];
    return added.length;
  }
  function reconcileRestore(current, restored) {
    const seen=ledger(current);
    for (const [id,hash] of ledger(restored)) {
      if(seen.has(id)&&seen.get(id)!==hash) throw Error("Konflikt i importhistorik");
      seen.set(id,hash);
    }
    if(seen.size) restored.ketoSyncLedger=[...seen];
    return restored;
  }
  globalThis.KetoInbox={ledger,parse,prepare,apply,reconcileRestore};
  if(typeof document==="undefined") return;
  const get=id=>document.getElementById(id);
  const panel=get("ketoSync");
  if(!panel) return;
  const read=get("ketoSyncRead"), token=get("ketoSyncToken"), preview=get("ketoSyncPreview"),
    status=get("ketoSyncStatus"), commit=get("ketoSyncCommit");
  const remember=get("ketoSyncRemember"), entry=get("ketoSyncEntry"), saved=get("ketoSyncSaved"), forget=get("ketoSyncForget");
  // Separate from the diary and its backups. Explicit opt-in; no code stored before a successful fetch.
  const CODE_KEY="lehmanns-keto-inbox-code-v1";
  function rememberedCode(){try{return localStorage.getItem(CODE_KEY)||""}catch{return ""}}
  function refreshCode(){
    const exists=!!rememberedCode();
    entry.hidden=exists;saved.hidden=!exists;
    if(exists){token.value="";remember.checked=false;}
  }
  const count=get("ketoSyncCount");
  const POLL_MS=30000;
  let prepared=[], generation=0, controller=null, timer=null, lastAutoStart=-Infinity, rejectedCode="", fresh=false;

  function setCount(n){
    if(!count)return;
    const label=n===1?"1 ny":n+" nye";
    if(n>0){if(count.textContent!==label)count.textContent=label;count.hidden=false;}
    else{count.hidden=true;count.textContent="";}
  }
  function updateButton(){commit.disabled=!fresh||!!controller||!preview.querySelector("input:checked");}
  function busy(value){read.disabled=value;token.disabled=value;remember.disabled=value;updateButton();}
  function cancel(){
    ++generation;controller?.abort();controller=null;busy(false);
  }
  function clear(){
    cancel();fresh=false;prepared=[];preview.replaceChildren();setCount(0);updateButton();
    token.value="";remember.checked=false;status.textContent="";refreshCode();
  }
  function sameEntries(a,b){return a.length===b.length&&a.every((x,i)=>x.id===b[i].id&&x.hash===b[i].hash);}
  function renderEntries(entries){
    if(!sameEntries(prepared,entries)){
      const selected=new Set([...preview.querySelectorAll("input:checked")].map(x=>x.entry.id+":"+x.entry.hash));
      preview.replaceChildren();
      for(const row of entries){
        const label=document.createElement("label"), checkbox=document.createElement("input"), info=document.createElement("span");
        checkbox.type="checkbox";checkbox.style.cssText="width:20px;min-height:20px;vertical-align:middle;margin-right:8px";
        checkbox.entry=row;checkbox.checked=selected.has(row.id+":"+row.hash);
        checkbox.addEventListener("change",updateButton);
        info.textContent=row.food.day+" · "+row.food.meal+" · "+row.food.name+" · "+row.food.display+" · "+fmt(row.food.k)+" kcal · P "+fmt(row.food.p)+" g · F "+fmt(row.food.f)+" g · K "+fmt(row.food.c)+" g · Fibre "+fmt(row.food.fi)+" g";
        label.append(checkbox,info);preview.append(label);
      }
    }
    prepared=entries;setCount(entries.length);updateButton();
  }
  function writeStatus(value){if(status.textContent!==value)status.textContent=value;}
  function invalidate(message){fresh=false;setCount(0);updateButton();writeStatus(message);}

  async function check(automatic=false){
    if(controller||document.visibilityState==="hidden")return;
    const existing=rememberedCode();
    if(automatic&&(!existing||existing===rejectedCode))return;
    const value=existing||token.value.trim(), persist=!automatic&&!existing&&remember.checked;
    if(!value){writeStatus("Indtast din synkroniseringskode.");return;}
    if(!automatic){token.value="";writeStatus("Henter indbakke…");}
    else if(!fresh)writeStatus("Tjekker indbakke…");
    const seq=++generation;
    controller=new AbortController();
    const activeController=controller;
    busy(true);
    const timeout=setTimeout(()=>activeController.abort(),20000);
    try {
      const res=await fetch(ENDPOINT,{headers:{Authorization:"Bearer "+value},cache:"no-store",credentials:"omit",redirect:"error",signal:activeController.signal});
      if(seq!==generation)return;
      if(res.status===401){
        if(existing&&rememberedCode()===existing){
          rejectedCode=existing;
          try{localStorage.removeItem(CODE_KEY)}catch{}
        }
        fresh=false;renderEntries([]);refreshCode();
        writeStatus(rememberedCode()?"Adgangskoden blev afvist. Tryk Glem kode og prøv igen.":"Adgangskoden blev afvist. Indtast koden igen.");
        return;
      }
      if(!res.ok)throw Error("Kunne ikke hente indbakken.");
      const body=await res.json();
      if(body.schema_version!==1)throw Error("Ukendt format");
      const data=await prepare(body.rows,S,today());
      if(seq!==generation)return;
      if(existing&&rememberedCode()!==existing){clear();return;}
      rejectedCode="";
      const parts=[data.entries.length?data.entries.length+(data.entries.length===1?" ny registrering klar til gennemgang":" nye registreringer klar til gennemgang"):"Ingen nye registreringer."];
      if(data.already)parts.push(data.already+" allerede importeret");
      if(data.errors.length)parts.push(data.errors.length+" ugyldige");
      if(data.conflicts)parts.push(data.conflicts+" konflikter");
      if(persist){
        try{localStorage.setItem(CODE_KEY,value);refreshCode();}
        catch{parts.push("Koden kunne ikke gemmes på enheden.");}
      }
      fresh=true;renderEntries(data.entries);writeStatus(parts.join(" · "));
    } catch {if(seq===generation)invalidate("Indbakken kunne ikke kontrolleres. Prøv igen, når der er forbindelse.");}
    finally {clearTimeout(timeout);if(seq===generation){controller=null;busy(false);}}
  }

  function autoCheck(){
    if(document.visibilityState==="hidden"||controller||!rememberedCode()||rememberedCode()===rejectedCode)return;
    const now=Date.now();if(now-lastAutoStart<1000)return;
    lastAutoStart=now;return check(true);
  }
  function deactivate(){
    if(timer!==null){clearInterval(timer);timer=null;}
    cancel();fresh=false;setCount(0);updateButton();lastAutoStart=-Infinity;
  }
  function activate(){
    if(document.visibilityState==="hidden")return;
    if(timer===null)timer=setInterval(autoCheck,POLL_MS);
    return autoCheck();
  }
  refreshCode();
  forget.addEventListener("click",()=>{
    clear();
    try{localStorage.removeItem(CODE_KEY);rejectedCode="";refreshCode();writeStatus("Adgangskoden er fjernet fra denne enhed.");}
    catch{rejectedCode=rememberedCode();writeStatus("Koden kunne ikke fjernes. Prøv igen, eller skift importkoden på serveren.");}
    if(!entry.hidden)token.focus();
  });
  window.addEventListener("storage",e=>{
    if(e.key===CODE_KEY||e.key===null){clear();rejectedCode="";lastAutoStart=-Infinity;activate();}
  });
  panel.addEventListener("toggle",()=>{
    if(!panel.open&&!rememberedCode())clear();
    else if(panel.open)refreshCode();
  });
  read.addEventListener("click",()=>check(false));
  commit.addEventListener("click",()=>{
    if(!fresh||controller)return;
    const selected=[...preview.querySelectorAll("input:checked")].map(x=>x.entry);
    if(!selected.length||!confirm("Importér "+selected.length+" valgte registreringer til dagbogen?"))return;
    if(!changeDiary(()=>apply(S,selected)))return;
    const ids=new Set(selected.map(x=>x.id));
    renderEntries(prepared.filter(x=>!ids.has(x.id)));
    writeStatus("Import gennemført. "+(prepared.length?prepared.length+" endnu klar til gennemgang.":"Ingen flere i den senest hentede indbakke."));
  });
  document.addEventListener("visibilitychange",()=>{
    if(document.visibilityState==="hidden")deactivate();else activate();
  });
  window.addEventListener("pagehide",deactivate);
  window.addEventListener("pageshow",e=>{if(e.persisted)activate();});
  window.addEventListener("online",()=>{lastAutoStart=-Infinity;activate();});
  activate();
})();
