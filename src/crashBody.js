// F-70: the sliding model of a crash. Flat rigid bodies, no Three.js, no randomness (crash.js uses it).
//
// Axes as in the game: forward is (sin yaw, cos yaw) in (x, z), +yaw turns LEFT, and a body's own
// frame is a = metres to its left, b = metres forward. The road runs along +z, so x = -lat.
//
// A hit is not an impulse but a force that lasts as long as the metal gives: both outlines are cut in
// strips along the line of the push, and in each strip the softer body gives way once the push is
// stronger than its metal. What gave way stays (`crush`), and the picture bends by the same numbers.
export const G = 9.81;
export const H = 1 / 240; // the fixed step...
const SUB = 4; // ...cut in four while anything touches
export const MU = { dry: 0.75, wet: 0.5, grass: 0.35 };
export const KMH = 1 / 3.6;
export const DEGREE = { knock: 8 * KMH, heavy: 24 * KMH }; // change of a car's own speed in the hit
const HIT_S = 0.2; // ...summed over this long, so a long scrape along the rail is not one big hit

// Push a metre of outline withstands (N/m) when it has given way c metres: the start, the slope, and
// from `hard` on a much steeper slope (the engine, the sills, the cage round the cabin).
const METAL = {
  carEnd: { y0: 20e3, k: 180e3, hard: 0.3, kh: 1000e3 },
  carSide: { y0: 25e3, k: 260e3, hard: 0.12, kh: 1600e3 },
  heavy: { y0: 500e3, k: 4000e3, hard: 0.1, kh: 8000e3 },
};
const KE = 1.2e7; // N per m of depth and m of outline: the springy part...
const springy = (y) => Math.max(KE, y / 0.006); // ...never more than 6 mm deep, so hardly any bounce
const BIN = 0.1; // m of outline per crush sample
const SLOPE = 1.3; // metal is one sheet: next to a dent it is pulled along
const RUB = 0.45; // friction of car against car
const smooth = (v, eps) => v / Math.sqrt(v * v + eps * eps);

/** One rigid body. `wheels`: [a, b, load kg, steers]. */
export class Body {
  constructor({ len, width, m, wheels, metal = 'car', inertia = 0.9 }) {
    this.hl = len / 2;
    this.hw = width / 2;
    this.m = m;
    this.I = (inertia * m * (len * len + width * width)) / 12;
    this.wheels = wheels.map(([a, b, load, steers = false]) => ({ a, b, load, steers, slip: 0, on: 'road' }));
    this.x = this.z = this.yaw = this.vx = this.vz = this.w = 0;
    this.steer = 0; // rad, + = left
    this.acc = 0; // m/s² asked of engine or brakes
    this.lock = 0; // 0..1 wheels blocked
    this.fx = this.fz = this.tq = 0;
    this.ax = this.az = 0; // last step's acceleration, for the eye
    this.jx = this.jz = 0; // contact impulse of this step
    if (typeof metal === 'object') this.metal = { F: metal, B: metal, L: metal, R: metal };
    else this.metal = metal === 'car' ? { F: METAL.carEnd, B: METAL.carEnd, L: METAL.carSide, R: METAL.carSide } : { F: METAL.heavy, B: METAL.heavy, L: METAL.heavy, R: METAL.heavy };
    const nE = Math.round(width / BIN) + 1, nS = Math.round(len / BIN) + 1;
    this.crush = { F: new Float64Array(nE), B: new Float64Array(nE), L: new Float64Array(nS), R: new Float64Array(nS) };
    this.scuff = { F: new Float64Array(nE), B: new Float64Array(nE), L: new Float64Array(nS), R: new Float64Array(nS) };
    this.bent = 0; // counts up whenever the outline changes
    this.asleep = false;
    this.trig();
  }
  trig() {
    this.s = Math.sin(this.yaw);
    this.c = Math.cos(this.yaw);
  }
  /** Own frame -> world. */
  at(a, b) {
    return [this.x + a * this.c + b * this.s, this.z - a * this.s + b * this.c];
  }
  velAt(rx, rz) {
    return [this.vx + this.w * rz, this.vz - this.w * rx];
  }
  push(fx, fz, rx, rz) {
    this.fx += fx;
    this.fz += fz;
    this.tq += fx * rz - fz * rx;
  }
  get speed() {
    return Math.hypot(this.vx, this.vz);
  }
  get along() {
    return this.vx * this.s + this.vz * this.c;
  }
  get energy() {
    return 0.5 * this.m * (this.vx ** 2 + this.vz ** 2) + 0.5 * this.I * this.w ** 2;
  }
  /** Half the body's extent along world x and z. */
  half() {
    return [Math.abs(this.c) * this.hw + Math.abs(this.s) * this.hl, Math.abs(this.s) * this.hw + Math.abs(this.c) * this.hl];
  }
  maxCrush(face) {
    let m = 0;
    for (const c of face ? this.crush[face] : [...this.crush.F, ...this.crush.B, ...this.crush.L, ...this.crush.R]) m = Math.max(m, c);
    return m;
  }

