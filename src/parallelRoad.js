// F-31 step 2: the parallel road (5.7) along an N-80, with cyclists and tractors.
//
// A narrow strip of asphalt behind one ditch, for whoever may not use the N-road.
// It comes out of a farmyard a few hundred metres past one node, runs along, and
// ends in another yard before the next: nobody on it ever crosses the N-road or a
// roundabout, or has anything to do with the traffic there.
//
// Its users are a queue per direction: they follow each other (IDM), never
// overtake, and make room for whoever comes the other way. No rendering code.
import { mulberry32, hash01, clamp, KMH } from './util.js';
import { idmAcc } from './roundabout.js';
import { VARIANTS } from './variants.js';

export const PARALLEL = { half: 1.75, gap: 3.4, turn: 16, drive: 45, share: 0.79 };
const PER_KM = { bike: 1.5, tractor: 0.4 }; // users per km, each way, by day
const NIGHT = 0.4;
const STEP = 4;
const TIP_HOLD = 90; // m: nobody comes out of a yard while you are this close to it
let NEXT = 10_000_001; // (their own numbers, clear of the traffic's)

/**
 * How far an arm's land reaches on one side before the next arm's begins
 * (`side` +1: right of s growing), at most `max`.
 */
export function armLimit(edge, s, side, max) {
  let lim = max;
  for (const end of [0, 1]) {
    const node = end ? edge.b : edge.a;
    const d = end ? edge.L - s : s;
    if (d > 420 || node.type === 'aansluiting') continue;
    const me = node.arms.find((a) => a.edge === edge && a.end === end);
    if (!me) continue;
    const right = end ? -side : side; // seen looking outward from the node
    let gap = Math.PI * 2;
    for (const o of node.arms) {
      if (o === me) continue;
      const g = (((right > 0 ? me.h - o.h : o.h - me.h) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      gap = Math.min(gap, g);
    }
    if (gap < 3) lim = Math.min(lim, Math.max(0, d) * Math.tan(gap / 2) + 1.5);
  }
  return lim;
}

/** The parallel road of an edge, or null: always the same one for the same edge. */
export function parallelOf(edge) {
  if (edge.side === undefined) edge.side = plan(edge);
  return edge.side;
}

function plan(e) {
  if (e.far) return null; // (F-48: no parallel road in the far land)
  if (e.cls !== 'N-80' || hash01(e.seed, 601) > PARALLEL.share) return null;
  const sg = hash01(e.seed, 602) < 0.5 ? 1 : -1;
  const lat = e.C.ditch[3] + PARALLEL.gap;
  const far = lat + PARALLEL.turn + PARALLEL.drive + 40; // (the yard is there)
  // each end: 100–300 m from the node, further where the next arm's land is in
  // the way, and out of the motorway's own land
  const inset = (end) => {
    let d = e.rootAt(end) ? 420 : 100 + PARALLEL.turn + 180 * hash01(e.seed, 603 + end);
    while (d < 700 && armLimit(e, end ? e.L - d : d, sg, far) < far) d += 20;
    return d;
  };
  const s0 = inset(0), s1 = e.L - inset(1);
  if (s1 - s0 < 500) return null;
  return new SidePath(e, sg, lat, s0, s1);
}

/** The road's line: out of one yard, along the N-road, into the other. `q` is metres along it. */
class SidePath {
  constructor(edge, sg, lat, s0, s1) {
    Object.assign(this, { edge, sg, lat, s0, s1 });
    const pts = (this.pts = []);
    const add = (s, l) => {
      const w = edge.line.toWorld(s, sg * l, {});
      pts.push({ x: w.x, z: w.z, s, l });
    };
    const R = PARALLEL.turn, D = PARALLEL.drive, out = lat + R;
    for (let d = D; d > 0; d -= STEP) add(s0 - R, out + d);
    for (let i = 6; i > 0; i--) add(s0 - R * Math.sin((i / 6) * (Math.PI / 2)), lat + R * (1 - Math.cos((i / 6) * (Math.PI / 2))));
    const n = Math.ceil((s1 - s0) / STEP);
    for (let i = 0; i <= n; i++) add(s0 + ((s1 - s0) * i) / n, lat);
    for (let i = 1; i <= 6; i++) add(s1 + R * Math.sin((i / 6) * (Math.PI / 2)), lat + R * (1 - Math.cos((i / 6) * (Math.PI / 2))));
    for (let d = STEP; d <= D; d += STEP) add(s1 + R, out + d);
    let q = 0;
    pts.forEach((p, i) => {
      if (i) q += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      p.q = q;
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      p.h = Math.atan2(b.x - a.x, b.z - a.z);
    });
    this.len = q;
    this.q0 = pts.find((p) => p.l === lat).q; // where it starts to run along...
    this.q1 = pts.findLast((p) => p.l === lat).q; // ...and stops
  }

  /** The middle of the road at q: { x, z, h, s }. */
  sample(q) {
    const P = this.pts;
    let lo = 0, hi = P.length - 2;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (P[m].q <= q) lo = m;
      else hi = m - 1;
    }
    const a = P[lo], b = P[lo + 1], t = (q - a.q) / (b.q - a.q);
    const dh = Math.atan2(Math.sin(b.h - a.h), Math.cos(b.h - a.h));
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, h: a.h + dh * clamp(t, 0, 1), s: a.s + (b.s - a.s) * t };
  }
}

/** Who is on it, while its N-road is simulated. */
export class SideLive {
  constructor(net, path) {
    this.net = net;
    this.path = path;
    this.y = path.edge.groundY(path.s0, path.lat) + 0.05;
    this.rng = mulberry32((path.edge.seed * 13 + 77) >>> 0);
    this.users = { 1: [], [-1]: [] }; // each way, the first in front
    this.wait = { 1: 0, [-1]: 0 };
    for (const dir of [1, -1]) {
      for (let u = path.len - 20 - this.next(0.5); u > 20; u -= 12 + this.next()) this.add(dir, u);
      this.wait[dir] = this.next() / 5;
    }
  }

