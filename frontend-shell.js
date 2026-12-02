/* Small navigation and Telegram bridge layer; no authentication or telemetry. */
(function(){
'use strict';
const main=document.getElementById('main');
if(!main)return;
function normalizeLegacyRoute(){
 if(location.hash==='#check'){history.replaceState(null,'',location.pathname+location.search+'#company');showPage();}
}
normalizeLegacyRoute();
// Preserve product/deep links from the existing site; never calculate on arrival.
(function prefillFromLink(){
 const params=new URLSearchParams(location.search);
 if(!params.has('term')||typeof applyForm!=='function')return;
 const term=params.get('term')||'',values={term,vat:params.get('vat')||'22'};
 let valid=term.length>=3&&term.length<=400&&!/[\x00-\x1f\x7f]/.test(term)&&['10','22'].includes(values.vat);
 for(const key of ['goods','freight','insurance','qty']){
  const value=params.get(key)||'';values[key]=value;
  if(value!==''&&(!/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(value)||value.length>40||!Number.isFinite(Number(value))||Number(value)<0||(['goods','qty'].includes(key)&&Number(value)<=0)))valid=false;
 }
 const freightCalc=window.DalDobroFreight.fromParams(params);
 if(freightCalc){const result=window.DalDobroFreight.evaluate(freightCalc);if(result.state!=='ready'||(values.freight!==''&&Number(values.freight)!==Number(result.total)))valid=false;else values.freight=result.total;}
 const code=params.get('code')||'';
 if(code&&!/^[0-9]{10}$/.test(code))valid=false;
 if(valid){applyForm(values,code||null,freightCalc);const note=document.createElement('p');note.className='small';note.setAttribute('role','status');note.textContent='Параметры подставлены из ссылки. Проверьте их перед расчётом.';document.getElementById('quote-error').insertAdjacentElement('beforebegin',note);}
 else document.getElementById('quote-error').textContent='Параметры ссылки не распознаны. Введите товар и суммы самостоятельно.';
 if(['','home','calc'].includes(location.hash.slice(1))){history.replaceState(null,'',location.pathname+location.search+'#calc');showPage();}
})();
const routeNames=new Set(Array.from(document.querySelectorAll('[data-page]'),p=>p.dataset.page));
const current=()=>routeNames.has(location.hash.slice(1))?location.hash.slice(1):'home';
document.querySelector('.skip')?.addEventListener('click',event=>{
 event.preventDefault();main.focus({preventScroll:true});main.scrollIntoView({block:'start',behavior:'instant'});
});
const tg=document.querySelector('meta[name="dd-miniapp"]')?window.Telegram?.WebApp:null;
// Let Telegram open its own public channel, with the ordinary href as fallback.
document.addEventListener('click',event=>{
 if(!tg||typeof tg.openTelegramLink!=='function'||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
 const anchor=event.target.closest('a[href="https://t.me/DalDobro_media"]');
 if(!anchor)return;
 try{tg.openTelegramLink(anchor.href);event.preventDefault();}catch{}
});
const back=tg?.BackButton;
let routeStack=[current()],backNavigation=false;
function update(){
 normalizeLegacyRoute();
 const name=current(),page=document.querySelector('[data-page="'+name+'"]');
 const heading=page?.querySelector('h1');
 if(heading){if(!heading.id)heading.id='heading-'+name;main.setAttribute('aria-labelledby',heading.id);}
 for(const a of document.querySelectorAll('.account')){if(name==='saved')a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
 if(backNavigation)backNavigation=false;
 else if(routeStack.at(-1)!==name)routeStack.push(name);
 try{if(name==='home')back?.hide?.();else back?.show?.();}catch{}
}
function goBack(){
 const name=current();
 if(routeStack.at(-1)!==name)update();
 if(routeStack.length>1){routeStack.pop();backNavigation=true;location.hash=routeStack.at(-1);}
 else{const parents={routes:'market',laws:'home'};location.hash=parents[name]||'home';}
}
if(tg){
 try{tg.ready?.();tg.expand?.();back?.onClick?.(goBack);document.documentElement.dataset.miniapp='true';}catch{}
}
window.addEventListener('hashchange',update);
window.addEventListener('pagehide',()=>{try{back?.offClick?.(goBack);}catch{}},{once:true});
update();
})();
