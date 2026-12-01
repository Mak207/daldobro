/* Opt-in integration for a future account-enabled 2.0 build. Not loaded by the current local preview. */
(function(){
'use strict';
const root=document.getElementById('account-supply-panel');
if(!root||!window.DalDobroAccountSupplies)return;
function drawChecklist(){
 const out=document.getElementById('doc-checklist');if(!out)return;
 out.replaceChildren();
 for(const [key,name] of [['contract','Договор или контракт'],['invoice','Инвойс / коммерческий счёт'],['packing','Упаковочный лист'],['transport','Транспортные документы'],['permits','Разрешительные документы (если нужны)']]){
  const label=document.createElement('label'),input=document.createElement('input'),text=document.createElement('span');
  label.className='doc-check';input.type='checkbox';input.checked=Boolean(state.documents?.[key]);text.textContent=name;
  input.addEventListener('change',()=>{state.documents={...state.documents,[key]:input.checked}});label.append(input,text);out.append(label)
 }
}
window.ddRenderDocChecklist=drawChecklist;
drawChecklist();
function clearForm(){
 state.id=uid();state.serverVersion=0;state.documents={};state.route=null;state.company=null;
 applyForm({vat:'22'});refreshContext();
}
const accountPanel=window.DalDobroAccountSupplies.mount({
 root,
 getSnapshot:()=>({input:readForm(),...freightExtras(),chosen:state.chosen,result:state.last,route:state.route,company:state.company,documents:{...state.documents}}),
 getFormIdentity:()=>state.id,
 restoreSnapshot:s=>{
  state.id=uid();state.serverVersion=0;state.documents={...(s.documents||{})};state.route=s.route||null;state.company=s.company||null;
  applyForm(s.input,s.chosen,s.freight_calc||null);restoreSnapshot(s.result);refreshContext();
 },
 clearAccountForm:clearForm
});
window.ddAllowLocalSave=()=>!accountPanel.isPrivateForm();
window.ddServerCopy=x=>{
 const rs=Array.isArray(x.revisions)&&x.revisions.length?x.revisions:[x];
 const backup={schema:'daldobro.supply-backup.v1',revisions:rs.map((r,i)=>({version:i+1,created:r.at||r.updated||x.updated,snapshot:{input:r.input,...(r.freight_calc?{freight_calc:r.freight_calc}:{}),chosen:r.chosen??null,result:r.result??null,route:r.route??null,company:r.company??null,documents:r.documents||{}}}))};
 accountPanel.importBackup(backup);
};
if(location.hash==='#saved')renderSaved();
document.getElementById('start-form')?.addEventListener('submit',e=>{if(!accountPanel.startNew()){e.preventDefault();e.stopImmediatePropagation()}},true);
document.getElementById('new-draft')?.addEventListener('click',e=>{if(!accountPanel.startNew()){e.preventDefault();e.stopImmediatePropagation()}},true);
})();
