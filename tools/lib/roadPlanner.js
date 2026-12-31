// F-48, the high land: how a road finds its own way over the land. Used by tools/landmap.js only; the game
// never plans. Three steps: `route` finds the cheapest way over a grid, `smoothLine` makes it a line that
// bends no sharper than it may, `profile` gives it the best heights its rules allow.
//
// Headings are the game's: (sin h, cos h) in (x, z).

/** The 16 headings of the grid, turning left as they go up. */
export const DIRS = Array.from({ length: 16 }, (_, k) => {
  let p = [[0, 1], [1, 2], [1, 1], [2, 1]][k % 4];
  for (let q = 0; q < k >> 2; q++) p = [p[1], -p[0]];
  return p;
});
export const DIR_LEN = DIRS.map(([a, b]) => Math.hypot(a, b));
export const DIR_H = DIRS.map(([a, b]) => Math.atan2(a, b));
export const turnTo = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
export const nearestDir = (h) => DIR_H.reduce((best, d, k) => (turnTo(d, h) < turnTo(DIR_H[best], h) ? k : best), 0);

/**
 * The cheapest way from `a` to `b`, both { x, z, d } with d one of the 16 headings, both exactly (to a cell).
 * `cell` metres a cell; `box` [x0, x1, z0, z1]; `H(x, z)` the land; `extra(x, z)` a cost a metre on top (Infinity: shut);
 * `cost(h0, h1, len, extra)`; a turn needs `half` metres straight either side of its corner and costs `turn`,
 * two headings at once `sharp` (0: not allowed). `eager` over 1 looks less far round: quicker, and a little less good.
 */
export function route({ a, b, cell, box, H, extra = () => 0, cost, half, turn, sharp = 0, eager = 1 }) {
  const x0 = Math.floor(box[0] / cell), z0 = Math.floor(box[2] / cell), W = Math.ceil(box[1] / cell) - x0 + 1, D = Math.ceil(box[3] / cell) - z0 + 1;
  const n = W * D * 16, best = new Float32Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), shut = new Uint8Array(n);
  const hs = new Float32Array(W * D).fill(NaN), ex = new Float32Array(W * D);
  const look = (c) => {
    if (hs[c] === hs[c]) return;
    const x = ((c % W) + x0) * cell, z = (Math.floor(c / W) + z0) * cell;
    hs[c] = H(x, z);
    ex[c] = extra(x, z);
  };
  let heap = new Int32Array(1 << 16), key = new Float64Array(1 << 16), size = 0;
  const push = (s, f) => {
    if (size === heap.length) {
      const p = new Int32Array(size * 2), q = new Float64Array(size * 2);
      p.set(heap); q.set(key);
      heap = p; key = q;
    }
    let i = size++;
    while (i) {
      const p = (i - 1) >> 1;
      if (key[p] <= f) break;
      heap[i] = heap[p]; key[i] = key[p]; i = p;
    }
    heap[i] = s; key[i] = f;
  };
  const pop = () => {
    const top = heap[0], s = heap[--size], f = key[size];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= size) break;
      if (c + 1 < size && key[c + 1] < key[c]) c++;
      if (key[c] >= f) break;
      heap[i] = heap[c]; key[i] = key[c]; i = c;
    }
    heap[i] = s; key[i] = f;
    return top;
  };
  const cellOf = (p) => Math.round(p.x / cell) - x0 + W * (Math.round(p.z / cell) - z0);
  const goal = cellOf(b) * 16 + b.d, bi = cellOf(b) % W, bj = Math.floor(cellOf(b) / W), first = cellOf(a) * 16 + a.d;
  look(first >> 4);
  best[first] = 0;
  push(first, 0);
  const steps = DIR_LEN.map((l) => Math.max(1, Math.round(half / (cell * l))));
  let w = 0;
  /** Go k steps along heading d from cell c: adds to w, gives the cell (-1: no way). */
  const go = (c, d, k) => {
    let i = c % W, j = (c / W) | 0;
    for (; k > 0; k--) {
      i += DIRS[d][0]; j += DIRS[d][1];
      if (i < 0 || j < 0 || i >= W || j >= D) return -1;
      const e = i + W * j;
      look(e);
      if (ex[e] === Infinity) return -1;
      w += cost(hs[c], hs[e], DIR_LEN[d] * cell, ex[e]);
      c = e;
    }
    return c;
  };
  while (size) {
    const s = pop();
    if (shut[s]) continue;
    shut[s] = 1;
    if (s === goal) {
      const out = [];
      for (let q = s; q >= 0; q = from[q]) {
        const c = q >> 4, d = q & 15;
        out.push([((c % W) + x0) * cell, (Math.floor(c / W) + z0) * cell]);
        // (the corner of a turn)
        const p = from[q];
        if (p >= 0 && (p & 15) !== d) out.push([((c % W) - DIRS[d][0] * steps[d] + x0) * cell, (Math.floor(c / W) - DIRS[d][1] * steps[d] + z0) * cell]);
      }
      return { pts: out.reverse(), cost: best[s] };
    }
    const d = s & 15, c = s >> 4;
    for (let t = sharp ? -2 : -1; t <= (sharp ? 2 : 1); t++) {
      const e = (d + t + 16) & 15;
      w = !t ? 0 : t * t > 1 ? sharp : turn;
      let q = go(c, d, t ? steps[d] : 1);
      if (q >= 0 && t) q = go(q, e, steps[e]);
      if (q < 0) continue;
      const ns = q * 16 + e, g = best[s] + w;
      if (g < best[ns]) {
        best[ns] = g;
        from[ns] = s;
        push(ns, g + eager * Math.hypot((q % W) - bi, ((q / W) | 0) - bj) * cell);
      }
    }
  }
  return null;
}

