export const target = 'https://jvliwbyycgzkixysoydc.supabase.co';
export function publicKeyValid(key) {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  try { return JSON.parse(atob(key.split('.')[1].replaceAll('-','+').replaceAll('_','/'))).role === 'anon'; } catch { return false; }
}
export function createApi(config, fetcher = fetch) {
  if (config?.url !== target || !publicKeyValid(config.publicKey)) throw Error('This deletion page is not activated yet.');
  return async (path, body, jwt, method = 'POST') => {
    if (config.deletionEnabled === false && path.startsWith('/functions/')) throw Error('Account deletion is not operational yet.');
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(),45000);
    try {
      const response = await fetcher(target + path, { method, signal: controller.signal,
        headers: { 'Content-Type':'application/json', apikey:config.publicKey, ...(jwt ? { Authorization:`Bearer ${jwt}` } : {}) },
        ...(method==='GET'?{}:{body:JSON.stringify(body)}), credentials:'omit', referrerPolicy:'no-referrer' });
      const data = await response.json();
      if (!response.ok) throw Error(path.includes('/auth/') ? 'Authentication failed. Check your details or reset your password.' : data.error || 'Deletion status unavailable. Keep your receipt and retry.');
      return data;
    } finally { clearTimeout(timer); }
  };
}
export async function startDeletion(api, email, password, confirmation, receipt, mfaCode = '', selectFactor = null) {
  if (confirmation !== 'DELETE' || !/^[0-9a-f]{64}$/.test(receipt)) throw Error('Type DELETE to confirm.');
  const session = await api('/auth/v1/token?grant_type=password', { email, password });
  if (!session.access_token || !session.user?.id || session.user.is_anonymous) throw Error('Sign in with your GA Social account.');
  let token=session.access_token;
  try {
    const identity=await api('/auth/v1/user',undefined,token,'GET');
    const factors=(identity.factors??[]).filter(f=>f.status==='verified');
    if(factors.length){
      const eligible=factors.filter(f=>f.factor_type==='totp');
      const selected=selectFactor && eligible.length>1 ? await selectFactor(eligible) : eligible[0]?.id;
      const factor=eligible.find(f=>f.id===selected);
      if(!factor||!/^\d{6}$/.test(mfaCode))throw Error('Enter a code from your verified authenticator.');
      const challenge=await api('/auth/v1/factors/'+encodeURIComponent(factor.id)+'/challenge',{},token);
      const verified=await api('/auth/v1/factors/'+encodeURIComponent(factor.id)+'/verify',{challenge_id:challenge.id,code:mfaCode},token);
      if(!verified.access_token)throw Error('Authenticator verification failed.');
      token=verified.access_token;
    }
    return await api('/functions/v1/account-deletion', { action:'start', confirmation, receipt }, token);
  } finally { await api('/auth/v1/logout?scope=local', {}, token).catch(() => {}); }
}

// The existing endpoint's "complete" means Auth deletion, not Storage disposal.
export function deletionNotice(result) {
  if (!result?.accepted || !['complete','auth_pending'].includes(result.status)) throw Error('Status could not be confirmed. Keep your receipt and check again.');
  if (result.deletion_state === 'fully_completed') {
    if (!result.notification?.id || !result.notification?.completed_at) throw Error('Completion could not be confirmed. Keep your receipt.');
    return 'Deletion completed. Your account and all media covered by this deletion request have confirmed cleanup. Legally required financial records and limited security or deletion audit records may remain under the retention policy. This is not a promise of physical erasure from provider backups.';
  }
  return result.status === 'complete'
    ? 'Account deletion confirmed. Your login account and personal community data have been deleted. This is not confirmation that media cleanup is complete; held evidence and eligible media disposal are tracked separately.'
    : 'Request accepted. Your community content is no longer publicly accessible. Login account deletion is still pending. Keep your receipt to check or resume this same request; do not submit a new request.';
}
