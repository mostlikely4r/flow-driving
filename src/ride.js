// F-89 build B: the ride. Taking over before a gatehouse, the car on the guideway's track, the way
// off to a new N-road and the system's wheel after it. No Three.js and no world: the sim never
// knows the world. `src/guideway.js` makes the track; this file drives a car along it.
import { Guideway, GW, topAt, speedAt, bankAt, defaultArm, noseS, placeOf, splitPlaces } from './guideway.js';
import { steerCurvature, pedalsFor } from './player.js';
import { idmAcc, brakeTo } from './roundabout.js';
import { roadAt } from './futureRoad.js';
import { clamp, smooth01, wrapAngle } from './util.js';
import { Chains } from './chains.js';

/** F-89 B.5: the lay-by of an N-road from a gatehouse: its asphalt and where the car stands. */
export const BAY = { a0: 90, a1: 310, t0: 130, t1: 270, move: 180, stop: 235, out: 5.3, hi: 7.0, taper: 40 };

/**
 * The outer edge of a lay-by's asphalt at s (metres from the middle), or 0 beside no bay. `side` 1: right of s growing.
 * F-48, the high land: the same lay-by at a viewpoint, `edge.bays` [{ c: its middle, sg: its side, h }].
 */
export function bayOuter(edge, s, side = 1) {
  if (edge.bays) for (const b of edge.bays) {
    const d = BAY_HALF - Math.abs(s - b.c);
    if (b.sg === side && d > 0) return edge.C.half + (BAY.hi - edge.C.half) * Math.min(1, d / BAY.taper);
  }
  if (!edge.gateFrom || side < 0 || s <= BAY.a0 || s >= BAY.a1) return 0;
  const h0 = edge.C.half;
  if (s < BAY.t0) return h0 + ((BAY.hi - h0) * (s - BAY.a0)) / BAY.taper;
  if (s > BAY.t1) return h0 + ((BAY.hi - h0) * (BAY.a1 - s)) / BAY.taper;
  return BAY.hi;
}
export const BAY_HALF = (BAY.a1 - BAY.a0) / 2;

/** Metres to the gatehouse you are driving toward on the N-road edge you are on, or null. */
export function gateD(net, p) {
  const E = net.at;
  if (!E) return null;
  if (p.dir > 0 && E.gateAt(1)) return E.L - p.s;
  if (p.dir < 0 && E.gateAt(0)) return p.s;
  return null;
}

/** F-89 B.2: how much the system has the wheel before the gatehouse: 0 at 150 m, 1 from 60 m on. */
export function assistK(net, p) {
  const d = gateD(net, p);
  return d == null ? 0 : clamp((150 - d) / 90, 0, 1);
}

/** The middle of the lane the system steers for at s, in the edge's own lat (right of +s). */
function laneAt(net, p, s) {
  const E = net.at;
  const lat = roadAt(E, s).lane0;
  const a = net.auto;
  if (a && E === a.edge && p.dir > 0 && a.bay) {
    // over into the lay-by, smooth01 over s 130 to 180; and there it stays
    return lat + (BAY.out - lat) * smooth01((s - BAY.t0) / (BAY.move - BAY.t0));
  }
  return p.dir * lat;
}

/** The system's pedals: hold vT, follow the car ahead with idmAcc, and be at vEnd (0: still) after `d` m. */
function autoPedals(p, vT, d = null, vEnd = 0) {
  const v = Math.max(0, p.v);
  if (d != null && vEnd <= 0.01 && d <= 0.05 && v < 0.4) return { throttle: 0, brake: 1, reverse: false };
  // the speed wanted now: vT, but never more than vEnd can be met at d, braking at 1.8
  const vGoal = d != null ? Math.min(vT, Math.sqrt(vEnd * vEnd + 2 * 1.8 * Math.max(0, d))) : vT;
  let a = clamp(2.5 * (vGoal - v), -4.0, 2.2);
  if (p.leader) a = Math.min(a, idmAcc(v, Math.max(1, vGoal), p.leaderGap, p.leader.v, 1.2, 2.0, 1.4, 4));
  if (d != null) {
    if (vEnd <= 0.01) a = Math.min(a, brakeTo(v, 0, d, 1.8));
    else if (v > vEnd) a = Math.min(a, Math.max(-4.5, ((vEnd * vEnd - v * v) / (2 * Math.max(2, d))) * 1.1));
  }
  return { ...pedalsFor(a, v), reverse: false };
}

