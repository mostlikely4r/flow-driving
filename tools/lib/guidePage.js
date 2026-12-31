// The game in a browser, at the start of the guideway, for tools/guideshots.js: the car put anywhere on it and a
// camera anywhere beside it.
import puppeteer from 'puppeteer-core';
import { browserPath } from './browser.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const launch = () => puppeteer.launch({
  executablePath: browserPath(), headless: 'new', protocolTimeout: 600000,
  args: ['--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});

export const frames = (page, n = 3) => page.evaluate((n) => new Promise((r) => { const f = () => (--n < 0 ? r() : requestAnimationFrame(f)); f(); }), n);

export async function openGame(browser, url, cfg = {}) {
  const page = await (await browser.createBrowserContext()).newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(`pageerror: ${e.message} ${(e.stack || '').split('\n').slice(1, 3).join(' | ')}`));
  page.on('console', (m) => ['error', 'warn'].includes(m.type()) && !/GPU stall|preloaded/.test(m.text()) && page.errors.push(`${m.type()}: ${m.text()}`));
  await page.evaluateOnNewDocument((c) => localStorage.setItem('snelweg.settings.v1', JSON.stringify(c)), { overlay: 'off', laneMap: 0, trafficDensity: 14, timeOfDay: 'day', ...cfg });
  await page.goto(`${url}?dev&guide=1`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__game, { timeout: 60000 });
  await sleep(2000);
  await page.waitForFunction(() => window.__game?.ready, { timeout: 120000 });
  await page.mouse.click(640, 360);
  await sleep(400);
  await page.evaluate(() => {
    const g = window.__game;
    window.__guide = {
      /** Get on at a stop and be carried to s metres along the first track edge (or a later one). */
      onto(stop, s, edges = 0) {
        g.hold(null);
        g.gate(stop);
        const step = (ok) => { for (let i = 0; !ok(); i++) { if (i > 9000) throw new Error('the ride does not get there'); g.fastRide(1 / 30); } };
        step(() => g.sim.net.ride && g.sim.net.ride.edge.kind === 'track');
        for (let k = 0; k < edges; k++) {
          const e = g.sim.net.ride.edge;
          g.sim.net.ride.s = Math.max(g.sim.net.ride.s, e.L - 600);
          step(() => g.sim.net.ride.edge !== e);
        }
        const r = g.sim.net.ride;
        if (s > r.s) r.s = Math.min(s, r.edge.L - 50);
        g.fastRide(1 / 15);
        g.build();
        return { s: r.s, L: r.edge.L, v: r.v ?? g.player.v, loop: r.edge.loop };
      },
      /** A camera beside any line of the guideway (guideMap.js, `lines`), at s; the sim stands still till g.hold(). */
      by(id, s, lat, up, at = 0, atUp = 0) {
        const m = g.sim.net.highLand(), { line } = m.guide.lines.find((e) => e.id === id), a = line.sample(s, {}), b = line.sample(s + at, {}), x = a.x + a.nx * lat, z = a.z + a.nz * lat;
        g.hold({ x: a.x, y: line.yAt(s), z: a.z });
        const y = Math.max(line.yAt(s) + up, m.ground.at(x, z) + 1.6);
        g.free(x, y, z, Math.atan2(b.x - x, b.z - z), Math.atan2(line.yAt(s + at) + atUp - y, Math.hypot(b.x - x, b.z - z)));
      },
      /** A camera beside the track you ride: `on` metres ahead, `lat` to the right, `up` over the deck, looking at what is `at` metres ahead. */
      beside(on, lat, up, at = 0, atUp = 0) {
        const r = g.sim.net.ride, a = r.edge.line.sample(r.s + on, {}), b = r.edge.line.sample(r.s + at, {}), ya = r.edge.line.yAt(r.s + on) + up, yb = r.edge.line.yAt(r.s + at) + atUp;
        const x = a.x + a.nx * lat, z = a.z + a.nz * lat;
        g.free(x, Math.max(ya, g.sim.net.highLand().ground.at(x, z) + 1.6), z, Math.atan2(b.x - x, b.z - z), Math.atan2(yb - ya, Math.hypot(b.x - x, b.z - z)));
      },
    };
  });
  return page;
}
