// F-89 on the far land's map (F-48, the high land, build E): stills of the guideway and what only a browser can check.
// Usage: npm run guideshots [-- <dir=shots/guides>] [--only=C1,C3,E3,E4,E6,D6,stills] [--gaze]
//  C1 the ride bar, states a to h, at 1280 and 390 px wide: nothing cut off; and what it says on the way;
//  C3 you sit on it: wheels on the deck within 3 cm, in a bank and over a rise;
//  C6 F9: the ride goes on, nothing falls away;
//  D6 the draw calls the chain's cars add (at most 20);
//  E3 nothing stands in the way on the track: gatehouses, joins, nodes, sights;
//  E4 the gaze: calm, and never near a choice (its log at 10 Hz with --gaze);
//  E6 budget: at most 1.3 M triangles and 750 draw calls, no frame over 70 ms, flat after a lap (alone, it is timed);
//  stills by day and at dusk: the gatehouse, the seat, viaducts, a split, a join, every kind of sight.
// Builds the working tree in a temp folder first. Needs Edge or Chrome. About two minutes.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';
import { frames, launch, openGame } from './lib/guidePage.js';

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const out = args.find((a) => !a.startsWith('--')) ?? 'shots/guides';
const only = flags.only ? String(flags.only).split(',') : null;
const want = (name) => !only || only.includes(name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true });

let failed = 0;
const check = (ok, what) => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const temp = mkdtempSync(join(tmpdir(), 'flow-guides-'));
let server, browser, url;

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

/** Step the ride (without rendering) until cond(g, sim, p, r) is true inside the page. */
const rideTo = (page, cond, maxSteps = 20000) => page.evaluate((src, maxSteps) => {
  const g = window.__game, ok = new Function('g', 'sim', 'p', 'r', `return (${src});`);
  for (let i = 0; i < maxSteps; i++) {
    if (ok(g, g.sim, g.player, g.sim.net.ride)) return true;
    g.fastRide(1 / 30, 1 / 30);
  }
  throw new Error(`never: ${src}`);
}, cond, maxSteps);
const onto = (page, ...a) => page.evaluate((...a) => window.__guide.onto(...a), ...a);
const title = (page) => page.evaluate(() => document.getElementById('ridetitle').textContent);

async function c1(page) {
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
  // and on the way
  await page.evaluate(() => { window.__game.gate(2); });
  await rideTo(page, '!!r || (sim.net.at && sim.net.at.gateAt(0) && p.s < 110)');
  await frames(page, 2);
  check(await title(page) === 'System takes over', `C1 before the gatehouse: "${await title(page)}"`);
  await onto(page, 2, 2500);
  await frames(page, 3);
  check(/^(Way off to|Track splits)/.test(await title(page)), `C1 on the track: "${await title(page)}"`);
  for (let i = 0; i < 6 && await page.evaluate(() => window.__game.sim.net.ride.edge.end.type) !== 'off'; i++) {
    await page.evaluate(() => { const r = window.__game.sim.net.ride; r.s = Math.max(r.s, r.edge.L - 900); window.__k = r.edge.k; });
    await rideTo(page, 'r.edge.k !== window.__k');
  }
  await page.evaluate(() => { const r = window.__game.sim.net.ride; r.s = Math.max(r.s, r.edge.L - 1500); r.pick(1); });
  await rideTo(page, '!!r && !r.edge.end && r.toGate() < 9.5');
  await frames(page, 2);
  check((await title(page)).startsWith('Manual control in '), `C1 on the way off: "${await title(page)}"`);
  await rideTo(page, '!r && sim.net.at && sim.net.at.gateFrom && p.s > 200');
  await frames(page, 3);
  check(await title(page) === 'Parking in the lay-by', `C1 past the gatehouse: "${await title(page)}"`);
}