  /**
   * Where a line leaves the bent outline. The line runs along the world direction (nx, nz) and passes the
   * centre at `off` metres along (tx, tz). Fills `out`: s (metres from the centre line's foot), face, bin, cos.
   */
  surface(nx, nz, tx, tz, off, out) {
    const na = nx * this.c - nz * this.s, nb = nx * this.s + nz * this.c;
    const oa = off * (tx * this.c - tz * this.s), ob = off * (tx * this.s + tz * this.c);
    let hi = Infinity, lo = -Infinity, face = null;
    if (Math.abs(na) > 1e-6) {
      const p = (Math.sign(na) * this.hw - oa) / na, q = (-Math.sign(na) * this.hw - oa) / na;
      hi = p; lo = q; face = na > 0 ? 'L' : 'R';
    } else if (Math.abs(oa) > this.hw) return false;
    if (Math.abs(nb) > 1e-6) {
      const p = (Math.sign(nb) * this.hl - ob) / nb, q = (-Math.sign(nb) * this.hl - ob) / nb;
      if (p < hi) { hi = p; face = nb > 0 ? 'F' : 'B'; }
      lo = Math.max(lo, q);
    } else if (Math.abs(ob) > this.hl) return false;
    if (hi <= lo) return false;
    const end = face === 'F' || face === 'B';
    const u = end ? oa + na * hi + this.hw : ob + nb * hi + this.hl;
    const arr = this.crush[face];
    const bin = Math.max(0, Math.min(arr.length - 1, Math.round(u / BIN)));
    out.cos = Math.max(0.35, Math.abs(end ? nb : na));
    out.s = hi - arr[bin] / out.cos;
    out.face = face;
    out.bin = bin;
    out.c = arr[bin];
    return true;
  }
  /** What the metal at this spot withstands now, N per metre. */
  yield(q) {
    const M = this.metal[q.face];
    return M.y0 + M.k * q.c + (q.c > M.hard ? M.kh * (q.c - M.hard) : 0);
  }
  dent(q, by) {
    const arr = this.crush[q.face], to = q.c + by * q.cos;
    if (to <= arr[q.bin]) return;
    arr[q.bin] = to;
    for (const d of [-1, 1]) {
      for (let i = q.bin + d, v = to - SLOPE * BIN; i >= 0 && i < arr.length && v > arr[i]; i += d, v -= SLOPE * BIN) arr[i] = v;
    }
    this.bent++;
  }

  tyres(mu, grassLat) {
    for (const w of this.wheels) {
      const rx = w.a * this.c + w.b * this.s, rz = -w.a * this.s + w.b * this.c;
      const vx = this.vx + this.w * rz, vz = this.vz - this.w * rx;
      const d = w.steers ? this.steer : 0, h = this.yaw + d, fs = d ? Math.sin(h) : this.s, fc = d ? Math.cos(h) : this.c;
      const vf = vx * fs + vz * fc, vl = vx * fc - vz * fs;
      w.on = -(this.x + rx) > grassLat ? 'grass' : 'road';
      const max = (w.on === 'grass' ? MU.grass : mu) * w.load * G;
      // rolling: the engine or the brakes along the wheel, and a side force that grows with the slip angle
      let ff = this.acc * w.load;
      if (this.acc < 0) ff = Math.max(-0.95 * max, ff) * smooth(vf, 0.3);
      else ff = Math.min(ff, 0.6 * max);
      ff -= 0.012 * w.load * G * smooth(vf, 0.3);
      const slip = vl / Math.max(Math.abs(vf), 2.5);
      let fl = -max * Math.tanh(((w.steers ? 11 : 14) * slip * w.load * G) / max);
      const f = Math.hypot(ff, fl);
      if (f > max) { ff *= max / f; fl *= max / f; }
      // blocked: it simply drags, against the way it moves
      const v = Math.hypot(vx, vz), k = max / Math.sqrt(v * v + 0.04), L = this.lock;
      const Fx = (1 - L) * (ff * fs + fl * fc) - L * k * vx, Fz = (1 - L) * (ff * fc - fl * fs) - L * k * vz;
      this.push(Fx, Fz, rx, rz);
      w.slip = L * v + (1 - L) * Math.min(Math.abs(vl), v) * (Math.abs(slip) > 0.12 ? 1 : 0);
    }
  }

