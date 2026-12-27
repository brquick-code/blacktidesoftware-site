import { accountClient } from '../account/client.mjs';

async function confirm() {
  const link = window.takeAccountLink?.();
  if (link?.mode !== 'session') return false;
  const api = accountClient(window.GA_ACCOUNT_CONFIG);
  const user = await api.user(link.credential);
  if (!user?.id || user.is_anonymous || !user.email_confirmed_at) return false;
  void api.logout(link.credential);
  return true;
}

const confirmed = await confirm().catch(() => false);
document.getElementById('title').textContent = confirmed ? 'Email confirmed' : 'Check your email link';
document.getElementById('description').textContent = confirmed
  ? 'Open Ghost Atlas on your phone, select Social and sign in with your email and password.'
  : 'We couldn’t confirm this link. Open the newest confirmation email or try signing in under Social in the Ghost Atlas app.';
document.getElementById('help').hidden = false;
