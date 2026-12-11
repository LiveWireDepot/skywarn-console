// Saves the screenshots attached to every PR (phone tabs, tablet, desktop).
const { test } = require('../support/fixtures');
const { waitForApp, isPhone } = require('../support/helpers');
const path = require('node:path');
const out = name => path.join(__dirname, '..', 'test-results', 'screenshots', name);

test('capture screenshots', async ({ page }, info) => {
  await page.goto('/index.html');
  await waitForApp(page);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: out(`${info.project.name}.png`) });
  if (isPhone(info)) {
    for (const tab of ['wire', 'tv', 'wx', 'audio', 'cams']) {
      await page.click(`#mtab_${tab}`);
      await page.locator('#mobileTabBar').evaluate(el => el.scrollIntoView());
      await page.waitForTimeout(500);
      await page.screenshot({ path: out(`phone-tab-${tab}.png`) });
    }
  }
});
