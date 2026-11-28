(()=>{'use strict';
if(window.__denseUiInstalled)return;window.__denseUiInstalled=true;
const css=document.createElement('style');css.id='dense-dialog-ui';
css.textContent=`
#dense-dialog-root{position:fixed;inset:0;z-index:2147483647;display:none;align-items:center;justify-content:center;padding:22px;background:rgba(28,24,25,.28);font-family:Urbanist,Arial,sans-serif}
#dense-dialog-root.is-open{display:flex}
.dense-dialog-card{width:min(100%,360px);background:#fff;color:#24201f;border:1px solid #eee8e4;border-radius:16px;padding:22px 20px 18px;box-shadow:0 18px 60px rgba(30,20,20,.18);animation:denseDialogIn .16s ease-out}
.dense-dialog-brand{font-size:9px;font-weight:800;letter-spacing:.2em;color:#8c5c75;margin-bottom:17px}
.dense-dialog-title{font-size:19px;font-weight:700;letter-spacing:-.035em;margin:0 0 7px;color:#282020}
.dense-dialog-message{font-size:12px;line-height:1.6;color:#706a67;margin:0;overflow-wrap:anywhere;white-space:pre-wrap}
.dense-dialog-card.is-success .dense-dialog-title{color:#38694d}
.dense-dialog-card.is-error .dense-dialog-title{color:#a13e39}
.dense-dialog-card.is-info .dense-dialog-title{color:#282020}
.dense-dialog-input{display:block;width:100%;height:42px;margin-top:14px;padding:0 12px;border:1px solid #ded8d3;border-radius:9px;background:#fff;color:#24201f;font:12px Urbanist,Arial,sans-serif;outline:none}
.dense-dialog-input:focus{border-color:#8c5c75;box-shadow:0 0 0 3px #8c5c751a}
.dense-dialog-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:19px}
.dense-dialog-actions button{min-height:36px;padding:0 15px;border:1px solid #e1dbd6;border-radius:9px;background:#fff;color:#37302e;font:600 11px Urbanist,Arial,sans-serif;cursor:pointer}
.dense-dialog-actions button.primary{border-color:#292020;background:#292020;color:#fff}
.dense-dialog-actions button:disabled{opacity:.5;cursor:wait}
@keyframes denseDialogIn{from{opacity:0;transform:translateY(8px) scale(.985)}to{opacity:1;transform:translateY(0) scale(1)}}
@media(prefers-reduced-motion:reduce){.dense-dialog-card{animation:none}}
`;
(document.head||document.documentElement).appendChild(css);
let root=null,activeResolve=null,closeTimer=null;
function ensureRoot(){if(root?.isConnected)return root;root=document.createElement('div');root.id='dense-dialog-root';root.setAttribute('aria-live','assertive');root.innerHTML='<section class="dense-dialog-card" role="dialog" aria-modal="true"><div class="dense-dialog-brand">DENSE</div><h2 class="dense-dialog-title"></h2><p class="dense-dialog-message"></p><div class="dense-dialog-extra"></div><div class="dense-dialog-actions"></div></section>';(document.body||document.documentElement).appendChild(root);root.addEventListener('click',e=>{if(e.target===root&&activeResolve)finish(null)});return root;}
function finish(value){if(closeTimer)clearTimeout(closeTimer);closeTimer=null;const r=activeResolve;activeResolve=null;if(root)root.classList.remove('is-open');if(r)r(value);}
function openDialog(message,{kind='info',title='',buttons=[],input=null,timeout=0}={}){ensureRoot();finish(null);const card=root.querySelector('.dense-dialog-card'),heading=root.querySelector('.dense-dialog-title'),copy=root.querySelector('.dense-dialog-message'),extra=root.querySelector('.dense-dialog-extra'),actions=root.querySelector('.dense-dialog-actions');card.className='dense-dialog-card is-'+kind;heading.textContent=title||(kind==='success'?'Completed':kind==='error'?'Unable to complete':'Please confirm');copy.textContent=message instanceof Error?(message.message||'Please try again.'):String(message??'Please try again.');extra.replaceChildren();actions.replaceChildren();let field=null;if(input){field=document.createElement('input');field.className='dense-dialog-input';field.value=String(input.value??'');field.placeholder=input.placeholder||'';field.setAttribute('aria-label',input.label||'Enter a value');extra.appendChild(field);}
return new Promise(resolve=>{activeResolve=resolve;for(const item of buttons){const b=document.createElement('button');b.type='button';b.textContent=item.label;b.className=item.primary?'primary':'';b.addEventListener('click',()=>finish(item.value==='input'?(field?.value??''):item.value));actions.appendChild(b);}root.classList.add('is-open');const focus=field||actions.querySelector('button.primary')||actions.querySelector('button');focus?.focus();if(field)field.select();if(timeout>0)closeTimer=setTimeout(()=>finish(null),timeout);});}
function classify(message){const s=String(message??'');if(/could not|failed|error|invalid|unable|denied|expired|missing|not found|cannot|can't|not registered|not allowed/i.test(s))return'error';if(/\b(saved|copied|added|created|updated|deleted|removed|submitted|sent|published|paused|restored|cleared|success|completed|approved|connected|verified)\b/i.test(s))return'success';return'error';}
function feedback(message,kind){kind=kind||classify(message);const title=kind==='success'?'Success':kind==='error'?'Something went wrong':'Notice';return openDialog(message,{kind,title,buttons:[{label:'Close',primary:true,value:null}],timeout:3600});}
function confirmAction(message,options={}){return openDialog(message,{kind:'info',title:options.title||'Confirm action',buttons:[{label:options.cancelLabel||'Cancel',value:false},{label:options.confirmLabel||'Continue',primary:true,value:true}]});}
function promptValue(message,defaultValue='',options={}){return openDialog(message,{kind:'info',title:options.title||'Enter details',input:{value:defaultValue,label:options.inputLabel,placeholder:options.placeholder},buttons:[{label:options.cancelLabel||'Cancel',value:null},{label:options.confirmLabel||'Save',primary:true,value:'input'}]});}
window.denseNotify=(message,kind='success',duration=3600)=>feedback(message,kind);
window.denseFeedback=feedback;window.denseConfirm=confirmAction;window.densePrompt=promptValue;
try{Object.defineProperty(window,'alert',{configurable:true,writable:true,value:message=>{feedback(message);}});Object.defineProperty(window,'confirm',{configurable:true,writable:true,value:message=>confirmAction(message)});Object.defineProperty(window,'prompt',{configurable:true,writable:true,value:(message,value)=>promptValue(message,value)});}catch(_){window.alert=message=>feedback(message);window.confirm=message=>confirmAction(message);window.prompt=(message,value)=>promptValue(message,value);}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&root?.classList.contains('is-open'))finish(null);});
})();