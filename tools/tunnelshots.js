// F-48: stills of the tunnel to the future, and the frames of one drive through it.
// Usage: node tools/tunnelshots.js [out=shots/tunnel] [--only=<part of a name>] [--light=day|dusk-rain|night|...] [--density=14] [--drive]
//   the stills: on the way in, in the tube, before and after the opening, the hill in the mirror, and the same going home;
//   each with a car 25 m ahead that brakes, so its lamps can be judged against the light
//   --view=chase|bonnet  from another place than the seat;  --at=<metres>,... your own places (in the far land from there)
//   --turn=<px>  your head turned, as dragged with the mouse: left below 0 (150 px is about 35 degrees)
//   --seed=<n>  another road;  --world=promised  that one at home;  --set='{"lanes":2}'  any other setting
//   --drive  no stills: drive through both tunnels at 100 and report the frames, draw calls and triangles
//   --carry  no stills either: your own hour and weather through both tunnels, and N and the menu's rain in
//            the far land, asserted (F-48 far skies, build A);  --light=day,grey,dusk,night,dusk-rain,day-rain
//   --pass[=later]  no stills either: come out of the hill at 100 and take the airliner every 2 s (later: as on a trip after the first);
//            --from=<s> --every=<s> --shots=<n> other moments;  --look=up|back  with your head up, or over your shoulder
// Builds the working tree in a temp folder first. Needs Edge or Chrome.
import puppeteer from 'puppeteer-core';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';
import { browserPath } from './lib/browser.js';
import { TUNNEL as T } from '../src/tunnel.js';

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const out = args.find((a) => !a.startsWith('--')) ?? 'shots/tunnel';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true });
// [name, where, where you came from]
const SHOTS = [
  ['01-dyke-900', T.a - 900], ['02-dyke-200', T.a - 200], ['03-dyke-60', T.a - 60], ['04-in-40', T.a + 40], ['05-mid', T.a + 200], ['06-rings', T.b - 180],
  ['07-end-150', T.b - 150], ['08-end-60', T.b - 60], ['09-end-10', T.b - 10], ['10-out-50', T.b + 50, T.b - 1], ['11-out-500', T.b + 500, T.b - 1],
  ['12-far', T.b + 2500, T.b - 1], ['13-hill-900', T.c - 900, T.b - 1], ['14-hill-200', T.c - 200, T.b - 1], ['15-back-mid', T.c + 250, T.b - 1],
  ['16-home-150', T.d - 150, T.b - 1], ['17-home-60', T.d - 60, T.b - 1], ['18-home-10', T.d - 10, T.b - 1], ['19-home-out-50', T.d + 50, T.d - 1], ['20-home-out-500', T.d + 500, T.d - 1],
].filter(([n]) => !flags.only || String(flags.only).split(',').some((o) => n.includes(o)));
if (flags.at) SHOTS.splice(0, 99, ...String(flags.at).split(',').map((s) => [`at-${s}`, +s, +s > T.b && +s < T.d ? T.b - 1 : null]));
const LIGHTS = String(flags.light || (flags.carry ? 'day,grey,dusk,night,dusk-rain,day-rain' : 'day,dusk-rain,night')).split(',');

