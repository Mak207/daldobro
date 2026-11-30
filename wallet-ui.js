/* Owner-scoped balance and explicit billing controls. Never starts or retries automatically. */
(function(global){
'use strict';
const BASE='https://app.daldobro.ru/cabinet-api/v1';
const ORIGINS=new Set(['https://daldobro.ru','https://www.daldobro.ru']);
const states={pricing_unconfirmed:'Условия оплаты ещё не назначены. Списаний нет.',billing_disabled:'Списание за доступ пока выключено.',not_started:'Доступ ещё не запущен.',active:'Доступ активен.',paused_insufficient:'Доступ приостановлен: недостаточно средств.',paused:'Доступ приостановлен.',policy_consent_required:'Для продолжения нужно подтвердить новые условия.',review_required:'Состояние баланса проверяется.'};
const kinds={welcome:'Приветственный бонус',topup:'Пополнение',daily_access:'Доступ за сутки',refund:'Возврат'};
const payStates={pending:'Ожидаем оплату',succeeded:'Оплата подтверждена',canceled:'Оплата отменена',unknown:'Статус оплаты уточняется',test_confirmed:'Тестовый платёж',refunded:'Возврат подтверждён',review_required:'Нужна сверка платежа'};
const receiptStates={unknown:'Регистрация чека не подтверждена',pending:'Чек регистрируется',succeeded:'Регистрация чека подтверждена',canceled:'Регистрация чека отменена'};
const deliveryStates={not_started:'Зачисление ещё не подтверждено',unknown:'Зачисление уточняется',delivered:'Зачисление на баланс подтверждено',test_only:'Тест без зачисления на рабочий баланс',review_required:'Зачисление требует сверки'};
const money=value=>Number.isSafeInteger(value)?new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(value/100):'Не указано';
const token=()=>{try{return localStorage.getItem('dd_token')||'';}catch{return '';}};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const policyPattern=/^[a-zA-Z0-9_.-]{1,160}$/;
function el(name,text,cls){const node=document.createElement(name);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;}
function amount(text){const value=String(text).trim().replace(',','.');if(!/^(?:0|[1-9][0-9]{0,7})(?:\.[0-9]{1,2})?$/.test(value))return null;const [whole,fraction='']=value.split('.');const n=Number(whole)*100+Number(fraction.padEnd(2,'0'));return Number.isSafeInteger(n)&&n>0?n:null;}
function checkout(value){try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&['yoomoney.ru','securepayments.tinkoff.ru'].includes(url.hostname)?url.href:null;}catch{return null;}}
function orderValue(order){
 if(!order||!/^ord_[a-f0-9]{32}$/.test(order.id)||order.plan!=='wallet_topup'||order.currency!=='RUB'||amount(order.amount)===null||!Object.hasOwn(payStates,order.payment_state)||!Object.hasOwn(receiptStates,order.receipt_state)||!Object.hasOwn(deliveryStates,order.delivery_state)||!['test','live'].includes(order.environment)||typeof order.can_reconcile!=='boolean'||order.paid!==(order.environment==='live'&&order.payment_state==='succeeded'))throw Error('invalid_response');
 if(order.delivery_state==='delivered'&&order.delivery_reference!=='wallet:'+order.id)throw Error('invalid_response');
 return order;
}
function walletValue(wallet){
 if(!wallet||wallet.currency!=='RUB'||!Number.isSafeInteger(wallet.balance_kopecks)||!Number.isSafeInteger(wallet.cash_kopecks)||!Number.isSafeInteger(wallet.bonus_kopecks)||wallet.balance_kopecks!==wallet.cash_kopecks+wallet.bonus_kopecks||typeof wallet.pricing_confirmed!=='boolean'||typeof wallet.charging_enabled!=='boolean'||typeof wallet.topup_enabled!=='boolean'||typeof wallet.auto_renew!=='boolean'||!policyPattern.test(wallet.policy_id))throw Error('invalid_response');
 if(wallet.pricing_confirmed&&(!Number.isSafeInteger(wallet.daily_cost_kopecks)||wallet.daily_cost_kopecks<=0))throw Error('invalid_response');
 return wallet;
}
function journalValue(value){
 if(!value||value.v!==1||!['start','pause','topup'].includes(value.action)||!value.body||!uuid.test(value.body.request_id))return null;
 const b=value.body,keys=Object.keys(b).sort().join(',');
 if(value.action==='pause')return keys==='request_id'?value:null;
 if(b.accepted_terms!==true||!policyPattern.test(b.policy_id))return null;
 if(value.action==='start')return keys==='accepted_terms,policy_id,request_id'?value:null;
 return keys==='accepted_terms,amount_kopecks,email,policy_id,request_id'&&Number.isSafeInteger(b.amount_kopecks)&&b.amount_kopecks>0&&b.amount_kopecks<=1000000000&&typeof b.email==='string'&&b.email.length<=254?value:null;
}
function mount(root){
 if(root.dataset.walletMounted)return;root.dataset.walletMounted='true';root.classList.add('wallet-panel');
 let epoch=0,bound='',journalKey='',pending=null,wallet=null,ledger=null,orders=[],selectedOrder=null,busy=false,disposed=false;
 const controllers=new Set();
 const heading=el('h2','Баланс и доступ'),note=el('p','Баланс общий для аккаунта. Поставки и документы остаются в кабинете.'),open=el('button','Показать баланс и историю'),status=el('p'),out=el('div'),actions=el('div',undefined,'wallet-actions'),orderRoot=el('div');
 open.type='button';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 root.replaceChildren(heading,note,open,status,out,actions,orderRoot);
 function current(rev=epoch){return root.isConnected&&!disposed&&!!bound&&token()===bound&&rev===epoch;}
 function reset(message){
  epoch++;for(const c of controllers)c.abort();controllers.clear();bound='';journalKey='';pending=null;wallet=null;ledger=null;orders=[];selectedOrder=null;busy=false;
  out.replaceChildren();actions.replaceChildren();orderRoot.replaceChildren();open.disabled=false;open.textContent='Показать баланс и историю';root.removeAttribute('aria-busy');status.textContent=message||'';
 }
 function checkIdentity(){if(bound&&token()!==bound){forget();reset('Аккаунт изменился. Откройте баланс заново.');}}
 function remember(value){
  if(!journalKey||!current())throw Error('account_changed');
  const encoded=JSON.stringify(value);
  try{sessionStorage.setItem(journalKey,encoded);if(sessionStorage.getItem(journalKey)!==encoded)throw Error('storage');}
  catch{throw Error('journal_unavailable');}
  pending=value;
 }
 function forget(){
  if(journalKey){try{sessionStorage.removeItem(journalKey);}catch{}}
  pending=null;
 }
 async function bindJournal(rev){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(bound));
  if(!current(rev))throw Error('account_changed');
  journalKey='dd_wallet_request_v1:'+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  try{const previous=sessionStorage.getItem('dd_wallet_request_owner');if(previous&&/^dd_wallet_request_v1:[a-f0-9]{64}$/.test(previous)&&previous!==journalKey)sessionStorage.removeItem(previous);sessionStorage.setItem('dd_wallet_request_owner',journalKey);const raw=sessionStorage.getItem(journalKey);pending=raw&&raw.length<4096?journalValue(JSON.parse(raw)):null;}catch{pending=null;}
 }
 async function request(path,body,rev){
  if(!ORIGINS.has(location.origin)||!current(rev))throw Error('account_changed');
  const c=new AbortController();controllers.add(c);const timeout=setTimeout(()=>c.abort(),25000);
  try{
   const headers={Authorization:'Bearer '+bound,Accept:'application/json'};
   const options={method:body===undefined?'GET':'POST',headers,credentials:'omit',cache:'no-store',redirect:'error',signal:c.signal};
   if(body!==undefined){headers['Content-Type']='application/json';options.body=JSON.stringify(body);}
   const response=await fetch(BASE+path,options);
   if(!current(rev))throw Error('account_changed');
   if(!(response.headers.get('content-type')||'').includes('application/json'))throw Error('invalid_response');
   const text=await response.text();if(text.length>131072)throw Error('invalid_response');
   let data;try{data=JSON.parse(text);}catch{throw Error('invalid_response');}
   if(!current(rev))throw Error('account_changed');
   if(!response.ok){const error=Error(data?.error?.code||'unavailable');error.http=response.status;error.orderId=data?.error?.order_id;throw error;}
   return data;
  }finally{clearTimeout(timeout);controllers.delete(c);}
 }
 async function fetchData(rev){
  const [w,l]=await Promise.all([request('/wallet',undefined,rev),request('/wallet/ledger',undefined,rev)]);
  wallet=walletValue(w);
  if(l.currency!=='RUB'||!Array.isArray(l.entries))throw Error('invalid_response');ledger=l;
  // Read the existing active order before ever offering another top-up.
  if(wallet.topup_enabled||selectedOrder||pending?.action==='topup'){
   const list=await request('/payment-orders',undefined,rev);
   if(!Array.isArray(list.orders)||list.orders.length>100)throw Error('invalid_response');
   orders=list.orders.filter(o=>o.plan==='wallet_topup').map(orderValue);
   selectedOrder=orders.find(o=>o.id===selectedOrder?.id)||orders.find(o=>['pending','unknown','review_required'].includes(o.payment_state))||orders[0]||null;
  }else orders=[];
 }
 function actionButton(label,action,callback){
  const button=el('button',label);button.type='button';button.dataset.walletAction=action;button.disabled=busy;button.addEventListener('click',callback);return button;
 }
 function consent(labelText,attribute){
  const label=el('label',undefined,'wallet-consent'),input=el('input');input.type='checkbox';input.setAttribute(attribute,'');input.disabled=busy;label.append(input,document.createTextNode(labelText));return {label,input};
 }
 function canRetry(){
  if(!wallet||!pending)return false;
  if(pending.action==='pause')return wallet.auto_renew||wallet.pricing_confirmed;
  if(wallet.policy_id!==pending.body.policy_id||wallet.pricing_confirmed!==true)return false;
  return pending.action==='start'?wallet.charging_enabled===true:wallet.topup_enabled===true;
 }
 function renderActions(){
  actions.replaceChildren();
  if(!wallet)return;
  if(pending){
   actions.append(el('p','Предыдущий запрос ещё не подтверждён. Повтор использует тот же идентификатор и те же параметры.','wallet-state'));
   if(canRetry())actions.append(actionButton('Повторить тот же запрос','retry',()=>sendPending()));
   else actions.append(el('p','Условия изменились или операция сейчас недоступна. Обновите баланс и проверьте свой заказ; новый платёж не создаётся.'));
   return;
  }
  if(wallet.auto_renew===true){
   actions.append(el('p','Автопродление включено. Остановка сохранит уже предоставленный период доступа.'));
   actions.append(actionButton('Остановить автопродление','pause',()=>begin('pause',{})));
  }
  if((wallet.auto_renew!==true||wallet.state==='policy_consent_required')&&wallet.pricing_confirmed===true&&wallet.charging_enabled===true&&wallet.review_required!==true){
   const block=el('section'),check=consent('Согласен с условиями доступа и списанием '+money(wallet.daily_cost_kopecks)+' за каждые 24 часа','data-wallet-start-consent');
   block.append(el('h3',wallet.state==='active'?'Автопродление доступа':'Включить доступ'));
   block.append(el('p','Автопродление работает при достаточном балансе. Пропущенные сутки не создают долг.'));
   if(wallet.welcome_granted!==true&&Number.isSafeInteger(wallet.welcome_kopecks)&&wallet.welcome_kopecks>0)block.append(el('p','Бонус при первом включении: '+money(wallet.welcome_kopecks)+'.'));
   const offer=el('a','Условия оферты');offer.href='https://daldobro.ru/oferta.html';block.append(offer,check.label);
   block.append(actionButton(wallet.state==='active'?'Включить автопродление':'Включить доступ','start',()=>{
    if(!check.input.checked){status.textContent='Подтвердите согласие с условиями доступа.';check.input.focus();return;}
    begin('start',{policy_id:wallet.policy_id,accepted_terms:true});
   }));actions.append(block);
  }
  const active=[...orders,...(selectedOrder?[selectedOrder]:[])].some(o=>['pending','unknown','review_required'].includes(o.payment_state));
  if(wallet.pricing_confirmed===true&&wallet.topup_enabled===true&&!active&&Number.isSafeInteger(wallet.topup_min_kopecks)&&Number.isSafeInteger(wallet.topup_max_kopecks)&&wallet.topup_min_kopecks>0&&wallet.topup_max_kopecks>=wallet.topup_min_kopecks){
   const form=el('form',undefined,'wallet-topup');form.noValidate=true;
   const title=el('h3','Пополнить баланс'),limit=el('p','От '+money(wallet.topup_min_kopecks)+' до '+money(wallet.topup_max_kopecks)+'.');
   const sumLabel=el('label','Сумма пополнения, ₽'),sum=el('input');sum.type='text';sum.inputMode='decimal';sum.autocomplete='off';sum.maxLength=12;sum.required=true;sum.dataset.walletAmount='';sumLabel.append(sum);
   const emailLabel=el('label','Email для чека'),email=el('input');email.type='email';email.autocomplete='email';email.maxLength=254;email.required=true;email.dataset.walletEmail='';emailLabel.append(email);
   const check=consent('Согласен с условиями пополнения и офертой','data-wallet-topup-consent');
   const offer=el('a','Оферта');offer.href='https://daldobro.ru/oferta.html';
   const submit=actionButton('Создать платёж на пополнение','topup',()=>form.requestSubmit());sum.disabled=email.disabled=busy;
   form.append(title,limit,sumLabel,emailLabel,offer,check.label,submit);
   form.addEventListener('submit',event=>{
    event.preventDefault();if(busy||!current())return checkIdentity();
    const n=amount(sum.value),address=email.value.trim();
    if(n===null||n<wallet.topup_min_kopecks||n>wallet.topup_max_kopecks){status.textContent='Укажите сумму в пределах от '+money(wallet.topup_min_kopecks)+' до '+money(wallet.topup_max_kopecks)+', не больше двух знаков после запятой.';sum.focus();return;}
    if(!email.checkValidity()||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)){status.textContent='Укажите корректный email для чека.';email.focus();return;}
    if(!check.input.checked){status.textContent='Подтвердите согласие с условиями пополнения.';check.input.focus();return;}
    begin('topup',{amount_kopecks:n,email:address,accepted_terms:true,policy_id:wallet.policy_id});
   });actions.append(form);
  }else if(active)actions.append(el('p','У вас есть незавершённое пополнение. Проверьте его статус перед новым платежом.'));
 }
 function renderOrder(){
  orderRoot.replaceChildren();if(!selectedOrder)return;
  const order=selectedOrder,card=el('article',undefined,'wallet-order');card.dataset.walletOrder=order.id;
  card.append(el('h3','Пополнение баланса'),el('strong',money(amount(order.amount))));
  const dl=el('dl');for(const [label,value]of [['Оплата',payStates[order.payment_state]],['Чек',receiptStates[order.receipt_state]],['Баланс',deliveryStates[order.delivery_state]]])dl.append(el('dt',label),el('dd',value));card.append(dl);
  if(order.environment==='test')card.append(el('p','Тестовый платёж. Реальные средства на баланс не зачисляются.'));
  const url=order.payment_state==='pending'?checkout(order.checkout_url):null;
  if(url){const link=el('a','Перейти к оплате');link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.referrerPolicy='no-referrer';link.dataset.walletCheckout='';card.append(link);}
  card.append(el('p','Возврат с платёжной страницы не подтверждает оплату. Проверяйте статус заказа здесь.','small'));
  card.append(actionButton(order.can_reconcile?'Проверить оплату и зачисление':'Обновить сведения о заказе',order.can_reconcile?'reconcile':'order-read',()=>inspectOrder(order.id,order.can_reconcile)));
  if(order.payment_state==='unknown'&&!order.can_reconcile)card.append(el('p','Номер платежа уточняется. Не оплачивайте повторно; нужна сверка с поддержкой.'));
  orderRoot.append(card);
 }
 function render(){
  out.replaceChildren();open.disabled=busy;root.setAttribute('aria-busy',busy?'true':'false');
  if(wallet){
   const summary=el('div',undefined,'wallet-summary');summary.append(el('strong',money(wallet.balance_kopecks),'wallet-total'));
   const dl=el('dl');for(const [label,value]of [['Собственные средства',wallet.cash_kopecks],['Бонусы',wallet.bonus_kopecks]])dl.append(el('dt',label),el('dd',money(value)));summary.append(dl);out.append(summary);
   out.append(el('p',wallet.pricing_confirmed!==true?states.pricing_unconfirmed:states[wallet.state]||'Состояние доступа уточняется.','wallet-state'));
   if(wallet.pricing_confirmed&&wallet.charging_enabled)out.append(el('p','Стоимость доступа за сутки: '+money(wallet.daily_cost_kopecks)+'.'),el('p','Суточный доступ включает автоматический мониторинг и уведомления по поставкам. Кабинет, расчёты и сохранённые данные доступны и при паузе.'));
   if(wallet.access_until&&Number.isSafeInteger(wallet.access_until))out.append(el('p','Доступ до '+new Date(wallet.access_until*1000).toLocaleString('ru-RU')+'.'));
   if(wallet.review_required&&wallet.state!=='review_required')out.append(el('p',states.review_required));
   out.append(el('p','Просмотр баланса и истории не запускает оплату.','small'),el('h3','История баланса'));
   if(ledger&&!ledger.entries.length)out.append(el('p','Операций по балансу пока нет.'));
   else if(ledger){
    const list=el('ol',undefined,'wallet-ledger');
    for(const row of ledger.entries.slice(0,100)){
     const delta=row.cash_delta_kopecks+row.bonus_delta_kopecks;if(!Number.isSafeInteger(row.cash_delta_kopecks)||!Number.isSafeInteger(row.bonus_delta_kopecks)||!Number.isSafeInteger(delta)||!Number.isSafeInteger(row.balance_after_kopecks))continue;
     const li=el('li');li.append(el('strong',kinds[row.kind]||'Операция по балансу'),el('span',(delta>0?'+':'')+money(delta)));
     if(Number.isSafeInteger(row.created_at))li.append(el('time',new Date(row.created_at*1000).toLocaleString('ru-RU')));
     li.append(el('span','Остаток: '+money(row.balance_after_kopecks),'small'));list.append(li);
    }out.append(list);
   }
  }
  renderActions();renderOrder();
 }
 function failure(error){
  if(error.http===401||error.http===403)return 'Войдите в кабинет заново.';
  if(error.message==='journal_unavailable')return 'Не удалось сохранить запрос для безопасного повтора. Разрешите хранение данных этой вкладки и повторите действие.';
  const texts={wallet_policy_changed:'Условия доступа изменились. Обновите баланс и подтвердите актуальные условия.',wallet_review_required:'Баланс требует сверки. Новые списания не выполняются.',active_order_exists:'У вас уже есть незавершённый платёж. Обновите баланс и проверьте заказ.',consent_required:'Подтвердите согласие с условиями.',invalid_topup_amount:'Сумма не соответствует условиям пополнения.',payment_not_connected:'Пополнение сейчас недоступно.',wallet_charging_disabled:'Списания сейчас выключены.',wallet_policy_unconfirmed:states.pricing_unconfirmed};
  return texts[error.message]||(pending?'Ответ на запрос не получен. Не создавайте новый платёж: повторите тот же запрос.':'Баланс сейчас недоступен. Попробуйте ещё раз.');
 }
 async function load(){
  if(busy||disposed)return;checkIdentity();const t=token();
  if(!t){reset('Войдите в кабинет, чтобы увидеть баланс.');return;}
  if(!ORIGINS.has(location.origin)){reset('Откройте кабинет на сайте ДалДобро.');return;}
  if(bound&&bound!==t)reset();bound=t;const rev=++epoch;busy=true;wallet=null;ledger=null;orders=[];selectedOrder=null;render();status.textContent='Загружаем баланс…';
  try{await bindJournal(rev);await fetchData(rev);if(current(rev)){status.textContent='Баланс обновлён.';open.textContent='Обновить баланс и историю';}}
  catch(error){if(current(rev)){if(error.http===401||error.http===403)forget();wallet=null;ledger=null;orders=[];selectedOrder=null;status.textContent=failure(error);}}
  finally{if(current(rev)){busy=false;render();}else if(rev===epoch)checkIdentity();}
 }
 async function begin(action,body){
  if(busy||pending||!current())return checkIdentity();
  const permitted=action==='pause'?wallet?.auto_renew===true:action==='start'?wallet?.pricing_confirmed&&wallet.charging_enabled:wallet?.pricing_confirmed&&wallet.topup_enabled&&![...orders,...(selectedOrder?[selectedOrder]:[])].some(o=>['pending','unknown','review_required'].includes(o.payment_state));
  if(!permitted)return;
  try{remember({v:1,action,body:{request_id:crypto.randomUUID(),...body},saved_at:Date.now()});}
  catch(error){status.textContent=failure(error);return;}
  await sendPending();
 }
 async function sendPending(){
  if(busy||!current()||!pending||!canRetry())return;
  const operation=pending,rev=epoch;busy=true;render();status.textContent='Выполняем запрос…';
  let accepted=false,message='';
  try{
   const path='/wallet/'+({start:'start',pause:'pause',topup:'topups'}[operation.action]);
   const data=await request(path,operation.body,rev);
   if(operation.action==='topup')selectedOrder=orderValue(data);else wallet=walletValue(data);
   accepted=true;forget();await fetchData(rev);
   message=operation.action==='topup'?'Заказ на пополнение создан. Оплата ещё не подтверждена.':operation.action==='pause'?'Автопродление остановлено. Оплаченный период сохранён.':'Настройки доступа обновлены.';
  }catch(error){
   if(current(rev)){
    // A definite validation/auth rejection may be corrected; network/5xx retains exact id/body.
    if(!accepted&&error.http>=400&&error.http<500&&![408,429].includes(error.http)){
     forget();
     if(error.orderId&&/^ord_[a-f0-9]{32}$/.test(error.orderId)){
      try{selectedOrder=orderValue(await request('/payment-orders/'+error.orderId,undefined,rev));}catch{}
     }
    }
    message=accepted?'Запрос выполнен. Обновите баланс, чтобы увидеть результат.':failure(error);
    if(error.http===401||error.http===403){wallet=null;ledger=null;orders=[];selectedOrder=null;}
   }
  }finally{if(current(rev)){busy=false;render();status.textContent=message;}else if(rev===epoch)checkIdentity();}
 }
 async function inspectOrder(id,reconcile){
  if(busy||!current()||!/^ord_[a-f0-9]{32}$/.test(id))return checkIdentity();
  const rev=epoch;busy=true;render();status.textContent='Проверяем заказ…';let message='';
  try{
   selectedOrder=orderValue(await request('/payment-orders/'+id+(reconcile?'/reconcile':''),reconcile?{}:undefined,rev));
   if(selectedOrder.id!==id)throw Error('invalid_response');
   await fetchData(rev);message='Статус заказа проверен.';
  }catch(error){message='Статус сейчас не подтверждён. Не создавайте повторный платёж.';if(error.http===401||error.http===403){wallet=null;ledger=null;orders=[];selectedOrder=null;message='Войдите в кабинет заново.';}}
  finally{if(current(rev)){busy=false;render();status.textContent=message;}else if(rev===epoch)checkIdentity();}
 }
 function storage(event){if(event.key==='dd_token'||event.key===null)checkIdentity();}
 function pagehide(){reset();}
 function destroy(){disposed=true;reset();global.removeEventListener('storage',storage);global.removeEventListener('focus',checkIdentity);global.removeEventListener('hashchange',checkIdentity);document.removeEventListener('visibilitychange',checkIdentity);global.removeEventListener('pagehide',pagehide);}
 open.addEventListener('click',load);global.addEventListener('storage',storage);global.addEventListener('focus',checkIdentity);global.addEventListener('hashchange',checkIdentity);document.addEventListener('visibilitychange',checkIdentity);global.addEventListener('pagehide',pagehide);
 return {refresh:load,destroy};
}
global.DalDobroWallet={mount};
function boot(){document.querySelectorAll('[data-wallet]').forEach(mount);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})(window);
