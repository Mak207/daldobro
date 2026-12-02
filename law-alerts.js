/* Evidence-aware legislative alerts. No subscription or storage on page load. */
(function () {
  'use strict';
  const SUBSCRIBE_URL = 'https://app.daldobro.ru/law-alerts/subscribe';
  const PAGE_SIZE = 12;
  const TOPICS = [
    {key:'duties',label:'Пошлины и налоги'},
    {key:'sanctions',label:'Санкции и платежи'},
    {key:'marking',label:'Маркировка и сертификация'},
    {key:'customs',label:'Таможня и оформление'},
    {key:'logistics',label:'Логистика и перевозки'}
  ];
  const STAGES = {draft:'Проект',published:'Акт опубликован',in_force:'Действующая норма',news:'Официальное сообщение',unknown:'Стадия не подтверждена'};
  const OFFICIAL_HOSTS = ['pravo.gov.ru','regulation.gov.ru','duma.gov.ru','eaeunion.org','government.ru','customs.gov.ru','minfin.gov.ru','minpromtorg.gov.ru','nalog.gov.ru','economy.gov.ru','minjust.gov.ru','rospotrebnadzor.ru','fsa.gov.ru','fsvps.gov.ru','rosselhoznadzor.gov.ru','gost.ru','ofac.treasury.gov','treasury.gov','europa.eu','gov.uk','legislation.gov.uk','federalregister.gov','bis.gov','ecfr.gov'];
  const $ = id => document.getElementById(id);
  const text = value => typeof value === 'string' ? value : '';
  const state = {items:[],feed:null,limit:PAGE_SIZE,loading:false,sequence:0,subscription:'idle'};
  function node(tag, content, className) {
    const el = document.createElement(tag);
    if (content !== undefined && content !== null) el.textContent = String(content);
    if (className) el.className = className;
    return el;
  }
  function officialURL(value) {
    try {
      const u = new URL(value);
      if (!['https:','http:'].includes(u.protocol) || u.username || u.password || (u.port && !['80','443'].includes(u.port))) return null;
      const host = u.hostname.toLowerCase();
      return OFFICIAL_HOSTS.some(h => host === h || host.endsWith('.'+h)) ? u.href : null;
    } catch { return null; }
  }
  function sourceLink(url, label) {
    const safe = officialURL(url);
    if (!safe) return null;
    const a = node('a',label); a.href = safe; a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  }
  function day(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value)) return null;
    const d = value.slice(0,10), parsed = new Date(d+'T00:00:00Z');
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === d ? d : null;
  }
  function today() { return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Vladivostok'}).format(new Date()); }
  function dateLabel(value) {
    const d = day(value);
    return d ? new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z')) : 'Не подтверждена';
  }
  function timeLabel(value) {
    if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return 'Не подтверждено';
    return new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Vladivostok'}).format(new Date(value))+' (Владивосток)';
  }
  function daysUntil(value) { return Math.round((Date.parse(value+'T00:00:00Z')-Date.parse(today()+'T00:00:00Z'))/86400000); }
  function hash(value) {
    let h = 2166136261;
    for (const c of value) { h ^= c.codePointAt(0); h = Math.imul(h,16777619); }
    return (h>>>0).toString(16);
  }
  function cardId(item) { return 'alert-'+encodeURIComponent(item.id); }
  function normalizeItem(raw, legacy) {
    if (!raw || typeof raw !== 'object' || !text(raw.title).trim()) return null;
    const url = officialURL(raw.url), title = raw.title.trim();
    let stageKey = Object.hasOwn(STAGES,raw.stage_key) ? raw.stage_key : 'unknown';
    if (legacy) stageKey = /проект/i.test(text(raw.stage)) ? 'draft' : /акт опубликован/i.test(text(raw.stage)) ? 'published' : /сообщение|жд|новост/i.test(text(raw.stage)) ? 'news' : 'unknown';
    let evidence = ['source_verified','source_linked'].includes(raw.evidence_level) && url ? raw.evidence_level : 'unverified';
    if (legacy && url) evidence = 'source_linked';
    const item = {
      id:text(raw.id)||'legacy-'+hash(title.toLocaleLowerCase('ru').replace(/\s+/g,' ')), title,
      summary:legacy?'':text(raw.summary), action:legacy?'':text(raw.action),
      topic:text(raw.topic), topic_label:text(raw.topic_label)||TOPICS.find(t=>t.key===raw.topic)?.label||'Правила ВЭД',
      stage_key:stageKey, stage_label:legacy?STAGES[stageKey]:text(raw.stage_label)||STAGES[stageKey],
      source_name:text(raw.source_name)|| (url?new URL(url).hostname:''), url,
      published_at:legacy?null:day(raw.published_at), detected_at:day(legacy?raw.date:raw.detected_at),
      effective_date:legacy?null:day(raw.effective_date), discussion_deadline:legacy?null:day(raw.discussion_deadline),
      deadline_kind:legacy?'':text(raw.deadline_kind), deadline_date:legacy?null:day(raw.deadline_date),
      hs_codes:Array.isArray(raw.hs_codes)?raw.hs_codes.filter(v=>typeof v==='string'&&/^[\d\s]{2,20}$/.test(v)).map(v=>v.replace(/\s/g,'')):[],
      applicability:legacy?'':text(raw.applicability), evidence_level:evidence,
      history:Array.isArray(raw.history)?raw.history:[]
    };
    // Neither elapsed time nor a date from an old feed can establish legal force.
    if (evidence !== 'source_verified' && stageKey === 'in_force') { item.stage_key='published'; item.stage_label='Акт: действие требует проверки'; }
    return item;
  }
  function deadline(item) {
    if (item.evidence_level !== 'source_verified' || !item.url) return null;
    if (item.stage_key === 'draft') {
      const d = item.discussion_deadline || (['discussion','discussion_deadline'].includes(item.deadline_kind)?item.deadline_date:null);
      return d ? {date:d,kind:'discussion',label:'Срок обсуждения',calendarTitle:'Заканчивается обсуждение проекта'} : null;
    }
    if (!['published','in_force'].includes(item.stage_key)) return null;
    if (['transition','transition_end'].includes(item.deadline_kind) && item.deadline_date) return {date:item.deadline_date,kind:'transition',label:'Переходный период до',calendarTitle:'Заканчивается переходный период'};
    const d = item.effective_date || (['effective','effective_date'].includes(item.deadline_kind)?item.deadline_date:null);
    return d ? {date:d,kind:'effective',label:'Начало действия',calendarTitle:'Начало действия требования'} : null;
  }
  function appendFact(dl, label, value, className) {
    dl.append(node('dt',label)); dl.append(node('dd',value,className));
  }
  function escapedICS(value) { return String(value).replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,'); }
  function foldedICS(line) {
    const encoder = new TextEncoder(); let current='', bytes=0, lines=[];
    for (const ch of line) {
      const size=encoder.encode(ch).length;
      if (bytes+size>75) { lines.push(current); current=' '; bytes=1; }
      current+=ch; bytes+=size;
    }
    lines.push(current); return lines.join('\r\n');
  }
  function calendar(item, due) {
    const start=due.date.replace(/-/g,''), next=new Date(due.date+'T00:00:00Z'); next.setUTCDate(next.getUTCDate()+1);
    const end=next.toISOString().slice(0,10).replace(/-/g,''), stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
    const summary=due.calendarTitle+': '+(item.summary||item.title);
    const description=[item.stage_label,item.title,item.applicability,item.action,'Первоисточник: '+item.url].filter(Boolean).join('\n\n');
    const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//DalDobro//VED Alerts//RU','CALSCALE:GREGORIAN','METHOD:PUBLISH','BEGIN:VEVENT','UID:'+encodeURIComponent(item.id)+'-'+due.kind+'@daldobro.ru','DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+start,'DTEND;VALUE=DATE:'+end,'SUMMARY:'+escapedICS(summary),'DESCRIPTION:'+escapedICS(description),'URL:'+item.url,'TRANSP:TRANSPARENT','BEGIN:VALARM','TRIGGER:-P1D','ACTION:DISPLAY','DESCRIPTION:'+escapedICS(due.calendarTitle),'END:VALARM','END:VEVENT','END:VCALENDAR'];
    const blob=new Blob([lines.map(foldedICS).join('\r\n')+'\r\n'],{type:'text/calendar;charset=utf-8'}), objectURL=URL.createObjectURL(blob);
    const a=node('a'); a.href=objectURL; a.download='daldobro-'+due.kind+'-'+due.date+'.ics'; document.body.append(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(objectURL),2000);
  }
  function renderCard(item) {
    const article=node('article',null,'law-card'); article.id=cardId(item); article.dataset.evidence=item.evidence_level;
    const top=node('div',null,'law-card-top'), stage=node('span',item.stage_label,'law-stage-label'); stage.dataset.stage=item.stage_key;
    top.append(stage,node('span',item.topic_label,'law-topic-label')); article.append(top);
    const heading=node('div',null,'law-card-heading'), h=node('h3',item.summary||item.title); heading.append(h);
    const due=deadline(item);
    if(due) {
      const d=node('div',due.label,'law-deadline'); d.append(node('strong',dateLabel(due.date)));
      const days=daysUntil(due.date), remaining=days===0?'Сегодня':days===1?'Завтра':days>1?'Через '+days+' дн.':'Указанный срок прошёл';
      d.append(node('small',remaining)); heading.append(d);
    }
    article.append(heading);
    const facts=node('dl',null,'law-facts');
    appendFact(facts,'Кого касается',item.applicability||'Применимость к конкретному товару пока не подтверждена. Проверьте условия и исключения в документе.');
    appendFact(facts,'Что сделать',item.action||(item.url?'Откройте первоисточник и проверьте состав товаров, условия и сроки.':'Дождитесь проверки первоисточника, прежде чем менять условия поставки.'),'law-action');
    if(!due) appendFact(facts,'Срок',item.stage_key==='draft'?'Дата начала действия не установлена по этой карточке.':'Подтверждённый срок в карточке не указан.');
    article.append(facts);
    const evidence=item.evidence_level==='source_verified'?'Метаданные карточки сверены с первоисточником. Полный текст и применимость проверьте в документе.':item.evidence_level==='source_linked'?'Есть ссылка на источник. Содержание, применимость и сроки требуют сверки.':'Первоисточник не подтверждён. Запись требует проверки.';
    if(item.evidence_level!=='source_verified')article.append(node('p',evidence,'law-evidence-note'));
    const actions=node('div',null,'law-card-actions'), link=sourceLink(item.url,'Первоисточник');
    if(link)actions.append(link);
    if(due&&daysUntil(due.date)>=0) { const add=node('button','Добавить в календарь'); add.type='button'; add.setAttribute('aria-label','Добавить срок в календарь'); add.addEventListener('click',()=>calendar(item,due)); actions.append(add); }
    if(actions.childElementCount)article.append(actions);
    const details=node('details'), summary=node('summary','Полное название и основание'); details.append(summary);
    const doc=node('div',null,'law-document'); doc.append(node('p',item.title,'law-document-title'),node('p',evidence,'law-evidence-note'));
    const meta=node('dl');
    if(item.source_name)appendFact(meta,'Источник',item.source_name);
    if(item.published_at)appendFact(meta,'Опубликовано источником',dateLabel(item.published_at));
    if(item.detected_at)appendFact(meta,'Обнаружено в ленте',dateLabel(item.detected_at));
    if(item.hs_codes.length)appendFact(meta,'Коды в документе',item.hs_codes.join(', '));
    if(item.effective_date&&item.stage_key!=='draft')appendFact(meta,item.evidence_level==='source_verified'?'Дата начала действия':'Дата требует сверки',dateLabel(item.effective_date));
    if(item.discussion_deadline)appendFact(meta,item.evidence_level==='source_verified'?'Окончание обсуждения':'Срок обсуждения требует сверки',dateLabel(item.discussion_deadline));
    if(meta.childElementCount)doc.append(meta);
    if(item.history.length) {
      const histories=item.history.slice(-8).filter(v=>v&&typeof v==='object'&&(text(v.summary)||text(v.note)||text(v.stage_label)));
      if(histories.length) {doc.append(node('p','История изменения:'));const list=node('ul');for(const h of histories)list.append(node('li',[(day(h.date||h.at)?dateLabel(h.date||h.at):''),text(h.summary)||text(h.note)||text(h.stage_label)].filter(Boolean).join(' — ')));doc.append(list);}
    }
    details.append(doc); article.append(details); return article;
  }
  function normalizeSearch(value) { return value.normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g,'е').trim(); }
  function filteredItems() {
    const query=normalizeSearch($('law-search').value), topic=$('law-topic').value, stage=$('law-stage').value, showUnverified=$('law-unverified').checked;
    const codeQuery=/^[\d\s]+$/.test(query)?query.replace(/\s/g,''):'';
    return state.items.filter(item=>{
      if(!showUnverified&&item.evidence_level==='unverified')return false;
      if(topic&&item.topic!==topic)return false;
      if(stage&&item.stage_key!==stage)return false;
      if(!query)return true;
      const haystack=normalizeSearch([item.title,item.summary,item.applicability,item.action,item.topic_label,item.hs_codes.join(' ')].join(' '));
      if(codeQuery)return item.hs_codes.some(c=>c.startsWith(codeQuery))||haystack.replace(/\s/g,'').includes(codeQuery);
      return query.split(/\s+/).every(word=>haystack.includes(word));
    });
  }
  function render() {
    const list=filteredItems(), shown=list.slice(0,state.limit), container=$('law-cards'); container.replaceChildren(...shown.map(renderCard)); container.setAttribute('aria-busy','false');
    renderUpcoming(list);
    $('law-count').textContent='Показано '+shown.length+' из '+list.length+' по выбранным условиям.';
    $('law-empty').hidden=!!list.length;
    $('law-more').hidden=list.length<=state.limit;
    $('law-more').textContent='Показать ещё '+Math.min(PAGE_SIZE,Math.max(0,list.length-state.limit));
  }
  function renderUpcoming(list) {
    const item=list.find(item=>{const due=deadline(item);return due&&daysUntil(due.date)>=0;});
    $('law-upcoming').hidden=!item;
    if(!item)return;
    const due=deadline(item),days=daysUntil(due.date),link=$('law-upcoming-link');
    $('law-upcoming-date').textContent=dateLabel(due.date);
    $('law-upcoming-kind').textContent=due.label+(days===0?' · сегодня':days===1?' · завтра':'')+' · в выбранной ленте';
    link.textContent=(item.summary||item.title)+' →';link.href='#'+cardId(item);
    link.onclick=event=>{event.preventDefault();const card=$(cardId(item));if(card){history.replaceState(null,'',link.href);card.tabIndex=-1;card.scrollIntoView({block:'start'});card.focus({preventScroll:true});}};
  }
  function sourceState(value) {
    if(['ok','current','healthy','available','success'].includes(value))return 'Источник доступен';
    if(['partial','degraded'].includes(value))return 'Проверен частично';
    if(value==='stale')return 'Проверка устарела';
    if(['failed','error','unavailable','blocked'].includes(value))return 'Нет свежего подтверждения';
    return 'Состояние проверки не подтверждено';
  }
  function renderSources(feed, legacy) {
    const container=$('law-source-status'); container.replaceChildren();
    const sources=Array.isArray(feed.sources)?feed.sources:[];
    if(sources.length) {
      const list=node('ul',null,'law-source-list');
      for(const src of sources.slice(0,30)) {
        if(!src||typeof src!=='object')continue;
        const li=node('li'), safe=sourceLink(src.url,text(src.name)||'Официальный источник');
        li.append(safe||node('strong',text(src.name)||'Источник'));
        li.append(node('p',sourceState(src.status)));
        li.append(node('p','Последнее успешное чтение: '+timeLabel(src.last_success_at)));
        if(text(src.detail))li.append(node('p',src.detail));
        list.append(li);
      }
      container.append(list);
    } else container.append(node('p','У этой версии ленты нет подтверждённых отметок успешного чтения по каждому источнику. Дата сборки не подтверждает полноту проверки.'));
    const warnings=Array.isArray(feed.warnings)?feed.warnings.filter(v=>typeof v==='string').slice(0,12):[];
    if(legacy)warnings.unshift('Загружена прежняя лента. Её даты означают обнаружение записи; даты действия и обсуждения отдельно не подтверждены.');
    if(warnings.length){const list=node('ul',null,'law-source-warnings');for(const warning of warnings)list.append(node('li',warning));container.append(list);}
    if(feed.generated_at)container.append(node('p','Лента сформирована: '+timeLabel(feed.generated_at)+'. Время проверки каждого источника указано отдельно.'));
  }
  function applyFeed(feed, legacy) {
    const rows=Array.isArray(feed.items)?feed.items:[], byId=new Map();
    for(const raw of rows.slice(0,2000)) {
      const item=normalizeItem(raw,legacy); if(!item)continue;
      const old=byId.get(item.id);
      if(!old||(item.detected_at||item.published_at||'')>(old.detected_at||old.published_at||''))byId.set(item.id,item);
    }
    state.items=Array.from(byId.values()); state.feed=feed;
    state.items.sort((a,b)=>{
      const da=deadline(a),db=deadline(b),futureA=da&&daysUntil(da.date)>=0,futureB=db&&daysUntil(db.date)>=0;
      if(!!futureA!==!!futureB)return futureA?-1:1;
      if(futureA&&futureB&&da.date!==db.date)return da.date.localeCompare(db.date);
      const weights={source_verified:0,source_linked:1,unverified:2};
      return weights[a.evidence_level]-weights[b.evidence_level]||(b.published_at||b.detected_at||'').localeCompare(a.published_at||a.detected_at||'');
    });
    const existing=$('law-topic').value, topics=new Map(TOPICS.map(t=>[t.key,t.label]));
    for(const item of state.items)if(item.topic)topics.set(item.topic,item.topic_label);
    $('law-topic').replaceChildren(node('option','Все темы'));
    $('law-topic').firstElementChild.value='';
    for(const [key,label] of topics){const option=node('option',label);option.value=key;$('law-topic').append(option);}
    if(topics.has(existing))$('law-topic').value=existing;
    $('law-unverified-count').textContent='('+state.items.filter(i=>i.evidence_level==='unverified').length+')';
    const timestamp=typeof feed.generated_at==='string'?Date.parse(feed.generated_at):NaN;
    const old=Number.isFinite(timestamp)&&Date.now()-timestamp>48*60*60*1000;
    const sources=Array.isArray(feed.sources)?feed.sources:[];
    const hasMissingCheck=!sources.length||sources.some(s=>!s||!['ok','current','healthy','available','success'].includes(s.status)||!Number.isFinite(Date.parse(s.last_success_at))||Date.now()-Date.parse(s.last_success_at)>48*60*60*1000);
    const reported=['current','partial','stale'].includes(feed.data_status)?feed.data_status:'partial';
    const status=legacy?'partial':old?'stale':reported==='current'&&hasMissingCheck?'partial':reported;
    $('law-health').dataset.state=status;
    $('law-health').textContent=status==='current'?'Лента доступна. Подтверждение и источник показаны в каждой карточке.':status==='stale'?'Лента требует обновления. Перед действием проверьте документ и срок в первоисточнике.':'Проверка источников частичная. В основной ленте — записи со ссылкой; неподтверждённые можно включить отдельно.';
    renderSources(feed,legacy); $('law-load-error').hidden=true; render();
    const target=location.hash.slice(1);
    if(target.startsWith('alert-')) {
      const item=state.items.find(i=>cardId(i)===target);
      if(item){if(item.evidence_level==='unverified')$('law-unverified').checked=true;state.limit=state.items.length;render();$(target)?.scrollIntoView({block:'start'});}
    }
  }
  async function fetchJSON(url) {
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
    try {const response=await fetch(url,{cache:'no-store',credentials:'omit',signal:controller.signal});if(!response.ok)throw new Error('HTTP '+response.status);return await response.json();}
    finally {clearTimeout(timeout);}
  }
  async function load() {
    if(state.loading)return;state.loading=true;const seq=++state.sequence;
    $('law-retry').disabled=true;$('law-cards').setAttribute('aria-busy','true');
    try {
      let feed,legacy=false;
      try {feed=await fetchJSON('/data/law_service.json');if(feed.schema_version!==2||!Array.isArray(feed.items))throw new Error('Unsupported feed');}
      catch {feed=await fetchJSON('/data/law_radar.json');legacy=true;if(!Array.isArray(feed.items))throw new Error('Invalid fallback');}
      if(seq===state.sequence)applyFeed(feed,legacy);
    } catch {
      state.items=[];state.feed=null;
      $('law-cards').replaceChildren();$('law-count').textContent='Проверка ленты не завершена.';$('law-health').dataset.state='error';$('law-health').textContent='Нет ответа от источника данных. Это не означает, что изменений нет.';
      $('law-load-error').hidden=false;$('law-empty').hidden=true;$('law-more').hidden=true;$('law-upcoming').hidden=true;
    } finally {state.loading=false;$('law-retry').disabled=false;$('law-cards').setAttribute('aria-busy','false');}
  }
  function resetFilters() {$('law-search').value='';$('law-topic').value='';$('law-stage').value='';$('law-unverified').checked=false;state.limit=PAGE_SIZE;if(state.feed)render();}
  function subscriptionStatus(message,kind) {$('law-subscribe-status').textContent=message;$('law-subscribe-status').dataset.state=kind;}
  async function subscribe(event) {
    event.preventDefault();
    if(['pending','unknown','success'].includes(state.subscription))return;
    const form=$('law-subscribe-form');if(!form.reportValidity())return;
    const topics=Array.from(form.querySelectorAll('input[name=topic]:checked'),i=>i.value);
    if(!topics.length){subscriptionStatus('Выберите хотя бы одну тему.','error');form.querySelector('input[name=topic]')?.focus();return;}
    if(!$('law-consent').checked){subscriptionStatus('Для подписки нужно ваше согласие на выбранные уведомления.','error');return;}
    const email=$('law-email').value.trim(),button=$('law-subscribe-button'),controller=new AbortController();
    const inputs=Array.from(form.querySelectorAll('input'));
    state.subscription='pending';button.disabled=true;inputs.forEach(input=>input.disabled=true);button.textContent='Сохраняем подписку…';form.setAttribute('aria-busy','true');subscriptionStatus('Запрос отправляется.','pending');
    const timeout=setTimeout(()=>controller.abort(),15000);
    try {
      const response=await fetch(SUBSCRIBE_URL,{method:'POST',headers:{'Content-Type':'text/plain'},credentials:'omit',redirect:'error',cache:'no-store',signal:controller.signal,body:JSON.stringify({email,topics:topics.join(','),alerts:true,offers:false})});
      let result;try {result=await response.json();}catch {throw new Error('Unconfirmed response');}
      const savedTopics=Array.isArray(result?.topics)?result.topics:[];
      const sameTopics=savedTopics.length===topics.length&&topics.every(t=>savedTopics.includes(t));
      if(response.ok&&result?.ok===true&&result.active===true&&sameTopics){state.subscription='success';button.textContent='Подписка сохранена';subscriptionStatus('Подписка на выбранные темы сохранена. Отключить её можно по ссылке в письме.','success');}
      else if(response.status<500&&result?.ok===false){state.subscription='idle';button.disabled=false;button.textContent='Получать письма по темам';subscriptionStatus('Подписку не удалось сохранить. '+(text(result.error)||'Проверьте адрес и выбранные темы.'),'error');}
      else throw new Error('Unconfirmed response');
    } catch {
      state.subscription='unknown';button.textContent='Ответ не подтверждён';subscriptionStatus('Ответ сервера не получен. Неизвестно, сохранилась ли подписка. Повторная отправка на этой странице отключена. Уточнить состояние можно: hello@daldobro.ru.','unknown');
    } finally {clearTimeout(timeout);if(state.subscription!=='unknown')inputs.forEach(input=>input.disabled=false);form.setAttribute('aria-busy','false');}
  }
  for(const t of TOPICS) {
    const label=node('label',null,'law-check'),input=node('input');input.type='checkbox';input.name='topic';input.value=t.key;label.append(input,node('span',t.label));$('law-subscribe-topics').append(label);
  }
  $('law-filters').addEventListener('submit',event=>event.preventDefault());
  $('law-filters').addEventListener('reset',event=>{event.preventDefault();resetFilters();});
  for(const id of ['law-search','law-topic','law-stage','law-unverified'])$(id).addEventListener(id==='law-search'?'input':'change',()=>{state.limit=PAGE_SIZE;if(state.feed)render();});
  $('law-empty-reset').addEventListener('click',resetFilters);
  $('law-more').addEventListener('click',()=>{const before=state.limit;state.limit+=PAGE_SIZE;render();const next=$('law-cards').children[before];if(next){next.tabIndex=-1;next.focus({preventScroll:true});}});
  $('law-retry').addEventListener('click',load);
  $('law-subscribe-form').addEventListener('submit',subscribe);
  $('law-subscribe-form').addEventListener('change',()=>{if(state.subscription==='success'){state.subscription='idle';$('law-subscribe-button').disabled=false;$('law-subscribe-button').textContent='Сохранить новые настройки';subscriptionStatus('Настройки изменены. Нажмите кнопку, чтобы сохранить их.','idle');}});
  const params=new URLSearchParams(location.search);$('law-search').value=(params.get('q')||'').slice(0,160);
  load();
})();
