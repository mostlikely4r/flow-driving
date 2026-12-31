// F-48, the high land, build E: the guideway as the far land's one map has it, as lines in the world. Numbers only.
//
// Each direction is a `main` line that closes on itself (the stretch both loops share and one of the loops) and a
// `side` line (the other loop), which leaves the main one at the split, on its left and over the other direction, and
// comes back in at its start. Seven stops, each for one direction: a ramp `off` to a gatehouse and one `on` from it.
// The ride (guideway.js) is cut from these lines, and the view (guidewayView.js) draws them.
import { MAP, MapLine, landAt, unpack } from './farMap.js';
import { Road, ROAD_STEP } from './road.js';
import { clamp, smooth01, wrapAngle } from './util.js';

export const GW = {
  v: 200 / 3.6, vGate: 80 / 3.6, acc: 1.5, // m/s, m/s, m/s²
  deckT: 0.5, half: 2.3, laneHalf: 1.75, // m: the deck, half its width
  bankMax: 7.5, side: 0.95, up: 0.67, // degrees; m/s²: the push sideways after the bank, and up or down, a ramp is ridden at
  decide: 500, noseGap: 4.6, // m before a node your choice is fixed; the two decks part where their middles are this far apart
  lane: 0.02, // m: the red lane's surface, over the deck's top
};
const SIDE = (MAP.guideway?.apart ?? 12) / 2; // (landmap.js loads this before there is a map)
const PAD = 120;
const BANK = Math.tan((GW.bankMax * Math.PI) / 180);
export const LEAD = 40; // m a ramp or a hop runs on its line before it parts from it

/** Made-up places: a stop's own name. */
const PLACES = ['Oudelande', 'Westerbroek', 'Hoogveen', 'Zandkamp', 'Elzendorp', 'Rietkerk', 'Molenhoek', 'Vlietzicht', 'Dorrewold'];
export const stopName = (id) => PLACES[id % PLACES.length];

/**
 * A line from places close together ([{ x, z, y, h, k }], the way it is ridden; headings may jump a turn), as the
 * game's `Road`: a point every 2 m, s = 0 at place `a` and L at place `b`; what lies before and after stays as its pads.
 */
export class WayLine extends Road {
  constructor(pts, a = 0, b = pts.length - 1) {
    super(1);
    this.queue = [];
    const n = pts.length, at = new Float64Array(n);
    for (let i = 1; i < n; i++) at[i] = at[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    const len = at[b] - at[a];
    this.L = 2 * Math.max(1, Math.round(len / 2));
    this.sStart = -PAD;
    const N = (this.L + 2 * PAD) / ROAD_STEP + 1, scale = len / this.L;
    for (const q of ['px', 'pz', 'ph', 'pk', 'py', 'pg']) this[q] = new Array(N);
    let i = 0, h0 = null;
    for (let j = 0; j < N; j++) {
      const s = j * ROAD_STEP - PAD, u = at[a] + (s < 0 ? s : s > this.L ? len + s - this.L : s * scale);
      while (i < n - 2 && at[i + 1] < u) i++;
      const p = pts[i], q = pts[i + 1], d = at[i + 1] - at[i], f = d > 1e-9 ? (u - at[i]) / d : 0, t = clamp(f, 0, 1), past = (f - t) * d;
      let h = p.h + wrapAngle(q.h - p.h) * t;
      if (h0 != null) h = h0 + wrapAngle(h - h0);
      h0 = h;
      this.ph[j] = h;
      this.pk[j] = past ? 0 : p.k + (q.k - p.k) * t;
      this.px[j] = p.x + (q.x - p.x) * t + Math.sin(h) * past;
      this.pz[j] = p.z + (q.z - p.z) * t + Math.cos(h) * past;
      this.py[j] = p.y + (q.y - p.y) * t + (past && d > 1e-9 ? ((q.y - p.y) / d) * past : 0);
    }
    for (let j = 0; j < N; j++) this.pg[j] = (this.py[Math.min(N - 1, j + 1)] - this.py[Math.max(0, j - 1)]) / (ROAD_STEP * (Math.min(N - 1, j + 1) - Math.max(0, j - 1)));
    this.cx = this.px[N - 1];
    this.cz = this.pz[N - 1];
    this.heading = this.ph[N - 1];
  }

  planMore() {
    this.queue.push({ len: 400, k0: 0, k1: 0 });
  }

  extend() {
    super.extend();
    const g = this.pg[this.pg.length - 1];
    this.py.push(this.py[this.py.length - 1] + g * ROAD_STEP);
    this.pg.push(g);
  }
}
// (the heights are read as a MapLine reads its own)
for (const f of ['yAt', 'gradeAt']) {
  const key = f === 'yAt' ? 'py' : 'pg';
  WayLine.prototype[f] = function (s) {
    this.ensure(s);
    const a = this[key], u = Math.max(0, (s - this.sStart) / ROAD_STEP), i = Math.floor(u);
    return a[i] + (a[i + 1] - a[i]) * (u - i);
  };
}

/** How fast each 2 m of a line may be ridden, from its bends, its tops and dips, and `v0` and `v1` at its ends (0: free). */
export function speeds(line, v0 = 0, v1 = 0) {
  const n = line.L / 2 + 1, i0 = -line.sStart / 2, v = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let k = 0, up = 0;
    for (let j = -5; j <= 5; j++) k += Math.abs(line.pk[i0 + i + j] || 0) / 11;
    up = Math.abs((line.pg[i0 + i + 5] ?? 0) - (line.pg[i0 + i - 5] ?? 0)) / 20;
    v[i] = Math.min(GW.v, Math.sqrt((GW.side + 9.81 * BANK) / Math.max(1e-6, k)), Math.sqrt(GW.up / Math.max(1e-6, up)));
  }
  if (v0) v[0] = v0;
  if (v1) v[n - 1] = v1;
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 4 * GW.acc * 0.97));
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 4 * GW.acc * 0.97));
  return v;
}

