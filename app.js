const APP_VERSION='3.5.14';
const KEY='lehmanns-keto-v1';
const defaults={foods:[],training:[],weights:[],saved:[{name:'Æg',unit:'stk',uw:60,k:143,p:12.6,f:9.5,c:.7,fi:0,source:'standard'},{name:'Hytteost 4,5 %',unit:'g',uw:1,k:98,p:11.5,f:4.5,c:2.8,fi:0,source:'label'},{name:'Kramer’s chokolade',unit:'portion',uw:30,k:394,p:72,f:7.6,c:6.7,fi:3.7,source:'label'},{name:'Arla mozzarella',unit:'g',uw:1,k:260,p:27,f:15,c:3.2,fi:0,source:'standard'},{name:'Flæskesvær',unit:'pose',uw:50,k:643,p:46,f:51,c:0,fi:0,source:'label'}],recent:[],preferred:{}};
let S;try{S=JSON.parse(localStorage.getItem(KEY))||structuredClone(defaults)}catch{S=structuredClone(defaults)};S.saved??=structuredClone(defaults.saved);S.foods??=[];S.training??=[];S.weights??=[];S.recent??=[];S.preferred??={};
const COMMON_FOODS=[
 {keys:['piskefløde','fløde 38','fløde'],name:'Piskefløde 38 %',k:362,p:2.1,f:38,c:3.0,fi:0,source:'standard'},
 {keys:['hvidkål','kål'],name:'Hvidkål',k:25,p:1.3,f:.1,c:4.7,fi:2.5,source:'standard'},
 {keys:['spinat'],name:'Spinat',k:23,p:2.9,f:.4,c:1.4,fi:2.2,source:'standard'},
 {keys:['broccoli'],name:'Broccoli',k:34,p:2.8,f:.4,c:4.0,fi:2.6,source:'standard'},
 {keys:['blomkål'],name:'Blomkål',k:25,p:1.9,f:.3,c:3.0,fi:2.0,source:'standard'},
 {keys:['avocado','avokado'],name:'Avocado',k:160,p:2,f:14.7,c:1.8,fi:6.7,source:'standard'},
 {keys:['mandler','mandel'],name:'Mandler',k:579,p:21.2,f:49.9,c:9.1,fi:12.5,source:'standard'},
 {keys:['bacon'],name:'Bacon',k:267,p:15,f:23,c:0,fi:0,source:'standard'}
];
const $=id=>document.getElementById(id),fmt=n=>Number((Number(n)||0).toFixed(1)).toLocaleString('da-DK'),num=id=>{const n=Number($(id).value);return Number.isFinite(n)?Math.max(0,n):0},save=()=>localStorage.setItem(KEY,JSON.stringify(S));
$('date').textContent=new Intl.DateTimeFormat('da-DK',{weekday:'long',day:'numeric',month:'long'}).format(new Date());
function go(id){document.querySelectorAll('.panel').forEach(x=>x.classList.toggle('on',x.id===id));document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('on',x.dataset.tab===id));if(id==='food')setTimeout(()=>$('smartinput').focus(),80)}document.querySelectorAll('[data-tab]').forEach(x=>x.addEventListener('click',()=>go(x.dataset.tab)));document.querySelectorAll('[data-go]').forEach(x=>x.addEventListener('click',()=>go(x.dataset.go)));
function totals(){return S.foods.reduce((a,x)=>({k:a.k+x.k,p:a.p+x.p,f:a.f+x.f,c:a.c+x.c,fi:a.fi+x.fi}),{k:0,p:0,f:0,c:0,fi:0})}
// Older diary entries keep the amount only in the localized display string.
function portionOf(entry){
  if(Number.isFinite(entry.amount) && entry.amount>0 && entry.unit)
    return {amount:entry.amount,unit:entry.unit};
  const match=String(entry.display||'').trim().match(/^(\d+(?:\.\d{3})*(?:,\d+)?)\s*(g|ml|stk\.?|portion|pose)$/i);
  if(!match) return null;
  const amount=Number(match[1].replace(/\./g,'').replace(',','.'));
  return amount>0 ? {amount,unit:match[2]} : null;
}
function addEditButton(container,entry){
  const portion=portionOf(entry);
  if(!portion) return;
  const button=document.createElement('button');
  button.type='button';
  button.className='editAmount';
  button.textContent='Ret mængde';
  button.setAttribute('aria-label','Ret mængde for '+entry.name+' · '+entry.display);
  button.onclick=()=>{
    const dialog=$('editDialog'), input=$('editQuantity'), form=$('editForm');
    $('editTitle').textContent=entry.name;
    $('editOriginal').textContent=entry.meal+' · Registreret: '+entry.display;
    $('editLabel').textContent='Ny samlet mængde ('+portion.unit+')';
    input.value=portion.amount;
    const current=localStorage.getItem(KEY);
    function preview(){
      const amount=input.valueAsNumber;
      const out=$('editPreview');
      $('editSave').disabled=true;
      if(!input.validity.valid || !(amount>0)){
        out.textContent='Angiv en mængde større end nul.';
        return;
      }
      const updated={...entry,amount,unit:portion.unit,display:fmt(amount)+' '+portion.unit};
      for(const field of ['k','c','p','f','fi']){
        updated[field]=(entry[field]??0)*(amount/portion.amount);
        if(!Number.isFinite(updated[field])) {out.textContent='Kontrollér mængden.';return;}
      }
      const val=n=>n.toLocaleString('da-DK',{maximumFractionDigits:3});
      out.textContent=val(updated.k)+' kcal · '+val(updated.c)+' g kulhydrat\n'+val(updated.p)+' g protein · '+val(updated.f)+' g fedt · '+val(updated.fi)+' g fibre';
      $('editSave').disabled=false;
      return updated;
    }
    input.oninput=preview;
    form.onsubmit=e=>{
      e.preventDefault();
      const updated=preview();
      if(!updated) return;
      const i=S.foods.indexOf(entry);
      if(i<0 || localStorage.getItem(KEY)!==current){
        $('editPreview').textContent='Dagbogen er ændret. Genindlæs appen og prøv igen.';
        return;
      }
      S.foods[i]=updated;
      try { save(); } catch {
        S.foods[i]=entry;
        $('editPreview').textContent='Kunne ikke gemme. Den oprindelige mængde er bevaret.';
        return;
      }
      dialog.close();
      renderDay();
    };
    $('editCancel').onclick=()=>dialog.close();
    preview();
    dialog.showModal();
    input.focus();
    input.select();
  };
  container.append(button);
}
function renderDay(){const t=totals();$('kcal').textContent=fmt(t.k);$('protein').textContent=fmt(t.p);$('fat').textContent=fmt(t.f);$('carb').textContent=fmt(t.c);$('fiber').textContent=fmt(t.fi);$('carbtext').textContent=fmt(t.c)+' / 25 g';$('bar').style.width=Math.min(100,t.c/30*100)+'%';let m='God plads.',s='Keto ✓',cl='good';if(t.c>=30){m='Over din faste grænse på 30 g.';s='Over 30 g';cl='bad'}else if(t.c>=25){m='Over 25 g, men stadig under loftet.';s='Pas på';cl='warn'}else if(t.c>=20){m='Du nærmer dig 25 g.';s='Nær mål';cl='warn'}$('carbmsg').textContent=m;$('status').textContent=s;$('status').className=cl;const l=$('daylist');l.innerHTML='';const rows=[...S.foods.map((x,i)=>({kind:'foods',i,title:x.name,meta:`${x.meal} · ${x.display} · ${fmt(x.k)} kcal · K ${fmt(x.c)} g`})),...S.training.map((x,i)=>({kind:'training',i,title:'🏋️ '+x.type,meta:`${fmt(x.min)} min · ${fmt(x.kcal)} aktive kcal`}))];if(!rows.length){l.innerHTML='<span class="sub">Intet registreret.</span>';return}rows.forEach(x=>{const d=document.createElement('div');d.className='item';const a=document.createElement('div');a.innerHTML='<b></b><small></small>';a.querySelector('b').textContent=x.title;a.querySelector('small').textContent=x.meta;const b=document.createElement('button');b.className='delete';b.textContent='×';b.addEventListener('click',()=>{
  if(x.kind==='foods'&&!confirm('Er du sikker på, at du vil slette denne madregistrering?\n'+x.title+' · '+x.meta))return;
  S[x.kind].splice(x.i,1);save();render()});if(x.kind==='foods')addEditButton(a,S.foods[x.i]);b.setAttribute('aria-label','Slet '+x.title);d.append(a,b);l.append(d)})}
