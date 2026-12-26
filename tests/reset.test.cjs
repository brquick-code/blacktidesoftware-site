const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { openBrowser, makePage } = require('./browser.cjs');

const origin = 'https://www.blacktidessoftware.com';
const reset = origin + '/ghost-atlas/reset-password/';
const legacy = origin + '/ghost-atlas/delete-account/';
const email = 'demo@example.invalid';
const user = { id: 'test-user', email, email_confirmed_at: '2026-01-01', factors: [] };
const password = 'Example test password 154';
const emailTemplate = readFileSync(join(__dirname, '../ops/ghost-atlas/reset-password.html'), 'utf8');
const newLink = emailTemplate.match(/href="(https:[^"]+)"/)[1]
  .replaceAll('&amp;', '&').replace('{{ .TokenHash }}','example-hash');
const oldLink = legacy + '#access_token=test-token&refresh_token=never-persist&type=recovery';
const totp = { id: 'a', factor_type: 'totp', friendly_name: 'Primary', status: 'verified' };
const jwt = (sub = user.id, aal = 'aal2') => 'x.' + Buffer.from(JSON.stringify({ sub, aal })).toString('base64url') + '.example';
let browser;
before(async () => { browser = await openBrowser(); });
after(() => browser?.close());

async function setup(t, overrides = {}) {
  const calls = [], errors = [];
  const handlers = {
    'POST /recover': {},
    'POST /verify': { access_token: 'test-token', user },
    'GET /user': user,
    'PUT /user': user,
    'POST /logout': {},
    ...overrides
  };
  const page = await makePage(browser, async route => {
    const req = route.request(), url = new URL(req.url());
    const key = req.method() + ' ' + url.pathname.replace(/^\/auth\/v1/, '');
    calls.push({ key, url, data: req.postDataJSON(), auth: req.headers().authorization });
    if (req.headers().referer) errors.push('Unexpected referrer');
    if (!handlers[key]) {
      errors.push('Unexpected call ' + key);
      return route.abort();
    }
    const handler = handlers[key];
    const data = typeof handler === 'function' ? await handler() : handler;
    if (data.networkFailure) return route.abort();
    return route.fulfill({ status: data.http || 200, json: data, headers: { 'Access-Control-Allow-Origin': origin } });
  });
  page.on('pageerror', e => errors.push(e.message));
  t.after(async () => {
    const text = await page.locator('body').innerText();
    assert.doesNotMatch(text, /delet|test-token|never-persist|example-hash|server-trace/i);
    assert.equal(new URL(page.url()).hash, '');
    assert.equal(new URL(page.url()).search, '');
    assert.deepEqual(await page.evaluate(() => [sessionStorage.length, localStorage.length]), [0, 0]);
    await page.close();
    assert.deepEqual(errors, []);
  });
  return { page, calls, writes: () => calls.filter(c => c.key === 'PUT /user') };
}

async function change(page, repeat = password) {
  await page.fill('#new-password', password);
  await page.fill('#confirm-password', repeat);
  await page.click('#change button');
}

test('Web request uses the canonical reset page and a non-enumerating response', async t => {
  const { page, calls } = await setup(t);
  const res = await page.goto(reset);
  assert.equal(res.headers()['referrer-policy'], 'no-referrer');
  assert.equal(res.headers()['cache-control'], 'no-store');
  assert.match(res.headers()['content-security-policy'], /frame-ancestors 'none'/);
  await page.fill('#email', email);
  await page.click('#request button');
  await page.getByText('Check your email', { exact: true }).waitFor();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.searchParams.get('redirect_to'), reset);
  assert.equal(calls[0].key, 'POST /recover');
  assert.deepEqual(calls[0].data, { email });
  assert.match(await page.innerText('#description'), /If there/);
});

for (const width of [360,1280]) {
  test('Email link opens on ' + width + 'px screen and waits for user confirmation', async t => {
    const { page, calls, writes } = await setup(t);
    await page.setViewportSize({ width, height: 755 });
    await page.goto(newLink);
    assert.equal(page.url(), reset);
    assert.equal(calls.length, 0);
    assert.equal(await page.evaluate(() => typeof window.takeAccountLink), 'undefined');
    await page.click('#verify button');
    await page.waitForSelector('#change');
    assert.deepEqual(calls[0].data, { type: 'recovery', token_hash: 'example-hash' });
    assert.equal(calls[1].auth, 'Bearer test-token');
    assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth), true);
    await change(page, 'Different value');
    assert.match(await page.innerText('#error'), /match/);
    assert.equal(writes().length, 0);
    await change(page);
    await page.getByText('Password updated').waitFor();
    assert.equal(writes().length, 1);
    assert.equal(writes()[0].auth, 'Bearer test-token');
    assert.deepEqual(writes()[0].data, { password });
    assert.equal(await page.inputValue('#new-password'), '');
    assert.equal(await page.locator('form:visible').count(), 0);
    assert.deepEqual(calls.map(c => c.key), ['POST /verify','GET /user','PUT /user','POST /logout']);
    assert.equal(calls.at(-1).url.searchParams.get('scope'), 'local');
  });
}

test('Old link completes on the dedicated reset page without a second verification email', async t => {
  const { page, calls } = await setup(t);
  await page.goto(oldLink, { waitUntil: 'commit' });
  await page.waitForSelector('#change');
  assert.equal(page.url(), reset);
  await change(page);
  await page.getByText('Password updated').waitFor();
  assert.equal(calls[0].key, 'GET /user');
  assert.ok(calls.every(c => c.auth === 'Bearer test-token'));
});

