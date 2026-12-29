// F-49: the railway beside the motorway, without any rendering: where a stretch of
// it runs, and the train that comes past while you are there. `railScenery.js`
// draws both; the land, the plants and the landmarks keep off it by asking here.
//
// A stretch comes out of a wood far out on the left, curves in until it lies 50 m
// from the middle of the road, runs beside you, and curves away into another wood.
// It stays between two junctions: their N-roads go on for ever (F-31), so nothing
// can pass behind them. Traffic, bot and journal know nothing of any of this.
import { CONFIG } from './config.js';
import { hash01, smooth01, clamp, KMH } from './util.js';
import { pavementEdge, guardrailLat } from './layout.js';
import { junction, overpassS, inJunction, inSplitZone } from './junctions.js';
import { estatesNear, setLandClear, FIELD_Y, FAR_Y } from './land.js';
import { rootLine } from './nroad.js';
import { SPLIT } from './route.js';

export const RAIL = {
  lat: 50, // from the middle of the road, where it runs beside you
  gauge: 1.435,
  half: 2, // each track's middle, from the middle of the two
  bed: 0.6, // the ballast's top over the field
  R: 1150, // m, the curves in and out (nothing under 1,000)
  ease: 120, // m, into and out of a curve
  turn: (62 * Math.PI) / 180, // how far it turns from the road
  out: 900, // it ends this far out...
  wood: 260, // ...in a wood this long, where a whole train is hidden
  minRun: 600, // shortest part that runs beside the road
  clearN: 215, // from an N-road: its drawn fields reach 200 m
  mastM: 60,
};
export const TRAIN = { kmh: 140, coaches: 8, pitch: 25, len: 200 };
const STEP = 10; // m between a stretch's points
const NEAR = 100; // m from the road: "close"

const blockM = () => ((CONFIG.junctionEveryKm[0] + CONFIG.junctionEveryKm[1]) / 2) * 1000;

/** One railway stretch, as points every 10 m along the middle of its two tracks (u). */
export class RailStretch {
  constructor(id, salt, pts, run) {
    this.id = id;
    this.step = pts.step;
    this.salt = salt;
    this.pts = pts; // [{ x, z, h, s, lat, y }], u = step * i + u0
    this.u0 = -RAIL.wood;
    this.L = (pts.length - 1) * this.step - 2 * RAIL.wood; // from wood's edge (u = 0) to wood's edge
    this.run = run; // [s, s] where it runs beside the road
    const span = (lat) => {
      const p = pts.filter((q) => q.lat > -lat);
      return [p[0].s, p[p.length - 1].s];
    };
    this.near = span(NEAR); // [s, s] within 100 m of the road
    this.open = span(330); // [s, s] where the land on the left lies open for it
    this.s0 = pts[0].s;
    this.s1 = pts[pts.length - 1].s;
    this.box = [Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.z)), Math.max(...pts.map((p) => p.z))];
  }

  /** The place at u, `off` metres to the right (towards the road). */
  at(u, off = 0, out = {}) {
    const f = clamp((u - this.u0) / this.step, 0, this.pts.length - 1.001), i = Math.floor(f), t = f - i;
    const a = this.pts[i], b = this.pts[i + 1];
    const h = a.h + (b.h - a.h) * t;
    out.x = a.x + (b.x - a.x) * t - Math.cos(h) * off;
    out.z = a.z + (b.z - a.z) * t + Math.sin(h) * off;
    out.y = a.y + (b.y - a.y) * t;
    out.h = h;
    out.s = a.s + (b.s - a.s) * t;
    out.lat = a.lat + (b.lat - a.lat) * t;
    return out;
  }

  /** Where on the track you are level with it at s. */
  uAt(s) {
    let a = 0, b = this.pts.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (this.pts[m].s <= s) a = m;
      else b = m;
    }
    const p = this.pts[a], q = this.pts[b];
    return this.u0 + this.step * (a + clamp((s - p.s) / Math.max(1e-6, q.s - p.s), 0, 1));
  }

  /** Is (x, z) within r of the middle of the tracks? */
  within(x, z, r) {
    const [x0, x1, z0, z1] = this.box;
    if (x < x0 - r || x > x1 + r || z < z0 - r || z > z1 + r) return false;
    for (let i = 0; i < this.pts.length;) {
      const p = this.pts[i], d = Math.hypot(p.x - x, p.z - z);
      if (d < r) return true;
      i += Math.max(1, Math.floor((d - r) / this.step)); // (no nearer point can come sooner)
    }
    return false;
  }
}

