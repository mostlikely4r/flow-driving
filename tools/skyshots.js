// F-48 far skies, build B: stills and checks of the skies over the far land.
// Usage: node tools/skyshots.js [out=shots/skies] [--only=night,rain-dusk] [--at=road,nroad,guide] [--view=cockpit,chase,sun,bow]
//   the stills: every hour, dry and wet, from the motorway (a car 25 m and one 60 m ahead brake), an N-road and the guideway.
//   `sun` and `bow` look at the sun (or moon) and away from it; the rainbow is held there in all wet ones but the night's
//   --view=left,right,high  the hills (build C), with how high they stand
//   --star  hold a shooting star too;  --t=<s>  the clouds at another time
//   --bow   no stills: is the rainbow 42 degrees round the point opposite the sun, in your view and in each mirror? (B3)
//   --same=<dist>  no stills: today's world, pixel for pixel against another build (B6); --keep saves both pictures;
//           --floor: the other build against itself, for what differs from run to run
//   --budget  no stills: drives 15 s at density 25 past the far junction, on an N-road and on the guideway: draw calls, triangles, frames (C4)
//   --cost=<dist>  no stills: what a frame of each far sky costs, against another build (B5)
// Builds the working tree in a temp folder first. Needs Edge or Chrome.
import puppeteer from 'puppeteer-core';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';
import { browserPath } from './lib/browser.js';
import { CONFIG } from '../src/config.js';

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const out = args.find((a) => !a.startsWith('--')) ?? 'shots/skies';
const list = (v, all) => (v ? String(v).split(',') : all);
const SKIES = list(flags.only, ['day', 'grey', 'dusk', 'night', 'rain-day', 'rain-grey', 'rain-dusk', 'rain-night']);
const PLACES = list(flags.at, ['road', 'nroad', 'guide']), VIEWS = list(flags.view, ['cockpit', 'chase', 'sun']);
const QUERY = { road: '?dev&tunnel=far', nroad: '?dev&tunnel=exit', guide: '?dev&guide=1', home: '?dev' };
const T = +(flags.t || 400);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const temp = mkdtempSync(join(tmpdir(), 'flow-skies-'));
const servers = [];
let browser, failed = 0;

async function serve(dir) {
  const s = await preview({ logLevel: 'error', build: { outDir: dir }, preview: { port: 4821, strictPort: false, host: '127.0.0.1' } });
  servers.push(s);
  return `http://127.0.0.1:${s.httpServer.address().port}/`;
}
const frames = (page, n = 3) => page.evaluate((n) => new Promise((r) => { const f = () => (--n < 0 ? r() : requestAnimationFrame(f)); f(); }), n);