  move(h) {
    this.vx += (this.fx / this.m) * h;
    this.vz += (this.fz / this.m) * h;
    this.w += (this.tq / this.I) * h;
  }
  drift(h) {
    this.x += this.vx * h;
    this.z += this.vz * h;
    this.yaw += this.w * h;
    this.trig();
  }
}

/**
 * A wall along z at x = `x`; `side` +1 when the road is on its -x side. The rail gives, concrete does not.
 * In the game it may have `at(z, x)`, where it stands beside a body there, and `open(z)`: no wall at z.
 */
export class Wall {
  constructor({ x, side, y0 = Infinity, k = 0, hard = Infinity, kh = 0, rub = 0.3, name }) {
    Object.assign(this, { x, side, y0, k, hard, kh, rub, name });
    this.give = new Map(); // half metre of wall -> how far it is pushed back
    this.bent = 0;
  }
  /** What it withstands there, N over the whole width of the touch. */
  yield(z) {
    if (this.solid && this.solid(z)) return Infinity; // (F-48: in a tube it is concrete)
    const d = this.giveAt(z);
    return this.y0 + this.k * d + (d > this.hard ? this.kh * (d - this.hard) : 0);
  }
  giveAt(z) {
    return this.give.get(Math.round(z * 2)) || 0;
  }
  pushBack(z, by) {
    const i0 = Math.round(z * 2), to = (this.give.get(i0) || 0) + by;
    // a rail is a beam: it bends over a few metres either side
    for (let i = i0 - 12; i <= i0 + 12; i++) {
      const v = to * Math.exp(-(((i - i0) / 5) ** 2));
      if (v > 0.004 && v > (this.give.get(i) || 0)) this.give.set(i, v);
    }
    this.bent++;
  }
}

const qa = {}, qb = {};

export class World {
  constructor({ wet = false, walls = [], grassLat = Infinity } = {}) {
    this.mu = wet ? MU.wet : MU.dry;
    this.wet = wet;
    this.walls = walls;
    this.grassLat = grassLat;
    this.bodies = [];
    this.hinges = [];
    this.pairs = new Map();
    this.ids = 0;
    this.t = 0;
    this.touching = []; // this step's contacts: { a, b | wall, x, z, f, slide, fresh, closing }
    this.ext = [0, 0]; // impulse from outside (tyres and walls): for the check
    this.log = []; // { t, a, b | wall, x, z, dv: expected change of speed for a and b }
  }
  add(b) {
    b.id = this.ids++;
    b.recent = [];
    b.dv = 0; // change of speed over the last HIT_S
    b.worst = 0;
    this.bodies.push(b);
    return b;
  }
  /** Out of the world, with its trailer's hinge; its dents stay on it. */
  remove(b) {
    this.bodies = this.bodies.filter((q) => q !== b);
    this.hinges = this.hinges.filter((g) => g.a !== b && g.b !== b);
    this.touching = this.touching.filter((c) => c.a !== b && c.b !== b);
  }
  /** `pa` on a and `pb` on b (own frames) stay together. */
  hinge(a, pa, b, pb) {
    this.hinges.push({ a, pa, b, pb });
    a.mate = b;
    b.mate = a;
  }

