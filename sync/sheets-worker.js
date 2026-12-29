/* Development worker. Configure KETO_SHEET_ID, GOOGLE_SERVICE_ACCOUNT_JSON
   and KETO_SYNC_TOKEN as bindings. Never commit credential values. */
const APP_ORIGIN = "https://lehmann76-wq.github.io";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
const HEADER = "entry_id,schema_version,local_date,meal,name,amount,unit,basis,kcal_per_basis,protein_g,fat_g,carbs_g,fibre_g,status".split(",");
const encoder = new TextEncoder();
const encode64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
async function authorized(request, token) {
  const actual=request.headers.get("Authorization");
  if(!actual || !token)return false;
  const [a,b]=await Promise.all([actual,"Bearer "+token].map(v=>crypto.subtle.digest("SHA-256",encoder.encode(v))));
  return crypto.subtle.timingSafeEqual(a,b);
}
async function googleToken(env, phase) {
  phase.stage="json_parse";
  const a=JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  phase.stage="service_account_check";
  if(a.type!=="service_account" || typeof a.client_email!=="string" ||
    !a.client_email.endsWith(".iam.gserviceaccount.com") || typeof a.private_key!=="string")throw Error();
  phase.stage="private_key_import";
  const pem=a.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");
  const alg={name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"};
  const key=await crypto.subtle.importKey("pkcs8",Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),alg,false,["sign"]);
  const now=Math.floor(Date.now()/1000), encode=o=>encode64(encoder.encode(JSON.stringify(o)));
  const unsigned=encode({alg:"RS256",typ:"JWT",kid:a.private_key_id})+"."+encode({iss:a.client_email,scope:SCOPE,aud:TOKEN_URL,iat:now,exp:now+300});
  phase.stage="jwt_sign";
  const sig=await crypto.subtle.sign(alg,key,encoder.encode(unsigned));
  phase.stage="google_auth_fetch";
  const r=await fetch(TOKEN_URL,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:unsigned+"."+encode64(sig)}),redirect:"error"});
  if(!r.ok)return {http:r.status};
  phase.stage="google_auth_response";
  const data=await r.json();
  if(typeof data.access_token!=="string")throw Error();
  return {token:data.access_token};
}
export default {
  async fetch(request,env) {
    const path=new URL(request.url).pathname, origin=request.headers.get("Origin");
    const headers={"Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"};
    const json=(body,status=200)=>Response.json(body,{status,headers});
    if(path!=="/status"&&path!=="/v1/inbox")return json({error:"not_found"},404);
    if(origin && origin!==APP_ORIGIN)return json({error:"origin_not_allowed"},403);
    if(origin===APP_ORIGIN)headers["Access-Control-Allow-Origin"]=APP_ORIGIN;
    if(request.method==="OPTIONS"){
      if(origin!==APP_ORIGIN || request.headers.get("Access-Control-Request-Method")!=="GET")return json({error:"forbidden"},403);
      return new Response(null,{status:204,headers:{...headers,"Access-Control-Allow-Methods":"GET","Access-Control-Allow-Headers":"Authorization","Access-Control-Max-Age":"300"}});
    }
    if(request.method!=="GET")return json({error:"method_not_allowed"},405);
    if(!env.KETO_SYNC_TOKEN||!env.GOOGLE_SERVICE_ACCOUNT_JSON||!(/^[\w-]{20,100}$/.test(env.KETO_SHEET_ID||"")))return json({error:"not_configured"},503);
    if(!await authorized(request,env.KETO_SYNC_TOKEN))return json({error:"unauthorized"},401);
    const phase={stage:"start"};
    try {
      const auth=await googleToken(env,phase);
      if(!auth.token)return json({ok:false,stage:"google_auth",google_http:auth.http},502);
      const range=path==="/status"?"Inbox!A1:N2":"Inbox!A:N";
      phase.stage="google_sheets_fetch";
      const r=await fetch("https://sheets.googleapis.com/v4/spreadsheets/"+env.KETO_SHEET_ID+"/values/"+encodeURIComponent(range)+"?valueRenderOption=UNFORMATTED_VALUE",{headers:{Authorization:"Bearer "+auth.token},redirect:"error"});
      if(!r.ok)return json({ok:false,stage:"google_sheets",google_http:r.status},502);
      phase.stage="google_sheets_response";
      const {values=[]}=await r.json();
      const headerOK=HEADER.every((v,i)=>values[0]?.[i]===v);
      if(!headerOK)return json({ok:false,stage:"schema_mismatch"},409);
      if(path==="/status"){
        const testOK=values[1]?.[4]==="TEST – fiktiv vare"&&values[1]?.[13]==="TEST";
        return json({ok:testOK,google_sheets:"connected",header_ok:true,test_row_found:testOK,mode:"read_only_test"},testOK?200:409);
      }
      if(values.length>1001)return json({error:"inbox_limit"},409);
      const rows=values.slice(1).filter(row=>Array.isArray(row)&&row[13]==="APPROVED");
      return json({schema_version:1,rows});
    } catch {return json({ok:false,stage:phase.stage},502);}
  }
};