/** Every railway stretch of a route. */
export class Rails {
  constructor(route, seed = CONFIG.seed) {
    this.route = route;
    this.seed = seed;
    this.cells = new Map();
    this.opens = new Map();
    this.version = 0;
    this.way = () => 0; // the salt of the motorway you are on (F-31: an N-road can bring you to another)
    this.on = 0;
  }

  /** The centre line of the road with this salt (0: the one you started on). */
  roadOf(salt) {
    const r = this.route;
    if (!r.splits) return salt ? null : r;
    if (r.edge.salt === salt) return r.edge.road;
    for (const n of r.nodes) for (const e of [n.edge, n.branch]) if (e.salt === salt) return e.road;
    return null;
  }

  saltAt(s) {
    return this.route.splits ? this.route.edgeAt(s).salt : 0;
  }

  /** A choice at a split changes which splits come after it: what was worked out is dropped. */
  fresh() {
    const r = this.route;
    const on = this.way();
    if (on !== this.on) {
      this.on = on;
      this.version = null;
    }
    if (!r.splits) {
      if (this.version !== null) return;
      this.version = 0;
      this.cells.clear();
      this.opens.clear();
      return;
    }
    let v = r.edge.salt;
    for (const n of r.nodes) if (n.chosen) v = v * 31 + n.id * 2 + (n.chosen === 'branch' ? 1 : 0);
    if (v === this.version) return;
    this.version = v;
    this.cells.clear();
    this.opens.clear();
  }

  /** Where the land on the left of [a, z] lies open for a railway (land.js asks this for every row it draws). */
  openIn(a, z, salt) {
    this.fresh();
    const key = `${a}:${salt}`;
    let o = this.opens.get(key);
    if (!o) this.opens.set(key, (o = this.near(a, z, salt).map((st) => st.open)));
    return o;
  }

  /** The stretches that reach into [sa, sb]. */
  near(sa, sb, salt = 0) {
    this.fresh();
    const out = [];
    for (let b = Math.floor(sa / blockM()) - 2; b <= Math.floor(sb / blockM()) + 1; b++) {
      const key = `${b}:${salt}`;
      if (!this.cells.has(key)) this.cells.set(key, this.cell(b, salt));
      const st = this.cells.get(key);
      if (st && st.s1 > sa && st.s0 < sb) out.push(st);
    }
    return out;
  }

  /** The next stretch that begins after s. */
  next(s, salt = 0, within = 200000) {
    for (let a = s; a < s + within; a += 4000) {
      const st = this.near(a, a + 4000, salt).find((x) => x.s0 > s);
      if (st) return st;
    }
    return null;
  }

  /** Is (x, z) within r of a track near s? */
  within(x, z, r, s, salt = 0) {
    return this.near(s - 1500, s + 1500, salt).some((st) => st.within(x, z, r));
  }

