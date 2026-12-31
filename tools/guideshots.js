// F-89 builds C to E: stills of the guideway and the checks C1 to C6, D6 and E1 to E5.
// Usage: node tools/guideshots.js [out=shots/guides] [--no-checks] [--only=<part of a name>]
//  C1 the ride bar, states a to h, at 1280 and 390 px wide: nothing cut off;
//  C2 stills from 20 m up: gatehouse, nose, join, over a road, lay-by;
//  C3 you sit on it: wheels on the deck within 3 cm, also in a bank and over a rise;
//  C4 a shift cannot be seen: two stills of one frame, at most 1% of pixels differ by more than 8;
//  C5 budget: draw calls and triangles, flat memory after 3 and 30 minutes, no frame over 100 ms;
//  C6 F9: the ride goes on, nothing falls away.
//  D6 (F-89 build D): the draw calls the chain cars add while riding in a chain (at most 20).
//  E1 (build E) stills by day and at dusk: the gatehouse from 150, 40 and 10 m, its other sides, the track,
//     the portal at a node, a join, the hill, every kind of sight, the airliner;
//  E2 the hill seen from the track is the one on the N-road; E3 nothing stands in the way on the track;
//  E4 the gaze, printed at 10 Hz (all of them with --gaze); E5 budget with everything of build E in view.
// Builds the working tree in a temp folder first. Needs Edge or Chrome.
import puppeteer from 'puppeteer-core';
import { mkdirSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { build, preview } from 'vite';
import { browserPath } from './lib/browser.js';

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const out = args.find((a) => !a.startsWith('--')) ?? 'shots/guides';
const only = flags.only ? String(flags.only).split(',') : null;
const want = (name) => !only || only.some((o) => name.includes(o));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true });

let failed = 0;
const check = (ok, what) => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};

// states a to h, as the mockup draws them (F-89-guideway.html, section 1)
const STATES = {
  a: { state: 'a', frac: 0.6, num: '', title: 'System takes over', sub: 'Let go of the wheel', ways: [] },
  b: { state: 'b', frac: 0.35, num: '', title: 'Way off to Moerwijk', sub: 'N214 · 2.1 km', ways: [{ label: 'Stay on', on: true }, { label: 'Off ▶', on: false }] },
  c: { state: 'c', frac: 0.35, num: '', title: 'Way off to Moerwijk', sub: 'N214 · 1.6 km', ways: [{ label: 'Stay on', on: false }, { label: 'Off ▶', on: true }] },
  hill: { state: 'b', frac: 0.35, num: '', title: 'Way off to Terrassenheuvel Achterdijk', sub: '2.1 km · 4 cars', ways: [{ label: 'Stay on', on: true }, { label: 'Off ▶', on: false }] },
  d: { state: 'd', frac: 0.8, num: '', title: 'Track splits', sub: '0.9 km', ways: [{ label: '◀ Zandkamp', on: true }, { label: 'Vlietzicht ▶', on: false }] },
  e: { state: 'e', frac: 1, num: '', title: 'Going off', sub: 'Moerwijk · N214', ways: [] },
  f: { state: 'f', yours: true, frac: 0.7, num: '7', title: 'Manual control in 7', sub: 'Hands on the wheel', ways: [] },
  g: { state: 'g', yours: true, frac: 0, num: '', title: 'You drive', sub: '80 km/h', ways: [] },
  h: { state: 'h', yours: true, frac: 1, num: '', title: 'Parking in the lay-by', sub: 'Touch the wheel or a pedal to drive', ways: [] },
};

// ---------------------------------------------------------------- PNG compare (no dependencies)
function decodePng(buf) {
  let pos = 8, w = 0, h = 0, ct = 0, depth = 0, interlace = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; ct = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (depth !== 8 || interlace !== 0) throw new Error(`png not supported: depth ${depth}, interlace ${interlace}`);
  const ch = ct === 6 ? 4 : ct === 2 ? 3 : ct === 0 ? 1 : ct === 4 ? 2 : 0;
  if (!ch) throw new Error(`png color type ${ct} not supported`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  const px = Buffer.alloc(h * stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[p++];
    const row = raw.subarray(p, p + stride);
    p += stride;
    const o = y * stride, prev = y ? o - stride : -1;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[o + x - ch] : 0;
      const b = prev >= 0 ? px[prev + x] : 0;
      const c = prev >= 0 && x >= ch ? px[prev + x - ch] : 0;
      let v = row[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (f !== 0) throw new Error(`png filter ${f}`);
      px[o + x] = v & 255;
    }
  }
  return { w, h, ch, px };
}

function diffRatio(a, b) {
  if (a.w !== b.w || a.h !== b.h) throw new Error('sizes differ');
  let bad = 0;
  const n = a.w * a.h;
  for (let i = 0; i < n; i++) {
    const ia = i * a.ch, ib = i * b.ch;
    let d = 0;
    for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(a.px[ia + k] - b.px[ib + k]));
    if (d > 8) bad++;
  }
  return bad / n;
}

function meanLum(img) {
  let sum = 0;
  const n = img.w * img.h;
  for (let i = 0; i < n; i++) {
    const o = i * img.ch;
    sum += 0.2126 * img.px[o] + 0.7152 * img.px[o + 1] + 0.0722 * img.px[o + 2];
  }
  return sum / n;
}

// ---------------------------------------------------------------- the browser
const temp = mkdtempSync(join(tmpdir(), 'flow-guides-'));
let server, browser;

async function openGame() {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + (e.stack ? ' @ ' + e.stack.split(String.fromCharCode(10)).slice(0, 3).join(' | ') : '')));
  page.on('console', (m) => m.type() === 'error' && errors.push('error: ' + m.text()));
  const cfg = { seed: 7, overlay: 'off', laneMap: 0, trafficDensity: 14, timeOfDay: 'day' };
  await page.evaluateOnNewDocument((c) => localStorage.setItem('snelweg.settings.v1', JSON.stringify(c)), cfg);
  await page.goto(`${url}?dev&guide=1`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__game, { timeout: 60000 });
  await sleep(2200);
  await page.waitForFunction(() => window.__game?.ready, { timeout: 60000 });
  await page.mouse.click(640, 360);
  await sleep(400);
  page.errors = errors;
  return page;
}

/** Step the ride (without rendering) until cond(sim) is true inside the page. */
async function rideTo(page, cond, maxSteps = 40000) {
  return page.evaluate((condSrc, maxSteps) => {
    const g = window.__game;
    const cond = new Function('g', 'sim', 'p', 'r', `return (${condSrc});`);
    for (let i = 0; i < maxSteps; i++) {
      const r = g.sim.net.ride, p = g.player;
      if (cond(g, g.sim, p, r)) return { ok: true, i };
      g.fastRide(1 / 30, 1 / 30);
    }
    return { ok: false, i: maxSteps };
  }, cond, maxSteps);
}

