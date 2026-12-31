// F-48, the high land, build D: stills and measurements of the far land's hills from its N-roads.
// Usage: npm run highshots [-- <dir=shots/high>] [--only=day,rain-dusk] [--at=climb,top] [--view=cockpit,chase,wide,left,right,back,above]
//   the places are PLACES below; --at=12:3400 is link 12 at 3,400 m, --at=12:3400:-1 the other way
//   --dist=<dir>   that build instead of the working tree
//   --eval=<js>    prints that of the page at each place
//   --braking      a car 60 m ahead of you brakes (D4)
//   --walk=<n>     n stills along the roads, and says where the land has a gap or an edge (D2)
//   --budget       no stills: drives over a top at density 25: most calls, triangles and the frames (D3)
//   --cost=<dist>  no stills: a frame's own time at the worst view, against another build (D3)
//   --pops         no stills: over a top at 80, does anything change all at once? (D2)
// Builds the working tree in a temp folder first. Needs Edge or Chrome.
import puppeteer from 'puppeteer-core';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';
import { browserPath } from './lib/browser.js';

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.length ? v.join('=') : true]; }));
const out = args.find((a) => !a.startsWith('--')) ?? 'shots/high';
const list = (v, all) => (v ? String(v).split(',') : all);
const SKIES = list(flags.only, ['day', 'grey', 'dusk', 'night', 'rain-day', 'rain-dusk', 'rain-night']);
const VIEWS = list(flags.view, ['cockpit', 'chase']);
/** [link, metres, the way you drive] */
const PLACES = { climb: [0, 2600, 1], top: [0, 3600, 1], valley: [1, 700, 1], pass: [null, 0, 1] };
const TOPS = [[0, 3600], [1, 3000], [53, 5600], [63, 3000], [70, 3400]];
const spots = (n, from, every) => Array.from({ length: n }, (_, i) => i).filter((i) => i % every === from);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const temp = mkdtempSync(join(tmpdir(), 'flow-high-'));
const servers = [];
let browser, failed = 0;

async function serve(dir) {
  const s = await preview({ logLevel: 'error', build: { outDir: dir }, preview: { port: 4851, strictPort: false, host: '127.0.0.1' } });
  servers.push(s);
  return `http://127.0.0.1:${s.httpServer.address().port}/`;
}
const frames = (page, n = 3) => page.evaluate((n) => new Promise((r) => { const f = () => (--n < 0 ? r() : requestAnimationFrame(f)); f(); }), n);