/** A game that stands still at one of the places, with the clouds at a fixed time. */
async function open(url, place, seed = place === 'home' ? 7 : CONFIG.seed) { // (the far land's map lies on the game's own motorway)
  const page = await (await browser.createBrowserContext()).newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push('pageerror: ' + e.message));
  page.on('console', (m) => m.type() === 'error' && page.errors.push('error: ' + m.text()));
  await page.evaluateOnNewDocument((c) => localStorage.setItem('snelweg.settings.v1', JSON.stringify(c)), { seed, overlay: 'off', laneMap: 0, trafficDensity: place === 'home' ? 0 : 14, ...(place === 'home' && { oncomingDensity: 0 }), timeOfDay: 'day' });
  await page.goto(url + QUERY[place], { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__game, { timeout: 60000 });
  await sleep(2000);
  await page.waitForFunction(() => window.__game?.ready, { timeout: 90000 });
  await page.mouse.click(640, 360);
  await sleep(500);
  await page.evaluate((place, T) => {
    const g = window.__game, p = g.player, u = g.env.update;
    g.env.update = (focus, time, s) => u.call(g.env, focus, T, s); // (the clouds stand still)
    if (place === 'nroad') g.nroad({ s: 900 });
    if (place === 'guide') for (let i = 0; i < 40000 && !(g.sim.net.ride && g.sim.net.ride.s > 900); i++) g.fastRide(1 / 30, 1 / 30);
    if (place === 'home') { // (an empty road, and your car at exactly one place)
      g.traffic.step = g.oncoming.step = () => {};
      g.teleport(4200);
      for (const t of [g.traffic, g.oncoming]) { t.step = () => {}; for (const v of t.vehicles) v.u -= 3000; }
      p.cc.on = false;
      Object.defineProperty(p, 'v', { get: () => 0, set() {} });
      p.s = 4200;
    }
    if (place !== 'road') return;
    g.teleport(9300);
    g.traffic.step = g.oncoming.step = () => {};
    const cars = g.traffic.vehicles.filter((v) => v.type === 'car' && v.lane >= 0);
    for (const v of g.traffic.vehicles) if (Math.abs(v.u - p.u) < 75) v.u = p.u - 400 - 9 * v.lane;
    cars.slice(0, 2).forEach((v, i) => Object.assign(v, { u: p.u + [25, 60][i], lane: p.lane + i, latLocal: p.latLocal + 3.5 * i, brake: true, indicator: i ? -1 : 0, v: 0 }));
    p.v = 0;
    p.cc.on = false;
  }, place, T);
  await sleep(900);
  // paused, and nothing over the picture
  await page.keyboard.press('Escape');
  await page.addStyleTag({ content: 'body > *:not(:has(canvas)):not(canvas) { visibility: hidden !important; }' });
  await frames(page);
  return page;
}
const sky = async (page, name) => {
  await page.evaluate((m, r) => window.__game.sky(m, r), name.replace('rain-', ''), name.startsWith('rain-'));
  await frames(page, 4);
};
/** Look `deg` from the sun's direction, `pitch` up; null: from the car again. */
const look = (page, deg, pitch) => page.evaluate((deg, pitch) => {
  const g = window.__game, d = g.env.farSky.u.uSun.value, p = g.player;
  if (deg == null) g.free(null);
  else g.free(p.x, (p.y || 0) + 2.6, p.z, Math.atan2(d.x, d.z) + (deg * Math.PI) / 180, (pitch * Math.PI) / 180);
}, deg, pitch);

