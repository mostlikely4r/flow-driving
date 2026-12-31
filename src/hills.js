// F-48 far skies, build C: the far land's hills, as numbers only. No Three.js, and nothing the sim
// reads (rule 4). The ground is FAR_Y + the hills, pressed flat round every road, track and thing
// that stands in the fields. It is kept in a grid that lies still on the world: that grid is the
// one truth, for the picture (hillsView.js) and for what is planted.
//
// Everything here is in BASE coordinates: the world's minus the world shift (F-89 C.9), so a shift
// changes nothing. Roads are asked for early, breadth first, so the land is flat long before you see it.
import { hash01, clamp, smooth01, wrapAngle } from './util.js';
import { Guideway, secondLine, SECOND_L } from './guideway.js';
import { rootSpec } from './nroad.js';
import { junctionsNear } from './junctions.js';
import { relicsNear } from './landmarks.js';
import { sightOf, SIZE } from './rideSights.js';
import { inFarLand, TUNNEL } from './tunnel.js';
import { FAR_Y } from './land.js';
import { CUT } from './farGround.js';

export const HG = { n: 256, cell: 40 }; // the grid: cells a side, metres a cell
const N = HG.n, M = N - 1, C = HG.cell, HALF = N / 2;
// level to this far from a line (its strip ends at 218 m), plus what the grid's blending reaches over
const PAD = 80;
export const LEVEL = { road: 230, motorway: 340, by: 60 };
const RISE = { onset: 70, slope: 0.2, reach: 620, fade: 340 }; // m, m/m, and where a road is no longer felt
/**
 * How early a road is known: at most `path` m of road away, past N-road nodes at most `node` m of road away
 * (they branch a lot, and each road takes hills away) and past the guideway's, its gatehouses' and the way
 * home's within `track` m as the crow flies; kept until `gone`.
 */
export const KNOW = { path: 12000, node: 8000, track: 7000, gone: 9500 };
/**
 * The roads branch for ever and may fold back to where you are, so one can be known late. A piece of
 * road that would move land in `sight` waits until that land is out of sight, or behind you and further
 * than `back`, or the road is nearer than `soon` metres of road. In the last two the land sinks too slowly
 * to see: over the time there is until it is drawn (`drawn` m before you), between ease[0] and ease[1] s.
 */
export const LATE = { sight: 2640, back: 1500, soon: 5000, drawn: 1700, ease: [12, 100], piece: 10 };

// ------------------------------------------------------------------ the hills themselves
const grad = (i, j, salt) => hash01(Math.imul(i, 73856093) ^ Math.imul(j, 19349663), salt) * Math.PI * 2;
/** Smooth gradient noise, about -0.7 to 0.7, one wave in about 1.6 units. */
export function noise(x, z, salt) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
  const f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const g = (a, b) => {
    const w = grad(i + a, j + b, salt);
    return Math.cos(w) * (u - a) + Math.sin(w) * (v - b);
  };
  const p = f(u), q = f(v);
  const a = g(0, 0), b = g(1, 0), c = g(0, 1), d = g(1, 1);
  return a + (b - a) * p + (c - a) * q + (a - b - c + d) * p * q;
}
// waves of about 1,400, 600 and 250 m: [m a unit, m high]
const LAYERS = [[880, 70], [380, 14], [160, 2.4]];

/** Metres of hill at (x, z) with nothing on it: 0 in the wide valleys, tops of 30 to 60. */
export function hillsH(x, z, seed = 1) {
  let h = 32;
  for (let k = 0; k < LAYERS.length; k++) h += LAYERS[k][1] * noise(x / LAYERS[k][0] + k * 17.3, z / LAYERS[k][0] - k * 9.1, seed * 8 + k);
  if (h > 42) h = 42 + 20 * Math.tanh((h - 42) / 20); // (round tops, 62 m at most)
  return (h + Math.sqrt(h * h + 36)) / 2; // (it eases into the valley floor)
}

/**
 * How much a thing d metres outside its level ground presses the hills down, as e^-3 of the height
 * e it allows there. Heights join as (h^-6 + the sum)^(-1/6): never steeper than the steepest of
 * them, and the same whatever the order the roads came in.
 */
function press(d) {
  if (d <= 0) return Infinity;
  if (d >= RISE.reach) return 0;
  const o = RISE.onset, e = d < o ? (RISE.slope * d * d) / (2 * o) : RISE.slope * (d - o / 2);
  return (1 - smooth01((d - RISE.fade) / (RISE.reach - RISE.fade))) / (e * e * e) ** 2;
}

