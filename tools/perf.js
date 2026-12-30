// Frame-time profile (F-54): where does the frame go? Loads the built game in
// headless Edge with vsync off, drives on cruise in the cockpit view and times
// the traffic sim and every renderer.render (with gl.finish, so GPU time lands
// on the pass that caused it) per setting. Draw calls per frame are the number
// to watch: in 2026-11 each vehicle cost ~13 of them.
// Usage: npm run build && npm run perf [-- <label filter>]   (DIST=<dir> times another build)
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { browserPath } from './lib/browser.js';
import { CONFIG } from '../src/config.js';
import { Route } from '../src/route.js';
import { Rails } from '../src/rail.js';
const repo = process.cwd();

// F-49: level with the middle of seed 7's first railway (worked out here, so DIST= can time an older build there)
CONFIG.seed = 7;
const NEAR = new Rails(new Route(7, { splits: true }), 7).next(0).near;
const RAIL_S = Math.round(NEAR[0] + (NEAR[1] - NEAR[0]) * 0.45);

const CASES = [
  ['base d10 cockpit', {}],
  ['dense d25 cockpit', { trafficDensity: 25, oncomingDensity: 20 }],
  // F-24: the lamps in the wet road (it has the word cockpit, so `-- cockpit` compares it too)
  ['dense wet dusk cockpit', { trafficDensity: 25, oncomingDensity: 20, timeOfDay: 'dusk', rain: true }],
  ['dense promised', { trafficDensity: 25, oncomingDensity: 20, world: 'promised' }],
  ['dense no shadows', { trafficDensity: 25, oncomingDensity: 20, shadows: false }],
  ['dense no bloom', { trafficDensity: 25, oncomingDensity: 20, bloom: false }],
  ['dense mirrorRes .5', { trafficDensity: 25, oncomingDensity: 20, mirrorRes: 0.5 }],
  ['dense px 1.0', { trafficDensity: 25, oncomingDensity: 20, pixelRatio: 1.0 }],
  ['empty d2', { trafficDensity: 2, oncomingDensity: 2 }],
  // F-30: standing in a split zone (both roads ahead drawn, five lanes, gantries, the flyover)
  ['dense split zone', { trafficDensity: 25, oncomingDensity: 20 }, { split: true }],
  // F-31: coming down from a junction's ring, and up to a roundabout, on an N-road
  ['N-road at the junction', { trafficDensity: 25, oncomingDensity: 20, nroadDensity: 25 }, { nroad: { s: 60, dir: -1, kmh: 5 } }],
  ['N-road roundabout', { trafficDensity: 25, oncomingDensity: 20, nroadDensity: 25 }, { nroad: { s: -90, kmh: 5 } }],
  // F-49: standing beside the railway, without its train and with it level with you
  ['railway empty', { trafficDensity: 14, seed: 7, timeOfDay: 'dusk' }, { rail: { s: RAIL_S, train: false } }],
  ['railway train', { trafficDensity: 14, seed: 7, timeOfDay: 'dusk' }, { rail: { s: RAIL_S, train: true } }],
  ['railway freight', { trafficDensity: 14, seed: 7, timeOfDay: 'night' }, { rail: { s: RAIL_S, train: true, kind: 'freight' } }],
];
const only = process.argv[2];

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4797', '--strictPort', ...(process.env.DIST ? ['--outDir', process.env.DIST] : [])], { cwd: repo });
await new Promise((r) => setTimeout(r, 2500));
const browser = await puppeteer.launch({
  executablePath: browserPath(),
  headless: 'new',
  args: ['--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--window-size=1600,900', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
  defaultViewport: { width: 1600, height: 900 },
});

const results = [];
for (const [label, cfg, opt = {}] of CASES) {
  if (only && !label.includes(only)) continue;
  const page = await browser.newPage();
  await page.evaluateOnNewDocument((cfg) => {
    localStorage.setItem('snelweg.settings.v1', JSON.stringify({ timeOfDay: 'day', ...cfg }));
  }, cfg);
  await page.goto('http://localhost:4797/', { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 2000));
  await page.waitForFunction(() => window.__game?.ready, { timeout: 60000 });
  await page.mouse.click(800, 450);
  await new Promise((r) => setTimeout(r, 1500));
  await page.keyboard.press('KeyC');
  if (opt.split) {
    // (700 m before the first gore nose, free play's own split)
    await page.evaluate(() => {
      const g = window.__game;
      g.teleport(g.road.pendingNode(g.player.s).g - 700);
    });
  }
  if (opt.nroad) {
    // (stopped there: cruise off, or it drives on during the measurement)
    await page.evaluate((o) => {
      const g = window.__game;
      g.player.cc.on = false;
      g.nroad(o);
    }, opt.nroad);
  }
  if (opt.rail) {
    await page.evaluate((o) => {
      const g = window.__game;
      g.player.cc.on = false;
      g.teleport(o.s);
      g.player.v = 0;
      if (!g.trains) return; // (a build from before the railway)
      const hold = () => {
        for (const t of g.trains.on.values()) {
          if (t.others) t.others = [];
          Object.assign(t, { set: true, train: { u: o.train ? t.st.uAt(g.player.s) + 40 : -1e5, dir: 1, kind: o.kind || 'intercity' } });
        }
        requestAnimationFrame(hold);
      };
      hold();
    }, opt.rail);
  }
  await new Promise((r) => setTimeout(r, 6000)); // let streaming and traffic settle
  const res = await page.evaluate(async () => {
    const g = window.__game;
    const R = g.renderer;
    const gl = R.getContext();
    // Draw calls per pass: the mirrors render into a target with their own camera,
    // the main pass is the one the composer's RenderPass draws with the game camera.
    const acc = { sim: 0, render: 0, renderN: 0, calls: 0, tris: 0, callsMain: 0, callsMirror: 0 };
    const wrap = (obj, name, key) => {
      const f = obj[name].bind(obj);
      obj[name] = (...a) => {
        const t = performance.now();
        const out = f(...a);
        if (key === 'render') {
          gl.finish();
          acc.renderN++;
          const calls = R.info.render.calls;
          if (a[1] === g.camera) acc.callsMain += calls; else acc.callsMirror += calls;
          acc.calls += calls;
          acc.tris += R.info.render.triangles;
        }
        acc[key] += performance.now() - t;
        return out;
      };
      return () => { obj[name] = f; };
    };
    const un = [wrap(g.traffic, 'step', 'sim'), wrap(g.oncoming, 'step', 'sim'), wrap(R, 'render', 'render')];
    const frames = [];
    await new Promise((done) => {
      let last = performance.now();
      const t0 = last;
      const tick = () => {
        const now = performance.now();
        frames.push(now - last);
        last = now;
        if (now - t0 < 5000) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    });
    un.forEach((f) => f());
    frames.sort((a, b) => a - b);
    const F = frames.length;
    return {
      fps: +(F / 5).toFixed(1),
      p50: +frames[F >> 1].toFixed(1),
      p95: +frames[Math.floor(F * 0.95)].toFixed(1),
      simMs: +(acc.sim / F).toFixed(2),
      renderMs: +(acc.render / F).toFixed(2),
      rendersPerFrame: +(acc.renderN / F).toFixed(1),
      lastCalls: R.info.render.calls,
      lastTris: R.info.render.triangles,
      veh: g.sim.net && g.sim.net.away ? g.sim.net.count() : g.traffic.vehicles.length + g.oncoming.vehicles.length,
      callsPerFrame: Math.round(acc.calls / F),
      callsMain: Math.round(acc.callsMain / F),
      callsMirror: Math.round(acc.callsMirror / F),
      trisPerFrame: Math.round(acc.tris / F),
      inst: g.vehicleStats,
      scene: (() => { let m = 0; g.scene.traverse((o) => { if (o.isMesh || o.isPoints) m++; }); return m; })(),
    };
  });
  console.log(label.padEnd(22), JSON.stringify(res));
  results.push([label, res]);
  await page.close();
}
await browser.close();
server.kill();

// The budgets: busy traffic stays inside 1,500 draw calls (F-54, plan section 5.4)
// and 2.0 M triangles a frame (F-67), main view and mirrors together.
const BUDGET = 1500, TRI_BUDGET = 2.0e6;
const dense = results.find(([label]) => label === 'dense d25 cockpit');
if (!dense) console.log('\nBudgets not checked: this run was filtered and did not include "dense d25 cockpit".');
let missed = false;
if (dense) {
  const r = dense[1];
  console.log(`\nDraw-call budget: ${r.callsPerFrame} of ${BUDGET} calls a frame at density 25 (main ${r.callsMain}, mirrors ${r.callsMirror}).`);
  console.log(`Triangle budget: ${(r.trisPerFrame / 1e6).toFixed(2)} M of ${TRI_BUDGET / 1e6} M a frame at density 25.`);
  if (r.callsPerFrame > BUDGET) {
    console.error(`Draw-call budget missed: ${r.callsPerFrame} > ${BUDGET} at density 25.`);
    missed = true;
  }
  if (r.trisPerFrame > TRI_BUDGET) {
    console.error(`Triangle budget missed: ${r.trisPerFrame} > ${TRI_BUDGET} at density 25.`);
    missed = true;
  }
}
// (F-31: the N-road cases answer to the same budgets)
for (const [label, r] of results.filter(([l]) => l.startsWith('N-road'))) {
  console.log(`${label}: ${r.callsPerFrame} calls, ${(r.trisPerFrame / 1e6).toFixed(2)} M triangles a frame at density 25, ${r.veh} vehicles.`);
  if (r.callsPerFrame <= BUDGET && r.trisPerFrame <= TRI_BUDGET) continue;
  console.error(`Budget missed at "${label}": ${r.callsPerFrame} calls, ${r.trisPerFrame} triangles.`);
  missed = true;
}
process.exit(missed ? 1 : 0);
