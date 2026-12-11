// Small helpers shared by the specs.
function silentWav(seconds = 3, rate = 8000) {
  const n = seconds * rate, buf = Buffer.alloc(44 + n);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate, 28); buf.writeUInt16LE(1, 32); buf.writeUInt16LE(8, 34); buf.write('data', 36);
  buf.writeUInt32LE(n, 40); buf.fill(128, 44);
  return buf;
}

// Waits until the app has initialised the map and built the audio deck.
async function waitForApp(page) {
  await page.waitForFunction(() => typeof map !== 'undefined' && map && Object.keys(audioElements || {}).length > 0, null, { timeout: 20_000 });
}

const isPhone = info => info.project.name === 'phone';

module.exports = { silentWav, waitForApp, isPhone };
