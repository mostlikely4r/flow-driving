// F-48, the high land, build A: plans the far land's one map and saves it as src/farMap.json. The game only
// reads that file. A few minutes; the same salt always gives the same map. Look at the picture before you keep one.
// Usage: npm run landmap [-- --salt=<n>] [--out=<file>] [--same] [--picture]
//   --salt     another country (default: SALT below, the one that was chosen)
//   --out      write there instead of over src/farMap.json (to try a salt)
//   --views    plan nothing: only find the viewpoints of the map there is again (seconds)
//   --ways     plan nothing: only find the guideway's hops, ramps and gatehouses of the map there is again (a minute)
//   --same     write nothing: plan it again and say whether src/farMap.json is what comes out (A8)
//   --tell     say what moved, and why
//   --until=guideway  stop after the guideway and write nothing (to try numbers)
//   --picture  plan nothing: only draw the map there is
// The picture goes into runs/landmap/. After a new map: npm run maptest.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { performance } from 'node:perf_hooks';
import { CONFIG } from '../src/config.js';
import { Road } from '../src/road.js';
import { TUNNEL } from '../src/tunnel.js';
import { junction } from '../src/junctions.js';
import { ringOf } from '../src/junctionDrive.js';
import { NY } from '../src/nroad.js';
import { makeLand, toLine } from '../src/farLand.js';
import { hash01, mulberry32, clamp } from '../src/util.js';
import { BAY_HALF } from '../src/ride.js';
import { viewpoints } from './lib/viewpoints.js';
import { DIRS, DIR_H, DIR_LEN, lengthOf, nearestDir, profile, resample, route, smoothLine, turnTo, sharpBends } from './lib/roadPlanner.js';

const arg = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1];
const SALT = 7;
const salt = Number(arg('salt') ?? SALT), FILE = arg('out') || 'src/farMap.json';
const TELL = process.argv.includes('--tell');
const t0 = performance.now();
const say = (...a) => console.log(`${((performance.now() - t0) / 1000).toFixed(0).padStart(4)} s `, ...a);

// ------------------------------------------------------------------ the numbers
const HALF = 20000, EDGE = 19400; // the map, and how far out a road may come
const C = 40; // the grid everything lies on
const UP = NY + 0.27; // a road's asphalt over the land
const HUB = { cell: 5000, level: 60, stub: 110, apart: (60 * Math.PI) / 180 };
const N80 = { max: 0.077, R: 1700, minR: 116, reach: 36, ease: 60, cut: 13 }; // (a little inside the rules: 8%, 1,500 m, 100 m)
const PASS = { max: 0.115, R: 1650, minR: 48, reach: 26, ease: 45, cut: 15 }; // (12%, 1,500 m, 40 m)
const TRACK = { cell: 100, max: 0.0435, R: 5300, minR: 1525, reach: 260, ease: 250, over: 3.4, share: 0.75, half: [440, 600, 800] };
const APART = 110; // links keep this far apart on the grid (60 m is the rule)

// ------------------------------------------------------------------ 1. land
const road = new Road(CONFIG.seed), J = junction(2), origin = road.sample(J.sBridge, {});
CONFIG.lanes = 3;
const onMap = (s) => {
  const p = road.sample(s, {}), c = Math.cos(origin.h), n = Math.sin(origin.h), x = p.x - origin.x, z = p.z - origin.z;
  return [+(x * c - z * n).toFixed(1), +(x * n + z * c).toFixed(1)];
};
const lineFrom = (a, b, step) => Array.from({ length: Math.round((b - a) / step) + 1 }, (_, i) => onMap(a + i * step));
const valley = lineFrom(TUNNEL.b, TUNNEL.c, 100);
const clear = lineFrom(TUNNEL.clearA, TUNNEL.clearB, 100); // (both tunnels and their dykes: no road comes here)
const rings = [1, -1].map((sg) => ({ sg, x: -ringOf(J, sg).lat, z: 0 })); // (x is to the left of the motorway)

