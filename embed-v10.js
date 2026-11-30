/* Explicit preliminary calculation; reuse the existing quote API and consent key. */
(function(){
'use strict';
const API='https://app.daldobro.ru',EV=API,$=id=>document.getElementById(id);
let sequence=0,controller=null;
const amount=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n)+' ₽';
function consent(){
 try{if(localStorage.getItem('dd_cookie_ok')==='1')return true;}catch{}
 try{return parent!==window&&parent.location.origin===location.origin&&parent.localStorage.getItem('dd_cookie_ok')==='1';}catch{return false}
}
function acquisitionContext(){
 const ctx={a:'embed',s:'embed',p:'/embed',d:/Mobi/i.test(navigator.userAgent)?'mobile':'desktop',r:'',u:''};
 try{if(parent!==window&&parent.location.origin===location.origin){
  ctx.a=parent.localStorage.dd_aid||ctx.a;ctx.s=parent.sessionStorage.dd_sid||ctx.s;ctx.p=parent.location.pathname||ctx.p;
  const qp=new URLSearchParams(parent.location.search);ctx.u=qp.get('utm_source')||qp.get('utm')||'';
  const ref=parent.document.referrer?new URL(parent.document.referrer).hostname:'';
  if(ref&&!['daldobro.ru','www.daldobro.ru'].includes(ref))ctx.r=ref;
 }}catch{}return ctx;
}
function track(t,x={}){
 if(!consent())return;
 try{const c=acquisitionContext(),body=JSON.stringify([{t,a:c.a,s:c.s,p:c.p,d:c.d,r:c.r,u:c.u,c:x.c||'',q:''}]);
  if(navigator.sendBeacon)navigator.sendBeacon(EV+'/ev',new Blob([body],{type:'text/plain'}));
  else fetch(EV+'/ev',{method:'POST',headers:{'Content-Type':'text/plain'},body,keepalive:true,credentials:'omit'});
 }catch{}
}
function values(){return Object.fromEntries(['t','g','f','i','q','code'].map(id=>[id,$(id).value.trim()]));}
function validNumber(v,required=false){return v===''?!required:Number.isFinite(Number(v))&&Number(v)>=0;}
function fullLink(v){
 const qs=new URLSearchParams();
 for(const [from,to] of [['t','term'],['g','goods'],['f','freight'],['i','insurance'],['q','qty'],['code','code']])if(v[from]!=='')qs.set(to,v[from]);
 qs.set('vat','22');$('full').href='https://daldobro.ru/?'+qs+'#calc';
}
function reset(){
 sequence++;controller?.abort();$('embed-submit').disabled=false;$('r').classList.remove('show');$('e').textContent='';
 fullLink(values());
}
for(const id of ['t','g','f','i','q','code']){
 $(id).addEventListener('input',reset);
 if(id!=='t')$(id).addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();calc();}});
}
async function calc(){
 const v=values();$('e').textContent='';$('r').classList.remove('show');
 if(v.t.length<3||v.t.length>400){$('e').textContent='Укажите название и характеристики товара (от 3 до 400 символов).';return;}
 if(!validNumber(v.g,true)||Number(v.g)<=0||!validNumber(v.f)||!validNumber(v.i)||!validNumber(v.q)||v.q!==''&&Number(v.q)<=0||v.code!==''&&!/^[0-9]{10}$/.test(v.code)){
  $('e').textContent='Проверьте стоимость и остальные параметры. Код, если указан, должен содержать 10 цифр.';return;
 }
 if(v.f===''||v.i===''){$('e').textContent='Укажите доставку и страхование для суммы. Если расход отсутствует, введите 0. Пустые поля не заменяются нулями.';fullLink(v);return;}
 const seq=++sequence;controller?.abort();controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),25000);$('embed-submit').disabled=true;fullLink(v);
 try{
  const params=new URLSearchParams({term:v.t,goods:v.g,freight:v.f,insurance:v.i,vat:'22'});
  if(v.q)params.set('qty',v.q);if(v.code)params.set('code',v.code);
  const response=await fetch(API+'/quote?'+params,{cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal});
  if(!response.ok||!(response.headers.get('content-type')||'').includes('application/json'))throw new Error('quote');
  const d=await response.json();if(seq!==sequence)return;
  const c=d.calc||{},code=String(d.code||''),hasAmounts=['customs_value','duty','vat','fee','total'].every(k=>typeof c[k]==='number'&&Number.isFinite(c[k])&&c[k]>=0);
  const arithmetic=hasAmounts&&Math.abs(c.customs_value-(Number(v.g)+Number(v.f||0)+Number(v.i||0)))<=1&&Math.abs(c.total-c.customs_value-c.duty-c.vat-c.fee)<=1;
  const highRisk=String(d.risk_level||'').toLowerCase()==='высокий';
  const incomplete=d.error||!/^[0-9]{10}$/.test(code)||Boolean(d.clarify?.needed)||Boolean(c.need_qty)||!arithmetic||v.code&&v.code!==code||c.code&&String(c.code)!==code||highRisk&&!v.code;
  if(incomplete){$('e').textContent=c.need_qty?'Для расчёта нужно количество в единицах: '+String(c.need_qty)+'.':'Расчёт требует уточнения. Откройте полный калькулятор и проверьте код и параметры.';return;}
  $('cd').textContent=code;$('dl').textContent='Пошлина';$('du').textContent=amount(c.duty);
  $('vl').textContent='НДС'+(c.vat_rate!=null?' '+c.vat_rate+'%':'');$('va').textContent=amount(c.vat);
  $('total-label').textContent=v.f===''||v.i===''?'Оценка без неизвестных расходов':'Предварительная себестоимость';
  $('to').textContent=amount(c.total);
  const missing=[v.f===''?'доставка до границы':'',v.i===''?'страхование':''].filter(Boolean);
  $('estimate-note').textContent=(missing.length?'Не учтены: '+missing.join(', ')+'. ':'')+(highRisk?'Высокий риск классификации сохраняется. ':'')+'Предварительный расчёт; проверьте применимость ставок перед оформлением.';
  $('r').classList.add('show');track('calc',{c:code});
 }catch(error){if(seq===sequence)$('e').textContent='Сервис временно недоступен. Параметры сохранены в форме; повторите расчёт.';}
 finally{clearTimeout(timer);if(seq===sequence)$('embed-submit').disabled=false;}
}
window.calc=calc;
const params=new URLSearchParams(location.search);
for(const [to,from] of [['t','term'],['g','goods'],['f','freight'],['i','insurance'],['q','qty'],['code','code']]){
 const value=params.get(from);if(value!==null&&value.length<=400)$(to).value=value;
}
fullLink(values());track('visit');
})();
