/* Keyboard support for existing legacy choices; no requests or new actions. */
(function(){'use strict';
function prepare(){document.querySelectorAll('.plan[data-plan],.chip[data-k]').forEach(function(el){if(el.tagName==='BUTTON')return;el.setAttribute('role','button');el.tabIndex=0;el.setAttribute('aria-pressed',String(el.classList.contains('sel')||el.classList.contains('active')||el.classList.contains('on')));});}
document.addEventListener('keydown',function(e){var el=e.target.closest('.plan[data-plan],.chip[data-k]');if(!el||el.tagName==='BUTTON'||e.altKey||e.ctrlKey||e.metaKey)return;if(e.key==='Enter'||e.key===' '){e.preventDefault();el.click();prepare();}});
document.addEventListener('click',function(e){if(e.target.closest('.plan[data-plan],.chip[data-k]'))setTimeout(prepare,0);});
prepare();var chips=document.getElementById('chips');if(chips)new MutationObserver(prepare).observe(chips,{childList:true});
})();