const lerp = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t, y: p.y + (q.y - p.y) * t, h: p.h + wrapAngle(q.h - p.h) * t, k: p.k + (q.k - p.k) * t });

/** The places of a line every 2 m, from s = a to b. */
export function placesOf(line, a = 0, b = line.L) {
  const out = [], i0 = -line.sStart / 2;
  for (let i = Math.round(a / 2); i <= Math.round(b / 2); i++) out.push({ x: line.px[i0 + i], z: line.pz[i0 + i], y: line.py[i0 + i], h: line.ph[i0 + i], k: line.pk[i0 + i] });
  return out;
}

/** The place in a row nearest to p, looked for near place i first. */
function nearest(row, p, i, reach) {
  let best = i, d = Infinity;
  for (let j = Math.max(0, i - reach); j <= Math.min(row.length - 1, i + reach); j++) {
    const e = (row[j].x - p.x) ** 2 + (row[j].z - p.z) ** 2;
    if (e < d) { d = e; best = j; }
  }
  return best;
}

export class GuideMap {
  /** frame: where the map lies in the world (farMap.js), or null for the map's own places. */
  constructor(frame = null) {
    this.frame = frame;
    const G = MAP.guideway, track = (this.tracks = {});
    for (const t of G.tracks) track[t.id] = new MapLine(unpack(t.p), frame);
    /** One direction of a track: its places every 2 m or so, the way it is ridden. */
    const directed = (id, dir) => {
      const line = track[id], out = [], i0 = -line.sStart / 2, n = line.L / 2;
      for (let q = 0; q <= n; q++) {
        const i = i0 + (dir > 0 ? q : n - q), h = line.ph[i] + (dir > 0 ? 0 : Math.PI), k = dir * line.pk[i];
        out.push({ x: line.px[i] - Math.cos(h) * SIDE, z: line.pz[i] + Math.sin(h) * SIDE, y: line.py[i], h, k: k / (1 + k * SIDE) });
      }
      return out;
    };
    const free = (p) => placesOf(new MapLine(unpack(p), frame));
    const index = (id, dir, s) => Math.round((dir > 0 ? s : track[id].L - s) / 2);
    /** `own` runs on `row` from place i on for its first LEAD m: from the one onto the other. */
    const ease = (own, row, i) => {
      const n = LEAD / 2;
      for (let q = 0; q <= n; q++) own[q] = lerp(row[Math.min(row.length - 1, i + q)], own[q], smooth01(q / n));
      return own;
    };
    const easeEnd = (own, row, i) => {
      const n = LEAD / 2, m = own.length - 1;
      for (let q = 0; q <= n; q++) own[m - q] = lerp(row[Math.max(0, i - q)], own[m - q], smooth01(q / n));
      return own;
    };

    this.dirs = {};
    for (const dir of [1, -1]) {
      const hop = MAP.hops.find((h) => h.dir === dir), mainLoop = hop.to === 'left' ? 'right' : 'left';
      const shared = directed('shared', dir), loop = directed(mainLoop, dir), other = directed(hop.to, dir);
      const main = [...shared, ...loop.slice(1)];
      const own = free(hop.p), i = nearest(main, own[0], index('shared', dir, hop.s0), 40), j = nearest(other, own[own.length - 1], index(hop.to, dir, hop.s1), 40);
      const side = [...easeEnd(ease(own, main, i), other, j), ...other.slice(j + 1)];
      // (before the split the side line's pad is the shared one; after its end, the shared one's start)
      const n = PAD / 2;
      const D = (this.dirs[dir] = {
        dir, mainLoop, sideLoop: hop.to,
        main: new WayLine([...main.slice(-n - 1, -1), ...main, ...main.slice(1, n + 1)], n, n + main.length - 1),
        side: new WayLine([...main.slice(Math.max(0, i - n), i), ...side, ...main.slice(1, n + 1)], n, n + side.length - 1),
      });
      D.split = this.at(D.main, main[i], i * 2);
      D.rows = { main, side, j, hop: own.length };
    }
    this.gates = MAP.gates.map((g) => {
      const D = this.dirs[g.dir], ramp = {};
      for (const w of ['off', 'on']) {
        const own = free(g[w].p), at = own[w === 'off' ? 0 : own.length - 1];
        const lineId = g[w].track === 'shared' || g[w].track === D.mainLoop ? 'main' : 'side', row = D.rows[lineId];
        const s = index(g[w].track, g.dir, g[w].s), sh = track.shared.L / 2;
        const guess = lineId === 'side' ? s - D.rows.j + D.rows.hop - 1 : g[w].track === 'shared' ? s : s + sh;
        const i = nearest(row, at, guess, 60);
        if (w === 'off') ease(own, row, i);
        else easeEnd(own, row, i);
        const before = w === 'off' ? row.slice(Math.max(0, i - PAD / 2), i) : [], after = w === 'on' ? row.slice(i + 1, i + 1 + PAD / 2) : [];
        const line = new WayLine([...before, ...own, ...after], before.length, before.length + own.length - 1);
        ramp[w] = { line, on: lineId, s: this.at(D[lineId], row[i], guess * 2), vs: speeds(line, w === 'on' ? GW.vGate : GW.v, w === 'off' ? GW.vGate : 0) };
      }
      const w = frame ? frame.world(g.x, g.z) : { x: g.x, z: g.z };
      return { id: g.id, dir: g.dir, hub: g.hub, name: stopName(g.id), x: w.x, z: w.z, y: g.y, h: g.h + (frame ? frame.h : 0), ...ramp };
    });
    for (const D of Object.values(this.dirs)) delete D.rows;
    this.matchBank();
  }

