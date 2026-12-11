// AC-4: the SOLO / MIX switch behaves the same on every screen size.
// Existing behaviour (kept as is): in SOLO, starting TV stops the radio and starting
// radio mutes the TV stream. In MIX, they layer.
const { test, expect } = require('../support/fixtures');
const { waitForApp, silentWav } = require('../support/helpers');

async function startRadio(page) {
  return page.evaluate(() => {
    const id = Object.keys(audioElements)[0];
    document.getElementById(`url_${id}`).value = `${location.origin}/__test/tone.wav`;
    toggleChannelAudio(id);
    return id;
  });
}

test.beforeEach(async ({ page }) => {
  await page.route('**/__test/tone.wav', r => r.fulfill({ contentType: 'audio/wav', body: silentWav() }));
  await page.goto('/index.html');
  await waitForApp(page);
});

test('AC-4: SOLO, starting TV stops the radio', async ({ page }) => {
  await expect(page.locator('#audioModeBtn')).toHaveText(/SOLO/);
  const id = await startRadio(page);
  await page.waitForFunction(i => !audioElements[i].paused, id);
  await page.evaluate(() => dockYouTubeVideo('test123', 'Test'));
  expect(await page.evaluate(i => audioElements[i].paused, id)).toBe(true);
});

test('AC-4: MIX, radio keeps playing when TV starts', async ({ page }) => {
  await page.click('#audioModeBtn');
  await expect(page.locator('#audioModeBtn')).toHaveText(/MIX/);
  const id = await startRadio(page);
  await page.waitForFunction(i => !audioElements[i].paused, id);
  await page.evaluate(() => dockYouTubeVideo('test123', 'Test'));
  expect(await page.evaluate(i => audioElements[i].paused, id)).toBe(false);
});