const temp = mkdtempSync(join(tmpdir(), 'flow-tunnel-'));
let server, browser, failed = 0;
try {
  await build({ logLevel: 'error', build: { outDir: join(temp, 'dist') } });
  server = await preview({ logLevel: 'error', build: { outDir: join(temp, 'dist') }, preview: { port: 4811, strictPort: false, host: '127.0.0.1' } });
  const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
  browser = await puppeteer.launch({
    executablePath: browserPath(), headless: 'new',
    args: ['--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--window-size=1280,720'],
    defaultViewport: { width: 1280, height: 720 },
  });
  for (const light of LIGHTS) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push('error: ' + m.text()));
    const cfg = { seed: +(flags.seed || 7), overlay: 'off', laneMap: 0, trafficDensity: +(flags.density || (flags.drive ? 25 : 14)), timeOfDay: light.split('-')[0], rain: light.includes('rain'), ...(flags.pass && { adaptiveCruise: true }), ...(flags.world && { world: flags.world }), ...(flags.set && JSON.parse(flags.set)) };
    await page.evaluateOnNewDocument((c) => localStorage.setItem('snelweg.settings.v1', JSON.stringify(c)), cfg);
    await page.goto(`${url}?dev&tunnel=${flags.drive === 'back' ? 'back' : 1}`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.__game, { timeout: 60000 });
    await sleep(2500);
    await page.waitForFunction(() => window.__game?.ready, { timeout: 60000 });
    await page.mouse.click(640, 360);
    await sleep(500);
    if (flags.drive) await drive(page, light);
    if (flags.carry) failed += (await carry(page, light)) ? 1 : 0;
    if (flags.view || flags.pass) await page.evaluate((v) => window.__game.setView(v), flags.view || 'cockpit');
    if (flags.pass) await pass(page, light);
    if (!flags.drive && !flags.carry && !flags.pass) for (const [name, s, from] of SHOTS) {
      await page.evaluate((x, from, T) => {
        const g = window.__game;
        // (the look is that of the land you last came out in)
        g.tunnelView.lastS = null;
        g.teleport(from == null ? T.a - 300 : from < T.c ? T.b + 1 : T.c - 300);
        return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => {
          if (from != null && from > T.c) { g.tunnelView.lastS = null; g.teleport(T.d + 1); requestAnimationFrame(() => { g.teleport(x); r(); }); } else { g.teleport(x); r(); }
        })));
      }, s, from ?? null, T);
      // hold the picture: nobody moves, one car ahead brakes in your lane and one beside it signals
      await page.evaluate(() => {
        const g = window.__game, p = g.player, t = g.traffic;
        t.step = () => {}; g.oncoming.step = () => {};
        const keep = t.vehicles.filter((v) => v.lane >= 0 && v.u > p.u + 60);
        const cars = t.vehicles.filter((v) => v.type === 'car' && v.lane >= 0);
        for (const v of t.vehicles) if (!keep.includes(v) && Math.abs(v.u - p.u) < 60) v.u = p.u - 400 - Math.random() * 50;
        const [a, b] = cars;
        if (a) Object.assign(a, { u: p.u + 25, lane: p.lane, latLocal: p.latLocal, brake: true, v: 0 });
        if (b) Object.assign(b, { u: p.u + 52, latLocal: p.latLocal + 3.5, indicator: -1, brake: false, v: 0 });
        p.v = 0; p.cc.on = false;
      });
      if (flags.turn) { await page.mouse.move(640, 300); await page.mouse.down({ button: 'right' }); await page.mouse.move(640 + +flags.turn, 300, { steps: 5 }); }
      await sleep(900);
      await page.screenshot({ path: `${out}/${light}-${name}.png` });
      const info = await page.evaluate(() => { const v = window.__game.tunnelView; return { white: +v.white.toFixed(2), inside: +v.inside.toFixed(2), far: v.far }; });
      console.log(light.padEnd(10), name.padEnd(16), JSON.stringify(info));
    }
    if (errors.length) console.log(light, errors.slice(0, 6).join('\n  '));
    failed += errors.length ? 1 : 0;
    await ctx.close();
  }
  if (flags.carry) failed += await carryStart(browser, url);
} finally {
  if (browser) await browser.close();
  if (server) await new Promise((r) => server.httpServer.close(r));
  rmSync(temp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);

/** Out of the hill at 100: a still every 2 s from the airliner's start, and how high over the horizon it stands. */
async function pass(page, light) {
  await page.evaluate((s, later) => {
    const g = window.__game;
    g.teleport(s);
    g.player.placeInLane(1, 100);
    if (later) { g.airliner.always = false; localStorage.setItem('flow.airliner', '1'); Math.random = () => 0.1; }
  }, T.b - 60, flags.pass === 'later');
  await page.waitForFunction(() => window.__game.airliner.flight, { timeout: 20000 });
  if (flags.look === 'back') await page.keyboard.down('KeyB');
  if (flags.look === 'up') { await page.mouse.move(640, 360); await page.mouse.down({ button: 'right' }); await page.mouse.move(640, 100, { steps: 5 }); }
  const every = +(flags.every || 2), from = +(flags.from || 0.2);
  for (let i = 0; i < +(flags.shots || 14); i++) {
    await page.waitForFunction((t) => !window.__game.airliner.flight || window.__game.airliner.t >= t, { polling: 'raf', timeout: 30000 }, from + i * every);
    const info = await page.evaluate(() => {
      const g = window.__game, a = g.airliner, p = a.group.position, d = Math.hypot(p.x - g.player.x, p.z - g.player.z), i = g.renderer.info.render;
      return { t: +a.t.toFixed(1), t2: +a.flight?.t2.toFixed(1), out: Math.round(g.player.s - 7600), away: Math.round(d), high: Math.round(p.y), angle: Math.round((Math.atan2(p.y, d) * 180) / Math.PI), kmh: Math.round(g.player.v * 3.6), calls: i.calls };
    });
    await hold(page, true);
    await page.screenshot({ path: `${out}/${light}-pass-${String(Math.round((from + i * every) * 10)).padStart(3, '0')}.png` });
    await hold(page, false);
    console.log(light, JSON.stringify(info));
  }
}

/** Nothing moves while the picture is taken. */
function hold(page, on) {
  return page.evaluate((on) => {
  const g = window.__game, a = g.airliner, p = g.player, still = (o) => { o.step = on ? () => {} : Object.getPrototypeOf(o).step; };
  still(g.traffic);
  still(g.oncoming);
  if (on) window.__held = { v: p.v, set: p.cc.set };
  a.update = on ? (dt, ...more) => Object.getPrototypeOf(a).update.call(a, 0, ...more) : Object.getPrototypeOf(a).update;
  if (on) { p.v = 0; p.cc.on = false; } else { p.v = window.__held.v; p.cc.on = true; p.cc.set = window.__held.set; }
  return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, on);
}

/** A6: "Start in the far land" with dusk and rain saved: `?tunnel=far`, and the menu's button, both from the first frame. */
async function carryStart(browser, url) {
  const saved = { seed: 7, overlay: 'off', timeOfDay: 'dusk', rain: true };
  const ctx = await browser.createBrowserContext();
  let bad = 0;
  try {
    const check = async (name, go) => {
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      await page.evaluateOnNewDocument((c) => localStorage.setItem('snelweg.settings.v1', JSON.stringify(c)), saved);
      // (what the light was right after the first frame was drawn)
      await page.evaluateOnNewDocument(() => {
        const raf = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = (cb) => raf((t) => {
          cb(t);
          const g = window.__game;
          if (!window.__first && g && g.renderer && g.renderer.info.render.frame > 0)
            window.__first = { far: g.tunnelView?.far, mode: g.env?.mode, rain: g.env?.rain, simRain: g.sim.rain, s: Math.round(g.player.s) };
        });
      });
      await go(page);
      await page.waitForFunction(() => window.__first, { timeout: 60000 });
      const s = await page.evaluate(() => window.__first);
      const pass = s.far === true && s.mode === 'dusk' && s.rain === true && s.simRain === true && !errors.length;
      if (!pass) bad++;
      console.log('start'.padEnd(10), name.padEnd(20), pass ? 'ok' : 'FAILED', JSON.stringify({ ...s, errors }));
      await page.close();
    };
    // the URL: there from the first frame the game has drawn
    await check('A6 ?tunnel=far', async (page) => {
      await page.goto(`${url}?dev&tunnel=far`, { waitUntil: 'load', timeout: 60000 });
    });
    // the menu's button, out of an ordinary drive at home: it leaves the note and reloads
    await check('A6 menu far land', async (page) => {
      await page.goto(`${url}?dev`, { waitUntil: 'load', timeout: 60000 });
      await page.waitForFunction(() => window.__game?.ready, { timeout: 60000 });
      await page.mouse.click(640, 360);
      await frames(page, 2);
      await page.keyboard.press('Escape');
      await frames(page, 2);
      const shown = await page.evaluate(() => !document.getElementById('btnfar').classList.contains('hidden'));
      if (!shown) throw new Error('btnfar is hidden');
      await Promise.all([page.waitForNavigation({ waitUntil: 'load', timeout: 60000 }), page.click('#btnfar')]);
    });
  } finally {
    await ctx.close();
  }
  return bad;
}

/** Q-89 (F-48 far skies, build A): your own hour and weather come through both tunnels, and N and the menu's
 *  rain work in the far land. Asserts A1 to A3 of the plan; true when something failed. */
async function carry(page, light) {
  const hour = light.split('-')[0], rain = light.includes('rain');
  const NEXT = { day: 'grey', grey: 'dusk', dusk: 'night', night: 'day' };
  let bad = 0;
  const say = (name, pass, info) => {
    if (!pass) bad++;
    console.log(light.padEnd(10), name.padEnd(20), pass ? 'ok' : 'FAILED', JSON.stringify(info));
  };
  // A1: out of the first tube in the hour and weather you set, and so all the way past the portal
  const a = await carryRun(page, T.b - 150, T.b + 250, { mode: hour, rain, past: T.b });
  say('A1 far land', a.far && a.mode === hour && a.rain === rain && a.simRain === rain && a.world === 'promised' && !a.wrong.length, a);
  // A2: N in the far land, then the menu's rain, both at once
  const next = NEXT[hour], wet = !rain;
  await page.keyboard.press('KeyN');
  await frames(page, 2);
  const n = await page.evaluate(() => { const g = window.__game; return { mode: g.env.mode, rain: g.env.rain, simRain: g.sim.rain, far: g.tunnelView.far }; });
  say('A2 N there', n.mode === next && n.rain === rain && n.simRain === rain && n.far, n);
  await page.evaluate((on) => {
    const row = [...document.querySelectorAll('#menuitems .mrow')].find((r) => r.querySelector('span')?.textContent === 'Rain');
    const box = row?.querySelector('input');
    if (box && box.checked !== on) box.click();
  }, wet);
  await frames(page, 2);
  const w = await page.evaluate(() => { const g = window.__game; return { mode: g.env.mode, rain: g.env.rain, simRain: g.sim.rain, far: g.tunnelView.far }; });
  say('A2 menu rain', w.mode === next && w.rain === wet && w.simRain === wet && w.far, w);
  // A3: home through the second tube, and it is still the hour and weather you last chose
  const b = await carryRun(page, T.c - 150, T.d + 250, { mode: next, rain: wet, past: -1e9 });
  say('A3 there and back', !b.far && b.mode === next && b.rain === wet && b.simRain === wet && b.world === 'now' && !b.wrong.length, b);
  return bad > 0;
}

/** Drive at 100 from `from` to `to`; `want` says what the light must be past `past` on the way. */
async function carryRun(page, from, to, want) {
  return page.evaluate(async (from, to, want) => {
    const g = window.__game, p = g.player;
    if (Math.abs(p.s - from) > 400) g.teleport(from);
    p.placeInLane(1, 100);
    const wrong = [];
    const look = () => {
      const { mode, rain } = g.env, simRain = g.sim.rain;
      if (p.s > want.past && (mode !== want.mode || rain !== want.rain || simRain !== want.rain) && wrong.length < 5) wrong.push({ s: Math.round(p.s), mode, rain, simRain });
    };
    await new Promise((done) => {
      let n = 0;
      const tick = () => {
        look();
        if (p.s < to && n++ < 9000) requestAnimationFrame(tick);
        else done();
      };
      requestAnimationFrame(tick);
    });
    const { mode, rain, world } = g.env;
    return { s: Math.round(p.s), far: g.tunnelView.far, mode, rain, world, simRain: g.sim.rain, wrong };
  }, from, to, want);
}

/** Wait some drawn frames. */
function frames(page, n) {
  return page.evaluate((n) => new Promise((r) => {
    const step = () => (--n <= 0 ? r() : requestAnimationFrame(step));
    requestAnimationFrame(step);
  }), n);
}

/** Both tunnels at 100, the far land skipped: the longest frames and where, the most calls and triangles. */
async function drive(page, light) {
  for (const [name, from, to] of [['tunnel 1', T.a - 150, T.b + 250], ['tunnel 2', T.c - 150, T.d + 250]].slice(flags.drive === 'back' ? 1 : 0)) {
    const r = await page.evaluate(async (from, to) => {
      const g = window.__game, p = g.player, info = g.renderer.info;
      if (Math.abs(p.s - from) > 400) g.teleport(from);
      p.placeInLane(1, 100);
      info.autoReset = false;
      let last = performance.now(), top = { calls: 0, tris: 0 };
      const slow = [], all = [], made = [];
      let known = new Set(info.programs.map((q) => q.cacheKey));
      const white = [];
      await new Promise((done) => {
        const tick = () => {
          const now = performance.now(), ms = now - last;
          last = now;
          if (p.s > from + 40) {
            all.push(ms);
            // (a shader made on the way is a hitch: which, and where)
            for (const q of info.programs) if (!known.has(q.cacheKey)) {
              known.add(q.cacheKey);
              made.push(`${Math.round(p.s)} ${q.type || q.name}`);
            }
            if (ms > 40) slow.push([Math.round(ms), Math.round(p.s)]);
            if (info.render.calls > top.calls) top = { ...top, calls: info.render.calls, callsAt: Math.round(p.s) };
            if (info.render.triangles > top.tris) top = { ...top, tris: info.render.triangles, trisAt: Math.round(p.s) };
            white.push([+p.s.toFixed(1), +g.tunnelView.white.toFixed(3)]);
          }
          info.reset();
          if (p.s < to && all.length < 9000) requestAnimationFrame(tick);
          else done();
        };
        requestAnimationFrame(tick);
      });
      info.autoReset = true;
      let ups = 0, was = 0;
      for (const [, w] of white) { if (w > 0.02 && was <= 0.02) ups++; was = w; }
      slow.sort((a, b) => b[0] - a[0]);
      all.sort((a, b) => a - b);
      return { frames: all.length, median: +all[all.length >> 1].toFixed(1), slow: slow.slice(0, 8), made, top, ups, limit: document.body.innerText.match(/\b(100|130)\b/)?.[0], kmh: Math.round(p.v * 3.6) };
    }, from, to);
    console.log(light, name, JSON.stringify(r));
  }
}
