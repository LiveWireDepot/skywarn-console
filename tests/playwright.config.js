// Runs against BASE_URL (e.g. a Netlify deploy preview) or, by default,
// a local static server for the repo root.
const { defineConfig } = require('@playwright/test');
const local = !process.env.BASE_URL;
const chrome = process.env.CHROME_PATH;

module.exports = defineConfig({
  testDir: './specs',
  timeout: 60_000,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'report' }]],
  use: {
    baseURL: process.env.BASE_URL || 'http://127.0.0.1:4173',
    launchOptions: {
      ...(chrome ? { executablePath: chrome } : {}),
      args: ['--autoplay-policy=no-user-gesture-required'],
    },
  },
  projects: [
    { name: 'phone',   use: { viewport: { width: 390,  height: 844 },  isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: 'tablet',  use: { viewport: { width: 820,  height: 1180 }, hasTouch: true } },
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: local ? {
    command: 'python3 -m http.server 4173 --bind 127.0.0.1 --directory ..',
    url: 'http://127.0.0.1:4173/index.html',
    reuseExistingServer: true,
    stdout: 'ignore',
    stderr: 'ignore',
  } : undefined,
});
