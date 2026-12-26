// Check the link before rendering. Older Auth links may use the account
// deletion URL even when a person only asked to sign in or reset a password.
(() => {
  'use strict';
  const reset = '/ghost-atlas/reset-password/';
  const confirm = '/ghost-atlas/confirm-account/';
  const fields = ['type','access_token','refresh_token','token_hash','code','error','error_code','error_description','token'];
  const hasAuth = params => fields.some(key => params.has(key));

  function route(sameDocument) {
    const page = location.pathname.replace(/(?:\/index\.html|\/)?$/, '/');
    const hash = new URLSearchParams(location.hash.slice(1));
    const query = new URLSearchParams(location.search);
    const routed = hasAuth(hash) || hasAuth(query);
    if (sameDocument && !routed) return;

    if (page === '/ghost-atlas/delete-account/' && !routed) {
      document.documentElement.dataset.view = 'deletion';
      return;
    }
    // Keep only the path. Don't persist credentials or use a return address
    // or an error description supplied in the email.
    history.replaceState(null, '', location.pathname);
    const type = hash.get('type');
    const access = hash.get('access_token');
    const digest = hash.get('token_hash');
    const valid = routed && !hasAuth(query) && ['recovery','signup'].includes(type)
      && !['error','error_code','error_description','code','token'].some(key => hash.has(key))
      && fields.every(key => hash.getAll(key).length <= 1)
      && hash.has('access_token') !== hash.has('token_hash')
      && /^[A-Za-z0-9_.-]{1,8192}$/.test(access || digest || '');

    const destination = type === 'signup' || (!type && page === confirm) ? confirm : reset;
    if (routed && (sameDocument || page !== destination)) {
      // A hash-only navigation otherwise reuses the old document and session.
      // Force a new document on the same origin, carrying no refresh token.
      document.documentElement.hidden = true;
      delete document.documentElement.dataset.view;
      const next = valid
        ? new URLSearchParams({ type, [access ? 'access_token' : 'token_hash']: access || digest })
        : 'error=invalid_link';
      const marker = sameDocument && page === destination ? '?link=1' : '';
      location.replace(destination + marker + '#' + next);
      return;
    }
    if (page !== reset && page !== confirm) return;
    let handoff = !routed ? { mode: 'start' } : !valid ? { mode: 'invalid' }
      : access ? { mode: 'session', credential: access } : { mode: 'verify', credential: digest };
    window.takeAccountLink = () => {
      const value = handoff;
      handoff = null;
      delete window.takeAccountLink;
      return value;
    };
  }

  window.addEventListener('hashchange', () => route(true));
  route(false);
})();
