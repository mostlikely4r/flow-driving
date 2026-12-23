// F-67: the look in every light, old beside new. For each of day, grey, dusk,
// night, rain at dusk and rain by day, drives a few seconds in ordinary traffic
// and saves a cockpit and a chase shot, with the new look and with ?look=old.
// Reports page errors and the draw calls and triangles of the last frame.
// Usage: npm run build && node tools/lookshots.js [outdir] [only]
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { browserPath } from './lib/browser.js';

const out = process.argv[2] || 'shots/look';
const only = process.argv[3];
mkdirSync(out, { recursive: true });
const LIGHTS = [
  ['day', { timeOfDay: 'day' }],
  ['grey', { timeOfDay: 'grey' }],
  ['dusk', { timeOfDay: 'dusk' }],
  ['night', { timeOfDay: 'night' }],
  ['rain-dusk', { timeOfDay: 'dusk', rain: true }],
  ['rain-day', { timeOfDay: 'day', rain: true }],
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4798', '--strictPort']);
await sleep(2500);
const browser = await puppeteer.launch({
  executablePath: browserPath(),
  headless: 'new',
  args: ['--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
let failed = 0;
try {
  for (const [name, cfg] of LIGHTS) {
    if (only && !name.includes(only)) continue;
    for (const look of ['new', 'old']) {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push('error: ' + m.text()); });
      await page.evaluateOnNewDocument((c) => localStorage.setItem('snelweg.settings.v1', JSON.stringify(c)), { ...cfg, look, trafficDensity: 14, seed: 7 });
      const t0 = Date.now();
      await page.goto('http://localhost:4798/', { waitUntil: 'load', timeout: 60000 });
      await sleep(2500);
      await page.mouse.click(640, 360);
      await sleep(4000);
      await page.screenshot({ path: `${out}/${name}-${look}-cockpit.png` });
      await page.keyboard.press('KeyV');
      await page.keyboard.press('KeyV');
      await sleep(1500);
      await page.screenshot({ path: `${out}/${name}-${look}-chase.png` });
      const info = await page.evaluate(() => { const r = window.__game.renderer.info.render; return { calls: r.calls, tris: r.triangles }; });
      console.log(name.padEnd(10), look, `${((Date.now() - t0) / 1000).toFixed(1)} s`, JSON.stringify(info), errors.length ? '\n  ' + errors.slice(0, 5).join('\n  ') : 'no errors');
      failed += errors.length ? 1 : 0;
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
