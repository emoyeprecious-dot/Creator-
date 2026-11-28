(()=>{'use strict';
if(window.__denseUiInstalled)return;window.__denseUiInstalled=true;
const style=document.createElement('style');
style.id='dense-mini-notification-styles';
style.textContent=`
.dense-notice-stack{position:fixed;z-index:2147483000;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(calc(100vw - 28px),430px);display:flex;flex-direction:column;gap:8px;pointer-events:none;font-family:Urbanist,Arial,sans-serif}
.dense-notice{box-sizing:border-box;width:100%;padding:12px 13px;border:1px solid #d8e6dc;border-radius:10px;background:#f2f8f4;color:#28553a;box-shadow:0 8px 26px rgba(0,0,0,.09);font-size:12px;line-height:1.55;overflow-wrap:anywhere;pointer-events:auto;animation:denseNoticeIn .18s ease-out}
.dense-notice.is-error{border-color:#efd5d2;background:#fff5f4;color:#8d302b}
.dense-notice.is-info{border-color:#e5e2dc;background:#fff;color:#292929}
.dense-notice-message{margin:0;white-space:pre-wrap}
.dense-notice-actions{display:flex;justify-content:flex-end;gap:7px;margin-top:10px}
.dense-notice-actions button{appearance:none;border:1px solid #d8d4cf;border-radius:8px;background:#fff;color:#262626;padding:7px 12px;font:600 11px Urbanist,Arial,sans-serif;cursor:pointer}
.dense-notice-actions button.primary{background:#171717;border-color:#171717;color:#fff}
.dense-notice-actions button:disabled{opacity:.55;cursor:wait}
.dense-notice-input{display:block;width:100%;box-sizing:border-box;margin-top:10px;padding:10px 11px;border:1px solid #d9d4cf;border-radius:8px;background:#fff;color:#171717;font:12px Urbanist,Arial,sans-serif;outline:none}
.dense-notice-input:focus{border-color:#8c5c75;box-shadow:0 0 0 3px rgba(140,92,117,.12)}
@keyframes denseNoticeIn{from{opacity:0;transform:translateY(7px)}to{opacity:1;transform:translateY(0)}}
@media(prefers-reduced-motion:reduce){.dense-notice{animation:none}}
`;
(document.head||document.documentElement).appendChild(style);
let stack;
function getStack(){if(stack?.isConnected)return stack;stack=document.createElement('div');stack.className='dense-notice-stack';stack.setAttribute('aria-live','polite');stack.setAttribute('aria-relevant','additions text');document.body.appendChild(stack);return stack;}
function cleanMessage(value){if(value instanceof Error)return value.message||'Something went wrong. Please try again.';if(typeof value==='string')return value;if(value==null)return 'Please try again.';try{return JSON.stringify(value)}catch(_){return String(value)}}
function makeNotice(message,kind='success'){const card=document.createElement('div');card.className='dense-notice'+(kind==='error'?' is-error':kind==='info'?' is-info':'');card.setAttribute('role',kind==='error'?'alert':'status');const copy=document.createElement('p');copy.className='dense-notice-message';copy.textContent=cleanMessage(message);card.appendChild(copy);getStack().appendChild(card);return card;}
function notify(message,kind='success',duration=3600){const card=makeNotice(message,kind);if(duration>0){const timer=setTimeout(()=>{card.style.opacity='0';card.style.transform='translateY(5px)';setTimeout(()=>card.remove(),180)},duration);card.addEventListener('click',()=>{clearTimeout(timer);card.remove()},{once:true});}return card;}
function actionButton(label,primary,handler){const button=document.createElement('button');button.type='button';button.textContent=label;if(primary)button.className='primary';button.addEventListener('click',handler);return button;}
function confirmAction(message,options={}){return new Promise(resolve=>{const card=makeNotice(message,'info');card.setAttribute('role','alertdialog');card.setAttribute('aria-modal','false');const actions=document.createElement('div');actions.className='dense-notice-actions';let done=false;const finish=value=>{if(done)return;done=true;document.removeEventListener('keydown',onKey);card.remove();resolve(value)};const onKey=e=>{if(e.key==='Escape')finish(false);if(e.key==='Enter'&&document.activeElement===accept)finish(true)};const cancel=actionButton(options.cancelLabel||'Cancel',false,()=>finish(false));const accept=actionButton(options.confirmLabel||'Continue',true,()=>finish(true));actions.append(cancel,accept);card.appendChild(actions);document.addEventListener('keydown',onKey);accept.focus();});}
function promptValue(message,defaultValue='',options={}){return new Promise(resolve=>{const card=makeNotice(message,'info');card.setAttribute('role','dialog');const input=document.createElement('input');input.className='dense-notice-input';input.type='text';input.value=String(defaultValue??'');input.setAttribute('aria-label',options.inputLabel||'Enter a value');const actions=document.createElement('div');actions.className='dense-notice-actions';let done=false;const finish=value=>{if(done)return;done=true;document.removeEventListener('keydown',onKey);card.remove();resolve(value)};const onKey=e=>{if(e.key==='Escape')finish(null);if(e.key==='Enter')finish(input.value)};const cancel=actionButton(options.cancelLabel||'Cancel',false,()=>finish(null));const accept=actionButton(options.confirmLabel||'Save',true,()=>finish(input.value));actions.append(cancel,accept);card.append(input,actions);document.addEventListener('keydown',onKey);input.focus();input.select();});}
function feedback(message,kind){const text=cleanMessage(message);if(!kind){const failed=/could not|failed|error|invalid|unable|denied|expired|missing|not found|cannot|can't|does not|not registered|not allowed/i.test(text);const succeeded=/\b(saved|copied|added|created|updated|deleted|removed|submitted|sent|published|paused|restored|cleared|success|completed|approved|connected|verified)\b/i.test(text);kind=failed||!succeeded?'error':'success';}return notify(text,kind,4200);}
window.denseNotify=notify;window.denseFeedback=feedback;window.denseConfirm=confirmAction;window.densePrompt=promptValue;
window.alert=feedback;
window.confirm=message=>confirmAction(message);
window.prompt=(message,defaultValue)=>promptValue(message,defaultValue);
})();