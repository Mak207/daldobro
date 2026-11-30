/* Candidate. Direct payment creation is disabled by the deployed catalogue. */
(function(){
'use strict';
const API='https://app.daldobro.ru',OFFER_API=API+'/cabinet-api/v1/offers';
const PLANS={
 check_full:['importer','one_time',true,'Подробный информационный отчёт о компании. Не гарантия её надёжности.'],
 alerts_month:['importer','month',false,'Действующая услуга рыночных алертов. Не подключает автоматически новый мониторинг поставок.'],
 indices_pro:['importer','month',false,'Расширенные рыночные индексы и выгрузки на действующих условиях.'],
 card_month:['executor','month',true,'Размещение карточки исполнителя на месяц.'],
 card_year:['executor','year',true,'Размещение карточки исполнителя на год.'],
 whitelabel_month:['executor','month',false,'Встраиваемый калькулятор под вашим брендом.']
};
const HOSTS=new Set(['securepayments.tinkoff.ru','yoomoney.ru']);
const ORIGINS=new Set(['https://daldobro.ru','https://www.daldobro.ru']);
// The released build cannot create a payment even if a catalogue flag is misconfigured.
// Only the separate intercepted browser test substitutes this literal.
const DIRECT_CHECKOUT_TEST_BUILD=false;
const LOCK='dd-v2-checkout-unresolved',SESSION='dd-v2-checkout-session';
const $=id=>document.getElementById(id);
function node(tag,text){const n=document.createElement(tag);if(text!=null)n.textContent=String(text);return n}
function price(value){const s=String(value);if(!/^(?:0|[1-9][0-9]{0,7})(?:\.[0-9]{1,2})?$/.test(s))return null;const n=Number(s);return n>0&&n<=10000000&&Number.isSafeInteger(Math.round(n*100))?Math.round(n*100):null}
function validInn(v){return /^(?:[0-9]{10}|[0-9]{12})$/.test(v)}
function validInvoice(v){return /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v)}
function validPayment(v){return typeof v==='string'&&(/^[0-9]{1,30}$/.test(v)||validInvoice(v))}
function hosted(v){
 if(typeof v!=='string'||v.length>1500)return null;
 try{const u=new URL(v);return u.protocol==='https:'&&HOSTS.has(u.hostname)&&!u.username&&!u.password&&!u.port&&!u.hash?u.href:null}catch{return null}
}
function classify(d){
 if(!d||typeof d!=='object')return 'unknown';
 if(d.test===true||d.environment==='test')return 'test';
 if(d.status==='succeeded'&&d.paid===true&&d.environment==='live'&&d.test===false)return 'confirmed';
 if(d.status==='canceled'&&d.paid===false&&d.environment==='live'&&d.test===false)return 'canceled';
 if(d.status==='succeeded')return 'unknown';
 return ['pending','waiting_for_capture','new','authorized','confirming','form_showed'].includes(d.status)?'pending':'unknown'
}
function label(n){return (n/100).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽'}
function paymentText(s){return {confirmed:['Оплата подтверждена','Списание подтверждено платёжным сервисом. Выдача услуги отдельно не подтверждена; проверьте письмо с инструкциями.'],canceled:['Оплата отменена','Платёж не завершён. Можно оформить новый счёт по своему решению.'],test:['Тестовый платёж','По этому счёту рабочая услуга не активируется.'],pending:['Ожидаем подтверждение оплаты','Списание пока не подтверждено. Не оплачивайте повторно.'],unknown:['Статус не подтверждён','Не удалось подтвердить списание или отмену. Не создавайте другой счёт, пока не проверите этот.']}[s]}
async function request(url,body){
 if(!ORIGINS.has(location.origin))throw Error('origin');
 const options={cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000),headers:{Accept:'application/json'}};
 if(body!==undefined){options.method='POST';options.headers['Content-Type']='application/json';options.body=JSON.stringify(body)}
 const r=await fetch(url,options);if(!r.ok||!(r.headers.get('content-type')||'').includes('application/json'))throw Error('response');return await r.json()
}
function catalogue(raw){
 if(!raw||raw.source!=='existing_billing_catalogue'||raw.payment_creation!==false||!Array.isArray(raw.offers)||raw.offers.length!==Object.keys(PLANS).length||!Number.isFinite(Date.parse(raw.observed_at)))throw Error('catalogue');
 const out=new Map();
 for(const x of raw.offers){if(!x||!Object.hasOwn(PLANS,x.id))throw Error('catalogue');const p=PLANS[x.id],n=price(x.amount);if(!p||out.has(x.id)||!n||x.currency!=='RUB'||x.role!==p[0]||x.period!==p[1]||x.inn_required!==p[2]||typeof x.title!=='string'||!x.title.trim()||x.title.length>160)throw Error('catalogue');out.set(x.id,{...x,cents:n})}
 return out
}
function claim(id,inn){
 const q=new URLSearchParams();if(Object.hasOwn(PLANS,id)){q.set('plan',id);if(PLANS[id][2]&&validInn(inn))q.set('inn',inn)}
 return 'https://daldobro.ru/claim.html'+(q.size?'?'+q.toString():'')
}
if($('return-title')){
 const params=new URLSearchParams(location.search),ids=params.getAll('p');const id=ids.length===1&&validInvoice(ids[0])?ids[0]:null;
 let busy=false;
 async function check(){if(busy)return;if(!id){$('return-title').textContent='Номер счёта не определён';$('return-message').textContent='Вернитесь к своему счёту или обратитесь в поддержку. Не создавайте новый платёж для проверки статуса.';return}
  busy=true;$('return-retry').hidden=true;
  let state='unknown';try{state=classify(await request(API+'/pay/status?p='+encodeURIComponent(id)))}catch{}
  const t=paymentText(state);$('return-title').textContent=t[0];$('return-message').textContent=t[1];$('return-retry').hidden=!['unknown','pending'].includes(state);busy=false
 }
 $('return-retry').addEventListener('click',check);check();return
}
if(!$('payment-offers'))return;
const query=new URLSearchParams(location.search);
const requested=query.getAll('plan').length===1&&Object.hasOwn(PLANS,query.get('plan'))?query.get('plan'):null;
const inn=query.getAll('inn').length===1&&validInn(query.get('inn'))?query.get('inn'):'';
let offers=null,selected=requested,role=requested?PLANS[requested][0]:'importer',checkedAt='',testEnabled=false,busy=false,pending=null;
$('legacy-fallback').href=claim(requested,inn);
if(inn)$('checkout-inn').value=inn;
function getLock(){try{return localStorage.getItem(LOCK)}catch{return 'unavailable'}}
function readSession(){try{return JSON.parse(sessionStorage.getItem(SESSION)||'null')}catch{return null}}
function writeLock(id){try{localStorage.setItem(LOCK,id);return localStorage.getItem(LOCK)===id}catch{return false}}
function draw(){
 if(!offers)return;
 const list=$('payment-offers');list.replaceChildren();list.hidden=false;$('payment-roles').hidden=false;
 document.querySelectorAll('[data-role]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.role===role)));
 for(const x of offers.values())if(x.role===role){
  const b=node('button');b.type='button';b.dataset.plan=x.id;b.setAttribute('aria-pressed',String(x.id===selected));b.disabled=busy||!!getLock();b.append(node('strong',x.title),node('span',label(x.cents)),node('small',x.period==='month'?'За месяц':x.period==='year'?'За год':'Разовая услуга'));b.addEventListener('click',()=>{selected=x.id;draw()});list.append(b)
 }
 const x=offers.get(selected);
 $('payment-review').hidden=!x;
 if(!x)return;
 $('payment-title').textContent=x.title;$('payment-amount').textContent=label(x.cents);$('payment-description').textContent=PLANS[x.id][3];$('payment-price-date').textContent='Цена из серверного каталога: '+new Date(checkedAt).toLocaleString('ru-RU')+'. Итоговую сумму сверяйте перед оплатой.';
 $('legacy-checkout').href=claim(x.id,inn);$('payment-handoff').hidden=testEnabled;
 $('candidate-form').hidden=!testEnabled||!!getLock();
 $('checkout-inn-row').hidden=!x.inn_required;$('checkout-inn').required=x.inn_required;
 $('checkout-consent').checked=false;
}
function resetSensitive(){$('checkout-email').value='';$('checkout-inn').value='';$('checkout-consent').checked=false}
function current(message){
 $('payment-current').hidden=false;$('payment-current-message').textContent=message;
 $('payment-review').hidden=true;$('payment-offers').hidden=true;$('payment-roles').hidden=true;
 $('legacy-fallback').hidden=true;
}
function showPending(p){
 pending=p;current('Счёт сформирован. Сумма: '+label(p.cents)+'. Оплатите через защищённую страницу провайдера; статус проверяется отдельно.');
 $('bank-link').href=p.url;$('bank-link').hidden=false;$('payment-status-check').hidden=false;
 if(p.mode==='qr'){
  try{$('payment-qr-image').replaceChildren();new QRCode($('payment-qr-image'),{text:p.url,width:160,height:160,correctLevel:QRCode.CorrectLevel.M});$('payment-qr').hidden=false}catch{$('payment-qr').hidden=true}
 }
}
function recover(){
 const lock=getLock();
 if(!lock)return false;
 const p=readSession();
 if(DIRECT_CHECKOUT_TEST_BUILD&&p&&p.lock===lock&&Object.hasOwn(PLANS,p.plan)&&Number.isSafeInteger(p.cents)&&p.cents>0&&validPayment(p.payment)&&hosted(p.url)&&['qr','online'].includes(p.mode)){pending=p;current('Найден ранее созданный счёт. Сначала проверьте его статус.');$('payment-status-check').hidden=false;return true}
 current('Результат предыдущего создания счёта неизвестен. Не создавайте другой счёт. Обратитесь в поддержку для сверки.');return true
}
async function load(){
 if(recover()){$('catalogue-status').hidden=true;return}
 try{const d=await request(OFFER_API);offers=catalogue(d);checkedAt=d.observed_at;testEnabled=DIRECT_CHECKOUT_TEST_BUILD&&d.checkout_test_enabled===true;$('catalogue-status').hidden=true;draw()}
 catch{$('catalogue-status').textContent='Серверный каталог недоступен. Цены не подставлены из старых данных. Можно проверить условия на действующей странице тарифов.'}
}
document.querySelectorAll('[data-role]').forEach(x=>x.addEventListener('click',()=>{if(busy||getLock())return;role=x.dataset.role;selected=null;draw()}));
$('candidate-form').addEventListener('submit',async e=>{
 e.preventDefault();if(!testEnabled||busy||getLock()||!offers?.has(selected)||!$('candidate-form').reportValidity()||!$('checkout-consent').checked)return;
 const x=offers.get(selected),email=$('checkout-email').value.trim(),target=x.inn_required?$('checkout-inn').value.trim():'',mode=document.querySelector('[name="payment-mode"]:checked').value;
 if(!email||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||(x.inn_required&&!validInn(target)))return;
 if(!navigator.locks?.request){current('Браузер не поддерживает защиту от параллельного создания счёта. Используйте действующую форму после проверки отсутствия прежнего платежа.');return}
 busy=true;$('create-payment').disabled=true;
 try{await navigator.locks.request('dd-v2-checkout',async()=>{
  if(getLock()){recover();return}
  const lock=crypto.randomUUID();if(!writeLock(lock)){current('Не удалось записать защиту от повторного платежа. Счёт не создавался.');return}
  current('Создаём счёт один раз. Не закрывайте страницу.');
  try{
   const d=await request(API+'/pay/create',{plan:x.id,inn:target,email});
   const url=hosted(d.url);
   if(d.plan!==x.id||price(d.amount)!==x.cents||!validPayment(d.yk_id)||!url)throw Error('invoice mismatch');
   const p={lock,plan:x.id,cents:x.cents,payment:d.yk_id,url,mode};
   sessionStorage.setItem(SESSION,JSON.stringify(p));resetSensitive();showPending(p);
  }catch{resetSensitive();current('Ответ о создании счёта не подтверждён. Новый счёт автоматически не создаётся. Обратитесь в поддержку для сверки.')}
 })}catch{current('Создание счёта не подтверждено. Не повторяйте оплату без сверки.')}
 finally{busy=false;$('create-payment').disabled=false}
});
$('payment-status-check').addEventListener('click',async()=>{
 if(busy||!pending||getLock()!==pending.lock)return;busy=true;$('payment-status-check').disabled=true;$('bank-link').hidden=true;$('payment-qr').hidden=true;$('payment-new').hidden=true;pending.terminal=null;
 try{
  const s=classify(await request(API+'/pay/status?yk='+encodeURIComponent(pending.payment)));
  const t=paymentText(s);current(t[0]+'. '+t[1]);
  if(s==='confirmed'||s==='canceled'){$('bank-link').hidden=true;$('payment-qr').hidden=true;$('payment-new').hidden=false;pending.terminal=s}
  else if(s==='pending'){showPending(pending);$('payment-current-message').textContent=t[0]+'. '+t[1];}
 }catch{current(paymentText('unknown')[1])}
 finally{busy=false;$('payment-status-check').disabled=false}
});
$('payment-new').addEventListener('click',async()=>{
 if(busy||!pending||!['confirmed','canceled'].includes(pending.terminal)||!navigator.locks?.request)return;
 await navigator.locks.request('dd-v2-checkout',async()=>{if(getLock()===pending.lock){localStorage.removeItem(LOCK);sessionStorage.removeItem(SESSION);location.reload()}})
});
window.addEventListener('storage',e=>{if(e.key===LOCK||e.key===null){if(busy)return;if(getLock()){recover();$('bank-link').hidden=true;$('payment-qr').hidden=true;$('payment-new').hidden=true}else location.reload()}});
$('bank-link').addEventListener('click',e=>{if(!pending||getLock()!==pending.lock||$('bank-link').hidden)e.preventDefault()});
load();
})();