/**
 * F-89 B.2: the system's hands and feet before a gatehouse (and after getting off, k 1): k 0 is
 * all yours, 1 all the system's. Steering is mixed, the pedals switch at k 0.5.
 */
export function assist(net, p, ctl, k) {
  const E = net.at;
  if (!E || !(k > 0)) return ctl;
  const v = Math.max(0, p.v);
  // a point ahead in the middle of your lane: the curvature, 2 sin(a) / distance
  const look = Math.max(12, 0.6 * v);
  const sT = p.s + p.dir * look;
  const w = E.line.toWorld(sT, laneAt(net, p, sT), {});
  const dx = w.x - p.x, dz = w.z - p.z;
  const dist = Math.max(0.5, Math.hypot(dx, dz));
  const a = wrapAngle(Math.atan2(dx, dz) - p.yaw);
  const kw = (-2 * Math.sin(a)) / dist; // the steering's curvature is right-positive
  // the steer value by halving on steerCurvature, and back through the power 1.7 of analog input
  let lo = -1, hi = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (steerCurvature(mid, p.v, true, p.grip) < kw) lo = mid;
    else hi = mid;
  }
  const st = (lo + hi) / 2;
  const sys = Math.sign(st) * Math.pow(Math.abs(st), 1 / 1.7);
  const out = { ...ctl, analog: true, steer: (1 - k) * (ctl.steer || 0) + k * sys };
  if (k >= 0.5) {
    // B.2: from k 0.5 the pedals are the system's, and cruise control goes off
    if (p.cc.on) {
      p.cc.on = false;
      p.emit('cc', { on: false });
    }
    const a2 = net.auto;
    if (a2 && a2.bay && E === a2.edge && p.dir > 0) {
      Object.assign(out, autoPedals(p, GW.vGate, BAY.stop - p.s, 0)); // into the bay and stand still there
    } else {
      const gd = gateD(net, p);
      Object.assign(out, autoPedals(p, GW.vGate, gd, GW.vGate)); // 80 km/h, and 80 at the gatehouse
    }
  }
  return out;
}

// ------------------------------------------------------------------ the ride
/** F-89 E.4: what the signs and the bar call a way off: its hill when it has one, else its N-road. */
export function wayName(w) {
  return w.kind === 'hill' ? { num: null, place: `Terrassenheuvel ${w.village}` } : { num: w.num, place: w.village };
}

/** F-89 E.5: how far you have let go, for the sound: 0 driving, 1 carried along; back in the last 3 s of the count. */
export function rideSound(net, p) {
  const r = net && net.ride;
  if (r && !r.done) return r.edge.end ? 1 : clamp(r.toGate() / 3, 0, 1);
  return net && net.at && !net.at.gateFrom ? assistK(net, p) : 0;
}

