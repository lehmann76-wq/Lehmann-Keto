const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
const {webcrypto}=require('node:crypto');
const source=fs.readFileSync(__dirname+'/inbox.js','utf8');
const KEY="lehmanns-keto-inbox-code-v1";
const row=(id,name="Fiktiv vare")=>[id,1,"2026-12-29","Frokost",name,100,"g","100g",150,10,10,4,0,"APPROVED"];
const one=row("a1234567-1234-4123-8123-123456789abc");
const two=row("b1234567-1234-4123-8123-123456789abc");
function setup({saved=true,rows=[one],storageFail=false}={}){
  const map=new Map(saved?[[KEY,"fake-code"]]:[]), els={}, events={}, docEvents={}, calls=[], intervals=new Map(), timeouts=new Map();
  let time=100000, next=0, confirmValue=false, writes=0, resultStatus=200, networkFail=false, pending=null;
  function element(){return {hidden:false,value:'',checked:false,disabled:false,open:true,textContent:'',handlers:{},children:[],style:{},addEventListener(k,v){this.handlers[k]=v},replaceChildren(){this.children=[]},append(...a){this.children.push(...a)},querySelectorAll(){return this.children.flatMap(x=>x.children).filter(x=>x.type==='checkbox'&&x.checked)},querySelector(){return this.querySelectorAll()[0]||null},focus(){}}}
  const document={visibilityState:'visible',getElementById(id){return els[id]??=element()},createElement:element,addEventListener(k,v){docEvents[k]=v}};
  const localStorage={getItem:k=>map.get(k)||null,setItem:(k,v)=>{if(storageFail)throw Error();map.set(k,v)},removeItem:k=>{if(storageFail)throw Error();map.delete(k)}};
  const diary={foods:[{name:"Eksisterende"}],training:[{type:"test"}]};
  const context={document,window:{addEventListener(k,v){events[k]=v}},localStorage,S:diary,today:()=>'2026-12-29',fmt:String,confirm:()=>confirmValue,changeDiary:fn=>{writes++;fn();return true},crypto:webcrypto,TextEncoder,AbortController,Date:class extends Date{static now(){return time}},setTimeout:(fn,ms)=>{const id=++next;timeouts.set(id,{fn,ms});return id},clearTimeout:id=>timeouts.delete(id),setInterval:(fn,ms)=>{const id=++next;intervals.set(id,{fn,ms});return id},clearInterval:id=>intervals.delete(id),fetch:async(url,opts)=>{calls.push({url,opts});if(pending)await pending;if(networkFail)throw Error();return {status:resultStatus,ok:resultStatus===200,json:async()=>({schema_version:1,rows})}}};
  vm.runInNewContext(source,context);
  const settle=async()=>{for(let i=0;i<100&&els.ketoSyncRead.disabled;i++)await new Promise(r=>setTimeout(r,2));assert.equal(els.ketoSyncRead.disabled,false);};
  return {els,map,diary,calls,intervals,settle,events,docEvents,get writes(){return writes},setRows:x=>rows=x,setStatus:x=>resultStatus=x,setNetworkFail:x=>networkFail=x,setPending:x=>pending=x,allow:()=>confirmValue=true,choose(i){const c=els.ketoSyncPreview.children[i].children[0];c.checked=true;c.handlers.change();return c},commit:()=>els.ketoSyncCommit.handlers.click(),manual:()=>els.ketoSyncRead.handlers.click(),forget:()=>els.ketoSyncForget.handlers.click(),enter(v,remember){els.ketoSyncToken.value=v;els.ketoSyncRemember.checked=remember},tick(){time+=30000;return Promise.all([...intervals.values()].map(x=>{assert.equal(x.ms,30000);return x.fn()}))},hide(){document.visibilityState='hidden';docEvents.visibilitychange()},show(){document.visibilityState='visible';docEvents.visibilitychange()}};
}
(async()=>{
  let t=setup();await t.settle();assert.equal(t.calls.length,1);assert.equal(t.intervals.size,0);assert.equal(t.calls[0].opts.headers.Authorization,'Bearer fake-code');assert.equal(t.els.ketoSyncCount.textContent,'1 ny');assert.equal(t.els.ketoSyncCommit.disabled,true);assert.equal(t.writes,0);assert.equal(t.diary.foods.length,1);
  await t.tick();await t.tick();assert.equal(t.calls.length,1);
  const checkbox=t.choose(0);assert.equal(t.els.ketoSyncCommit.disabled,false);
  await t.manual();assert.equal(t.calls.length,2);assert.equal(t.els.ketoSyncPreview.children[0].children[0],checkbox);assert.equal(checkbox.checked,true);
  t.setRows([one,two,one]);await t.manual();assert.equal(t.els.ketoSyncCount.textContent,'2 nye');assert.equal(t.els.ketoSyncPreview.children[0].children[0].checked,true);assert.equal(t.els.ketoSyncPreview.children[1].children[0].checked,false);
  t.commit();assert.equal(t.writes,0);t.allow();t.commit();assert.equal(t.writes,1);assert.equal(t.diary.foods.length,2);assert.equal(t.els.ketoSyncCount.textContent,'1 ny');
  await t.manual();assert.equal(t.els.ketoSyncCount.textContent,'1 ny');assert.equal(t.diary.foods.length,2);
  t.choose(0);t.setRows([one,row(two[0],'Ændret vare')]);await t.manual();assert.equal(t.els.ketoSyncCommit.disabled,true);
  t.hide();const before=t.calls.length;await t.tick();assert.equal(t.calls.length,before);t.show();await t.settle();assert.equal(t.calls.length,before+1);await t.tick();assert.equal(t.calls.length,before+1);
  t.setNetworkFail(true);await t.manual();assert(t.els.ketoSyncCount.hidden);assert(t.els.ketoSyncCommit.disabled);assert.match(t.els.ketoSyncStatus.textContent,/ikke kontrolleres/);t.setNetworkFail(false);await t.manual();assert.equal(t.els.ketoSyncCount.textContent,'1 ny');
  let done;t.setPending(new Promise(r=>done=r));let busy=t.manual();await Promise.resolve();const start=t.calls.length;await t.manual();assert.equal(t.calls.length,start);t.forget();done();await busy;assert.equal(t.map.size,0);assert(t.els.ketoSyncCount.hidden);assert.equal(t.els.ketoSyncPreview.children.length,0);t.hide();t.show();await t.settle();assert.equal(t.calls.length,start);
  t=setup({saved:false});await t.tick();assert.equal(t.calls.length,0);t.enter('manual',false);await t.manual();assert.equal(t.map.size,0);await t.tick();assert.equal(t.calls.length,1);
  t.enter('manual',true);await t.manual();assert.equal(t.map.get(KEY),'manual');await t.tick();assert.equal(t.calls.length,2);
  t.hide();t.show();await t.settle();assert.equal(t.calls.length,3);t.setStatus(401);await t.manual();assert.equal(t.map.size,0);assert(t.els.ketoSyncCount.hidden);assert(!t.els.ketoSyncEntry.hidden);const n=t.calls.length;t.hide();t.show();await t.settle();assert.equal(t.calls.length,n);
  t=setup({storageFail:true});await t.settle();t.setStatus(401);await t.manual();const m=t.calls.length;t.hide();t.show();await t.settle();assert.equal(t.calls.length,m);
  t=setup();await t.settle();let finish;t.setPending(new Promise(r=>finish=r));const active=t.manual();await Promise.resolve();const req=t.calls.at(-1);t.hide();assert(req.opts.signal.aborted);finish();await active;assert(t.els.ketoSyncCount.hidden);assert(t.els.ketoSyncCommit.disabled);
  console.log("PASS startup/resume, no periodic calls, manual refresh and approval, duplicate exclusion, changed entries, network error, forget/401, cancellation, existing diary preserved");
})().catch(err=>{console.error(err);process.exit(1)});
