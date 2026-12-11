import { createApi, startDeletion, deletionNotice } from './workflow.mjs';
const byId = id => document.getElementById(id), status = byId('status');
const storageKey = 'ga-social-production-deletion-receipt-v1';
const deletionEnabled = window.GA_DELETION_CONFIG?.deletionEnabled === true;
function setControls() { for (const button of document.querySelectorAll('button')) button.disabled = !api || (!deletionEnabled && ['delete-button','resume-button','recover-button','factor-confirm'].includes(button.id)); }
let api, busy = false, recoveryToken = null, watchReceipt = false;
async function chooseFactor(factors) {
  const select=byId('factor'); select.replaceChildren();
  for(const factor of factors){const option=document.createElement('option');option.value=factor.id;option.textContent=factor.friendly_name || 'Authenticator '+(select.options.length+1);select.append(option);}
  byId('factor-choice').hidden=false;byId('factor-confirm').disabled=false;
  return new Promise(resolve=>{byId('factor-confirm').onclick=()=>{byId('factor-choice').hidden=true;byId('factor-confirm').disabled=true;resolve(select.value);};});
}
const fragment = new URLSearchParams(location.hash.slice(1));
history.replaceState(null, '', location.pathname); // Never leave emailed tokens in history.
if (fragment.get('type') === 'recovery') recoveryToken = fragment.get('access_token');
fragment.delete('access_token'); fragment.delete('refresh_token');
try { api = createApi(window.GA_DELETION_CONFIG); } catch (e) { status.textContent = e.message; }
try { byId('receipt').value = sessionStorage.getItem(storageKey) || ''; } catch { /* Receipt remains visible if storage is unavailable. */ }
setControls();
if (recoveryToken && api) { byId('recovery-form').hidden = false; byId('delete-form').hidden = true; }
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
byId('reset-button').addEventListener('click', () => { void run(async () => {
  if (!byId('email').reportValidity() || !byId('email').value) throw Error('Enter your GA Social email first.');
  await api('/auth/v1/recover?redirect_to='+encodeURIComponent(location.origin+location.pathname), { email:byId('email').value.trim() });
  status.textContent = 'If that account exists, a reset link will arrive by email. No deletion has been requested.';
}); });
byId('recovery-form').addEventListener('submit', event => { event.preventDefault(); void run(async () => {
  await api('/auth/v1/user', { password:byId('new-password').value }, recoveryToken, 'PUT');
  await api('/auth/v1/logout?scope=local', {}, recoveryToken).catch(() => {});
  recoveryToken = null; byId('new-password').value = ''; byId('recovery-form').hidden = true; byId('delete-form').hidden = false;
  status.textContent = deletionEnabled ? 'Password updated. Sign in above and type DELETE if you still want to delete your account.' : 'Password updated. Account deletion is not operational yet. No deletion was requested.';
}); });

byId('recover-button').addEventListener('click',()=>void run(async()=>{
 const receipt=byId('receipt').value.trim();
 show(await api('/functions/v1/account-deletion',{action:'resume',receipt}));
 show(await api('/functions/v1/account-deletion',{action:'status',receipt}));
}));
// Status-only polling: may record one completion notice, never invokes deletion.
// Poll only after acceptance while visible; stop after confirmed completion.
setInterval(()=>{if(watchReceipt&&!busy&&api&&document.visibilityState==='visible')void run(async()=>show(await api('/functions/v1/account-deletion',{action:'status',receipt:byId('receipt').value.trim()})),true);},30000);