export class Ride {
  /** p crosses the gatehouse of the N-road edge at `end`: the track starts in the middle of your lane. */
  constructor(net, p, edge, end) {
    const C = edge.C;
    const dir = end ? 1 : -1;
    const node = end ? edge.b : edge.a;
    const q = edge.line.sample(end ? edge.L : 0, {});
    const h = node.h; // the heading you arrive with, driving toward the gatehouse
    // the track's lane (its middle) is the middle of your lane at the gatehouse
    const x = node.x + q.nx * dir * C.off, z = node.z + q.nz * dir * C.off;
    this.net = net;
    this.p = p;
    this.rides = net.rides++;
    this.seed = (edge.seed ^ this.rides) >>> 0;
    this.gw = new Guideway({ x, z, h, seed: this.seed });
    this.edge = this.gw.first;
    this.gw.trim(this.edge);
    // what was left of your offset and angle at the gatehouse, faded over 2 s
    const dx = p.x - x, dz = p.z - z;
    this.off0 = dx * -Math.cos(h) + dz * Math.sin(h);
    this.ang0 = wrapAngle(p.yaw - h);
    // along the track you are where you were on the road (the gate is its s 0)
    this.s = dir > 0 ? p.s - edge.L : -p.s;
    if (this.s > 0) this.s = 0;
    this.v = Math.max(0, p.v);
    this.t = 0;
    this.choice = null;
    this.ways = []; // the way off at the node ahead, already made (it moves with the track)
    this.past = null; // the indicator still blinking to the nose of the node you passed
    this.ridden = 0;
    this.fromGate = 0;
    this.homed = false;
    this.moved = false; // (put at the park once already)
    this.done = false;
    this.acc = 0; // m/s²: what the chains' rule gave your car last
    this.prepare(this.edge);
    this.chains = new Chains(this, edge, end); // F-89 D: the cars on the track, and your car with them
    net.events.push({ kind: 'guideway-on', seed: this.seed, k: this.edge.k });
  }

  /** The way off at the node the edge ends at is made with it, so its signs are known. */
  prepare(edge) {
    this.ways = [];
    const node = edge.end;
    if (node && node.type === 'off') this.ways.push(this.net.wayOff(node.arms.off));
  }

  /** E.3: the ways off whose hill may be in sight: at the node ahead, down the edge you are on, or passed. */
  hills() {
    const E = this.edge, out = E.end ? [...this.ways] : [this.net.wayOff(E)];
    const off = E.end && E.from && E.from.type === 'off' && E.from.arms.off;
    if (off && off.wayOff) out.push(off.wayOff);
    return out.filter((w) => w.kind === 'hill');
  }

  /** B.3.6: the next node's arm: at an off 1 is off; at a split −1 left, 1 right; the same again takes it back. */
  pick(dir) {
    if (this.done) return false;
    const node = this.edge.end;
    if (!node || this.s > this.edge.L - GW.decide) return false; // too late: fixed
    const want = node.type === 'off' ? (dir > 0 ? 'off' : null) : dir < 0 ? 'left' : 'right';
    const before = this.choice;
    this.choice = want == null ? null : this.choice === want ? null : want;
    if (this.choice !== before) this.net.events.push({ kind: 'guideway-pick', arm: this.choice || 'on', k: node.k });
    return true;
  }

  /** B.5.2: the seconds until the gatehouse, from speedAt. */
  toGate() {
    const E = this.edge;
    if (E.end) return null;
    let t = 0;
    for (let s = Math.max(0, this.s); s < E.L; s += 2) {
      const a = Math.max(0.5, speedAt(E, s)), b = Math.max(0.5, speedAt(E, Math.min(E.L, s + 2)));
      t += 2 / ((a + b) / 2);
    }
    return t;
  }

  /** B.4: move the track, your car and what is tied to the track by (dx, dz); the view hears of it as sim.shifted. */
  shift(dx, dz) {
    const p = this.p;
    this.gw.shift(dx, dz);
    for (const w of new Set([...this.ways, ...this.hills()])) this.net.shiftEdge(w.edge, dx, dz);
    p.x += dx;
    p.z += dz;
    p.was.x += dx;
    p.was.z += dz;
    this.net.shifted = { dx, dz };
  }

  /** The indicator for the coming node (from decide to the nose, when you leave the default), or 0. */
  indicator() {
    const E = this.edge;
    if (E.end && this.choice && this.s >= E.L - GW.decide) {
      const node = E.end;
      if (node.arms[this.choice] !== defaultArm(node)) return node.type === 'off' ? 1 : this.choice === 'left' ? -1 : 1;
    }
    if (this.past && this.s < this.past.nose) return this.past.dir;
    return 0;
  }

