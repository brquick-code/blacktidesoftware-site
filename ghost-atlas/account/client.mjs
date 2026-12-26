// All links lead to a fixed first-party destination, regardless of request origin.
export const origin = 'https://www.blacktidessoftware.com';
export const resetUrl = origin + '/ghost-atlas/reset-password/';
const project = 'https://jvliwbyycgzkixysoydc.supabase.co';

export class AuthError extends Error {
  constructor(status, code) {
    super('Account operation failed');
    this.status = status;
    this.code = code;
  }
}

export function accountClient(config) {
  if (location.origin !== origin || config?.url !== project ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publicKey)) {
    throw new AuthError(0, 'unavailable');
  }

  async function request(endpoint, method, token, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(project + '/auth/v1/' + endpoint, {
        method, signal: controller.signal, redirect: 'error', credentials: 'omit',
        cache: 'no-store', referrerPolicy: 'no-referrer',
        headers: {
          'Content-Type': 'application/json', apikey: config.publicKey,
          ...(token ? { Authorization: 'Bearer ' + token } : {})
        },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new AuthError(response.status, result?.error_code);
      return result;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    requestReset: email => request('recover?redirect_to=' + encodeURIComponent(resetUrl), 'POST', null, { email }),
    redeem: token_hash => request('verify', 'POST', null, { type: 'recovery', token_hash }),
    user: token => request('user', 'GET', token),
    async challenge(token, id, code) {
      const path = 'factors/' + encodeURIComponent(id);
      const challenge = await request(path + '/challenge', 'POST', token, {});
      if (!challenge?.id) throw new AuthError(400, 'invalid_challenge');
      return request(path + '/verify', 'POST', token, { challenge_id: challenge.id, code });
    },
    update: (token, password) => request('user', 'PUT', token, { password }),
    logout: token => request('logout?scope=local', 'POST', token, {}).catch(() => {})
  };
}

// Only inspect the assurance level of a server-issued, revalidated session.
// The Auth service enforces authentication and MFA on the password update.
export function verifiedMfa(token, accountId) {
  try {
    const claims = JSON.parse(atob(token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')));
    return claims.aal === 'aal2' && claims.sub === accountId;
  } catch {
    return false;
  }
}