  step() {
    const h = H;
    for (const b of this.bodies) b.jx = b.jz = 0;
    const near = this.near();
    this.touching.length = 0;
    const n = near.length ? SUB : 1;
    for (let i = 0; i < n; i++) this.sub(h / n, near, i === n - 1);
    for (const b of this.bodies) {
      b.recent.push([b.jx, b.jz]);
      if (b.recent.length > HIT_S / H) b.recent.shift();
      if (b.jx || b.jz || b.dv) {
        let x = 0, z = 0;
        for (const [p, q] of b.recent) { x += p; z += q; }
        b.dv = Math.hypot(x, z) / (b.m + (b.mate ? b.mate.m : 0));
        b.worst = Math.max(b.worst, b.dv);
      }
    }
    this.t += h;
  }

  /** Pairs and walls that could touch within this step. */
  near() {
    const out = [], B = this.bodies;
    for (let i = 0; i < B.length; i++) {
      const a = B[i], ra = Math.hypot(a.hl, a.hw);
      for (let j = i + 1; j < B.length; j++) {
        const b = B[j];
        if (a.mate === b || (a.asleep && b.asleep)) continue;
        const r = ra + Math.hypot(b.hl, b.hw) + 0.4;
        if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 < r * r) out.push([a, b, a.id * 1000 + b.id]);
      }
      if (a.asleep) continue;
      const hx = a.half()[0] + 0.3;
      this.walls.forEach((w, k) => {
        if (w.at) w.x = w.at(a.z, a.x);
        const room = (w.x - a.x) * w.side;
        // (through the gap where a ramp road leaves: it is behind the rail until it is all the way back)
        if (w.open) {
          if (a.past === w) { if (room < hx) return; a.past = null; }
          else if (room < hx - 0.3 && w.open(a.z)) { a.past = w; return; }
        }
        if (room < hx + 0.8) out.push([a, w, -(a.id * 10 + k + 1)]);
      });
    }
    return out;
  }

  sub(h, near, last) {
    for (const b of this.bodies) { b.fx = b.fz = b.tq = 0; if (!b.asleep) b.tyres(this.mu, this.grassLat); }
    for (const b of this.bodies) { this.ext[0] += b.fx * h; this.ext[1] += b.fz * h; }
    for (const [a, b, key] of near) if (b instanceof Wall) this.wall(a, b, key, h, last); else this.pair(a, b, key, h, last);
    for (const b of this.bodies) if (!b.asleep) { const vx = b.vx, vz = b.vz; b.move(h); b.ax = (b.vx - vx) / h; b.az = (b.vz - vz) / h; }
    for (const g of this.hinges) this.solveHinge(g, h);
    for (const b of this.bodies) {
      if (b.asleep) continue;
      b.drift(h);
      if (b.speed < 0.04 && Math.abs(b.w) < 0.02 && (b.lock > 0.5 || b.acc < 0) && !(b.mate && b.mate.speed > 0.04)) {
        b.vx = b.vz = b.w = b.ax = b.az = 0;
        if (b.lock > 0.5) b.asleep = true;
      }
    }
  }

  /** The deepest strip along (nx, nz), or -1 when apart. With `h` the push is worked out as well. */
  strips(a, b, nx, nz, h, S) {
    const tx = nz, tz = -nx, dx = b.x - a.x, dz = b.z - a.z;
    const dn = dx * nx + dz * nz, dt = dx * tx + dz * tz;
    const ext = (q) => Math.abs(tx * q.c - tz * q.s) * q.hw + Math.abs(tx * q.s + tz * q.c) * q.hl;
    const ha = ext(a), hb = ext(b), lo = Math.max(-ha, dt - hb), hi = Math.min(ha, dt + hb);
    if (hi - lo < 1e-4) return -1;
    const n = Math.max(1, Math.min(40, Math.ceil((hi - lo) / 0.12))), wd = (hi - lo) / n;
    let deep = -1;
    for (let i = 0; i < n; i++) {
      const off = lo + (i + 0.5) * wd;
      if (!a.surface(nx, nz, tx, tz, off, qa) || !b.surface(-nx, -nz, tx, tz, off - dt, qb)) continue;
      let pen = qa.s + qb.s - dn;
      if (pen <= 0) continue;
      deep = Math.max(deep, pen);
      if (!h) continue;
      // the softer of the two gives way until it can carry the push
      const ya = a.yield(qa), yb = b.yield(qb), y = Math.min(ya, yb);
      const ke = springy(y);
      if (ke * pen > y) {
        const by = pen - y / ke;
        if (ya <= yb) a.dent(qa, by); else b.dent(qb, by);
        pen = y / ke;
      }
      const f = ke * pen * wd;
      const px = a.x + nx * (qa.s - pen / 2) + tx * off, pz = a.z + nz * (qa.s - pen / 2) + tz * off;
      const [ax, az] = a.velAt(px - a.x, pz - a.z), [bx, bz] = b.velAt(px - b.x, pz - b.z);
      const vt = (ax - bx) * tx + (az - bz) * tz, ft = -RUB * f * smooth(vt, 0.3);
      const Fx = -nx * f + tx * ft, Fz = -nz * f + tz * ft;
      a.push(Fx, Fz, px - a.x, pz - a.z);
      b.push(-Fx, -Fz, px - b.x, pz - b.z);
      a.jx += Fx * h; a.jz += Fz * h; b.jx -= Fx * h; b.jz -= Fz * h;
      const rub = (Math.abs(ft * vt) * h) / wd / 4000;
      a.scuff[qa.face][qa.bin] += rub + (f * h) / 4000;
      b.scuff[qb.face][qb.bin] += rub + (f * h) / 4000;
      S.f += f; S.x += px * f; S.z += pz * f; S.slide += Math.abs(vt) * f;
    }
    return deep;
  }

  pair(a, b, key, h, last) {
    const dx = b.x - a.x, dz = b.z - a.z, was = this.pairs.get(key);
    // which way they push: the direction with the least left to push, holding on to the one it had
    let best = null, deep = Infinity;
    for (let i = 0; i < 4; i++) {
      const q = i < 2 ? a : b;
      let nx = i % 2 ? q.s : q.c, nz = i % 2 ? q.c : -q.s;
      if (nx * dx + nz * dz < 0) { nx = -nx; nz = -nz; }
      const d = this.strips(a, b, nx, nz, 0, null);
      if (d < 0) { this.apart(key, was); return; }
      const cost = d * (was && was.on && was.i === i ? 0.4 : 1);
      if (cost < deep) { deep = cost; best = [nx, nz, i]; }
    }
    const [nx, nz, i] = best;
    let p = was;
    if (!p) this.pairs.set(key, (p = { on: false, off: Infinity }));
    if (!p.on) {
      if (this.t - p.off > 0.25 || p.off === Infinity) this.fresh(a, b, nx, nz);
      p.on = true;
    }
    p.i = i;
    const S = { f: 0, x: 0, z: 0, slide: 0 };
    this.strips(a, b, nx, nz, h, S);
    // (what stood there wakes up when it is pushed; a thing that is `fixed` never does)
    if (S.f > 0) for (const [q, o] of [[a, b], [b, a]]) if (q.asleep && !q.fixed && o.speed > 0.3) q.asleep = false;
    if (last && S.f > 0) this.touching.push({ a, b, x: S.x / S.f, z: S.z / S.f, f: S.f, slide: S.slide / S.f });
  }
  apart(key, p) {
    if (p && p.on) { p.on = false; p.off = this.t; }
  }

  /** First touch: what this hit is going to do to each car's speed (the sound can't wait to find out). */
  fresh(a, b, nx, nz) {
    // the middle of what touches
    const ha = a.half(), hb = b.half();
    const mid = (p, q, r, s) => (Math.max(p - r, q - s) + Math.min(p + r, q + s)) / 2;
    const x = mid(a.x, b.x, ha[0], hb[0]), z = mid(a.z, b.z, ha[1], hb[1]);
    const [ax, az] = a.velAt(x - a.x, z - a.z), [bx, bz] = b.velAt(x - b.x, z - b.z);
    const vn = Math.max(0, (ax - bx) * nx + (az - bz) * nz);
    // how heavy each is at that point: a hit on a corner turns the car instead of stopping it
    const heft = (q, m) => { const r = (x - q.x) * nz - (z - q.z) * nx; return 1 / (1 / m + (r * r) / q.I); };
    const ma = a.m + (a.mate ? a.mate.m : 0), mb = b.m + (b.mate ? b.mate.m : 0);
    const j = vn / (1 / heft(a, ma) + 1 / heft(b, mb));
    this.log.push({ t: this.t, a, b, x, z, nx, nz, closing: vn, dvA: j / ma, dvB: j / mb });
  }

  wall(a, w, key, h, last) {
    if (w.at) w.x = w.at(a.z, a.x);
    const nx = w.side, tx = 0, tz = -nx, dn = (w.x - a.x) * nx, hz = a.half()[1], was = this.pairs.get(key);
    const n = Math.min(40, Math.ceil((2 * hz) / 0.12)), wd = (2 * hz) / n, hits = [];
    for (let i = 0; i < n; i++) {
      const off = -hz + (i + 0.5) * wd, q = {};
      if (!a.surface(nx, 0, tx, tz, off, q)) continue;
      const pz = a.z + tz * off, pen = q.s - dn - w.giveAt(pz);
      if (pen > 0) hits.push([q, pen, pz]);
    }
    if (!hits.length) { this.apart(key, was); return; }
    let p = was;
    if (!p) this.pairs.set(key, (p = { on: false, off: Infinity }));
    if (!p.on) {
      if (this.t - p.off > 0.25 || p.off === Infinity) {
        const [vx] = a.velAt(0, hits[0][2] - a.z), z = hits[0][2], r = z - a.z, vn = Math.max(0, vx * nx);
        this.log.push({ t: this.t, a, wall: w, x: w.x, z, nx, nz: 0, closing: vn, dvA: vn / (1 + (a.m * r * r) / a.I), dvB: 0 });
      }
      p.on = true;
    }
    const wide = hits.length * wd, S = { f: 0, x: 0, z: 0, slide: 0 };
    for (const [q, pen0, pz] of hits) {
      let pen = pen0;
      const ya = a.yield(q), yw = w.yield(pz) / wide, y = Math.min(ya, yw);
      const ke = springy(y);
      if (ke * pen > y) {
        const by = pen - y / ke;
        if (ya <= yw) a.dent(q, by); else w.pushBack(pz, by);
        pen = y / ke;
      }
      const f = ke * pen * wd, rx = nx * q.s, rz = pz - a.z, [, vz] = a.velAt(rx, rz);
      const fz = -w.rub * f * smooth(vz, 0.3);
      a.push(-nx * f, fz, rx, rz);
      a.jx -= nx * f * h; a.jz += fz * h;
      this.ext[0] -= nx * f * h; this.ext[1] += fz * h;
      a.scuff[q.face][q.bin] += (Math.abs(fz * vz) * h) / wd / 4000 + (f * h) / 4000;
      S.f += f; S.x += (a.x + rx) * f; S.z += pz * f; S.slide += Math.abs(vz) * f;
    }
    if (last && S.f > 0) this.touching.push({ a, wall: w, x: S.x / S.f, z: S.z / S.f, f: S.f, slide: S.slide / S.f });
  }

  solveHinge({ a, pa, b, pb }, h) {
    if (a.asleep && b.asleep) return;
    a.asleep = b.asleep = false;
    const [ax, az] = a.at(...pa), [bx, bz] = b.at(...pb);
    const r1x = ax - a.x, r1z = az - a.z, r2x = bx - b.x, r2z = bz - b.z;
    const [v1x, v1z] = a.velAt(r1x, r1z), [v2x, v2z] = b.velAt(r2x, r2z);
    const ex = v1x - v2x + ((ax - bx) * 0.1) / h, ez = v1z - v2z + ((az - bz) * 0.1) / h;
    const im = 1 / a.m + 1 / b.m;
    const kxx = im + (r1z * r1z) / a.I + (r2z * r2z) / b.I, kzz = im + (r1x * r1x) / a.I + (r2x * r2x) / b.I;
    const kxz = -(r1x * r1z) / a.I - (r2x * r2z) / b.I, det = kxx * kzz - kxz * kxz;
    const jx = -(kzz * ex - kxz * ez) / det, jz = -(-kxz * ex + kxx * ez) / det;
    a.vx += jx / a.m; a.vz += jz / a.m; a.w += (jx * r1z - jz * r1x) / a.I;
    b.vx -= jx / b.m; b.vz -= jz / b.m; b.w -= (jx * r2z - jz * r2x) / b.I;
  }
}
