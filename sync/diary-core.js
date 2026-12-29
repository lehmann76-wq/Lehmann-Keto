/* Shared, deterministic merge and encrypted snapshot format. No browser storage or network. */
(() => {
  "use strict";
  const enc=new TextEncoder(), dec=new TextDecoder("utf-8",{fatal:true});
  const MAX=1000000, own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  function canonical(v){
    if(v===null||typeof v==="string"||typeof v==="boolean")return JSON.stringify(v);
    if(typeof v==="number"&&Number.isFinite(v))return JSON.stringify(v);
    if(Array.isArray(v))return "["+v.map(canonical).join(",")+"]";
    if(v&&typeof v==="object")return "{"+Object.keys(v).sort().map(k=>{
      if(["__proto__","constructor","prototype"].includes(k))throw Error("Ugyldig feltnavn");
      return JSON.stringify(k)+":"+canonical(v[k]);
    }).join(",")+"}";
    throw Error("Ugyldig værdi");
  }
  const eq=(a,b)=>canonical(a)===canonical(b);
  const fields=(o,k)=>k==="foods"?["foods","ketoSyncLedger"]:[k];
  function group(o,k){return Object.fromEntries(fields(o,k).filter(x=>own(o,x)).map(x=>[x,o[x]]))}
  function combined(k,b,l,r,initial=false){
    if(!["foods","training"].includes(k)||!Array.isArray(l[k])||!Array.isArray(r[k]))return null;
    // Do not infer identity of imported records when import history differs.
    if(k==="foods"&&(!eq(l.ketoSyncLedger??[],r.ketoSyncLedger??[])||
       (!initial&&!eq(b.ketoSyncLedger??[],l.ketoSyncLedger??[]))))return null;
    const a=l[k],z=r[k];
    if(initial){
      // Explicit initial pairing only: max multiplicity of identical records on either device.
      // No automatic inference that edited legacy records refer to the same entry.
      const counts=new Map(),used=new Map(),out=[...a];
      for(const row of a){const key=canonical(row);counts.set(key,(counts.get(key)||0)+1)}
      for(const row of z){const key=canonical(row),n=(used.get(key)||0)+1;used.set(key,n);if(n>(counts.get(key)||0))out.push(row)}
      return {...l,[k]:out};
    }
    const before=b[k];
    if(!Array.isArray(before)||a.length<before.length||z.length<before.length||
       !eq(a.slice(0,before.length),before)||!eq(z.slice(0,before.length),before))return null;
    const x=a.slice(before.length),y=z.slice(before.length),seen=new Set(x.map(canonical));
    if(y.some(row=>seen.has(canonical(row))))return null;
    return {...l,[k]:[...before,...[...x,...y].sort((a,b)=>canonical(a).localeCompare(canonical(b)))]};
  }
  function merge(base,local,remote,choices={}){
    const keys=[...new Set([...Object.keys(base||{}),...Object.keys(local),...Object.keys(remote)])].filter(k=>k!=="ketoSyncLedger").sort();
    const result={}, conflicts=[];
    for(const k of keys){
      const l=group(local,k),r=group(remote,k),b=base&&group(base,k);
      let value;
      if(eq(l,r))value=l;
      else if(b&&eq(l,b))value=r;
      else if(b&&eq(r,b))value=l;
      else if(b&&combined(k,b,l,r))value=combined(k,b,l,r);
      else if(!b&&own(choices,k)&&choices[k]==="combine"&&combined(k,b,l,r,true))value=combined(k,b,l,r,true);
      else if(own(choices,k)&&choices[k]==="local")value=l;
      else if(own(choices,k)&&choices[k]==="remote")value=r;
      else {conflicts.push({key:k,local:l,remote:r,canCombine:!b&&!!combined(k,b,l,r,true)});continue;}
      Object.assign(result,value);
    }
    // Keep the import ledger even after deletion or explicit choice of a different food list.
    // The same import ID with a different hash is never silently resolved.
    const ledger=new Map();
    for(const s of [base,local,remote])for(const [id,hash] of (s?.ketoSyncLedger??[])){
      if(ledger.has(id)&&ledger.get(id)!==hash)throw Error("Modstridende ChatGPT-importhistorik; synkronisering stoppet");
      ledger.set(id,hash);
    }
    if(ledger.size)result.ketoSyncLedger=[...ledger].sort((a,b)=>a[0].localeCompare(b[0]));
    canonical(result);
    return {result,conflicts};
  }
  const b64=bytes=>{let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s)};
  const un64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
  const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
  async function keys(code){
    if(!/^[a-f0-9]{64}$/.test(code))throw Error("Koden skal være 64 små hex-tegn.");
    const root=await crypto.subtle.importKey("raw",Uint8Array.from(code.match(/../g),x=>parseInt(x,16)),"HKDF",false,["deriveBits","deriveKey"]);
    const params=info=>({name:"HKDF",hash:"SHA-256",salt:enc.encode("lehmann-keto-diary-v1"),info:enc.encode(info)});
    return {
      auth:hex(await crypto.subtle.deriveBits(params("server-auth"),root,256)),
      key:await crypto.subtle.deriveKey(params("diary-encryption"),root,{name:"AES-GCM",length:256},false,["encrypt","decrypt"])
    };
  }
  const aad=rev=>enc.encode("lehmann-keto-diary-v1:"+rev);
  async function seal(s,key,rev){
    const bytes=enc.encode(canonical(s));
    if(bytes.length>MAX)throw Error("Dagbogen er for stor til synkronisering.");
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const ct=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(rev)},key,bytes);
    return {v:1,iv:b64(iv),ct:b64(new Uint8Array(ct))};
  }
  async function open(p,key,rev){
    if(!p||p.v!==1||typeof p.iv!=="string"||p.iv.length!==16||typeof p.ct!=="string"||p.ct.length>1340000)throw Error("Ugyldig krypteret dagbog");
    const bytes=await crypto.subtle.decrypt({name:"AES-GCM",iv:un64(p.iv),additionalData:aad(rev)},key,un64(p.ct));
    const s=JSON.parse(dec.decode(bytes));canonical(s);return s;
  }
  globalThis.KetoDiaryCore={canonical,eq,merge,keys,seal,open};
})();
