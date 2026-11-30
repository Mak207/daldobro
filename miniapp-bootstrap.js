/* Runs after the official Telegram SDK, before application code.
   Launch data is not an identity. No initData/initDataUnsafe reads or auth. */
(function(){
'use strict';
const hash=new URLSearchParams(location.hash.slice(1));
if(Array.from(hash.keys()).some(key=>key.startsWith('tgWebApp'))){
 const allowed=new Set(['home','calc','company','market','routes','laws','guide','business','saved']);
 const requested=hash.get('tgWebAppStartParam');
 const target=allowed.has(requested)?requested:'home';
 history.replaceState(null,'',location.pathname+location.search+'#'+target);
}
})();
