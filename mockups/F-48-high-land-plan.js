// F-48, a sketch and not the game: high land (tops of about 180 m) and three roads that each find their own way
// through it. Numbers only; F-48-high-land.html draws it. Heights in metres over the valley floor.
import { hash01, clamp, smooth01 } from '../src/util.js';

export const SIZE = 9600, C = 40, G = SIZE / C + 1; // the sketch's land, and the grid the roads are planned on
const grad = (i, j, salt) => hash01(Math.imul(i, 73856093) ^ Math.imul(j, 19349663), salt) * Math.PI * 2;
function noise(x, z, salt) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const g = (a, b) => { const w = grad(i + a, j + b, salt); return Math.cos(w) * (u - a) + Math.sin(w) * (v - b); };
  const p = f(u), q = f(v), a = g(0, 0), b = g(1, 0), c = g(0, 1), d = g(1, 1);
  return a + (b - a) * p + (c - a) * q + (a - b - c + d) * p * q;
}
/** `rare`: the places [x, z] where the land stands twice as high. */
export function makeLand(seed, rare = []) {
  return (x, z) => {
    let h = 62 + 235 * noise(x / 1500 + 3.3, z / 1500 - 7.1, seed * 8) + 26 * noise(x / 620, z / 620, seed * 8 + 1) + 4 * noise(x / 240, z / 240, seed * 8 + 2);
    if (h > 140) h = 140 + 50 * Math.tanh((h - 140) / 50); // (round tops)
    h = (h + Math.sqrt(h * h + 300)) / 2 - 4; // (it eases into the valley floor)
    for (const [a, b] of rare) h *= 1 + smooth01(1.25 - Math.hypot(x - a, z - b) / 1500);
    return h;
  };
}

const DIRS = Array.from({ length: 16 }, (_, k) => [[1, 0], [2, 1], [1, 1], [1, 2]][k % 4]).map(([a, b], k) => { let p = [a, b]; for (let q = 0; q < k >> 2; q++) p = [-p[1], p[0]]; return p; });

/** The cheapest way from a to b: `step` grid cells a move, at most one of 16 headings of turn a move, `cost(h0, h1, len, x, z)`. */
function route(H, a, b, { step, turn, cost, sharp = 0 }) {
  const n = G * G * 16, best = new Float32Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), heap = [], key = [];
  const push = (s, f) => { let i = heap.length; heap.push(s); key.push(f); while (i) { const p = (i - 1) >> 1; if (key[p] <= f) break; heap[i] = heap[p]; key[i] = key[p]; i = p; } heap[i] = s; key[i] = f; };
  const pop = () => { const top = heap[0], s = heap.pop(), f = key.pop(), l = heap.length; if (l) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= l) break; if (c + 1 < l && key[c + 1] < key[c]) c++; if (key[c] >= f) break; heap[i] = heap[c]; key[i] = key[c]; i = c; } heap[i] = s; key[i] = f; } return top; };
  const cell = ([x, z]) => [Math.round((x + SIZE / 2) / C), Math.round((z + SIZE / 2) / C)], [ai, aj] = cell(a), [bi, bj] = cell(b), shut = new Uint8Array(n);
  for (let d = 0; d < 16; d++) { const s = (ai + aj * G) * 16 + d; if (a[2] != null && a[2] !== d) continue; best[s] = 0; push(s, 0); }
  while (heap.length) {
    const s = pop();
    if (shut[s]) continue;
    shut[s] = 1;
    const d = s & 15, c = s >> 4, i = c % G, j = (c / G) | 0;
    if (Math.hypot(i - bi, j - bj) <= step * 1.5) {
      const out = [];
      for (let q = s; q >= 0; q = from[q]) { const k = q >> 4; out.push([(k % G) * C - SIZE / 2, ((k / G) | 0) * C - SIZE / 2]); }
      return { pts: out.reverse(), dir: d };
    }
    for (const t of sharp ? [-2, -1, 0, 1, 2] : [-1, 0, 1]) {
      const e = (d + t + 16) & 15, [di, dj] = DIRS[e], ni = i + di * step, nj = j + dj * step;
      if (ni < 1 || nj < 1 || ni >= G - 1 || nj >= G - 1) continue;
      const m = step * (Math.abs(di) + Math.abs(dj) > 2 ? 2 : 1), len = (Math.hypot(di, dj) * step * C) / m;
      let w = !t ? 0 : t * t > 1 ? sharp : turn, h0 = H(i, j);
      for (let q = 1; q <= m; q++) {
        const u = i + (di * step * q) / m, v = j + (dj * step * q) / m, h1 = H(Math.round(u), Math.round(v));
        w += cost(h0, h1, len, u * C - SIZE / 2, v * C - SIZE / 2);
        h0 = h1;
      }
      const ns = (ni + nj * G) * 16 + e, g = best[s] + w;
      if (g < best[ns]) { best[ns] = g; from[ns] = s; push(ns, g + Math.hypot(ni - bi, nj - bj) * C); }
    }
  }
  return null;
}

