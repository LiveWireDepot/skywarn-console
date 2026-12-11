// Sandbox helper: when the CDNs can't be reached, build the Tailwind CSS the
// play CDN would have produced, so tests can serve local copies instead.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '.offline');
mkdirSync(out, { recursive: true });
const cfg = path.join(out, 'tailwind.config.cjs');
writeFileSync(cfg, `module.exports = { content: [${JSON.stringify(path.resolve(here, '../../index.html'))}] };`);
const input = path.join(out, 'in.css');
writeFileSync(input, '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n');
execFileSync(process.execPath, [
  path.resolve(here, '../node_modules/tailwindcss/lib/cli.js'),
  '-c', cfg, '-i', input, '-o', path.join(out, 'tailwind.css'),
], { stdio: 'inherit' });