/** C3 on several pieces of the track, C6 and D6 after it. */
async function c3(page) {
  const all = { n: 0, worst: 0, bank: 0, rise: 0 };
  for (const [stop, s, edges] of [[0, 700, 0], [2, 1300, 0], [3, 6000, 0], [5, 9000, 0], [1, 5000, 1]]) {
    await onto(page, stop, s, edges);
    const r = await page.evaluate(async () => {
      const g = window.__game, V = g.playerVis.front.position.constructor, o = { n: 0, worst: 0, bank: 0, rise: 0 };
      for (let i = 0; i < 40 && g.sim.net.ride; i++) {
        g.fastRide(0.5);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const { edge, s } = g.sim.net.ride;
        g.playerVis.front.updateMatrixWorld(true);
        for (const [wx, wz] of [[-0.78, 1.62], [0.78, 1.62], [-0.78, -1.58], [0.78, -1.58]]) { // (the estate's axles)
          const v = g.playerVis.front.localToWorld(new V(wx, 0, wz)), q = edge.line.project(v.x, v.z, s, {});
          if (q.s < 0 || q.s > edge.L) continue;
          o.worst = Math.max(o.worst, Math.abs(v.y - (g.topAt(edge, q.s) + 0.02 + q.lat * Math.sin(g.bankAt(edge, q.s)))));
        }
        o.n++;
        if (Math.abs(g.bankAt(edge, s)) > 0.02) o.bank++;
        if (Math.abs(g.topAt(edge, s + 1) - g.topAt(edge, s - 1)) / 2 > 0.01) o.rise++;
      }
      return o;
    });
    all.worst = Math.max(all.worst, r.worst);
    for (const k of ['n', 'bank', 'rise']) all[k] += r[k];
  }
  check(all.worst <= 0.03 && all.bank > 5 && all.rise > 5, `C3 wheels on the deck: worst ${(all.worst * 100).toFixed(2)} cm over ${all.n} frames, ${all.bank} in a bank and ${all.rise} on a slope`);
}
async function d6(page) {
  await onto(page, 3, 4000);
  const r = await page.evaluate(async () => {
    const g = window.__game, { info } = g.renderer, tick = () => new Promise((r) => requestAnimationFrame(r));
    const ch = () => g.sim.net.ride.chains, near = (c) => { const d = ch().offsetOf(c); return d > -20 && d < 300; };
    for (let i = 0; i < 1200 && ch().cars.filter(near).length < 2; i++) g.fastRide(0.5);
    const count = async () => { for (let i = 0; i < 3; i++) await tick(); info.autoReset = false; info.reset(); await tick(); const n = info.render.calls; info.autoReset = true; return n; };
    g.hold({ x: g.player.x, y: g.player.y, z: g.player.z });
    const cars = ch().cars.slice(), near2 = cars.filter(near).length, all = await count();
    ch().cars.length = 0;
    const none = await count();
    ch().cars.push(...cars);
    g.hold(null);
    return { all, none, cars: near2 };
  });
  check(r.cars >= 2 && r.all - r.none <= 20, `D6 the chain's cars add ${r.all - r.none} draw calls (20) with ${r.cars} of them near you`);
}
async function c6(page) {
  await onto(page, 2, 5000);
  const now = () => page.evaluate(() => { const g = window.__game, r = g.sim.net.ride; return { s: r ? r.ridden : null, world: g.CONFIG.world, parts: g.guidewayView.parts.size, far: g.tunnelView.far }; });
  const a = await now();
  await page.keyboard.press('F9');
  await sleep(1400);
  const b = await now();
  await page.screenshot({ path: join(out, 'c6-f9.png') });
  await page.keyboard.press('F9');
  check(b.s > a.s + 20 && a.world !== b.world && b.parts > 0 && b.far, `C6 F9 goes from ${a.world} to ${b.world}, the ride goes on (${Math.round(a.s)} to ${Math.round(b.s)} m), ${b.parts} parts drawn, still in the far land: ${b.far}`);
}

