// F-48, the high land, build E: how the guideway's two directions part, meet and come down to the hubs. The two
// lines lie GW 6 m either side of the map's own (you ride on the right). This finds, on a map that has its roads
// and tracks already and changes none of them:
//  - the two `hops`: at each end of the piece the loops share, one direction's way to one loop has to cross the
//    other direction's way back from the other. It parts a little earlier and goes over it;
//  - at every stop, for one direction (the side of the line away from the hub first: it is the open one): a
//    gatehouse on nearly level land, the N-road to it from the hub, under or over the line, and the ramps: `off`
//    from the line down to the gatehouse, `on` from there up to the line.
// A ramp parts from its line gently and runs straight, or beside the line, while the car slows; it takes one bend
// and comes in straight; it goes over the roads it meets. For tools/landmap.js (--ways: under a minute).
import { MapLine, curveAt, pack, unpack } from '../../src/farMap.js';
import { toLine } from '../../src/farLand.js';
import { clamp, wrapAngle } from '../../src/util.js';
import { DIRS, DIR_H, DIR_LEN, lengthOf, nearestDir, profile, resample, route, sharpBends, smoothLine, turnTo } from './roadPlanner.js';

// (the links' own numbers and tries: tools/landmap.js; a gatehouse's road is a pass only where nothing else goes)
const N80 = { max: 0.077, R: 1700, minR: 116, reach: 36, ease: 60, cut: 13, half: 38, turn: 16 }, PASS = { max: 0.115, R: 1650, minR: 48, reach: 26, ease: 45, cut: 15, half: 24, turn: 10 };
const WAYS = [{ K: N80, easy: 0.055, hard: 90, wide: 900 }, { K: N80, easy: 0.045, hard: 260, wide: 1500 }, { K: PASS, easy: 0.07, hard: 160, wide: 1500 }];
export const SIDE = 6; // m, a direction's line beside the map's
const STEP = 20;
const V2 = (200 / 3.6) ** 2, G2 = (80 / 3.6) ** 2, ACC = 1.5;
const PUSH = 0.85 + 9.81 * Math.tan((7.5 * Math.PI) / 180); // m/s2 of bend a banked track may ask
const RISE = { max: 0.0435, R: 5150 }; // (a little inside the rules: 4.5% and 5,000 m)
const HOP_R = 6400; // m (rounder: its curve through the places is a little sharper than they are)
const CLEAR = 5.6; // m between a ramp's top and the top of what passes below
const UP = 0.37; // an N-road's asphalt over the land

/** One direction of a track, or a row of them, as places every 2 m: { t, x, z, h, k, y }, `h` the way it is ridden. */
export function directed(line, dir) {
  const out = [];
  for (let i = 0; i <= line.L / 2; i++) {
    const s = dir > 0 ? i * 2 : line.L - i * 2, p = line.sample(s, {});
    const h = dir > 0 ? p.h : p.h + Math.PI, k = dir * line.pk[(s - line.sStart) / 2];
    // (to its right: -cos h, sin h)
    out.push({ s, x: p.x - Math.cos(h) * SIDE, z: p.z + Math.sin(h) * SIDE, h, k: k / (1 + k * SIDE), y: line.yAt(s) });
  }
  return along(out);
}
function along(pts) {
  let t = 0;
  pts.forEach((p, i) => { if (i) t += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z); p.t = t; });
  return pts;
}

/** The height of a row of places ({ x, z, y }) beside (x, z), whose nearest is place j: between the two it lies between. */
function heightBy(row, j, x, z) {
  const p = row[Math.max(0, j - 1)], q = row[Math.min(row.length - 1, j + 1)], ux = q.x - p.x, uz = q.z - p.z, d2 = ux * ux + uz * uz;
  return d2 ? p.y + (q.y - p.y) * clamp(((x - p.x) * ux + (z - p.z) * uz) / d2, 0, 1) : row[j].y;
}

/** Control points whose curve runs through `pts` ([x, y, z], evenly spaced). */
export function through(pts) {
  const c = pts.map((p) => [...p]), o = new Float64Array(9);
  for (let k = 0; k < 14; k++) {
    const e = pts.map((p, i) => (curveAt(c, i, o), [p[0] - o[0], p[1] - o[1], p[2] - o[2]]));
    e.forEach((d, i) => d.forEach((v, q) => (c[i][q] += v)));
  }
  return c;
}

/** A row of places by steps of 2 m from curvatures: from (x, z) heading h, `parts` [[length, k0, k1]]. */
function draw(x, z, h, parts) {
  const out = [{ x, z, h, k: parts[0][1] }];
  for (const [len, k0, k1] of parts) {
    const n = Math.max(1, Math.round(len / 2)), d = len / n;
    for (let i = 0; i < n; i++) {
      const k = k0 + ((k1 - k0) * (i + 0.5)) / n, m = h + (k * d) / 2;
      x += Math.sin(m) * d; z += Math.cos(m) * d; h += k * d;
      out.push({ x, z, h, k: k0 + ((k1 - k0) * (i + 1)) / n });
    }
  }
  return out;
}

