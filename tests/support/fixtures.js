// Shared test setup.
// - OFFLINE_CDN=1 serves Tailwind, Leaflet and hls.js from local copies (for
//   sandboxes without CDN access). Off by default: CI and deploy previews use the real CDNs.
// - Every other external request can be blocked with BLOCK_FEEDS=1 to test
//   the "feed unavailable" states deterministically.
const base = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const nm = path.join(__dirname, '..', 'node_modules');
const offline = path.join(__dirname, '.offline');

async function routeOfflineCdn(page) {
  await page.route('https://cdn.tailwindcss.com/**', route => {
    const css = fs.readFileSync(path.join(offline, 'tailwind.css'), 'utf8');
    route.fulfill({ contentType: 'application/javascript',
      body: `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(css)};document.head.appendChild(s);})();` });
  });
  await page.route('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', r => r.fulfill({ contentType: 'application/javascript', path: path.join(nm, 'leaflet/dist/leaflet.js') }));
  await page.route('https://unpkg.com/leaflet@1.9.4/dist/leaflet.css', r => r.fulfill({ contentType: 'text/css', path: path.join(nm, 'leaflet/dist/leaflet.css') }));
  await page.route('https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js', r => r.fulfill({ contentType: 'application/javascript', path: path.join(nm, 'hls.js/dist/hls.min.js') }));
}

const test = base.test.extend({
  consoleErrors: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    await use(errors);
  },
  page: async ({ page }, use) => {
    if (process.env.OFFLINE_CDN) await routeOfflineCdn(page);
    if (process.env.BLOCK_FEEDS) {
      await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, route => {
        const u = route.request().url();
        if (process.env.OFFLINE_CDN && /cdn\.tailwindcss|unpkg\.com\/leaflet|cdn\.jsdelivr\.net\/npm\/hls/.test(u)) return route.fallback();
        return route.abort();
      });
    }
    await use(page);
  },
});

module.exports = { test, expect: base.expect };
