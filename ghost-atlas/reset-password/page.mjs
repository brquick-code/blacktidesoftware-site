import { accountClient, AuthError, origin, verifiedMfa } from '../account/client.mjs';

const el = id => document.getElementById(id);
const forms = [...document.forms];
let api, session, busy = false;

function show(step, title, message) {
  for (const form of forms) {
    form.hidden = form.id !== step;
    form.reset();
  }
  el('title').textContent = title;
  el('description').textContent = message;
  el('error').textContent = '';
  el('again').hidden = !['invalid','sent','mfa','blocked'].includes(step);
  if (step !== 'request') el('title').focus();
}

function finish() {
  const token = session?.token;
  session = null;
  if (token) void api.logout(token);
}

function invalid() {
  finish();
  show('invalid', 'This link is unavailable', 'It may have expired or already been used. Request a new link and open the newest email.');
}

function handleError(error, step) {
  if (error.status === 429) {
    el('error').textContent = 'Too many attempts. Wait a few minutes before trying again.';
  } else if (error.code === 'same_password' || error.code === 'weak_password' ||
             (step === 'change' && error.status === 422)) {
    el('error').textContent = 'Choose a stronger password that’s different from your current password.';
  } else if (step === 'mfa' && [400, 422, 403].includes(error.status)) {
    el('error').textContent = 'That code didn’t work. Try the latest code from the selected authenticator.';
  } else if (step === 'request') {
    el('error').textContent = 'We couldn’t send a link. Check your connection and try again.';
  } else if (step === 'change' && (!error.status || error.status >= 500)) {
    finish();
    show('blocked', 'Update unconfirmed', 'Try signing in with your new password. If that doesn’t work, request another link.');
  } else if (!error.status || error.status >= 500) {
    finish();
    show('blocked', 'Connection interrupted', 'We couldn’t verify your session. Check your connection and request a new link.');
  } else {
    invalid();
  }
}

async function run(step, work) {
  if (busy) return;
  busy = true;
  el('error').textContent = '';
  for (const button of document.querySelectorAll('button')) button.disabled = true;
  const active = el(step)?.querySelector('button');
  const label = active?.textContent;
  if (active) active.textContent = 'Working…';
  try {
    await work();
  } catch (error) {
    handleError(error, step);
  } finally {
    if (active) active.textContent = label;
    for (const button of document.querySelectorAll('button')) button.disabled = false;
    busy = false;
  }
}

function onSubmit(step, work) {
  const form = el(step);
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!form.hidden) void run(step, work);
  });
}

function passwordForm() {
  session.ready = true;
  show('change', 'Choose a new password', 'Enter your new password twice, then save it to sign in to Ghost Atlas Social.');
}

async function checkSession(token, expectedId) {
  if (!token) return invalid();
  const user = await api.user(token);
  if (!user?.id || user.is_anonymous || (expectedId && user.id !== expectedId)) return invalid();
  session = { token, accountId: user.id, ready: false };
  const verified = (user.factors ?? []).filter(factor => factor.status === 'verified');
  if (!verified.length) return passwordForm();

  const factors = verified.filter(f => f.factor_type === 'totp' && f.id);
  if (!factors.length) {
    finish();
    return show('blocked', 'Verification required', 'This account needs a different verification method. Contact support for help accessing your account.');
  }
  const select = el('factor');
  select.replaceChildren(...factors.map((factor, i) =>
    new Option(factor.friendly_name || 'Authenticator ' + (i + 1), factor.id)));
  el('choices').hidden = factors.length === 1;
  show('mfa', 'Verify your identity', 'Enter the current code from your authenticator app.');
}

onSubmit('request', async () => {
  await api.requestReset(el('email').value.trim());
  show('sent', 'Check your email', 'If there’s an account for that address, we’ll send a reset link. Open the newest message and check your spam folder if needed.');
});

onSubmit('mfa', async () => {
  const code = el('code').value;
  el('code').value = '';
  const current = session;
  if (!current || !/^[0-9]{6}$/.test(code)) return invalid();
  const result = await api.challenge(current.token, el('factor').value, code);
  const token = result?.access_token;
  if (!verifiedMfa(token, current.accountId)) return invalid();
  const user = await api.user(token);
  if (session !== current || user?.id !== current.accountId || user.is_anonymous) return invalid();
  session.token = token;
  passwordForm();
});

onSubmit('change', async () => {
  if (!session?.ready) return invalid();
  const password = el('new-password').value;
  const confirmation = el('confirm-password');
  if (password !== confirmation.value) {
    confirmation.setAttribute('aria-invalid', 'true');
    el('error').textContent = 'The passwords don’t match. Enter the same password in both fields.';
    confirmation.focus();
    return;
  }
  const current = session;
  el('change').reset();
  const user = await api.update(current.token, password);
  if (session !== current || user?.id !== current.accountId) throw new AuthError(0, 'unconfirmed');
  finish();
  show('done', 'Password updated', 'Open Ghost Atlas on your phone, select Social and sign in with your new password.');
});

el('confirm-password').addEventListener('input', event => event.target.removeAttribute('aria-invalid'));

async function start() {
  const link = window.takeAccountLink?.();
  if (link?.mode === 'start' && location.hostname.endsWith('.vercel.app')) {
    // Layout-only preview. Never request, accept or submit real credentials.
    el('change').inert = true;
    for (const control of el('change').elements) {
      control.disabled = true;
      control.autocomplete = 'off';
    }
    show('change', 'Choose a new password', 'Preview only. These fields are disabled and no account will be changed.');
    return;
  }
  if (!link || location.origin !== origin) {
    return show('disabled', 'Reset your password', 'Password resets are available on the official Ghost Atlas website.');
  }
  try {
    api = accountClient(window.GA_ACCOUNT_CONFIG);
  } catch {
    return show('disabled', 'Temporarily unavailable', 'Please try again later or contact support.');
  }
  if (link.mode === 'start') {
    show('request', 'Reset your password', 'Enter the email address you use for Ghost Atlas Social. We’ll send you a link to choose a new password.');
  } else if (link.mode === 'session') {
    // Older links have already been verified by Auth.
    await run('session', () => checkSession(link.credential));
  } else if (link.mode === 'verify') {
    // Do not consume the single-use link on an automated email preview.
    show('verify', 'Reset your password', 'Continue to verify your link and choose a new password for Ghost Atlas Social.');
    onSubmit('verify', async () => {
      const result = await api.redeem(link.credential);
      link.credential = null;
      if (!result?.user?.id) return invalid();
      await checkSession(result.access_token, result.user.id);
    });
  } else {
    invalid();
  }
}

// Never restore an old password or session via the browser's back button.
window.addEventListener('pagehide', () => {
  session = null;
  forms.forEach(form => form.reset());
});
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
void start();