async function open(url, density = 14) {
  const page = await (await browser.createBrowserContext()).newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push('pageerror: ' + e.message));
  page.on('console', (m) => ['error', 'warn'].includes(m.type()) && !/GPU stall|preloaded/.test(m.text()) && page.errors.push(`${m.type()}: ${m.text()}`));
  await page.evaluateOnNewDocument((c) => localStorage.setItem('snelweg.settings.v1', JSON.stringify(c)), { overlay: 'off', laneMap: 0, trafficDensity: density, timeOfDay: 'day' });
  await page.goto(url + '?dev&tunnel=far&high=1', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__game, { timeout: 60000 });
  await sleep(2000);
  await page.waitForFunction(() => window.__game?.ready, { timeout: 120000 });
  await page.mouse.click(640, 360);
  await sleep(500);
  await page.evaluate(inPage);
  return page;
}
/** What the measurements need of the page: `__m`. They draw a picture of their own, so nothing else moves meanwhile. */
function inPage() {
  const g = window.__game, RT = g.mirrors.rear.rt.constructor, W = 640, H = 360, { renderer, scene } = g;
  const small = new RT(W, H, { stencilBuffer: true }), big = new RT(1280, 720, { type: 1016, stencilBuffer: true }), one = new Uint16Array(4);
  const draw = () => {
    const px = new Uint8Array(W * H * 4);
    renderer.setRenderTarget(small);
    renderer.clear();
    renderer.render(scene, g.camera);
    renderer.readRenderTargetPixels(small, 0, 0, W, H, px);
    renderer.setRenderTarget(null);
    return px;
  };
  window.__m = {
    /** Pixels more than 1.5 degrees under the horizon with nothing drawn there. */
    gaps(pitch) {
      const { env } = g, sky = [env.nightSky, env.farSky.group, env.dome.mesh], were = sky.map((o) => o.visible), bg = scene.background, { fog } = scene, f = fog && [fog.near, fog.far];
      sky.forEach((o) => (o.visible = false));
      if (!bg || !bg.isColor) scene.background = new g.env.sun.color.constructor();
      const c = scene.background.clone();
      scene.background.setRGB(1, 0, 1);
      if (fog) [fog.near, fog.far] = [1e8, 2e8];
      const px = draw();
      scene.background.copy(c);
      scene.background = bg;
      if (fog) [fog.near, fog.far] = f;
      sky.forEach((o, i) => (o.visible = were[i]));
      const half = Math.tan((g.camera.fov * Math.PI) / 360), row = Math.floor(H / 2 + (H / 2) * (Math.tan(-pitch - 0.026) / half));
      let n = 0, x = 0, y = 0;
      for (let j = 0; j < Math.min(H, row); j++) for (let i = 0; i < W; i++) {
        const k = (i + j * W) * 4;
        if (px[k] > 200 && px[k + 1] < 40 && px[k + 2] > 200) { n++; x = i; y = H - j; }
      }
      return { n, x, y };
    },
    /** The car `by` m on, and all that is built for that: how much of the picture changes, from the old place. */
    step(link, s, by) {
      const a = draw();
      g.nroad({ link, s: s + by, dir: 1 });
      const at = g.camera.getWorldPosition(g.camera.position.clone()), dir = g.camera.getWorldDirection(at.clone());
      g.scenery.trees.update(at, dir);
      const b = draw();
      let n = 0;
      for (let k = 0; k < a.length; k += 4) if (Math.max(Math.abs(a[k] - b[k]), Math.abs(a[k + 1] - b[k + 1]), Math.abs(a[k + 2] - b[k + 2])) > 16) n++;
      return n / (W * H);
    },
    /** ...and how much of it changes without the woods: can `step` see at all? */
    sees() {
      const a = draw(), { trees } = g.scenery, was = trees.group.parent;
      was.remove(trees.group);
      const woods = scene.children.filter((o) => o.userData.woods);
      woods.forEach((o) => (o.visible = false));
      const b = draw();
      was.add(trees.group);
      woods.forEach((o) => (o.visible = true));
      let n = 0, lit = 0;
      for (let k = 0; k < a.length; k += 4) { if (Math.abs(a[k + 1] - b[k + 1]) > 16) n++; if (a[k + 1] > 8) lit++; }
      return { trees: n / (W * H), lit: lit / (W * H) };
    },
    cost(n) {
      const t = [];
      for (let i = 0; i < n; i++) {
        const t0 = performance.now();
        renderer.setRenderTarget(big);
        renderer.render(scene, g.camera);
        renderer.readRenderTargetPixels(big, 0, 0, 1, 1, one);
        if (i >= 10) t.push(performance.now() - t0);
      }
      renderer.setRenderTarget(null);
      return t.sort((a, b) => a - b)[t.length >> 1];
    },
  };
}
/** Put the car somewhere on the map and let everything round it be built. */
const place = async (page, at) => {
  const [link, s, dir = 1] = typeof at === 'string' && at.includes(':') ? at.split(':').map(Number) : PLACES[at];
  const e = await page.evaluate(async ({ link, s, dir }) => {
    const g = window.__game;
    g.free(null);
    if (link == null) link = g.sim.net.highLand().edges && [...Array(89).keys()].find((i) => g.sim.net.highLand().edge(i).mapped.link.pass);
    const E = g.sim.net.highLand().edge(link);
    if (!s) { let m = -1e9; for (let q = 0; q < E.L; q += 10) if (E.line.yAt(q) > m) { m = E.line.yAt(q); s = q; } s -= 150 * dir; }
    // (from the end you come from: placeOnNroad counts from the way it drives)
    g.nroad({ link, s: dir > 0 ? s : E.L - s, dir });
    const p = g.player;
    p.cc.set = 70;
    const tick = () => new Promise((f) => requestAnimationFrame(f));
    for (let i = 0; i < 90; i++) await tick();
    return { link, s: Math.round(p.s), y: +p.y.toFixed(1), grade: +(E.line.gradeAt(p.s) * 100).toFixed(1) };
  }, { link, s, dir });
  return e;
};
const still = async (page) => {
  await page.keyboard.press('Escape');
  if (!page.bare) await page.addStyleTag({ content: 'body > *:not(:has(canvas)):not(canvas) { visibility: hidden !important; }' });
  page.bare = true;
  await frames(page);
};
const go = async (page) => { await page.evaluate(() => document.getElementById('btnresume').onclick()); await frames(page); };
const sky = async (page, name) => {
  await page.evaluate((m, r) => window.__game.sky(m, r), name.replace('rain-', ''), name.startsWith('rain-'));
  await frames(page, 4);
};
const look = (page, view) => page.evaluate((view) => {
  const g = window.__game, p = g.player, turn = { left: 1.2, right: -1.2, back: Math.PI, wide: 0, above: 0 }[view];
  if (turn == null) { g.free(null); g.setView(view); return; }
  const up = view === 'above' ? 60 : 2.4;
  g.free(p.x, p.y + up, p.z, p.yaw + turn, view === 'above' ? -0.2 : -0.02);
}, view);

