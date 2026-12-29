import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
const core=fs.readFileSync(new URL("./diary-core.js",import.meta.url),"utf8"),client=fs.readFileSync(new URL("./diary-client.js",import.meta.url),"utf8");
let cloud={revision:0,payload:null},online=true;
const server=async(url,options)=>{
  if(!online)throw Error("offline");
  if(options.method==="GET")return Response.json(structuredClone(cloud));
  const {base,payload}=JSON.parse(options.body);
  if(base!==cloud.revision)return Response.json({}, {status:409});
  cloud={revision:base+1,payload};return Response.json({revision:cloud.revision},{status:201});
};
function device(initial){
  const values=new Map(),elements=new Map();
  const element=()=>({value:"",checked:false,children:[],textContent:"",classList:{contains:()=>true},append(...x){this.children.push(...x)},replaceChildren(){this.children=[]},remove(){},click(){this.onclick?.()}});
  const get=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id)};
  const document={hidden:false,getElementById:get,querySelector:()=>null,createElement:element,addEventListener(){},body:element()};
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
  const sandbox={document,localStorage:storage,window:{addEventListener(){}},navigator:{locks:{request:async(n,o,fn)=>fn({})}},fetch:server,crypto,TextEncoder,TextDecoder,AbortSignal,btoa,atob,structuredClone,URL,Blob,confirm:()=>true,alert(){},setTimeout:()=>0,clearTimeout(){},setInterval(){},initial:structuredClone(initial)};
  vm.createContext(sandbox);
  vm.runInContext(`
    const KEY='diary'; let S=initial,lastSaved=JSON.stringify(S);localStorage.setItem(KEY,lastSaved);
    function today(){return '2026-12-29'}
    function readBackup(t){const d=JSON.parse(t);if(!Array.isArray(d.diary.foods))throw Error('invalid');return d}
    const KetoInbox={ledger:()=>new Map()};
    function storeDiary(){if(localStorage.getItem(KEY)!==lastSaved)throw Error('stale');lastSaved=JSON.stringify(S);localStorage.setItem(KEY,lastSaved);globalThis.KetoDiarySync?.localChanged()}
    function render(){} function renderPhotos(){}
  `,sandbox);
  vm.runInContext(core,sandbox);vm.runInContext(client,sandbox);
  return {get,storage,async connect(){get("deviceSyncCode").value="1".repeat(64);await get("deviceSyncConnect").onclick()},async sync(){await get("deviceSyncNow").onclick()},mutate(code){vm.runInContext(code+";storeDiary()",sandbox)},diary(){return JSON.parse(vm.runInContext("JSON.stringify(S)",sandbox))},status(){return get("deviceSyncStatus").textContent},restore(){return vm.runInContext("KetoDiarySync.beforeRestore()",sandbox)}};
}
const start={foods:[{name:"A"}],training:[],weights:[],saved:[],recent:[],meals:[],preferred:{}};
const a=device(start),b=device(start);
await a.connect();assert.equal(cloud.revision,1);await b.connect();assert.equal(cloud.revision,1);
a.mutate("S.foods.push({name:'B'})");await a.sync();assert.equal(cloud.revision,2);
await b.sync();assert.deepEqual(a.diary(),b.diary());assert.equal(b.diary().foods.length,2);
assert.ok(b.storage.getItem("lehmanns-keto-device-recovery-v1"));
b.mutate("S.foods.splice(0,1)");await b.sync();await a.sync();assert.deepEqual(a.diary().foods,[{name:"B"}]);
online=false;a.mutate("S.foods.push({name:'C'})");await a.sync();assert.match(a.status(),/offline/);assert.equal(a.diary().foods.length,2);
b.mutate("S.foods.push({name:'D'})");online=true;await b.sync();await a.sync();await b.sync();assert.deepEqual(a.diary(),b.diary());assert.equal(a.diary().foods.length,3);
const rev=cloud.revision;a.mutate("S.foods[0].name='local edit'");b.mutate("S.foods[0].name='remote edit'");await b.sync();await a.sync();assert.match(a.status(),/Afventer/);assert.equal(a.diary().foods[0].name,"local edit");assert.equal(cloud.revision,rev+1);
assert.equal(a.restore(),false);a.get("deviceSyncDisconnect").onclick();assert.equal(a.restore(),true);assert.equal(a.storage.getItem("lehmanns-keto-device-base-v1"),null);
console.log("PASS: simulated two-device client, auto-pull/push, recovery, deletion, offline retry, disjoint additions, conflict and restore guard");