// ------------------------------------------------------------------ E3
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
  // (F-48 build E: where the guideway lies against itself — a ramp on or off the track, the side loop at its split
  //  and join — the two decks are drawn as one, so a deck chunk's slab, kerbs, lamps, lane and wing on that line's
  //  own deck are the track itself, not something in the way. Its posts and boards, the gatehouses, the sights,
  //  the trees and the N-roads' parts still count.)
  const DECKMAT = new Set(['gwConcrete', 'futDeckTop', 'hillLit']), glines = new Map();
  for (const e of g.sim.net.highLand().guide.lines) {
    const m = new Map();
    for (let s = 0; s <= e.line.L; s += 4) { const q = e.line.sample(s, {}), k = `${Math.floor(q.x / 8)},${Math.floor(q.z / 8)}`; if (!m.has(k)) m.set(k, s); }
    glines.set(e.id, { line: e.line, m });
  }
  const onDeck = (id, x, y, z) => {
    const G = glines.get(id);
    if (!G) return false;
    let s0 = null;
    for (let i = -1; i < 2 && s0 == null; i++) for (let j = -1; j < 2; j++) if (G.m.has(`${Math.floor(x / 8) + i},${Math.floor(z / 8) + j}`)) { s0 = G.m.get(`${Math.floor(x / 8) + i},${Math.floor(z / 8) + j}`); break; }
    if (s0 == null) return false;
    const q = G.line.project(x, z, s0, {}), h = y - G.line.yAt(q.s);
    return Math.abs(q.lat) <= 2.9 && h > -0.95 && h < 0.95; // (its deck across, banked: slab, kerb, lamp, lane and wing)
  };
  const look = (x, y, z, name, gate) => {
    n++;
    for (const [e, l, L, m] of pts) {
      let s0 = null;
      for (let i = -1; i < 2 && s0 == null; i++) for (let j = -1; j < 2; j++) if (m.has(`${Math.floor(x / 8) + i},${Math.floor(z / 8) + j}`)) { s0 = m.get(`${Math.floor(x / 8) + i},${Math.floor(z / 8) + j}`); break; }
      if (s0 == null) continue;
      const q = l.project(x, z, s0, {}), bank = g.bankAt(e, q.s), c = Math.cos(bank), s = Math.sin(bank);
      // (across the deck and square to it: a kerb 2.05 m from the middle is 2.05 m there however the deck is banked)
      const raw = y - g.topAt(e, q.s), lat = Math.abs(q.lat * c + raw * s), up = raw * c - q.lat * s;
      if (q.s < 0.5 || q.s > L - 0.5 || lat > 2.6) continue;
      if (up < 0.06 || up > 3) continue;
      if (lat > 2.03 && up < 0.5) continue; // (its own kerb, and the lamps in it)
      if (gate && lat > 1.6) continue;
      worst = Math.min(worst, lat);
      bad[name] = (bad[name] || 0) + 1;
    }
  };
  for (const view of [g.guidewayView, g.nroads]) for (const part of view.parts.values()) {
    part.group.updateMatrixWorld(true);
    part.group.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh) return;
      const key = String(part.key), deckId = key.startsWith('e:') ? key.split(':')[1] : null, mat = Object.entries(g.scenery.M).find(([, m]) => m === o.material)?.[0];
      const P = o.geometry.attributes.position, name = `${part.key} ${o.material.type} ${mat}`;
      const gate = key.startsWith('h:'), at = (i) => v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).toArray();
      const skip = deckId && DECKMAT.has(mat) ? (p) => onDeck(deckId, ...p) : null;
      for (let i = 0; i < P.count; i++) { const q = at(i); if (!skip || !skip(q)) look(...q, name, gate); }
      // (and the middle of every long side: a beam right across has no corner over the track)
      const I = o.geometry.index, N = I ? I.count : P.count;
      for (let i = 0; i + 2 < N; i += 3) {
        const c = [0, 1, 2].map((k) => at(I ? I.getX(i + k) : i + k));
        for (let k = 0; k < 3; k++) {
          const a = c[k], b = c[(k + 1) % 3];
          if (Math.hypot(a[0] - b[0], a[2] - b[2]) > 1.5) {
            const q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
            if (!skip || !skip(q)) look(...q, name, gate);
          }
        }
      }
    });
  }
  // (the trees keep clear of the drawn joins and second tracks too)
  const more = [];
  for (const [e] of lines) for (const j of e.joins) more.push([j.line, j.L]);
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
async function e3(page) {
  for (const stop of [0, 1, 2, 3, 4, 5, 6]) {
    await onto(page, stop, 60);
    await checkWay(page, `at gatehouse ${stop}`);
    const j = await page.evaluate(() => window.__game.sim.net.ride.edge.joins[0].s);
    await onto(page, stop, j - 300);
    await checkWay(page, `by its join`);
    const L = await page.evaluate(() => window.__game.sim.net.ride.edge.L);
    await onto(page, stop, L - 120);
    await checkWay(page, `at the first node`);
  }
}

