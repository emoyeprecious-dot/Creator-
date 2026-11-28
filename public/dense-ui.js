(()=>{'use strict';
const style=document.createElement('style');
style.textContent='.dense-confirm-backdrop{position:fixed;inset:0;z-index:2147483000;background:rgba(18,18,18,.32);display:grid;place-items:center;padding:20px}.dense-confirm-panel{width:min(100%,390px);background:#fff;color:#171717;border:1px solid #eee;border-radius:12px;box-shadow:0 22px 70px rgba(0,0,0,.18);padding:23px;font-family:Urbanist,Arial,sans-serif}.dense-confirm-panel h2{font-size:17px;font-weight:600;letter-spacing:-.025em;margin:0 0 9px}.dense-confirm-panel p{font-size:12px;line-height:1.6;color:#666;margin:0}.dense-confirm-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:22px}.dense-confirm-actions button{font:inherit;font-size:11px;padding:9px 15px;border:1px solid #ddd;border-radius:5px;background:#fff;color:#222}.dense-confirm-actions .primary{background:#171717;color:#fff;border-color:#171717}.dense-confirm-actions button:focus-visible{outline:2px solid #777;outline-offset:3px}';
document.head.appendChild(style);
window.denseConfirm=(message,options={})=>new Promise(resolve=>{
 const backdrop=document.createElement('div');backdrop.className='dense-confirm-backdrop';
 const panel=document.createElement('section');panel.className='dense-confirm-panel';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
 const heading=document.createElement('h2');heading.textContent=options.title||'Confirm action';
 const copy=document.createElement('p');copy.textContent=String(message||'Are you sure you want to continue?');
 const actions=document.createElement('div');actions.className='dense-confirm-actions';
 const cancel=document.createElement('button');cancel.type='button';cancel.textContent=options.cancelLabel||'Cancel';
 const accept=document.createElement('button');accept.type='button';accept.className='primary';accept.textContent=options.confirmLabel||'Continue';
 let finished=false;const close=value=>{if(finished)return;finished=true;document.removeEventListener('keydown',onKey);backdrop.remove();resolve(value)};
 const onKey=e=>{if(e.key==='Escape')close(false);if(e.key==='Enter'&&document.activeElement===accept)close(true)};
 cancel.addEventListener('click',()=>close(false));accept.addEventListener('click',()=>close(true));backdrop.addEventListener('click',e=>{if(e.target===backdrop)close(false)});
 actions.append(cancel,accept);panel.append(heading,copy,actions);backdrop.append(panel);document.body.append(backdrop);document.addEventListener('keydown',onKey);accept.focus();
});
})();