  /** One step of the ride: the speed the track asks, along it, over a node or off to a gatehouse. */
  step(dt) {
    const p = this.p, net = this.net;
    if (this.done) return;
    this.t += dt;
    const E = this.edge;
    // F-89 D: the cars on the track and the rule at 1/30 s; it sets this.v and this.acc
    this.chains.advance(dt);
    const acc = this.acc;
    const ds = this.v * dt;
    this.s += ds;
    this.ridden += ds;
    this.fromGate += ds;

    // B.6.3: fixed for the way home: the world moves so the end of its N-road meets the roundabout
    if (!this.homed && E.end && E.end.type === 'off' && this.choice === 'off' && this.s >= E.L - GW.decide) {
      const w = this.ways[0] || net.wayOff(E.end.arms.off);
      if (w.kind === 'home') {
        // (where the end of it lies now: the world may have moved to the park since it was made)
        const end = w.edge.line.sample(w.edge.L, {});
        this.homed = true;
        this.shift(w.target.x - end.x, w.target.z - end.z);
      }
    }

    // over the end of an edge: into the chosen arm, or off at the gatehouse of an off edge
    while (!this.done && this.s >= this.edge.L) {
      const edge = this.edge;
      if (!edge.end) return this.getOff(this.s - edge.L);
      const node = edge.end;
      const def = defaultArm(node);
      const arm = this.choice ? node.arms[this.choice] : def;
      const left = arm !== def;
      this.gw.trim(arm);
      this.s -= edge.L;
      this.edge = arm;
      this.choice = null;
      this.past = left ? { dir: node.type === 'off' ? 1 : arm === node.arms.left ? -1 : 1, nose: noseS(node) } : null;
      this.prepare(arm);
    }
    if (this.done) return;

    // B.4: 5 km down the track, and then more than 10 km from the park: put back at the park
    const park = net.park();
    const e = this.edge;
    let x, z, yaw, lat;
    {
      const q = e.line.sample(this.s, {});
      const fade = 1 - smooth01(this.t / 2);
      lat = this.off0 * fade;
      yaw = q.h + this.ang0 * fade;
      x = q.x + q.nx * lat;
      z = q.z + q.nz * lat;
    }
    if (park && !this.homed && this.ridden >= 5000 && this.fromGate > 1600 && e.kind === 'track' && (!this.moved || Math.hypot(x - park.x, z - park.z) > 10000)) {
      this.moved = true;
      this.shift(park.x - x, park.z - z);
      const q = e.line.sample(this.s, {});
      x = q.x + q.nx * lat;
      z = q.z + q.nz * lat;
    }
    const y = topAt(e, this.s);
    const slope = (topAt(e, this.s + 1) - topAt(e, this.s - 1)) / 2;
    const bank = bankAt(e, this.s);
    p.riding(dt, { road: e.line, x, z, yaw, y, s: this.s, v: this.v, acc, thr: 0, slope, bank });
    p.ind = this.indicator();
  }

  /** B.5.3: the off edge ends at a gatehouse: the system puts you onto the N-road that leads on. */
  getOff(over = 0) {
    const p = this.p, net = this.net;
    const off = this.edge;
    const w = net.wayOff(off);
    // (where the edge ended, past its gate by the little the step went over it)
    const q = off.line.sample(off.L + over, {});
    this.done = true;
    net.ride = null;
    // at the gate: the end of the track is the N-road's lane
    p.x = q.x;
    p.z = q.z;
    p.yaw = q.h;
    p.y = GW.gateY;
    p.v = this.v;

    p.ind = 0;
    p.straighten();
    p.track = { pitch: 0, roll: 0 };
    net.gateAt = net.time; // (F-89 C.8: the "You drive" state lasts 3 s after the gatehouse)
    net.moveTo(p, w.edge, 1);
    net.events.push({ kind: 'guideway-off', k: off.k, rest: w.kind, onto: w.edge.num });
    if (w.kind === 'home') net.way.roots.set(w.j.b, { 1: w.edge });
    // B.5.4: the wheel is yours if you touched the wheel or a pedal in the last 4 s; else the system's
    net.auto = net.time - net.inputAt < 4 ? null : { edge: w.edge, bay: false };
  }
}

