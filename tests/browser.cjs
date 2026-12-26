const { existsSync, statSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');
const { headers: rules } = require('../vercel.json');

async function openBrowser() {
  const system = '/usr/bin/chromium';
  const installed = existsSync(system) && existsSync('/usr/lib/chromium/chromium');
  return chromium.launch({ executablePath: process.env.CHROMIUM_PATH || (installed ? system : undefined) });
}

// Match the site's exact paths, named alternatives and trailing wildcards.
function headersFor(pathname) {
  const headers = {};
  for (const rule of rules) {
    const pattern = rule.source.replace(/:\w+\(/g, '(').replace(/\/:\w+\*$/, '(?:/.*)?');
    if (!new RegExp('^' + pattern + '$').test(pathname)) continue;
    for (const { key, value } of rule.headers) headers[key] = value;
  }
  return headers;
}

async function makePage(browser, onApi) {
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(4000);
  // Intercept every request, including popups. Nothing reaches the live site.
  await page.context().route('**/*', route => {
    const req = route.request(), { origin, pathname } = new URL(req.url());
    if (['https://www.blacktidessoftware.com', 'https://test-preview.vercel.app'].includes(origin)
        && (pathname.startsWith('/ghost-atlas/') || pathname === '/privacy.html')) {
      let path = join(__dirname, '..', pathname);
      if (statSync(path, { throwIfNoEntry: false })?.isDirectory()) path = join(path, 'index.html');
      if (!existsSync(path)) return route.fulfill({ status: 404 });
      return route.fulfill({ path, headers: headersFor(pathname) });
    }
    if (origin === 'https://jvliwbyycgzkixysoydc.supabase.co' && onApi) {
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: {
        'Access-Control-Allow-Origin': 'https://www.blacktidessoftware.com',
        'Access-Control-Allow-Methods': 'GET, POST, PUT',
        'Access-Control-Allow-Headers': 'authorization, apikey, content-type'
      } });
      return onApi(route);
    }
    return route.abort();
  });
  return page;
}

module.exports = { openBrowser, makePage };
