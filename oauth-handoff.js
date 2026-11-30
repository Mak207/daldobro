/* Consume OAuth fragments before any analytics script sees the document URL. */
(function(){
'use strict';
const h=new URLSearchParams(location.hash.slice(1));
let token=h.get('t')||'',error=h.get('err')||'';
if(token||error)history.replaceState(null,'',location.pathname+location.search);
Object.defineProperty(window,'ddConsumeOAuthFragment',{configurable:true,value:function(){
 const value={token,error};token='';error='';delete window.ddConsumeOAuthFragment;return value;
}});
})();