test('Multiple authenticators, wrong code, then matching AAL2 session', async t => {
  let ok = false;
  const { page, calls, writes } = await setup(t, {
    'GET /user': { ...user, factors: [totp, { ...totp, id: 'b', friendly_name: 'Backup' }] },
    'POST /factors/b/challenge': { id: 'challenge' },
    'POST /factors/b/verify': () => ok ? { access_token: jwt() } : { http: 422, message: 'server-trace' }
  });
  await page.goto(newLink);
  await page.click('#verify button');
  await page.selectOption('#factor', 'b');
  await page.fill('#code','000000');
  await page.click('#mfa button');
  await page.waitForSelector('#error:not(:empty)');
  assert.ok(await page.isHidden('#change'));
  assert.equal(writes().length, 0);
  assert.equal(await page.inputValue('#code'), '');
  ok = true;
  await page.fill('#code','123456');
  await page.click('#mfa button');
  await change(page);
  await page.getByText('Password updated').waitFor();
  assert.equal(writes()[0].auth, 'Bearer ' + jwt());
  assert.equal(calls.filter(c => c.key === 'POST /factors/b/challenge').length, 2);
});

for (const [reason, token] of [['wrong identity', jwt('different')],['missing assurance', jwt(user.id,'aal1')]]) {
  test('Reject MFA response with ' + reason, async t => {
    const { page, writes } = await setup(t,{
      'GET /user': { ...user, factors: [totp] },
      'POST /factors/a/challenge': { id: 'challenge' },
      'POST /factors/a/verify': { access_token: token }
    });
    await page.goto(newLink);
    await page.click('#verify button');
    await page.fill('#code','123456');
    await page.click('#mfa button');
    await page.getByText('This link is unavailable').waitFor();
    assert.equal(await page.locator('form:visible').count(), 0);
    assert.equal(writes().length, 0);
  });
}

test('Unsupported verified factor cannot fall back to password only', async t => {
  const { page, writes } = await setup(t, {
    'GET /user': { ...user, factors: [{ ...totp, factor_type: 'phone' }] }
  });
  await page.goto(newLink);
  await page.click('#verify button');
  await page.getByText('Verification required').waitFor();
  assert.equal(writes().length, 0);
  assert.ok(await page.isHidden('#change'));
});

test('Expired or reused email gives a safe route to request a fresh link', async t => {
  const { page, calls } = await setup(t, { 'POST /verify': { http: 403, message: 'server-trace' } });
  await page.goto(newLink);
  await page.click('#verify button');
  await page.getByText('This link is unavailable').waitFor();
  await page.click('#again a');
  await page.waitForSelector('#request');
  assert.equal(calls.length, 1);
});

test('Malformed and mixed callbacks never submit credentials or follow an arbitrary redirect', async t => {
  const { page, calls } = await setup(t);
  for (const suffix of ['?code=x', '#type=recovery&token_hash=x&access_token=y',
    '#type=recovery&type=signup&access_token=x', '#type=recovery&error=denied&access_token=y',
    '#type=magiclink&access_token=x&redirect_to=https://example.invalid/']) {
    await page.goto(legacy + suffix, { waitUntil: 'commit' });
    await page.waitForURL(reset);
    await page.getByText('This link is unavailable').waitFor();
  }
  assert.equal(calls.length, 0);
});

test('Account confirmation checks the email then returns to sign-in instructions', async t => {
  const { page, calls } = await setup(t);
  await page.goto(legacy + '#type=signup&access_token=test-token', { waitUntil: 'commit' });
  await page.getByText('Email confirmed').waitFor();
  assert.match(await page.innerText('#description'), /sign in/);
  assert.deepEqual(calls.map(c => c.key), ['GET /user','POST /logout']);
});

test('Throttling does not claim that another email went out', async t => {
  const { page } = await setup(t, { 'POST /recover': { http: 429 } });
  await page.goto(reset);
  await page.fill('#email', email);
  await page.click('#request button');
  await page.getByText(/Too many attempts/).waitFor();
  assert.ok(await page.isVisible('#request'));
});

test('A lost network response never appears as a successful password change', async t => {
  const { page } = await setup(t, { 'PUT /user': { networkFailure: true } });
  await page.goto(newLink);
  await page.click('#verify button');
  await change(page);
  await page.getByText('Update unconfirmed').waitFor();
  assert.equal(await page.inputValue('#confirm-password'), '');
});

for (const start of [legacy, reset]) {
  test('Existing tab replaces the old form on hash navigation to ' + new URL(start).pathname, async t => {
    const { page, calls } = await setup(t);
    await page.goto(start);
    await page.waitForSelector('form:visible', { strict: false });
    await page.goto(start + '#type=recovery&token_hash=example-hash', { waitUntil: 'commit' });
    await page.waitForSelector('#verify:visible');
    assert.equal(page.url(), reset);
    assert.equal(await page.locator('#delete-form').count(), 0);
    assert.equal(calls.length, 0);
    await page.click('#verify button');
    await page.waitForSelector('#change:visible');
    assert.equal(calls[0].data.token_hash, 'example-hash');
  });
}

test('Preview shows a read-only layout and cannot use a real reset session', async t => {
  const { page, calls } = await setup(t);
  const preview = 'https://test-preview.vercel.app/ghost-atlas/reset-password/';
  await page.goto(preview);
  await page.getByText(/Preview only/).waitFor();
  assert.equal(await page.locator('form:visible input:disabled').count(), 2);
  assert.ok(await page.isDisabled('#change button'));
  await page.goto(preview + '#type=recovery&access_token=test-token', { waitUntil: 'commit' });
  await page.getByText(/available on the official/).waitFor();
  assert.equal(await page.locator('form:visible').count(), 0);
  assert.equal(calls.length, 0);
});