/** `only`: { hops, stops } to plan a part of it (stops lie kilometres apart: none changes another). */
export function guideWays(map, exact, say = () => {}, only = {}) {
  // (the land from a grid of 10 m while it searches: a few dm off at most, and maptest measures the real one)
  const grid = new Map(), node = (i, j) => { const k = i * 100003 + j; let v = grid.get(k); if (v === undefined) grid.set(k, (v = exact(i * 10, j * 10))); return v; };
  const land = (x, z) => { const u = x / 10, v = z / 10, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; return (node(i, j) * (1 - a) + node(i + 1, j) * a) * (1 - b) + (node(i, j + 1) * (1 - a) + node(i + 1, j + 1) * a) * b; };
  const tracks = Object.fromEntries(map.guideway.tracks.map((t) => [t.id, new MapLine(unpack(t.p))]));
  const links = map.links.map((l) => ({ l, line: new MapLine(unpack(l.p)) }));
  const at = (p, h, a, left = 0) => [p.x + Math.sin(h) * a + Math.cos(h) * left, p.z + Math.cos(h) * a - Math.sin(h) * left];
  // what stands where, by 100 m: roads (with their height) and the guideway
  const near = new Map(), put = (kind, id, x, z, y) => { const k = `${Math.floor(x / 100)},${Math.floor(z / 100)}`; if (!near.has(k)) near.set(k, []); near.get(k).push({ kind, id, x, z, y }); };
  const by = (x, z, r, fn) => { const n = Math.ceil(r / 100), a = Math.floor(x / 100), b = Math.floor(z / 100); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const q of near.get(`${a + i},${b + j}`) || []) { const d = Math.hypot(q.x - x, q.z - z); if (d < r) fn(q, d); } };
  for (const { l, line } of links) for (let s = 0; s <= line.L; s += 8) { const p = line.sample(s, {}); put('road', l.id, p.x, p.z, line.yAt(s)); }
  for (const [id, line] of Object.entries(tracks)) for (let s = 0; s <= line.L; s += 8) { const p = line.sample(s, {}); put('track', id, p.x, p.z, line.yAt(s)); }
  const inSite = (x, z, m) => map.sites.some((b) => Math.hypot(b.x - x, b.z - z) < Math.hypot(b.w, b.l) / 2 + m);
  const pack3 = (rows, y) => rows.map(([x, z], i) => [x, y[i], z]);
  /** The highest land under a deck here. */
  const under = (p) => Math.max(...[-4, 0, 4].map((v) => land(...at(p, p.h, 0, v))));

  // ---------------------------------------------------------------- the hops
  /** [name, direction, the track it leaves, the one it goes to, the one whose other direction it must cross] */
  const HOPS = [['up', 1, 'shared', 'left', 'right'], ['down', -1, 'shared', 'right', 'left']];
  const hops = (only.hops === false ? [] : HOPS).map(([id, dir, a, b, c]) => {
    const A = directed(tracks[a], dir), B = directed(tracks[b], dir), X = directed(tracks[c], -dir), N = A[A.length - 1].t;
    const row = [...A, ...B.slice(1).map((p) => ({ ...p, t: p.t + N, b: true }))];
    const get = (t) => row[clamp(Math.round(t / 2), 0, row.length - 1)]; // (near enough: made even below)
    let best = null;
    const tries = [];
    for (let from = 700; from >= 300; from -= 20) for (const len of [260, 300, 340, 400]) for (const back of [260, 320, 400]) for (const len2 of [560, 640, 760, 900, 1100]) tries.push([from, len, back, len2]);
    tries.sort((p, q) => p[0] + p[2] + p[3] - q[0] - q[2] - q[3]);
    for (const [from, len, back, len2] of tries) {
      if (best?.ok && from + back + len2 > best.cost) break; // (shortest first)
      const ease = (u) => { const w = clamp(u, 0, 1); return w * w * w * (w * (w * 6 - 15) + 10); };
      // left by SIDE: to the middle between both directions, and back to its own side past the crossing
      const lat = (t) => SIDE * (ease((t - (N - from)) / len) - ease((t - N - back) / len2));
      const t0 = N - from - 60, t1 = N + back + len2 + 60, pts = [];
      for (let t = t0; t <= t1; t += 2) { const p = get(t), [x, z] = at(p, p.h, 0, lat(t)); pts.push({ x, z, y: p.y, on: lat(t) === 0 ? 0 : lat(t) }); }
      const n = Math.round(lengthOf(pts.map((p) => [p.x, p.z])) / STEP), line = resample(pts.map((p) => [p.x, p.z]), n * 10, true);
      let sharp = 0;
      for (let i = 20; i < line.length - 20; i++) { const [p, q, r] = [line[i - 20], line[i], line[i + 20]]; sharp = Math.max(sharp, Math.abs(wrapAngle(Math.atan2(r[0] - q[0], r[1] - q[1]) - Math.atan2(q[0] - p[0], q[1] - p[1]))) / (Math.hypot(r[0] - p[0], r[1] - p[1]) / 2)); }
      if (V2 * sharp > PUSH) { if (!best || (best.bend && sharp < best.sharp)) best = { bend: true, sharp }; continue; }
      const rowXZ = line.filter((_, i) => i % 10 === 0), d = lengthOf(line) / n;
      const base = rowXZ.map(([x, z]) => { let e = Infinity, b = 0; pts.forEach((p, i) => { const q = (p.x - x) ** 2 + (p.z - z) ** 2; if (q < e) { e = q; b = i; } }); return { y: heightBy(pts, b, x, z), f: pts[b].on }; });
      const lo = rowXZ.map(([x, z], i) => { let m = base[i].y; for (const q of X) if (Math.hypot(q.x - x, q.z - z) < 5.2) m = Math.max(m, q.y + CLEAR); return m; });
      // (level with the line until the two decks have parted, and again where it comes back to it)
      const last = base.length - 1, fix = base.map(({ y, f }, i) => (f < 4.8 && (i * d < from) ? y : f < 0.02 && i * d > from ? y : NaN));
      fix[last] = base[last].y; fix[last - 1] = base[last - 1].y; fix[last - 2] = base[last - 2].y;
      const p = profile({ want: base.map((q) => q.y), d, max: RISE.max, R: HOP_R, lo, fix });
      if (!(p.off <= 0.004)) { if (!best || !best.ok) { if (!best || best.bend || p.off < best.off) best = { off: p.off }; } continue; }
      const cost = from + back + len2 + V2 * sharp * 100;
      if (!best || !best.ok || cost < best.cost) best = { ok: true, cost, from, len, back, len2, rowXZ, y: p.y, t0, t1, N, sharp };
    }
    if (!best?.ok) throw new Error(`the hop ${id}: no way over (${JSON.stringify(best)})`);
    say(`hop ${id}: parts ${best.from} m before the split, back on its line ${best.back + best.len2} m past it, at most ${Math.max(...best.y.map((y, i) => y - land(...best.rowXZ[i]))).toFixed(0)} m over the land`);
    const s0 = get(best.t0), s1 = get(best.t1);
    return { id, dir, from: a, s0: s0.s, to: b, s1: s1.s, p: pack(through(pack3(best.rowXZ, best.y))) };
  });

  // ---------------------------------------------------------------- the ramps
  // where a ramp may part (or, ridden the other way, come in): [ahead of the stop, m]
  const GATE = 60, RUN = 1130; // m straight before the gatehouse; m along a ramp before it has slowed to 80
  /** The part of a ramp beside its line: from place i on, right or left (`sg` -1, 1), until it has turned `turn` rad away. */
  const part = (L, i, sg, turn, R) => {
    const ease = 160, out = [];
    let w = 0, a = 0, u = 0;
    for (let j = i; j < L.length; j++) {
      const p = L[j], k = Math.min(1, u / ease) * Math.min(1, Math.max(0, (turn - a) / 0.03)) / R;
      const sharp = Math.abs(p.k + sg * k);
      if (V2 * sharp > PUSH) return null;
      const [x, z] = at(p, p.h, 0, sg * w);
      out.push({ x, z, h: p.h + sg * a, y: p.y, w });
      if (a > turn * 0.985 && u > 420) return out;
      a += k * 2; w += Math.tan(a) * (1 - sg * w * p.k) * 2; u += 2; // (so its heading is the way it goes)
    }
    return null;
  };
  /** The same, but it stays beside its line, `BESIDE` m off its middle and as high, for `run` m: there it slows. */
  const BESIDE = 9.5, PART = 460;
  const beside = (L, i, sg, run) => {
    const out = [], n = run / 2;
    if (i + n >= L.length) return null;
    for (let j = 0; j <= n; j++) {
      const p = L[i + j], u = clamp((j * 2) / PART, 0, 1), w = BESIDE * u * u * u * (u * (u * 6 - 15) + 10), dw = (BESIDE * 30 * u * u * (1 - u) * (1 - u)) / PART;
      const bend = Math.abs(p.k + (sg * BESIDE * 60 * u * (1 - u) * (1 - 2 * u)) / PART ** 2);
      const v2 = Math.max(G2, V2 - 2 * ACC * 0.94 * Math.max(0, j * 2 - 260));
      if (v2 * bend > PUSH) return null;
      const [x, z] = at(p, p.h, 0, sg * w);
      out.push({ x, z, h: p.h + sg * dw, k: p.k, y: p.y, w, flat: true });
    }
    // (then out of the line's own bend)
    const q = out[out.length - 1];
    return [...out, ...draw(q.x, q.z, q.h, [[Math.max(60, Math.abs(q.k) * 240000), q.k, 0]]).slice(1)];
  };
  /**
   * From a line ridden along L to a gatehouse at g, arriving heading `to`: { pts, len } or null. `sg`: the side it
   * parts on. (The way on is the same thing ridden backwards.)
   */
  const ramp = (P, g, to, sg) => {
    const e = P[P.length - 1], de = wrapAngle(to - e.h), turn = Math.abs(de);
    if (turn < 0.25 || turn > 2.35) return null;
    const s = Math.sign(de), sx = Math.sin(e.h), cx = Math.cos(e.h), sg2 = Math.sin(to), cg = Math.cos(to);
    // where the two straights cross: e + a (sx, cx) = g - b (sg2, cg)
    const dx = g.x - e.x, dz = g.z - e.z, det = sx * cg - cx * sg2;
    const a = (dx * cg - dz * sg2) / det, b = (sx * dz - cx * dx) / det;
    if (a < 80 || b < GATE + 120) return null;
    const before = P.length * 2;
    for (const R of [700, 550, 450, 380, 320, 285]) {
      const tr = Math.max(80, R * 0.3), arc = turn * R - tr;
      if (arc < 20) continue;
      const shift = (tr * tr) / (24 * R), T = (R + shift) * Math.tan(turn / 2) + tr / 2;
      if (b > T + 800) return null;
      if (b < T + GATE || a < T + 40) continue;
      // (slow enough for the bend when it gets there)
      const v2 = Math.max(G2, V2 - 2 * ACC * 0.94 * (before + a - T + tr * 0.5 - 260));
      if (v2 / R > PUSH) continue;
      const about = before + a - T + arc + 2 * tr + b - T;
      if (about < RUN + 60) continue;
      return { len: about, R, build: () => {
      const pts = draw(e.x, e.z, e.h, [[a - T, 0, 0], [tr, 0, s / R], [arc, s / R, s / R], [tr, s / R, 0], [b - T, 0, 0]]);
      const q = pts[pts.length - 1];
      if (Math.hypot(q.x - g.x, q.z - g.z) > 0.8) return null;
      // (the last centimetres of the drawing's own steps, spread over the whole)
      const free = [...P, ...pts.slice(1)], n = free.length - P.length, ex = g.x - q.x, ez = g.z - q.z;
      for (let i = 0; i <= n; i++) { const w = (i / n) ** 2 * (3 - 2 * (i / n)), o = free[P.length - 1 + i]; free[P.length - 1 + i] = { ...o, x: o.x + ex * w, z: o.z + ez * w }; }
      const len = lengthOf(free.map((p) => [p.x, p.z]));
      if (len < RUN + 60) return null;
      return { pts: free, len, R, flat: b - T };
      } };
    }
    return null;
  };
  /** m between a place on one ramp and the other ramp, as far from the gatehouse. */
  const fanned = (o, left, x, z) => { let m = Infinity; const u = o.row.length - 1 - left / o.d; for (let k = -2; k <= 2; k += 0.1) { const v = clamp(u + k, 0, o.row.length - 1), a = Math.min(o.row.length - 2, Math.floor(v)), [p, q] = [o.row[a], o.row[a + 1]]; m = Math.min(m, Math.hypot(p[0] + (q[0] - p[0]) * (v - a) - x, p[1] + (q[1] - p[1]) * (v - a) - z)); } return m; };
  const R1 = 2000; // m round the hub
  const LOW = 300; // m from a gatehouse on it is still coming off the ground
  /** The heights of a ramp, from the line down (or up) to the gatehouse: { rows, y, over } or why not. */
  const heights = (r, gy, like = null) => {
    const flat = r.pts.map((p) => [p.x, p.z]), n = Math.round(r.len / STEP), row = resample(flat, n, true), d = r.len / n;
    const lo = [], want = [], fix = new Array(n + 1).fill(NaN);
    let j = 0, over = 0, crossed = 0;
    for (let i = 0; i <= n; i++) {
      const [x, z] = row[i];
      while (j + 1 < r.pts.length && Math.hypot(r.pts[j + 1].x - x, r.pts[j + 1].z - z) <= Math.hypot(r.pts[j].x - x, r.pts[j].z - z)) j++;
      const p = r.pts[j], g = under({ x, z, h: p.h }), left = (n - i) * d;
      lo[i] = g + 0.25 + 3.2 * clamp((left - 60) / (LOW - 60), 0, 1);
      want[i] = Math.max(lo[i], g + 6);
      if (p.w != null) { const y = heightBy(r.pts, Math.min(j, r.pts.findLastIndex((q) => q.w != null) - 1), x, z); want[i] = y; if (p.w < 5.2) fix[i] = y; if (p.w < 5.2) lo[i] = -Infinity; }
      let hit = false;
      by(x, z, 24, (q, e) => { if (q.kind === 'road' && e < 13 && lo[i] > -Infinity) { lo[i] = Math.max(lo[i], q.y + CLEAR); hit = true; } });
      if (hit && Number.isNaN(fix[i])) crossed++;
      if (left <= GATE - 10) { fix[i] = gy; lo[i] = -Infinity; }
      // (beside the other one, before the gatehouse: as high as that)
      if (like && left > GATE - 10 && left < Math.min(r.flat, like.flat) + 300 && like.row.some(([a, b]) => Math.hypot(a - x, b - z) < 11.5) && fanned(like, left, x, z) < 5.6) { const u = like.row.length - 1 - left / like.d, a = Math.floor(u); fix[i] = like.y[a] + ((like.y[a + 1] ?? like.y[a]) - like.y[a]) * (u - a); lo[i] = -Infinity; }
      if (Number.isFinite(fix[i])) want[i] = fix[i];
    }
    // (as low as it goes: `want` is what is below it, the rules lift it)
    // (once it is down to 80 it may bend and climb more)
    const max = want.map((_, i) => (i * d > RUN ? 0.075 : r.pts[Math.min(r.pts.length - 1, Math.round((i * d) / 2))].w < 5.2 ? RISE.max : 0.06)), R = want.map((_, i) => (i * d > RUN ? 1800 : RISE.R));
    // (cheap first: can those slopes join what is fixed and clear what is below at all?)
    let up = Infinity, down = -Infinity;
    const top = new Float64Array(n + 1), low = new Float64Array(n + 1);
    for (let i = 0; i <= n; i++) { const g = max[i] * d, f = Number.isFinite(fix[i]); up = Math.min(up + g, f ? fix[i] : Infinity); down = Math.max(down - g, f ? fix[i] : lo[i]); top[i] = up; low[i] = down; }
    up = Infinity; down = -Infinity;
    for (let i = n; i >= 0; i--) { const g = max[i] * d, f = Number.isFinite(fix[i]); up = Math.min(up + g, f ? fix[i] : Infinity); down = Math.max(down - g, f ? fix[i] : lo[i]); if (Math.max(low[i], down) > Math.min(top[i], up) + 0.01) return { off: 99 }; }
    const p = profile({ want, d, max, R, lo, fix });
    if (!(p.off <= 0.004)) return { off: p.off };
    p.y.forEach((y, i) => (over = Math.max(over, y - land(...row[i]))));
    return { row, y: p.y, over, crossed, d };
  };

  // ---------------------------------------------------------------- the stops
  const C = 20, EDGE = map.half - 600, valley = map.motorways[0].pts, gates = [];
  for (const st of map.stops) {
    if (only.stops && !only.stops.includes(st.id)) continue;
    const n = map.hubs[st.hub], T = tracks[st.track], sp = T.sample(st.s, {}), left = (n.x - sp.x) * Math.cos(sp.h) - (n.z - sp.z) * Math.sin(sp.h);
    const near = left < 0 ? 1 : -1; // (the direction with the hub on its right)
    let made = null;
    for (const dir of [-near, near]) made ||= (only.side && only.side !== (dir === near ? 'near' : 'open')) ? null : stopFor(st, n, T, dir); // (the open side first)
    if (!made) throw new Error(`stop ${st.id}: no gatehouse fits`);
    const { g, off, on, arm, dir, L, back } = made, o0 = L[off.o.i], n0 = back[on.o.i];
    say(`stop ${st.id} (${st.track}, ${dir > 0 ? 'up' : 'down'}): gatehouse ${Math.hypot(g.x - n.x, g.z - n.z).toFixed(0)} m from hub ${n.id}, road ${arm.L.toFixed(0)} m (${arm.cut.toFixed(0)} m off the land); off ${off.len.toFixed(0)} m (R ${off.R}, ${off.over.toFixed(0)} m tall), on ${on.len.toFixed(0)} m (R ${on.R}, ${on.over.toFixed(0)} m tall)`);
    const lead = (LL, i, r) => { // (two places more on the line itself, so the curve bends as the line does where they part)
      const p = r.row[0], e = LL[Math.max(0, i - 20)], f = LL[Math.max(0, i - 10)];
      return through([[e.x, e.y, e.z], [f.x, f.y, f.z], [p[0], r.y[0], p[1]], ...r.row.slice(1).map(([x, z], k) => [x, r.y[k + 1], z])]);
    };
    const offP = lead(L, off.o.i, off), onP = lead(back, on.o.i, on).reverse();
    gates.push({ id: st.id, stop: st.id, dir, hub: n.id, off: { track: o0.track, s: o0.s, p: pack(offP) }, on: { track: n0.track, s: n0.s, p: pack(onP) }, arm: { ...(arm.pass && { pass: true }), bends: sharpBends(new MapLine(unpack(pack(arm.p)).reverse())), p: pack(arm.p) }, x: g.x, z: g.z, h: +g.h.toFixed(6), y: +g.y.toFixed(3) });
  }

  /** A stop's gatehouse, ramps and road for one direction of the line, or null. */
  function stopFor(st, n, T, dir) {
    // the line the way it is ridden, on past the ends of its track
    const chain = (() => {
      const go = { 1: { shared: 'right', left: 'shared', right: 'shared' }, '-1': { shared: 'left', left: 'shared', right: 'shared' } }[dir], prev = go;
      const mid = directed(T, dir), a = directed(tracks[prev[st.track]], dir), b = directed(tracks[go[st.track]], dir);
      const join = [...a.map((p) => ({ ...p, track: prev[st.track] })), ...mid.map((p) => ({ ...p, track: st.track })), ...b.map((p) => ({ ...p, track: go[st.track] }))];
      return { L: join, i: a.length + Math.round(mid.findIndex((p) => (dir > 0 ? p.s >= st.s : p.s <= st.s))) };
    })();
    const { L, i: iS } = chain, back = L.map((p) => ({ ...p, h: p.h + Math.PI, k: -p.k })).reverse(), iB = L.length - 1 - iS;
    const taken = links.flatMap(({ l, line }) => (l.a === n.id ? [line.sample(0, {}).h] : l.b === n.id ? [line.sample(line.L, {}).h + Math.PI] : []));
    // where the ramps can part: not on a split or a join, nor in a bend that is too sharp for it
    const ok = (p) => !hops.some((h) => h.from === p.track && Math.abs(h.s0 - p.s) < 1500) && !map.guideway.nodes.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1500);
    const starts = (LL, i0, sg) => {
      const out = [];
      for (let u = 200; u <= 2700; u += 60) for (const turn of [0.16, 0.26, 0.38, 0.52, 0.7]) {
        const i = i0 - u / 2;
        if (i < 0 || !ok(LL[i])) continue;
        const P = part(LL, i, sg, turn, 2500) || part(LL, i, sg, turn, 4200);
        if (P) out.push({ i, u, turn, P });
      }
      for (let u = 200; u <= 2700; u += 60) for (const run of [700, 900, 1100, 1300]) {
        const i = i0 - u / 2;
        if (i < 0 || !ok(LL[i])) continue;
        const P = beside(LL, i, sg, run);
        if (P) out.push({ i, u, turn: 0, P });
      }
      return out;
    };
    const offs = starts(L, iS, -1), ons = starts(back, iB, 1);
    // gatehouses: level land, with 340 m of road before them, clear of every road
    // (and to be reached from the hub without crossing a road)
    const seen = new Set(), todo = [[0, 0]], M = 40;
    while (todo.length) {
      const [i, j] = todo.pop(), k = `${i},${j}`, x = n.x + i * M, z = n.z + j * M, D = Math.hypot(i, j) * M;
      if (seen.has(k) || D > 2700) continue;
      let shut = false;
      by(x, z, Math.min(95, Math.max(34, D * 0.5)), (q) => { if (q.kind === 'road') shut = true; });
      if (shut && D > 110) continue;
      seen.add(k);
      todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
    }
    const cand = [];
    for (let x = Math.round((n.x - R1) / 100) * 100; x <= n.x + R1; x += 100) for (let z = Math.round((n.z - R1) / 100) * 100; z <= n.z + R1; z += 100) {
      if (Math.hypot(x - n.x, z - n.z) < 420 || Math.max(Math.abs(x), Math.abs(z)) > EDGE || toLine(valley, x, z) < 700 || inSite(x, z, 120)) continue;
      let far = true;
      by(x, z, 90, () => (far = false));
      if (!far) continue;
      for (let d = 0; d < 16; d++) {
        const h = DIR_H[d], g = { x, z, h }, ys = [], [bx, bz] = at(g, h, -340);
        if (!seen.has(`${Math.round((bx - n.x) / M)},${Math.round((bz - n.z) / M)}`)) continue;
        let good = true;
        for (let u = -360; u <= 40 && good; u += 40) {
          const [a, b] = at(g, h, u);
          ys.push(land(a, b));
          if (u % 80 === 0) by(a, b, 75, () => (good = false));
          if (inSite(a, b, 60)) good = false;
        }
        if (!good) continue;
        const y0 = land(x, z), side = Math.max(...[-24, 24].map((v) => Math.abs(land(...at(g, h, 0, v)) - y0)));
        const slope = Math.max(...ys.slice(1).map((y, i) => Math.abs(y - ys[i]) / 40));
        if (slope > 0.12 || side > 5) continue;
        const y = Math.max(y0, land(...at(g, h, 30))) + UP;
        const best = (list, to) => {
          const got = [];
          for (const o of list) {
            const e = o.P[o.P.length - 1];
            if (Math.hypot(e.x - x, e.z - z) > 2200) continue;
            const fall = Math.abs(o.P[0].y - y);
            // (in the lane the gatehouse has for it: 1.95 m right of the road's middle, the way you go)
            const lane = list === ons ? -1.95 : 1.95, q = { x: x - Math.cos(to) * lane, z: z + Math.sin(to) * lane };
            const r = ramp(o.P, q, to, 0);
            if (r && fall < 0.068 * (r.len - 300)) got.push({ ...r, o, w: r.len + 120 * (700 / r.R) });
          }
          return got.sort((p, q) => p.w - q.w).slice(0, 10);
        };
        // off: it arrives facing back along the road (h + pi); on, ridden backwards, does too
        const A = best(offs, wrapAngle(h + Math.PI)), B = A.length ? best(ons, wrapAngle(h + Math.PI)) : [];
        if (!A.length || !B.length) continue;
        cand.push({ g: { ...g, y, d }, A, B, w: A[0].w + B[0].w + 1.2 * Math.hypot(x - n.x, z - n.z) + 3000 * slope + 40 * side + 6 * Math.abs(y - n.y) });
      }
    }
    cand.sort((p, q) => p.w - q.w);
    let found = null;
    const lost = []; // (gatehouses no road got to: not tried again close by)
    for (const c of cand) {
      if (!found && lost.length > 24) break;
      if (lost.filter((q) => Math.hypot(q.x - c.g.x, q.z - c.g.z) < 250).length > 1) continue;
      if (found && (c.w > found.w + 900 || ++found.after > 40)) break;
      const pick = (list, like) => {
        let b = null;
        for (const l of list) {
          const m = (l.made ??= l.build() || {});
          if (!m.pts) continue;
          const r = { ...l, ...m }, q = heights(r, c.g.y, like), w = r.w + q.over * 14 + q.crossed * 30;
          if (q.row && (!b || w < b.w)) b = { ...r, ...q, w };
        }
        return b;
      };
      const off = pick(c.A), on = off && pick(c.B, off);
      if (!on) continue;
      // the two may not meet but at the gatehouse
      let meet = false;
      for (const [i, p] of off.row.entries()) for (const [j, q] of on.row.entries()) if (!meet && (off.row.length - i) * STEP > Math.min(off.flat, on.flat) + 300 && Math.hypot(p[0] - q[0], p[1] - q[1]) < 12) meet = true;
      const crosses = (r) => {
        let gone = false; // (it has left the line it parts from)
        return r.row.some(([x, z], i) => {
          let hit = false;
          // (beside it still, it stays on its own side of the map's line, SIDE m from it)
          if (!gone && i) for (let u = 0; u < 1 && !hit; u += 0.2) by(x + (r.row[i - 1][0] - x) * u, z + (r.row[i - 1][1] - z) * u, SIDE - 0.6, (q) => { if (q.kind === 'track') hit = true; });
          if (hit) return true;
          if (gone) by(x, z, 16, (q) => { if (q.kind === 'track' && Math.abs(q.y - r.y[i]) < CLEAR + 1) hit = true; });
          else {
            gone = true;
            by(x, z, 30, (q) => { if (q.kind === 'track') gone = false; });
          }
          return hit || (i * STEP > 300 && inSite(x, z, 12));
        });
      };
      if (meet) continue;
      if (crosses(off) || crosses(on)) continue;
      const w0 = off.w + on.w + 1.2 * Math.hypot(c.g.x - n.x, c.g.z - n.z);
      if (found && w0 > found.w) continue;
      const arm = road(n, c.g, taken, [off, on]);
      if (!arm) { lost.push(c.g); continue; }
      const w = off.w + on.w + 1.3 * arm.L;
      if (!found || w < found.w) found = { w, g: c.g, off, on, arm, after: 0 };
    }
    return found && { ...found, dir, L, back };
  }

  /** The N-road from a hub to a gatehouse, or null: found as the links are (tools/landmap.js), over or under the guideway. */
  function road(n, g, taken, ramps) {
    const goal = { x: g.x - DIRS[g.d][0] * C * Math.round(340 / (C * DIR_LEN[g.d])), z: g.z - DIRS[g.d][1] * C * Math.round(340 / (C * DIR_LEN[g.d])) };
    /** The lowest and highest guideway within r m, the ramps too (not where they come in to the gatehouse). */
    const deck = (x, z, r) => {
      let a = Infinity, b = -Infinity;
      const see = (y) => { a = Math.min(a, y); b = Math.max(b, y); };
      by(x, z, r, (q) => { if (q.kind === 'track') see(q.y); });
      for (const w of ramps) for (let i = 0; i < w.row.length - 14; i++) if (Math.abs(w.row[i][0] - x) < r && Math.hypot(w.row[i][0] - x, w.row[i][1] - z) < r) see(w.y[i]);
      return [a, b];
    };
    const known = new Map(), extraAt = (x, z) => {
      const k = `${x},${z}`;
      if (known.has(k)) return known.get(k);
      const D = Math.hypot(x - n.x, z - n.z);
      let e = 0;
      by(x, z, 95, (q, w) => { if (q.kind === 'road' && w < Math.min(95, Math.max(34, D * 0.5))) e = Infinity; });
      if (inSite(x, z, 40) || Math.hypot(x - g.x, z - g.z) < 130) e = Infinity;
      if (e < Infinity) { const [a] = deck(x, z, 26); if (a < Infinity) e = a - land(x, z) < 6.8 ? 9 : 2; }
      known.set(k, e);
      return e;
    };
    const one = (d, o, spots) => {
      const k = Math.ceil(110 / (C * DIR_LEN[d])), a = { x: n.x + DIRS[d][0] * C * k, z: n.z + DIRS[d][1] * C * k }, m = o.wide;
      const r = route({
        a: { ...a, d }, b: { ...goal, d: g.d }, cell: C, H: land, eager: 1.8, half: o.K.half, turn: o.K.turn,
        box: [Math.min(a.x, goal.x) - m, Math.max(a.x, goal.x) + m, Math.min(a.z, goal.z) - m, Math.max(a.z, goal.z) + m],
        extra: (x, z) => { let e = extraAt(x, z); for (const [p, q] of spots) if (Math.hypot(p - x, q - z) < 90) e += 2.5; return e; },
        cost: (h0, h1, len, e) => { const s = Math.abs(h1 - h0) / len; return len * (1 + e + (s > o.easy ? (s - o.easy) * o.hard : 0)); },
      });
      if (!r) return {};
      r.pts[0] = [a.x, a.z]; r.pts[r.pts.length - 1] = [goal.x, goal.z];
      const line = smoothLine(r.pts, DIR_H[d], DIR_H[g.d], { d: 10, reach: o.K.reach, minR: o.K.minR, ease: o.K.ease, stiff: 4 });
      if (!line) return {};
      const pts = [[n.x, n.z], ...line, [g.x, g.z]].flatMap((p, i, all) => (i && Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 15 ? resample([all[i - 1], p], Math.round(Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) / 10)).slice(1) : [p]));
      const L = lengthOf(pts), k2 = Math.round(L / STEP), row = resample(pts, k2, true), e = L / k2;
      const want = row.map(([x, z]) => land(x, z) + UP), fix = new Array(k2 + 1).fill(NaN), hi = want.map(() => Infinity), lo = want.map(() => -Infinity), bridge = new Uint8Array(k2 + 1);
      const on = row.map(([x, z], i) => (i * e > 120 && (k2 - i) * e > 320 ? deck(x, z, 20) : [Infinity, -Infinity]));
      for (let i = 0; i <= k2; i++) {
        if (on[i][0] === Infinity) continue;
        let j = i, room = Infinity, most = -Infinity;
        while (j <= k2 && on[j][0] < Infinity) { room = Math.min(room, on[j][0] - want[j]); most = Math.max(most, on[j][1]); j++; }
        const below = room > 6.4 - UP;
        for (let q = i; q < j; q++) { if (below) hi[q] = on[q][0] - 5.45; else lo[q] = most + 5.45; }
        if (!below) for (let q = Math.max(0, i - 25); q <= Math.min(k2, j + 24); q++) bridge[q] = 1;
        i = j - 1;
      }
      for (let i = 0; i * e <= 64; i++) fix[i] = n.y;
      for (let i = 0; i * e <= 44; i++) fix[k2 - i] = g.y;
      const p = profile({ want, d: e, max: o.K.max, R: o.K.R, hi, lo, fix });
      const far = p.y ? p.y.map((y, i) => (bridge[i] ? 0 : Math.abs(y - want[i]))) : [], cut = Math.max(...far), spot = row[far.indexOf(cut)];
      if (!(p.off <= 0.01)) return { spot };
      if (cut > o.K.cut) return { spot };
      // (no nearer to itself than two roads may be)
      for (let i = 0; i < row.length; i++) for (let j = i + 12; j < row.length; j++) if (Math.hypot(row[j][0] - row[i][0], row[j][1] - row[i][1]) < 66) return { spot: row[i] };
      return { L, p: pack3(row, p.y), cut, d, pass: o.K === PASS };
    };
    let best = null;
    const heads = DIR_H.map((h, d) => ({ d, apart: Math.min(...taken.map((t) => turnTo(h, t))) })).filter((q) => q.apart >= 0.87).sort((p, q) => turnTo(DIR_H[p.d], Math.atan2(goal.x - n.x, goal.z - n.z)) - turnTo(DIR_H[q.d], Math.atan2(goal.x - n.x, goal.z - n.z)));
    for (const o of WAYS) {
      for (const { d } of heads.slice(0, 3)) {
        const spots = [];
        for (let t = 0; t < 4; t++) {
          const r = one(d, o, spots);
          if (r.p) { if (!best || r.L < best.L) best = r; break; }
          if (!r.spot || spots.some(([p, q]) => Math.hypot(p - r.spot[0], q - r.spot[1]) < 40)) break;
          spots.push(r.spot);
        }
      }
      if (best) return best;
    }
    return null;
  }
  return { hops, gates };
}