/** Evenly spaced points (10 m) on a smooth curve through the plan's points. */
function curve(pts, times) {
  let p = pts;
  for (let t = 0; t < times; t++) p = p.map((q, i) => (i && i < p.length - 1 ? [0, 1].map((k) => (p[i - 1][k] + 2 * q[k] + p[i + 1][k]) / 4) : q));
  for (let t = 0; t < 4; t++) p = [p[0], ...p.slice(1).flatMap((q, i) => [[0, 1].map((k) => 0.75 * p[i][k] + 0.25 * q[k]), [0, 1].map((k) => 0.25 * p[i][k] + 0.75 * q[k])]), p[p.length - 1]];
  const out = [p[0]];
  let need = 10;
  for (let i = 1; i < p.length; i++) {
    let [x, z] = p[i - 1], l = Math.hypot(p[i][0] - x, p[i][1] - z);
    while (l >= need) { const k = need / l; x += (p[i][0] - x) * k; z += (p[i][1] - z) * k; l -= need; need = 10; out.push([x, z]); }
    need -= l;
  }
  return out;
}
const soften = (y, times, w) => { for (let t = 0; t < times; t++) { const s = [0]; for (const q of y) s.push(s[s.length - 1] + q); y = y.map((_, i) => { const k = Math.min(w, i, y.length - 1 - i); return (s[i + k + 1] - s[i - k]) / (2 * k + 1); }); } return y; };

