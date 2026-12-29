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
  let prepared=[], generation=0, controller;
  function clear(){
    ++generation;controller?.abort();controller=null;
    token.value="";token.disabled=false;remember.disabled=false;prepared=[];preview.replaceChildren();commit.disabled=true;read.disabled=false;status.textContent="";refreshCode();
  }
  refreshCode();
  forget.addEventListener("click",()=>{
    clear();
    try{localStorage.removeItem(CODE_KEY);refreshCode();status.textContent="Adgangskoden er fjernet fra denne enhed.";}
    catch{status.textContent="Koden kunne ikke fjernes. Prøv igen, eller skift importkoden på serveren.";}
    if(!entry.hidden)token.focus();
  });
  window.addEventListener("storage",e=>{if(e.key===CODE_KEY||e.key===null)clear();});
  panel.addEventListener("toggle",()=>{if(!panel.open)clear();else refreshCode();});
  function updateButton(){commit.disabled=!preview.querySelector("input:checked");}
  read.addEventListener("click",async()=>{
    const existing=rememberedCode(), value=existing||token.value.trim(), persist=!existing&&remember.checked;
    if(!value){status.textContent="Indtast din KETO_SYNC_TOKEN.";return;}
    clear();
    const seq=generation;read.disabled=true;token.disabled=true;remember.disabled=true;status.textContent="Henter indbakke…";
    controller=new AbortController();
    const activeController=controller;
    const timeout=setTimeout(()=>activeController.abort(),20000);
    try {
      const res=await fetch(ENDPOINT,{headers:{Authorization:"Bearer "+value},cache:"no-store",credentials:"omit",redirect:"error",signal:activeController.signal});
      if(res.status===401){
        if(seq!==generation)return;
        if(existing&&rememberedCode()===existing){
          try{localStorage.removeItem(CODE_KEY)}catch{}
          refreshCode();
        }
        status.textContent=rememberedCode()?"Adgangskoden blev afvist. Tryk Glem kode og prøv igen.":"Adgangskoden blev afvist. Indtast koden igen.";
        return;
      }
      if(!res.ok)throw Error("Kunne ikke hente indbakken.");
      const body=await res.json();
      if(body.schema_version!==1)throw Error("Ukendt format");
      const data=await prepare(body.rows,S,today());
      if(seq!==generation)return;
      prepared=data.entries;
      const parts=[prepared.length?prepared.length+" klar til gennemgang":"Ingen nye registreringer."];
      if(data.already)parts.push(data.already+" allerede importeret");
      if(data.errors.length)parts.push(data.errors.length+" ugyldige");
      if(data.conflicts)parts.push(data.conflicts+" konflikter");
      if(persist){
        try{localStorage.setItem(CODE_KEY,value);refreshCode();}
        catch{parts.push("Koden kunne ikke gemmes på enheden.");}
      }
      status.textContent=parts.join(" · ");
      for(const entry of prepared){
        const label=document.createElement("label"), checkbox=document.createElement("input"), info=document.createElement("span");
        checkbox.type="checkbox";checkbox.style.cssText="width:20px;min-height:20px;vertical-align:middle;margin-right:8px";
        checkbox.addEventListener("change",updateButton);
        checkbox.entry=entry;
        info.textContent=entry.food.day+" · "+entry.food.meal+" · "+entry.food.name+" · "+entry.food.display+" · "+fmt(entry.food.k)+" kcal · P "+fmt(entry.food.p)+" g · F "+fmt(entry.food.f)+" g · K "+fmt(entry.food.c)+" g · Fibre "+fmt(entry.food.fi)+" g";
        label.append(checkbox,info);preview.append(label);
      }
    } catch {if(seq===generation)status.textContent="Indbakken kunne ikke hentes. Kontrollér adgangskode, netværk og opsætning.";}
    finally {clearTimeout(timeout);if(seq===generation){read.disabled=false;token.disabled=false;remember.disabled=false;controller=null;}}
  });
  commit.addEventListener("click",()=>{
    const selected=[...preview.querySelectorAll("input:checked")].map(x=>x.entry);
    if(!selected.length||!confirm("Importér "+selected.length+" valgte registreringer til dagbogen?"))return;
    if(!changeDiary(()=>apply(S,selected)))return;
    clear();status.textContent="Import gennemført. Hent indbakken igen for at se, om der er flere poster.";
  });
})();
