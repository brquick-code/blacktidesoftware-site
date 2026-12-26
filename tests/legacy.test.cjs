const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { openBrowser, makePage } = require('./browser.cjs');

const origin = 'https://www.blacktidessoftware.com';
const deletion = origin + '/ghost-atlas/delete-account/';
const reset = origin + '/ghost-atlas/reset-password/';
const confirm = origin + '/ghost-atlas/confirm-account/';
let browser;
before(async () => { browser = await openBrowser(); });
after(() => browser?.close());

async function fixture(t) {
  const calls = [], errors = [];
  const user = { id: 'test-user', email: 'test@example.invalid', email_confirmed_at: '2026-01-01T00:00:00Z', factors: [] };
  const responses = {
    'POST /auth/v1/token': { access_token: 'test-token', user },
    'GET /auth/v1/user': user,
    'POST /auth/v1/logout': {},
    'POST /functions/v1/account-deletion': { accepted: true, status: 'auth_pending' }
  };
  const page = await makePage(browser, route => {
    const req = route.request(), url = new URL(req.url());
    const key = req.method() + ' ' + url.pathname;
    if (!responses[key]) {
      errors.push('Unexpected request ' + key);
      return route.abort();
    }
    calls.push({ key, body: req.postDataJSON(), auth: req.headers().authorization });
    return route.fulfill({ json: responses[key], headers: { 'Access-Control-Allow-Origin': origin } });
  });
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  return { page, calls, errors };
}

test('Deletion requires typed confirmation, then uses the signed-in session and a separate receipt', async t => {
  const { page, calls } = await fixture(t);
  await page.goto(deletion);
  await page.fill('#email', 'test@example.invalid');
  await page.fill('#password', 'fixture-only');
  await page.fill('#confirmation', 'delete');
  await page.click('#delete-button');
  assert.equal(await page.locator('#confirmation:invalid').count(), 1);
  assert.equal(calls.length, 0);
  await page.fill('#confirmation', 'DELETE');
  await page.click('#delete-button');
  await page.waitForSelector('#resume-button:enabled');
  const receipt = await page.inputValue('#receipt');
  assert.match(receipt, /^[0-9a-f]{64}$/);
  const requests = calls.filter(call => call.key.endsWith('/account-deletion'));
  assert.equal(requests[0].auth, 'Bearer test-token');
  assert.deepEqual(requests.map(call => call.body), [
    { action: 'start', confirmation: 'DELETE', receipt }, { action: 'status', receipt }
  ]);
  await page.reload();
  assert.equal(await page.inputValue('#receipt'), receipt);
  calls.length = 0;
  await page.click('#resume-button');
  await page.waitForSelector('#resume-button:enabled');
  assert.deepEqual(calls.map(call => call.body), [{ action: 'status', receipt }]);
});

test('The deletion page links out to recovery and has no password reset controls', async t => {
  const { page, calls } = await fixture(t);
  await page.goto(deletion);
  assert.equal(await page.locator('#reset-button, #recovery-form, [autocomplete="new-password"]').count(), 0);
  const link = page.locator('a[href*="reset-password"]').first();
  assert.ok(await link.isVisible());
  assert.equal(await link.evaluate(a => a.href), reset);
  assert.equal(calls.length, 0);
});

for (const [name, suffix, destination] of [
  ['recovery', '#access_token=test-token&refresh_token=test-refresh&type=recovery', reset],
  ['signup', '#access_token=test-token&type=signup', confirm],
  ['expired link', '#error=access_denied&error_code=otp_expired'],
  ['authorization code', '?code=test-code']
]) {
  test('Legacy ' + name + ' never displays or requests deletion', async t => {
    const { page, calls, errors } = await fixture(t);
    await page.addInitScript(() => {
      function checkFrame() {
        if (document.querySelector('#delete-form')?.getClientRects().length) {
          console.warn('Deletion form visible during callback');
        } else requestAnimationFrame(checkFrame);
      }
      requestAnimationFrame(checkFrame);
    });
    page.on('console', msg => {
      if (msg.text() === 'Deletion form visible during callback') errors.push(msg.text());
    });
    await page.goto(deletion + suffix, { waitUntil: 'commit' });
    await page.waitForURL(url => [reset, confirm].includes(url.href));
    if (destination) assert.equal(page.url(), destination);
    assert.equal(await page.locator('#delete-form, #receipt-form').count(), 0);
    assert.equal(calls.some(call => call.key.includes('/functions/')), false);
  });
}