  get perM() {
    return ((PER_KM.bike + PER_KM.tractor) / 1000) * (this.net.night ? NIGHT : 1);
  }

  /** Metres to the next user: exponential, on average what the numbers say. */
  next(k = 1) {
    return (-Math.log(1 - this.rng()) / this.perM) * k;
  }

  add(dir, u) {
    const r = this.rng;
    const bike = r() < PER_KM.bike / (PER_KM.bike + PER_KM.tractor);
    const make = (variant) => {
      const m = VARIANTS[variant];
      const v = { id: NEXT++, type: m.type, variant, len: m.len, width: m.width, frontLen: m.frontLen, u, v: 0, acc: 0, indicator: 0, brake: false, phase: r() * 6.28, lat: 0 };
      this.net.onAdd(v);
      return v;
    };
    const veh = make(bike ? 'bike' : r() < 0.55 ? 'tractorcart' : 'tractor');
    veh.v0 = (bike ? 15 + r() * 10 : 25 + r() * 15) * KMH;
    veh.home = bike ? 1.15 + r() * 0.2 : 0.35;
    veh.room = bike ? 1.3 : 1.35; // where it goes for whoever comes the other way
    if (bike && r() < 0.3) {
      // two of them, side by side
      veh.mate = make('bike');
      veh.home = 1.35;
      veh.room = 1.6;
    }
    veh.v = veh.v0;
    veh.lat = veh.home;
    this.users[dir].push(veh);
  }

  step(dt, p) {
    const { path } = this;
    const me = this.playerAt(p);
    for (const dir of [1, -1]) {
      const list = this.users[dir], other = this.users[-dir];
      let ahead = null;
      for (const v of list) {
        const q = dir > 0 ? v.u : path.len - v.u;
        // slowly round the corner to the yard
        const turning = q < path.q0 + 6 || q > path.q1 - 6;
        const v0 = turning ? Math.min(v.v0, (v.type === 'bike' ? 14 : 11) * KMH) : v.v0;
        let a = v.v > v0 + 0.3 ? -0.8 : idmAcc(v.v, v0, ahead ? ahead.u - v.u - (ahead.len + v.len) / 2 : 1e9, ahead ? ahead.v : v0, 0.7, 1.5, 1.4, 2);
        if (me != null) {
          const gap = dir * (me - q) - v.len / 2 - 2.6;
          if (gap > -3 && gap < 40) a = Math.min(a, idmAcc(v.v, v0, Math.max(0.2, gap), 0, 0.7, 1.5, 1.2, 2));
        }
        v.acc = clamp(a, -4, 1);
        v.v = Math.max(0, v.v + v.acc * dt);
        v.brake = v.type !== 'bike' && v.acc < -0.6;
        v.u += v.v * dt;
        v.phase = (v.phase + v.v * dt * 1.25) % (Math.PI * 2);
        // room for someone coming the other way
        const meets = other.some((o) => {
          const d = path.len - o.u - v.u;
          return d < 40 && d > -(o.len + v.len) / 2 - 1;
        });
        const to = meets ? v.room : v.home;
        v.lat += clamp(to - v.lat, -0.6 * dt, 0.6 * dt);
        ahead = v;
      }
      while (list.length && list[0].u > path.len) this.gone(list.shift());
      // the next one out of the yard
      this.wait[dir] -= dt;
      if (this.wait[dir] > 0) continue;
      const tip = path.sample(dir > 0 ? 0 : path.len);
      const last = list[list.length - 1];
      if ((last && last.u < last.len + 12) || (p && Math.hypot(p.x - tip.x, p.z - tip.z) < TIP_HOLD)) this.wait[dir] = 2;
      else {
        this.add(dir, 0);
        this.wait[dir] = this.next() / 6;
      }
    }
  }

  /** You, when you stand on it (across the ditch: it can be done): metres along it, or null. */
  playerAt(p) {
    const { path } = this;
    if (!p || !p.net || p.net.at !== path.edge || Math.abs(p.lat * path.sg - path.lat) > PARALLEL.half + 1.2) return null;
    if (p.s < path.s0 || p.s > path.s1) return null;
    return path.q0 + ((p.s - path.s0) / (path.s1 - path.s0)) * (path.q1 - path.q0);
  }

  /** Everyone on it, with a pose function: fn(user, poseAt(ahead), null). */
  each(fn) {
    for (const dir of [1, -1]) {
      for (const v of this.users[dir]) {
        const pose = (lat, back) => (ahead) => {
          const u = v.u + ahead - back;
          const w = this.path.sample(dir > 0 ? u : this.path.len - u);
          const r = dir * lat; // (right of the way they go)
          return { x: w.x - Math.cos(w.h) * r, z: w.z + Math.sin(w.h) * r, yaw: w.h + (dir < 0 ? Math.PI : 0), y: this.y };
        };
        fn(v, pose(v.lat, 0), null);
        if (v.mate) {
          v.mate.v = v.v;
          v.mate.acc = v.acc;
          v.mate.phase = (v.phase + 1.9) % (Math.PI * 2);
          fn(v.mate, pose(v.lat - 0.78, 0.35), null);
        }
      }
    }
  }

  gone(v) {
    this.net.onRemove(v);
    if (v.mate) this.net.onRemove(v.mate);
  }

  drop() {
    for (const list of Object.values(this.users)) {
      for (const v of list) this.gone(v);
      list.length = 0;
    }
  }
}
