import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {generateKeyPairSync,timingSafeEqual,verify} from "node:crypto";
import "./inbox.js";
const I=globalThis.KetoInbox;
const id="a1234567-1234-4123-8123-123456789abc";
const row=[id,1,"2026-12-29","Frokost","Fiktiv test",50,"g","100g",150,10,10,4,0,"APPROVED"];
const diary={foods:[{name:"existing"}],training:[{type:"test"}],weights:[{v:1}],other:42};
const today="2026-12-29", clone=()=>structuredClone(row);
let data=await I.prepare([row,row],diary,today);
assert.equal(data.entries.length,1);
assert.deepEqual(data.entries[0].food,{day:today,meal:"Frokost",name:"Fiktiv test",amount:50,unit:"g",display:"50 g",k:75,p:5,f:5,c:2,fi:0});
assert.equal(I.apply(diary,data.entries),1);
assert.equal(I.apply(diary,data.entries),0);
assert.equal(diary.foods.length,2);
assert.deepEqual(diary.training,[{type:"test"}]);assert.equal(diary.other,42);
data=await I.prepare([row],diary,today);assert.equal(data.entries.length,0);assert.equal(data.already,1);
let conflicting=clone();conflicting[5]=80;
assert.equal((await I.prepare([conflicting],diary,today)).conflicts,1);
assert.equal((await I.prepare([row,conflicting],{foods:[]},today)).entries.length,0);
for(const [index,value] of [[2,"2026-02-31"],[2,"2026-12-30"],[5,0],[6,"stk"],[7,"100ml"],[8,null],[9,""],[13,"TEST"],[13,"REVIEW"]]){
 let bad=clone();bad[index]=value;
 assert.equal((await I.prepare([bad],{foods:[]},today)).entries.length,0);
}
diary.foods.pop();
assert.equal((await I.prepare([row],diary,today)).entries.length,0);
const restore=I.reconcileRestore(diary,{foods:[]});assert.equal((await I.prepare([row],restore,today)).entries.length,0);
assert.throws(()=>I.ledger({ketoSyncLedger:[[id,"invalid"]]}));
console.log("PASS import: duplicate, conflict, scale, invalid values, test exclusion, deletion, restore, preservation");

crypto.subtle.timingSafeEqual=(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b));
const source=await fs.readFile(new URL("./sheets-worker.js",import.meta.url),"utf8");
const worker=(await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"))).default;
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const env={KETO_SHEET_ID:"fake_spreadsheet_id_for_tests",KETO_SYNC_TOKEN:"fictional-token",GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({type:"service_account",client_email:"test@fake.iam.gserviceaccount.com",private_key:privateKey.export({type:"pkcs8",format:"pem"}),private_key_id:"mock"})};
const origin="https://lehmann76-wq.github.io";
let calls=0;
globalThis.fetch=async (url, opts)=>{
 calls++;
 if(url==="https://oauth2.googleapis.com/token"){
  const [h,p,s]=opts.body.get("assertion").split(".");
  assert(verify("RSA-SHA256",Buffer.from(h+"."+p),publicKey,Buffer.from(s,"base64url")));
  assert.equal(JSON.parse(Buffer.from(p,"base64url")).scope,"https://www.googleapis.com/auth/spreadsheets.readonly");
  return Response.json({access_token:"test-only"});
 }
 assert.equal(opts.headers.Authorization,"Bearer test-only");
 const header="entry_id,schema_version,local_date,meal,name,amount,unit,basis,kcal_per_basis,protein_g,fat_g,carbs_g,fibre_g,status".split(",");
 let test=clone();test[4]="TEST – fiktiv vare";test[13]="TEST";
 return Response.json({values:[header,test,row]});
};
const make=(token,originValue=origin,method="GET")=>new Request("https://example.test/v1/inbox",{method,headers:{...(token?{Authorization:"Bearer "+token}:{}),Origin:originValue,...(method==="OPTIONS"?{"Access-Control-Request-Method":"GET","Access-Control-Request-Headers":"authorization"}:{})}});
assert.equal((await worker.fetch(make(),env)).status,401);
assert.equal((await worker.fetch(make("fictional-token","https://example.invalid"),env)).status,403);
assert.equal((await worker.fetch(make("fictional-token",origin,"POST"),env)).status,405);
assert.equal((await worker.fetch(make(null,origin,"OPTIONS"),env)).status,204);
assert.equal(calls,0);
const res=await worker.fetch(make("fictional-token"),env);
assert.equal(res.status,200);assert.equal(res.headers.get("Access-Control-Allow-Origin"),origin);assert.equal(res.headers.get("Cache-Control"),"no-store");assert.deepEqual((await res.json()).rows,[row]);
console.log("PASS worker: authentication, exact origin, OPTIONS, method, RSA, read-only scope, TEST filtering");