  /**
   * The stretch between junction b and junction b + 1, or null. A split zone takes
   * its part of the land; an estate on the left, a viaduct's embankment and an
   * N-road's fields are gone round, or there is no railway here.
   */
  cell(b, salt) {
    const road = this.roadOf(salt);
    if (!road) return null;
    const ends = [junction(b), junction(b + 1)];
    const kept = ends.map((j) => !inSplitZone(j.spanA, j.spanB));
    const zones = kept.every(Boolean) || !this.route.splits ? [] : this.route.nodesNear(ends[0].spanA, ends[1].spanB).map((n) => [n.g - SPLIT.zoneBefore, n.g + SPLIT.zoneAfter]);
    const over = (j) => zones.filter(([x, y]) => x < j.spanB && y > j.spanA);
    const lo = kept[0] ? ends[0].sBridge : Math.max(...over(ends[0]).map((q) => q[1]));
    const hi = kept[1] ? ends[1].sBridge : Math.min(...over(ends[1]).map((q) => q[0]));
    if (!(hi - lo > RAIL.minRun + 1500) || lo < 0 || inSplitZone(lo + 1, hi - 1)) return null;

    const E = pavementEdge(), G = guardrailLat();
    const ests = estatesNear(lo - 100, hi + 100).filter((e) => e.sg < 0);
    const vias = [];
    for (let K = Math.floor(lo / 1000) - 1; K <= Math.floor(hi / 1000) + 1; K++) if (overpassS(K) != null) vias.push(overpassS(K));
    const blocked = (s, lat) => {
      const l = -lat;
      if (vias.some((o) => Math.abs(s - o) < 45) && l < G + 7 + 45 + 25) return true;
      if (ests.some((e) => s > e.sA - 30 && s < e.sB + 30 && l > E + e.d0 - 75 && l < E + e.dMax + 40)) return true;
      return inJunction(s, lat, 14);
    };
    const nroads = [];
    ends.forEach((j, i) => {
      if (!kept[i]) return;
      const { line, L } = rootLine(road, this.seed + this.on, j, -1);
      for (let s = 0; s < Math.min(2900, L); s += 40) {
        const p = line.sample(s, {});
        nroads.push([p.x, p.z]);
      }
    });
    const clear = (x, z) => {
      for (const p of nroads) if (Math.abs(p[0] - x) < RAIL.clearN && Math.abs(p[1] - z) < RAIL.clearN && Math.hypot(p[0] - x, p[1] - z) < RAIL.clearN) return false;
      return true;
    };

    /** The way out from the road at s, going up (dir 1) or down the road: its points, or null. */
    const tail = (sFrom, dir) => {
      const p = road.toWorld(sFrom, -RAIL.lat, {}), back = dir < 0 ? Math.PI : 0, q = {};
      let { x, z } = p, h = p.h + back, k = dir * p.k, s = sFrom, straight = false, rest = -1;
      const pts = [];
      for (let i = 0; i < 260; i++) {
        road.project(x, z, s, q);
        s = q.s;
        if (dir * (h - q.h - back) >= RAIL.turn) straight = true;
        if (rest < 0 && q.lat < -RAIL.out) rest = RAIL.wood / STEP;
        if (s < lo || s > hi || q.lat > -RAIL.lat + 3 || blocked(s, q.lat) || !clear(x, z)) return null;
        pts.push({ x, z, h: h - back, s, lat: q.lat });
        if (rest >= 0 && rest-- === 0) {
          // the road itself does not come round to the wood
          for (let t = s - 2400; t <= s + 2400; t += 80) {
            const o = road.sample(t, q);
            if (Math.hypot(o.x - x, o.z - z) < 650) return null;
          }
          return pts;
        }
        const want = straight ? 0 : dir / RAIL.R, dk = STEP / RAIL.ease / RAIL.R;
        k += clamp(want - k, -dk, dk);
        const m = h + (k * STEP) / 2;
        x += Math.sin(m) * STEP;
        z += Math.cos(m) * STEP;
        h += k * STEP;
      }
      return null;
    };

    // the longest part between two obstacles from whose ends a way out exists
    let best = null;
    const D = 80;
    for (let a = lo + 240; a < hi;) {
      if (blocked(a, -RAIL.lat)) { a += 20; continue; }
      let z = a;
      while (z + 20 < hi - 240 && !blocked(z + 20, -RAIL.lat)) z += 20;
      const need = Math.max(RAIL.minRun, best ? best.z - best.a : 0);
      let ta = null, tz = null, x = a, y = z;
      for (; y - x >= need && !(ta = tail(x, -1)); x += D);
      if (ta) for (; y - x >= need && !(tz = tail(y, 1)); y -= D);
      if (ta && tz) best = { a: x, z: y, ta, tz };
      a = z + 20;
    }
    if (!best) return null;

    // one line of the three parts, in even steps along the track itself
    const raw = best.ta.reverse();
    for (let s = best.a + 5; s < best.z - 2; s += 5) {
      const p = road.toWorld(s, -RAIL.lat, {});
      raw.push({ x: p.x, z: p.z, h: p.h, s, lat: -RAIL.lat });
    }
    raw.push(...best.tz);
    const pts = even(raw);
    // the bed: level beside the road, and down with the land where the field drops to the far plane
    const drop = (list) => {
      let far = 0;
      for (const p of list) {
        if (-p.lat - E > 285) far += STEP;
        p.y = RAIL.bed + FIELD_Y + (FAR_Y - FIELD_Y) * smooth01(far / 400);
      }
    };
    const half = pts.length >> 1;
    drop(pts.slice(half));
    drop(pts.slice(0, half).reverse());
    return new RailStretch(this.on ? `${b}:${salt}:${this.on}` : `${b}:${salt}`, salt, pts, [best.a, best.z]);
  }
}

/** A line's points again, in even steps of about STEP: [{ x, z, h, s, lat }] with its `step`. */
function even(raw) {
  const at = [0];
  for (let i = 1; i < raw.length; i++) at.push(at[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z));
  const len = at[at.length - 1], n = Math.round(len / STEP), out = [];
  for (let i = 0, k = 0; i <= n; i++) {
    const d = (len * i) / n;
    while (k < raw.length - 2 && at[k + 1] < d) k++;
    const f = clamp((d - at[k]) / (at[k + 1] - at[k]), 0, 1), a = raw[k], b = raw[k + 1], p = {};
    for (const c of ['x', 'z', 'h', 's', 'lat']) p[c] = a[c] + (b[c] - a[c]) * f;
    out.push(p);
  }
  out.step = len / n;
  return out;
}