function plan(salt) {
  const rng = mulberry32(salt * 7919 + 17);
  const bare = makeLand({ salt, valley });
  // the rare hills: tops the noise has already
  const tops = [];
  for (let x = -17600; x <= 17600; x += 200) for (let z = -17600; z <= 17600; z += 200) {
    const h = bare(x, z);
    if (h < 160) continue;
    let top = true;
    for (let a = -400; a <= 400 && top; a += 200) for (let b = -400; b <= 400; b += 200) if (bare(x + a, z + b) > h) { top = false; break; }
    if (top) tops.push({ x, z, h, d: Math.hypot(x, z) });
  }
  const rare = [], far = (t) => rare.every((r) => Math.hypot(r.x - t.x, r.z - t.z) >= 8400);
  const near = tops.filter((t) => t.d > 4300 && t.d < 7000 && Math.abs(t.x) > 2500).sort((a, b) => b.h - a.h)[0];
  if (!near) throw new Error('no top 4 to 7 km from the junction');
  rare.push(near);
  for (const t of tops.filter((t) => t.d > 8000).sort((a, b) => hash01(a.x * 7 + a.z, salt) - hash01(b.x * 7 + b.z, salt))) if (rare.length < 5 && far(t)) rare.push(t);
  const rarePts = rare.map((r) => [r.x, r.z]);
  const raw = makeLand({ salt, rare: rarePts, valley });
  // (asked for over and over at the same places: kept by cell)
  const G = (2 * HALF) / 20 + 1, kept = new Float32Array(G * G).fill(NaN);
  const H = (x, z) => {
    const i = (x + HALF) / 20, j = (z + HALF) / 20;
    if (i !== Math.floor(i) || j !== Math.floor(j) || i < 0 || j < 0 || i >= G || j >= G) return raw(x, z);
    const c = i + G * j;
    return kept[c] === kept[c] ? kept[c] : (kept[c] = raw(x, z));
  };
  say(`land: ${tops.length} tops, rare ones at ${rare.map((r) => `${(r.x / 1000).toFixed(1)},${(r.z / 1000).toFixed(1)} (${H(r.x, r.z).toFixed(0)} m)`).join('  ')}`);
  const range = (list) => { let a = Infinity, b = -Infinity; for (const [x, z] of list) { const h = H(x, z); a = Math.min(a, h); b = Math.max(b, h); } return b - a; };
  const at = (p, h, along, side = 0) => [p.x + Math.sin(h) * along + Math.cos(h) * side, p.z + Math.cos(h) * along - Math.sin(h) * side]; // (side: to the left)

  const strip = (p, h, half, side, step = 40) => { const out = []; for (let u = -half; u <= half; u += step) for (const v of side) out.push(at(p, h, u, v)); return out; };

  // ---------------------------------------------------------------- whose land it is
  const W = (2 * HALF) / C + 1, cellOf = (x, z) => clamp(Math.round((x + HALF) / C), 0, W - 1) + W * clamp(Math.round((z + HALF) / C), 0, W - 1);
  const own = new Int16Array(W * W), taken = [], beside = new Uint8Array(W * W); // 0: free, -1: nobody's, else a link's number
  const mark = (e) => {
    for (const [x, z] of e.pts) {
      let r = e.r;
      for (const n of e.hubs || []) r = Math.min(r, Math.max(C * 0.6, Math.hypot(n.x - x, n.z - z) * 0.45));
      for (let i = Math.ceil((x - r) / C); i * C <= x + r; i++) for (let j = Math.ceil((z - r) / C); j * C <= z + r; j++) {
        if (Math.hypot(i * C - x, j * C - z) > r) continue;
        const c = cellOf(i * C, j * C);
        if (!own[c]) own[c] = e.id; // (who came first keeps it)
      }
    }
  };
  const take = (e) => { taken.push(e); mark(e); };
  const forget = (id) => { const left = taken.filter((e) => e.id !== id); taken.length = 0; own.fill(0); left.forEach(take); };
  const every = (a, b, step) => resample([a, b], Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)));
  take({ id: -1, r: 340, pts: clear });
  let trackOver = () => Infinity; // (the guideway's height within r m of a place, once there is one)
  const free = (id, pts) => pts.every(([x, z]) => { const o = own[cellOf(x, z)]; return !o || o === id; });

  const sites = [], missed = [];
  const foot = (p, h, w, l) => { const out = []; for (let u = -l / 2; u <= l / 2 + 0.1; u += l / 4) for (let v = -w / 2; v <= w / 2 + 0.1; v += w / 4) out.push(at(p, h, u, v)); return out; };
  const steepAt = (p) => Math.hypot(H(p.x + 80, p.z) - H(p.x - 80, p.z), H(p.x, p.z + 80) - H(p.x, p.z - 80)) / 160;
  const put = (s) => { s.y = +Math.min(...foot(s, s.h, s.w, s.l).map(([x, z]) => H(x, z))).toFixed(2); sites.push(s); };

  /** How steep the land is that roads from (x, z) would climb first: the mean over eight ways. */
  const around = (x, z) => { let w = 0; for (let k = 0; k < 8; k++) for (const u of [240, 480]) w += Math.abs(H(...at({ x, z }, (k * Math.PI) / 4, u)) - H(x, z)) / u / 16; return w; };

  // ---------------------------------------------------------------- where the guideway will stop
  // On a shoulder, where the land falls away both ways: it can hang low there and still climb over what follows.
  // The hub of that cell comes to stand beside it. [cell across, cell up, heading it goes there]
  const MID = HALF / HUB.cell, STOPS = {
    shared: [[MID, 3, 0], [MID, 4, 0]],
    left: [[5, 5, 2.2], [5, 4, 3], [5, 3, -3], [5, 2, -2.2]],
    right: [[3, 5, -2], [2, 4, -2.8], [2, 3, 2.8], [3, 2, 2]],
  };
  /** How far the land before and behind (x, z) stands above what a track can climb to from there. */
  const tooSteep = (x, z, h) => {
    const y = H(x, z);
    let worst = 0;
    for (const sg of [1, -1]) for (let u = 300; u <= 2400; u += 100) worst = Math.max(worst, H(...at({ x, z }, h, sg * u)) - y - 4 - Math.max(0, (u - 210) * 0.041 - 5));
    return worst;
  };
  // ---------------------------------------------------------------- the guideway
  // three quarters up what stands round it: the highest land within 1,100 m, evened out
  const P = 200, n0 = (2 * HALF) / P + 1, top = new Float32Array(n0 * n0), keep = new Float32Array(n0 * n0), disc = [];
  for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) if (Math.hypot(a, b) <= 5.5) disc.push([a, b]);
  for (const [to, of, max] of [[top, (i, j) => H(i * P - HALF, j * P - HALF), true], [keep, (i, j) => top[i + j * n0], false]]) for (let j = 0; j < n0; j++) for (let i = 0; i < n0; i++) {
    let m = 0, k = 0;
    for (const [a, b] of disc) if (i + a >= 0 && j + b >= 0 && i + a < n0 && j + b < n0) { const q = of(i + a, j + b); m = max ? Math.max(m, q) : m + q; k++; }
    to[i + j * n0] = max ? m : (m / k) * TRACK.share;
  }
  const want = (x, z) => keep[clamp(Math.round((x + HALF) / P), 0, n0 - 1) + n0 * clamp(Math.round((z + HALF) / P), 0, n0 - 1)];
  const shutFor = []; // what a track stays away from: [pts, r]
  shutFor.push([clear, 520]);
  const noTrack = new Uint8Array((2 * HALF / 100 + 1) ** 2), TW = (2 * HALF) / 100 + 1;
  const shutT = ([pts, r]) => { for (const [x, z] of pts) for (let i = Math.ceil((x - r) / 100); i * 100 <= x + r; i++) for (let j = Math.ceil((z - r) / 100); j * 100 <= z + r; j++) if (Math.hypot(i * 100 - x, j * 100 - z) <= r) { const a = i + HALF / 100, b = j + HALF / 100; if (a >= 0 && b >= 0 && a < TW && b < TW) noTrack[a + TW * b] = 1; } };
  shutFor.forEach(shutT);
  const trackShut = (x, z) => noTrack[clamp(Math.round((x + HALF) / 100), 0, TW - 1) + TW * clamp(Math.round((z + HALF) / 100), 0, TW - 1)];

  /** Places for a stop in a cell, for a track going about h, each with a place for its hub beside it: the best first, well apart. */
  const stopsAt = (ci, cj, h) => {
    const mx = -HALF + (ci + 0.5) * HUB.cell, mz = -HALF + (cj + 0.5) * HUB.cell, all = [];
    for (let x = mx - 1500; x <= mx + 1500; x += 100) for (let z = mz - 1500; z <= mz + 1500; z += 100) for (let d = 0; d < 16; d++) {
      const t = turnTo(DIR_H[d], h);
      if (t > 1.3 || toLine(clear, x, z) < 1500) continue;
      const g = range(strip({ x, z }, DIR_H[d], 240, [-9, 9], 80));
      if (g > 7) continue;
      const steep = tooSteep(x, z, DIR_H[d]);
      if (steep > 6) continue;
      all.push({ x, z, d, w: g + t * 2 + steep * 2 + Math.hypot(x - mx, z - mz) / 400, stop: true });
    }
    for (const f of all) f.w += around(f.x, f.z) * 60;
    all.sort((p, q) => p.w - q.w);
    const out = [];
    for (const f of all) {
      if (out.length === 9) break;
      if (out.some((q) => Math.hypot(q.x - f.x, q.z - f.z) < 500 && turnTo(DIR_H[q.d], DIR_H[f.d]) < 0.7)) continue;
      for (const side of [260, -260, 340, -340, 420, -420]) {
        const [a, b] = at(f, DIR_H[f.d], 0, side), X = Math.round(a / C) * C, Z = Math.round(b / C) * C;
        if (range([[X - 80, Z], [X + 80, Z], [X, Z - 80], [X, Z + 80], [X, Z]]) / 160 > 0.038) continue;
        out.push({ ...f, hub: { x: X, z: Z, cell: `${ci},${cj}`, to: Math.atan2(f.x - X, f.z - Z) } });
        break;
      }
    }
    return out;
  };
  /** ...and for the building over it, between two stops. */
  const buildingAt = (A, B, under) => {
    const h0 = Math.atan2(B.x - A.x, B.z - A.z), L = Math.hypot(B.x - A.x, B.z - A.z), best = [];
    for (let u = 0.3 * L; u <= 0.72 * L; u += 100) for (let v = -1000; v <= 1000; v += 100) for (let d = 0; d < 16; d++) {
      const t = turnTo(DIR_H[d], h0);
      if (t > 0.6) continue;
      const [x, z] = at(A, h0, u, v), p = { x: Math.round(x / 100) * 100, z: Math.round(z / 100) * 100 }, r = range(foot(p, DIR_H[d], under.w, under.l));
      const r2 = range(strip(p, DIR_H[d], 300, [0], 50));
      if (r > 9 || r2 > 16 || strip(p, DIR_H[d], 300, [-150, 0, 150], 100).some(([a, b]) => trackShut(a, b)) || !free(-9, foot(p, DIR_H[d], 300, 300))) continue;
      const w = r + r2 / 2 + t * 5 + Math.abs(v) / 200;
      if (!best[d] || w < best[d].w) best[d] = { ...p, d, w, site: true };
    }
    return best.filter(Boolean).sort((p, q) => p.w - q.w);
  };
  /** The loops' split or join: gentle land about (x, z), going along z. */
  const nodeAt = (x0, z0) => {
    const best = [];
    for (let x = x0 - 1000; x <= x0 + 1000; x += 100) for (let z = z0 - 700; z <= z0 + 700; z += 100) {
      const line = strip({ x, z }, 0, 700, [-200, 0, 200], 100), r = range(line);
      if (line.some(([a, b]) => trackShut(a, b))) continue;
      const w = r / 10 + Math.hypot(x - x0, z - z0) / 700;
      const k = (x - x0) / 100 + 10; // (the best of every hundred metres across)
      if (!best[k] || w < best[k].w) best[k] = { x, z, w };
    }
    if (!best.some(Boolean)) throw new Error('no place for the split');
    return best.filter(Boolean).sort((p, q) => p.w - q.w);
  };
  const Ns = nodeAt(2700, 7700), S = nodeAt(2700, -7900)[0];
  let N = null;
  // from a split the two go apart at once: a bend that grows over 200 m to 1,750 m, and ends on one of the grid's headings
  const fan = (p, sg, back) => {
    const pts = [[p.x, p.z]], goal = Math.atan(0.5);
    let h = 0, x = p.x, z = p.z, s = 0;
    while (h < goal) {
      h += (Math.min(1, s / 200) / 1750) * 5;
      x += Math.sin(h) * sg * 5; z += Math.cos(h) * 5; s += 5;
      pts.push([x, z]);
    }
    return back ? { pts: pts.map(([a, b]) => [a, 2 * p.z - b]).reverse(), d: nearestDir(-sg * goal), fan: 1100 } : { pts, d: nearestDir(sg * goal), fan: 1100 };
  };
  const flat = (h0, h1, len) => { const g = Math.abs(h1 - h0) / len; return g > 0.05 ? len * (g - 0.05) * 25 : 0; };
  const under = { kind: 'pyramid', on: 'any', w: 150, l: 150, tall: 110 };
  const stops = [], tracks = [];
  for (const [name, cells] of Object.entries(STOPS)) {
    const st = { name, cells };
    const sg = st.name === 'left' ? 1 : -1, shared = st.name === 'shared';
    const start = shared ? { pts: every([S.x, S.z], [S.x, S.z + 400], 20), d: 0 } : fan(N, sg, false);
    const ends = shared ? Ns.map((n) => ({ pts: every([n.x, n.z - 400], [n.x, n.z], 20), d: 0, w: n.w, n })) : [fan(S, sg, true)];
    const straight = (f, half) => { const k = Math.ceil(half / (100 * DIR_LEN[f.d])), e = (m) => [f.x + DIRS[f.d][0] * 100 * m, f.z + DIRS[f.d][1] * 100 * m]; return { ...f, pts: every(e(-k), e(k), 20) }; };
    const leg = (a, b) => {
      const p = a.pts[a.pts.length - 1], q = b.pts[0], m = 3500;
      // (near a stop it hangs low: it stays on land it can climb to from there)
      const lows = [a, b].filter((g) => g.stop || g.site).map((g) => [g.x, g.z, Math.max(...g.pts.map(([x, z]) => H(x, z)))]);
      const tooHigh = (x, z, h) => lows.some(([X, Z, y]) => { const e = Math.hypot(x - X, z - Z) - 210; return e < 6000 && h > y + 4 + Math.max(0, e * 0.041 - 5); });
      for (const half of TRACK.half) { // (wider turns when the first way bends too sharply)
        const r = route({
          a: { x: p[0], z: p[1], d: a.d }, b: { x: q[0], z: q[1], d: b.d }, cell: TRACK.cell, H, half, turn: 60,
          box: [clamp(Math.min(p[0], q[0]) - m, -EDGE, EDGE), clamp(Math.max(p[0], q[0]) + m, -EDGE, EDGE), clamp(Math.min(p[1], q[1]) - m, -EDGE, EDGE), clamp(Math.max(p[1], q[1]) + m, -EDGE, EDGE)],
          extra: (x, z) => { if (trackShut(x, z) && Math.hypot(x - p[0], z - p[1]) > (a.fan || 250) && Math.hypot(x - q[0], z - q[1]) > (b.fan || 250)) return Infinity; const h = H(x, z), e = h - want(x, z); return Math.min(2, 0.5 * ((e > 0 ? 2 * e : -e) / 35) ** 1.5) + (tooHigh(x, z, h) ? 5 : 0); },
          cost: (h0, h1, len, e) => len * (1 + e) + flat(h0, h1, len),
        });
        if (!r) return null;
        r.pts[0] = p; r.pts[r.pts.length - 1] = q;
        const line = smoothLine(r.pts, DIR_H[a.d], DIR_H[b.d], { d: 20, reach: TRACK.reach, minR: TRACK.minR, ease: TRACK.ease, stiff: 3 });
        if (line) return { line, cost: r.cost };
      }
      return null;
    };
    // the way there: at each stop the place that costs least, with a look at the next one
    const goals = st.cells.map(([ci, cj, h]) => stopsAt(ci, cj, h));
    if (st.name === 'left' && goals[1][0] && goals[2][0]) goals.splice(2, 0, buildingAt(goals[1][0], goals[2][0], under));
    goals.push(ends);
    let ways = [{ cost: 0, last: start, legs: [] }];
    const step = (from, list) => {
      const next = [];
      for (const g of list.slice(0, 10)) {
        const b = g.pts ? g : straight(g, g.site ? 170 : 210);
        let best = null;
        for (const w of from) {
          const p = w.last.pts[w.last.pts.length - 1], q = b.pts[0], to = Math.atan2(q[0] - p[0], q[1] - p[1]);
          if (turnTo(DIR_H[w.last.d], to) > 1.5 || turnTo(DIR_H[b.d], to) > 1.5) continue; // (it would have to go round)
          const r = leg(w.last, b), cost = r && w.cost + r.cost + (g.w || 0) * 250;
          if (r && (!best || cost < best.cost)) best = { cost, last: b, legs: [...w.legs, { line: r.line, piece: b }] };
        }
        if (best) next.push(best);
      }
      return next.sort((p, q) => p.cost - q.cost).slice(0, 4);
    };
    const before = [ways];
    goals.slice(0, -1).forEach((list, k) => {
      const next = step(ways, list);
      if (next.length) before.push((ways = next));
      else say(`guideway ${st.name}: goal ${k} missed (${list.length} places)`);
    });
    // (when nothing leads on to its end from the last stop, it does without that one)
    for (ways = []; !ways.length; ) {
      if (!before.length) throw new Error(`guideway ${st.name}: no way to its end`);
      ways = step(before.pop(), goals[goals.length - 1]);
    }
    if (shared) N = ways[0].last.n;
    let pts = [...start.pts];
    const parts = [];
    for (const { line, piece } of ways[0].legs) {
      shutT([line.slice(15, -15), 260]);
      pts = pts.concat(line.slice(1));
      parts.push({ n: pts.length - 1, piece });
      pts = pts.concat(piece.pts.slice(1));
      if (piece.site) {
        const y = H(piece.x, piece.z);
        piece.site = { ...under, on: y < 28 ? 'valley' : y > 105 ? 'top' : 'slope', x: piece.x, z: piece.z, h: +DIR_H[piece.d].toFixed(4), road: 'under', track: st.name };
        put(piece.site);
      }
    }
    const L = lengthOf(pts), n = Math.round(L / 20), row = resample(pts, n, true), d = L / n;
    const sOf = []; let s = 0; pts.forEach((p, i) => { if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); sOf.push(s); });
    const lo = row.map((p, i) => {
      const a = row[Math.max(0, i - 1)], b = row[Math.min(n, i + 1)], h = Math.atan2(b[0] - a[0], b[1] - a[1]);
      let m = -Infinity;
      for (const u of [-10, -5, 0, 5, 10]) for (const v of [-9, -4.5, 0, 4.5, 9]) m = Math.max(m, H(...at({ x: p[0], z: p[1] }, h, u, v)));
      return m + TRACK.over;
    });
    const t = { name: st.name, row, d, L, lo, n, held: [] };
    for (const q of parts) if (q.piece.stop || q.piece.site) t.held.push({ s0: sOf[q.n], s1: sOf[q.n + q.piece.pts.length - 1], piece: q.piece });
    tracks.push(t);
  }
  // heights: as low as they go, level where they must be, and both loops alike where they meet
  const LEVEL = 330, [sh, le, ri] = tracks;
  const span = (t, s0, s1) => [Math.max(0, Math.floor(s0 / t.d) - 1), Math.min(t.n, Math.ceil(s1 / t.d) + 1)];
  const low = (t, fix = []) => profile({ want: t.lo, d: t.d, max: TRACK.max, R: TRACK.R, lo: t.lo, fix, flat: [span(t, 0, LEVEL), span(t, t.L - LEVEL, t.L), ...t.held.map((q) => span(t, q.s0, q.s1))] });
  for (const t of tracks) t.y = low(t).y;
  const last = (t) => t.y[t.n], cm = (v) => Math.ceil(v * 100) / 100, yN = cm(Math.max(last(sh), le.y[0], ri.y[0])), yS = cm(Math.max(sh.y[0], last(le), last(ri)));
  for (const t of tracks) {
    const fix = new Array(t.n + 1).fill(NaN), hold = ([a, b], y) => { for (let i = a; i <= b; i++) fix[i] = y; };
    hold(span(t, 0, LEVEL), t === sh ? yS : yN);
    hold(span(t, t.L - LEVEL, t.L), t === sh ? yN : yS);
    let p = low(t, fix);
    // (a stop that would hang too high for a station is none)
    const mid = (q) => p.y[Math.round((q.s0 + q.s1) / 2 / t.d)], over = (q) => mid(q) - H(q.piece.x, q.piece.z);
    const high = t.held.filter((q) => q.piece.stop && over(q) > 11.5);
    if (high.length) {
      t.held = t.held.filter((q) => !high.includes(q));
      p = low(t, fix);
    }
    if (TELL) say(`guideway ${t.name}: ${p.off.toFixed(4)} off, ${p.steps} steps`);
    if (p.off > 0.002) throw new Error(`guideway ${t.name}: its heights break a rule by ${p.off.toFixed(3)}`);
    t.y = p.y;
    for (const q of t.held) {
      const f = q.piece, s = +((q.s0 + q.s1) / 2).toFixed(1);
      if (f.stop) stops.push({ track: t.name, s, len: Math.round(q.s1 - q.s0), hub: f.hub, x: f.x, z: f.z, h: DIR_H[f.d], y: +mid(q).toFixed(3), over: +over(q).toFixed(1) });
      else f.site.trackS = s;
    }
  }
  if (stops.length < 6) throw new Error(`only ${stops.length} stops`);
  say(`guideway: loops of ${((sh.L + le.L) / 1000).toFixed(1)} and ${((sh.L + ri.L) / 1000).toFixed(1)} km; stops ${stops.map((s) => `${s.over} m`).join(', ')}; highest ${Math.max(...tracks.flatMap((t) => t.y)).toFixed(0)} m, tallest ${Math.max(...tracks.flatMap((t) => t.y.map((y, i) => y - H(...t.row[i])))).toFixed(0)} m over the land`);
  if (arg('until') === 'guideway') return null;
  for (const t of tracks) for (const q of t.held) take(q.piece.site ? { id: -1, r: 190, pts: [[q.piece.x, q.piece.z]] } : { id: -1, r: 60, pts: q.piece.pts });
  const stopHub = new Map(stops.map((s) => [s.hub.cell, s.hub]));

  // where it hangs, for the links: its height by cell, and its places
  const gwY = new Float32Array(W * W).fill(Infinity), gwBy = new Map();
  for (const t of tracks) t.row.forEach(([x, z], i) => {
    for (let a = Math.ceil((x - 40) / C); a * C <= x + 40; a++) for (let b = Math.ceil((z - 40) / C); b * C <= z + 40; b++) { const c = cellOf(a * C, b * C); gwY[c] = Math.min(gwY[c], t.y[i]); }
    const k = `${Math.floor(x / 100)},${Math.floor(z / 100)}`;
    if (!gwBy.has(k)) gwBy.set(k, []);
    gwBy.get(k).push([x, z, t.y[i]]);
  });
  trackOver = (x, z, r) => { let y = Infinity; const a = Math.floor(x / 100), b = Math.floor(z / 100); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of gwBy.get(`${a + i},${b + j}`) || []) if (Math.hypot(p[0] - x, p[1] - z) < r) y = Math.min(y, p[2]); return y; };

  // ---------------------------------------------------------------- hubs
  // (a ring's y is its road's level past the junction's own ramp, which the game lays over the link's first metres)
  const nodes = rings.map((r, i) => ({ id: i, type: 'ring', sg: r.sg, x: r.x, z: 0, y: NY }));
  const CELLS = (2 * HALF) / HUB.cell, byCell = new Map();
  for (let cj = 0; cj < CELLS; cj++) for (let ci = 0; ci < CELLS; ci++) {
    const mx = -HALF + (ci + 0.5) * HUB.cell, mz = -HALF + (cj + 0.5) * HUB.cell;
    const wx = mx + (rng() - 0.5) * 1600, wz = mz + (rng() - 0.5) * 1600, high = rng() < 0.35; // (some on a shoulder)
    let best = stopHub.get(`${ci},${cj}`) || null;
    if (!best) for (let x = mx - 1400; x <= mx + 1400; x += C) for (let z = mz - 1400; z <= mz + 1400; z += C) {
      const X = Math.round(x / C) * C, Z = Math.round(z / C) * C;
      if (Math.max(Math.abs(X), Math.abs(Z)) > EDGE - 700) continue;
      const h = H(X, Z);
      if (h > 120) continue;
      const g = range([[X - 80, Z], [X + 80, Z], [X, Z - 80], [X, Z + 80], [X, Z]]) / 160;
      if (g > 0.035 || toLine(clear, X, Z) < 1300) continue;
      const score = Math.hypot(X - wx, Z - wz) / 1000 + g * 20 + around(X, Z) * 25 + (high ? Math.abs(h - 80) / 60 : Math.max(0, h) / 45);
      if (!best || score < best.score) best = { x: X, z: Z, score };
    }
    if (!best) throw new Error(`no place for a hub in cell ${ci},${cj}`);
    const n = { id: nodes.length, type: 'hub', x: best.x, z: best.z, y: H(best.x, best.z) + UP, stopTo: best.to };
    if (best.cell) best.node = n;
    nodes.push(n);
    byCell.set(`${ci},${cj}`, n);
  }
  const hubAt = (ci, cj) => byCell.get(`${ci},${cj}`);

  /** The best place between a link's ends: `half` the length it needs either way, `rate(p, h, d)` says how bad it is (Infinity: not at all). */
  const bend = (p, d, q, e) => { // (can a road leave p along d and reach q along e without going round? d or e null: any way)
    const h = Math.atan2(q.x - p.x, q.z - p.z), a = d == null ? 0 : turnTo(DIR_H[d], h), b = e == null ? 0 : turnTo(DIR_H[e], h);
    return a < 1.2 && b < 1.2 && Math.hypot(q.x - p.x, q.z - p.z) > 520 * (a + b);
  };
  const seek = (l, wide, half, rate, step = 120) => {
    const a = l.pa, b = l.pb, room = half + 160, L = Math.hypot(b.x - a.x, b.z - a.z), h0 = Math.atan2(b.x - a.x, b.z - a.z);
    let best = null;
    for (let u = Math.max(0.2 * L, room); u <= Math.min(0.8 * L, L - room); u += step) for (let v = -wide; v <= wide; v += step) {
      const [x, z] = at(a, h0, u, v), p = { x: Math.round(x / C) * C, z: Math.round(z / C) * C };
      if (Math.max(Math.abs(p.x), Math.abs(p.z)) > EDGE - 600) continue;
      const o = own[cellOf(p.x, p.z)];
      if ((o && o !== l.id) || (l.bad || []).some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 350)) continue; // (or it was tried)
      for (let d = 0; d < 16; d++) {
        const t = turnTo(DIR_H[d], h0);
        if (t > 0.95) continue;
        if (!free(l.id, strip(p, DIR_H[d], half + 60, [-110, 0, 110], 110))) continue;
        const [ax, az] = at(p, DIR_H[d], -half), [bx, bz] = at(p, DIR_H[d], half);
        if (!bend(a, l.da, { x: ax, z: az }, d) || !bend({ x: bx, z: bz }, d, b, l.db == null ? null : (l.db + 8) & 15)) continue;
        const w = rate(p, DIR_H[d], d) + t * 3 + Math.abs(v) / 400;
        if (w < Infinity && (!best || w < best.w)) best = { p, d, h: DIR_H[d], w };
      }
    }
    return best;
  };
  /** Can a road climb from the ends to here without a detour of its own? */
  const climbs = (l, p, y, max) => [[l.pa, l.a.y], [l.pb, l.b.y]].every(([q, w]) => Math.abs(w - y) / Math.hypot(q.x - p.x, q.z - p.z) < max);
  /** Where the terrace hill can stand on it: 700 m straight and level. */
  const terraceSpot = (l) => seek(l, 1000, 400, (p, h) => {
    const pts = strip(p, h, 400, [-30, 0, 30]);
    if (!free(l.id, pts) || pts.some(([a, b]) => trackOver(a, b, 95) < Infinity) || !climbs(l, p, H(p.x, p.z), 0.06)) return Infinity;
    const r = range(pts);
    return r > 13 ? Infinity : r;
  });

  // ---------------------------------------------------------------- which hubs a link joins
  const links = [];
  const add = (a, b) => links.push({ a, b, cls: 'N-80', kind: null });
  // the junction's own two: to whichever hub lies best before it
  for (const k of [0, 1]) {
    const ci = k ? MID : MID - 1; // (ring 0 is to the right: x below 0)
    const start = { x: Math.sign(nodes[k].x) * 440, z: 0 };
    // (to the one with the best room for the terrace hill on the way)
    const pick = [MID - 1, MID, MID - 2, MID + 1].map((cj) => ({ hub: hubAt(ci, cj), f: terraceSpot({ id: -9, da: nodes[k].x < 0 ? 12 : 4, a: nodes[k], b: hubAt(ci, cj), pa: start, pb: hubAt(ci, cj) }) })).sort((p, q) => (p.f ? p.f.w : 99) - (q.f ? q.f.w : 99))[0];
    if (!pick.f) throw new Error('no room for the terrace hill near the junction');
    add(nodes[k], pick.hub);
  }
  const wanted = [];
  for (let cj = 0; cj < CELLS; cj++) for (let ci = 0; ci < CELLS; ci++) {
    if (ci + 1 < CELLS && !(ci === MID - 1 && (cj === MID - 1 || cj === MID))) wanted.push([hubAt(ci, cj), hubAt(ci + 1, cj)]);
    if (cj + 1 < CELLS) wanted.push([hubAt(ci, cj), hubAt(ci, cj + 1)]);
  }
  for (const [a, b] of wanted) add(a, b);
  const armsOf = (n, list = links) => list.filter((l) => l.a === n || l.b === n);
  const joined = (list) => {
    const seen = new Set([nodes[0], nodes[1]]), todo = [nodes[0], nodes[1]];
    while (todo.length) { const n = todo.pop(); for (const l of list) for (const [p, q] of [[l.a, l.b], [l.b, l.a]]) if (p === n && !seen.has(q)) { seen.add(q); todo.push(q); } }
    return seen.size === nodes.length;
  };
  const can = (l) => l.a.type === 'hub' && armsOf(l.a).length > 2 && armsOf(l.b).length > 2 && joined(links.filter((q) => q !== l));
  const drop = (l) => links.splice(links.indexOf(l), 1);
  // fewer: about one in five goes, and what leaves a hub closer than 60 degrees to the next
  const head = (l, n) => { const o = l.a === n ? l.b : l.a; return n.type === 'ring' ? nearestDir(n.sg > 0 ? -Math.PI / 2 : Math.PI / 2) : nearestDir(Math.atan2(o.x - n.x, o.z - n.z)); };
  for (const l of [...links].sort((p, q) => hash01(p.a.id * 97 + p.b.id, salt + 5) - hash01(q.a.id * 97 + q.b.id, salt + 5)).slice(0, 34)) if (can(l) && links.length > 90) drop(l);
  const giveArms = (n) => {
    const list = armsOf(n), pick = [];
    let best = null;
    const go = (i, cost) => {
      if (best && cost >= best.cost) return;
      if (i === list.length) { best = { cost, d: [...pick] }; return; }
      const w = head(list[i], n);
      for (const t of [0, 1, -1, 2, -2, 3, -3]) {
        const d = (w + t + 16) & 15;
        if (n.stopTo != null && turnTo(DIR_H[d], n.stopTo) < 0.9) continue; // (the guideway stops on that side)
        if (pick.some((p) => turnTo(DIR_H[p], DIR_H[d]) < HUB.apart)) continue;
        pick.push(d);
        // (an arm leaves over gentle land when it can)
        go(i + 1, cost + t * t + 60 * [160, 320].reduce((w, u) => w + Math.max(0, Math.abs(H(...at(n, DIR_H[d], u)) - n.y) / u - 0.03), 0));
        pick.pop();
      }
    };
    go(0, 0);
    if (best) list.forEach((l, i) => { if (l.a === n) l.da = best.d[i]; else l.db = best.d[i]; });
    return !!best;
  };
  for (const n of nodes) {
    if (n.type === 'ring') { const l = armsOf(n)[0]; l.da = head(l, n); continue; }
    while (armsOf(n).length > 4 || !giveArms(n)) {
      const l = armsOf(n).find(can);
      if (!l) throw new Error(`hub ${n.id}: arms too close together`);
      drop(l);
    }
  }
  for (const n of nodes) if (n.type === 'hub') giveArms(n);
  say(`${nodes.length - 2} hubs, ${links.length} links wanted`);

  links.forEach((l, i) => (l.id = i + 1));

  // the straight pieces at both ends
  const stubOf = (n, d, len) => { const k = Math.ceil(len / (C * DIR_LEN[d])); return { x: n.x + DIRS[d][0] * C * k, z: n.z + DIRS[d][1] * C * k }; };
  const stubs = (l) => {
    for (const [n, d, e] of [[l.a, l.da, 'pa'], [l.b, l.db, 'pb']]) {
      const x = Math.sign(n.x) * (Math.ceil((Math.abs(n.x) + 345) / C) * C);
      l[e] = n.type === 'ring' ? { x, z: 0 } : stubOf(n, d, HUB.stub);
      take({ id: l.id, r: APART, pts: every([n.x, n.z], [l[e].x, l[e].z], 20), hubs: n.type === 'hub' ? [n] : null });
    }
  };
  links.forEach(stubs);

  // ---------------------------------------------------------------- places a link goes by on purpose
  const via = (l, p, d, len, more) => { // (a straight piece of len metres, both ends on the grid)
    const k = Math.ceil(len / 2 / (C * DIR_LEN[d])), a = [p.x - DIRS[d][0] * C * k, p.z - DIRS[d][1] * C * k], b = [p.x + DIRS[d][0] * C * k, p.z + DIRS[d][1] * C * k];
    return { x: p.x, z: p.z, d, a, b, half: Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, ...more };
  };
  const shuffled = links.filter((l) => l.a.type === 'hub').sort((p, q) => hash01(p.id, salt + 11) - hash01(q.id, salt + 11));
  /** A link that may still get something on its way. */
  const open = (l, kind) => l.a.type === 'hub' && !l.row && (!l.kind || l.kind === 'top') && !(l.refused || []).includes(kind);
  const strip0 = (l) => { l.kind = l.vias = l.site = null; forget(l.id); stubs(l); };
  const settle = (l, kind, vias) => { if (l.kind) strip0(l); l.kind = kind; l.vias = vias; for (const v of vias) take({ id: l.id, r: APART + 20, pts: every(v.a, v.b, 20) }); };

  // the terrace hill: 700 m straight and level, on both of the junction's links and on two others
  const terrace = (l) => {
    const f = terraceSpot(l);
    if (!f) return false;
    settle(l, 'terrace', [via(l, f.p, f.d, 760, { level: true, terrace: true })]);
    return true;
  };
  for (const l of links.slice(0, 2)) if (!terrace(l)) throw new Error('no room for the terrace hill near the junction');
  const moreTerraces = () => { for (const l of shuffled) if (links.filter((q) => q.kind === 'terrace').length < 4 && open(l, 'terrace') && Math.hypot(l.a.x, l.a.z) > 7000) terrace(l); };
  moreTerraces();

  // the passes: one over the rare hill nearest the junction, and two others
  const addPass = (r) => {
    const near = links.filter((l) => open(l, 'pass')).map((l) => ({ l, d: toLine([[l.pa.x, l.pa.z], [l.pb.x, l.pb.z]], r.x, r.z) })).sort((p, q) => p.d - q.d);
    for (const { l, d } of near.slice(0, 5)) {
      if (d > 1700) break;
      const f = seek(l, 1800, 40, (p, h) => {
        const y = H(p.x, p.z), e = Math.hypot(p.x - r.x, p.z - r.z);
        if (y < 0.62 * H(r.x, r.z) || e < 120 || !free(l.id, [[p.x, p.z]])) return Infinity;
        const g = Math.abs(H(...at(p, h, 100)) - H(...at(p, h, -100))) / 200;
        return g > 0.09 ? Infinity : g * 60 + Math.abs(y - 0.78 * H(r.x, r.z)) / 25;
      }, 80);
      if (!f) continue;
      settle(l, 'pass', [via(l, f.p, f.d, 80, { top: true })]);
      l.over = r;
      return true;
    }
    return false;
  };
  const morePasses = () => { for (const r of rare) if (links.filter((l) => l.kind === 'pass').length < 3 && !links.some((l) => l.kind === 'pass' && l.over === r)) addPass(r); };
  morePasses();

  // buildings a link goes under (4; the guideway has the fifth) or bends round (6)

  const where = { valley: (h) => h < 28, slope: (h, g) => h > 22 && h < 130 && g > 0.07, top: (h) => h > 105 };

  const UNDER = [
    { kind: 'box', on: 'valley', w: 210, l: 60, tall: 32 }, { kind: 'pyramid', on: 'valley', w: 170, l: 170, tall: 120 },
    { kind: 'halfcone', on: 'slope', w: 150, l: 90, tall: 60 }, { kind: 'box', on: 'valley', w: 150, l: 70, tall: 42 },
  ];
  const ROUND = [
    { kind: 'cylinder', on: 'top', w: 38, l: 38, tall: 130 }, { kind: 'pyramid', on: 'top', w: 130, l: 130, tall: 95 }, { kind: 'halfcone', on: 'slope', w: 170, l: 100, tall: 75 },
    { kind: 'cylinder', on: 'valley', w: 44, l: 44, tall: 155 }, { kind: 'box', on: 'valley', w: 180, l: 70, tall: 28 }, { kind: 'halfcone', on: 'slope', w: 140, l: 90, tall: 60 },
  ];
  const levelFor = { box: 6, pyramid: 9, cylinder: 6, halfcone: 40 };
  const addBuilding = (b, how) => {
    for (const l of shuffled) {
      if (!open(l, how) || links.indexOf(l) < 0 || Math.hypot(l.pa.x - l.pb.x, l.pa.z - l.pb.z) < 3200) continue;
      const L = Math.hypot(l.pa.x - l.pb.x, l.pa.z - l.pb.z);
      let f, vias, c;
      if (how === 'under') {
        f = seek(l, 1000, b.l / 2 + 60, (p, h) => {
          const y = H(p.x, p.z);
          if (!where[b.on](y, steepAt(p)) || !climbs(l, p, y, 0.055)) return Infinity;
          const r = range(foot(p, h, b.w, b.l)), a = range(strip(p, h, b.l / 2 + 80, [0]));
          return r > levelFor[b.kind] || a > 9 || trackOver(p.x, p.z, 99) < Infinity || !free(l.id, foot(p, h, b.w + 200, b.l + 200)) ? Infinity : r + a;
        });
        if (!f) continue;
        c = f.p;
        vias = [via(l, f.p, f.d, b.l + 100, { level: true })];
      } else {
        // p is where the road still heads for it, 540 m before its wall; the building stands straight ahead
        const off = b.l / 2 + 540;
        f = seek(l, 1100, 450, (p, h, d) => {
          const [x, z] = at(p, h, off), y = H(x, z), q = { x, z };
          if (!where[b.on](y, steepAt(q)) || !climbs(l, q, y, 0.055)) return Infinity;
          const r = range(foot(q, h, b.w, b.l));
          if (r > levelFor[b.kind] || trackOver(x, z, 99) < Infinity || !free(l.id, foot(q, h, b.w + 260, b.l + 260))) return Infinity;
          let g = 0; // (the kilometre before it should be a road that can lie there)
          for (let u = -480; u < 320; u += 80) { const e = Math.abs(H(...at(p, h, u + 80)) - H(...at(p, h, u))) / 80; if (e > 0.1 || !free(l.id, [at(p, h, u)])) return Infinity; g += e; }
          return r / 3 + g * 12;
        });
        if (!f) continue;
        const [x, z] = at(f.p, f.h, off);
        c = { x, z };
        // past it: on the side the land is most level with it, turned away a little
        const side = [1, -1].map((s) => {
          const [ax, az] = at(c, f.h, 40, s * (b.w / 2 + 118)), p = { x: Math.round(ax / C) * C, z: Math.round(az / C) * C };
          const e = [f.d, (f.d + s + 16) & 15, (f.d - s + 16) & 15].map((d) => ({ s, p, d, w: Math.abs(H(...at(p, DIR_H[d], 100)) - H(...at(p, DIR_H[d], -100))) + Math.abs(H(p.x, p.z) - H(f.p.x, f.p.z)) }));
          return e.sort((p, q) => p.w - q.w)[0];
        }).filter((q) => free(l.id, strip(q.p, DIR_H[q.d], 100, [-110, 0, 110], 50)) && bend({ x: at(f.p, f.h, 40)[0], z: at(f.p, f.h, 40)[1] }, f.d, { x: at(q.p, DIR_H[q.d], -60)[0], z: at(q.p, DIR_H[q.d], -60)[1] }, q.d)).sort((p, q) => p.w - q.w)[0];
        if (!side) continue;
        const k = Math.round(400 / (C * DIR_LEN[f.d])), back = { x: f.p.x - DIRS[f.d][0] * C * k, z: f.p.z - DIRS[f.d][1] * C * k };
        vias = [via(l, back, f.d, 80, {}), via(l, f.p, f.d, 80, {}), via(l, side.p, side.d, 80, {})];
      }
      settle(l, how, vias);
      const site = { plan: b, kind: b.kind, on: b.on, x: Math.round(c.x), z: Math.round(c.z), h: +f.h.toFixed(4), w: b.w, l: b.l, tall: b.tall, road: how, link: l };
      put(site);
      l.site = site;
      return;
    }
    missed.push(`${b.kind} ${how} ${b.on}`);
  };
  for (const [list, how] of [[UNDER, 'under'], [ROUND, 'round']]) for (const b of list) addBuilding(b, how);
  if (missed.length) say(`no place for: ${missed.join(', ')}`);

  // over a top: as many of the others as have one near
  let over = 0;
  for (const l of shuffled) {
    if (l.kind) continue;
    const f = seek(l, 1000, 40, (p, h) => {
      const y = H(p.x, p.z);
      if (y < 95 || y > 200 || !climbs(l, p, y, 0.075) || !free(l.id, [[p.x, p.z]])) return Infinity;
      const g = Math.abs(H(...at(p, h, 100)) - H(...at(p, h, -100))) / 200;
      return g > 0.06 ? Infinity : g * 60 + (190 - y) / 25;
    });
    if (f) { settle(l, 'top', [via(l, f.p, f.d, 80, { top: true })]); over++; }
  }
  const plain = links.filter((l) => !l.kind || l.kind === 'top').sort((p, q) => hash01(p.id, salt + 23) - hash01(q.id, salt + 23));
  for (const l of plain.slice(0, Math.round(links.length / 4))) l.cls = 'N-minor';
  say(`by kind: ${['terrace', 'pass', 'under', 'round', 'top', null].map((k) => `${k || 'plain'} ${links.filter((l) => l.kind === k).length}`).join(', ')}`);

  // ---------------------------------------------------------------- the links
  const placed = new Map(); // (every place of the links there are, by 100 m)
  const key = (x, z) => `${Math.floor(x / 100)},${Math.floor(z / 100)}`;
  /** Where a line comes too near another road or itself: [x, z], or null. */
  const tooNear = (l, row) => {
    for (let i = 0; i < row.length; i++) {
      const [x, z] = row[i], a = Math.floor(x / 100), b = Math.floor(z / 100);
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const q of placed.get(`${a + u},${b + v}`) || []) {
        if (Math.hypot(q.x - x, q.z - z) > 68) continue;
        if (![l.a, l.b].some((n) => (n === q.l.a || n === q.l.b) && Math.hypot(n.x - x, n.z - z) < 150)) return [x, z];
      }
      for (let j = i + 12; j < row.length; j++) if (Math.hypot(row[j][0] - x, row[j][1] - z) < 66) return [(row[j][0] + x) / 2, (row[j][1] + z) / 2];
    }
    return null;
  };
  /** Within m metres of a building's walls? */
  const inFoot = (b, x, z, m) => { const dx = x - b.x, dz = z - b.z, u = dx * Math.sin(b.h) + dz * Math.cos(b.h), v = dx * Math.cos(b.h) - dz * Math.sin(b.h); return Math.abs(u) < b.l / 2 + m && Math.abs(v) < b.w / 2 + m; };
  const UNDER_AT = 6.4; // the guideway's top at least this far over the land: a road passes below
  const tryLink = (l, o) => {
    const K = l.kind === 'pass' && o.pass ? PASS : N80, cell = 20, vias = o.bare ? [] : l.vias || [];
    // l's straight pieces in order, each from .a to .b
    const pieces = [{ a: [l.a.x, l.a.z], b: [l.pa.x, l.pa.z], d: l.da }, ...vias, { a: [l.pb.x, l.pb.z], b: [l.b.x, l.b.z], d: (l.db + 8) & 15 }];
    let pts = every(pieces[0].a, pieces[0].b, 10);
    const held = [];
    let run = lengthOf(pts);
    for (let k = 1; k < pieces.length; k++) {
      const p = pieces[k - 1].b, q = pieces[k].a, m = o.wide;
      const r = route({
        a: { x: p[0], z: p[1], d: pieces[k - 1].d }, b: { x: q[0], z: q[1], d: pieces[k].d }, cell, H, eager: 1.8, half: K === PASS ? 24 : 38, turn: K === PASS ? 10 : 16, sharp: K === PASS && o.sharp ? 45 : 0,
        box: [clamp(Math.min(p[0], q[0]) - m, -EDGE, EDGE), clamp(Math.max(p[0], q[0]) + m, -EDGE, EDGE), clamp(Math.min(p[1], q[1]) - m, -EDGE, EDGE), clamp(Math.max(p[1], q[1]) + m, -EDGE, EDGE)],
        extra: (x, z) => {
          const c = cellOf(x, z), w = own[c];
          let e = 0;
          if (w && w !== l.id) { if (!o.through || w < 0) return Infinity; e = 40; } // (through: to see who is in the way)
          if (l.site && !o.bare && inFoot(l.site, x, z, l.kind === 'round' ? 50 : 25)) return Infinity;
          for (const [a, b] of o.spots) if (Math.hypot(a - x, b - z) < 90) e += 2.5; // (where it went wrong before)
          if (beside[c]) e += 0.8; // (two roads side by side look like a mistake)
          if (gwY[c] < Infinity) return e + (gwY[c] - H(x, z) < UNDER_AT ? 9 : 2); // (over it, on a bridge, or under it)
          return e;
        },
        cost: (h0, h1, len, e) => { const g = Math.abs(h1 - h0) / len; return len * (1 + e + (g > o.easy ? (g - o.easy) * o.hard : 0)); },
      });
      if (!r) return { why: `no way for leg ${k} of ${pieces.length - 1}` };
      r.pts[0] = p; r.pts[r.pts.length - 1] = q;
      const line = smoothLine(r.pts, DIR_H[pieces[k - 1].d], DIR_H[pieces[k].d], { d: 10, reach: K.reach, minR: K.minR, ease: K.ease, stiff: 4 });
      if (!line) return { why: 'bends' };
      run += lengthOf(line);
      pts = pts.concat(line.slice(1));
      const own2 = every(pieces[k].a, pieces[k].b, 10), len = lengthOf(own2);
      if (k < pieces.length - 1) held.push({ s0: run, s1: run + len, v: pieces[k] });
      run += len;
      pts = pts.concat(own2.slice(1));
    }
    const L = lengthOf(pts), n = Math.round(L / 20), row = resample(pts, n, true), d = L / n;
    if (o.through) return { hit: new Set(row.map(([x, z]) => own[cellOf(x, z)]).filter((w) => w > 0 && w !== l.id)) };
    const near = tooNear(l, row);
    if (near) return { why: 'too near a road', spot: near };
    const want = row.map(([x, z]) => H(x, z) + UP), hi = [], lo = [], bridge = new Uint8Array(n + 1);
    // the guideway: under it where there is room, else over it
    for (let i = 0; i <= n; i++) {
      hi[i] = Infinity; lo[i] = -Infinity;
      if (trackOver(...row[i], 34) === Infinity) continue;
      let j = i, room = Infinity, most = -Infinity;
      while (j <= n && trackOver(...row[j], 34) < Infinity) { const y = trackOver(...row[j], 34); room = Math.min(room, y - want[j]); most = Math.max(most, y); j++; }
      for (let k = i; k < j; k++) { if (room > UNDER_AT - UP) { hi[k] = trackOver(...row[k], 34) - 5.45; lo[k] = -Infinity; } else { lo[k] = most + 5.45; hi[k] = Infinity; } }
      if (room <= UNDER_AT - UP) for (let k = Math.max(0, i - 25); k <= Math.min(n, j + 24); k++) bridge[k] = 1;
      i = j - 1;
    }
    const fix = new Array(n + 1).fill(NaN), lvA = l.a.type === 'ring' ? 345 : HUB.level + 4;
    for (let i = 0; i <= Math.ceil(lvA / d); i++) fix[i] = l.a.y;
    for (let i = 0; i <= Math.ceil((HUB.level + 4) / d); i++) fix[n - i] = l.b.y;
    const p = profile({ want, d, max: K.max, R: K.R, lo, hi, fix, flat: held.filter((q) => q.v.level).map((q) => [Math.floor(q.s0 / d) - 1, Math.ceil(q.s1 / d) + 1]) });
    if (p.off > 0.01) return { why: `heights (${p.off.toFixed(3)})` };
    const cut = Math.max(...p.y.map((y, i) => (bridge[i] ? 0 : Math.abs(y - want[i]))));
    if (cut > K.cut) {
      const i = p.y.findIndex((y, k) => !bridge[k] && Math.abs(y - want[k]) === cut);
      return { spot: row[i], why: `${(p.y[i] - want[i]).toFixed(0)} m off the land at ${(i * d).toFixed(0)} of ${L.toFixed(0)}${hi[i] < p.y[i] + 1 ? ', under the guideway' : ''}${held.map((q) => ` [${q.s0.toFixed(0)}-${q.s1.toFixed(0)}]`).join('')}` };
    }
    return { row, y: p.y, d, L, held, cut, pass: K === PASS };
  };
  const ORDER = { terrace: 0, pass: 1, under: 2, round: 2, top: 3 };
  const rank = (l) => (l.a.type === 'ring' ? -1 : ORDER[l.kind] ?? 4);
  const easier = [{ easy: 0.055, hard: 90, wide: 1500 }, { easy: 0.05, hard: 160, wide: 2200 }, { easy: 0.045, hard: 260, wide: 2600 }];
  const steeper = [{ pass: true, easy: 0.085, hard: 90, wide: 1500 }, { pass: true, easy: 0.07, hard: 160, wide: 2000 }, { pass: true, easy: 0.06, hard: 260, wide: 2200 }];
  const gone = [];
  const TRIES = 4, rips = new Map();
  /** Plan one link, putting a price on the places where it went wrong: what tryLink gives, or why not. */
  const find = (l, bare) => {
    let spot = null;
    const why = [], pass = l.kind === 'pass';
    for (const base of pass ? steeper : easier) {
      const spots = [];
      let sharp = true;
      for (let k = 0; k < TRIES; k++) {
        const got = tryLink(l, { ...base, bare, spots, sharp });
        if (got.row) return got;
        if (why[why.length - 1] !== got.why) why.push(got.why);
        spot = got.spot || spot;
        if (got.spot && !spots.some(([a, b]) => Math.hypot(a - got.spot[0], b - got.spot[1]) < 40)) spots.push(got.spot);
        else if (got.why === 'bends' && sharp) sharp = false;
        else break;
      }
    }
    return { why, spot };
  };
  /** Let l leave one of its hubs another way: the k-th other heading that is free there. */
  const swing = (l, e, k) => {
    const n = l[e], key = e === 'a' ? 'da' : 'db', was = l[key];
    if (n.type !== 'hub') return false;
    const rest = armsOf(n).filter((q) => q !== l).map((q) => (q.a === n ? q.da : q.db)), first = (l.first ??= {})[key] ??= was;
    const ways = [0, 1, -1, 2, -2, 3, -3, 4, -4].map((t) => (first + t + 16) & 15).filter((d) => rest.every((q) => turnTo(DIR_H[q], DIR_H[d]) >= HUB.apart) && !(n.stopTo != null && turnTo(DIR_H[d], n.stopTo) < 0.9));
    if (k >= ways.length) return false;
    l[key] = ways[k];
    settleArms(l);
    return true;
  };
  const settleArms = (l) => { forget(l.id); stubs(l); for (const v of l.vias || []) take({ id: l.id, r: APART + 20, pts: every(v.a, v.b, 20) }); };
  /** ...as long as it goes wrong near one of them. */
  const findAny = (l, bare) => {
    let best = findOne(l, bare);
    const way = (g) => g.L / Math.hypot(l.a.x - l.b.x, l.a.z - l.b.z);
    if (!best.row || way(best) < 1.75) return best;
    let da = l.da, db = l.db;
    for (const [e, k] of [['a', 1], ['b', 1], ['a', 2], ['b', 2], ['a', 3], ['b', 3]]) {
      if (!swing(l, e, k)) continue;
      const got = tryLink(l, { ...(l.kind === 'pass' ? steeper : easier)[0], bare, spots: [], sharp: l.kind === 'pass' });
      if (got.row && got.L < best.L - 250) { best = got; da = l.da; db = l.db; }
      l.da = da; l.db = db;
    }
    settleArms(l);
    return best;
  };
  const findOne = (l, bare) => {
    let got = find(l, bare);
    for (let turns = 0, k = { a: 0, b: 0 }; !got.row && turns < 8; turns++) {
      const e = got.spot ? ['a', 'b'].sort((p, q) => Math.hypot(l[p].x - got.spot[0], l[p].z - got.spot[1]) - Math.hypot(l[q].x - got.spot[0], l[q].z - got.spot[1]))[0] : turns % 2 ? 'a' : 'b';
      if (got.spot && Math.hypot(l[e].x - got.spot[0], l[e].z - got.spot[1]) > 1300) break;
      if (!swing(l, e, ++k[e])) { if (got.spot) break; continue; }
      const next = find(l, bare);
      got = next.row ? next : { ...next, spot: next.spot || got.spot };
    }
    return got;
  };
  /** Take up the links that wall l in, to plan them again after it. */
  const rip = (l) => {
    const got = tryLink(l, { ...(l.kind === 'pass' ? steeper : easier)[2], bare: !l.kind || l.kind === 'top', spots: [], sharp: false, through: true });
    const hit = [...(got.hit || [])].map((id) => links.find((q) => q.id === id));
    if (!hit.length || hit.some((q) => !q || !q.row || (rips.get(q) || 0) > 2)) return false;
    for (const q of hit) {
      rips.set(q, (rips.get(q) || 0) + 1);
      if (TELL) say(`link ${q.a.id}-${q.b.id} taken up for ${l.a.id}-${l.b.id}`);
      for (const [k, list] of placed) placed.set(k, list.filter((e) => e.l !== q));
      q.row = null;
      if (!q.kind) q.kind = q.vias && q.vias.length ? 'top' : null;
      forget(q.id);
      stubs(q);
      for (const v of (q.kind && q.vias) || []) take({ id: q.id, r: APART + 20, pts: every(v.a, v.b, 20) });
      todo.add(q);
    }
    return true;
  };
  const company = () => {
    beside.fill(0);
    for (const l of links) for (const [x, z] of (l.row || []).filter((_, i) => i % 5 === 0)) {
      if (Math.min(Math.hypot(x - l.a.x, z - l.a.z), Math.hypot(x - l.b.x, z - l.b.z)) < 300) continue;
      for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) if (i * i + j * j <= 85) beside[cellOf(x + i * C, z + j * C)] = 1;
    }
  };
  const todo = new Set(links);
  while (todo.size) {
    const l = [...todo].sort((p, q) => rank(p) - rank(q) || p.id - q.id)[0];
    let got = l.kind === 'top' ? find(l, false) : findAny(l, false);
    const straightOn = Math.hypot(l.a.x - l.b.x, l.a.z - l.b.z);
    if (got.row && l.kind === 'top' && got.L > 1.75 * straightOn) { // (over the top, but not at any price)
      const was = [l.da, l.db], other = findAny(l, true);
      if (other.row && other.L < got.L - 600) { got = other; l.kind = null; } else { [l.da, l.db] = was; settleArms(l); }
    }
    if (!got.row && l.kind === 'top') { got = findAny(l, true); if (got.row) l.kind = null; }
    if (!got.row && !can(l) && rip(l)) got = findAny(l, !l.kind || l.kind === 'top');
    if (!got.row && l.kind === 'terrace' && (l.bad ??= []).push(l.vias[0]) < 5) {
      strip0(l);
      if (terrace(l)) continue;
      l.kind = 'terrace';
    }
    if (!got.row && l.kind && l.kind !== 'top' && l.a.type === 'hub') {
      // what it should go by doesn't fit here: somewhere else, and this link goes its own way later
      const { kind, site } = l;
      if (TELL) say(`${kind} moves from link ${l.a.id}-${l.b.id}: ${got.why.slice(0, 3).join('; ')}`);
      (l.refused ??= []).push(kind);
      if (site) sites.splice(sites.indexOf(site), 1);
      strip0(l);
      if (kind === 'terrace') moreTerraces();
      else if (kind === 'pass') morePasses();
      else addBuilding(site.plan, kind);
      continue;
    }
    todo.delete(l);
    if (!got.row) {
      say(`link ${l.a.id}-${l.b.id} (${l.kind || 'plain'}): ${got.why.join('; ')}`);
      if (!can(l)) throw new Error('and it cannot be missed');
      gone.push(l);
      drop(l);
      forget(l.id);
      continue;
    }
    Object.assign(l, got);
    company();
    take({ id: l.id, r: APART, pts: resample(l.row, l.row.length * 2, true), hubs: [l.a, l.b].filter((n) => n.type === 'hub') });
    for (const [x, z] of l.row) { const k = key(x, z); if (!placed.has(k)) placed.set(k, []); placed.get(k).push({ x, z, l }); }
  }
  const round = links.map((l) => l.L / Math.hypot(l.a.x - l.b.x, l.a.z - l.b.z)).sort((p, q) => p - q);
  say(`a link is ${round[round.length >> 1].toFixed(2)} times as long as the straight line, ${round.filter((v) => v > 2).length} of them more than twice, the worst ${round.at(-1).toFixed(1)}`);
  say(`${links.length} links, ${(links.reduce((s, l) => s + l.L, 0) / 1000).toFixed(0)} km; ${gone.length} given up; deepest ${Math.max(...links.map((l) => l.cut)).toFixed(1)} m`);

  // ---------------------------------------------------------------- the buildings that only stand far off
  const roadD = (x, z, r) => { for (const [k, list] of placed) { const [a, b] = k.split(',').map(Number); if (Math.abs(a * 100 + 50 - x) > r + 100 || Math.abs(b * 100 + 50 - z) > r + 100) continue; for (const q of list) if (Math.hypot(q.x - x, q.z - z) < r) return true; } return trackNear(x, z, r); };
  const trackNear = (x, z, r) => tracks.some((t) => t.row.some(([a, b]) => Math.hypot(a - x, b - z) < r));
  const FAR = [
    { kind: 'pyramid', on: 'top', w: 150, l: 150, tall: 140 }, { kind: 'cylinder', on: 'slope', w: 40, l: 40, tall: 110 }, { kind: 'halfcone', on: 'slope', w: 200, l: 120, tall: 95 },
    { kind: 'cylinder', on: 'top', w: 34, l: 34, tall: 100 }, { kind: 'halfcone', on: 'slope', w: 160, l: 100, tall: 70 }, { kind: 'pyramid', on: 'top', w: 120, l: 120, tall: 90 },
  ];
  for (const b of FAR) {
    let best = null;
    for (let k = 0; k < 4000; k++) {
      const p = { x: Math.round((rng() - 0.5) * 30000), z: Math.round((rng() - 0.5) * 30000) }, y = H(p.x, p.z), g = steepAt(p);
      if (!where[b.on](y, g) || toLine(clear, p.x, p.z) < 900 || sites.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 4000)) continue;
      // (its back is to the slope: a half cone looks out down it)
      const h = b.kind === 'halfcone' ? Math.atan2(H(p.x - 80, p.z) - H(p.x + 80, p.z), H(p.x, p.z - 80) - H(p.x, p.z + 80)) : rng() * Math.PI;
      const r = range(foot(p, h, b.w, b.l));
      if (r > levelFor[b.kind]) continue;
      const w = r / levelFor[b.kind] + Math.hypot(p.x, p.z) / 20000 - y / 150;
      if (best && w >= best.w0) continue;
      if (roadD(p.x, p.z, 260 + b.w / 2)) continue;
      best = { ...p, h, w0: w };
    }
    if (!best) { missed.push(`${b.kind} far ${b.on}`); continue; }
    put({ kind: b.kind, on: b.on, x: best.x, z: best.z, h: +best.h.toFixed(4), w: b.w, l: b.l, tall: b.tall, road: null });
  }
  say(`${sites.length} large buildings: ${['valley', 'slope', 'top'].map((k) => `${sites.filter((s) => s.on === k).length} ${k}`).join(', ')}${missed.length ? `; missed: ${missed.join(', ')}` : ''}`);
  return { salt, rarePts, nodes, links, tracks, stops, sites, N, S, yN, yS };
}

