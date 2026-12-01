/* Account supply panel candidate. Only existing DalDobro session; never a local login. */
(function(global){
'use strict';
const SITE=new Set(['https://daldobro.ru','https://www.daldobro.ru']);
const API='https://app.daldobro.ru',PREFIX='/cabinet-api/v1',SUP=PREFIX+'/supplies';
const ID=/^[A-Za-z0-9_-]{8,80}$/;
const STATUS={queued:'В очереди',processing:'Обрабатывается',ready:'Готов',needs_attention:'Нужно уточнить',error:'Ошибка обработки'};
const ERROR={invalid_freight_calc:'Проверьте вес, ставку за кг и курс валюты.',freight_amount_mismatch:'Пересчитайте доставку: сумма не соответствует весу, ставке и курсу.',snapshot_freight_calc_mismatch:'Исходные данные доставки изменились. Выполните расчёт заново.',subscription_conflict:'Подписка уже изменилась. Обновите её настройки.',invalid_subscription:'Выберите хотя бы одну тему и допустимую частоту.',supply_archived:'Сначала восстановите поставку из архива.',archive_required:'Удаление доступно только из архива.',lifecycle_conflict:'Состояние поставки изменилось. Обновите список.',deleted_request:'Эта операция относится к удалённой поставке.',invalid_backup:'Не удалось прочитать копию истории.',auth_required:'Войдите в действующий кабинет.',account_changed:'Аккаунт изменился. Откройте кабинет заново.',version_conflict:'Поставка изменилась. Откройте свежую редакцию; текущие поля не изменены.',deal_version_conflict:'Сделка изменилась. Обновите список сделок и выберите её заново.',idempotency_conflict:'Запрос сохранения изменился. Проверьте уже сохранённые поставки.',deal_not_found:'Сделка недоступна. Выберите другую.',not_found:'Поставка или документ недоступны.',revision_limit:'Лимит редакций достигнут. Создайте отдельную поставку.',supply_limit:'Лимит поставок достигнут.',network:'Ответ не получен. Повторите сохранение с теми же параметрами.'};
function err(code,status=0){const e=new Error(ERROR[code]||'Не удалось выполнить действие. Проверьте параметры.');e.code=code;e.status=status;return e}
function token(){try{return localStorage.getItem('dd_token')||''}catch{return ''}}
function el(tag,text,cls){const x=document.createElement(tag);if(text!=null)x.textContent=String(text);if(cls)x.className=cls;return x}
function btn(label,fn,cls='history-btn'){const b=el('button',label,cls);b.type='button';b.addEventListener('click',fn);return b}
function a(label,href){const x=el('a',label);x.href=href;return x}
function money(n){return typeof n==='number'&&Number.isFinite(n)?n.toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽':'Не указано'}
function compare(target,left,right){
 target.replaceChildren();
 if(!left||!right||left.version===right.version){target.append(el('p','Выберите две разные редакции.','info'));return}
 const l=left.snapshot,r=right.snapshot,grid=el('div',null,'compare-grid'),head=el('div',null,'compare-head');
 head.append(el('strong','Параметр'),el('strong','Редакция '+left.version),el('strong','Редакция '+right.version));grid.append(head);
 let n=0;const row=(name,a,b)=>{if(a===b)return;n++;const v=el('div',null,'compare-row');v.append(el('strong',name));for(const [rev,val] of [[left,a],[right,b]]){const x=el('div',null,'compare-value');x.append(el('span','Ред. '+rev.version,'compare-mobile-label'),el('span',val==null||val===''?'Не указано':val));v.append(x)}grid.append(v)};
 const num=v=>v===''||v==null?null:money(Number(v));
 for(const [key,label,isMoney] of [['term','Товар'],['goods','Стоимость партии',true],['freight','Доставка',true],['insurance','Страхование',true],['vat','Ставка НДС, %'],['qty','Количество']])row(label,isMoney?num(l.input[key]):l.input[key],isMoney?num(r.input[key]):r.input[key]);
 const shipping=(s,key)=>s.freight_calc?.[key]??null;
 row('Способ расчёта доставки',l.freight_calc?'По ставке за кг':'Готовая сумма',r.freight_calc?'По ставке за кг':'Готовая сумма');
 row('Расчётный вес, кг',shipping(l,'weight_kg'),shipping(r,'weight_kg'));
 row('Ставка за кг',shipping(l,'rate_per_kg'),shipping(r,'rate_per_kg'));
 row('Валюта ставки',shipping(l,'currency'),shipping(r,'currency'));
 row('Курс к рублю',shipping(l,'rub_per_unit'),shipping(r,'rub_per_unit'));
 row('Выбранный код',l.chosen,r.chosen);row('Маршрут',l.route?l.route.from+' → '+l.route.to:null,r.route?r.route.from+' → '+r.route.to:null);row('Контрагент',l.company?l.company.name+' · ИНН '+l.company.inn:null,r.company?r.company.name+' · ИНН '+r.company.inn:null);
 if(left.deal_id!==right.deal_id)row('Связь со сделкой',left.deal_id?'Прежняя сделка':'Без связи',right.deal_id?'Новая сделка':'Без связи');
 for(const [k,name] of [['contract','Договор'],['invoice','Инвойс'],['packing','Упаковочный лист'],['transport','Перевозочные документы'],['permits','Разрешительные документы']])row(name,l.documents?.[k]?'Отмечен':'Не отмечен',r.documents?.[k]?'Отмечен':'Не отмечен');
 row('Историческая оценка',l.result&&!l.result.incomplete?money(l.result.quote?.total):null,r.result&&!r.result.incomplete?money(r.result.quote?.total):null);
 if(n)target.append(grid);else target.append(el('p','Изменений в отображаемых параметрах нет.','info'));
 target.append(el('p','Сравнение сохранённых параметров и оценок, а не новый расчёт по текущим ставкам.','small'))
}
function comparison(revisions){
 const section=el('div',null,'server-history'),a1=el('select'),a2=el('select'),target=el('div');
 a1.setAttribute('aria-label','Исходная редакция');a2.setAttribute('aria-label','Сравниваемая редакция');
 for(const r of revisions)for(const s of [a1,a2]){const o=el('option','№ '+r.version+' · '+new Date(r.created).toLocaleString('ru-RU'));o.value=String(r.version);s.append(o)}
 a1.value=String(revisions[1].version);a2.value=String(revisions[0].version);
 const run=()=>compare(target,revisions.find(x=>String(x.version)===a1.value),revisions.find(x=>String(x.version)===a2.value));
 a1.addEventListener('change',run);a2.addEventListener('change',run);
 section.append(el('h3','Сравнение редакций'),el('label','Исходная редакция'),a1,el('label','Сравниваемая редакция'),a2,target);run();return section
}
function checkId(id){if(typeof id!=='string'||!ID.test(id))throw err('not_found',404);return encodeURIComponent(id)}
function client(){
 if(!SITE.has(global.location.origin))throw err('auth_required',401);
 let bound=null,closed=false;const controllers=new Set();
 const close=()=>{closed=true;bound=null;controllers.forEach(c=>c.abort());controllers.clear()};
 async function request(path,body,blob=false){
  if(closed||!bound||token()!==bound)throw err('account_changed',401);
  const own=bound,c=new AbortController();controllers.add(c);const timer=setTimeout(()=>c.abort(),30000);
  try{
   const headers={Authorization:'Bearer '+own,Accept:blob?'application/octet-stream':'application/json'};
   const opts={method:body===undefined?'GET':'POST',headers,credentials:'omit',cache:'no-store',redirect:'error',signal:c.signal};
   if(body!==undefined){headers['Content-Type']='application/json';opts.body=JSON.stringify(body)}
   const r=await fetch(API+path,opts);
   if(closed||token()!==own)throw err('account_changed',401);
   if(!r.ok){let code='request_failed';try{const d=await r.json();code=d.error?.code||code}catch{};if(r.status===401)code='auth_required';throw err(code,r.status)}
   let value;
   if(blob){const mime=(r.headers.get('content-type')||'').split(';')[0];if(!['application/pdf','image/jpeg','image/png','image/webp'].includes(mime))throw err('request_failed',502);value=await r.blob();if(!value.size||value.size>20*1024*1024)throw err('request_failed',502)}
   else{if(!(r.headers.get('content-type')||'').includes('application/json'))throw err('request_failed',502);value=await r.json()}
   if(closed||token()!==own)throw err('account_changed',401);
   return value
  }catch(e){if(e.code)throw e;throw err('network',0)}
  finally{clearTimeout(timer);controllers.delete(c)}
 }
 return {close,async identity(){bound=token();if(!bound||closed)throw err('auth_required',401);const d=await request('/auth/me');if(d.auth!==true)throw err('auth_required',401);return {auth:true}},workspace:()=>request(PREFIX+'/workspace'),list:(archived=false)=>request(SUP+(archived?'?archived=true':'')),exportHistory:id=>request(SUP+'/'+checkId(id)+'/export'),importHistory:p=>request(SUP+'/import',p),archive:(id,p)=>request(SUP+'/'+checkId(id)+'/archive',p),deleteHistory:(id,p)=>request(SUP+'/'+checkId(id)+'/delete',p),history:id=>request(SUP+'/'+checkId(id)),documents:id=>request(SUP+'/'+checkId(id)+'/documents'),monitor:id=>request(SUP+'/'+checkId(id)+'/monitor'),notifications:id=>request(SUP+'/'+checkId(id)+'/notifications'),subscription:(id,p)=>request(SUP+'/'+checkId(id)+'/subscription',p),checkNotices:(id,p)=>request(SUP+'/'+checkId(id)+'/notifications/check',p),readNotices:(id,p)=>request(SUP+'/'+checkId(id)+'/notifications/read',p),recheck:(id,p)=>request(SUP+'/'+checkId(id)+'/recheck',p),save:p=>request(SUP,p),original:id=>request(PREFIX+'/documents/'+checkId(id)+'/original',undefined,true)}
}
function mount({root,getSnapshot,restoreSnapshot,getFormIdentity,clearAccountForm}){
 if(!root||typeof getSnapshot!=='function'||typeof restoreSnapshot!=='function'||typeof getFormIdentity!=='function'||typeof clearAccountForm!=='function')throw new Error('Invalid mount');
 let api=null,active=null,privateFormIdentity=null,workspace=null,pending=null,busy=false,generation=0,opened=false,linkRequiresChoice=false,archiveMode=false,pendingImport=null;
 const head=el('h2','Поставки в аккаунте'),hint=el('p','Используется действующий аккаунт ДалДобро. Документы остаются в вашем кабинете; здесь хранятся ссылки на сделки и история расчёта.','small');
 const status=el('p','','cabinet-status');status.setAttribute('role','status');
 const controls=el('div'),selection=el('select');selection.setAttribute('aria-label','Связать со сделкой');
 const current=el('p','Новая поставка из текущей формы','small'),list=el('div',null,'list'),details=el('div',null,'panel');
 const openButton=btn('Открыть кабинет аккаунта',()=>open(),'secondary');
 const tools=el('div',null,'inline-links');tools.hidden=true;
 const archiveButton=btn('Показать архив',()=>switchArchive());
 const importButton=btn('Восстановить из копии истории',()=>fileInput.click());
 const fileInput=el('input');fileInput.type='file';fileInput.accept='.json,application/json';fileInput.hidden=true;fileInput.setAttribute('aria-label','Файл копии истории');
 tools.append(archiveButton,importButton,fileInput);
 const archiveHint=el('p','Архивные поставки сохранены. Для редактирования восстановите их. Удаление истории не удаляет документы сделки.','small');archiveHint.hidden=true;
 const saveButton=btn('Сохранить текущую поставку в аккаунте',()=>save(),'primary');
 const newButton=btn('Создать отдельную поставку из формы',()=>startNew());
 function startNew(){if(busy||pending||pendingImport){say('Завершите предыдущую операцию сохранения.');return false}active=null;linkRequiresChoice=false;selection.value='';current.textContent='Новая поставка из текущей формы';details.replaceChildren();details.hidden=true;say('Следующее сохранение создаст отдельную запись.');return true}
 controls.append(current,a('К параметрам расчёта →','#calc'),el('p','Сделка в действующем кабинете','small'),selection,saveButton,newButton,a('Управлять документами →','/documents.html'));
 controls.hidden=true;details.hidden=true;
 const preview=/^\/preview-v2\/(?:index\.html|miniapp\.html)?$/.test(global.location.pathname);
 const mini=global.location.pathname.endsWith('/miniapp.html');
 const next=(preview?'/preview-v2/':'/')+(mini?'miniapp.html':'')+'#saved';
 const loginUrl=new URL((preview?'/preview-v2/':'/')+'login.html',global.location.origin);
 loginUrl.searchParams.set('next',next);
 const loginLink=a('Войти и вернуться к поставкам →',loginUrl.href);root.replaceChildren(head,hint,openButton,status,tools,archiveHint,controls,list,details,loginLink);
 function say(t){status.textContent=t}
 function disable(v){busy=v;openButton.disabled=v;saveButton.disabled=v;newButton.disabled=v;selection.disabled=v;archiveButton.disabled=v;importButton.disabled=v}
 function clear(message){
  generation++;api?.close();api=null;if(privateFormIdentity!==null&&privateFormIdentity===getFormIdentity())clearAccountForm();privateFormIdentity=null;linkRequiresChoice=false;active=null;workspace=null;pending=null;pendingImport=null;opened=false;archiveMode=false;archiveButton.textContent='Показать архив';fileInput.value='';disable(false);controls.hidden=true;tools.hidden=true;archiveHint.hidden=true;loginLink.hidden=false;list.replaceChildren();details.replaceChildren();details.hidden=true;selection.replaceChildren();current.textContent='Новая поставка из текущей формы';openButton.textContent='Открыть кабинет аккаунта';say(message)
 }
 function handle(e){if(e.status===401){clear(e.message);return}say(e.message||'Ошибка.')}
 function choose(dealId){
  selection.replaceChildren();
  const none=el('option','Без связи со сделкой');none.value='';selection.append(none);
  const names=new Map(workspace.clients.map(c=>[c.id,c.name]));
  for(const d of workspace.deals){if(!ID.test(d.id)||!Number.isInteger(d.version))continue;const o=el('option',(names.get(d.client_id)||'Клиент')+' · '+d.name);o.value=d.id;selection.append(o)}
  if(dealId&&workspace.deals.some(d=>d.id===dealId))selection.value=dealId;else selection.value='';
 }
 function requireChoice(){linkRequiresChoice=true;const placeholder=el('option','Выберите новую связь');placeholder.value='__choose__';placeholder.disabled=true;selection.prepend(placeholder);selection.value='__choose__'}
 function draw(items){
  list.replaceChildren();
  if(!items.length){list.append(el('p',archiveMode?'В архиве пока нет поставок.':'Сохранённых поставок в аккаунте пока нет.','info'));return}
  for(const x of items){const card=el('article',null,'entry');card.append(el('h3',x.snapshot.input.term),el('p','Редакция '+x.version+' · '+(x.link?.deal?.name||'Без привязки'),'small'));
   const r=x.snapshot.result;card.append(el('p',r&&!r.incomplete?'Сохранённая предварительная оценка: '+money(r.quote?.total):'Черновик или неполный расчёт'));
   const actions=el('div',null,'inline-links');
   actions.append(btn('Открыть поставку',()=>load(x.id)),btn('Скачать копию истории',()=>downloadHistory(x)));
   if(x.lifecycle?.archived){actions.append(btn('Вернуть из архива',()=>changeArchive(x,false)),btn('Удалить историю',()=>deleteHistory(x)))}
   else actions.append(btn('В архив',()=>changeArchive(x,true)));
   card.append(actions);list.append(card)}
 }
 async function refresh(g){
  const [w,s]=await Promise.all([api.workspace(),api.list(archiveMode)]);
  if(g!==generation)return false;
  if(!Array.isArray(w.clients)||!Array.isArray(w.deals)||!Array.isArray(s.supplies))throw err('request_failed',502);
  const previous=selection.value;workspace=w;choose(previous);if(previous&&!selection.value)requireChoice();draw(s.supplies);return true
 }
 async function open(){
  if(busy)return;
  if(pending||pendingImport){say('Сначала повторите незавершённое сохранение с теми же параметрами.');return}
  disable(true);const g=++generation;
  try{
   if(!opened){api=client();await api.identity()}
   if(g!==generation)return;
   if(await refresh(g)){opened=true;controls.hidden=archiveMode;tools.hidden=false;archiveHint.hidden=!archiveMode;loginLink.hidden=true;openButton.textContent='Обновить кабинет аккаунта';say('Открыт действующий контур аккаунта.')}
  }catch(e){if(g===generation)handle(e)}
  finally{if(g===generation)disable(false)}
 }
 async function load(id){
  if(busy||pending||pendingImport)return;disable(true);const g=generation;
  try{
   const [h,d]=await Promise.all([api.history(id),api.documents(id)]);
   if(g!==generation)return;
   if(h.version!==d.version||!h.revisions?.length)throw err('version_conflict',409);
   restoreSnapshot(h.revisions[0].snapshot);privateFormIdentity=getFormIdentity();active={id,version:h.version,formIdentity:privateFormIdentity,archived:Boolean(h.lifecycle?.archived)};
   current.textContent='Редактируется: '+h.revisions[0].snapshot.input.term+' · редакция '+h.version;
   choose(d.link?.deal?.id||'');linkRequiresChoice=false;if(d.link?.state==='missing'||(d.link?.state==='linked'&&!selection.value))requireChoice();
   details.replaceChildren(el('h3','Документы выбранной поставки'));
   if(d.link.state==='linked'){
    details.append(el('p','Сделка: '+d.link.deal.name));
    if(!d.link.documents.length)details.append(el('p','В выбранной сделке нет документов.','small'));
    for(const doc of d.link.documents){const row=el('div',null,'entry');row.append(el('strong',doc.filename),el('p',STATUS[doc.status]||'Статус требует проверки','small'),btn('Скачать оригинал',()=>download(doc)));details.append(row)}
   }else details.append(el('p',d.link.state==='missing'?'Прежняя папка сделки больше не существует. Выберите доступную сделку.':'Поставка не связана со сделкой.','small'));
   const commerce=el('details',null,'server-history supply-commerce');commerce.append(el('summary','Дополнительные платные услуги'),el('p','Работа с поставкой не требует оплаты. Платные услуги оформляются отдельно; подтверждение оплаты не привязывает счёт к этой поставке.','small'));const inn=h.revisions[0].snapshot.company?.inn;if(typeof inn==='string'&&/^(?:[0-9]{10}|[0-9]{12})$/.test(inn))commerce.append(a('Заказать подробную проверку компании →','checkout.html?'+new URLSearchParams({plan:'check_full',inn})));commerce.append(el('p'),a('Все тарифы и условия →','checkout.html'));details.append(monitorPanel(h),inboxPanel(h),commerce);details.append(el('h3','История редакций'));if(h.revisions.length>1)details.append(comparison(h.revisions));
   for(const rev of h.revisions){const r=rev.snapshot.result,row=el('div',null,'entry');row.append(el('p','Редакция '+rev.version+' · '+new Date(rev.created).toLocaleString('ru-RU')),el('p',r&&!r.incomplete?'Историческая оценка: '+money(r.quote?.total):'Черновик','small'),btn('Восстановить редакцию '+rev.version,()=>{if(busy||pending||pendingImport||active?.archived){say('Сначала восстановите поставку из архива.');return}restoreSnapshot(rev.snapshot);privateFormIdentity=getFormIdentity();active.formIdentity=privateFormIdentity;choose(rev.deal_id||'');linkRequiresChoice=false;if(rev.deal_id&&!selection.value)requireChoice();current.textContent='Основа правки: редакция '+rev.version+' · текущая серверная редакция '+h.version;say('Открыта историческая редакция. Проверьте выбранную сделку. Следующее сохранение добавит новую версию.')}));details.append(row)}
   details.hidden=false;say('Поставка открыта. История не заменена текущим расчётом.');
  }catch(e){if(g===generation)handle(e)}finally{if(g===generation)disable(false)}
 }
 function inboxPanel(h){
  const box=el('details',null,'server-history inbox-panel'),out=el('div'),status=el('p','','cabinet-status');
  const reload=btn('Открыть настройки и уведомления',()=>perform('get'),'secondary');
  status.setAttribute('role','status');
  box.append(el('summary','Уведомления по поставке'),el('p','По вашей подписке изменения сохраняются в кабинете. Письма включаются отдельно ниже. Первое наблюдение — база сравнения, а не уведомление.','small'),reload,status,out);
  const emailRoot=el('div');box.append(emailRoot);
  const emailPanel=global.DalDobroSupplyEmail?.mount({root:emailRoot,supply:h,stillCurrent:()=>current()});
  let data=null;
  const topics=[['documents','Состояние документов'],['route','Сроки по выбранному маршруту'],['freight','Сопоставимые опубликованные тарифы']];
  function current(){return box.isConnected&&active?.id===h.id&&active?.version===h.version}
  function matching(r){return r&&r.id===h.id&&r.version===h.version&&r.lifecycle?.generation===h.lifecycle?.generation}
  function base(){return {expected_version:h.version,expected_generation:h.lifecycle.generation,expected_subscription_revision:data.subscription.revision}}
  function render(r){
   if(!matching(r)||!r.subscription||!Array.isArray(r.notifications))throw err('version_conflict',409);
   data=r;out.replaceChildren();const s=r.subscription;emailPanel?.setSubscription(s);
   out.append(el('p',s.enabled?'Подписка включена':'Подписка выключена'));
   const automation=r.automation;
   const installed=r.automatic_worker_installed===true&&automation?.installed===true;
   const automationText=installed&&automation.healthy===true
    ?'Автоматические проверки подключены. Они выполняются по вашему расписанию при включённой подписке и активном доступе.'
    :installed?'Автоматические проверки подключены, но их своевременное выполнение сейчас не подтверждено. Можно проверить наступивший срок вручную.'
    :'Автоматические проверки пока не подключены. Здесь можно проверить наступивший срок вручную.';
   out.append(el('p',automationText,'small'));
   if(installed&&automation.sources_degraded===true)out.append(el('p','Часть источников сейчас недоступна или требует обновления. Отсутствие нового уведомления не подтверждает, что изменений нет.','small'));
   if(s.last_checked)out.append(el('p','Последняя проверка: '+new Date(s.last_checked).toLocaleString('ru-RU'),'small'));
   if(s.next_check)out.append(el('p','Следующая проверка допустима после '+new Date(s.next_check).toLocaleString('ru-RU'),'small'));
   if(!h.lifecycle.archived){
    const checks=el('div'),inputs=new Map();
    for(const [k,name] of topics){const label=el('label',null,'doc-check'),input=el('input');input.type='checkbox';input.checked=s.topics.includes(k);inputs.set(k,input);label.append(input,el('span',name));checks.append(label)}
    const freq=el('select');freq.setAttribute('aria-label','Частота проверки');
    for(const [v,t] of [[6,'Раз в 6 часов'],[24,'Раз в сутки']]){const opt=el('option',t);opt.value=String(v);freq.append(opt)}freq.value=String(s.interval_hours);
    out.append(checks,el('p','Частота проверки','small'),freq,btn(s.enabled?'Сохранить настройки подписки':'Включить подписку',()=>{
     const selected=topics.filter(([k])=>inputs.get(k).checked).map(([k])=>k);
     if(!selected.length){status.textContent='Выберите хотя бы одну тему.';return}
     perform('configure',{...base(),enabled:true,topics:selected,interval_hours:Number(freq.value)})
    },'primary'));
    if(s.enabled){out.append(btn('Проверить наступивший срок',()=>perform('check',base()),'secondary'),btn('Отключить подписку',()=>perform('configure',{...base(),enabled:false,topics:[],interval_hours:s.interval_hours}),'secondary'))}
   }else out.append(el('p','Архивная поставка не проверяется. Подписку можно включить заново после восстановления.','small'));
   const unread=r.notifications.filter(n=>!n.read_at);
   out.append(el('h3','Уведомления · '+unread.length+' непрочитанных'),el('p','Хранятся последние 100 уведомлений по поставке.','small'));
   if(!r.notifications.length)out.append(el('p','Новых подтверждённых изменений пока нет. Это не означает, что все источники доступны.','info'));
   if(unread.length)out.append(btn('Отметить все прочитанными',()=>perform('read',{ids:unread.map(n=>n.id)})));
   for(const n of r.notifications){
    const row=el('div',null,'monitor-signal'),d=n.details||{};
    row.append(el('strong',n.title),el('p',n.message,'small'),el('p',new Date(n.created).toLocaleString('ru-RU')+' · редакция '+n.version+' · '+(n.read_at?'Прочитано':'Новое'),'small'));
    if(n.topic==='route'&&d.previous_days!=null)row.append(el('p',d.previous_days+' дн. → '+d.observed_days+' дн. · '+d.previous_period+' → '+d.observed_period));
    if(n.topic==='freight'&&d.previous&&d.observed){for(const [k,t] of [['ct20_usd','20 футов'],['ct40_usd','40 футов']]){if(d.previous[k]!=null&&d.observed[k]!=null)row.append(el('p',t+': '+d.previous[k].toLocaleString('ru-RU')+' $ → '+d.observed[k].toLocaleString('ru-RU')+' $'))}}
    if(n.topic==='documents'&&Number.isInteger(d.count))row.append(el('p','Требуют уточнения: '+d.count));
    if(!n.read_at)row.append(btn('Отметить прочитанным',()=>perform('read',{ids:[n.id]})));
    out.append(row)
   }
  }
  async function perform(action,payload){
   if(busy||pending||pendingImport||!current())return;disable(true);const g=generation;
   reload.disabled=true;const locks=[...out.querySelectorAll('button,input,select')];locks.forEach(x=>x.disabled=true);
   status.textContent='Выполняется запрос…';
   try{
    let result=null,notice='';
    if(action==='get'){result=await api.notifications(h.id);notice='Настройки загружены.'}
    if(action==='configure'){result=await api.subscription(h.id,payload);notice=result.subscription.enabled?'Настройки подписки сохранены.':'Подписка отключена.'}
    if(action==='read'){result=await api.readNotices(h.id,payload);notice='Отметки о прочтении сохранены.'}
    if(action==='check'){
     const x=await api.checkNotices(h.id,payload);if(g!==generation||!current())return;
     notice=x.status==='not_due'?'Срок следующей проверки ещё не наступил.':x.status==='baseline_reset'?'Изменилась редакция поставки. Сохранена новая база сравнения.':x.status==='disabled'?'Подписка отключена.':x.status==='access_paused'?'Проверка приостановлена: нет активного оплаченного доступа. Подписка сохранена.':'Проверка завершена. Новых уведомлений: '+x.created+'.';
     result=await api.notifications(h.id)
    }
    if(g!==generation||!current())return;
    render(result);status.textContent=notice;reload.textContent='Обновить настройки и уведомления';
   }catch(e){if(g===generation&&current()){status.textContent=e.message;handle(e)}}
   finally{if(g===generation){disable(false);reload.disabled=false;locks.forEach(x=>x.disabled=false)}}
  }
  box.addEventListener('toggle',()=>{if(box.open&&!data)perform('get')});
  return box
 }
 function monitorPanel(h){
  const box=el('section',null,'server-history monitor-panel'),out=el('div'),status=el('p','','cabinet-status');
  const controls=el('div',null,'inline-links');
  const button=btn('Проверить изменения',()=>check(), 'secondary');
  const recheck=btn('Повторить расчёт по тем же параметрам',()=>recalculate(),'secondary');recheck.hidden=true;
  const delta=el('div');status.setAttribute('role','status');
  box.append(el('h3','Что изменилось по поставке'),el('p','Проверка сохранённой редакции № '+h.version+'. Сроки и суммы не меняются автоматически.','small'),button,status,out,controls,delta);
  controls.append(recheck);
  let report=null;
  const sourceLinks=new Set(['https://daldobro.ru/routes.html','https://daldobro.ru/indices.html','https://daldobro.ru/zakony.html','https://www.fesco.ru/ru/clients/schedule/tariffs/']);
  function current(){return box.isConnected&&active?.id===h.id&&active?.version===h.version}
  function matching(r){return r&&r.id===h.id&&r.version===h.version&&r.lifecycle?.generation===h.lifecycle?.generation}
  function detail(s){
   const d=s.details;if(!d||typeof d!=='object')return '';
   if(s.key==='route_delta'||s.key==='route_observed_same')return 'Срез '+d.previous_period+': '+d.previous_days+' дн. → '+d.observed_period+': '+d.observed_days+' дн.';
   if(s.key==='route_same_snapshot')return 'Срез: '+d.snapshot;
   if(s.key==='cargo_stale'||s.key==='cargo_context')return 'Последний месяц наблюдения: '+(d.last_observed_month||'не установлен');
   if(s.key==='law_coverage')return 'Лента: '+(d.feed_period||'нет данных')+' · событий '+d.events+' · со ссылками на официальные ресурсы '+d.events_with_official_link+' · без таких ссылок '+d.events_without_official_link;
   if(s.key==='doc_attention')return 'Требуют уточнения: '+d.count;
   if(s.key==='doc_processing')return 'Ожидают обработки: '+d.pending+' · неизвестный статус: '+d.unknown;
   if(s.key==='checklist')return 'Отмечено: '+d.marked+' из '+d.total;
   if(s.key==='freight_reference')return 'Действует до '+d.valid_until+' · 20 футов: '+(d.ct20_usd==null?'нет данных':d.ct20_usd.toLocaleString('ru-RU')+' $')+' · 40 футов: '+(d.ct40_usd==null?'нет данных':d.ct40_usd.toLocaleString('ru-RU')+' $')+'. '+(d.basis||'');
   return '';
  }
  async function check(){
   if(busy||pending||pendingImport||!current())return;disable(true);button.disabled=true;recheck.disabled=true;const g=generation;
   report=null;recheck.hidden=true;out.replaceChildren();delta.replaceChildren();status.textContent='Проверяем сохранённую поставку…';
   try{
    const r=await api.monitor(h.id);if(g!==generation||!current())return;
    if(!matching(r))throw err('version_conflict',409);
    if(!Array.isArray(r.signals))throw err('request_failed',502);
    report=r;
    status.textContent='Проверка '+new Date(r.checked_at).toLocaleString('ru-RU')+'. Даты наблюдений указаны отдельно.';
    for(const [level,name] of [['action','Необходимые действия'],['review','Требует проверки'],['info','Справочные сведения']]){
     const group=r.signals.filter(s=>s.level===level);if(!group.length)continue;
     const section=el(level==='info'?'details':'div',null,'monitor-group');const title=name+' · '+group.length;section.append(el(level==='info'?'summary':'h3',title));
     for(const s of group){
      const row=el('div',null,'monitor-signal');row.append(el('strong',s.title),el('p',s.message,'small'));const v=detail(s);if(v)row.append(el('p',v));
      if(sourceLinks.has(s.source_url))row.append(a('Источник и подробности →',s.source_url));
      section.append(row)
     }
     out.append(section)
    }
    out.append(el('p','Непрерывная проверка и рассылки пока не подключены. Отсутствие сигнала не доказывает отсутствие изменений.','small'));
    recheck.hidden=!r.recheck_available;
    if(!r.recheck_available&&!h.lifecycle?.archived)out.append(el('p','Для сопоставимого повторного расчёта нужна сохранённая полная оценка с явно выбранным десятизначным кодом ТН ВЭД.','small'));
   }catch(e){if(g===generation&&current()){status.textContent=e.message;handle(e)}}
   finally{if(g===generation){disable(false);button.disabled=false;recheck.disabled=false}}
  }
  async function recalculate(){
   if(busy||pending||pendingImport||!current()||!report?.recheck_available)return;
   if(!confirm('Сравнить сохранённую оценку с новым ответом калькулятора, используя тот же выбранный код и параметры партии? Сохранённая история не изменится.'))return;
   disable(true);button.disabled=true;recheck.disabled=true;const g=generation;delta.replaceChildren(el('p','Выполняется повторный расчёт…'));
   try{
    const r=await api.recheck(h.id,{expected_version:h.version,expected_generation:h.lifecycle.generation});
    if(g!==generation||!current())return;
    if(!matching(r))throw err('version_conflict',409);
    delta.replaceChildren();
    if(r.status!=='compared'||!Array.isArray(r.changes)){delta.append(el('p','Новый расчёт нельзя сопоставить с сохранённым. Уточните код, количество и параметры. История не изменена.','info'));return}
    const section=el('div',null,'entry');section.append(el('h3','Повторный расчёт · код '+r.code),el('p',r.notice,'small'));
    const names={customs_value:'Таможенная стоимость',duty:'Пошлина',vat:'НДС',fee:'Сбор',total:'Себестоимость',vat_rate:'Ставка НДС'};
    const grid=el('div',null,'compare-grid'),head=el('div',null,'compare-head');head.append(el('strong','Параметр'),el('strong','Сохранено'),el('strong','Новая оценка'));grid.append(head);
    for(const v of r.changes){
     if(!Object.hasOwn(names,v.field)||![v.previous,v.observed,v.delta].every(Number.isFinite))continue;
     const display=n=>v.field==='vat_rate'?n.toLocaleString('ru-RU')+'%':money(n);
     const row=el('div',null,'compare-row');row.append(el('strong',names[v.field]));
     for(const [label,n] of [['Сохранено',v.previous],['Новая оценка',v.observed]]){const cell=el('div',null,'compare-value');cell.append(el('span',label,'compare-mobile-label'),el('span',display(n)));row.append(cell)}
     grid.append(row);
    }
    section.append(grid);const total=r.changes.find(x=>x.field==='total');
    if(total&&Number.isFinite(total.delta))section.append(el('p','Разница оценок: '+(total.delta>0?'+':'')+money(total.delta)));
    if(r.risk_level||r.previous_risk_level)section.append(el('p','Риск классификации: ранее '+(r.previous_risk_level||'не указан')+'; новый ответ '+(r.risk_level||'не указан')+'. Это не подтверждение правильности кода.','small'));
    section.append(el('p','Получен '+new Date(r.observed_at).toLocaleString('ru-RU')+'. История поставки не изменена.','small'));delta.append(section);
   }catch(e){if(g===generation&&current()){delta.replaceChildren(el('p',e.message,'info'));handle(e)}}
   finally{if(g===generation){disable(false);button.disabled=false;recheck.disabled=false}}
  }
  return box
 }
 async function save(){
  if(busy||!opened||pendingImport)return;
  if(active?.archived){say('Сначала восстановите поставку из архива.');return}
  if(linkRequiresChoice){say('Прежняя сделка недоступна. Явно выберите другую сделку или сохранение без связи.');return}
  if(active&&active.formIdentity!==getFormIdentity()){say('Открыта другая форма. Создайте отдельную поставку или восстановите нужную редакцию.');return}
  let snapshot;try{snapshot=getSnapshot();if(!snapshot?.input?.term||snapshot.input.term.trim().length<3)throw new Error('Укажите товар в текущей форме.')}catch(e){say(e.message);return}
  const deal=workspace.deals.find(d=>d.id===selection.value);
  const body={id:active?.id||null,expected_version:active?.version||0,snapshot,deal_id:deal?.id||null,expected_deal_version:deal?.version||null};
  const formIdentity=getFormIdentity(),signature=JSON.stringify(body);
  if(pending&&pending.signature!==signature){say('Состояние предыдущего сохранения неизвестно. Восстановите прежние параметры для безопасного повторения запроса.');return}
  if(!pending)pending={signature,payload:{...body,request_id:crypto.randomUUID()}};
  disable(true);const g=generation;let saved=null;
  try{
   saved=await api.save(pending.payload);if(g!==generation)return;
   pending=null;privateFormIdentity=formIdentity;active={id:saved.id,version:saved.version,formIdentity:privateFormIdentity};details.replaceChildren();details.hidden=true;
   current.textContent='Редактируется: '+snapshot.input.term+' · редакция '+saved.version;
   if(await refresh(g)){selection.value=deal?.id||'';say('Сохранена редакция '+saved.version+(saved.replayed?' — повторный запрос, без дубликата.':'.'))}
  }catch(e){if(g!==generation)return;
   if(saved){say('Редакция '+saved.version+' сохранена. Список пока не обновился.');return}
   if(e.status>=400&&e.status<500)pending=null;
   handle(e)
  }finally{if(g===generation)disable(false)}
 }
 function resetOpenedSupply(id){
  if(active?.id!==id)return;
  if(privateFormIdentity!==null&&privateFormIdentity===getFormIdentity())clearAccountForm();
  active=null;privateFormIdentity=null;linkRequiresChoice=false;selection.value='';details.replaceChildren();details.hidden=true;current.textContent='Новая поставка из текущей формы';
 }
 async function switchArchive(){
  if(!opened||busy||pending||pendingImport)return;
  archiveMode=!archiveMode;archiveButton.textContent=archiveMode?'Активные поставки':'Показать архив';
  controls.hidden=archiveMode;archiveHint.hidden=!archiveMode;list.replaceChildren();details.replaceChildren();details.hidden=true;
  await open();
 }
 function lifecycleBody(x){return {expected_version:x.version,expected_generation:x.lifecycle?.generation??0}}
 async function changeArchive(x,target){
  if(!opened||busy||pending||pendingImport)return;
  disable(true);const g=generation;let changed=false;
  try{
   await api.archive(x.id,{...lifecycleBody(x),archived:target});changed=true;
   if(g!==generation)return;
   resetOpenedSupply(x.id);list.replaceChildren();
   await refresh(g);if(g===generation)say(target?'Поставка перенесена в архив. История сохранена.':'Поставка восстановлена из архива.');
  }catch(e){if(g===generation){if(changed&&e.status!==401)say('Состояние изменено, но список пока не обновился.');else handle(e)}}finally{if(g===generation)disable(false)}
 }
 async function deleteHistory(x){
  if(!opened||busy||pending||pendingImport||!x.lifecycle?.archived)return;
  if(!confirm('Удалить все редакции поставки «'+x.snapshot.input.term+'»? Сделка и документы останутся. Если история нужна, сначала скачайте копию.'))return;
  if(prompt('Для подтверждения напишите УДАЛИТЬ')!=='УДАЛИТЬ'){say('Удаление отменено.');return}
  disable(true);const g=generation;let deleted=false;
  try{
   await api.deleteHistory(x.id,{...lifecycleBody(x),confirmation:'DELETE_SUPPLY_HISTORY'});deleted=true;
   if(g!==generation)return;
   resetOpenedSupply(x.id);list.replaceChildren();await refresh(g);if(g===generation)say('История поставки удалена из кабинета. Сделка и документы сохранены.');
  }catch(e){if(g===generation){if(deleted&&e.status!==401)say('История удалена, но список пока не обновился.');else handle(e)}}finally{if(g===generation)disable(false)}
 }
 async function downloadHistory(x){
  if(!opened||busy||pending||pendingImport)return;
  disable(true);const g=generation;
  try{
   const data=await api.exportHistory(x.id);if(g!==generation)return;
   const u=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'})),link=el('a');
   link.href=u;link.download='daldobro-supply-'+x.id+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);
   say('Запрошено скачивание истории. Копия не содержит оригиналов документов и прав доступа к сделкам.');
  }catch(e){if(g===generation)handle(e)}finally{if(g===generation)disable(false)}
 }
 async function importBackup(data){
  if(!opened){say('Сначала откройте кабинет аккаунта.');return}
  if(busy||pending)return;
  if(data?.schema!=='daldobro.supply-backup.v1'||!Array.isArray(data.revisions)||!data.revisions.length||data.revisions.length>100){say('Это не поддерживаемая копия истории.');return}
  const signature=JSON.stringify(data);
  if(new TextEncoder().encode(signature).length>4400000){say('Копия слишком большая.');return}
  if(pendingImport&&pendingImport.signature!==signature){say('Состояние прежнего импорта неизвестно. Выберите тот же файл для безопасного повтора.');return}
  if(!pendingImport){
   if(!confirm('Восстановить '+data.revisions.length+' редакций как новую поставку? Старые связи со сделками и оригиналы документов не переносятся.'))return;
   pendingImport={signature,payload:{request_id:crypto.randomUUID(),backup:data}}
  }
  disable(true);const g=generation;let imported=null;
  try{
   imported=await api.importHistory(pendingImport.payload);if(g!==generation)return;
   pendingImport=null;archiveMode=false;archiveButton.textContent='Показать архив';controls.hidden=false;archiveHint.hidden=true;details.replaceChildren();details.hidden=true;
   if(await refresh(g))say('Восстановлена отдельная поставка. Редакций: '+imported.version+'. Свяжите её со своей сделкой при необходимости.');
  }catch(e){if(g!==generation)return;if(imported){say('Поставка восстановлена, но список пока не обновился.');return}if(e.status>=400&&e.status<500)pendingImport=null;handle(e)}
  finally{if(g===generation)disable(false)}
 }
 async function importFile(){
  const file=fileInput.files?.[0];fileInput.value='';
  if(!file)return;
  if(file.size>4400000){say('Копия слишком большая.');return}
  const g=generation;
  try{const data=JSON.parse(await file.text());if(g===generation)await importBackup(data)}
  catch(e){if(g===generation)say('Не удалось прочитать JSON-копию истории.')}
 }
 fileInput.addEventListener('change',importFile);
 async function download(doc){
  if(busy)return;disable(true);const g=generation;
  try{const blob=await api.original(doc.id);if(g!==generation)return;const u=URL.createObjectURL(blob),link=el('a');link.href=u;link.download=String(doc.filename||'document').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_');document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);say('Оригинал получен из существующего кабинета.')}
  catch(e){if(g===generation)handle(e)}finally{if(g===generation)disable(false)}
 }
 selection.addEventListener('change',()=>{if(selection.value!=='__choose__')linkRequiresChoice=false});
 const onStorage=e=>{if(e.key==='dd_token'||e.key===null)clear('Аккаунт изменился. Откройте кабинет заново.')};
 global.addEventListener('storage',onStorage);
 const onHide=()=>clear('Сессия панели закрыта.');
 global.addEventListener('pagehide',onHide);
 return {startNew,importBackup,isPrivateForm:()=>privateFormIdentity!==null&&privateFormIdentity===getFormIdentity(),destroy(){global.removeEventListener('storage',onStorage);global.removeEventListener('pagehide',onHide);clear('');root.replaceChildren()}}
}
global.DalDobroAccountSupplies={mount};
})(window);