// ------------------------------------------------------------------ the high land
/**
 * F-48, the high land: with the far land's one map there is nothing to press, wait for or sink. Three of
 * these lie still on the world, 160 m, 40 m and 10 m a cell: heights and slopes straight from its ground, and
 * what else the picture wants to know of each cell (`more`: hillsView.js asks where the woods are).
 */
class Patch {
  constructor(H, by) {
    Object.assign(this, { H, by, cell: by * CUT.cell, S: new Float32Array(4 * N * N), ci: null, cj: null, todo: [], left: 0, version: 0 });
  }

  centre(x, z) {
    const i = Math.round(x / this.cell), j = Math.round(z / this.cell), { ci, cj } = this;
    if (i === ci && j === cj) return;
    this.ci = i;
    this.cj = j;
    const add = (i0, i1, j0, j1) => {
      if (i0 >= i1 || j0 >= j1) return;
      this.todo.push({ i0, i1, j1, i: i0, j: j0 });
      this.left += (i1 - i0) * (j1 - j0);
    };
    if (ci == null || Math.abs(i - ci) >= N || Math.abs(j - cj) >= N) {
      this.todo = [];
      this.left = 0;
      add(i - HALF, i + HALF, j - HALF, j + HALF);
      return;
    }
    if (i > ci) add(ci + HALF, i + HALF, j - HALF, j + HALF);
    else add(i - HALF, ci - HALF, j - HALF, j + HALF);
    const a = Math.max(i, ci) - HALF, b = Math.min(i, ci) + HALF; // (the columns that were there already)
    if (j > cj) add(a, b, cj + HALF, j + HALF);
    else add(a, b, j - HALF, cj - HALF);
  }

  /** Work out at most n cells of what came in; gives how many it did. */
  fill(ground, n, more) {
    const { H, S, by, ci, cj } = this, k = 1 / (2 * this.cell);
    let did = 0;
    while (this.todo.length && did < n) {
      const r = this.todo[0], { i, j } = r;
      if (++r.i === r.i1) {
        r.i = r.i0;
        if (++r.j === r.j1) this.todo.shift();
      }
      this.left--;
      if (i < ci - HALF || i >= ci + HALF || j < cj - HALF || j >= cj + HALF) continue; // (it went out again)
      const q = (i & M) + N * (j & M), at = (a, b) => ground.cell((i + a) * by, (j + b) * by);
      H[q] = at(0, 0) - FAR_Y;
      S[4 * q] = (at(1, 0) - at(-1, 0)) * k;
      S[4 * q + 1] = (at(0, 1) - at(0, -1)) * k;
      if (more) S[4 * q + 2] = more(ground, i * this.cell, j * this.cell);
      did++;
    }
    if (did) this.version++;
    return did;
  }

  /** The height here above FAR_Y, blended as the shader does. */
  at(x, z) {
    return spline(x / this.cell, z / this.cell, (i, j) => this.H[(i & M) + N * (j & M)]);
  }
}
/** Where the picture goes over from the fine cells to the coarse and from those to the far ones, metres from you; and the cells worked out a frame. */
export const FINE = { from: 900, to: 1100, frame: 100, unseen: 600 };
export const WIDE = { from: 3700, to: 4700 };

/** Heights blended round cell (u, v) as the picture's shader does. */
function spline(u, v, cell) {
  const i = Math.floor(u), j = Math.floor(v);
  const w = (t) => [((1 - t) ** 3) / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, (t * t * t) / 6];
  const a = w(u - i), b = w(v - j);
  let h = 0;
  for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) h += a[p] * b[q] * cell(i + p - 1, j + q - 1);
  return h;
}

const same = (a, b) => Math.abs(a - b) < 1;

export class Hills {
  constructor(seed = 1) {
    this.seed = seed >>> 0;
    this.H = new Float32Array(N * N); // metres above FAR_Y, by cell (i & 255) + 256 * (j & 255)
    this.raw = new Float64Array(N * N);
    this.sum = new Float64Array(N * N);
    this.over = new Float32Array(N * N); // metres a cell still stands above where it is sinking to
    this.gen = new Uint32Array(N * N); // goes up when a cell is worked out anew: what sank there is over
    this.clock = this.next = 0;
    this.ci = this.cj = null; // the cell you are in
    this.version = 0; // goes up with every change of H (the picture's texture reads it)
    this.shift = { x: 0, z: 0 };
    this.reset();
  }

