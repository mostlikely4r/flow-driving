// F-67: does the new look load fast enough and drive without stalls? For the old
// and the new look, twice each: the time from navigation to the load event (the
// car canvases are painted before it), then 30 s of driving in day traffic from
// that moment, every frame timed, while the car shaders still compile in the
// background (`[look]` in the console says when they are done). Budget: ready at most 1 s later than the old look, and no frame
// over 100 ms in the first 30 s of driving.
// Usage: npm run build && node tools/loadcheck.js [density]
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { browserPath } from './lib/browser.js';

const density = Number(process.argv[2] || 14);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4796', '--strictPort']);
// wait until the preview server answers
for (let i = 0; i < 60; i++) {
  try { await fetch('http://localhost:4796/'); break; } catch { await sleep(500); }
}
const browser = await puppeteer.launch({
  executablePath: browserPath(),
  headless: 'new',
  args: ['--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--window-size=1600,900'],
  defaultViewport: { width: 1600, height: 900 },
});
const rows = [];
try {
  for (const run of [1, 2]) {
    for (const look of ['old', 'new']) {
      const page = await browser.newPage();
      let warm = null, paint = null, warmAt = null;
      page.on('console', (m) => {
        const t = m.text().match(/\[look\] cars painted and compiled in (\d+) ms \(painted in (\d+) ms, ready at (\d+) ms\)/);
        if (t) { warm = Number(t[1]); paint = Number(t[2]); warmAt = Number(t[3]); }
      });
      await page.evaluateOnNewDocument((c) => localStorage.setItem('snelweg.settings.v1', JSON.stringify(c)), { timeOfDay: 'day', look, trafficDensity: density });
      await page.goto('http://localhost:4796/', { waitUntil: 'load', timeout: 60000 });
      const loadMs = await page.evaluate(() => performance.getEntriesByType('navigation')[0].loadEventEnd);
      // drive at once: the shader compile runs in the background behind the menu and
      // must not stall a frame; the page is usable at the load event plus the painting
      const readyMs = loadMs;
      await page.mouse.click(800, 450);
      const drive = await page.evaluate(() => new Promise((done) => {
        const f = [];
        let last = performance.now();
        const t0 = last;
        const tick = () => {
          const now = performance.now();
          f.push(now - last);
          last = now;
          if (now - t0 < 30000) requestAnimationFrame(tick); else done(f);
        };
        requestAnimationFrame(tick);
      }));
      const max = Math.max(...drive.slice(1)), over = drive.slice(1).filter((d) => d > 100).length;
      while (look === 'new' && warm === null) await sleep(50);
      const row = { look, run, loadMs: Math.round(loadMs), paintMs: paint, readyMs: Math.round(readyMs), compiledAtMs: warmAt, frames: drive.length, maxFrameMs: Math.round(max), over100: over };
      console.log(JSON.stringify(row));
      rows.push(row);
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.kill();
}
const avg = (look, k) => rows.filter((r) => r.look === look).reduce((s, r) => s + r[k], 0) / 2;
const extra = avg('new', 'readyMs') - avg('old', 'readyMs');
const stalls = rows.filter((r) => r.look === 'new' && r.over100 > 0).length;
console.log(`\nready: new ${Math.round(avg('new', 'readyMs'))} ms, old ${Math.round(avg('old', 'readyMs'))} ms (${extra >= 0 ? '+' : ''}${Math.round(extra)} ms; budget +1000)`);
console.log(`car shaders compiled, new look: ${rows.filter((r) => r.look === 'new').map((r) => r.compiledAtMs + ' ms').join(', ')} after navigation`);
console.log(`frames over 100 ms in the first 30 s, new look: ${rows.filter((r) => r.look === 'new').map((r) => r.over100).join(', ')} (budget 0)`);
process.exit(extra > 1000 || stalls ? 1 : 0);