// ------------------------------------------------------------------ E4
async function e4(page) {
  // (from where the first sight comes in view within 12 s; 18 of the 30 s without input are given)
  await onto(page, 3, 6000);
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
}

// ------------------------------------------------------------------ E6
/** Real frames as you ride, at the busiest places and right after being put down: the most of each. */
async function e6(page) {
  const top = { calls: 0, tris: 0, ms: 0 }, rows = [];
  const run = async (n, label) => {
    const m = await page.evaluate(async (n) => {
      const { info } = window.__game.renderer, o = { calls: 0, tris: 0, ms: 0 }, tick = () => new Promise((r) => requestAnimationFrame(r));
      info.autoReset = false;
      for (let i = 0; i < 40; i++) await tick(); // (being put down is not riding)
      info.reset();
      let last = performance.now();
      for (let i = 0; i < n; i++) {
        await tick();
        const now = performance.now();
        o.ms = Math.max(o.ms, now - last);
        o.calls = Math.max(o.calls, info.render.calls);
        o.tris = Math.max(o.tris, info.render.triangles);
        last = now;
        info.reset();
      }
      info.autoReset = true;
      return o;
    }, n);
    for (const k of ['calls', 'tris', 'ms']) top[k] = Math.max(top[k], m[k]);
    rows.push(`${label} ${m.calls}, ${(m.tris / 1e6).toFixed(2)} M, ${m.ms.toFixed(0)} ms`);
  };
  await page.evaluate(() => window.__game.gate(2));
  await run(300, 'the way to gatehouse 2');
  for (const [stop, s, edges, label] of [[2, 900, 0, 'up from stop 2'], [3, 3000, 0, 'its join'], [0, 9000, 0, 'to the split'], [3, 8000, 0, 'high on the left loop'], [5, 5000, 0, 'on the right loop'], [6, 99999, 0, 'over a node'], [1, 7000, 1, 'a later edge']]) {
    await onto(page, stop, s, edges);
    await run(360, label);
  }
  console.log(`    ${rows.join('; ')}`);
  check(top.calls <= 750 && top.tris <= 1.3e6, `E6 at most ${top.calls} draw calls (750) and ${(top.tris / 1e6).toFixed(2)} M triangles (1.3)`);
  check(top.ms <= 70, `E6 the longest frame ${top.ms.toFixed(0)} ms (70)`);
  // flat: the same place a lap and more later
  const mem = () => page.evaluate(() => { const g = window.__game; return { geo: g.renderer.info.memory.geometries, tex: g.renderer.info.memory.textures, parts: g.guidewayView.parts.size }; });
  await onto(page, 0, 6000);
  await frames(page, 30);
  const a = await mem();
  for (let i = 0; i < 14; i++) { // (all over the map, by every stop twice)
    await onto(page, i % 7, 2500 + 900 * i, i % 3 === 2 ? 1 : 0);
    await frames(page, 10);
  }
  await onto(page, 0, 6000);
  await frames(page, 30);
  const b = await mem();
  check(b.geo <= a.geo * 1.1 + 10 && b.tex <= a.tex + 5 && b.parts <= a.parts + 3, `E6 flat after fourteen other places: ${a.geo} to ${b.geo} geometries, ${a.tex} to ${b.tex} textures, ${a.parts} to ${b.parts} parts`);
}

