// F-67: the look in every light. For each of day, grey, dusk, night, rain at
// dusk and rain by day, drives a few seconds in ordinary traffic and saves a
// cockpit and a chase shot. Reports page errors, the draw calls and triangles
// of the last frame, and (F-68) how bright the upper part of each mirror is: by
// day and at dusk it is sky, so black there is a failure.
// F-68: `land-day` and `land-dusk` stand still instead: in an open stretch, in an
// enclosed one, in the change between them, 5 m beside a tree on the bank, and at a crossing road.
// F-24: `rain-queue` stands at the back of a stopped queue at dusk (the lamps in the wet road).
// `mark-*` looks at the first landmark of each kind, from the road and from close by.
// `rail-*` puts a train beside you on the first railway (F-49): from your seat, from close by, from afar, and
// 160 m behind you in the mirrors.
// The lights run three at a time, each in its own browser.
// Usage: npm run build && node tools/lookshots.js [outdir] [only]
//   [only] is a part of a name, or a list of whole names: day,mark-night
//   DIST=<dir> shoots another build (the old one, to compare).
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { browserPath } from './lib/browser.js';
import { CONFIG } from '../src/config.js';
import { stretchAt, enclosedAt } from '../src/land.js';
import { junctionsNear } from '../src/junctions.js';
import { landmarksNear } from '../src/landmarks.js';
import { Route } from '../src/route.js';
import { Rails, TRAIN, FREIGHT } from '../src/rail.js';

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
  ['rain-night', { timeOfDay: 'night', rain: true }],
  ['rain-queue', { timeOfDay: 'dusk', rain: true }],
  ['land-day', { timeOfDay: 'day' }],
  ['land-dusk', { timeOfDay: 'dusk' }],
  ['land-night', { timeOfDay: 'night' }],
  ['rail-day', { timeOfDay: 'day' }],
  ['rail-dusk', { timeOfDay: 'dusk' }],
  ['rail-night', { timeOfDay: 'night' }],
  ['rail-rain', { timeOfDay: 'night', rain: true }],
  ['rail-freight', { timeOfDay: 'night' }],
  ['rail-freight-dusk', { timeOfDay: 'dusk' }], // (never in play: to see what it is made of)
  ['mark-day', { timeOfDay: 'day' }],
  ['mark-dusk', { timeOfDay: 'dusk' }],
  ['mark-night', { timeOfDay: 'night' }],
];
// where the land is what: the same functions the game draws from
CONFIG.seed = 7;
const route = new Route(7, { splits: true }); // (first of all, as in the game: estates look at the split zones)
const find = (ok) => { for (let s = 0; s < 20000; s += 10) if (ok(s)) return s; return 0; };
const SPOTS = {
  open: find((s) => s > 3500 && [0, 300, 600].every((d) => stretchAt(s + d).t === 0)),
  change: find((s) => enclosedAt(s, 1) === 0 && enclosedAt(s + 60, 1) > 0),
  enclosed: find((s) => [0, 200, 400].every((d) => Math.min(enclosedAt(s + d, 1), enclosedAt(s + d, -1)) === 1)),
  crossing: junctionsNear(0, 8000)[0].sBridge,
};
// the first landmark of each kind, from the road 700 m before it and from 150 m in front of it
const MARKS = {};
for (const m of landmarksNear(0, 60000, { road: route })) MARKS[m.kind] ||= m;
/** One picture from any point, outside the frame loop: eye and target in the road's (s, lat, height). */
const snap = ({ eye, at, fov = 55, tree }) => {
  const g = window.__game, cam = g.camera, V = cam.position.constructor;
  const P = ([s, lat, y]) => { const p = g.road.sample(s, {}); return new V(p.x + p.nx * lat, y, p.z + p.nz * lat); };
  let e = P(eye), t = P(at);
  if (tree) { // the nearest tree of that kind to `at`, from 5 m, at standing height
    const q = g.scenery.trees.list.filter((p) => p.kind === tree && p.shade === 1 && p.scale > 0.8).sort((a, b) => Math.hypot(a.x - t.x, a.z - t.z) - Math.hypot(b.x - t.x, b.z - t.z))[0];
    if (!q) return null;
    t = new V(q.x, q.y + 3.4, q.z);
    e = e.sub(t).setY(0).normalize().multiplyScalar(5).add(t).setY(q.y + 1.6);
  }
  const keep = [cam.position.clone(), cam.quaternion.clone(), cam.fov, cam.parent];
  g.scene.add(cam);
  cam.position.copy(e);
  cam.lookAt(t);
  cam.fov = fov;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  cam.layers.disable(2);
  g.scenery.trees.update(e, t.clone().sub(e).normalize());
  g.renderer.shadowMap.needsUpdate = true;
  g.renderer.setRenderTarget(null);
  g.renderer.render(g.scene, cam);
  const url = g.renderer.domElement.toDataURL('image/png');
  [cam.position, cam.quaternion].forEach((o, i) => o.copy(keep[i]));
  cam.fov = keep[2];
  keep[3]?.add(cam);
  return { url, calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles };
};
async function landShots(page, name) {
  const marks = Object.values(MARKS).flatMap((m) => [
    [m.kind, m.s - 700, { eye: [m.s - 700, 9.4, 1.3], at: [m.s, m.lat, 8], fov: 40 }],
    [`${m.kind}-near`, m.s - 700, { eye: [m.s - 60, m.lat - m.sg * 170, 4], at: [m.s, m.lat, 8] }],
  ]);
  const { open, change, enclosed, crossing } = SPOTS;
  const L = 9.4; // the middle lane
  const VIEWS = [
    ['open', open, { eye: [open, L, 1.3], at: [open + 100, L + 14, 2] }],
    ['open-side', open, { eye: [open, 16, 1.4], at: [open + 60, 90, 1] }],
    ['change', change, { eye: [change, L, 1.3], at: [change + 100, L + 10, 3] }],
    ['enclosed', enclosed, { eye: [enclosed, L, 1.3], at: [enclosed + 100, L + 12, 3] }],
    ['enclosed-side', enclosed, { eye: [enclosed, 14, 1.4], at: [enclosed + 25, 45, 4] }],
    ['tree', enclosed, { eye: [enclosed, 20, 1.6], at: [enclosed + 30, 45, 3], tree: 'oak' }],
    ['willow', open, { eye: [open, 20, 1.6], at: [open + 30, 60, 3], tree: 'willow' }],
    ['crossing', crossing - 130, { eye: [crossing - 130, 9.4, 1.3], at: [crossing, 40, 5] }],
    ['crossing-side', crossing - 130, { eye: [crossing - 60, 110, 2], at: [crossing, 110, 5] }],
  ];
  let stood = null;
  for (const [what, s, v] of name.startsWith('mark') ? marks : VIEWS) {
    if (stood !== s) await page.evaluate((x) => window.__game.teleport(x), s);
    if (stood !== s) await sleep(700);
    stood = s;
    const r = await page.evaluate(snap, v);
    if (r) writeFileSync(`${out}/${name}-${what}.png`, Buffer.from(r.url.split(',')[1], 'base64'));
    if (r) console.log(`  ${name}-${what}: s ${s}, ${r.calls} calls, ${(r.tris / 1e6).toFixed(2)} M triangles`);
  }
  console.log('  trees', JSON.stringify(await page.evaluate(() => window.__game.scenery.trees.stats())));
}
/** The first railway: the train level with you, `ahead` of you, or behind you in the mirrors. */
const RAILWAY = new Rails(route, 7).next(0);
async function railShots(page, name) {
  const st = RAILWAY, s = st.near[0] + (st.near[1] - st.near[0]) * 0.45, L = 9.4;
  await page.evaluate((x) => window.__game.teleport(x), s);
  await sleep(1500);
  const kind = name.includes('freight') ? 'freight' : 'intercity';
  const put = (ahead, dir = 1) => page.evaluate((id, m, kind, dir) => {
    const g = window.__game, o = g.trains.on.get(id), s = g.player.s;
    Object.assign(o, { set: true, others: [], train: { u: o.st.uAt(s) + m, dir, kind } });
    return s;
  }, st.id, ahead, kind, dir);
  const VIEWS = [
    ['seat', 40, (x) => ({ eye: [x, L, 1.25], at: [x + 60, -30, 1.8], fov: 62 })],
    ['side', 0, (x) => ({ eye: [x, L, 1.25], at: [x + 3, -50, 2.5], fov: 50 })],
    ['near', 0, (x) => ({ eye: [x + 62, -28, 1.7], at: [x + 95, -48, 2.4], fov: 55 })],
    ['tail', 210, (x) => ({ eye: [x, L, 1.25], at: [x + 100, -40, 2], fov: 45 })],
    ['far', 900, (x) => ({ eye: [x, L, 1.25], at: [x + 900, -300, 2], fov: 30 })],
    ['nose', 60 - (kind === 'freight' ? FREIGHT : TRAIN).len / 2, (x) => ({ eye: [x + 84, -36, 1.9], at: [x + 48, -49, 2.3], fov: 50 })],
    ['oncoming', 330, (x) => ({ eye: [x, L, 1.25], at: [x + 100, -30, 2], fov: 45 }), -1],
    ['above', 0, (x) => ({ eye: [x - 260, 60, 90], at: [x + 60, -40, 0], fov: 55 })],
  ];
  for (const [what, ahead, view, dir] of VIEWS) {
    const at = await put(ahead, dir);
    await sleep(60);
    const r = await page.evaluate(snap, view(at));
    writeFileSync(`${out}/${name}-${what}.png`, Buffer.from(r.url.split(',')[1], 'base64'));
    console.log(`  ${name}-${what}: s ${Math.round(at)}, ${r.calls} calls, ${(r.tris / 1e6).toFixed(2)} M triangles`);
  }
  await put(-160);
  await sleep(150);
  await page.screenshot({ path: `${out}/${name}-mirror.png` });
}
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

