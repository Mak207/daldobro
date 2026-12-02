/* Shared service navigation and keyboard support for existing choices. */
(function(){'use strict';
var nav=document.querySelector('.dd-site-nav');
if(nav){
 var alerts=Array.from(nav.querySelectorAll('a')).find(function(a){return new URL(a.href,location.href).pathname==='/zakony.html';});
 if(!alerts){alerts=document.createElement('a');alerts.href='/zakony.html';alerts.textContent='Предупреждения ВЭД';}
 alerts.classList.add('nav-alerts');nav.prepend(alerts);
}
function prepare(){document.querySelectorAll('.plan[data-plan],.chip[data-k]').forEach(function(el){if(el.tagName==='BUTTON')return;el.setAttribute('role','button');el.tabIndex=0;el.setAttribute('aria-pressed',String(el.classList.contains('sel')||el.classList.contains('active')||el.classList.contains('on')));});}
document.addEventListener('keydown',function(e){var el=e.target.closest('.plan[data-plan],.chip[data-k]');if(!el||el.tagName==='BUTTON'||e.altKey||e.ctrlKey||e.metaKey)return;if(e.key==='Enter'||e.key===' '){e.preventDefault();el.click();prepare();}});
document.addEventListener('click',function(e){if(e.target.closest('.plan[data-plan],.chip[data-k]'))setTimeout(prepare,0);});
prepare();var chips=document.getElementById('chips');if(chips)new MutationObserver(prepare).observe(chips,{childList:true});
})();
