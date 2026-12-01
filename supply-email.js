/* Account-scoped email opt-in. Recipients come only from verified server identity. */
(function(global){
'use strict';
const ORIGINS=new Set(['https://daldobro.ru','https://www.daldobro.ru']);
const API='https://app.daldobro.ru/cabinet-api/v1/supplies/';
const statusLabels={paused:'Приостановлено: нет оплаченного доступа',queued:'В очереди на отправку',sent:'Отправлено почтовым сервисом',failed:'Не удалось отправить',unknown:'Результат отправки уточняется',cancelled:'Отправка отменена'};
const reasons={email_not_configured:'Отправка писем временно недоступна. Уведомления остаются в кабинете.',supply_archived:'Поставка в архиве. Новые письма не отправляются.',inbox_subscription_disabled:'Общая подписка на изменения выключена. Новые письма не отправляются.',supply_changed:'Редакция или состояние поставки изменились. Для писем по новым настройкам нужно снова подтвердить согласие.',inbox_subscription_changed:'Настройки общей подписки изменились. Для писем по новым настройкам нужно снова подтвердить согласие.',account_email_changed:'Почта аккаунта изменилась. Для писем на новый адрес нужно снова подтвердить согласие.'};
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=String(text);if(cls)e.className=cls;return e;};
const token=()=>{try{return localStorage.getItem('dd_token')||'';}catch{return '';}};
function mount({root,supply,stillCurrent}){
 if(!root||!/^sup_[a-f0-9]{32}$/.test(supply?.id)||typeof stillCurrent!=='function')throw new Error('Invalid email panel');
 const bound=token();let subscription=null,data=null,busy=false,closed=false,controller=null,generation=0;
 const heading=el('h4','Письма об изменениях'),hint=el('p','Получатель — подтверждённая почта вашего аккаунта. Отправка включается отдельно от уведомлений в кабинете.','small');
 const status=el('p','','cabinet-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const body=el('div'),load=el('button','Загрузить настройки email','history-btn');load.type='button';load.dataset.emailAction='load';
 root.className='email-delivery server-history';root.replaceChildren(heading,hint,load,status,body);
 const alive=()=>!closed&&root.isConnected&&stillCurrent()&&bound!==''&&token()===bound;
 function disable(v){busy=v;load.disabled=v;body.querySelectorAll('button,input').forEach(e=>e.disabled=v);}
 function say(text){status.textContent=text;}
 function destroy(){closed=true;generation++;controller?.abort();observer.disconnect();global.removeEventListener('storage',onStorage);}
 const observer=new MutationObserver(()=>{if(!root.isConnected)destroy();});
 observer.observe(document.body,{childList:true,subtree:true});
 const onStorage=event=>{if(event.key==='dd_token'||event.key===null){destroy();root.replaceChildren();}};
 global.addEventListener('storage',onStorage);
 function valid(r){
  const s=r?.email_subscription;
  return r&&r.id===supply.id&&r.version===supply.version&&r.lifecycle?.generation===supply.lifecycle?.generation&&
   s&&typeof s.enabled==='boolean'&&typeof s.consent_enabled==='boolean'&&(!s.enabled||s.consent_enabled)&&typeof s.paused==='boolean'&&
   Number.isSafeInteger(s.revision)&&s.revision>=0&&s.inbox_subscription_revision===subscription?.revision&&
   typeof r.capabilities?.email?.configured==='boolean'&&Array.isArray(r.deliveries)&&r.deliveries.length<=50;
 }
 function render(r){
  if(!valid(r))throw new Error('Настройки изменились. Обновите общие настройки и уведомления поставки, затем проверьте email.');
  data=r;body.replaceChildren();
  const s=r.email_subscription,configured=r.capabilities.email.configured;
  const recipient=typeof s.recipient==='string'&&s.recipient.length<=254&&!/[\x00-\x1f]/.test(s.recipient)?s.recipient:'';
  body.append(el('p',s.enabled?'Email-уведомления включены':s.consent_enabled?'Согласие на email сохранено; отправка приостановлена.':'Email-уведомления выключены'));
  if(s.paused===true)body.append(el('p','Отправка приостановлена: нет оплаченного доступа. Ваше согласие на письма сохранено.','small'));
  if(recipient)body.append(el('p','Почта аккаунта: '+recipient,'small'));
  if(reasons[s.reason])body.append(el('p',reasons[s.reason],'small'));
  if(subscription?.enabled!==true)body.append(el('p','Чтобы получать новые письма, сначала включите общую подписку на изменения поставки.','small'));
  if(s.consent_enabled){
   const stop=el('button','Отключить email-уведомления','history-btn');stop.type='button';stop.dataset.emailAction='disable';
   stop.addEventListener('click',()=>perform(false));body.append(stop);
   body.append(el('p','Новые письма перестанут добавляться в очередь. Уже переданное почтовому сервису письмо отозвать нельзя.','small'));
  }
  if(!s.enabled&&configured&&subscription?.enabled===true&&supply.lifecycle?.archived!==true&&recipient.includes('@')){
   const label=el('label',null,'doc-check'),consent=el('input');consent.type='checkbox';consent.dataset.emailConsent='';
   label.append(consent,el('span','Согласен получать письма об изменениях этой поставки на почту аккаунта с текущими настройками'));
   const enable=el('button',s.consent_enabled?'Подтвердить новые настройки email':'Включить email-уведомления','history-btn');enable.type='button';enable.dataset.emailAction='enable';
   enable.addEventListener('click',()=>{if(!consent.checked){say('Подтвердите согласие на письма по этой поставке.');return;}perform(true);});
   body.append(label,enable);
  }else if(configured&&subscription?.enabled===true&&!recipient.includes('@')){
   body.append(el('p','Для писем нужна подтверждённая почта аккаунта.','small'));
  }
  if(r.deliveries.length){
   body.append(el('h4','Последние отправки'));
   const list=el('ul');
   for(const delivery of r.deliveries.slice(0,10)){
    const label=statusLabels[delivery?.status]||'Статус отправки уточняется';
    const stamp=delivery?.sent_observed_at||delivery?.queued_at,when=typeof stamp==='string'&&Number.isFinite(Date.parse(stamp))?new Date(stamp).toLocaleString('ru-RU'):'';
    list.append(el('li',label+(when?' · '+when:'')));
   }
   body.append(list);
  }
 }
 async function perform(enabled){
  if(busy||!alive())return;
  if(!subscription){say('Сначала откройте общие настройки и уведомления поставки.');return;}
  if(enabled!==undefined&&!data){say('Сначала проверьте текущее состояние email.');return;}
  if(enabled===true&&(subscription.enabled!==true||data.capabilities.email.configured!==true)){say('Сначала включите доступную подписку на изменения.');return;}
  const ownGeneration=++generation,abort=new AbortController();controller=abort;
  const current=()=>alive()&&ownGeneration===generation;
  disable(true);const timer=setTimeout(()=>abort.abort(),25000);
  try{
   if(!ORIGINS.has(location.origin))throw new Error('Откройте кабинет на сайте ДалДобро.');
   const headers={Authorization:'Bearer '+bound,Accept:'application/json'};
   const options={method:enabled===undefined?'GET':'POST',headers,cache:'no-store',credentials:'omit',redirect:'error',signal:abort.signal};
   if(enabled!==undefined){
    headers['Content-Type']='application/json';
    options.body=JSON.stringify({expected_version:supply.version,expected_generation:supply.lifecycle.generation,expected_subscription_revision:subscription.revision,expected_delivery_revision:data.email_subscription.revision,enabled,consent:enabled===true});
   }
   const response=await fetch(API+encodeURIComponent(supply.id)+'/delivery/email',options);
   if(!current())return;
   if(!response.ok)throw new Error(response.status===401?'Войдите в аккаунт заново.':response.status===409?'Настройки изменились. Обновите общие настройки и проверьте email.':response.status===404?'Канал email пока недоступен.':'Сервис email временно недоступен. Проверьте настройки позже.');
   if(!(response.headers.get('content-type')||'').includes('application/json'))throw new Error('Не удалось прочитать настройки email.');
   const raw=await response.text();if(!current())return;
   if(raw.length>65536)throw new Error('Не удалось прочитать настройки email.');
   let result;try{result=JSON.parse(raw);}catch{throw new Error('Не удалось прочитать настройки email.');}
   render(result);load.textContent='Обновить настройки email';say(enabled===undefined?'Настройки email загружены.':'Настройки email сохранены.');
  }catch(error){
   if(current()){
    // Never retry a mutation from stale UI. A fresh GET must establish its outcome.
    data=null;body.replaceChildren();load.textContent='Проверить состояние email';
    const text=error.name==='AbortError'?'Ответ не получен.':error.message;
    say(enabled===undefined?text:'Результат изменения не подтверждён. '+text+' Нажмите «Проверить состояние email» перед новым изменением.');
   }
  }finally{clearTimeout(timer);if(current()){controller=null;disable(false);}}
 }
 load.addEventListener('click',()=>perform());
 return {setSubscription(value){
   if(!alive())return;
   const validValue=value&&Number.isSafeInteger(value.revision)&&value.revision>=0&&typeof value.enabled==='boolean';
   const next=validValue?{revision:value.revision,enabled:value.enabled}:null;
   if(next&&subscription&&next.revision===subscription.revision&&next.enabled===subscription.enabled)return;
   generation++;controller?.abort();controller=null;subscription=next;data=null;body.replaceChildren();disable(false);
   if(!next){say('Обновите общие настройки и уведомления поставки.');return;}
   say('Загружаем настройки email…');perform();
  },destroy};
}
global.DalDobroSupplyEmail={mount};
})(window);