try {
  await build({ logLevel: 'error', build: { outDir: join(temp, 'dist') } });
  const url = await serve(join(temp, 'dist'));
  browser = await puppeteer.launch({
    executablePath: browserPath(), headless: 'new',
    args: ['--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--window-size=1280,720'],
    defaultViewport: { width: 1280, height: 720 },
  });
  if (flags.bow) await checkBow(url);
  else if (flags.same) await checkSame(flags.floor ? await serve(flags.same) : url, await serve(flags.same));
  else if (flags.budget) await checkBudget(url);
  else if (flags.cost) await checkCost(url, await serve(flags.cost));
  else await stills(url);
} finally {
  if (browser) await browser.close();
  for (const s of servers) await new Promise((r) => s.httpServer.close(r));
  rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
process.exit(failed ? 1 : 0);

function done(page, what) {
  if (page.errors.length) console.log(what, page.errors.slice(0, 5).join('\n  '));
  failed += page.errors.length ? 1 : 0;
  return page.browserContext().close();
}

/** Look at the land: to a side from the car, or ahead from 100 m up. Gives how high the hills stand above your horizon there. */
function land(page, view) {
  return page.evaluate((view) => {
  const g = window.__game, p = g.player, turn = { left: 1.2, right: -1.2, high: 0 }[view], up = view === 'high' ? 100 : 2.6;
  const yaw = p.yaw + turn, y = (p.y || 0) + up;
  g.free(p.x, y, p.z, yaw, view === 'high' ? -0.12 : 0.03);
  if (!g.hills || !g.hillsView.mesh.visible) return 'no hills';
  let top = 0, far = 0, best = -9;
  for (let a = -0.5; a <= 0.5; a += 0.05) for (let d = 200; d < 3000; d += 40) {
    const h = g.hills.at(p.x + Math.sin(yaw + a) * d, p.z + Math.cos(yaw + a) * d), e = (Math.atan2(h - 1.7 - y, d) * 180) / Math.PI;
    top = Math.max(top, h);
    if (e > best) { best = e; far = d; }
  }
  return `top ${top.toFixed(0)} m; highest against the sky ${best.toFixed(1)} degrees, ${far} m away`;
}, view);
}

async function stills(url) {
  mkdirSync(out, { recursive: true });
  await Promise.all(PLACES.map(async (place) => {
    const page = await open(url, place);
    for (const name of SKIES) {
      await sky(page, name);
      await page.evaluate((star) => Object.assign(window.__game.env.farSky, { bow: 1, star: star ? 0.6 : null }), !!flags.star);
      for (const view of VIEWS) {
        if (view === 'sun') await look(page, 0, 7);
        else if (view === 'bow') await look(page, 180, 12);
        else if (['left', 'right', 'high'].includes(view)) console.log(place, view, await land(page, view));
        else {
          await look(page, null);
          await page.evaluate((v) => window.__game.setView(v), view);
        }
        await frames(page, 4);
        await page.screenshot({ path: `${out}/${name}-${place}-${view}.png` });
      }
      await look(page, null);
    }
    console.log(place, SKIES.length * VIEWS.length, 'stills in', out);
    await done(page, place);
  }));
}

/**
 * B3: the same picture with and without the bow. Every pixel that differs by much must lie 42 degrees (39.5 to 44.5, or in the
 * second bow) from the point opposite the sun, and the middle of the circle through them is that point, within 1 degree.
 */
async function checkBow(url) {
  const page = await open(url, 'road');
  for (const name of ['rain-day', 'rain-dusk']) {
    await sky(page, name);
    await sleep(1500); // (the road gets wet over a second)
    const res = await page.evaluate(async () => {
      const g = window.__game, V = g.camera.position.constructor, { renderer, scene, env } = g;
      const next = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const sun = env.farSky.u.uSun.value.clone(), anti = sun.clone().negate(), res = {};
      const half = (h) => { const e = (h >> 10) & 31, f = h & 1023; return e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * (f / 1024); };
      const eye = g.camera.clone();
      eye.fov = 75; // (your own view, turned to the bow: it stands behind you)
      eye.updateProjectionMatrix();
      const cams = { eye };
      for (const [k, m] of Object.entries(g.mirrors)) cams[k] = m.cam;
      const RT = g.mirrors.rear.rt.constructor;
      for (const [k, cam] of Object.entries(cams)) {
        const w = 640, h = Math.round(640 / cam.aspect), rt = new RT(w, h, { type: 1016 });
        cam.updateMatrixWorld(true);
        if (k === 'eye') { // looking away from the sun, a little up
          scene.add(cam);
          cam.position.set(g.player.x, 3, g.player.z);
          cam.lookAt(cam.position.clone().add(new V(anti.x, 0.3, anti.z)));
          cam.updateMatrixWorld(true);
        }
        const shot = async (bow) => {
          env.farSky.bow = bow;
          await next();
          renderer.setRenderTarget(rt);
          renderer.render(scene, cam);
          const px = new Uint16Array(w * h * 4);
          renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
          renderer.setRenderTarget(null);
          return px;
        };
        const a = await shot(0), b = await shot(1);
        const pos = new V().setFromMatrixPosition(cam.matrixWorld), dirs = [];
        let out = 0, most = 0;
        const diff = new Float32Array(w * h);
        for (let i = 0; i < w * h; i++) { diff[i] = half(b[i * 4]) - half(a[i * 4]); most = Math.max(most, diff[i]); }
        for (let i = 0; i < w * h; i++) {
          if (diff[i] < most * 0.6) continue;
          const d = new V(((i % w) + 0.5) / w * 2 - 1, (Math.floor(i / w) + 0.5) / h * 2 - 1, 0.5).unproject(cam).sub(pos).normalize();
          const ang = d.angleTo(anti) * 180 / Math.PI;
          dirs.push(d);
          if (ang < 39.5 || ang > 44.5) out++;
        }
        // the middle of the circle: the axis m with d.m the same for all of them (least squares on d.m = 1)
        const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], q = [0, 0, 0];
        for (const d of dirs) { const e = d.toArray(); for (let r = 0; r < 3; r++) { q[r] += e[r]; for (let c = 0; c < 3; c++) M[r][c] += e[r] * e[c]; } }
        const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
        const D = det(M), mid = new V(...[0, 1, 2].map((c) => det(M.map((row, r) => row.map((x, j) => (j === c ? q[r] : x)))) / D)).normalize();
        res[k] = { seen: dirs.length, outside: out, middleOff: dirs.length > 50 ? +(mid.angleTo(anti) * 180 / Math.PI).toFixed(2) : null, strength: +most.toFixed(3) };
        rt.dispose();
      }
      return res;
    });
    for (const [k, r] of Object.entries(res)) {
      // (below 0.1 it is only the paler sky inside the bow; a mirror sees so short a piece of the bow that only the 42 degrees can be judged there)
      const none = r.strength < 0.1, ok = k === 'eye' ? !none && !r.outside && r.middleOff < 1 : none || r.outside === 0;
      if (!ok) failed++;
      console.log(name.padEnd(10), k.padEnd(6), none ? 'no bow in it' : ok ? 'ok' : 'FAILED', JSON.stringify(r));
    }
  }
  await done(page, 'bow');
}