// ------------------------------------------------------------------ the file
/** What farMap.js reads. `lib` is farMap.js itself: it can only be loaded once there is a file. */
async function write(m, file) {
  if (!existsSync('src/farMap.json')) writeFileSync('src/farMap.json', JSON.stringify({ salt: m.salt, rare: [], motorways: [{ pts: valley }] }));
  const { pack, unpack, MapLine } = await import('../src/farMap.js');
  const nameOf = new Map(m.nodes.map((n) => [n, n.id])), r1 = (v) => +v.toFixed(1), r3 = (v) => +v.toFixed(3);
  const rows = (row, y) => pack(row.map(([x, z], i) => [x, y[i], z]));
  const links = m.links.map((l, id) => {
    l.no = id;
    const p = rows(l.row, l.y), line = new MapLine(unpack(p)), k = line.L / l.L;
    const out = { id, a: nameOf.get(l.a), b: nameOf.get(l.b), cls: l.cls, ...(l.pass && { pass: true }) };
    const t = l.held.find((h) => h.v.terrace);
    if (t) out.terrace = [r1(t.s0 * k + 25), r1(t.s1 * k - 25)] // (the bends begin a place earlier);
    out.bends = sharpBends(line);
    out.p = p;
    return out;
  });
  const tracks = m.tracks.map((t) => ({ id: t.name, from: t.name === 'shared' ? 'join' : 'split', to: t.name === 'shared' ? 'split' : 'join', follows: null, p: rows(t.row, t.y) }));
  const map = {
    version: 1, salt: m.salt, half: HALF, rare: m.rarePts,
    motorways: [{ id: 'home', pts: valley }],
    hubs: m.nodes.map((n) => ({ id: n.id, type: n.type, ...(n.sg && { sg: n.sg }), x: n.x, z: n.z, y: r3(n.y) })),
    links,
    guideway: {
      apart: 12, // (m between the two directions' lines; the file's line runs in the middle)
      nodes: [{ id: 'split', x: m.N.x, z: m.N.z, h: 0, y: r3(m.yN) }, { id: 'join', x: m.S.x, z: m.S.z, h: 0, y: r3(m.yS) }],
      loops: [['shared', 'left'], ['shared', 'right']],
      tracks,
    },
    stops: m.stops.map((s, id) => ({ id, track: s.track, s: s.s, len: s.len, hub: nameOf.get(s.hub.node), x: s.x, z: s.z, h: +s.h.toFixed(4), y: s.y })),
    sites: m.sites.map((s, id) => ({ id, kind: s.kind, on: s.on, x: s.x, z: s.z, h: s.h, w: s.w, l: s.l, tall: s.tall, y: s.y, road: s.road, ...(s.link && { link: s.link.no }), ...(s.track && { track: s.track, s: s.trackS }) })),
    viewpoints: [],
  };
  map.viewpoints = viewpoints(map, makeLand({ salt: map.salt, rare: map.rare, valley: map.motorways[0].pts }), map.links.map((l) => new MapLine(unpack(l.p))), { half: BAY_HALF });
  say(`${map.viewpoints.length} viewpoints, a lay-by at ${map.viewpoints.filter((v) => v.bay).map((v) => `link ${v.link}, ${v.s} m`).join('; ')}`);
  Object.assign(map, await ways(map));
  await sights(map);
  return save(map, file);
}

