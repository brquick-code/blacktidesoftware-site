const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { openBrowser, makePage } = require('./browser.cjs');
const origin = 'https://www.blacktidessoftware.com';
let browser;
before(async () => { browser = await openBrowser(); });
after(() => browser?.close());

for (const path of ['/ghost-atlas/reset-password/', '/ghost-atlas/confirm-account/',
  '/ghost-atlas/delete-account/', '/ghost-atlas/terms/', '/privacy.html#ga-social']) {
  test('Ghost Atlas Social name and pin on ' + path, async t => {
    const page = await makePage(browser);
    t.after(() => page.close());
    await page.goto(origin + path);
    const mark = page.locator('.gas-brand');
    await mark.waitFor();
    assert.equal(await mark.count(), 1);
    assert.equal(await mark.textContent(), 'Ghost Atlas Social');
    const pin = mark.locator('img');
    assert.equal(await pin.getAttribute('alt'), '');
    assert.equal(await pin.getAttribute('src'), '/ghost-atlas/brand/ghost-pin.svg');
    await pin.evaluate(img => img.decode());
    assert.deepEqual(await mark.evaluate(el => [
      getComputedStyle(el).color, getComputedStyle(el).fontWeight,
      getComputedStyle(el.querySelector(':scope > span > span')).color,
      getComputedStyle(el.querySelector(':scope > span > span')).fontWeight
    ]), ['rgb(246, 242, 255)', '720', 'rgb(200, 176, 251)', '470']);
    for (const width of [320, 360, 1280]) {
      await page.setViewportSize({ width, height: 760 });
      const box = await mark.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width);
      assert.ok(box.height < 43, 'single-line wordmark');
      if (width >= 360) assert.equal((await pin.boundingBox()).width, 34);
    }
  });
}