function renderQuick(){const q=$('quickfoods');q.innerHTML='';S.saved.slice(0,6).forEach(x=>{const b=document.createElement('button');b.className='quick';b.innerHTML='<b></b><small></small>';b.querySelector('b').textContent=x.name;b.querySelector('small').textContent=x.unit==='g'?'angiv gram':'pr. '+x.unit;b.addEventListener('click',()=>load(x));q.append(b)});const c=$('recentchips');c.innerHTML='';const names=[...new Set(S.recent.map(x=>x.name))].slice(0,6);if(!names.length)names.push('Æg','Piskefløde 38 %','Hytteost 4,5 %');names.forEach(n=>{const x=S.recent.find(y=>y.name===n)||S.saved.find(y=>y.name===n)||COMMON_FOODS.find(y=>y.name===n);if(!x)return;const b=document.createElement('button');b.className='chip';b.textContent=n;b.addEventListener('click',()=>{selectProduct(x);$('smartinput').value=n});c.append(b)})}
function load(x){reviewedFood=null;$('fname').value=x.name;$('unit').value=x.unit||'g';$('uweight').value=x.uw||1;$('nk').value=x.k;$('np').value=x.p;$('nf').value=x.f;$('nc').value=x.c;$('nfi').value=x.fi||0;$('amount').value=1;$('foodtitle').textContent=x.name;unitUI();$('foodmsg').textContent='Klar — vælg mængde og tryk Tilføj.';$('foodform').scrollIntoView({behavior:'smooth'})}
function foodPortion(){
  const amount=num('amount'), unit=$('unit').value;
  const scale=amount*(['g','ml'].includes(unit)?1:num('uweight'))/100;
  return {amount,unit,display:fmt(amount)+' '+unit,k:num('nk')*scale,p:num('np')*scale,
    f:num('nf')*scale,c:num('nc')*scale,fi:num('nfi')*scale};
}
function showFoodPortion(){
  const portion=foodPortion();
  const base=$('unit').value==='ml'?'ml':'g';
  $('details').textContent='Rediger tal pr. 100 '+base;
  $('basisLabel').textContent='Næringsindhold pr. 100 '+base;
  $('portionTitle').textContent='Din portion · '+portion.display;
  $('foodPortion').hidden=!num('amount') || ![...$('foodform').querySelectorAll('input[type=number]')].every(el=>el.validity.valid);
  for(const key of ['k','c','p','f','fi']){
    const value=portion[key].toLocaleString('da-DK',{maximumFractionDigits:3});
    $('total-'+key).textContent=$('n'+key).value===''?'—':value+(key==='k'?' kcal':' g');
  }
}
$('foodform').addEventListener('input',showFoodPortion);
$('foodform').addEventListener('change',showFoodPortion);
function unitUI(){showFoodPortion();$('uwrap').classList.toggle('hidden',['g','ml'].includes($('unit').value))}$('unit').addEventListener('change',unitUI);$('details').addEventListener('click',()=>$('nutrition').classList.toggle('show'));$('newfood').addEventListener('click',()=>{reviewedFood=null;$('foodform').reset();$('amount').value=1;$('foodtitle').textContent='Ny fødevare';$('nutrition').classList.add('show');unitUI();$('fname').focus()});$('camera').addEventListener('click',()=>$('cameraFile').click());
function showUndo(){/* fjernet i v3.4 */}
let reviewedFood=null;
function rememberPhoto(){
  if(!reviewedFood) return;
  const item=reviewedFood;
  reviewedFood=null;
  if(item.name!==$('fname').value.trim() || item.unit!==$('unit').value ||
     ['k','c','p','f','fi'].some(key=>item[key]!==$('n'+key).valueAsNumber)) return;
  S.photoFoods=[item,...(S.photoFoods||[]).filter(x=>x.name.toLowerCase()!==item.name.toLowerCase() || x.unit!==item.unit)];
  renderPhotos();
}
function renderPhotos(){
  const box=$('approvedList');
  box.replaceChildren();
  $('approvedPhotos').hidden=!S.photoFoods?.length;
  for(const item of S.photoFoods||[]){
    const button=document.createElement('button');
    button.type='button';
    button.className='chip';
    button.textContent=item.name+' · '+item.unit;
    button.onclick=()=>{
      load(item);
      $('amount').value='';
      $('nutrition').classList.remove('show');
      showFoodPortion();
      $('amount').focus();
    };
    box.append(button);
  }
}
renderPhotos();
function addRecent(x){S.recent=S.recent.filter(y=>y.name!==x.name);S.recent.unshift({...x});S.recent=S.recent.slice(0,20)}
$('foodform').addEventListener('submit',e=>{e.preventDefault();const name=$('fname').value.trim(),a=num('amount'),u=$('unit').value;if(!name||!a)return;const obj={name,meal:$('meal').value,...foodPortion()};S.foods.push(obj);rememberPhoto();if($('favorite').checked&&!S.saved.some(x=>x.name.toLowerCase()===name.toLowerCase()))S.saved.push({name,unit:u,uw:['g','ml'].includes(u)?1:num('uweight'),k:num('nk'),p:num('np'),f:num('nf'),c:num('nc'),fi:num('nfi')});addRecent({name,unit:u,uw:['g','ml'].includes(u)?1:num('uweight'),k:num('nk'),p:num('np'),f:num('nf'),c:num('nc'),fi:num('nfi')});save();render();go('today')});
$('trainform').addEventListener('submit',e=>{e.preventDefault();S.training.push({type:$('ttype').value,min:num('tmin'),kcal:num('tkcal'),sets:num('tsets'),vol:num('tvol')});
  save();
  if($('ttype').value==='LOOP'){
    for(const id of ['tmin','tkcal','tsets','tvol']) $(id).value='';
  }
  render();go('today')});const dlabel=()=>new Intl.DateTimeFormat('da-DK',{day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date());$('weightform').addEventListener('submit',e=>{e.preventDefault();const v=Number($('wval').value);if(!Number.isFinite(v)||v<40||v>200){$('wmsg').textContent='Indtast en gyldig vægt.';return}S.weights.unshift({date:dlabel(),v});$('wval').value='';save();renderWeights()});$('noweight').addEventListener('click',()=>{S.weights.unshift({date:dlabel(),none:true});$('wmsg').textContent='Ingen vægt registreret.';save();renderWeights()});
function editWeight(entry){
  const dialog=$('weightEditDialog'), input=$('weightValue'), error=$('weightError');
  const current=localStorage.getItem(KEY);
  $('weightOriginal').textContent=entry.date+' · Registreret: '+fmt(entry.v)+' kg';
  input.value=entry.v;
  error.textContent='';
  $('weightCancel').onclick=()=>dialog.close();
  $('weightEditForm').onsubmit=e=>{
    e.preventDefault();
    if(!input.reportValidity())return;
    if(!S.weights.includes(entry)||localStorage.getItem(KEY)!==current){
      error.textContent='Dagbogen er ændret. Genindlæs appen og prøv igen.';
      return;
    }
    const original=entry.v;
    entry.v=input.valueAsNumber;
    try{save()}catch{
      entry.v=original;
      error.textContent='Kunne ikke gemme. Den oprindelige vægt er bevaret.';
      return;
    }
    dialog.close();
    $('wmsg').textContent='';
    renderWeights();
  };
  dialog.showModal();
  input.focus();
  input.select();
}
function renderWeights(){const l=$('weightlist');l.innerHTML='';if(!S.weights.length){l.innerHTML='<span class="sub">Ingen kontrolvejninger endnu.</span>';return}S.weights.forEach((x,i)=>{const d=document.createElement('div');d.className='item';d.textContent=x.none?`${x.date} · Ingen vægt`:`${x.date} · ${fmt(x.v)} kg · ${x.v>=69&&x.v<=71?'🟢 I målzonen':x.v>71?'🟡 Over målzonen':'🟡 Under målzonen'}`;const label=d.textContent;
  if(!x.none){
    const info=document.createElement('div'), edit=document.createElement('button');
    info.textContent=label;
    edit.type='button';
    edit.className='editAmount';
    edit.textContent='Ret vægt';
    edit.setAttribute('aria-label','Ret vægt for '+label);
    edit.onclick=()=>editWeight(x);
    info.append(edit);
    d.replaceChildren(info);
  }
  const b=document.createElement('button');
  b.type='button';
  b.className='delete';
  b.textContent='×';
  b.setAttribute('aria-label','Slet '+label);
  b.addEventListener('click',()=>{
    if(!confirm('Er du sikker på, at du vil slette denne registrering?\n'+label))return;
    S.weights.splice(i,1);
    save();
    $('wmsg').textContent='';
    renderWeights();
  });
  d.append(b);
  l.append(d)})}function render(){renderDay();renderQuick();renderWeights()}unitUI();render();if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js?v=3514',{updateViaCache:'none'});


let searchTimer=null,currentResults=[],searchSeq=0;
function diag(msg,kind='ok'){const e=$('searchdiag');if(!e)return;e.classList.remove('hidden');e.textContent=(kind==='err'?'🔴 ':'🟢 ')+msg;}
function normalize(s){return (s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim()}
function parseSmartFood(raw){let s=raw.trim().replace(',','.');let m=s.match(/^(?:(\d+(?:\.\d+)?)\s*(g|gram|ml|stk|styk|portion|pose|dl)\s+)?(.+)$/i);if(!m)return null;let amount=m[1]?Number(m[1]):num('smartamount'),unit=(m[2]||$('smartunit').value||'g').toLowerCase(),query=m[3].trim();if(unit==='gram')unit='g';if(unit==='styk')unit='stk';if(unit==='dl'){amount*=100;unit='ml'}return{amount,unit,query,explicitUnit:!!m[2]}}
function productObj(p){const n=p.nutriments||{};return{name:[p.product_name,p.brands].filter(Boolean).join(' · ')||'Ukendt vare',k:Number(n['energy-kcal_100g'])||0,p:Number(n.proteins_100g)||0,f:Number(n.fat_100g)||0,c:Number(n.carbohydrates_100g)||0,fi:Number(n.fiber_100g)||0,source:'off'}}
function localMatches(q){const z=normalize(q);const all=[...(S.photoFoods||[]),...S.saved,...S.recent,...COMMON_FOODS];const seen=new Set();return all.filter(x=>{const hit=normalize(x.name).includes(z)||(x.keys||[]).some(k=>normalize(k).includes(z)||z.includes(normalize(k)));if(!hit||seen.has(x.name))return false;seen.add(x.name);return true}).slice(0,6)}
function showSuggestions(items){const box=$('suggestions');box.innerHTML='';currentResults=items;if(!items.length){box.classList.add('hidden');return}items.forEach(x=>{const b=document.createElement('button');b.type='button';b.className='suggestion';b.innerHTML='<b></b><small></small>';b.querySelector('b').textContent=x.name;b.querySelector('small').textContent=(x.source==='off'?'🔵 Database':x.source==='label'?'🟢 Deklaration':'⭐ Kendt vare')+` · ${fmt(x.k)} kcal/100 g`;b.addEventListener('click',()=>{selectProduct(x);box.classList.add('hidden')});box.append(b)});box.classList.remove('hidden')}
function selectProduct(x){reviewedFood=null;const parsed=parseSmartFood($('smartinput').value)||{amount:num('smartamount'),unit:$('smartunit').value,query:x.name};if((S.photoFoods||[]).includes(x)&&!parsed.explicitUnit)parsed.unit=x.unit;$('smartinput').value=x.name;$('smartamount').value=parsed.amount||20;$('smartunit').value=parsed.unit||'g';$('fname').value=x.name;$('amount').value=parsed.amount||20;$('unit').value=parsed.unit||'g';$('uweight').value=x.uw||1;$('nk').value=x.k;$('np').value=x.p;$('nf').value=x.f;$('nc').value=x.c;$('nfi').value=x.fi||0;$('foodtitle').textContent=x.name;$('nutrition').classList.remove('show');unitUI();$('smartmsg').textContent=(x.source==='off'?'🔵 Database':'⭐ Kendt vare')+' · valgt. Tryk Tilføj nedenfor.';S.preferred[normalize(parsed.query)]=x.name;save();$('foodform').scrollIntoView({behavior:'smooth',block:'center'})}
const SEARCH_CACHE_KEY='lehmanns-keto-search-cache-v1';
let searchCache={};try{searchCache=JSON.parse(localStorage.getItem(SEARCH_CACHE_KEY))||{}}catch{searchCache={}}
function cacheGet(q){const x=searchCache[normalize(q)];return x&&Date.now()-x.t<1000*60*60*24*14?x.items:null}
function cachePut(q,items){searchCache[normalize(q)]={t:Date.now(),items:items.slice(0,20)};try{localStorage.setItem(SEARCH_CACHE_KEY,JSON.stringify(searchCache))}catch{}}
function relevance(x,q){const nq=normalize(q),n=normalize(x.name),brand=n.includes(' · ')?n.split(' · ').slice(1).join(' '):n;let score=0;if(n===nq)score+=100;if(n.startsWith(nq))score+=70;if(brand.startsWith(nq))score+=65;if(n.includes(nq))score+=45;for(const w of nq.split(/\s+/).filter(Boolean))if(n.includes(w))score+=12;if(/energy|drink|coffee|latte|beer|brau/.test(n)&&/hellmann|mayo|mayonnaise/.test(nq))score-=80;if(S.recent.some(r=>r.name===x.name))score+=20;if(S.preferred[nq]===x.name)score+=100;return score}
async function fetchOFF(q,attempt=0){
 const url='https://world.openfoodfacts.org/cgi/search.pl?search_simple=1&action=process&json=1&page_size=20&search_terms='+encodeURIComponent(q);
 const res=await fetch(url,{method:'GET',mode:'cors',cache:'no-store',headers:{'Accept':'application/json'}});
 if((res.status===429||res.status===502||res.status===503||res.status===504)&&attempt<2){await new Promise(r=>setTimeout(r,700*(attempt+1)));return fetchOFF(q,attempt+1)}
 if(!res.ok)throw new Error('HTTP '+res.status);
 return res.json();
}
async function onlineSearch(q){
 const cached=cacheGet(q);if(cached){diag('Cache · '+cached.length+' produkter');return cached}
 diag('Søger i produktdatabasen…');
 const data=await fetchOFF(q);
 const products=(data.products||[]).filter(p=>p.product_name&&p.nutriments&&Number(p.nutriments['energy-kcal_100g'])>0).map(productObj);
 products.sort((a,b)=>relevance(b,q)-relevance(a,q));cachePut(q,products);diag('Database · '+products.length+' produkter fundet');return products;
}
async function searchProducts(q,{manual=false}={}){const seq=++searchSeq;const local=localMatches(q).sort((a,b)=>relevance(b,q)-relevance(a,q));showSuggestions(local);if(local.some(x=>(S.photoFoods||[]).includes(x)))return local;if(q.trim().length<3)return local;if(manual||!local.length)$('smartmsg').textContent='🔎 Søger online efter “'+q+'”…';try{let online=await onlineSearch(q);if(seq!==searchSeq)return[];online.sort((a,b)=>relevance(b,q)-relevance(a,q));const names=new Set(local.map(x=>normalize(x.name)));const combined=[...local,...online.filter(x=>!names.has(normalize(x.name)))].sort((a,b)=>relevance(b,q)-relevance(a,q)).slice(0,8);showSuggestions(combined);$('smartmsg').textContent=combined.length?(combined.length===1?'1 forslag fundet.':'Vælg den rigtige variant på listen.'):'Ingen varer fundet. Prøv flere bogstaver eller et andet navn.';return combined}catch(err){if(seq!==searchSeq)return[];const cached=cacheGet(q)||[];const fallback=[...local,...cached].slice(0,8);showSuggestions(fallback);$('smartmsg').textContent=fallback.length?'Online opslag er midlertidigt optaget — viser gemte/lokale forslag.':'Produktdatabasen er midlertidigt optaget. Prøv igen om lidt eller opret varen manuelt.';diag('Online database midlertidigt utilgængelig','err');return fallback}}
diag('JavaScript aktiv · søgning klar');
$('smartinput').addEventListener('input',e=>{clearTimeout(searchTimer);const q=parseSmartFood(e.target.value)?.query||e.target.value.trim();if(q.length<2){showSuggestions([]);$('smartmsg').textContent='';return}const local=localMatches(q);showSuggestions(local);if(q.length<3)return;$('smartmsg').textContent=local.length?'Lokale forslag vises · søger online…':'Søger online…';searchTimer=setTimeout(()=>searchProducts(q),1200)});
async function lookupSmart(){clearTimeout(searchTimer);const parsed=parseSmartFood($('smartinput').value);if(!parsed||parsed.query.length<2){$('smartmsg').textContent='Skriv mindst et par bogstaver, fx hell eller pisk.';return}$('smartamount').value=parsed.amount||num('smartamount');$('smartunit').value=parsed.unit||$('smartunit').value;const results=await searchProducts(parsed.query,{manual:true});if(results.length===1&&results[0].source!=='off')selectProduct(results[0])}
$('smartfind').addEventListener('click',lookupSmart);$('smartinput').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();lookupSmart()}});
if(new Date().getDay()===2 && !S.weights.some(w=>w.date===dlabel())){$('wmsg').textContent='📌 Det er tirsdag — husk kontrolvejning i dag.'}