  /**
   * Where a line lies against another (a ramp on or off the track, the side loop at its split and join), its
   * deck takes the other's bank there, easing into it over 150 m before the nose: the two decks lie flush, as
   * the old track's did. Only the curvature the bank (and the car's lean) is read from changes: the geometry and
   * the speeds the line was given stay as the map planned them.
   */
  matchBank() {
    const EASE = 150, STEP = 2, orig = new Map(this.lines.map((e) => [e.line, e.line.pk.slice()])), info = new Map(this.lines.map((e) => [e.line, e]));
    const kAt = (line, s) => {
      const a = orig.get(line), i = Math.round((s - line.sStart) / STEP);
      return i >= 0 && i < a.length ? a[i] : 0;
    };
    // (the speed a line's bank is made for: its own bends, and a ramp's climb or fall to its gatehouse)
    const vOf = (line, s) => {
      const e = info.get(line), vs = e && e.gate && e.gate[e.ramp].vs;
      return vs ? vs[Math.max(0, Math.min(vs.length - 1, Math.round(s / 2)))] : GW.v;
    };
    for (const e of this.lines) for (const b of e.beside) {
      const own = e.line, other = b.line, dir = b.end ? -1 : 1, rows = [];
      let sM = b.at, noseEnd = null;
      for (let d = 0; d <= Math.min(1500, own.L); d += STEP) {
        const s = b.s + dir * d;
        if (s < 0 || s > own.L) break;
        const p = own.sample(s, {}), q = other.project(p.x, p.z, sM, {});
        sM = q.s;
        if (Math.abs(q.lat) >= GW.noseGap && d > 0) noseEnd ??= d;
        rows.push({ s, d, so: sM });
        if (noseEnd != null && d >= noseEnd + EASE) break;
      }
      if (noseEnd == null) continue; // (it never lies against it)
      for (const r of rows) {
        const w = r.d <= noseEnd ? 1 : 1 - smooth01((r.d - noseEnd) / EASE);
        if (w <= 0) continue;
        const i = Math.round((r.s - own.sStart) / STEP), k = kAt(own, r.s), v1 = vOf(own, r.s), v2 = vOf(other, r.so);
        const target = kAt(other, r.so) * ((v2 / v1) ** 2); // (the same bank at this line's own speed)
        if (i >= 0 && i < own.pk.length) own.pk[i] = k + (target - k) * w;
      }
    }
  }