/** B6: today's world in every hour and weather: how many pixels differ from the other build. */
async function checkSame(url, other) {
  const shots = [];
  for (const u of [url, other]) {
    const page = await open(u, 'home');
    const mine = {};
    await page.evaluate(() => {
      const g = window.__game, p = g.road.sample(4200, {});
      g.cars(false);
      g.free(p.x, 1.3, p.z, p.h, 0.03);
      if (g.sky) return;
      // (an older build: the same through its menu)
      g.sky = (m, rain) => {
        const row = (t) => [...document.querySelectorAll('#menuitems .mrow')].find((r) => r.querySelector('span')?.textContent === t);
        const box = row('Rain').querySelector('input'), sel = row('Time of day').querySelector('select');
        if (box.checked !== rain) box.click();
        sel.value = m;
        for (const t of ['input', 'change']) sel.dispatchEvent(new Event(t, { bubbles: true }));
      };
    });
    for (const name of SKIES) {
      await sky(page, name);
      await sleep(1200); // (the road gets wet or dry over a second)
      mine[name] = await page.screenshot({ encoding: 'base64' });
      if (flags.keep) mkdirSync(out, { recursive: true }), writeFileSync(`${out}/same-${name}-${shots.length ? 'other' : 'this'}.png`, Buffer.from(mine[name], 'base64'));
    }
    shots.push(mine);
    await done(page, 'same');
  }
  const page = await browser.newPage();
  for (const name of SKIES) {
    const r = await page.evaluate(async (a, b) => {
      const px = async (d) => {
        const im = new Image();
        im.src = 'data:image/png;base64,' + d;
        await im.decode();
        const c = new OffscreenCanvas(im.width, im.height).getContext('2d');
        c.drawImage(im, 0, 0);
        return c.getImageData(0, 0, im.width, im.height).data;
      };
      const [p, q] = [await px(a), await px(b)];
      let n = 0, most = 0, lit = 0, box = [1e4, 1e4, 0, 0];
      for (let i = 0; i < p.length; i += 4) {
        const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2]));
        if (d) {
          const x = (i / 4) % 1280, y = Math.floor(i / 5120);
          box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
          n++;
        }
        most = Math.max(most, d);
        lit += p[i + 1];
      }
      return { differ: n, most, ...(n && { box }), mean: +(lit / (p.length / 4)).toFixed(1) };
    }, shots[0][name], shots[1][name]);
    const same = r.most <= 1; // (one step in 255 is rounding: the other build differs as much from itself)
    if (!same) failed++;
    console.log(name.padEnd(11), same ? 'the same' : 'DIFFERS', JSON.stringify(r));
  }
}