/** { hops, gates }: tools/lib/guideWays.js, each part on a thread of its own (none changes another). */
async function ways(map) {
  const jobs = [{ stops: [] }, ...map.stops.map((s) => ({ hops: false, stops: [s.id] }))], out = [];
  let next = 0;
  const one = async () => {
    while (next < jobs.length) {
      const i = next++;
      out[i] = await new Promise((ok, no) => {
        const w = new Worker(new URL('./lib/guideWaysWorker.js', import.meta.url), { workerData: { map, only: jobs[i] } });
        w.once('message', ok);
        w.once('error', no);
      });
      out[i].said.forEach((t) => say(t));
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, Math.max(1, availableParallelism() - 2)) }, one));
  return { hops: out[0].hops, gates: out.slice(1).flatMap((o) => o.gates) };
}

/** The lakes, turbines and terraces along the guideway: tools/lib/guideSights.js. */
async function sights(map) {
  map.sights = (await import('./lib/guideSights.js')).guideSights(map);
  const n = (k) => map.sights.filter((v) => v.kind === k).length;
  say(`${map.sights.length} sights along the guideway: ${n('sails')} lakes, ${n('turbines')} rows of turbines, ${n('terraces')} terraces`);
}

function save(map, file) {
  // one line a thing: a change of the map shows where it is
  const list = (a) => `[\n${a.map((v) => JSON.stringify(v)).join(',\n')}\n]`;
  const text = `{\n${Object.entries(map).map(([k, v]) => `${JSON.stringify(k)}: ${k === 'guideway' ? `{"apart": ${v.apart}, "loops": ${JSON.stringify(v.loops)}, "nodes": ${list(v.nodes)}, "tracks": ${list(v.tracks)}}` : Array.isArray(v) && v.length ? list(v) : JSON.stringify(v)}`).join(',\n')}\n}\n`;
  if (file) { writeFileSync(file, text); say(`${file}: ${(text.length / 1000).toFixed(0)} kB`); }
  return text;
}

