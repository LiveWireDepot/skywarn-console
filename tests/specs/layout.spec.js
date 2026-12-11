// AC-1, AC-2, AC-3, AC-6, AC-8 and the cams/autoplay design calls.
const { test, expect } = require('../support/fixtures');
const { waitForApp, isPhone } = require('../support/helpers');

test.beforeEach(async ({ page }) => {
  await page.goto('/index.html');
  await waitForApp(page);
});

test('AC-8: no JavaScript errors on first load', async ({ page, consoleErrors }) => {
  await page.waitForTimeout(1500);
  expect(consoleErrors).toEqual([]);
});

test('AC-1: nothing overflows sideways', async ({ page }) => {
  const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  expect(sw).toBeLessThanOrEqual(iw);
  for (const tab of ['wire', 'tv', 'wx', 'audio', 'cams']) {
    if (!isPhone(test.info())) break;
    await page.click(`#mtab_${tab}`);
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(w, `overflow on ${tab} tab`).toBeLessThanOrEqual(iw);
  }
});

test('AC-2: on a phone, radar comes first and fills at least 60% of the screen', async ({ page }, info) => {
  test.skip(!isPhone(info), 'phone only');
  const vh = page.viewportSize().height;
  const mapBox = await page.locator('#radarMap').boundingBox();
  expect(mapBox.height).toBeGreaterThanOrEqual(0.6 * vh);
  expect(mapBox.y).toBeLessThan(0.45 * vh);             // starts on the first screen
  const firstPanel = await page.evaluate(() => {
    const panels = [...document.querySelectorAll('main section')].filter(s => s.id !== 'alertBanner' && s.offsetParent);
    return panels[0]?.id;
  });
  expect(firstPanel).toBe('radarPanel');
});

test('AC-3: on a phone, each panel is one tap away', async ({ page }, info) => {
  test.skip(!isPhone(info), 'phone only');
  for (const tab of ['wire', 'tv', 'wx', 'audio', 'cams']) {
    await page.click(`#mtab_${tab}`);
    await expect(page.locator(`#mtab_${tab}`)).toHaveAttribute('aria-selected', 'true');
    const state = await page.evaluate(t => [...document.querySelectorAll('[data-mtab]')].map(s => ({ tab: s.dataset.mtab, shown: !!s.offsetParent })), tab);
    for (const s of state) expect(s.shown, `${s.tab} panel while on ${tab}`).toBe(s.tab === tab);
  }
  for (const b of await page.locator('[data-mtab-btn]').all()) {
    const box = await b.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
});

test('Phone: the radar layer toolbars fold away and come back with LAYERS', async ({ page }, info) => {
  test.skip(!isPhone(info), 'phone only');
  await expect(page.locator('#radarLayerBar')).toBeHidden();
  await page.click('#layersToggleBtn');
  await expect(page.locator('#radarLayerBar')).toBeVisible();
  await expect(page.locator('#corridorBar')).toBeVisible();
});

test('AC-6: tablet and desktop keep every panel on screen, with no phone tabs', async ({ page }, info) => {
  test.skip(isPhone(info), 'tablet and desktop only');
  await expect(page.locator('#mobileTabBar')).toBeHidden();
  await expect(page.locator('#layersToggleBtn')).toBeHidden();
  await expect(page.locator('#radarLayerBar')).toBeVisible();
  const hidden = await page.evaluate(() => [...document.querySelectorAll('[data-mtab]')].filter(s => !s.offsetParent).map(s => s.dataset.mtab));
  expect(hidden).toEqual([]);
});

test('Nothing plays until tapped', async ({ page }) => {
  await page.waitForTimeout(1500);
  const playing = await page.evaluate(() => ({
    audio: Object.values(audioElements).filter(a => !a.paused).length,
    video: !document.getElementById('hlsVideoPlayer').paused,
    tvIframe: document.getElementById('ytPlayer').getAttribute('src') || '',
  }));
  expect(playing).toEqual({ audio: 0, video: false, tvIframe: '' });
});

test('Phone: cams make no image requests until CAMS is tapped', async ({ page }, info) => {
  test.skip(!isPhone(info), 'phone only');
  await page.click('#mtab_wire');
  await page.click('#regBtn_ATX');                        // Austin is the region whose cams load images
  await page.waitForTimeout(1000);
  await expect(page.locator('#camsDeferred')).toHaveCount(1);
  await page.click('#mtab_cams');
  await expect(page.locator('#camsDeferred')).toHaveCount(0);
});