// ------------------------------------------------------------------ stills
/** [name, what puts the camera there, dusk too]. `by`: line, s, beside it, over it, looking at (m on, m over it). */
const STILLS = [
  ['gate-150m', { gate: 2, at: [150, 1.95, 1.25] }, true], ['gate-40m', { gate: 2, at: [40, 1.95, 1.25] }], ['gate-side', { gate: 2, at: [24, 14, 4, 0.9] }],
  ['gate-back', { by: ['on2', 60, -1, 3, -60, 3] }], ['ramp', { by: ['on2', 700, 45, 6, 60, 0] }, true],
  ['seat', { stop: 3, s: 7000, seat: true }, true], ['seat-high', { stop: 2, s: 5200, seat: true }, true],
  ['viaduct-up', { by: ['up', 33360, 320, -30, -100, -20] }, true], ['viaduct-down', { by: ['down', 32620, -300, -60, 60, -10] }, true], ['viaduct-off3', { by: ['off3', 180, 160, 20, 120, -10] }],
  ['split', { by: ['up', 16300, 30, 22, 330, 0] }, true], ['far', { by: ['up', 33360, 2600, 40, 0, -10] }, true],
  ...['sails', 'turbines', 'terraces'].map((k) => [`sight-${k}`, { sight: k }, true]),
];
async function stills(page) {
  await page.addStyleTag({ content: 'body > *:not(canvas):not(#app){visibility:hidden!important}' });
  await page.evaluate(() => window.__game.cars(false));
  for (const [name, w, dusk] of STILLS) {
    await page.evaluate((w) => {
      const g = window.__game, map = g.sim.net.highLand();
      g.free(null);
      if (w.gate != null) {
        g.gate(w.gate);
        const [d, lat, up, turn = 0] = w.at, q = g.sim.net.at.line.sample(d, {});
        g.hold({ x: q.x, y: g.player.y, z: q.z });
        g.free(q.x - q.nx * lat, g.sim.net.at.roadY(d) + up, q.z - q.nz * lat, q.h + Math.PI + turn, 0);
      } else if (w.by) window.__guide.by(...w.by);
      else if (w.stop != null) {
        window.__guide.onto(w.stop, w.s);
        g.hold({ x: g.player.x, y: g.player.y, z: g.player.z });
        window.__guide.beside(0, -0.37, 1.22, 150, 0);
      } else {
        const v = g.guidewayView.sights.find((q) => q.kind === w.sight);
        const { line } = map.guide.lines.find((e) => e.id === 'up');
        let best = Infinity, at = 0;
        for (const e of map.guide.lines) for (let s = 0; s < e.line.L; s += 20) { const q = e.line.sample(s, {}), d = Math.hypot(q.x - v.x, q.z - v.z); if (d < best) { best = d; at = { e, s: Math.max(0, s - 300) }; } }
        const q = (at.e.line || line).sample(at.s, {}), y = at.e.line.yAt(at.s) + 1.6;
        g.hold({ x: q.x, y, z: q.z });
        g.free(q.x, y, q.z, Math.atan2(v.x - q.x, v.z - q.z), Math.atan2(v.y + 8 - y, Math.hypot(v.x - q.x, v.z - q.z)));
      }
    }, w);
    await frames(page, 8);
    await page.screenshot({ path: join(out, `${name}.png`) });
    if (!dusk) continue;
    await page.evaluate(() => window.__game.light('dusk'));
    await frames(page, 5);
    await page.screenshot({ path: join(out, `${name}-dusk.png`) });
    await page.evaluate(() => window.__game.light('day'));
  }
  console.log(`  ${STILLS.length} places in ${out}`);
}

const PARTS = { C1: c1, C3: c3, C6: c6, D6: d6, E3: e3, E4: e4, stills };
try {
  await build({ logLevel: 'error', build: { outDir: join(temp, 'dist') } });
  server = await preview({ logLevel: 'error', build: { outDir: join(temp, 'dist') }, preview: { port: +(flags.port || 4819), host: '127.0.0.1' } });
  url = `http://127.0.0.1:${server.httpServer.address().port}/`;
  browser = await launch();
  const one = async (name, fn) => {
    const page = await openGame(browser, url);
    try {
      await fn(page);
    } catch (e) {
      check(false, `${name}: ${e.message}`);
    }
    if (page.errors.length) check(false, `${name}, page errors: ${[...new Set(page.errors)].slice(0, 3).join(' | ')}`);
    await page.browserContext().close();
  };
  if (want('E6')) await one('E6', e6); // (timed: before the others)
  // each in a browser window of its own (a hidden tab would stand still), one after the other
  for (const [name, fn] of Object.entries(PARTS)) if (want(name)) await one(name, fn);
} finally {
  if (browser) await browser.close();
  if (server) await new Promise((r) => server.httpServer.close(r));
  rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
console.log(failed ? `FAIL (${failed})` : 'ok: guideway stills and checks');
process.exit(failed ? 1 : 0);
