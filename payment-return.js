/* New owner-bound order return. Legacy invoice routes remain in payment-flow.js. */
(function(){
'use strict';
const params=new URLSearchParams(location.search);
if(!params.has('order')){
 const legacy=document.createElement('script');legacy.src='payment-flow.js';legacy.defer=true;document.head.append(legacy);return;
}
const API='https://app.daldobro.ru/cabinet-api/v1/payment-orders';
const ORIGINS=new Set(['https://daldobro.ru','https://www.daldobro.ru']);
const ids=params.getAll('order'),id=ids.length===1&&/^ord_[a-f0-9]{32}$/.test(ids[0])?ids[0]:null;
const PAYMENT={pending:'Ожидаем подтверждение оплаты',succeeded:'Оплата подтверждена',canceled:'Оплата отменена',unknown:'Статус оплаты не подтверждён',test_confirmed:'Тестовый платёж',refunded:'Возврат подтверждён',review_required:'Платёж требует сверки'};
const RECEIPT={unknown:'Регистрация чека не подтверждена',pending:'Чек регистрируется',succeeded:'Регистрация чека подтверждена',canceled:'Регистрация чека отменена'};
const DELIVERY={not_started:'Выдача услуги не подтверждена',unknown:'Выдача услуги уточняется',delivered:'Выдача услуги подтверждена',test_only:'Тест без выдачи рабочей услуги',review_required:'Выдача услуги требует сверки'};
function node(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;return e}
function token(){if(!ORIGINS.has(location.origin))return '';try{return localStorage.getItem('dd_token')||''}catch{return ''}}
function money(v){
 if(typeof v!=='string'||!/^(?:0|[1-9][0-9]{0,7})\.[0-9]{2}$/.test(v)||Number(v)>10000000)throw Error('invalid_response');
 return Number(v).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';
}
function valid(o){
 if(!o||typeof o!=='object'||o.id!==id||typeof o.plan!=='string'||typeof o.title!=='string'||!o.title||o.title.length>160||o.currency!=='RUB'||!['live','test'].includes(o.environment)||!Object.hasOwn(PAYMENT,o.payment_state)||!Object.hasOwn(RECEIPT,o.receipt_state)||!Object.hasOwn(DELIVERY,o.delivery_state)||typeof o.paid!=='boolean'||typeof o.can_reconcile!=='boolean'||o.retry_creation_allowed!==false||typeof o.updated!=='string'||!Number.isFinite(Date.parse(o.updated)))throw Error('invalid_response');
 money(o.amount);money(o.refunded_amount);
 if(o.paid!==(o.environment==='live'&&o.payment_state==='succeeded'))throw Error('invalid_response');
 if(o.plan==='wallet_topup'&&o.delivery_state==='delivered'&&o.delivery_reference!=='wallet:'+id)throw Error('invalid_response');
 return o;
}
function boot(){
 const root=document.querySelector('main');if(!root)return;
 root.classList.add('order-return');root.dataset.paymentReturn='true';
 const title=node('h1','Статус заказа');title.id='return-title';
 const intro=node('p','Возврат со страницы банка сам по себе не подтверждает оплату. Ниже показаны данные вашего заказа.','return-intro');
 const status=node('p','', 'return-status');status.id='return-message';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const controls=node('div',undefined,'return-controls');
 const show=node('button','Показать мой заказ');show.type='button';show.dataset.returnAction='load';
 const reconcile=node('button','Проверить статус у банка');reconcile.type='button';reconcile.dataset.returnAction='reconcile';reconcile.hidden=true;
 const login=node('a','Войти и вернуться к заказу');login.dataset.returnLogin='true';login.hidden=true;
 const prefix=location.pathname.startsWith('/preview-v2/')?'/preview-v2/':'/';
 const next=prefix+'payment-status.html'+(id?'?order='+id:'');
 const loginUrl=new URL(prefix+'login.html',location.origin);if(id)loginUrl.searchParams.set('next',next);login.href=loginUrl.href;
 controls.append(show,reconcile,login);
 const card=node('div',undefined,'return-order');card.dataset.returnOrder='true';
 const back=node('a','Открыть баланс и мои заказы →');back.href=prefix+'#saved';
 const support=node('a','Обратиться в поддержку');support.href='mailto:hello@daldobro.ru';
 const footer=node('div',undefined,'return-footer');footer.append(back,support);
 root.replaceChildren(node('p','ДАЛДОБРО · ЗАКАЗ','eyebrow'),title,intro,status,controls,card,footer);
 let bound='',generation=0,busy=false,order=null;const controllers=new Set();
 function clear(message){
  generation++;for(const c of controllers)c.abort();controllers.clear();
  bound='';busy=false;order=null;card.replaceChildren();delete card.dataset.orderId;reconcile.hidden=true;show.disabled=false;
  show.textContent='Показать мой заказ';status.textContent=message;login.hidden=!!token();
 }
 function current(rev){return rev===generation&&bound&&bound===token();}
 function accountCheck(){if(bound&&bound!==token())clear('Аккаунт изменился. Откройте заказ заново после входа в нужный аккаунт.');}
 function walletText(o){
  if(o.environment==='test')return 'Тест: реальный баланс не пополнялся';
  if(o.delivery_state==='delivered'&&o.paid&&o.refunded_amount==='0.00')return 'Зачисление на баланс подтверждено';
  if(o.payment_state==='refunded'||o.payment_state==='review_required'||o.delivery_state==='review_required'||o.refunded_amount!=='0.00')return 'Зачисление требует сверки с учётом возврата';
  if(o.delivery_state==='unknown')return 'Зачисление на баланс уточняется';
  return 'Зачисление на баланс не подтверждено';
 }
 function render(){
  card.replaceChildren();reconcile.hidden=!order||!order.can_reconcile;reconcile.disabled=busy;show.disabled=busy;
  if(!order)return;
  const o=order;card.dataset.orderId=o.id;
  const article=node('article');article.append(node('h2',o.title),node('p',money(o.amount),'return-amount'));
  const dl=node('dl');
  const values=[['Оплата',PAYMENT[o.payment_state]],['Фискальный чек',RECEIPT[o.receipt_state]],
   [o.plan==='wallet_topup'?'Баланс':'Услуга',o.plan==='wallet_topup'?walletText(o):DELIVERY[o.delivery_state]],
   ['Данные заказа получены',new Date(o.updated).toLocaleString('ru-RU')]];
  for(const [key,value] of values)dl.append(node('dt',key),node('dd',value));
  article.append(dl);
  if(o.refunded_amount!=='0.00')article.append(node('p','Подтверждённая сумма возврата: '+money(o.refunded_amount)));
  if(o.environment==='test')article.append(node('p','Это тестовый заказ. Рабочая услуга и реальный баланс по нему не активируются.','return-note'));
  if(['pending','unknown','review_required'].includes(o.payment_state))article.append(node('p','Не создавайте другой платёж, пока не выяснен результат этого заказа.','return-note'));
  if(o.payment_state==='unknown'&&!o.can_reconcile)article.append(node('p','Номер банковского платежа не подтверждён. Для восстановления нужна сверка с поддержкой.','return-note'));
  const number=node('p','Номер заказа: '+o.id,'return-number');article.append(number);card.append(article);
 }
 async function request(isReconcile,rev){
  if(!ORIGINS.has(location.origin)||!current(rev))throw Error('account_changed');
  const c=new AbortController();controllers.add(c);const timeout=setTimeout(()=>c.abort(),20000);
  try{
   const headers={Accept:'application/json',Authorization:'Bearer '+bound};
   const options={method:isReconcile?'POST':'GET',headers,credentials:'omit',cache:'no-store',redirect:'error',signal:c.signal};
   if(isReconcile){headers['Content-Type']='application/json';options.body='{}';}
   const response=await fetch(API+'/'+id+(isReconcile?'/reconcile':''),options);
   if(!current(rev))throw Error('account_changed');
   if(response.status===401){clear('Сессия завершена. Войдите в кабинет для проверки своего заказа.');login.hidden=false;throw Error('auth_required');}
   if(response.status===404)throw Error('not_found');
   if(!response.ok||!(response.headers.get('content-type')||'').includes('application/json'))throw Error('unavailable');
   const raw=await response.text();if(raw.length>65536)throw Error('invalid_response');
   const data=JSON.parse(raw);if(!current(rev))throw Error('account_changed');return valid(data);
  }finally{clearTimeout(timeout);controllers.delete(c);}
 }
 async function load(isReconcile=false){
  if(busy||!id)return;
  accountCheck();
  const t=token();
  if(!t){clear('Войдите в кабинет, чтобы проверить свой заказ.');login.hidden=false;return;}
  if(isReconcile&&(!order||!order.can_reconcile))return;
  bound=t;const rev=++generation;busy=true;login.hidden=true;
  if(!isReconcile){order=null;card.replaceChildren();delete card.dataset.orderId;}
  render();status.textContent=isReconcile?'Проверяем подтверждение у платёжного сервиса…':'Загружаем данные вашего заказа…';
  try{
   order=await request(isReconcile,rev);
   status.textContent=isReconcile?'Статус проверен по ответу платёжного сервиса.':'Показан последний сохранённый статус. Проверка у банка выполняется по кнопке.';
   show.textContent='Обновить карточку заказа';render();
  }catch(e){
   if(rev!==generation)return;
   if(e.message==='not_found'){order=null;card.replaceChildren();delete card.dataset.orderId;status.textContent='Заказ не найден в этом аккаунте. Войдите в аккаунт, в котором оформляли оплату.';login.hidden=false;}
   else if(current(rev))status.textContent=order?'Не удалось обновить статус. Показаны последние полученные данные. Не повторяйте платёж без сверки.':'Статус сейчас не подтверждён. Повторите проверку позже; новый платёж не создавался.';
   else clear('Аккаунт изменился. Откройте заказ заново после входа в нужный аккаунт.');
  }finally{if(rev===generation){busy=false;render();}}
 }
 show.addEventListener('click',()=>load(false));reconcile.addEventListener('click',()=>load(true));
 window.addEventListener('storage',e=>{if(e.key==='dd_token'||e.key===null)accountCheck();});
 window.addEventListener('pageshow',accountCheck);window.addEventListener('pagehide',()=>clear('Откройте заказ заново.'));
 document.addEventListener('visibilitychange',accountCheck);setInterval(accountCheck,800);
 // Ignore success/cancel/paid flags and scrub unrelated query/fragment data.
 try{history.replaceState(null,'',location.pathname+(id?'?order='+id:''));}catch{}
 if(!id){show.hidden=true;login.hidden=true;title.textContent='Номер заказа не определён';status.textContent='Откройте точную ссылку своего заказа из кабинета. Платёж по этому адресу не проверялся.';return;}
 if(!ORIGINS.has(location.origin)){show.hidden=true;login.hidden=true;status.textContent='Откройте заказ на сайте ДалДобро.';return;}
 if(token())load(false);else{status.textContent='Войдите в кабинет, чтобы проверить свой заказ.';login.hidden=false;}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
