import { createApi, startDeletion, deletionNotice } from './workflow.mjs';
if (document.documentElement.dataset.view === 'deletion') enableDeletion();

function enableDeletion() {
  document.title = 'Delete your GA Social account · Ghost Atlas';
  document.querySelector('main').hidden = false;
  const byId = id => document.getElementById(id), status = byId('status');
  const storageKey = 'ga-social-production-deletion-receipt-v1';
  const deletionEnabled = window.GA_DELETION_CONFIG?.deletionEnabled === true;
  function setControls() { for (const button of document.querySelectorAll('button')) button.disabled = !api || (!deletionEnabled && ['delete-button','resume-button','recover-button','factor-confirm'].includes(button.id)); }
  let api, busy = false, watchReceipt = false;
  async function chooseFactor(factors) {
    const select=byId('factor'); select.replaceChildren();
    for(const factor of factors){const option=document.createElement('option');option.value=factor.id;option.textContent=factor.friendly_name || 'Authenticator '+(select.options.length+1);select.append(option);}
    byId('factor-choice').hidden=false;byId('factor-confirm').disabled=false;
    return new Promise(resolve=>{byId('factor-confirm').onclick=()=>{byId('factor-choice').hidden=true;byId('factor-confirm').disabled=true;resolve(select.value);};});
  }
  try { api = createApi(window.GA_DELETION_CONFIG); } catch (e) { status.textContent = e.message; }
  try { byId('receipt').value = sessionStorage.getItem(storageKey) || ''; } catch { /* Receipt remains visible if storage is unavailable. */ }
  setControls();
  async function run(work, quiet = false) {
    if (busy || !api) return;
    busy = true; if (!quiet) status.textContent = 'Working...';
    for (const button of document.querySelectorAll('button')) button.disabled = true;
    try { await work(); } catch (e) { status.textContent = e.message || 'Request interrupted. Keep your receipt and retry.'; }
    finally { busy = false; byId('password').value = ''; byId('mfa-code').value=''; setControls(); }
  }
  function show(result) {
    const message=deletionNotice(result);
    if (status.textContent!==message) status.textContent=message;
    watchReceipt=result.deletion_state!=='fully_completed';
    byId('delete-form').hidden = true;
  }
  byId('delete-form').addEventListener('submit', event => { event.preventDefault(); void run(async () => {
    let receipt = byId('receipt').value;
    if (!/^[0-9a-f]{64}$/.test(receipt)) receipt = [...crypto.getRandomValues(new Uint8Array(32))].map(b=>b.toString(16).padStart(2,'0')).join('');
    byId('receipt').value = receipt;
    try { sessionStorage.setItem(storageKey, receipt); } catch { /* Displayed receipt is still usable from another browser. */ }
    show(await startDeletion(api, byId('email').value.trim(), byId('password').value, byId('confirmation').value, receipt, byId('mfa-code').value, chooseFactor));
    show(await api('/functions/v1/account-deletion', {action:'status',receipt}));
  }); });
  byId('receipt-form').addEventListener('submit', event => { event.preventDefault(); void run(async () => show(await api('/functions/v1/account-deletion', { action:'status', receipt:byId('receipt').value.trim() }))); });
  byId('recover-button').addEventListener('click',()=>void run(async()=>{
   const receipt=byId('receipt').value.trim();
   show(await api('/functions/v1/account-deletion',{action:'resume',receipt}));
   show(await api('/functions/v1/account-deletion',{action:'status',receipt}));
  }));
  // Status-only polling: may record one completion notice, never invokes deletion.
  // Poll only after acceptance while visible; stop after confirmed completion.
  setInterval(()=>{if(watchReceipt&&!busy&&api&&document.visibilityState==='visible')void run(async()=>show(await api('/functions/v1/account-deletion',{action:'status',receipt:byId('receipt').value.trim()})),true);},30000);
}
