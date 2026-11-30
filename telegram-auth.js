/* Explicit account linking and signed Telegram login. No initDataUnsafe use.
   This module does not persist launch data; SDK-managed launch state is separate. */
(function(global){
'use strict';
const API='https://app.daldobro.ru',ORIGINS=new Set(['https://daldobro.ru','https://www.daldobro.ru']);
if(!ORIGINS.has(location.origin))return;
const root=document.getElementById('account-supply-panel');if(!root)return;
const mini=Boolean(document.querySelector('meta[name="dd-miniapp"]'));
const tg=mini?global.Telegram?.WebApp:null;
const token=()=>{try{return localStorage.getItem('dd_token')||'';}catch{return '';}};
const launch=()=>typeof tg?.initData==='string'?tg.initData:'';
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
const panel=el('section',null,'info');panel.setAttribute('aria-label','Вход через Telegram');panel.hidden=true;
const title=el('h3','Вход через Telegram'),note=el('p'),status=el('p');status.setAttribute('role','status');
const actions=el('div');panel.append(title,note,status,actions);root.before(panel);
let busy=false,generation=0,enabled=false,blockedLaunch='';
const ERROR={telegram_data_expired:'Данные запуска устарели. Закройте мини-приложение и снова откройте его кнопкой в боте. Затем повторите действие.',telegram_date_invalid:'Не удалось проверить время запуска. Закройте мини-приложение и откройте его снова.',telegram_data_used:'Этот запуск уже использован для входа или привязки. Если ответ не отобразился, закройте мини-приложение и откройте его снова.',telegram_signature_invalid:'Не удалось подтвердить запуск из Telegram. Откройте мини-приложение кнопкой в @daldobro_bot.',invalid_telegram_data:'Не удалось прочитать данные запуска. Откройте мини-приложение заново из бота.',invalid_telegram_user:'Не удалось подтвердить профиль Telegram. Откройте мини-приложение заново.',account_login_required:'Сессия ДалДобро закончилась. Войдите в аккаунт и вернитесь к поставкам.',account_reauth_required:'Для привязки или отключения Telegram ещё раз подтвердите вход по почте, через Яндекс или Mail.',verified_email_required:'Для этой операции нужен аккаунт с подтверждённой почтой.',telegram_link_required:'Telegram ещё не связан с аккаунтом. Сначала войдите в ДалДобро, затем подтвердите привязку.',telegram_account_conflict:'Этот Telegram или аккаунт уже связан с другой учётной записью. Данные не объединены. Отключите прежнюю привязку в нужном аккаунте.',telegram_login_disabled:'Вход через Telegram пока недоступен. Используйте обычный вход в ДалДобро.',telegram_storage_unavailable:'Сервис входа временно недоступен. Повторите позже.',account_changed:'Аккаунт изменился во время операции. Обновите страницу.',unknown:'Ответ не получен. Не повторяйте привязку или вход в этом запуске. Закройте мини-приложение и откройте его снова.'};
function error(code){const e=new Error(ERROR[code]||'Не удалось выполнить действие. Попробуйте позже.');e.code=code;return e;}
function showError(e){status.textContent=e?.message||ERROR.unknown;}
function loginLink(reauth=false){
 const preview=/^\/preview-v2\//.test(location.pathname),base=preview?'/preview-v2/':'/';
 const url=new URL(base+'login.html',location.origin);
 url.searchParams.set('next',base+(mini?'miniapp.html':'')+'#saved');
 if(reauth)url.searchParams.set('reauth','telegram');
 const link=el('a',reauth?'Подтвердить вход в аккаунт →':'Войти в ДалДобро и вернуться →');link.href=url.href;
 return link;
}
function button(text,fn){const b=el('button',text,'history-btn');b.type='button';b.addEventListener('click',()=>{if(!busy)fn();});actions.append(b);return b;}
async function request(path,{method='GET',body,owner='',isMutation=false}={}){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{
  const headers={Accept:'application/json'};if(owner)headers.Authorization='Bearer '+owner;
  if(body!==undefined)headers['Content-Type']='application/json';
  const response=await fetch(API+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),credentials:'omit',redirect:'error',cache:'no-store',signal:controller.signal});
  if(!(response.headers.get('content-type')||'').includes('application/json'))throw error('unknown');
  const value=await response.json();
  if(!response.ok)throw error(value.error?.code||'unknown');
  return value;
 }catch(e){if(e.code)throw e;throw error(isMutation?'unknown':'telegram_storage_unavailable');}
 finally{clearTimeout(timer);}
}
async function guarded(owner,work,attempt={}){
 if(busy)return;busy=true;const ownGeneration=generation;
 for(const b of actions.querySelectorAll('button'))b.disabled=true;
 status.textContent='Проверяем…';
 try{
  if(token()!==owner)throw error('account_changed');
  await work(()=>{if(token()!==owner||generation!==ownGeneration)throw error('account_changed');});
 }catch(e){
  showError(e);
  if(attempt.raw&&['unknown','telegram_data_used','telegram_data_expired','account_changed'].includes(e.code))blockedLaunch=attempt.raw;
  if(attempt.mutation&&((attempt.raw&&blockedLaunch===attempt.raw)||['unknown','telegram_data_used','telegram_data_expired','account_changed'].includes(e.code))){
   actions.replaceChildren();button('Проверить состояние аккаунта',()=>refresh());
  }
 }
 finally{busy=false;for(const b of actions.querySelectorAll('button'))b.disabled=false;}
}
function unlinkControl(account,owner){
 if(!account.linked)return;
 if(!account.can_unlink){
  actions.append(loginLink(true));
  status.textContent='Чтобы отключить Telegram, подтвердите обычный вход в аккаунт. Текущий вход через Telegram для этого не подходит.';
  return;
 }
 button('Отключить Telegram от этого аккаунта',()=>{
  actions.replaceChildren();
  note.textContent='Отключить Telegram от аккаунта '+account.account_email+'? Все входы через Telegram в этот аккаунт завершатся. Поставки и документы сохранятся.';
  button('Да, отключить Telegram',()=>guarded(owner,async check=>{
   const result=await request('/auth/telegram/unlink',{method:'POST',owner,body:{confirm_unlink:true},isMutation:true});check();
   if(result.linked!==false)throw error('unknown');
   actions.replaceChildren();note.textContent='Telegram отключён. Обычный вход в аккаунт продолжает работать.';status.textContent='Привязка удалена, сессии Telegram завершены.';
  },{mutation:true}));
  button('Сохранить привязку',()=>refresh());
 });
}
function clearWalletHandoff(){try{for(const key of Object.keys(sessionStorage))if(key.startsWith('dd_wallet_request_v1:')||key==='dd_wallet_request_owner')sessionStorage.removeItem(key);}catch{}}
async function inspect(){
 const owner=token(),raw=launch();
 await guarded(owner,async check=>{
  const value=await request('/auth/telegram/inspect',{method:'POST',owner,body:{init_data:raw}});check();
  const identity=value.telegram;
  if(!identity||typeof identity.display_name!=='string')throw error('unknown');
  const label=identity.display_name+(identity.username?' (@'+identity.username+')':'');
  actions.replaceChildren();status.textContent='Профиль подтверждён сервером.';
  if(owner){
   note.textContent='Telegram: '+label+'. Аккаунт ДалДобро: '+value.account_email+'.';
   if(value.linked_to_current_account){
    status.textContent='Этот Telegram уже связан с вашим аккаунтом.';
   }else if(value.can_link&&blockedLaunch!==raw){
    button('Связать этот Telegram с '+value.account_email,()=>guarded(owner,async verifyOwner=>{
     if(launch()!==raw)throw error('telegram_data_expired');
     const result=await request('/auth/telegram/link',{method:'POST',owner,body:{init_data:raw,confirm_link:true},isMutation:true});verifyOwner();
     if(result.linked!==true||result.session_created!==false)throw error('unknown');
     blockedLaunch=raw;actions.replaceChildren();status.textContent='Готово. При следующем запуске вы сможете войти через Telegram. Сейчас открыт тот же аккаунт ДалДобро.';
     button('Настройки привязки',()=>refresh());
    },{raw,mutation:true}));
   }else if(blockedLaunch===raw){
    status.textContent=ERROR.telegram_data_used;
   }else if(value.reauth_required&&!value.account_has_telegram){
    status.textContent=ERROR.account_reauth_required;actions.append(loginLink(true));
   }else if(value.linked||value.account_has_telegram){
    status.textContent=ERROR.telegram_account_conflict;
   }
   unlinkControl({linked:value.account_has_telegram,can_unlink:value.can_unlink,account_email:value.account_email},owner);
  }else{
   note.textContent='Telegram: '+label+'.';
   if(value.linked&&blockedLaunch!==raw){
    button('Войти в связанный аккаунт ДалДобро',()=>guarded(owner,async verifyOwner=>{
     if(launch()!==raw)throw error('telegram_data_expired');
     const result=await request('/auth/telegram/login',{method:'POST',body:{init_data:raw},isMutation:true});verifyOwner();
     blockedLaunch=raw;
     if(typeof result.token!=='string'||result.auth_method!=='telegram')throw error('unknown');
     const me=await request('/auth/me',{owner:result.token});verifyOwner();
     if(me.auth!==true)throw error('unknown');
     try{clearWalletHandoff();localStorage.setItem('dd_token',result.token);}catch{throw error('unknown');}
     try{global.ddTrack?.('login');}catch{}
     status.textContent='Вы вошли. Открываем ваши поставки…';
     location.hash='#saved';location.reload();
    },{raw,mutation:true}));
   }else if(blockedLaunch===raw){
    status.textContent=ERROR.telegram_data_used;actions.append(loginLink());
   }else{
    status.textContent='Первый раз войдите в ДалДобро по почте, через Яндекс или Mail. После возвращения подтвердите, с каким аккаунтом связать Telegram.';
    actions.append(loginLink());
   }
  }
 });
}
async function refresh(){
 if(busy)return;const revision=++generation,owner=token();
 actions.replaceChildren();status.textContent='';panel.hidden=true;
 if(!enabled)return;
 if(owner){
  try{
   const account=await request('/auth/telegram/account',{owner});
   if(revision!==generation||token()!==owner)return;
   if(account.linked){panel.hidden=false;note.textContent='Telegram связан с аккаунтом '+account.account_email+'.';unlinkControl(account,owner);}
  }catch(e){
   if(revision!==generation||token()!==owner)return;
   if(e.code==='account_login_required'){
    try{
     // Only a definitive server denial may clear this exact expired session.
     if(revision!==generation||token()!==owner)return;
     localStorage.removeItem('dd_token');clearWalletHandoff();
     global.dispatchEvent(new StorageEvent('storage',{key:'dd_token'}));return;
    }catch{
     panel.hidden=false;note.textContent='Для продолжения нужен действующий вход в ДалДобро.';showError(e);actions.append(loginLink());
    }
   }
  }
 }
 if(launch()){
  panel.hidden=false;
  if(!owner)note.textContent='Свяжите Telegram с подтверждённым аккаунтом один раз, чтобы затем входить из бота.';
  else if(!note.textContent)note.textContent='Можно связать этот Telegram с текущим аккаунтом ДалДобро.';
  button(owner?'Проверить профиль и привязку Telegram':'Продолжить через Telegram',inspect);
 }
}
async function boot(){
 try{const cfg=await request('/auth/telegram/config');enabled=cfg.enabled===true&&cfg.mode==='link_existing_verified_account'&&cfg.bot_username==='daldobro_bot';await refresh();}catch{}
}
global.addEventListener('storage',event=>{if(event.key==='dd_token'||event.key===null){generation++;note.textContent='';status.textContent=ERROR.account_changed;actions.replaceChildren();if(!busy)refresh();}});
boot();
})(window);
