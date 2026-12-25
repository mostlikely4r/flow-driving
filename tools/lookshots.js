// F-67: the look in every light. For each of day, grey, dusk, night, rain at
// dusk and rain by day, drives a few seconds in ordinary traffic and saves a
// cockpit and a chase shot. Reports page errors, the draw calls and triangles
// of the last frame, and (F-68) how bright the upper part of each mirror is: by
// day and at dusk it is sky, so black there is a failure.
// The lights run three at a time, each in its own browser.
// Usage: npm run build && node tools/lookshots.js [outdir] [only]
//   DIST=<dir> shoots another build (the old one, to compare).
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { browserPath } from './lib/browser.js';

const out = process.argv[2] || 'shots/look';
const only = process.argv[3];
const PORT = 4800 + (process.pid % 150);
const URL = `http://localhost:${PORT}/`;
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
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', ...(process.env.DIST ? ['--outDir', process.env.DIST] : [])]);
for (let i = 0; i < 50; i++) {
  if (await fetch(URL).then((r) => r.ok, () => false)) break;
  await sleep(100);
}

/** Mean linear brightness of the top 15% of each mirror's picture (null: a build that does not expose them). */
const mirrorTops = () => {
  const g = window.__game;
  if (!g.mirrors) return null;
  const half = (h) => {
    const e = (h >> 10) & 31, f = h & 1023;
    return (h & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * (f / 1024));
  };
  const res = {};
  for (const [k, m] of Object.entries(g.mirrors)) {
    const w = m.rt.width, h = Math.max(1, Math.floor(m.rt.height * 0.15));
    const px = new Uint16Array(w * h * 4);
    g.renderer.readRenderTargetPixels(m.rt, 0, m.rt.height - h, w, h, px);
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += (half(px[i]) + half(px[i + 1]) + half(px[i + 2])) / 3;
    res[k] = +(sum / (w * h)).toFixed(3);
  }
  return res;
};

let failed = 0;
async function shoot([name, cfg]) {
  const browser = await puppeteer.launch({
    executablePath: browserPath(),
    headless: 'new',
    args: ['--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--window-size=1280,720'],
    defaultViewport: { width: 1280, height: 720 },
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('error: ' + m.text()); });
    await page.evaluateOnNewDocument((c) => localStorage.setItem('snelweg.settings.v1', JSON.stringify(c)), { ...cfg, trafficDensity: 14, seed: 7 });
    const t0 = Date.now();
    await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.__game, { timeout: 30000 });
    await sleep(2000);
    await page.mouse.click(640, 360);
    await sleep(4000);
    await page.screenshot({ path: `${out}/${name}-cockpit.png` });
    const tops = await page.evaluate(mirrorTops);
    if (tops && !cfg.rain && (name === 'day' || name === 'dusk')) for (const [k, v] of Object.entries(tops)) if (v < 0.03) errors.push(`the ${k} mirror's sky is black (${v})`);
    await page.keyboard.press('KeyV');
    await page.keyboard.press('KeyV');
    await sleep(1500);
    await page.screenshot({ path: `${out}/${name}-chase.png` });
    const info = await page.evaluate(() => { const r = window.__game.renderer.info.render; return { calls: r.calls, tris: r.triangles }; });
    console.log(name.padEnd(10), `${((Date.now() - t0) / 1000).toFixed(1)} s`, JSON.stringify(info), 'mirror tops', JSON.stringify(tops), errors.length ? '\n  ' + errors.slice(0, 5).join('\n  ') : 'no errors');
    failed += errors.length ? 1 : 0;
  } finally {
    await browser.close();
  }
}

try {
  const jobs = LIGHTS.filter(([name]) => !only || name.includes(only));
  await Promise.all([0, 1, 2].map(async () => {
    while (jobs.length) await shoot(jobs.shift());
  }));
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
