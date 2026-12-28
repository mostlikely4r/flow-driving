// node spikes/crash/shots.js <out dir> [cases 1,2,..] [views seat,verge] [wet] [moments 0.03,1,rest] [yaw]
// Stills of the set crashes from the built page, for looking at them one by one.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { browserPath } from '../../tools/lib/browser.js';
const [out, cases = '1,2,3,4,5,6,7,8,9', views = 'seat,verge', weather = 'dry', moments = '0.05,1,rest', yaw = '0'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: browserPath(), headless: 'new', args: ['--allow-file-access-from-files', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await browser.newPage();
await page.setViewport({ width: 960, height: 640 });
page.on('pageerror', (e) => { console.log('PAGE ERROR', e.stack); process.exit(1); });
page.on('console', (m) => { if (['error', 'warn'].includes(m.type())) console.log(m.type(), m.text().slice(0, 900)); });
await page.goto(pathToFileURL(fileURLToPath(new URL('crash.html', import.meta.url))).href);
await page.waitForFunction(() => document.getElementById('c').dataset.ready, { timeout: 25000 });
for (const id of cases.split(',').map(Number)) for (const view of views.split(',')) {
  let fresh = true;
  for (const m of moments.split(',')) {
    const o = { id, view, wet: weather === 'wet', fresh, yaw: Number(yaw), ...(m === 'rest' ? { rest: 4 } : { after: Number(m) }) };
    fresh = false;
    const r = await page.evaluate((q) => { const v = window.__shot(q); return { ...v, png: document.getElementById('c').toDataURL('image/jpeg', 0.9) }; }, o);
    const f = `${out}/${id}-${view}-${weather}-${m}.jpg`;
    fs.writeFileSync(f, Buffer.from(r.png.split(',')[1], 'base64'));
    delete r.png;
    console.log(f.split('/').pop(), JSON.stringify(r, (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)));
  }
}
await browser.close();