async function frames(page, n = 2) {
  await page.evaluate((n) => new Promise((res) => {
    let k = 0;
    const tick = () => (++k >= n ? res() : requestAnimationFrame(tick));
    requestAnimationFrame(tick);
  }), n);
}

const parkFree = (page, x, y, z, h = 0, pitch = -Math.PI / 2) => page.evaluate((x, y, z, h, pitch) => window.__game.free(x, y, z, h, pitch), x, y, z, h, pitch);

let url;
try {
  await build({ logLevel: 'error', build: { outDir: join(temp, 'dist') } });
  server = await preview({ logLevel: 'error', build: { outDir: join(temp, 'dist') }, preview: { port: +(flags.port || 4819), host: '127.0.0.1' } });
  url = `http://127.0.0.1:${server.httpServer.address().port}/`;
  browser = await puppeteer.launch({
    executablePath: browserPath(), headless: 'new',
    args: ['--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--window-size=1280,720'],
    defaultViewport: { width: 1280, height: 720 },
  });

  // ================================================================ C1: the screen is as drawn
  if (want('C1')) {
    console.log('C1 the screen is as drawn (states a to h, 1280 and 390 px)');
    const page = await openGame();
    mkdirSync(join(out, 'c1'), { recursive: true });
    for (const width of [1280, 390]) {
      await page.setViewport({ width, height: width === 1280 ? 720 : 844 });
      await frames(page, 2);
      for (const [name, st] of Object.entries(STATES)) {
        const m = await page.evaluate((st) => {
          window.__game.holdRide(st);
          return new Promise((res) => requestAnimationFrame(() => {
            const el = document.getElementById('ride');
            const box = el.getBoundingClientRect();
            const bad = [];
            for (const c of el.querySelectorAll('svg, b, small, .way')) {
              if (getComputedStyle(c).display === 'none') continue;
              const r = c.getBoundingClientRect();
              if (r.width === 0 && c.tagName === 'SPAN') continue;
              if (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1) bad.push(c.id || c.className || c.tagName);
            }
            res({
              box: { l: box.left, t: box.top, r: box.right, b: box.bottom },
              vw: innerWidth, vh: innerHeight,
              overflowX: el.scrollWidth - el.clientWidth, overflowY: el.scrollHeight - el.clientHeight,
              bad, hidden: el.classList.contains('hidden'),
              ways: [...el.querySelectorAll('.way')].filter((w) => getComputedStyle(w).display !== 'none').map((w) => w.textContent),
              text: el.innerText.replace(/\s+/g, ' ').trim(),
            });
          }));
        }, st);
        const ok = !m.hidden && m.box.l >= -0.5 && m.box.t >= -0.5 && m.box.r <= m.vw + 0.5 && m.box.b <= m.vh + 0.5 && m.overflowX <= 1 && m.overflowY <= 1 && m.bad.length === 0;
        const el = await page.$('#ride');
        const rect = await el.boundingBox();
        await page.screenshot({ path: join(out, 'c1', `${name}-${width}.png`), clip: { x: Math.max(0, rect.x - 8), y: Math.max(0, rect.y - 8), width: Math.min(width, rect.width + 16), height: rect.height + 16 } });
        check(ok, `C1 ${name} at ${width}px: "${m.text}"${m.bad.length ? ' clipped: ' + m.bad.join(',') : ''}${m.overflowX > 1 || m.overflowY > 1 ? ` overflow ${m.overflowX}/${m.overflowY}` : ''}`);
      }
    }
    await page.setViewport({ width: 1280, height: 720 });
    await frames(page, 2);
    await page.evaluate(() => window.__game.releaseRide());
    await page.close();
  }

  // ================================================================ C2: the track is whole
  if (want('C2')) {
    console.log('C2 the track is whole (20 m up: gatehouse, nose, join, over a road, lay-by)');
    const page = await openGame();
    mkdirSync(join(out, 'c2'), { recursive: true });
    // gatehouse (still on the arm, 350 m before it)
    await rideTo(page, "g.sim.net.at && g.sim.net.at.L - p.s < 1200", 50);
    await page.evaluate(() => window.__game.fastRide(0.5));
    await frames(page, 4);
    const gatePos = await page.evaluate(() => {
      const g = window.__game, e = g.sim.net.at, n = e.b;
      return { x: n.x, y: 20, z: n.z, parts: g.guidewayView.parts.size, kinds: [...new Set([...g.guidewayView.parts.keys()].map((k) => k.split(':')[0]))] };
    });
    await parkFree(page, gatePos.x, 20, gatePos.z);
    await frames(page, 3);
    await page.screenshot({ path: join(out, 'c2', '01-gatehouse.png') });
    check(gatePos.kinds.includes('h'), `C2 gatehouse: its box is drawn (${gatePos.parts} parts: ${gatePos.kinds.join(',')})`);
    await parkFree(page, null);
    // the take-over bar (state a) as the arm reaches its last 150 m
    await page.evaluate(() => {
      const g = window.__game;
      while (g.sim.net.at && g.sim.net.at.gateAt(1) && g.sim.net.at.L - g.player.s > 125) g.fastRide(1 / 30, 1 / 30);
    });
    await frames(page, 2);
    const aText = await page.evaluate(() => document.getElementById('ridetitle').textContent + ' / ' + document.getElementById('ridesub').textContent);
    check(aText === 'System takes over / Let go of the wheel', `C2 bar state a before the gatehouse: "${aText}"`);

    // the join on the first edge
    const joinPos = await page.evaluate(() => {
      const g = window.__game;
      for (let i = 0; i < 20000; i++) {
        const r = g.sim.net.ride;
        if (!r) {
          g.fastRide(1 / 30, 1 / 30);
          continue;
        }
        const j = r.edge.join;
        if (j && r.s > j.s - 420 && r.s < j.s - 40) {
          const ji = g.guidewayView.joinInfo(r.edge);
          const q = r.edge.line.sample(ji.sCut, {});
          return { x: q.x, y: 20, z: q.z, parts: g.guidewayView.parts.size, kinds: [...new Set([...g.guidewayView.parts.keys()].map((k) => k.split(':')[0]))] };
        }
        g.fastRide(1 / 30, 1 / 30);
      }
      return null;
    });
    if (joinPos) {
      await parkFree(page, joinPos.x, 20, joinPos.z);
      await frames(page, 3);
      await page.screenshot({ path: join(out, 'c2', '03-join.png') });
      check(joinPos.kinds.includes('j'), `C2 join: its other track is drawn (${joinPos.kinds.join(',')})`);
      await parkFree(page, null);
    } else check(false, 'C2 join: not found');

    // onto the track, then the nose of the first node
    await rideTo(page, "!!r && r.s > 120", 6000);
    await frames(page, 2);
    const bText = await page.evaluate(() => document.getElementById('ridetitle').textContent);
    check(bText.startsWith('Way off to') || bText === 'Track splits', `C2 bar on the track: "${bText}"`);
    const nosePos = await page.evaluate(async () => {
      const g = window.__game;
      for (let i = 0; i < 20000; i++) {
        const r = g.sim.net.ride;
        if (!r) return null;
        const n = r.edge.end;
        if (n && r.edge.L - r.s < 330 && r.edge.L - r.s > 150) {
          const nm = g.guidewayView.nodeMerge(n);
          const q = nm.primary.line.sample(nm.nose + 15, {});
          return { x: q.x, y: 20, z: q.z, k: n.k, type: n.type, nose: nm.nose };
        }
        g.fastRide(1 / 30, 1 / 30);
      }
      return null;
    });
    if (nosePos) {
      await parkFree(page, nosePos.x, 20, nosePos.z);
      await frames(page, 3);
      await page.screenshot({ path: join(out, 'c2', '02-nose.png') });
      check(true, `C2 nose: node k ${nosePos.k} (${nosePos.type}) drawn from 20 m up`);
      await parkFree(page, null);
    } else check(false, 'C2 nose: no node ahead found');

    // a road passing below (skip ahead to an edge that has one)
    const roadPos = await page.evaluate(() => {
      const g = window.__game;
      for (let i = 0; i < 60000; i++) {
        const r = g.sim.net.ride;
        if (!r) break;
        const c = (r.edge.crossings || []).find((c) => c.kind === 'road' && c.s - r.s < 700 && c.s - r.s > -60);
        if (c) {
          const q = r.edge.line.sample(c.s, {});
          return { x: q.x, y: 20, z: q.z, s: c.s, k: r.edge.k };
        }
        g.fastRide(1 / 30, 1 / 30);
      }
      return null;
    });
    if (roadPos) {
      await parkFree(page, roadPos.x, 20, roadPos.z);
      await frames(page, 3);
      await page.screenshot({ path: join(out, 'c2', '04-road.png') });
      check(true, `C2 over a road: crossing at s ${roadPos.s}`);
      await parkFree(page, null);
    } else check(false, 'C2 over a road: no road crossing within reach');

    // the lay-by: take the first way off and let the system park the car in the bay
    await rideTo(page, "!!r && r.edge.end && r.edge.end.type === 'off' && r.s < r.edge.L - 700", 60000);
    await page.evaluate(() => window.__game.sim.net.ride && window.__game.sim.net.ride.pick(1));
    await rideTo(page, "!!r && !r.edge.end && r.toGate() < 9.5", 60000);
    await frames(page, 2);
    const fText = await page.evaluate(() => document.getElementById('ridetitle').textContent);
    check(fText.startsWith('Manual control in '), `C2 bar countdown (state f): "${fText}"`);
    await rideTo(page, "!r && g.sim.net.at && g.sim.net.at.gateFrom && p.s > 200", 60000);
    await frames(page, 3);
    const hText = await page.evaluate(() => document.getElementById('ridetitle').textContent);
    check(hText === 'Parking in the lay-by', `C2 bar after the gatehouse (state h): "${hText}"`);
    const bayPos = await page.evaluate(() => {
      const g = window.__game, e = g.sim.net.at;
      const q = e.line.sample(200, {});
      return { x: q.x, y: 20, z: q.z, s: g.player.s, auto: !!g.sim.net.auto, parts: g.guidewayView.parts.size };
    });
    await parkFree(page, bayPos.x, 20, bayPos.z);
    await frames(page, 3);
    await page.screenshot({ path: join(out, 'c2', '05-layby.png') });
    check(bayPos.s > 200, `C2 lay-by: N-road from the gatehouse, car at s ${bayPos.s.toFixed(0)}`);
    const farAfter = await page.evaluate(() => window.__game.tunnelView.far);
    check(farAfter === true, 'C10 still in the far land after the ride');
    await parkFree(page, null);
    if (page.errors.length) check(false, `C2 page errors: ${page.errors.slice(0, 3).join(' | ')}`);
    await page.close();
  }

  // ================================================================ C3: you sit on it
  if (want('C3')) {
    console.log('C3 you sit on it (wheels on the deck within 3 cm, in a bank and over a rise)');
    const page = await openGame();
    await rideTo(page, '!!r && r.s > 150', 6000);
    const res = await page.evaluate(async () => {
      const g = window.__game;
      const V = g.playerVis.front.position.constructor;
      let worst = 0, worstY = 0, bankSeen = 0, riseSeen = 0, n = 0, fails = [];
      const wheel = [[-0.78, 1.62], [0.78, 1.62], [-0.78, -1.58], [0.78, -1.58]]; // the estate's axle places
      for (let i = 0; i < 200 && g.sim.net.ride; i++) {
        g.fastRide(0.5);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const r = g.sim.net.ride;
        if (!r) break;
        const edge = r.edge;
        g.playerVis.front.updateMatrixWorld(true);
        let fx = 0;
        for (const [wx, wz] of wheel) {
          const v = g.playerVis.front.localToWorld(new V(wx, 0, wz));
          const q = edge.line.project(v.x, v.z, r.s, {});
          const bank = g.bankAt(edge, q.s);
          const deck = g.topAt(edge, q.s) + 0.02 + q.lat * Math.sin(bank);
          const d = Math.abs(v.y - deck);
          if (d > worst) worst = d;
          if (d > 0.03 && fails.length < 4) fails.push({ i, d: +d.toFixed(3), s: +q.s.toFixed(1), bank: +(bank * 57.3).toFixed(1) });
          fx = Math.max(fx, Math.abs(bank));
        }
        const bank = g.bankAt(edge, r.s);
        const slope = Math.abs(g.topAt(edge, r.s + 1) - g.topAt(edge, r.s - 1)) / 2;
        if (Math.abs(bank) > 0.02) bankSeen++;
        if (slope > 0.01) riseSeen++;
        worstY = Math.max(worstY, Math.abs(g.player.y - g.topAt(edge, r.s)));
        n++;
      }
      return { n, worst, worstY, bankSeen, riseSeen, fails };
    });
    check(res.worst <= 0.03, `C3 wheels on the deck: worst ${(res.worst * 100).toFixed(2)} cm over ${res.n} frames (car at ${(res.worstY * 100).toFixed(2)} cm)${res.fails.length ? ' ' + JSON.stringify(res.fails[0]) : ''}`);
    check(res.bankSeen > 5, `C3 in a bank: ${res.bankSeen} frames`);
    check(res.riseSeen > 5, `C3 over a rise: ${res.riseSeen} frames`);
    if (page.errors.length) check(false, `C3 page errors: ${page.errors.slice(0, 3).join(' | ')}`);
    await page.close();
  }

  // ================================================================ C4: a shift cannot be seen
  if (want('C4')) {
    console.log('C4 a shift cannot be seen (still of the frame before and after)');
    const page = await openGame();
    mkdirSync(join(out, 'c4'), { recursive: true });
    await rideTo(page, '!!r && r.s > 220', 6000);
    await frames(page, 4);
    // hold the car still on the track so nothing but the shift changes
    await page.evaluate(() => {
      const g = window.__game, r = g.sim.net.ride;
      r._step = r.step;
      r.step = () => {};
    });
    await frames(page, 4);
    await page.screenshot({ path: join(out, 'c4', 'before.png') });
    const moved = await page.evaluate(async () => {
      const g = window.__game, r = g.sim.net.ride;
      const x0 = g.player.x, z0 = g.player.z;
      const dx = 12345.67, dz = -9876.54;
      r.shift(dx, dz);
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const p0 = g.guidewayView.parts.values().next().value;
      return { dx: g.player.x - x0, dz: g.player.z - z0, px: p0 ? p0.group.position.x : 0 };
    });
    await frames(page, 2);
    await page.screenshot({ path: join(out, 'c4', 'after.png') });
    const a = decodePng(readFileSync(join(out, 'c4', 'before.png')));
    const b = decodePng(readFileSync(join(out, 'c4', 'after.png')));
    const ratio = diffRatio(a, b);
    check(Math.abs(moved.dx - 12345.67) < 1 && Math.abs(moved.dz + 9876.54) < 1, `C4 the world moved: player by (${moved.dx.toFixed(1)}, ${moved.dz.toFixed(1)})`);
    check(ratio <= 0.01, `C4 pixels differing by more than 8: ${(ratio * 100).toFixed(2)}% (at most 1%)`);
    if (page.errors.length) check(false, `C4 page errors: ${page.errors.slice(0, 3).join(' | ')}`);
    await page.close();
  }

  // ================================================================ C5: budget
  if (want('C5') || want('C6') || want('D6')) {
    if (want('C5')) console.log('C5 budget (riding: draw calls, triangles, frame time; flat after 3 and 30 minutes)');
    const page = await openGame();
    await rideTo(page, '!!r && r.s > 600', 6000);
    await frames(page, 3);
    if (want('C5')) {
    const perf = await page.evaluate(async () => {
      const g = window.__game, info = g.renderer.info;
      info.autoReset = false;
      let maxCalls = 0, maxTris = 0, maxMs = 0, frames = 0;
      let last = performance.now();
      info.reset();
      await new Promise((done) => {
        let n = 0;
        const tick = () => {
          const now = performance.now(), ms = now - last;
          last = now;
          maxCalls = Math.max(maxCalls, info.render.calls);
          maxTris = Math.max(maxTris, info.render.triangles);
          if (n > 2) maxMs = Math.max(maxMs, ms);
          info.reset();
          frames++;
          if (++n < 260) requestAnimationFrame(tick);
          else done();
        };
        requestAnimationFrame(tick);
      });
      info.autoReset = true;
      info.reset();
      return { maxCalls, maxTris, maxMs: +maxMs.toFixed(1), frames };
    });
    check(perf.maxCalls <= 700, `C5 draw calls while riding: ${perf.maxCalls} (at most 700)`);
    check(perf.maxTris <= 1.1e6, `C5 triangles while riding: ${(perf.maxTris / 1e6).toFixed(3)} M (at most 1.1 M)`);
    check(perf.maxMs <= 100, `C5 longest frame while riding: ${perf.maxMs} ms (at most 100)`);
    // 3 minutes, then 30 minutes
    const measure = async () => page.evaluate(async () => {
      const g = window.__game, info = g.renderer.info, r = g.sim.net.ride, ch = r && r.chains;
      await new Promise((r2) => requestAnimationFrame(() => requestAnimationFrame(r2)));
      const one = async () => {
        info.autoReset = false;
        info.reset();
        await new Promise((res) => requestAnimationFrame(res));
        const out = { calls: info.render.calls, tris: info.render.triangles };
        info.autoReset = true;
        info.reset();
        return out;
      };
      const all = await one();
      // F-89 D: the chain's cars in view vary (0 to 14) from moment to moment: the world's own
      // triangles and calls are measured with them out of the list, so 3 and 30 minutes compare
      const saved = ch ? ch.cars.slice() : [];
      if (ch) ch.cars.length = 0;
      await new Promise((r2) => requestAnimationFrame(() => requestAnimationFrame(r2)));
      const world = await one();
      if (ch) ch.cars.push(...saved);
      return { calls: all.calls, tris: all.tris, wcalls: world.calls, wtris: world.tris, cars: saved.length, geo: info.memory.geometries, tex: info.memory.textures, parts: g.guidewayView.parts.size, s: r ? Math.round(r.ridden) : -1, k: r ? r.edge.k : -1, far: g.tunnelView.far, asleep: g.sim.net.asleep, gates: g.guidewayView.gateInfoCache.size, pending: g.guidewayView.pending.size };
    });
    await page.evaluate(() => window.__game.fastRide(180));
    // (each the mean of eight moments, 90 s apart: a round of the four sights, since every stretch has its own: E.3)
    const round = async (label) => {
      const all = [];
      for (let i = 0; i < 8; i++) {
        if (i) await page.evaluate(() => window.__game.fastRide(90));
        all.push(await measure());
      }
      const m = { ...all[7], far: all.every((o) => o.far), asleep: all.every((o) => o.asleep), gates: Math.max(...all.map((o) => o.gates)), pending: Math.max(...all.map((o) => o.pending)) };
      for (const k of ['calls', 'tris', 'wcalls', 'wtris', 'geo', 'tex', 'parts']) m[k] = Math.round(all.reduce((a, o) => a + o[k], 0) / 8);
      console.log(`    from ${label} min: ${all.map((o) => `${(o.wtris / 1e3).toFixed(0)}k`).join(', ')} triangles; ${all.map((o) => o.geo).join(', ')} geometries`);
      return m;
    };
    const m3 = await round(3);
    await page.evaluate(() => window.__game.fastRide(990));
    const m30 = await round(30);
    console.log(`    3 min: ${m3.calls} calls, ${(m3.tris / 1e3).toFixed(0)}k tris (world ${m3.wcalls}/${(m3.wtris / 1e3).toFixed(0)}k, ${m3.cars} chain cars), ${m3.geo} geo, ${m3.tex} tex, ${m3.parts} parts, gates ${m3.gates}/${m3.pending} (s ${m3.s}, k ${m3.k}); 30 min: ${m30.calls} calls, ${(m30.tris / 1e3).toFixed(0)}k tris (world ${m30.wcalls}/${(m30.wtris / 1e3).toFixed(0)}k, ${m30.cars} chain cars), ${m30.geo} geo, ${m30.tex} tex, ${m30.parts} parts, gates ${m30.gates}/${m30.pending} (s ${m30.s}, k ${m30.k})`);
    const near = (a, b, tol) => Math.abs(a - b) <= Math.max(tol, Math.abs(b) * tol);
    check(near(m30.wcalls, m3.wcalls, 0.15), `C5 draw calls after 30 min (${m30.wcalls}, chain cars out) like after 3 (${m3.wcalls})`);
    check(near(m30.wtris, m3.wtris, 0.15), `C5 triangles after 30 min (${(m30.wtris / 1e3).toFixed(0)}k, chain cars out) like after 3 (${(m3.wtris / 1e3).toFixed(0)}k)`);
    check(near(m30.geo, m3.geo, 0.1), `C5 geometries after 30 min (${m30.geo}) like after 3 (${m3.geo})`);
    check(near(m30.tex, m3.tex, 0.1), `C5 textures after 30 min (${m30.tex}) like after 3 (${m3.tex})`);
    check(m3.far && m30.far, `C10 the far land's light stays on while riding: far ${m3.far}/${m30.far}`);
    check(m3.asleep && m30.asleep, `C10 the motorway stays asleep while riding: ${m3.asleep}/${m30.asleep}`);
    check(m3.gates <= 4 && m30.gates <= 4 && m3.pending <= 4 && m30.pending <= 4, `C5 old gateways are let go: ${m3.gates}/${m30.gates} gate infos, ${m3.pending}/${m30.pending} pending`);
    if (page.errors.length) check(false, `C5 page errors: ${page.errors.slice(0, 3).join(' | ')}`);
    }

    // ================================================================ D6: the chains' draw calls (F-89 build D)
    if (want('D6')) {
      console.log('D6 budget (draw calls the chain cars add, while riding in a chain)');
      const d6 = await page.evaluate(async () => {
        const g = window.__game, info = g.renderer.info;
        let r = g.sim.net.ride, ch = r && r.chains;
        // (ride on until there is a car right behind or ahead of you)
        for (let i = 0; i < 600 && (!ch || ch.meChain < 2 || !ch.cars.some((c) => { const d = ch.offsetOf(c); return d > -300 && d < 20; })); i++) {
          g.fastRide(0.5);
          r = g.sim.net.ride;
          ch = r && r.chains;
        }
        const frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
        info.autoReset = false;
        await frame();
        info.reset();
        await new Promise((res) => requestAnimationFrame(res));
        const withCars = info.render.calls;
        const saved = ch ? ch.cars.slice() : [];
        if (ch) ch.cars.length = 0; // (drawChains draws no car without the list)
        await frame();
        info.reset();
        await new Promise((res) => requestAnimationFrame(res));
        const without = info.render.calls;
        if (ch) ch.cars.push(...saved);
        info.autoReset = true;
        info.reset();
        return { withCars, without, cars: saved.length, drawn: saved.filter((c) => { const d = ch.offsetOf(c); return d > -600 && d < 1700; }).length, variants: [...new Set(saved.map((c) => c.variant))], chain: ch ? ch.meChain : 0 };
      });
      const delta = d6.withCars - d6.without;
      console.log(`    chain of ${d6.chain}, ${d6.cars} cars on the track (${d6.drawn} in draw range, bodies ${d6.variants.join(', ')}): ${d6.withCars} draw calls with them, ${d6.without} without`);
      check(delta <= 20, `D6 draw calls the chains add: ${delta} (at most 20)`);
      if (page.errors.length) check(false, `D6 page errors: ${page.errors.slice(0, 3).join(' | ')}`);
    }

    // ================================================================ C6: F9
    if (want('C6')) {
      console.log('C6 F9 (the ride goes on, nothing falls away)');
      const before = await page.evaluate(() => {
        const g = window.__game;
        return { ridden: g.sim.net.ride ? g.sim.net.ride.ridden : null, world: g.CONFIG.world, parts: g.guidewayView.parts.size };
      });
      await page.keyboard.press('F9');
      await sleep(1400);
      await frames(page, 3);
      const after = await page.evaluate(() => {
        const g = window.__game, r = g.sim.net.ride;
        return { ridden: r ? r.ridden : null, world: g.CONFIG.world, parts: g.guidewayView.parts.size, far: g.tunnelView.far };
      });
      await page.screenshot({ path: join(out, 'c6-f9.png') });
      const img = decodePng(readFileSync(join(out, 'c6-f9.png')));
      check(after.ridden != null && before.ridden != null && after.ridden > before.ridden + 20, `C6 the ride goes on after F9: s ${Math.round(before.ridden)} to ${Math.round(after.ridden)}`);
      check(after.world !== before.world, `C6 F9 switched the world: ${before.world} to ${after.world}`);
      check(after.parts > 0, `C6 nothing fell away: ${after.parts} parts still drawn`);
      check(meanLum(img) > 25, `C6 the picture is still there: mean brightness ${meanLum(img).toFixed(0)}`);
      check(after.far === true, 'C6 still in the far land after F9');
      if (page.errors.length) check(false, `C6 page errors: ${page.errors.slice(0, 3).join(' | ')}`);
    }
    await page.close();
  }

  // ================================================================ E1, E2, E3, E5: how it looks
  const still = async (page, name, dusk = false) => {
    await page.evaluate(() => { // (the place itself, without the cars that happen to be in front of it)
      window.__game.cars(false);
    });
    await frames(page, 3);
    await page.screenshot({ path: join(out, 'e1', `${name}.png`) });
    if (dusk) {
      await page.evaluate(() => window.__game.light('dusk'));
      await frames(page, 4);
      await page.screenshot({ path: join(out, 'e1', `${name}-dusk.png`) });
      await page.evaluate(() => window.__game.light('day'));
    }
    await page.evaluate(() => window.__game.cars(true));
    await frames(page, 2);
  };
  /** The camera at `s` along `line`, `lat` to the right, `y` up, turned `turn` from its heading. */
  const camBy = (page, what, s, lat, y, turn = 0, pitch = 0) => page.evaluate((what, s, lat, y, turn, pitch) => {
    const g = window.__game, e = what === 'road' ? g.sim.net.at : g.sim.net.ride.edge;
    const at = s < 0 ? e.L + s : s, q = e.line.sample(at, {});
    g.free(q.x + q.nx * lat, y + (what === 'road' ? 0.1 : g.topAt(e, at)), q.z + q.nz * lat, q.h + turn, pitch);
  }, what, s, lat, y, turn, pitch);
  const bare = (page) => page.addStyleTag({ content: 'body > *:not(canvas):not(#app){visibility:hidden!important}' });
  /** E3: vertices within 2.6 m of a track's middle and 0 to 3 m above it (the deck's own kerb aside; in the gatehouse 1.6 m). */
  const inTheWay = (page) => page.evaluate(() => {
    const g = window.__game, V = g.playerVis.front.position.constructor, v = new V(), bad = {}, ride = g.sim.net.ride;
    if (!ride) return { n: 0, bad, worst: 9 };
    const E = ride.edge, lines = [[E, E.line, E.L]];
    if (E.end) for (const a of Object.values(E.end.arms)) lines.push([a, a.line, Math.min(a.L, 1500)]);
    let n = 0, worst = 9;
    const pts = lines.map(([e, l, L]) => {
      const m = new Map();
      for (let s = 0; s <= L; s += 4) {
        const q = l.sample(s, {}), k = `${Math.floor(q.x / 8)},${Math.floor(q.z / 8)}`;
        if (!m.has(k)) m.set(k, s);
      }
      return [e, l, L, m];
    });
    const look = (x, y, z, name, gate) => {
      n++;
      for (const [e, l, L, m] of pts) {
        let s0 = null;
        for (let i = -1; i < 2 && s0 == null; i++) for (let j = -1; j < 2; j++) if (m.has(`${Math.floor(x / 8) + i},${Math.floor(z / 8) + j}`)) { s0 = m.get(`${Math.floor(x / 8) + i},${Math.floor(z / 8) + j}`); break; }
        if (s0 == null) continue;
        const q = l.project(x, z, s0, {}), lat = Math.abs(q.lat);
        if (q.s < 0.5 || q.s > L - 0.5 || lat > 2.6) continue;
        const bank = g.bankAt(e, q.s), up = y - g.topAt(e, q.s) - q.lat * Math.sin(bank);
        if (up < 0.06 || up > 3) continue;
        if (lat > 1.98 && up < 0.5) continue; // (its own kerb, and the lamps in it)
        if (gate && lat > 1.6) continue;
        worst = Math.min(worst, lat);
        bad[name] = (bad[name] || 0) + 1;
      }
    };
    for (const view of [g.guidewayView, g.nroads]) for (const part of view.parts.values()) {
      part.group.updateMatrixWorld(true);
      part.group.traverse((o) => {
        if (!o.isMesh || o.isInstancedMesh) return;
        const P = o.geometry.attributes.position, name = `${part.key} ${o.material.type} ${Object.entries(g.scenery.M).find(([, m]) => m === o.material)?.[0]}`;
        const gate = String(part.key).startsWith('h:'), at = (i) => v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).toArray();
        for (let i = 0; i < P.count; i++) look(...at(i), name, gate);
        // (and the middle of every long side: a beam right across has no corner over the track)
        const I = o.geometry.index, N = I ? I.count : P.count;
        for (let i = 0; i + 2 < N; i += 3) {
          const c = [0, 1, 2].map((k) => at(I ? I.getX(i + k) : i + k));
          for (let k = 0; k < 3; k++) {
            const a = c[k], b = c[(k + 1) % 3];
            if (Math.hypot(a[0] - b[0], a[2] - b[2]) > 1.5) look((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, name, gate);
          }
        }
      });
    }
    // (the trees keep clear of the drawn joins and second tracks too)
    const more = [];
    for (const [e] of lines) if (e.join) more.push([e.join.line, e.join.L]);
    for (const i of g.guidewayView.gateInfoCache.values()) more.push([i.secondEdge.line, i.secondEdge.L]);
    for (const [k, set] of g.scenery.trees.sets) for (const t of set) {
      look(t.x, t.y + 2, t.z, `tree ${k}`, false);
      for (const [l, L] of more) for (let s = 0; s < L; s += 4) {
        const q = l.sample(s, {});
        if (Math.hypot(q.x - t.x, q.z - t.z) < 3.3) {
          bad[`tree ${k}`] = (bad[`tree ${k}`] || 0) + 1;
          break;
        }
      }
    }
    return { n, bad, worst: +worst.toFixed(2) };
  });
  const checkWay = async (page, where) => {
    const w = await inTheWay(page);
    check(Object.keys(w.bad).length === 0, `E3 nothing in the way ${where}: ${w.n} vertices${Object.keys(w.bad).length ? `, nearest ${w.worst} m: ${JSON.stringify(w.bad).slice(0, 300)}` : ''}`);
  };

  if (want('E1')) {
    console.log('E1 stills, E2 the same hill, E3 nothing in the way');
    mkdirSync(join(out, 'e1'), { recursive: true });
    const page = await openGame();
    await bare(page);
    await rideTo(page, 'g.sim.net.at && g.sim.net.at.gateAt(1) && g.sim.net.at.L - p.s < 190', 20000);
    await page.evaluate(() => window.__game.fastRide(0.6));
    for (const d of [150, 40, 10]) {
      await camBy(page, 'road', -12 - d, 1.95, 1.25);
      await still(page, `gate-${d}m`, true);
    }
    await camBy(page, 'road', -24, 11, 3.2, 0.95, -0.02);
    await still(page, 'gate-stairs');
    await camBy(page, 'road', -26, 0, 5.4, 0, 0);
    await still(page, 'gate-room', true);
    await rideTo(page, '!!r && r.s > 60', 9000);
    await checkWay(page, 'at the first gatehouse');
    await camBy(page, 'ride', 45, 0, 2.2, Math.PI);
    await still(page, 'gate-back');
    await rideTo(page, '!!r && r.s > 1150', 9000);
    await camBy(page, 'ride', 1250, 16, 1.2, 0.75);
    await still(page, 'track-side', true);
    await camBy(page, 'ride', 1250, 0.37, 1.22);
    await still(page, 'track-seat', true);
    await rideTo(page, '!!r && r.edge.join && r.s > r.edge.join.s - 450', 9000);
    await page.evaluate(() => {
      const r = window.__game.sim.net.ride, q = r.edge.line.sample(r.edge.join.s - 420, {});
      window.__game.free(q.x - q.nx * r.edge.join.side * 6, 13, q.z - q.nz * r.edge.join.side * 6, q.h, -0.12);
    });
    await still(page, 'join', true);
    await checkWay(page, 'by the join');
    await rideTo(page, '!!r && r.edge.L - r.s < 1030', 9000);
    await camBy(page, 'ride', -1014, 0.37, 1.22);
    await still(page, 'node-sign');
    await rideTo(page, '!!r && r.edge.L - r.s < 110', 9000);
    await camBy(page, 'ride', -70, 0.37, 1.22);
    await still(page, 'node', true);
    await checkWay(page, 'at the node');
    await camBy(page, 'ride', -26, 0, 2.4, 0, 0.09);
    await still(page, 'node-board');
    // the hill of the first way off, from the track you stay on, then down to it
    const sum = () => page.evaluate(() => {
      const g = window.__game, r = g.sim.net.ride, w = r ? r.hills()[0] : { edge: g.sim.net.at }, part = w && g.nroads.parts.get(`H${w.edge.id}`);
      if (!part) return null;
      const a = w.edge.line.sample(0, {}), P = part.group.position;
      return { id: w.edge.id, uuid: part.group.uuid, dx: P.x - a.x, dz: P.z - a.z, num: w.edge.num, d: Math.hypot(P.x - g.player.x, P.z - g.player.z), far: part.hill.far.visible, sight: g.guidewayView.targets(g.sim.net).some((t) => t.id === `h:${w.edge.id}`) };
    });
    const first = await page.evaluate(() => window.__game.sim.net.ride.ways[0].kind);
    check(first === 'hill', `E2 the first way off leads to a hill: ${first}`);
    await page.evaluate(() => window.__game.sim.net.ride.pick(1));
    await page.evaluate(() => window.__game.sim.net.ride.choice = 'off');
    await rideTo(page, '!!r && !r.edge.end && r.s > 25', 9000);
    await camBy(page, 'ride', 1, 0, 3);
    await still(page, 'node-past');
    await checkWay(page, 'just past the node');
    await rideTo(page, '!!r && !r.edge.end && r.s > 950', 9000);
    const h1 = await sum();
    await page.evaluate(() => {
      const g = window.__game, P = g.nroads.parts.get(`H${g.sim.net.ride.hills()[0].edge.id}`).group.position, p = g.player;
      g.free(p.x, p.y + 1.22, p.z, Math.atan2(P.x - p.x, P.z - p.z), 0.01);
    });
    await still(page, 'hill', true);
    await rideTo(page, '!!r && !r.edge.end && r.s > r.edge.L - 120', 9000);
    await page.evaluate(() => window.__game.fastRide(0.6));
    await camBy(page, 'ride', -60, 0.37, 1.22);
    await still(page, 'gate-off');
    await checkWay(page, 'at the last gatehouse');
    await rideTo(page, '!r && p.s > 60', 9000);
    const h2 = await sum();
    check(!!h1 && !!h2 && h1.uuid === h2.uuid && Math.hypot(h1.dx - h2.dx, h1.dz - h2.dz) < 0.01, `E2 the hill on ${h1 && h1.num} from the track (${h1 && h1.d.toFixed(0)} m, far version ${h1 && h1.far}) and from its N-road: the same one, ${h1 && h2 ? Math.hypot(h1.dx - h2.dx, h1.dz - h2.dz).toFixed(3) : '?'} m apart`);
    await camBy(page, 'road', 40, 0, 2, Math.PI);
    await still(page, 'gate-behind');
    if (page.errors.length) check(false, `E1 page errors: ${page.errors.slice(0, 3).join(' | ')}`);
    await page.close();
  }

  if (want('E3') || want('E5')) {
    console.log('E1 the sights, E5 budget (staying on, past every kind of sight and a hill)');
    mkdirSync(join(out, 'e1'), { recursive: true });
    const page = await openGame();
    await bare(page);
    const seen = new Set(), perf = { calls: 0, tris: 0, ms: 0, slow: [] };
    /** Real frames for a while, as you ride: the most calls, triangles and the longest frame. */
    const run = async (n, label) => {
      const m = await page.evaluate(async (n) => {
        const info = window.__game.renderer.info, o = { calls: 0, tris: 0, ms: 0 };
        info.autoReset = false;
        info.reset();
        let last = performance.now();
        for (let i = 0; i < n; i++) {
          await new Promise((r) => requestAnimationFrame(r));
          const now = performance.now();
          if (i > 3) {
            o.ms = Math.max(o.ms, now - last);
            o.calls = Math.max(o.calls, info.render.calls);
            o.tris = Math.max(o.tris, info.render.triangles);
          }
          last = now;
          info.reset();
        }
        info.autoReset = true;
        return o;
      }, n);
      perf.calls = Math.max(perf.calls, m.calls);
      perf.tris = Math.max(perf.tris, m.tris);
      perf.ms = Math.max(perf.ms, m.ms);
      console.log(`    ${label}: ${m.calls} calls, ${(m.tris / 1e6).toFixed(2)} M triangles, longest frame ${m.ms.toFixed(0)} ms`);
    };
    // (the approach and the first kilometre in real time: the chunks, the lake and its boats are made there)
    await rideTo(page, 'g.sim.net.at && g.sim.net.at.gateAt(1) && g.sim.net.at.L - p.s < 1150', 20000);
    await run(240, 'the way to the gatehouse');
    await rideTo(page, '!!r && r.s > 150', 9000);
    await run(240, 'the first stretch');
    for (let k = 0; k < 12 && seen.size < 4; k++) {
      const v = await page.evaluate(() => {
        const g = window.__game;
        for (let i = 0; i < 9000; i++) {
          const r = g.sim.net.ride, v = r && g.guidewayView.sight(r.edge);
          if (v && v.kind === 'airliner' && r.s > v.s - 15 && r.s < v.s) return { kind: v.kind };
          if (v && v.at.length && r.s > v.s - 420 && r.s < v.s - 300) return { kind: v.kind, x: v.x, z: v.z, parts: g.guidewayView.parts.has(`v:${r.edge.seed}`) };
          g.fastRide(1 / 30);
        }
        return null;
      });
      if (!v) break;
      if (!seen.has(v.kind)) {
        seen.add(v.kind);
        if (v.kind === 'airliner') {
          const up = async (t) => page.evaluate(async (t) => {
            const a = window.__game.airliner;
            for (let i = 0; i < 1500 && !(a.flight && a.t >= t); i++) await new Promise((r) => requestAnimationFrame(r));
            return !!a.flight;
          }, t);
          await up(2.1);
          await still(page, 'sight-airliner-shadow');
          check(await up(9.5), 'E1 the airliner comes over the guideway');
          await page.evaluate(() => {
            const g = window.__game, p = g.player, a = g.airliner.group.position, d = Math.hypot(a.x - p.x, a.z - p.z);
            g.free(p.x, p.y + 1.22, p.z, Math.atan2(a.x - p.x, a.z - p.z), Math.min(1, Math.atan2(a.y - p.y, d)) * 0.7);
          });
          await still(page, 'sight-airliner');
          await page.evaluate(() => window.__game.free(null));
          await run(90, 'the airliner ahead');
        } else {
          check(v.parts, `E1 ${v.kind}: there`);
          await run(90, v.kind);
          await page.evaluate((x, z) => {
            const g = window.__game, p = g.player;
            g.free(p.x, p.y + 1.22, p.z, Math.atan2(x - p.x, z - p.z), 0.02);
          }, v.x, v.z);
          await still(page, `sight-${v.kind}`);
          await page.evaluate(() => window.__game.free(null));
        }
        await checkWay(page, `with ${v.kind}`);
      }
      await rideTo(page, `!!r && r.s > ${v.kind === 'airliner' ? 2200 : 3000}`, 3000);
      await rideTo(page, '!!r && r.s < 200', 9000);
      await run(100, 'past a node');
    }
    check(seen.size === 4, `E1 every kind of sight came by: ${[...seen].join(', ')}`);
    check(perf.calls <= 700, `E5 draw calls: ${perf.calls} (at most 700)`);
    check(perf.tris <= 1.1e6, `E5 triangles: ${(perf.tris / 1e6).toFixed(2)} M (at most 1.1 M)`);
    check(perf.ms <= 100, `E5 longest frame: ${perf.ms.toFixed(0)} ms (at most 100)`);
    if (page.errors.length) check(false, `E5 page errors: ${page.errors.slice(0, 3).join(' | ')}`);
    await page.close();
  }

  // ================================================================ E4: the gaze
  if (want('E4')) {
    console.log('E4 the gaze (hands off past one sight, a key at the second look; then every edge on fast)');
    const page = await openGame();
    // (from where the first sight comes in view within 12 s; 18 of the 30 s without input are given)
    await rideTo(page, '!!r && r.s > Math.max(300, g.guidewayView.sight(r.edge).s - 2400 - 600)', 9000);
    const log = await page.evaluate(async () => {
      const g = window.__game, out = [];
      g.input.idle = 18;
      const t0 = performance.now();
      let next = 0, looks = 0, was = null, held = 0, press = null;
      while (performance.now() - t0 < 80000 && !(press && (performance.now() - t0) / 1000 > press + 2)) {
        await new Promise((r) => requestAnimationFrame(r));
        const t = (performance.now() - t0) / 1000, r = g.sim.net.ride;
        if (t < next) continue;
        next += 0.1;
        const E = r && r.edge;
        out.push({ t: +t.toFixed(2), yaw: +((g.look.yaw * 180) / Math.PI).toFixed(2), pitch: +((g.look.pitch * 180) / Math.PI).toFixed(2), idle: +g.input.idle.toFixed(1), phase: g.gaze.phase, toEnd: E && E.end ? E.L - r.s : null, off: !!E && !E.end, press });
        if (g.gaze.phase === 'at' && was !== 'at') {
          looks++;
          held = 0;
        }
        was = g.gaze.phase;
        held++;
        // the second time it looks at something: a key that does something of its own (the view stays the cockpit's)
        if (!press && looks === 2 && g.gaze.phase === 'at' && held > 10) {
          press = +t.toFixed(2);
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }));
          setTimeout(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' })), 80);
        }
      }
      return out;
    });
    if (flags.gaze) for (const o of log) console.log(`    ${o.t} s: yaw ${o.yaw}, pitch ${o.pitch}, ${o.phase || 'ahead'}, idle ${o.idle}${o.press === o.t ? ', key' : ''}`);
    let rate = 0, most = 0, early = 0, inZone = 0;
    const phases = [];
    log.forEach((o, i) => {
      const b = log[i - 1];
      if (b && !(o.press && o.t - o.press < 1.2)) rate = Math.max(rate, Math.abs(o.yaw - b.yaw) / (o.t - b.t));
      most = Math.max(most, Math.abs(o.yaw));
      if (o.phase && o.idle < 30) early++;
      if (Math.abs(o.yaw) > 1.5 && (o.off || (o.toEnd != null && o.toEnd < 500))) inZone++;
      const k = o.phase || 'ahead', p = phases[phases.length - 1];
      if (p && p.k === k) p.b = o.t;
      else phases.push({ k, a: o.t, b: o.t });
    });
    console.log(`    ${phases.map((p) => `${p.k} ${(p.b - p.a).toFixed(1)}`).join(', ')}`);
    check(most > 8, `E4 it looks at something: up to ${most.toFixed(0)}° from ahead (at most 60)`);
    check(most <= 60.5 && rate <= 20, `E4 calm: at most ${rate.toFixed(1)}° a second (at most 20)`);
    check(early === 0 && inZone === 0, `E4 never before 30 s (${early}) and never with the choice fixed or on a way off (${inZone})`);
    const holds = phases.filter((p, i) => p.k === 'at' && phases[i + 1] && phases[i + 1].k === 'back').map((p) => p.b - p.a);
    check(holds.length > 0 && holds.every((h) => h > 5.7 && h < 10.4), `E4 it looks for 6 to 10 s: ${holds.map((h) => h.toFixed(1)).join(', ')}`);
    const aheads = phases.filter((p, i) => p.k === 'ahead' && i > 0 && i < phases.length - 1).map((p) => p.b - p.a);
    check(aheads.every((h) => h >= 9.8), `E4 ahead at least 10 s between: ${aheads.map((h) => h.toFixed(1)).join(', ') || 'one look only'}`);
    const pr = log.find((o) => o.press), after = pr && log.find((o) => o.t >= pr.press + 0.5);
    if (pr) check(Math.abs(after.yaw) < 1.5, `E4 a key: ahead again after 0.5 s (${after.yaw.toFixed(1)}°)`);
    else check(false, 'E4 no second look to press a key in');
    // something always 55° to the side, over the rest of the track, a node and a way off: when does the head turn?
    const zone = await page.evaluate(() => {
      const g = window.__game, G = new g.gaze.constructor(), o = { n: 0, late: 0, off: 0, rate: 0, looks: 0 };
      let y = 0;
      for (let i = 0; i < 9000; i++) {
        const r = g.sim.net.ride, p = g.player;
        if (!r) break;
        if (r.edge.end && r.edge.end.type === 'off' && r.edge.L - r.s < 3000) r.choice = 'off';
        const a = p.yaw + 0.96;
        G.update(1 / 30, { x: p.x, y: 1, z: p.z, yaw: p.yaw }, 99, g.gazeFree(r), [{ id: 1, x: p.x + Math.sin(a) * 800, y: 12, z: p.z + Math.cos(a) * 800 }]);
        o.rate = Math.max(o.rate, Math.abs(G.yaw - y) * 30 * 57.3);
        y = G.yaw;
        const turned = Math.abs(y) * 57.3 > 1;
        if (turned && r.edge.end && r.edge.L - r.s < 500) o.late++;
        if (!r.edge.end) {
          o.n++;
          if (turned) o.off++;
        }
        g.fastRide(1 / 30, 1 / 30);
      }
      o.looks = G.n;
      return o;
    });
    check(zone.looks > 2 && zone.n > 100 && !zone.late && !zone.off, `E4 with something always there: ${zone.looks} looks, never between the choice and the node (${zone.late}) or in ${zone.n} steps on the way off (${zone.off})`);
    check(zone.rate <= 20, `E4 and at most ${zone.rate.toFixed(1)}° a second`);
    if (page.errors.length) check(false, `E4 page errors: ${page.errors.slice(0, 3).join(' | ')}`);
    await page.close();
  }

  if (flags['no-checks'] || !want('C1') || !want('C2') || !want('C3') || !want('C4') || !want('C5')) {
    // (a run with --only or --no-checks is just for looking: say so)
  }
} catch (e) {
  console.log('guideshots failed: ' + (e && e.stack ? e.stack : e));
  failed++;
} finally {
  if (browser) await browser.close();
  if (server) await new Promise((r) => server.httpServer.close(r));
  rmSync(temp, { recursive: true, force: true });
}
console.log(failed ? `FAIL (${failed})` : 'ok: guideway stills and checks');
process.exit(failed ? 1 : 0);
