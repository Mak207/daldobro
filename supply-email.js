/* Account-scoped email opt-in. Recipients come only from verified server identity. */
(function(global){
'use strict';
const ORIGINS=new Set(['https://daldobro.ru','https://www.daldobro.ru']);
const API='https://app.daldobro.ru/cabinet-api/v1/supplies/';
const statusLabels={paused:'Приостановлено: нет оплаченного доступа',queued:'В очереди на отправку',sent:'Отправлено почтовым сервисом',failed:'Не удалось отправить',unknown:'Результат отправки уточняется',cancelled:'Отправка отменена'};
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=String(text);if(cls)e.className=cls;return e;};
const token=()=>{try{return localStorage.getItem('dd_token')||'';}catch{return '';}};
function mount({root,supply,stillCurrent}){
 if(!root||!/^sup_[a-f0-9]{32}$/.test(supply?.id)||typeof stillCurrent!=='function')throw new Error('Invalid email panel');
 const bound=token();let subscription=null,data=null,busy=false,closed=false,controller=null;
 const heading=el('h4','Письма об изменениях'),hint=el('p','Получатель — подтверждённая почта вашего аккаунта. Отправка включается отдельно от уведомлений в кабинете.','small');
 const status=el('p','','cabinet-status');status.setAttribute('role','status');
 const body=el('div'),load=el('button','Настроить email-уведомления','history-btn');load.type='button';
 root.className='email-delivery server-history';root.replaceChildren(heading,hint,load,status,body);
 const alive=()=>!closed&&root.isConnected&&stillCurrent()&&bound!==''&&token()===bound;
 function disable(v){busy=v;load.disabled=v;body.querySelectorAll('button,input').forEach(e=>e.disabled=v);}
 function say(text){status.textContent=text;}
 function destroy(){closed=true;controller?.abort();observer.disconnect();global.removeEventListener('storage',onStorage);}
 const observer=new MutationObserver(()=>{if(!root.isConnected)destroy();});
 observer.observe(document.body,{childList:true,subtree:true});
 const onStorage=event=>{if(event.key==='dd_token'||event.key===null){destroy();root.replaceChildren();}};
 global.addEventListener('storage',onStorage);
 function valid(r){
  return r&&r.id===supply.id&&r.version===supply.version&&r.lifecycle?.generation===supply.lifecycle?.generation&&
   r.email_subscription&&typeof r.email_subscription.enabled==='boolean'&&Number.isSafeInteger(r.email_subscription.revision)&&r.email_subscription.revision>=0&&
   typeof r.capabilities?.email?.configured==='boolean'&&Array.isArray(r.deliveries);
 }
 function render(r){
  if(!valid(r))throw new Error('Настройки изменились. Откройте поставку заново.');
  data=r;body.replaceChildren();
  const s=r.email_subscription,configured=r.capabilities.email.configured;
  const recipient=typeof s.recipient==='string'&&s.recipient.length<=254&&!/[\x00-\x1f]/.test(s.recipient)?s.recipient:'';
  body.append(el('p',s.enabled?'Email-уведомления включены':'Email-уведомления выключены'));
  if(s.paused===true)body.append(el('p','Отправка приостановлена: нет оплаченного доступа. Ваше согласие на письма сохранено.','small'));
  if(recipient)body.append(el('p','Почта аккаунта: '+recipient,'small'));
  if(!configured)body.append(el('p','Отправка писем пока не настроена. Уведомления остаются в кабинете.','small'));
  if(subscription?.enabled!==true)body.append(el('p','Сначала включите общую подписку на изменения поставки.','small'));
  if(s.enabled){
   const stop=el('button','Отключить email-уведомления','history-btn');stop.type='button';
   stop.addEventListener('click',()=>perform(false));body.append(stop);
   body.append(el('p','Новые письма перестанут добавляться в очередь. Уже переданное почтовому сервису письмо отозвать нельзя.','small'));
  }else if(configured&&subscription?.enabled===true&&recipient.includes('@')){
   const label=el('label',null,'doc-check'),consent=el('input');consent.type='checkbox';
   label.append(consent,el('span','Согласен получать письма об изменениях этой поставки на почту аккаунта'));
   const enable=el('button','Включить email-уведомления','history-btn');enable.type='button';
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
  if(enabled!==undefined&&!data){say('Сначала загрузите настройки email.');return;}
  if(enabled===true&&(subscription.enabled!==true||data.capabilities.email.configured!==true)){say('Сначала включите доступную подписку на изменения.');return;}
  disable(true);controller=new AbortController();const timer=setTimeout(()=>controller.abort(),25000);
  try{
   if(!ORIGINS.has(location.origin))throw new Error('Откройте кабинет на сайте ДалДобро.');
   const headers={Authorization:'Bearer '+bound,Accept:'application/json'};
   const options={method:enabled===undefined?'GET':'POST',headers,cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal};
   if(enabled!==undefined){
    headers['Content-Type']='application/json';
    options.body=JSON.stringify({expected_version:supply.version,expected_generation:supply.lifecycle.generation,expected_subscription_revision:subscription.revision,expected_delivery_revision:data.email_subscription.revision,enabled,consent:enabled===true});
   }
   const response=await fetch(API+encodeURIComponent(supply.id)+'/delivery/email',options);
   if(!alive())return;
   if(!response.ok)throw new Error(response.status===401?'Войдите в аккаунт заново.':response.status===409?'Настройки изменились. Загрузите их ещё раз.':response.status===404?'Канал email пока недоступен.':'Не удалось сохранить настройки. Загрузите их перед повтором.');
   if(!(response.headers.get('content-type')||'').includes('application/json'))throw new Error('Не удалось прочитать настройки email.');
   const result=await response.json();if(!alive())return;
   render(result);say(enabled===undefined?'Настройки email загружены.':'Настройки email сохранены.');
  }catch(error){if(alive())say(error.name==='AbortError'?'Ответ не получен. Загрузите настройки, чтобы проверить результат.':error.message);}
  finally{clearTimeout(timer);if(!closed)disable(false);}
 }
 load.addEventListener('click',()=>perform());
 return {setSubscription(value){
   const changed=subscription&&value?.revision!==subscription.revision;subscription=value;
   if(changed){data=null;body.replaceChildren();say('Подписка изменилась. Загрузите настройки email заново.');}
  },destroy};
}
global.DalDobroSupplyEmail={mount};
})(window);