/** One road: { name, pts: [x, z], y, half } every 10 m. */
export function makeWorld(seed, ends) {
  const land = makeLand(seed, ends.rare), grid = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) grid[i + G * j] = land(i * C - SIZE / 2, j * C - SIZE / 2);
  const H = (i, j) => grid[i + G * j], roads = [];
  const steep = (max, k) => (h0, h1, len) => { const g = Math.abs(h1 - h0) / len; return g > max ? len * (g - max) * k : 0; };
  const via = (list, opt) => {
    let pts = [], dir = null;
    for (let k = 1; k < list.length; k++) {
      const at = pts.length ? pts[pts.length - 1] : list[k - 1], r = route(H, [at[0], at[1], dir], list[k], opt);
      if (!r) throw new Error('no way');
      pts = pts.concat(pts.length ? r.pts.slice(1) : r.pts);
      dir = r.dir;
    }
    return pts;
  };
  const near = (x, z, skip = 30) => { // the closest point of the roads there are
    let b = null;
    for (const r of roads) r.pts.forEach(([a, c], i) => { const d = Math.hypot(a - x, c - z); if (d < skip && (!b || d < b.d)) b = { d, r, i }; });
    return b;
  };
  const add = (name, pts, half, prof) => {
    let y = prof(pts.map(([x, z]) => land(x, z)));
    // over what is there already, with ramps of 5%
    const lift = pts.map(([x, z]) => { const n = near(x, z, 45); return n ? n.r.y[n.i] + 8.5 : -Infinity; });
    for (const s of [1, -1]) for (let i = s > 0 ? 1 : pts.length - 2; i >= 0 && i < pts.length; i += s) lift[i] = Math.max(lift[i], lift[i - s] - 0.45);
    y = soften(y.map((q, i) => Math.max(q, lift[i])), 2, 6);
    roads.push({ name, pts, y, half });
  };
  // low between the hills; a hill that costs too long a way round gets a tunnel
  add('motorway', curve(via(ends.motorway, { step: 4, turn: 60, cost: (h0, h1, len) => len * (1 + (h1 > 45 ? 2.2 : (Math.max(0, h1 - 14) / 31) * 2.2)) }), 2), 17,
    (h) => soften(h.map((q) => Math.min(q, 16) + 1.5), 3, 45));
  const flat = steep(0.05, 25);
  // three quarters up what stands round it: the highest land within 1,100 m, evened out
  const R = 5, P = 200, n0 = SIZE / P + 1, top = new Float32Array(n0 * n0), keep = new Float32Array(n0 * n0);
  for (const [to, of, how] of [[top, (i, j) => land(i * P - SIZE / 2, j * P - SIZE / 2), 'max'], [keep, (i, j) => top[i + j * n0], 'mean']]) for (let j = 0; j < n0; j++) for (let i = 0; i < n0; i++) {
    let m = 0, k = 0;
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if (Math.hypot(a, b) <= R + 0.5 && i + a >= 0 && j + b >= 0 && i + a < n0 && j + b < n0) { const q = of(i + a, j + b); m = how === 'max' ? Math.max(m, q) : m + q; k++; }
    to[i + j * n0] = how === 'max' ? m : (m / k) * ends.share;
  }
  const want = (x, z) => keep[clamp(Math.round((x + SIZE / 2) / P), 0, n0 - 1) + n0 * clamp(Math.round((z + SIZE / 2) / P), 0, n0 - 1)];
  // round the peaks; higher land than that costs double, so it goes round it if it can
  add('guideway', curve(via(ends.guideway, { step: 3, turn: 45, cost: (h0, h1, len, x, z) => { const d = h1 - want(x, z); return len * (1 + ((d > 0 ? 2 * d : -d) / 35) ** 1.5) + flat(h0, h1, len); } }), 6), 3.4,
    // never into the land: the lowest line over all of it that climbs at most `climb`, then rounded without ever sinking under it
    (h) => {
      let y = h.map((q) => q + 4);
      for (const s of [1, -1]) for (let i = s > 0 ? 1 : y.length - 2; i >= 0 && i < y.length; i += s) y[i] = Math.max(y[i], y[i - s] - ends.climb * 10);
      const w = 16, wide = y.map((_, i) => { let m = 0; for (let k = Math.max(0, i - 3 * w); k <= Math.min(y.length - 1, i + 3 * w); k++) m = Math.max(m, y[k]); return m; });
      return soften(wide, 3, w);
    });
  // over the top, at 6.5% where it can
  const s = steep(ends.max ?? 0.055, ends.hard ?? 90);
  add('n-road', curve(via(ends.nroad, { step: 1, turn: 14, sharp: ends.sharp, cost: (h0, h1, len) => len + s(h0, h1, len) }), 1), 5.5, (h) => soften(h.map((q) => q + 0.4), 2, 7));

  // the land gives way to the roads: cuttings and banks, but none under a bridge or over a tunnel
  const K = 60, n = Math.ceil(SIZE / K) + 8, cells = Array.from({ length: n * n }, () => []), by = new Uint8Array(n * n);
  const cellOf = (x) => clamp(Math.floor((x + SIZE / 2) / K) + 4, 3, n - 4);
  roads.forEach((r, k) => {
    r.land = r.pts.map(([x, z]) => land(x, z));
    r.kind = r.y.map((y, i) => (k === 1 || y - r.land[i] > 6.5 ? 'bridge' : k < 1 && r.land[i] - y > 20 ? 'tunnel' : 'road'));
    r.pts.forEach(([x, z], i) => { const a = cellOf(x), b = cellOf(z); cells[a + b * n].push([r, i, k]); for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) by[a + u + (b + v) * n] = 1; });
  });
  const cut = (x, z) => {
    let h = land(x, z);
    const ci = cellOf(x), cj = cellOf(z);
    if (!by[ci + cj * n]) return h;
    const b = [null, null, null];
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) for (const e of cells[ci + i + (cj + j) * n] || []) {
      if (e[0].kind[e[1]] !== 'road') continue;
      const p = e[0].pts[e[1]], d = Math.hypot(p[0] - x, p[1] - z);
      if (!b[e[2]] || d < b[e[2]].d) b[e[2]] = { d, y: e[0].y[e[1]], half: e[0].half };
    }
    for (const q of b) if (q && q.d < 170) { // (soft banks: 1 in 3, easing out)
      const e = Math.max(0, q.d - q.half - 9), room = e * 0.33 + (e * e) / 500, y = q.y - 0.5;
      h = clamp(h, y - room, y + room);
    }
    return h;
  };
  /** Is a road within `m` of here (at most 150)? */
  const beside = (x, z, m) => { const ci = cellOf(x), cj = cellOf(z); if (by[ci + cj * n]) for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) for (const e of cells[ci + i + (cj + j) * n] || []) if (Math.hypot(e[0].pts[e[1]][0] - x, e[0].pts[e[1]][1] - z) < m + e[0].half) return true; return false; };
  return { land, cut, roads, beside };
}
/** Metres of climb a metre, over 60 m. */
export const grades = (r) => r.y.map((_, i) => { const a = Math.max(0, i - 3), b = Math.min(r.y.length - 1, i + 3); return (r.y[b] - r.y[a]) / ((b - a) * 10); });
export const bendR = (r) => r.pts.map((p, i) => { const a = r.pts[i - 4], b = r.pts[i + 4]; if (!a || !b) return 9999; const t = Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0]); return 40 / Math.max(0.001, Math.abs(Math.atan2(Math.sin(t), Math.cos(t)))); });
export { smooth01 };

/** The land the sketch shows: one where all three have something to do. */
export const SHOWN = { seed: 3, ends: { share: 0.75, climb: 0.045, max: 0.05, hard: 90, sharp: 40, rare: [[2300, -3500], [-1500, 3100]], motorway: [[-4600, 20], [4600, -1020]], guideway: [[-4300, -2600], [4400, -2700]], nroad: [[-300, 3400], [-1200, 3050], [1500, -400]] } };
