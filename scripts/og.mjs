// Captures the Open Graph image from the /og page with headless Chrome.
// Run with the preview server up:  node scripts/og.mjs [http://localhost:4321]
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const base = process.argv[2] || 'http://localhost:4321';
const CHROME = process.env.CHROME || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find(existsSync);
if (!CHROME) throw new Error('Chrome not found: set CHROME=/path/to/chrome');

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const tmp = join(root, 'og-tmp.png');
execFileSync(CHROME, ['--headless=new', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1200,630', '--virtual-time-budget=4000', `--screenshot=${tmp}`, `${base}/og`]);
await sharp(tmp).resize(1200, 630).jpeg({ quality: 86, mozjpeg: true }).toFile(join(root, 'public/og.jpg'));
rmSync(tmp);
console.log('public/og.jpg written');
