/* Consent-gated reuse of /ev and the existing Metrica counter.
   No raw query, product text, money, account ID or token is an event field.
   Source contract: analytics_api.ALLOWED_TYPES + event_contract.normalize_utm. */
(function(global){
'use strict';
const KEY='dd_cookie_ok',COUNTER=110327454,API='https://app.daldobro.ru/ev';
const routes=new Set(['home','calc','company','market','routes','laws','guide','business','saved']);
const allowedTypes=new Set(['visit','calc','login','print','route_view']);
const utmKeys=['utm_source','utm_medium','utm_campaign','utm_content'];
let enabled=false,started=false,choice=null,queue=[],interval=null,aid='',sid='',utm='',metricReady=false,metricScript=null;
let section=null,settingsStatus=null,metricGoals=[],metricAttempts=0;const controllers=new Set();
const el=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
function readChoice(){try{const v=localStorage.getItem(KEY);return v==='1'?'1':v==='0'?'0':null;}catch{return choice;}}
function cleanUtm(values){
 const clean={};for(const key of utmKeys){const value=values[key];if(typeof value==='string'&&/^[A-Za-z0-9_.-]{1,80}$/.test(value))clean[key]=value;}
 return clean;
}
function readUtm(){
 const params=new URLSearchParams(location.search),direct=cleanUtm(Object.fromEntries(utmKeys.map(k=>[k,params.get(k)||(k==='utm_source'?params.get('utm'):'')])));
 if(Object.keys(direct).length){
  const value=JSON.stringify(direct);try{sessionStorage.setItem('dd_acq_utm_scope_v1',JSON.stringify({value,ts:Date.now()}));}catch{}return value;
 }
 try{const old=JSON.parse(sessionStorage.getItem('dd_acq_utm_scope_v1')||'null');
  if(old&&Date.now()-old.ts>=0&&Date.now()-old.ts<=1800000){
   const parsed=old.value.startsWith('{')?JSON.parse(old.value):{utm_source:old.value},clean=cleanUtm(parsed);
   if(Object.keys(clean).length)return JSON.stringify(clean);
  }
 }catch{}return '';
}
function pagePath(){const h=location.hash.slice(1);return location.pathname+(routes.has(h)?'#'+h:'');}
function originRef(){try{const u=new URL(document.referrer);return ['http:','https:'].includes(u.protocol)?u.origin:'';}catch{return '';}}
function cleanAddress(){
 // Application and login scripts have already consumed their input/return parameters.
 const p=new URLSearchParams(location.search),safe=cleanUtm(Object.fromEntries(utmKeys.map(k=>[k,p.get(k)||(k==='utm_source'?p.get('utm'):'')]))),q=new URLSearchParams(safe);
 const h=location.hash.slice(1),hash=routes.has(h)?'#'+h:'';
 const next=location.pathname+(q.size?'?'+q:'')+hash;
 if(next!==location.pathname+location.search+location.hash)history.replaceState(null,'',next);
}
function storageObject(name){try{return global[name];}catch{return null;}}
function qaMode(){try{return /^\/preview-v2(?:\/|$)/.test(location.pathname)||/^(?:qa|test|synthetic_test)(?:_|-|$)/.test(JSON.parse(utm||'{}').utm_source||'');}catch{return false;}}
function identifier(storage,key,prefix){
 try{const old=storage.getItem(key);if(typeof old==='string'&&new RegExp('^'+prefix+'[a-zA-Z0-9-]{5,38}$').test(old))return old;}catch{}
 const fresh=prefix+crypto.randomUUID();try{storage.setItem(key,fresh);}catch{}return fresh;
}
function metric(method,...args){if(enabled&&metricReady&&typeof global.ym==='function')try{global.ym(COUNTER,method,...args);}catch{}}
function hit(){metric('hit',location.origin+pagePath(),{title:'ДалДобро',referer:originRef()});}
function goal(name,params){
 if(!enabled||qaMode())return;
 if(metricReady){metric('reachGoal',name,params);return;}
 // Only allowlisted goal names and the validated commodity code enter this queue.
 metricGoals.push([name,params]);if(metricGoals.length>32)metricGoals.shift();
}
function loadMetric(){
 if(!enabled||metricReady||qaMode())return;
 if(!global.ym){const stub=function(){(stub.a=stub.a||[]).push(arguments);};stub.l=Date.now();global.ym=stub;}
 function ready(){
  if(!enabled)return;metricReady=true;
  metric('init',{defer:true,webvisor:false,clickmap:false,trackLinks:false,trackHash:false,accurateTrackBounce:false,childIframe:false,ecommerce:false,sendTitle:false});
  hit();
  for(const [name,params] of metricGoals.splice(0,32))metric('reachGoal',name,params);
 }
 if(metricScript?.dataset.loaded==='1'){ready();return;}
 if(metricScript||metricAttempts>=2)return;
 metricAttempts++;
 const script=document.createElement('script');metricScript=script;
 script.src='https://mc.yandex.ru/metrika/tag.js';script.async=true;script.referrerPolicy='no-referrer';
 script.onload=()=>{if(metricScript!==script)return;script.dataset.loaded='1';ready();};
 script.onerror=()=>{
  if(metricScript!==script)return;
  metricReady=false;script.onload=null;script.onerror=null;script.remove();metricScript=null;
 };
 document.head.append(script);
}
function track(type,extra={}){
 if(!enabled||!allowedTypes.has(type))return false;
 const code=type==='calc'&&typeof extra.c==='string'&&/^[0-9]{10}$/.test(extra.c)?extra.c:'';
 if(type==='calc'&&!code)return false;
 const ref=originRef();queue.push({t:type,a:aid,s:sid,p:pagePath(),d:qaMode()?'qa':matchMedia('(max-width:820px)').matches?'mobile':'desktop',r:ref?new URL(ref).hostname:'',u:utm,c:code,q:''});
 if(queue.length>32)queue.shift();
 if(type==='calc'||type==='login'||type==='print')goal(type,code?{code}:{});
 flush();return true;
}
function flush(){
 if(!enabled){queue=[];return;}
 if(!queue.length)return;
 const data=JSON.stringify(queue.splice(0,32)),controller=new AbortController();controllers.add(controller);
 fetch(API,{method:'POST',headers:{'Content-Type':'text/plain'},body:data,credentials:'omit',redirect:'error',cache:'no-store',keepalive:true,signal:controller.signal}).catch(()=>{}).finally(()=>controllers.delete(controller));
}
function stop(){
 const was=enabled;enabled=false;queue=[];metricGoals=[];metricAttempts=0;clearInterval(interval);interval=null;
 controllers.forEach(c=>c.abort());controllers.clear();
 if(was&&metricReady&&typeof global.ym==='function')try{global.ym(COUNTER,'destruct');}catch{}
 metricReady=false;
 if(metricScript&&metricScript.dataset.loaded!=='1'){metricScript.onload=null;metricScript.onerror=null;metricScript.remove();metricScript=null;}
 if(global.ym?.a)global.ym.a=[];
 for(const [storage,key] of [[storageObject('localStorage'),'dd_aid'],[storageObject('sessionStorage'),'dd_sid'],[storageObject('sessionStorage'),'dd_acq_utm_scope_v1']])try{storage.removeItem(key);}catch{}
 aid='';sid='';utm='';
}
function applyChoice(value){
 choice=value;
 if(value==='1'){
  if(!enabled){
   cleanAddress();enabled=true;aid=identifier(storageObject('localStorage'),'dd_aid','a');sid=identifier(storageObject('sessionStorage'),'dd_sid','s');utm=readUtm();
   metricAttempts=0;interval=setInterval(flush,4000);loadMetric();track('visit');
  }
 }else stop();
 if(settingsStatus)settingsStatus.textContent=value==='1'?'Согласие на аналитику сохранено.':value==='0'?'Аналитика выключена.':'Аналитика включится только после вашего согласия.';
}
function choose(value){
 const retry=value==='1'&&enabled&&!metricReady&&!metricScript;
 try{localStorage.setItem(KEY,value);}catch{}applyChoice(value);
 if(retry){metricAttempts=0;loadMetric();}
 if(section)section.hidden=true;
}
function ui(){
 section=el('section');section.className='analytics-consent';section.setAttribute('aria-label','Выбор аналитики');
 const h=el('h2','Аналитика сайта');h.tabIndex=-1;
 const note=el('p','С вашего согласия ДалДобро и Яндекс.Метрика учитывают посещения и выполненные действия. Текст товара, суммы расчёта и данные аккаунта в события не передаются.');
 const policy=el('a','Политика обработки данных');policy.href='/politika.html';
 const controls=el('div');controls.className='analytics-buttons';
 for(const [label,value] of [['Разрешить аналитику','1'],['Без аналитики','0']]){
  const button=el('button',label);button.type='button';button.className='history-btn';button.addEventListener('click',()=>choose(value));controls.append(button);
 }
 section.append(h,note,policy,controls);
 const footer=document.querySelector('footer')||document.querySelector('.foot')||document.body;
 const control=el('div');control.className='analytics-control';
 const settings=el('button','Настройки аналитики');settings.type='button';settings.className='history-btn';
 settings.addEventListener('click',()=>{section.hidden=false;h.focus({preventScroll:true});section.scrollIntoView({block:'center',behavior:'instant'});});
 const revoke=el('button','Отозвать согласие на аналитику');revoke.type='button';revoke.className='history-btn';
 revoke.addEventListener('click',()=>choose('0'));
 settingsStatus=el('p');settingsStatus.className='small';settingsStatus.setAttribute('role','status');
 control.append(settings,revoke,settingsStatus);footer.append(control);document.body.append(section);
 const redraw=()=>{revoke.hidden=choice!=='1';};settings.addEventListener('click',redraw);
 global.addEventListener('storage',event=>{if(event.key===KEY||event.key===null){applyChoice(readChoice());section.hidden=choice!==null;redraw();}});
 for(const button of controls.querySelectorAll('button'))button.addEventListener('click',redraw);revoke.addEventListener('click',redraw);
 return redraw;
}
function boot(){
 if(started)return;started=true;
 // Drop non-attribution URL values before any third-party code is requested.
 cleanAddress();const redraw=ui();applyChoice(readChoice());section.hidden=choice!==null;redraw();
}
global.ddTrack=track;global.ddFlush=flush;
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
global.addEventListener('hashchange',()=>{if(enabled)hit();});
// At most one automatic retry after a load error, and only while consent remains active.
global.addEventListener('online',()=>{if(enabled&&!metricReady&&!metricScript)loadMetric();});
global.addEventListener('pagehide',flush);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flush();});
})(window);
