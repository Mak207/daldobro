/* Keep Telegram launch state and the existing OAuth callback on one origin.
   The existing fragment is transferred only as a fragment, never a query. */
(function(){
'use strict';
if(location.origin==='https://daldobro.ru'&&
   ['/miniapp.html','/preview-v2/miniapp.html'].includes(location.pathname)){
 location.replace('https://www.daldobro.ru'+location.pathname+location.search+location.hash);
}
})();
