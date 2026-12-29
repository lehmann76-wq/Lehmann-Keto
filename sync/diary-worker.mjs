const ORIGIN="https://lehmann76-wq.github.io";
const MAX=1400000;
const CORS={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Methods":"GET, PUT, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type","Vary":"Origin"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...CORS,"Content-Type":"application/json","Cache-Control":"no-store"}});
async function auth(request,secret){
  const value=request.headers.get("Authorization");
  if(!/^[a-f0-9]{64}$/.test(secret||"")||!/^Bearer [a-f0-9]{64}$/.test(value||""))return false;
  const e=new TextEncoder(), digest=x=>crypto.subtle.digest("SHA-256",e.encode(x));
  const [a,b]=await Promise.all([digest(value.slice(7)),digest(secret)]);
  // Cloudflare Web Crypto timing-safe comparator, with fixed-length fallback.
  if(crypto.subtle.timingSafeEqual)return crypto.subtle.timingSafeEqual(a,b);
  let d=0;for(let i=0;i<32;i++)d|=new Uint8Array(a)[i]^new Uint8Array(b)[i];return d===0;
}
async function bounded(request){
  if(Number(request.headers.get("Content-Length"))>MAX)throw Error("size");
  const reader=request.body?.getReader();if(!reader)throw Error("body");
  const parts=[];let n=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>MAX){await reader.cancel();throw Error("size")}parts.push(value)}}finally{reader.releaseLock()}
  const bytes=new Uint8Array(n);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length}
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
}
const valid=p=>p&&Object.keys(p).length===3&&p.v===1&&typeof p.iv==="string"&&/^[A-Za-z0-9+/]{16}$/.test(p.iv)&&typeof p.ct==="string"&&p.ct.length>=24&&p.ct.length<=1340000&&p.ct.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(p.ct);
export default {async fetch(request,env){
  const origin=request.headers.get("Origin"),method=request.method;
  if(origin&&origin!==ORIGIN)return json({error:"origin"},403);
  if(new URL(request.url).pathname!=="/v1/diary")return json({error:"not_found"},404);
  if(method==="OPTIONS")return new Response(null,{status:204,headers:CORS});
  if(!await auth(request,env.DIARY_SYNC_AUTH))return json({error:"unauthorized"},401);
  try{
    if(method==="GET"){
      const row=await env.DIARY_DB.prepare("SELECT revision, payload FROM diary_versions ORDER BY revision DESC LIMIT 1").first();
      return json(row?{revision:row.revision,payload:JSON.parse(row.payload)}:{revision:0,payload:null});
    }
    if(method!=="PUT")return json({error:"method"},405);
    if(!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))return json({error:"content_type"},415);
    let b;try{b=await bounded(request)}catch(e){return json({error:"invalid_body"},e.message==="size"?413:400)}
    if(!b||!Number.isSafeInteger(b.base)||b.base<0||b.base>=Number.MAX_SAFE_INTEGER||!valid(b.payload))return json({error:"invalid_payload"},400);
    const rev=b.base+1;
    const r=await env.DIARY_DB.prepare("INSERT INTO diary_versions(revision,payload,created_at) SELECT ?,?,? WHERE ? = (SELECT COALESCE(MAX(revision),0) FROM diary_versions) ON CONFLICT(revision) DO NOTHING").bind(rev,JSON.stringify(b.payload),new Date().toISOString(),b.base).run();
    return r.meta.changes===1?json({revision:rev},201):json({error:"revision_conflict"},409);
  }catch{return json({error:"storage"},503)}
}};