/** B5: the scene drawn 40 times into a target of 1280 x 720 and read back, in both builds: the median of each. */
/** C4: a drive at density 25 with the hills there; most draw calls and triangles in a frame, the longest frame, and the hills' own time. */
async function checkBudget(url) {
  for (const [place, calls, tris] of [['road', 1000, 1.5e6], ['nroad', 1000, 1.5e6], ['guide', 750, 1.3e6]]) {
    const page = await (await browser.createBrowserContext()).newPage();
    await page.evaluateOnNewDocument(() => localStorage.setItem('snelweg.settings.v1', JSON.stringify({ overlay: 'off', laneMap: 0, trafficDensity: 25, oncomingDensity: 20, timeOfDay: 'day' })));
    await page.goto(url + QUERY[place], { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.__game?.ready, { timeout: 90000 });
    await page.mouse.click(640, 360);
    await sleep(500);
    const r = await page.evaluate(async (place) => {
      const g = window.__game, p = g.player, info = g.renderer.info, H = g.hills, up = H.update, mine = [], all = [];
      if (place === 'road') {
        g.teleport(10200); // (its bridge is at 10,590)
        g.player.placeInLane(1, 100);
      }
      if (place === 'nroad') g.nroad({ s: 300 });
      if (place === 'guide') for (let i = 0; i < 40000 && !(g.sim.net.ride && g.sim.net.ride.s > 900); i++) g.fastRide(1 / 30, 1 / 30);
      H.update = function (...a) { const t = performance.now(); up.apply(this, a); mine.push(performance.now() - t); };
      const tick = () => new Promise((f) => requestAnimationFrame(f));
      for (let i = 0; i < 120; i++) await tick(); // (what the jump itself costs is not a drive)
      mine.length = 0;
      info.autoReset = false;
      info.reset();
      const top = { calls: 0, tris: 0 }, s0 = p.s, t0 = performance.now();
      let last = t0;
      while (last - t0 < 15000) {
        await tick();
        const now = performance.now();
        all.push(now - last);
        last = now;
        top.calls = Math.max(top.calls, info.render.calls);
        top.tris = Math.max(top.tris, info.render.triangles);
        info.reset();
      }
      const at = (l, k) => +[...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * k))].toFixed(1);
      return { ...top, from: Math.round(s0), to: Math.round(p.s), frame: at(all, 0.5), worst: at(all, 1), hills: { median: at(mine, 0.5), most99: at(mine, 0.99), worst: at(mine, 1) } };
    }, place);
    const ok = r.calls <= calls && r.tris <= tris && r.worst <= 100;
    if (!ok) failed++;
    console.log(place.padEnd(6), ok ? 'ok' : 'FAILED', JSON.stringify(r));
    await done(Object.assign(page, { errors: [] }), place);
  }
}

async function checkCost(url, other) {
  const res = [];
  for (const u of [other, url]) {
    const page = await open(u, 'road'), mine = {};
    for (const name of SKIES) {
      const rain = name.startsWith('rain-'), hour = name.replace('rain-', '');
      await page.evaluate((m, rain) => {
        const g = window.__game;
        if (g.sky) return g.sky(m, rain);
        const box = [...document.querySelectorAll('#menuitems .mrow')].find((r) => r.querySelector('span')?.textContent === 'Rain').querySelector('input');
        if (box.checked !== rain) box.click();
        g.light(m);
      }, hour, rain);
      await frames(page, 6);
      mine[name] = await page.evaluate(() => {
        const g = window.__game, { renderer, scene, camera } = g, RT = g.mirrors.rear.rt.constructor;
        const rt = new RT(1280, 720, { type: 1016, stencilBuffer: true }), one = new Uint16Array(4), t = [];
        if (g.env.farSky) g.env.farSky.bow = 1;
        for (let i = 0; i < 50; i++) {
          const t0 = performance.now();
          renderer.setRenderTarget(rt);
          renderer.render(scene, camera);
          renderer.readRenderTargetPixels(rt, 0, 0, 1, 1, one);
          if (i >= 10) t.push(performance.now() - t0);
        }
        renderer.setRenderTarget(null);
        rt.dispose();
        return t.sort((a, b) => a - b)[t.length >> 1];
      });
    }
    res.push(mine);
    await done(page, 'cost');
  }
  for (const name of SKIES) {
    const [was, now] = [res[0][name], res[1][name]], ok = now - was <= 1;
    if (!ok) failed++;
    console.log(name.padEnd(11), ok ? 'ok' : 'FAILED', `${was.toFixed(2)} ms before, ${now.toFixed(2)} ms now (${(now - was).toFixed(2)})`);
  }
}