try {
  let url;
  if (flags.dist) url = await serve(flags.dist);
  else {
    await build({ logLevel: 'error', build: { outDir: join(temp, 'dist') } });
    url = await serve(join(temp, 'dist'));
  }
  browser = await puppeteer.launch({
    executablePath: browserPath(), headless: 'new',
    args: ['--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--window-size=1280,720'],
    defaultViewport: { width: 1280, height: 720 },
  });
  if (flags.walk) await walk(url, Number(flags.walk) || 200);
  else if (flags.budget) await budget(url);
  else if (flags.cost) await cost(url, await serve(flags.cost));
  else if (flags.pops) await pops(url);
  else await stills(url);
} finally {
  if (browser) await browser.close();
  for (const s of servers) await new Promise((r) => s.httpServer.close(r));
  rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
process.exit(failed ? 1 : 0);

function done(page, what) {
  if (page.errors.length) console.log(what, [...new Set(page.errors)].slice(0, 5).join('\n  '));
  failed += page.errors.length ? 1 : 0;
  return page.browserContext().close();
}

/**
 * D2: is there a hole in the land? At many places the eye looks four ways with the sky and the haze gone and a loud
 * colour behind it all. From the highest top the land's far end lies 1.25 degrees under the horizon: below that, any of
 * the colour is a gap.
 */
async function walk(url, n) {
  mkdirSync(out, { recursive: true });
  const pages = await Promise.all([0, 1].map(() => open(url, 4)));
  const found = [];
  await Promise.all(pages.map(async (page, half) => {
    await place(page, 'valley');
    await still(page);
    await sky(page, 'day');
    for (const i of spots(n, half, 2)) {
      const got = await page.evaluate(async (i) => {
        const g = window.__game, map = g.sim.net.highLand(), E = map.edge((i * 37) % 89), s = 250 + ((i * 0.618) % 1) * (E.L - 500), dir = i % 2 ? 1 : -1;
        g.nroad({ link: (i * 37) % 89, s: dir > 0 ? s : E.L - s, dir });
        const tick = () => new Promise((f) => requestAnimationFrame(f));
        for (let k = 0; k < 10; k++) await tick();
        const p = g.player, out = [];
        for (let v = 0; v < 4; v++) {
          g.free(p.x, p.y + (v % 2 ? 1.3 : 14), p.z, p.yaw + (v * Math.PI) / 2, -0.12);
          for (let k = 0; k < 2; k++) await tick();
          const gap = window.__m.gaps(-0.12);
          if (gap.n > 3) out.push({ v, ...gap });
        }
        g.free(null);
        return { link: (i * 37) % 89, s: Math.round(s), out };
      }, i);
      if (got.out.length) {
        found.push(got);
        if (found.length <= 6) {
          await page.evaluate(({ v }) => { const g = window.__game, p = g.player; g.free(p.x, p.y + (v % 2 ? 1.3 : 14), p.z, p.yaw + (v * Math.PI) / 2, -0.12); }, got.out[0]);
          await frames(page);
          await page.screenshot({ path: `${out}/gap-${got.link}-${got.s}.png` });
        }
      }
    }
    await done(page, 'walk');
  }));
  if (found.length) failed++;
  console.log(`${found.length ? 'FAIL' : 'PASS'} D2 no gap in the land: ${n} places, 4 ways each${found.length ? `; at ${found.slice(0, 12).map((f) => `link ${f.link} ${f.s} m (${f.out.map((o) => `way ${o.v}: ${o.n} px at ${o.x},${o.y}`).join('; ')})`).join('\n  ')}` : ''}`);
}

/** D2: over a top at 80, a picture every 0.4 s: does anything appear or go all at once? Two pictures `gap` apart share all but the drive. */
async function pops(url) {
  mkdirSync(out, { recursive: true });
  const page = await open(url, 4);
  await place(page, flags.at || 'top');
  await still(page);
  await sky(page, 'day');
  // each step of 9 m is drawn twice from the very same place: before all that is built for it, and after
  const got = await page.evaluate(async (steps) => {
    const g = window.__game, tick = () => new Promise((f) => requestAnimationFrame(f)), list = [];
    const link = g.sim.net.at.mapped.link.id, s0 = g.player.s;
    g.cars(false);
    for (let i = 0; i < steps; i++) {
      const s = s0 + i * 9, p = g.player;
      g.free(p.x, p.y + 1.3, p.z, p.yaw, -0.02);
      for (let k = 0; k < 3; k++) await tick();
      list.push({ s: Math.round(s), part: window.__m.step(link, s, 9) });
    }
    return { list, sees: window.__m.sees() };
  }, 130);
  const worst = got.list.sort((a, b) => b.part - a.part).slice(0, 5), ok = worst[0].part < 0.004 && got.sees.trees > 0.004;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} D2 nothing pops: over 1.2 km the most that changed in one step, drawn from the same place, is ${(worst[0].part * 100).toFixed(3)}% of the picture (at most 0.4%); (without its trees ${(got.sees.trees * 100).toFixed(1)}% changes, ${(got.sees.lit * 100).toFixed(0)}% is lit) the worst five ${worst.map((w) => `${(w.part * 100).toFixed(3)}% at ${w.s} m`).join(', ')}`);
  await done(page, 'pops');
}

/** D3: the most calls and triangles a frame, over five tops. */
async function budget(url) {
  const page = await open(url, 25), rows = [];
  for (const [link, s] of TOPS) {
    await place(page, `${link}:${s}`);
    rows.push({ link, ...await page.evaluate(async () => {
      const g = window.__game, o = { calls: 0, tris: 0 }, tick = () => new Promise((f) => requestAnimationFrame(f));
      const { info } = g.renderer;
      info.autoReset = false;
      info.reset();
      for (let i = 0; i < 420; i++) { await tick(); o.calls = Math.max(o.calls, info.render.calls); o.tris = Math.max(o.tris, info.render.triangles); info.reset(); }
      info.autoReset = true;
      return o;
    }) });
  }
  const calls = Math.max(...rows.map((r) => r.calls)), tris = Math.max(...rows.map((r) => r.tris)), ok = calls <= 750 && tris <= 1.3e6;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} D3 over the tops: at most ${calls} calls (750) and ${(tris / 1e6).toFixed(2)} million triangles (1.3); ${rows.map((r) => `link ${r.link}: ${r.calls}, ${(r.tris / 1e6).toFixed(2)}`).join('; ')}`);
  await done(page, 'budget');
}