/** Every lane bumper to bumper from just ahead of you, brakes on, and nobody moves again. */
const standInQueue = () => {
  const { traffic, player } = window.__game;
  const lanes = {};
  for (const v of traffic.vehicles) if (v.lane >= 0) (lanes[v.lane] ||= []).push(v);
  for (const [lane, list] of Object.entries(lanes)) {
    let u = player.u + (+lane === player.lane ? 9 : 4 + lane * 3);
    for (const v of list.sort((a, b) => a.u - b.u)) {
      Object.assign(v, { u: u + v.len / 2, v: 0, acc: 0, brake: true });
      u += v.len + 3;
    }
  }
  traffic.step = () => {};
  player.v = 0;
  player.cc.on = false;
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
    await page.waitForFunction(() => window.__game?.ready, { timeout: 60000 });
    await page.mouse.click(640, 360);
    if (/^(land|mark|rail)/.test(name)) {
      await sleep(500);
      await (name.startsWith('rail') ? railShots : landShots)(page, name);
      if (errors.length) console.log(name, errors.slice(0, 5).join('\n  '));
      failed += errors.length ? 1 : 0;
      return;
    }
    await sleep(4000);
    if (name === 'rain-queue') {
      await page.evaluate(standInQueue);
      await sleep(1000);
    }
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
  const jobs = LIGHTS.filter(([name]) => !only || (only.includes(',') ? only.split(',').includes(name) : name.includes(only)));
  await Promise.all([0, 1, 2].map(async () => {
    while (jobs.length) await shoot(jobs.shift());
  }));
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