// ------------------------------------------------------------------ lines
/** `n + 1` places evenly along a row of places, on a smooth curve through them when they lie close (`round`). */
export function resample(pts, n, round = false) {
  const at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = at[at.length - 1], out = [];
  for (let k = 0, i = 1; k <= n; k++) {
    if (k === 0 || k === n) { out.push([...pts[k ? pts.length - 1 : 0]]); continue; }
    const s = (L * k) / n;
    while (at[i] < s) i++;
    const t = (s - at[i - 1]) / (at[i] - at[i - 1]), p = pts[i - 1], q = pts[i];
    if (!round) { out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); continue; }
    // (Hermite; the headings at p and q come from their neighbours, however unevenly they lie)
    const l = at[i] - at[i - 1], o = pts[i - 2], r = pts[i + 1], t2 = t * t, t3 = t2 * t;
    out.push([0, 1].map((c) => {
      const m0 = o ? ((q[c] - p[c]) / l) * ((at[i - 1] - at[i - 2]) / (at[i] - at[i - 2])) + ((p[c] - o[c]) / (at[i - 1] - at[i - 2])) * (l / (at[i] - at[i - 2])) : (q[c] - p[c]) / l;
      const m1 = r ? ((r[c] - q[c]) / (at[i + 1] - at[i])) * (l / (at[i + 1] - at[i - 1])) + ((q[c] - p[c]) / l) * ((at[i + 1] - at[i]) / (at[i + 1] - at[i - 1])) : (q[c] - p[c]) / l;
      return (2 * t3 - 3 * t2 + 1) * p[c] + (t3 - 2 * t2 + t) * l * m0 + (3 * t2 - 2 * t3) * q[c] + (t3 - t2) * l * m1;
    }));
  }
  return out;
}
export const lengthOf = (pts) => pts.reduce((l, p, i) => (i ? l + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
/** The bends under 230 m of a line of the map, with what a car can take there at 2.2 m/s² of sideways push, in tens. */
export function sharpBends(line) {
  const out = [];
  let run = null;
  for (let s = 0; s <= line.L; s += 2) {
    const q = line.pk[(s - line.sStart) / 2];
    if (!(Math.abs(q) > 1 / 230)) continue;
    if (run && Math.sign(q) === run.sign && s - run.s1 <= 40) {
      run.s1 = s;
      run.k = Math.max(run.k, Math.abs(q));
    } else out.push((run = { s0: s, s1: s, sign: Math.sign(q), k: Math.abs(q) }));
  }
  return out.map((b) => ({ s0: b.s0, s1: b.s1, kmh: Math.max(30, Math.floor((Math.sqrt(2.2 / b.k) * 3.6) / 10) * 10), sign: b.sign }));
}

/** How sharply a row of places bends at each (1/m, left positive). */
export function bendsOf(pts) {
  return pts.map((p, i) => {
    const a = pts[i - 1], b = pts[i + 1];
    if (!a || !b) return 0;
    const ux = p[0] - a[0], uz = p[1] - a[1], vx = b[0] - p[0], vz = b[1] - p[1];
    return (2 * Math.atan2(vx * uz - vz * ux, ux * vx + uz * vz)) / (Math.hypot(ux, uz) + Math.hypot(vx, vz));
  });
}

/** A symmetric matrix with two diagonals beside its middle one, taken apart (L D L') once, then solved often. */
class Band {
  constructor(d, e, f) {
    const n = d.length;
    this.D = new Float64Array(n); this.l = new Float64Array(n); this.m = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const m = i > 1 ? f[i - 2] / this.D[i - 2] : 0;
      const l = i > 0 ? (e[i - 1] - (i > 1 ? m * this.D[i - 2] * this.l[i - 1] : 0)) / this.D[i - 1] : 0;
      this.m[i] = m; this.l[i] = l;
      this.D[i] = d[i] - (i > 0 ? l * l * this.D[i - 1] : 0) - (i > 1 ? m * m * this.D[i - 2] : 0);
    }
  }

  solve(b) {
    const { D, l, m } = this, n = D.length;
    for (let i = 1; i < n; i++) b[i] -= l[i] * b[i - 1] + (i > 1 ? m[i] * b[i - 2] : 0);
    for (let i = 0; i < n; i++) b[i] /= D[i];
    for (let i = n - 2; i >= 0; i--) b[i] -= l[i + 1] * b[i + 1] + (i + 2 < n ? m[i + 2] * b[i + 2] : 0);
    return b;
  }
}

/**
 * A line close to the corners `pts` that bends as little as it can: `reach` metres is how far it takes a
 * corner, `minR` its sharpest bend. It leaves and arrives along the headings `h0` and `h1`. Places `d` m apart; null when it can't.
 */
export function smoothLine(pts, h0, h1, { d, reach, minR, ease, stiff = 30 }) {
  const n = Math.max(4, Math.round(lengthOf(pts) / d)), mid = resample(pts, n);
  const out = (p, h, k) => [p[0] + Math.sin(h) * d * k, p[1] + Math.cos(h) * d * k];
  const Q = [out(mid[0], h0, -2), out(mid[0], h0, -1), ...mid, out(mid[n], h1, 1), out(mid[n], h1, 2)], N = Q.length;
  const fixed = (i) => i < 3 || i >= N - 3, w = new Float64Array(N).fill(1);
  // (stiffer near both ends: a bend grows from the straight, it does not start at once)
  const A = Array.from({ length: N }, (_, i) => { const e = Math.max(0, 1 - ((Math.min(i, N - 1 - i) - 2) * d) / ease); return (reach / d) ** 4 * (1 + stiff * e * e); });
  for (let round = 0; round < 60; round++) {
    const D = new Float64Array(N), E = new Float64Array(N), F = new Float64Array(N), bx = new Float64Array(N), bz = new Float64Array(N);
    for (let i = 0; i < N; i++) { D[i] = w[i]; bx[i] = w[i] * Q[i][0]; bz[i] = w[i] * Q[i][1]; }
    for (let i = 1; i < N - 1; i++) {
      const a = A[i];
      D[i - 1] += a; D[i] += 4 * a; D[i + 1] += a; E[i - 1] -= 2 * a; E[i] -= 2 * a; F[i - 1] += a;
    }
    for (let i = 0; i < N; i++) {
      if (!fixed(i)) continue;
      for (const [j, v] of [[i - 2, F[i - 2]], [i - 1, E[i - 1]], [i + 1, E[i]], [i + 2, F[i]]]) {
        if (j < 0 || j >= N || fixed(j)) continue;
        bx[j] -= v * Q[i][0]; bz[j] -= v * Q[i][1];
      }
    }
    for (let i = 0; i < N; i++) {
      if (!fixed(i)) continue;
      D[i] = 1; E[i] = F[i] = 0;
      if (i > 0) E[i - 1] = 0;
      if (i > 1) F[i - 2] = 0;
      bx[i] = Q[i][0]; bz[i] = Q[i][1];
    }
    const M = new Band(D, E, F);
    M.solve(bx); M.solve(bz);
    const P = Q.map((_, i) => [bx[i], bz[i]]), k = bendsOf(P);
    const over = [];
    for (let i = 1; i < N - 1; i++) if (Math.abs(k[i]) > 1 / minR) over.push(i);
    if (!over.length) return P.slice(2, N - 2);
    const hit = new Uint8Array(N), r = Math.ceil((1.5 * reach) / d);
    for (const i of over) for (let j = Math.max(0, i - r); j <= Math.min(N - 1, i + r); j++) hit[j] = 1;
    for (let i = 0; i < N; i++) if (hit[i]) w[i] *= 0.6;
  }
  return null;
}

// ------------------------------------------------------------------ heights
/**
 * Heights for places `d` metres apart, as near to `want` as they may: at least `lo`, at most `hi`, `max` metres
 * up or down a metre, tops and dips at least `R` round, exactly `fix[i]` where that is a number, and level from
 * place a to b for each [a, b] in `flat`, at the height that suits the line best.
 * { y, off, steps }: `off` is how far the worst rule is still broken (m, or metres of height a step).
 */
export function profile({ want, d, max, R, lo = null, hi = null, fix = [], flat = [] }) {
  const n = want.length, g = (i) => (max[i] ?? max) * d, c = (i) => (d * d) / (R[i] ?? R), isFix = (i) => Number.isFinite(fix[i]);
  const still = new Uint8Array(n);
  for (const [a, e] of flat) for (let i = Math.max(0, a); i < Math.min(n - 1, e); i++) still[i] = 1;
  // the rules as rows w . y <= b: [first place, its weights, b]
  const at = [], w0 = [], w1 = [], w2 = [], b = [];
  const rule = (i, p, q, r, most) => {
    if (isFix(i) && (!q || isFix(i + 1)) && (!r || isFix(i + 2))) return;
    at.push(i); w0.push(p); w1.push(q); w2.push(r); b.push(most);
  };
  for (let i = 0; i < n; i++) {
    if (lo && lo[i] > -Infinity) rule(i, -1, 0, 0, -lo[i]);
    if (hi && hi[i] < Infinity) rule(i, 1, 0, 0, hi[i]);
    if (i < n - 1) { const q = still[i] ? 2e-6 : g(i); rule(i, -1, 1, 0, q); rule(i, 1, -1, 0, q); }
    if (i < n - 2) { const q = 5 * c(i + 1); rule(i, 5, -10, 5, q); rule(i, -5, 10, -5, q); }
  }
  // least squares under those rules, by a primal-dual interior point: a few dozen banded systems
  const m = at.length, y = Float64Array.from(want, (v, i) => (isFix(i) ? fix[i] : v));
  const row = (v, k) => { const i = at[k]; return w0[k] * v[i] + (w1[k] ? w1[k] * v[i + 1] : 0) + (w2[k] ? w2[k] * v[i + 2] : 0); };
  const back = (out, k, v) => { const i = at[k]; out[i] += w0[k] * v; if (w1[k]) out[i + 1] += w1[k] * v; if (w2[k]) out[i + 2] += w2[k] * v; };
  const s = new Float64Array(m), z = new Float64Array(m).fill(1), ds = new Float64Array(m), dz = new Float64Array(m), rp = new Float64Array(m), rc = new Float64Array(m);
  for (let k = 0; k < m; k++) s[k] = Math.max(1, b[k] - row(y, k));
  let it = 0;
  for (; it < 80 && m; it++) {
    let mu = 0, worst = 0;
    const rd = new Float64Array(n);
    for (let i = 0; i < n; i++) rd[i] = y[i] - want[i];
    for (let k = 0; k < m; k++) { rp[k] = row(y, k) + s[k] - b[k]; mu += s[k] * z[k]; worst = Math.max(worst, Math.abs(rp[k])); back(rd, k, z[k]); }
    mu /= m;
    if (mu < 1e-7 && worst < 1e-5) break;
    const D = new Float64Array(n).fill(1), E = new Float64Array(n), F = new Float64Array(n);
    for (let k = 0; k < m; k++) {
      const i = at[k], v = z[k] / s[k];
      D[i] += v * w0[k] * w0[k];
      if (w1[k]) { D[i + 1] += v * w1[k] * w1[k]; E[i] += v * w0[k] * w1[k]; }
      if (w2[k]) { D[i + 2] += v * w2[k] * w2[k]; E[i + 1] += v * w1[k] * w2[k]; F[i] += v * w0[k] * w2[k]; }
    }
    for (let i = 0; i < n; i++) {
      if (!isFix(i)) continue;
      D[i] = 1; E[i] = F[i] = 0;
      if (i > 0) E[i - 1] = 0;
      if (i > 1) F[i - 2] = 0;
    }
    const M = new Band(D, E, F);
    const solve = () => {
      const dy = rd.map((v) => -v);
      for (let k = 0; k < m; k++) back(dy, k, (rc[k] - z[k] * rp[k]) / s[k]);
      for (let i = 0; i < n; i++) if (isFix(i)) dy[i] = 0;
      M.solve(dy);
      let a = 1, e = 1;
      for (let k = 0; k < m; k++) {
        ds[k] = -rp[k] - row(dy, k);
        dz[k] = -(rc[k] + z[k] * ds[k]) / s[k];
        if (ds[k] < 0) a = Math.min(a, -s[k] / ds[k]);
        if (dz[k] < 0) e = Math.min(e, -z[k] / dz[k]);
      }
      return { dy, a, e };
    };
    for (let k = 0; k < m; k++) rc[k] = s[k] * z[k];
    const p = solve();
    let after = 0;
    for (let k = 0; k < m; k++) after += (s[k] + p.a * ds[k]) * (z[k] + p.e * dz[k]);
    const mid = mu * (after / m / mu) ** 3;
    for (let k = 0; k < m; k++) rc[k] = s[k] * z[k] + ds[k] * dz[k] - mid;
    const q = solve(), step = Math.min(1, 0.99 * Math.min(q.a, q.e));
    for (let i = 0; i < n; i++) y[i] += step * q.dy[i];
    for (let k = 0; k < m; k++) { s[k] += step * ds[k]; z[k] += step * dz[k]; }
  }
  let off = 0;
  for (let k = 0; k < m; k++) off = Math.max(off, (row(y, k) - b[k]) / (w2[k] ? 5 : 1));
  return { y: Array.from(y), off, steps: it };
}