// ---------------------------------------------------------------- the train
const V = TRAIN.kmh * KMH, HALF = TRAIN.len / 2;
const LEVEL = 0.45; // it draws level with you this far along the part close to the road
const PLAN_FROM = 2500; // m before a stretch: from here it is planned for you
const FIRST_S = 150; // the longest you wait for the first one
const AGAIN_S = [240, 420]; // and for the next, while you are still there

/**
 * The trains, on the sim's clock. Until its nose leaves the wood nobody can see a
 * train, and it is planned again every frame so that it will draw level with you
 * where the track is close. From the wood's edge on it runs at its own 140,
 * whatever you do.
 */
export class RailTraffic {
  constructor(rails) {
    this.rails = rails;
    this.on = new Map(); // stretch id -> { st, train, set, meet, due, count }
    this.clock = 0;
    this.lastS = null;
  }

  /** p: { s, v, dir, salt }: you along the motorway; v is your speed (m/s), `away` true on an N-road. */
  update(dt, p) {
    if (!(dt > 0)) return;
    this.clock += dt;
    // put down somewhere else (a reset, a jump): every train is planned afresh
    if (this.lastS != null && Math.abs(p.s - this.lastS) > 60 + p.v * dt * 3) this.on.clear();
    this.lastS = p.s;
    for (const o of this.on.values()) if (o.set) o.train.u += o.train.dir * V * dt;
    for (const st of this.rails.near(p.s - PLAN_FROM, p.s + PLAN_FROM, p.salt)) {
      if (!this.on.has(st.id)) this.on.set(st.id, { st, train: null, set: false, meet: null, due: null, count: 0 });
    }
    for (const [id, o] of this.on) {
      const { st } = o;
      if (p.s < st.s0 - 4500 || p.s > st.s1 + 4500) {
        this.on.delete(id);
        continue;
      }
      if (o.set) {
        const t = o.train;
        if (t.dir > 0 ? t.u - HALF < st.L : t.u + HALF > 0) continue;
        // it is in the wood at the far end
        o.train = null;
        o.set = false;
        o.count++;
        const r = hash01(parseInt(st.id, 10) * 31 + o.count, 760 + (CONFIG.seed | 0) % 97);
        o.due = this.clock + AGAIN_S[0] + (AGAIN_S[1] - AGAIN_S[0]) * r;
      }
      if (!p.away) this.plan(o, p);
    }
  }

  plan(o, p) {
    const { st } = o, dir = p.dir < 0 ? -1 : 1;
    const there = p.s > st.s0 && p.s < st.s1;
    if (o.due == null && there) o.due = this.clock + FIRST_S;
    const edge = dir > 0 ? -HALF : st.L + HALF; // its middle, when its nose is at the wood's edge
    const go = (u) => {
      o.train = { u, dir };
      o.set = true;
      o.meet = null;
    };
    if (o.count) {
      if (there && this.clock >= o.due) go(edge);
      return;
    }
    if (o.due != null && this.clock >= o.due) return go(edge);
    const [a, b] = dir > 0 ? st.near : [st.near[1], st.near[0]];
    if (o.meet == null || o.dir !== dir) {
      o.dir = dir;
      o.meet = a + (b - a) * LEVEL;
    }
    // how far it is past the wood's edge now, if you are to be level at s
    const v = Math.max(p.v, 0.5);
    const past = (s) => dir * (st.uAt(s) - edge) - (V * Math.max(0, dir * (s - p.s))) / v;
    let over = past(o.meet);
    if (over > 60) {
      // too late for that place (you began here, or sped up): the first one still possible
      for (let s = o.meet; dir * (b - s) > 0; s += dir * 25) {
        over = past(s);
        if (over <= 0) {
          o.meet = s;
          break;
        }
      }
    }
    if (over >= 0) go(edge);
    else o.train = { u: edge + dir * over, dir };
  }

  /** The trains anyone could see: [{ st, u, dir }], u its middle. */
  seen() {
    const out = [];
    for (const o of this.on.values()) if (o.set) out.push({ st: o.st, u: o.train.u, dir: o.train.dir });
    return out;
  }
}

const NONE = [];
/** The land's left side lies open beside a railway (land.js asks). */
export function bindRails(rails) {
  setLandClear(rails ? (a, z, sg, salt) => (sg < 0 ? rails.openIn(a, z, salt) : NONE) : null);
}