  /** Metres along a line of a place on it, near s. */
  at(line, p, s) {
    return clamp(line.project(p.x, p.z, s, {}).s, 0, line.L);
  }

  /** Places on a main or a side line beside every ~`span` m of the map's own tracks (the same for both directions); null for a ramp. */
  stations(line, span) {
    const D = Object.values(this.dirs).find((q) => q.main === line || q.side === line);
    if (!D) return null;
    const out = [], p = {}, main = line === D.main;
    let s = main ? 0 : line.L - this.tracks[D.sideLoop].L;
    for (const id of main ? ['shared', D.mainLoop] : [D.sideLoop]) {
      const t = this.tracks[id], n = Math.round(t.L / span);
      for (let i = 0; i <= n; i++) {
        t.sample(((D.dir > 0 ? i : n - i) * t.L) / n, p);
        const q = line.project(p.x, p.z, s, {});
        // (not where the side line still runs on its own way over the other direction)
        if (Math.abs(Math.abs(q.lat) - SIDE) < 0.5 && q.s >= 0 && q.s <= line.L && (!out.length || q.s > out[out.length - 1] + 20)) out.push(q.s);
        s = q.s + t.L / n;
      }
      s -= t.L / n;
    }
    return out;
  }

  /** Every line there is to draw: [{ id, line, gate, ramp, beside: the lines it leaves or comes into, [{ line, s: here, at: there, end }] }]. */
  get lines() {
    if (this._lines) return this._lines;
    const out = [];
    for (const D of Object.values(this.dirs)) {
      const d = D.dir > 0 ? 'up' : 'down', main = { id: `${d}`, line: D.main, closed: true, beside: [] }, side = { id: `${d}-side`, line: D.side, beside: [{ line: D.main, s: 0, at: D.split, end: 0 }, { line: D.main, s: D.side.L, at: D.main.L, end: 1 }] };
      out.push(main, side);
      for (const g of this.gates) if (g.dir === D.dir) {
        const at = (r) => D[r.on];
        out.push({ id: `on${g.id}`, gate: g, ramp: 'on', line: g.on.line, beside: [{ line: at(g.on), s: g.on.line.L, at: g.on.s, end: 1 }] });
        out.push({ id: `off${g.id}`, gate: g, ramp: 'off', line: g.off.line, beside: [{ line: at(g.off), s: 0, at: g.off.s, end: 0 }, { line: g.on.line, s: g.off.line.L, at: 0, end: 1, back: true }] });
      }
    }
    return (this._lines = out);
  }
}

/** Where a ramp has come so low that it lies on a bank of its own, as a road does: metres of it from its gatehouse. */
export function lowEnd(rows, fromStart) {
  const n = rows.length, at = (i) => rows[fromStart ? i : n - 1 - i];
  let i = 0;
  while (i < n - 1 && at(i)[1] - landAt(at(i)[0], at(i)[2]) < 4.4) i++;
  return i;
}
