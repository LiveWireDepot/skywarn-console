// AC-7: a failed feed shows "unavailable", never a blank box or a false all-clear.
const { test, expect } = require('../support/fixtures');
const { waitForApp } = require('../support/helpers');

test('AC-7: alert banner and wire say the feed is down, not all clear', async ({ page, consoleErrors }) => {
  await page.route(/api\.weather\.gov|\/proxy\/(nws|rss)/, r => r.abort());
  await page.goto('/index.html');
  await waitForApp(page);
  await expect(page.locator('#alertBadge')).toHaveText(/FEED DOWN/, { timeout: 15_000 });
  await expect(page.locator('#alertText')).toContainText('NOT an all-clear');
  await expect(page.locator('#alertBadge')).not.toHaveText(/ALL CLEAR/);
  if (test.info().project.name === 'phone') await page.click('#mtab_wire');
  await expect(page.locator('#wireContent .feed-unavailable')).toContainText('Feed unavailable', { timeout: 15_000 });
  expect(consoleErrors).toEqual([]);
});

test('AC-7: METAR cards say unavailable when the feed fails', async ({ page }) => {
  await page.route(/aviationweather|mesonet|\/proxy\//, r => r.abort());
  await page.goto('/index.html');
  await waitForApp(page);
  if (test.info().project.name === 'phone') await page.click('#mtab_wx');
  await expect(page.locator('#metarStrip')).toContainText('unavailable', { timeout: 15_000 });
});

test('AC-7: alerts show ALL CLEAR only when NWS actually answers with no alerts', async ({ page }) => {
  await page.route(/api\.weather\.gov\/alerts\/active\?point=/, r => r.fulfill({ contentType: 'application/geo+json', body: '{"type":"FeatureCollection","features":[]}' }));
  await page.route(/\/proxy\/nws\/alerts\/active\?point=/, r => r.fulfill({ contentType: 'application/geo+json', body: '{"type":"FeatureCollection","features":[]}' }));
  await page.goto('/index.html');
  await waitForApp(page);
  await expect(page.locator('#alertBadge')).toHaveText(/ALL CLEAR/, { timeout: 15_000 });
});