const offSub = (w) => (w.kind === 'hill' ? wayName(w).place : `${w.village} · ${w.num}`);

/** F-89 D.9: "· 4 cars" when you are in a chain (your car counted), or nothing alone. */
function chainSub(ch) {
  const n = ch ? ch.meChain : 1;
  return n >= 2 ? ` · ${n} cars` : '';
}

/**
 * F-89 C.8: what the #ride bar shows now, from the sim alone and nothing else (no DOM, no world).
 * States a to h are the mockup's; null is no bar. `frac` fills the circle (0..1; f empties it with the count).
 */
export function rideHud(net, p) {
  if (!net) return null;
  const r = net.ride;
  if (r && !r.done) {
    const E = r.edge;
    if (!E.end) {
      // an off edge: the way down, the count, then the gatehouse
      const w = net.wayOff(E);
      const tg = r.toGate();
      if (tg <= 10) {
        const n = Math.max(0, Math.ceil(tg));
        return { state: 'f', yours: true, frac: clamp(tg / 10, 0, 1), num: String(n), title: `Manual control in ${n}`, sub: 'Hands on the wheel', ways: [] };
      }
      return { state: 'e', frac: 1, num: '', title: 'Going off', sub: offSub(w), ways: [] };
    }
    const node = E.end, d = E.L - r.s;
    if (d <= GW.decide) {
      // chosen: no way back (e)
      if (node.type === 'off') {
        if (r.choice === 'off') {
          const w = net.wayOff(node.arms.off);
          return { state: 'e', frac: 1, num: '', title: 'Going off', sub: offSub(w), ways: [] };
        }
        return { state: 'e', frac: 1, num: '', title: 'Staying on', sub: placeOf(node.arms.on.seed), ways: [] };
      }
      const arm = r.choice || node.main;
      return { state: 'e', frac: 1, num: '', title: arm === 'left' ? 'Going left' : 'Going right', sub: splitPlaces(node.seed)[arm === 'left' ? 0 : 1], ways: [] };
    }
    // still open: the circle fills up to the point where the choice is fixed
    const frac = clamp(r.s / (E.L - GW.decide), 0, 1);
    const km = `${(d / 1000).toFixed(1)} km`;
    const cars = chainSub(r.chains);
    if (node.type === 'off') {
      const w = net.wayOff(node.arms.off), off = r.choice === 'off';
      return {
        state: off ? 'c' : 'b', frac, num: '', title: `Way off to ${wayName(w).place}`, sub: `${w.kind === 'hill' ? '' : `${w.num} · `}${km}${cars}`,
        ways: [{ label: 'Stay on', on: !off }, { label: 'Off ▶', on: off }],
      };
    }
    const lit = r.choice || node.main;
    const [pl, pr] = splitPlaces(node.seed);
    return {
      state: 'd', frac, num: '', title: 'Track splits', sub: `${km}${cars}`,
      ways: [{ label: `◀ ${pl}`, on: lit === 'left' }, { label: `${pr} ▶`, on: lit === 'right' }],
    };
  }
  // not on the track: the take-over before the gatehouse, then what comes after it
  const dGate = net.at ? gateD(net, p) : null;
  if (dGate != null && dGate <= 150) {
    return { state: 'a', frac: clamp((150 - dGate) / 150, 0, 1), num: '', title: 'System takes over', sub: 'Let go of the wheel', ways: [] };
  }
  if (net.at && net.at.gateFrom) {
    if (net.auto) return { state: 'h', yours: true, frac: 1, num: '', title: 'Parking in the lay-by', sub: 'Touch the wheel or a pedal to drive', ways: [] };
    if (net.gateAt != null && net.time - net.gateAt <= 3) return { state: 'g', yours: true, frac: 0, num: '', title: 'You drive', sub: '80 km/h', ways: [] };
  }
  return null;
}
