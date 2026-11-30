/* Owner-scoped orders panel. It never creates a payment or initiates a refund. */
(function(){
'use strict';
const API='https://app.daldobro.ru/cabinet-api/v1/payment-orders';
const ORIGINS=new Set(['https://daldobro.ru','https://www.daldobro.ru']);
const PAYMENT={pending:'Ожидаем оплату',succeeded:'Оплата подтверждена',canceled:'Оплата отменена',unknown:'Статус оплаты уточняется',test_confirmed:'Тестовый платёж',refunded:'Возврат подтверждён',review_required:'Нужна сверка платежа'};
const DELIVERY={not_started:'Услуга ещё не выдана',unknown:'Выдача услуги уточняется',delivered:'Выдача услуги подтверждена',test_only:'Тест без активации услуги',review_required:'Статус услуги требует сверки'};
const RECEIPT={unknown:'Регистрация чека не подтверждена',pending:'Чек регистрируется',succeeded:'Регистрация чека подтверждена',canceled:'Регистрация чека отменена'};
function node(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e}
function token(){try{return localStorage.getItem('dd_token')||''}catch{return ''}}
function money(v){if(typeof v!=='string'||!/^(?:0|[1-9][0-9]{0,7})\.[0-9]{2}$/.test(v))throw Error('invalid_response');const n=Number(v);if(!Number.isFinite(n)||n<0||n>10000000)throw Error('invalid_response');return n.toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽'}
function valid(o){
 if(!o||typeof o!=='object'||typeof o.id!=='string'||!/^ord_[a-f0-9]{32}$/.test(o.id)||typeof o.title!=='string'||!o.title||o.title.length>160||o.currency!=='RUB'||!Object.hasOwn(PAYMENT,o.payment_state)||!Object.hasOwn(DELIVERY,o.delivery_state)||!Object.hasOwn(RECEIPT,o.receipt_state)||!['test','live'].includes(o.environment)||typeof o.paid!=='boolean'||typeof o.can_reconcile!=='boolean'||typeof o.created!=='string'||!Number.isFinite(Date.parse(o.created)))throw Error('invalid_response');
 money(o.amount);money(o.refunded_amount);
 if(o.paid!==(o.environment==='live'&&o.payment_state==='succeeded'))throw Error('invalid_response');
 return o
}
function mount(root){
 if(!root||root.dataset.ordersMounted==='true')return null;root.dataset.ordersMounted='true';root.classList.add('dd-orders');
 const heading=node('h2','Мои заказы'),intro=node('p','Здесь можно отдельно проверить оплату, чек и выдачу услуги.','dd-orders-intro');
 const open=node('button','Показать мои заказы');open.type='button';
 const status=node('p','Заказы загружаются по вашему запросу.','dd-orders-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const login=node('a','Войти в кабинет');login.href='login.html';login.hidden=true;
 const list=node('div',undefined,'dd-orders-list');
 const old=node('p','Покупки из прежней формы оплаты проверяйте на странице соответствующего счёта.','dd-orders-note');
 root.replaceChildren(heading,intro,open,status,login,list,old);
 let generation=0,bound='',busy=false,rows=[],destroyed=false;const controllers=new Set();
 function reset(message='Аккаунт изменился. Откройте свои заказы заново.'){
  generation++;for(const c of controllers)c.abort();controllers.clear();bound='';busy=false;rows=[];list.replaceChildren();open.disabled=false;open.textContent='Показать мои заказы';status.textContent=message;login.hidden=!!token()
 }
 function same(){return !destroyed&&bound&&bound===token()}
 function accountCheck(){if(bound&&bound!==token())reset()}
 async function request(path,body,rev){
  if(!ORIGINS.has(location.origin)||!same())throw Error('account_changed');
  const c=new AbortController();controllers.add(c);const timer=setTimeout(()=>c.abort(),20000);
  try{
   const headers={Accept:'application/json',Authorization:'Bearer '+bound};const options={headers,credentials:'omit',cache:'no-store',redirect:'error',signal:c.signal};
   if(body!==undefined){options.method='POST';headers['Content-Type']='application/json';options.body=JSON.stringify(body)}
   const res=await fetch(API+path,options);
   if(!same()||rev!==generation)throw Error('account_changed');
   if(res.status===401){reset('Сессия завершена. Войдите в кабинет.');login.hidden=false;throw Error('auth_required')}
   if(!res.ok||!(res.headers.get('content-type')||'').includes('application/json'))throw Error('unavailable');
   const text=await res.text();if(text.length>65536)throw Error('invalid_response');
   const value=JSON.parse(text);
   if(!same()||rev!==generation)throw Error('account_changed');
   return value
  }finally{clearTimeout(timer);controllers.delete(c)}
 }
 function render(){
  list.replaceChildren();
  for(const o of rows){
   const card=node('article',undefined,'dd-orders-card');card.dataset.orderId=o.id;
   card.append(node('h3',o.title),node('p',money(o.amount),'dd-orders-amount'));
   const dl=node('dl');
   for(const [key,value] of [['Оплата',PAYMENT[o.payment_state]],['Чек',RECEIPT[o.receipt_state]],['Услуга',DELIVERY[o.delivery_state]],['Создан',new Date(o.created).toLocaleString('ru-RU')]]){
    dl.append(node('dt',key),node('dd',value))
   }
   card.append(dl);
   if(Number(o.refunded_amount)>0)card.append(node('p','Подтверждённая сумма возврата: '+money(o.refunded_amount)));
   if(o.environment==='test')card.append(node('p','Тестовый заказ. Рабочая услуга по нему не активируется.','dd-orders-note'));
   if(o.can_reconcile){const check=node('button','Проверить статус заказа');check.type='button';check.disabled=busy;check.addEventListener('click',()=>reconcile(o.id));card.append(check)}
   else if(o.payment_state==='unknown')card.append(node('p','Номер платежа не подтверждён. Не оплачивайте повторно; нужна сверка с поддержкой.','dd-orders-note'));
   list.append(card)
  }
 }
 async function load(){
  if(busy||destroyed)return;accountCheck();
  const t=token();if(!t){reset('Войдите в кабинет, чтобы увидеть свои заказы.');login.hidden=false;return}
  if(!ORIGINS.has(location.origin)){status.textContent='Откройте кабинет на сайте ДалДобро.';return}
  bound=t;const rev=++generation;busy=true;rows=[];list.replaceChildren();open.disabled=true;login.hidden=true;status.textContent='Загружаем заказы…';
  try{
   const data=await request('',undefined,rev);
   if(!Array.isArray(data.orders)||data.orders.length>100)throw Error('invalid_response');
   const next=data.orders.map(valid);if(new Set(next.map(o=>o.id)).size!==next.length)throw Error('invalid_response');
   rows=next;render();status.textContent=rows.length?'Показаны ваши заказы. Статус можно проверить отдельно.':'Заказов пока нет.';open.textContent='Обновить список заказов'
  }catch(e){if(rev===generation){if(!same())reset();else status.textContent='Не удалось получить заказы. Повторите запрос позже.'}}
  finally{if(rev===generation){busy=false;open.disabled=false;render()}}
 }
 async function reconcile(id){
  if(busy||!same())return accountCheck();
  const rev=generation;busy=true;open.disabled=true;render();status.textContent='Проверяем статус по платёжному сервису…';
  try{
   const next=valid(await request('/'+id+'/reconcile',{},rev));
   if(next.id!==id)throw Error('invalid_response');
   rows=rows.map(o=>o.id===id?next:o);render();status.textContent='Статус заказа проверен.'
  }catch(e){if(rev===generation){if(!same())reset();else status.textContent='Статус сейчас не подтверждён. Не создавайте повторный платёж.'}}
  finally{if(rev===generation){busy=false;open.disabled=false;render()}}
 }
 open.addEventListener('click',load);
 const onStorage=e=>{if(e.key==='dd_token'||e.key===null)accountCheck()};
 const onPageHide=()=>reset('Откройте свои заказы заново.');
 window.addEventListener('storage',onStorage);window.addEventListener('pageshow',accountCheck);window.addEventListener('pagehide',onPageHide);document.addEventListener('visibilitychange',accountCheck);
 const timer=setInterval(accountCheck,800);
 return {destroy(){destroyed=true;reset('');clearInterval(timer);window.removeEventListener('storage',onStorage);window.removeEventListener('pageshow',accountCheck);window.removeEventListener('pagehide',onPageHide);document.removeEventListener('visibilitychange',accountCheck);open.removeEventListener('click',load);root.replaceChildren();delete root.dataset.ordersMounted}}
}
window.DalDobroPaymentOrders={mount};
function auto(){document.querySelectorAll('[data-payment-orders]').forEach(mount)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',auto,{once:true});else auto();
})();