if (process.argv.includes('--views')) {
  const map = JSON.parse(readFileSync(FILE, 'utf8')), { unpack, MapLine } = await import('../src/farMap.js');
  map.viewpoints = viewpoints(map, makeLand({ salt: map.salt, rare: map.rare, valley: map.motorways[0].pts }), map.links.map((l) => new MapLine(unpack(l.p))), { half: BAY_HALF });
  console.log(`${map.viewpoints.length} viewpoints, a lay-by at ${map.viewpoints.filter((v) => v.bay).map((v) => `link ${v.link}, ${v.s} m`).join('; ')}`);
  save(map, FILE);
} else if (process.argv.includes('--ways')) {
  const map = JSON.parse(readFileSync(FILE, 'utf8'));
  Object.assign(map, await ways(map));
  await sights(map);
  save(map, FILE);
} else if (process.argv.includes('--same')) {
  const text = await write(plan(JSON.parse(readFileSync('src/farMap.json', 'utf8')).salt), null);
  const same = text === readFileSync('src/farMap.json', 'utf8').replace(/\r\n/g, '\n');
  console.log(same ? 'PASS A8: planned again, the same file to the last digit' : 'FAIL A8: planned again, the file differs');
  process.exitCode = same ? 0 : 1;
} else {
  const made = process.argv.includes('--picture') ? null : plan(salt);
  if (arg('until')) process.exit(0);
  if (made) await write(made, FILE);
  mkdirSync('runs/landmap', { recursive: true });
  const { drawMap } = await import('./lib/mapPicture.js');
  const png = `runs/landmap/${FILE === 'src/farMap.json' ? 'map' : `map-${salt}`}.png`;
  await drawMap(JSON.parse(readFileSync(FILE, 'utf8')), png);
  say(png);
}