// Photo readings stay separate from the diary until the normal form is submitted.
(() => {
  const dialog = $('scan'), review = $('review'), status = $('scanStatus');
  const fields = {k:'Energi (kcal)',p:'Protein (g)',f:'Fedt (g)',c:'Kulhydrat (g)',fi:'Fibre (g)'};
  function updatePortion() {
    const unit = $('runit').value;
    if(!unit){$('amountLabel').textContent='Mængde';$('portionInfo').textContent='Vælg 100 g eller 100 ml som på etiketten.';return;}
    $('amountLabel').textContent = 'Mængde (' + unit + ')';
    const amount = $('ramount').valueAsNumber;
    const valid = $('ramount').validity.valid;
    const totals = ['k','c'].flatMap(key => {
      const field = $('r'+key);
      if (!field.validity.valid) return [];
      const value = (amount * field.valueAsNumber / 100).toLocaleString('da-DK',{maximumFractionDigits:3});
      return [value + (key==='k'?' kcal':' g kulhydrat')];
    });
    $('portionInfo').textContent = valid && totals.length
      ? 'Din portion på ' + fmt(amount) + ' ' + unit + ' giver ' + totals.join(' og ') + '.'
      : 'Angiv det, du har spist eller drukket. Tallene nedenfor er pr. 100 ' + unit + '.';
  }
  review.addEventListener('input',updatePortion);
  $('runit').addEventListener('change',updatePortion);
  let url, active;
  for (const [key,label] of Object.entries(fields)) {
    const row = document.createElement('label');
    row.textContent = label;
    const input = document.createElement('input');
    Object.assign(input,{id:'r'+key,type:'number',min:'0',max:key==='k'?'1000':'100',step:'any',required:true});
    row.append(input);
    $('values').append(row);
  }
  function verifyEnergy(){
    const values=['k','c','p','f','fi'].map(key=>$('r'+key).valueAsNumber);
    const [k,c,p,f,fi]=values;
    const estimate=4*(c+p)+9*f+2*fi;
    const warn=values.every(Number.isFinite) && Math.abs(estimate-k)>Math.max(3,k*0.2);
    $('energyAlert').hidden=!warn;
    $('energyConfirm').required=warn;
    if(warn) $('energyText').textContent='Tjek tallene pr. 100 '+$('runit').value+'. Du har angivet '+fmt(k)+' kcal. Næringsstofferne svarer til ca. '+fmt(estimate)+' kcal. Tjek især kulhydrat, protein og salt.';
    for(const input of review.querySelectorAll('.uncertain input')){
      input.closest('label').classList.toggle('resolved',input.value!=='' && input.validity.valid);
    }
  }
  review.addEventListener('input',e=>{
    if(!['energyConfirm','ramount','rname','rememberPhoto'].includes(e.target.id)) $('energyConfirm').checked=false;
    verifyEnergy();
  });
  function markField(key,field,conflicts){
    const row=field.closest('label');
    row.querySelector('small')?.remove();
    row.classList.remove('uncertain','resolved');
    if(field.value!=='') return;
    row.classList.add('uncertain');
    const info=document.createElement('small');
    const pair=conflicts?.[key];
    const show=v=>v==null || v===''?'ikke læst':typeof v==='number'?v.toLocaleString('da-DK',{maximumFractionDigits:4}):v;
    info.textContent=pair?'Tjek etiketten. Første forslag: '+show(pair[0])+'. Andet forslag: '+show(pair[1])+'.':'Ikke aflæst. Udfyld fra etiketten.';
    row.append(info);
  }
  function stop() {
    active?.abort();
    active = null;
    $('readPhoto').disabled = false;
  }
  // Opt in only. Keep the credential separate from food and search data.
  const tokenKey='lehmann-keto.scan-token.v1';
  const access=$('access'), remember=$('rememberToken'), note=$('tokenNote');
  function storedToken(){
    try { return localStorage.getItem(tokenKey)||''; } catch { return ''; }
  }
  function tokenUI(){
    const saved=!!storedToken();
    remember.checked=saved;
    $('tokenEntry').hidden=saved;
    note.textContent=saved?'':'Kun på din egen enhed. Token gemmes efter godkendt adgang i browserens lokale lager.';
  }
  function forgetToken(){
    stop();
    access.value='';
    try { localStorage.removeItem(tokenKey); } catch {
      note.textContent='Kunne ikke slette token. Tjek browserens indstillinger.';
      return;
    }
    tokenUI();
    status.textContent='Token fjernet.';
  }
  $('forget').onclick=forgetToken;
  remember.onchange=()=>{
    if(!remember.checked && storedToken()) forgetToken();
  };
  window.addEventListener('pagehide',()=>{stop(); access.value='';});
  window.addEventListener('pageshow',tokenUI);
  window.addEventListener('storage',event=>{
    if(event.key===tokenKey || event.key===null){stop();access.value='';tokenUI();}
  });
  tokenUI();
  $('cancelScan').onclick = () => dialog.close();
  dialog.onclose = () => {
    stop();
    URL.revokeObjectURL(url);
    $('photo').removeAttribute('src');
    review.reset();
    review.hidden = true;
    status.textContent = '';
  };
  $('cameraFile').onchange = e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    url = URL.createObjectURL(file);
    $('photo').src = url;
    dialog.showModal();
  };
  async function jpeg() {
    const img = $('photo');
    await img.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));
    canvas.width = Math.round(img.naturalWidth*scale);
    canvas.height = Math.round(img.naturalHeight*scale);
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
    return new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.84));
  }
  $('readPhoto').onclick = async () => {
    const token = storedToken() || access.value.trim();
    if (!token) {status.textContent='Indtast token først.';return;}
    const task = active = new AbortController();
    const timer = setTimeout(()=>task.abort(),45000);
    $('readPhoto').disabled = true;
    review.hidden = true;
    status.classList.remove('attention');
    status.textContent = 'Aflæser fotoet to gange og sammenligner…';
    try {
      const body = await jpeg();
      task.signal.throwIfAborted();
      if (!body || body.size>1500000) {status.textContent='Tag et mindre foto.';return;}
      const res = await fetch('https://lehmann-keto-api.lehmann76.workers.dev/scan',{
        method:'POST',headers:{Accept:'application/vnd.lehmann.review+json',Authorization:'Bearer '+token,'Content-Type':'image/jpeg'},
        body,signal:task.signal,credentials:'omit',redirect:'error',cache:'no-store'
      });
      if (active!==task) return;
      if(res.status===401){
        forgetToken();
        status.textContent='Token blev afvist. Indtast det igen.';
        return;
      }
      if((res.ok || res.status===422 || res.status===502) && remember.checked && !storedToken() && access.value.trim()===token){
        try {
          localStorage.setItem(tokenKey,token);
          access.value='';
          tokenUI();
        } catch {
          remember.checked=false;
          note.textContent='Kunne ikke gemme token. Det bruges kun, mens appen er åben.';
        }
      }
      const manual=res.status===422 || res.status===502;
      if(!res.ok && !manual){status.textContent='Aflæsning mislykkedes ('+res.status+').';return;}
      const data=await res.json().catch(()=>({}));
      if(active!==task) return;
      if(!manual && !['g','ml'].includes(data.unit)) throw Error();
      if(manual) data.unit='';
      $('rname').value = data.name || '';
      $('runit').value = data.unit;
      for (const key of Object.keys(fields))
        $('r'+key).value = Number.isFinite(data[key]) ? data[key] : '';
      $('energyConfirm').checked=false;
      markField('name',$('rname'),data.conflicts);
      for(const key of Object.keys(fields)) markField(key,$('r'+key),data.conflicts);
      verifyEnergy();
      $('ramount').value = '';
      updatePortion();
      review.hidden = false;
      status.textContent = review.querySelector('.uncertain')?'Tjek de markerede felter på etiketten, før du godkender.':'Tjek begge aflæsninger mod etiketten, før du godkender.';
      if(data.singleReading) status.textContent='Kun én aflæsning lykkedes. Tjek alle tal mod fotoet.';
      if(manual) status.textContent=(data.error==='unit'?'Aflæsningerne er uenige om gram og ml.':res.status===502?'Billedtjenesten svarede ikke.':'Ingen brugbare tal fra billedet.')+' Udfyld felterne fra fotoet, eller tryk Aflæs foto igen.';
      status.classList.toggle('attention',manual || !!data.singleReading || !!review.querySelector('.uncertain'));
      if(manual) $('photo').scrollIntoView({block:'start'});
      else status.scrollIntoView({block:'start'});
    } catch {
      if (active===task) status.textContent='Kunne ikke aflæse. Tjek foto og internet, eller indtast manuelt.';
    } finally {
      clearTimeout(timer);
      if (active===task) stop();
    }
  };
  review.onsubmit = e => {
    e.preventDefault();
    if (review.hidden || !$('rname').value.trim()) return;
    verifyEnergy();
    if(!review.reportValidity()) return;
    reviewedFood=$('rememberPhoto').checked?{name:$('rname').value.trim(),unit:$('runit').value,uw:1,source:'label',...Object.fromEntries(Object.keys(fields).map(k=>[k,$('r'+k).valueAsNumber]))}:null;
    $('foodform').reset();
    $('fname').value = $('rname').value.trim();
    $('unit').value = $('runit').value;
    $('amount').value = $('ramount').value;
    for (const key of Object.keys(fields)) $('n'+key).value = $('r'+key).value;
    $('foodtitle').textContent = 'Godkendt fra foto';
    $('nutrition').classList.remove('show');
    $('foodmsg').textContent = 'Kontrollér mængden og vælg Tilføj.';
    unitUI();
    dialog.close();
    $('foodform').scrollIntoView({block:'start'});
  };
})();