  reset() {
    this.things = []; // what presses the land flat: { pts, r, box, on, need }
    this.waiting = []; // ...and those of them that would move land in sight
    this.sinking = []; // land that sinks after all: { t0, t1, cells, by, gen }, each piece of road for itself
    this.of = new WeakMap(); // a road, track or sight's object -> its things
    this.made = new WeakMap(); // a gatehouse's or an off edge's object -> what was made for it early
    this.todo = true;
    this.rows = null; // the next row of a grid that is worked out bit by bit
    this.ci = this.cj = null;
  }

  // ---------------------------------------------------------------- the grid
  /** Work [i0, i1) x [j0, j1) out from nothing. */
  fresh(i0, i1, j0, j1) {
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const q = (i & M) + N * (j & M);
      this.raw[q] = hillsH(i * C, j * C, this.seed);
      this.sum[q] = 0;
      this.over[q] = 0;
      this.gen[q]++;
    }
    for (const t of this.things) if (t.on) this.stamp(t, i0, i1, j0, j1);
    this.settle(i0, i1, j0, j1);
  }

  settle(i0, i1, j0, j1) {
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const q = (i & M) + N * (j & M);
      this.H[q] = this.joined(q) + this.over[q];
    }
    this.version++;
  }

  joined(q, s = this.sum[q]) {
    const h = this.raw[q];
    return s === Infinity ? 0 : s ? h / Math.cbrt(Math.sqrt(1 + (h * h * h) ** 2 * s)) : h;
  }

  /**
   * Add one thing's weight to the cells of a rectangle; gives the rectangle it touched, or null.
   * With `ask` nothing is added: 0 when no land in sight would move, 1 when only far
   * behind you, else 2.
   */
  stamp(t, i0, i1, j0, j1, ask = false) {
    const R = t.r + RISE.reach, b = t.box;
    i0 = Math.max(i0, Math.ceil((b[0] - R) / C));
    i1 = Math.min(i1, Math.floor((b[1] + R) / C) + 1);
    j0 = Math.max(j0, Math.ceil((b[2] - R) / C));
    j1 = Math.min(j1, Math.floor((b[3] + R) / C) + 1);
    if (i0 >= i1 || j0 >= j1) return ask ? 0 : null;
    let seen = 0;
    const w = i1 - i0, near = new Float64Array(w * (j1 - j0)).fill(R * R), P = t.pts;
    for (let k = 0; k < P.length; k += 2) {
      const ax = P[k], az = P[k + 1], last = k + 2 >= P.length;
      if (last && k) break;
      const dx = last ? 0 : P[k + 2] - ax, dz = last ? 0 : P[k + 3] - az, l2 = dx * dx + dz * dz || 1;
      const a0 = Math.max(i0, Math.ceil((Math.min(ax, ax + dx) - R) / C)), a1 = Math.min(i1 - 1, Math.floor((Math.max(ax, ax + dx) + R) / C));
      const c0 = Math.max(j0, Math.ceil((Math.min(az, az + dz) - R) / C)), c1 = Math.min(j1 - 1, Math.floor((Math.max(az, az + dz) + R) / C));
      for (let j = c0; j <= c1; j++) for (let i = a0; i <= a1; i++) {
        const x = i * C - ax, z = j * C - az, u = clamp((x * dx + z * dz) / l2, 0, 1);
        const ex = x - u * dx, ez = z - u * dz, d2 = ex * ex + ez * ez, q = i - i0 + w * (j - j0);
        if (d2 < near[q]) near[q] = d2;
      }
    }
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const d2 = near[i - i0 + w * (j - j0)];
      if (d2 >= R * R) continue;
      const q = (i & M) + N * (j & M), add = press(Math.sqrt(d2) - t.r);
      if (!ask) this.sum[q] += add;
      else {
        const x = i * C - this.x, z = j * C - this.z, d = Math.hypot(x, z);
        if (d >= LATE.sight || this.joined(q) - this.joined(q, this.sum[q] + add) < 0.004) continue;
        if (d < LATE.back || x * this.hx + z * this.hz > 0) return 2;
        seen = 1;
      }
    }
    return ask ? seen : [i0, i1, j0, j1];
  }

  /** Keep the grid round (x, z): only the rows that came into it are worked out. */
  centre(x, z) {
    const i = Math.round(x / C), j = Math.round(z / C), oi = this.ci, oj = this.cj;
    if (i === oi && j === oj) return false;
    this.ci = i;
    this.cj = j;
    const di = oi == null ? N : i - oi, dj = oj == null ? N : j - oj;
    if (Math.abs(di) >= N || Math.abs(dj) >= N) this.fresh(i - HALF, i + HALF, j - HALF, j + HALF);
    else {
      if (di > 0) this.fresh(oi + HALF, i + HALF, j - HALF, j + HALF);
      if (di < 0) this.fresh(i - HALF, oi - HALF, j - HALF, j + HALF);
      const a = Math.max(i, oi) - HALF, b = Math.min(i, oi) + HALF; // (the columns that were there already)
      if (dj > 0) this.fresh(a, b, oj + HALF, j + HALF);
      if (dj < 0) this.fresh(a, b, j - HALF, oj - HALF);
    }
    return true;
  }

  /** The height of a cell above FAR_Y; only right within the grid round you. */
  cell(i, j) {
    return this.H[(i & M) + N * (j & M)];
  }

  /** Metres above FAR_Y at a place in the WORLD, blended as the picture's shader does. */
  at(x, z) {
    if (this.high) {
      const d = Math.hypot(x - this.x, z - this.z), { fine, wide, far } = this.high;
      const k = smooth01((FINE.to - d) / (FINE.to - FINE.from)), f = smooth01((d - WIDE.from) / (WIDE.to - WIDE.from));
      return (k ? k * fine.at(x, z) : 0) + (k < 1 && f < 1 ? (1 - k) * (1 - f) * wide.at(x, z) : 0) + (f ? f * far.at(x, z) : 0);
    }
    return spline((x - this.shift.x) / C, (z - this.shift.z) / C, (i, j) => this.cell(i, j));
  }

  // ---------------------------------------------------------------- what presses it flat
  /** One piece of level ground, r metres round a line of points (base coordinates); `need`: metres of road from you to it. */
  level(pts, r, need) {
    const n = pts.length;
    let t = this.things.find((q) => q.r === r && q.pts.length === n && same(q.pts[0], pts[0]) && same(q.pts[1], pts[1]) && same(q.pts[n - 2], pts[n - 2]) && same(q.pts[n - 1], pts[n - 1]));
    if (t) return t;
    const box = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < n; i += 2) {
      box[0] = Math.min(box[0], pts[i]);
      box[1] = Math.max(box[1], pts[i]);
      box[2] = Math.min(box[2], pts[i + 1]);
      box[3] = Math.max(box[3], pts[i + 1]);
    }
    t = { pts, r, box, on: false, gone: false, need };
    if (this.far(t) > KNOW.gone - 500) t.gone = true; // (nowhere near: asked again when it is)
    else {
      this.things.push(t);
      this.waiting.push(t);
      this.left--;
    }
    return t;
  }

  whole(t, ask) {
    return this.stamp(t, this.ci - HALF, this.ci + HALF, this.cj - HALF, this.cj + HALF, ask);
  }

  /** Press the land for the pieces that wait: at once where you can't see it, slowly where you are nearly there. */
  settleWaiting(all, dt) {
    const keep = [];
    let n = 0;
    for (const t of this.waiting) {
      if (t.gone) continue;
      const near = !all && this.far(t) < LATE.sight + t.r + RISE.reach;
      // (looking whether it would show costs time: a few a frame, in turn)
      if (near && (n >= 3 || t.asked === this.moves) && t.need > LATE.soon) {
        keep.push(t);
        continue;
      }
      t.asked = this.moves;
      n += near ? 1 : 0;
      const shows = near ? this.whole(t, true) : 0;
      if (shows === 2 && t.need > LATE.soon) {
        keep.push(t);
        continue;
      }
      t.on = true;
      const w = this.whole(t);
      if (!w) continue;
      if (shows) this.sink(w, clamp((t.need - LATE.drawn) / this.v, LATE.ease[0], LATE.ease[1]));
      else this.settle(...w);
    }
    this.waiting = keep;
    this.clock += dt;
    if (!this.sinking.length || this.clock < this.next) return;
    this.next = this.clock + 0.1; // (ten times a second is enough: it goes centimetres at a time)
    for (const e of this.sinking) this.each(e, (q) => (this.over[q] = 0));
    for (const e of this.sinking) {
      const left = 1 - smooth01((this.clock - e.t0) / (e.t1 - e.t0));
      this.each(e, (q, by) => (this.over[q] += by * left));
    }
    for (const e of this.sinking) this.each(e, (q) => (this.H[q] = this.joined(q) + this.over[q]));
    this.sinking = this.sinking.filter((e) => e.t1 > this.clock);
    this.version++;
  }

  each(e, fn) {
    for (let k = 0; k < e.cells.length; k++) if (this.gen[e.cells[k]] === e.gen[k]) fn(e.cells[k], e.by[k]);
  }

  /** Let the land of a rectangle sink over so many seconds to where a piece of road just put it; what sinks there already goes on. */
  sink([i0, i1, j0, j1], over) {
    const e = { t0: this.clock, t1: this.clock + over, cells: [], by: [], gen: [] };
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const q = (i & M) + N * (j & M), by = this.H[q] - this.over[q] - this.joined(q);
      if (by < 1e-4) continue;
      e.cells.push(q);
      e.by.push(by);
      e.gen.push(this.gen[q]);
      this.over[q] += by;
    }
    this.sinking.push(e);
  }

  far(t) {
    const x = this.ci * C, z = this.cj * C, b = t.box;
    return Math.hypot(Math.max(b[0] - x, 0, x - b[1]), Math.max(b[2] - z, 0, z - b[3]));
  }

  /** The pieces of `key`, made by `make` when they are new or forgotten; `need(k)`: how far piece k is from you by road. */
  pieces(key, make, need) {
    let l = this.of.get(key);
    if (!l || l.some((t) => t.gone)) this.of.set(key, (l = make()));
    for (let k = 0; k < l.length; k++) l[k].need = l[k].seen === this.walks ? Math.min(l[k].need, need(k)) : need(k);
    for (const t of l) t.seen = this.walks;
  }

  /**
   * Level ground along [0, L] of a road's line, whose own coordinates are `o` from base. You are
   * `d` metres of road from its place s.
   */
  along(key, line, a, b, r, o, d = 0, s = 0, step = 40) {
    const len = step * LATE.piece, n = Math.max(1, Math.ceil((b - a) / len));
    const need = (k) => d + Math.max(0, a + k * len - s, s - (a + (k + 1) * len));
    this.pieces(key, () => Array.from({ length: n }, (_, k) => {
      const s0 = a + k * len, s1 = Math.min(b, s0 + len), m = Math.max(1, Math.round((s1 - s0) / step)), pts = [], q = {};
      for (let i = 0; i <= m; i++) {
        line.sample(s0 + ((s1 - s0) * i) / m, q);
        pts.push(q.x + o.x, q.z + o.z);
      }
      return this.level(pts, r + PAD, need(k));
    }), need);
  }

  spot(key, x, z, r, o, d = 0) {
    this.pieces(key, () => [this.level([x + o.x, z + o.z], r + LEVEL.by + PAD, d)], () => d);
  }

  // ---------------------------------------------------------------- knowing the roads early
  /** Something made once for `key`: { v }. The world may move under it, so who asks keeps with it where it lay then (`o0`). */
  once(key, tag, make) {
    let m = this.made.get(key);
    if (!m) this.made.set(key, (m = {}));
    return (m[tag] ||= { v: make() });
  }

  /**
   * One frame: `sim` gives the place (its player and its net, only read), `shift` is the world shift.
   * Works out the rows that came in, and at most `work` new roads or nodes; all of them on a fresh start,
   * unless it is `unseen` (you are in the tunnel): then a few rows a frame.
   */
  update(sim, shift, dt = 1 / 60, { work = 12, unseen = false } = {}) {
    const p = sim.player, net = sim.net, x = p.x - shift.x, z = p.z - shift.z;
    const map = net && net.highLand();
    if (map) return this.updateHigh(map.ground, p.x, p.z, unseen);
    this.x = x;
    this.z = z;
    this.hx = Math.sin(p.yaw);
    this.hz = Math.cos(p.yaw);
    this.v = Math.max(10, Math.abs(p.v));
    this.shift.x = shift.x;
    this.shift.z = shift.z;
    const leap = this.ci == null || Math.hypot(x - this.ci * C, z - this.cj * C) > 800;
    if (leap) this.reset();
    if (leap && unseen) {
      this.ci = Math.round(x / C);
      this.cj = Math.round(z / C);
      this.rows = this.cj - HALF;
    }
    if (this.rows != null) {
      const j = Math.max(this.rows, this.cj - HALF), end = this.cj + HALF, to = unseen ? Math.min(end, j + 6) : end;
      if (j < to) this.fresh(this.ci - HALF, this.ci + HALF, j, to);
      this.rows = to < end ? to : null;
    }
    if (this.centre(x, z)) {
      this.todo = true;
      this.moves = (this.moves || 0) + 1;
      for (const t of this.things) t.gone = this.far(t) > KNOW.gone;
      this.things = this.things.filter((t) => !t.gone);
    }
    const at = net && ((net.ride && !net.ride.done && net.ride.edge) || net.at);
    if (at !== this.was) this.todo = true;
    this.was = at;
    if (this.todo && net) {
      this.left = leap && !unseen ? Infinity : work;
      this.walks = (this.walks || 0) + 1;
      this.todo = !this.walk(sim, x, z);
    }
    this.settleWaiting(leap || unseen, dt);
  }

  /** The high land's three patches, empty until `updateHigh` fills them. */
  openHigh() {
    return (this.high ||= { fine: new Patch(new Float32Array(N * N), 1), wide: new Patch(this.H, C / CUT.cell), far: new Patch(new Float32Array(N * N), (4 * C) / CUT.cell) });
  }

  /** The high land: the same frame, from the ground of the map. */
  updateHigh(ground, x, z, unseen) {
    const { fine, wide, far } = this.openHigh();
    this.x = x;
    this.z = z;
    fine.centre(x, z);
    wide.centre(x, z);
    far.centre(x, z);
    // (all at once when you are put down somewhere new; from the tunnel bit by bit)
    let n = unseen ? FINE.unseen : fine.left + wide.left + far.left > 20000 ? Infinity : FINE.frame;
    for (const patch of [fine, wide, far]) if (n > 0) n -= patch.fill(ground, n, this.more);
    this.version = fine.version + wide.version + far.version;
  }

  /** Breadth first by metres of road from you; false when the work for this frame ran out. */
  walk(sim, x, z) {
    const { net, player: p } = sim, here = { x: -this.shift.x, z: -this.shift.z }, seen = new Set(), queue = [];
    const push = (d, edge, end, o, rides) => {
      if (d <= KNOW.path && !seen.has(edge)) queue.push({ d, edge, end, o, rides });
    };
    /** A motorway whose own coordinates are `o` from base, and what stands beside it in the far land. */
    const motorway = (o, d, s) => {
      const road = net.home ? net.home.road : p.road;
      const key = this.once(net, `${Math.round(o.x)}:${Math.round(o.z)}`, () => ({})).v;
      this.along(key, road, TUNNEL.clearA - 1500, TUNNEL.clearB + 1500, LEVEL.motorway, o, d, s, 80);
      const marks = this.once(net, 'marks', () => relicsNear(TUNNEL.b, TUNNEL.c, { road }).map((m) => ({ ...road.toWorld(m.s, m.lat, {}), s: m.s, r: m.r }))).v;
      marks.forEach((m, i) => this.spot(key[`k${i}`] ||= {}, m.x, m.z, m.r, o, d + Math.abs(m.s - s)));
    };
    const spent = () => this.left <= 0;
    const inReach = (n, o) => Math.hypot(n.x + o.x - x, n.z + o.z - z) < KNOW.track;

    const ride = net.ride && !net.ride.done ? net.ride : null;
    if (ride) push(0, ride.edge, ride.s, here, net.rides);
    else if (net.at) push(0, net.at, p.s, here, net.rides);
    else {
      motorway(here, 0, p.s);
      if (!net.way.salt) for (const j of junctionsNear(TUNNEL.b, TUNNEL.c)) {
        if (!inFarLand(j.sBridge)) continue;
        const r = net.rootsOf(j);
        for (const sg of [1, -1]) push(Math.abs(j.sBridge - p.s), r[sg], r[sg].root.end ? r[sg].L : 0, here, net.rides);
      }
    }
    while (queue.length) {
      let k = 0;
      for (let i = 1; i < queue.length; i++) if (queue[i].d < queue[k].d) k = i;
      const { d, edge: E, end: s, o, rides } = queue.splice(k, 1)[0];
      if (seen.has(E)) continue;
      seen.add(E);
      if (spent()) return false;
      this.along(E, E.line, 0, E.L, LEVEL.road, o, d, s);
      if (E.kind) this.track(E, d, s, o, rides, { push, inReach, net });
      else this.nroad(E, d, s, o, rides, { push, inReach, net, motorway, dir: p.dir });
    }
    return !spent();
  }

  /** A guideway edge: its join, what stands beside it, the way off at its gatehouse, and the edges it leads to. */
  track(E, d, s, o, rides, { push, inReach, net }) {
    if (E.join) this.along(E.join, E.join.line, 0, E.join.L, LEVEL.road, o, d + Math.max(0, E.join.s - E.join.L - s, s - E.join.s), 0);
    if (E.kind === 'track') {
      const v = this.once(E, 'sight', () => this.sight(E, net));
      // (made from lines that stand `o` from base, so its places do too)
      if (v.v) for (const q of v.v.at) this.spot(q, q[0], q[1], SIZE[v.v.kind].r, v.o0 || (v.o0 = { ...o }), d + Math.abs(v.v.s - s) - 700); // (seen from further than a road)
    }
    const dEnd = d + Math.max(0, E.L - s);
    if (E.from && inReach(E.from, o)) for (const a of Object.values(E.from.arms)) push(d + s, a, 0, o, rides);
    if (E.end && inReach(E.end, o)) for (const a of Object.values(E.end.arms)) push(dEnd, a, 0, o, rides);
    if (E.kind === 'off') {
      const w = this.wayOff(E, net, o);
      push(dEnd, w.v.edge, 0, w.o, rides);
    }
  }

  /** The N-road a way off leads to. The sim makes its own when it needs it; this one is ours, so nothing of the ride changes. */
  wayOff(E, net, o) {
    const w = this.once(E, 'way', () => net.wayOff({ ...E, wayOff: null }));
    w.o0 ||= { ...o };
    return { v: w.v, o: w.o0 };
  }

  /** What the guideway's view will put beside this edge (rideSights.js), which keeps clear of the way off next to it. */
  sight(E, net) {
    if (!E.from || E.from.type !== 'off') return sightOf(E);
    const { on, off } = E.from.arms;
    if (E !== on || off.wayOff) return sightOf(E);
    return sightOf({ ...E, from: { arms: { off: { ...off, wayOff: net.wayOff({ ...off }) } } } });
  }

  /** An N-road: the roads at both its ends, a gatehouse's tracks, or the motorway it comes out at. */
  nroad(E, d, s, o, rides, { push, inReach, net, motorway, dir }) {
    for (const end of [0, 1]) {
      const n = end ? E.b : E.a, to = d + (end ? Math.max(0, E.L - s) : Math.max(0, s));
      const gate = E.gateAt(end);
      if (!n || !(gate || E.rootAt(end) ? inReach(n, o) : to < KNOW.node)) continue;
      if (gate) {
        const g = this.once(E, `gate${rides}`, () => ({ gw: this.gate(E, end, rides), second: secondLine(E) }));
        g.o0 ||= { ...o };
        this.along(g.v.second, g.v.second, 0, SECOND_L, LEVEL.road, g.o0, to, 0);
        // (back onto the track you came off: only once you have turned round)
        if (!E.gateFrom || end || (E === net.at && dir < 0)) push(to, g.v.gw.first, 0, g.o0, rides + 1);
      } else if (E.rootAt(end)) {
        // (only the far land's own junction; a way home meets it where the world will have moved to)
        const { j, sg, way } = E.root;
        if (way !== net.way || way.salt || !inFarLand(j.sBridge)) continue;
        const r = rootSpec(net.road, (net.seed + (way.salt || 0)) >>> 0, j, sg);
        const m = { x: n.x + o.x - r.x, z: n.z + o.z - r.z };
        motorway(m, to, j.sBridge);
        const other = net.rootsOf(j)[-sg];
        push(to, other, other.root.end ? other.L : 0, m, rides);
      } else for (const a of n.arms) push(to, a.edge, a.end ? a.edge.L : 0, o, rides);
    }
  }

  /** The track that will start at a gatehouse: the same place and seed as the ride's (ride.js). */
  gate(E, end, rides) {
    const dir = end ? 1 : -1, n = end ? E.b : E.a, q = E.line.sample(end ? E.L : 0, {}), off = E.C.off;
    return new Guideway({ x: n.x + q.nx * dir * off, z: n.z + q.nz * dir * off, h: wrapAngle(n.h), seed: (E.seed ^ rides) >>> 0 });
  }
}