/** D3: a frame's own time at the tops against another build, in turns, each frame waited for. */
async function cost(url, other) {
  const pages = [], ms = [[], []];
  for (const u of [url, other]) pages.push(await open(u, 14));
  for (const page of pages) await place(page, 'top');
  for (let round = 0; round < 6; round++) for (const [k, page] of pages.entries()) {
    await page.bringToFront();
    if (round % 2 === 0) await place(page, `${TOPS[round / 2 + 1].join(':')}`);
    ms[k].push(await page.evaluate(() => window.__m.cost(60)));
  }
  const mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1], d = mid(ms[0]) - mid(ms[1]), ok = d <= 2;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} D3 a frame on the tops: ${mid(ms[0]).toFixed(1)} ms, the other build ${mid(ms[1]).toFixed(1)}: ${d.toFixed(1)} more (at most 2)   [${ms.map((l) => l.map((v) => v.toFixed(1)).join(' ')).join(' | ')}]`);
  for (const page of pages) await done(page, 'cost');
}

async function stills(url) {
  mkdirSync(out, { recursive: true });
  const page = await open(url);
  for (const at of list(flags.at, Object.keys(PLACES))) {
    const e = await place(page, at);
    if (flags.braking) await page.evaluate(() => {
      const g = window.__game, p = g.player, me = p.dir * p.s;
      const c = g.sim.traffic.vehicles.filter((v) => v.type === 'car' && v.u > me).sort((a, b) => a.u - b.u)[0];
      if (c) Object.assign(c, { u: me + 60 + c.len, v: p.v - 1, brake: true, acc: -4 });
      return c ? null : 'no car ahead to brake';
    }).then((no) => no && page.errors.push(no));
    if (flags.braking) await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    await still(page);
    for (const name of SKIES) {
      await sky(page, name);
      for (const view of VIEWS) {
        await look(page, view);
        await frames(page, 4);
        await page.screenshot({ path: `${out}/${at.replaceAll(':', '_')}-${name}-${view}.png` });
      }
      await look(page, 'cockpit');
    }
    if (flags.eval) console.log(JSON.stringify(await page.evaluate(flags.eval)));
    const info = await page.evaluate(() => { const g = window.__game; return { trees: g.scenery.trees.stats() }; });
    console.log(at, JSON.stringify({ ...e, ...info }));
    await go(page);
  }
  await done(page, 'stills');
}
