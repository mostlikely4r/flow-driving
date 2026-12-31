// F-31: the roundabout, as traffic.
//
// One `Ring` for both kinds: the two roundabouts of an aansluiting (F-65, slice
// 5.4) and the ones along an N-road (src/nroad.js). Everything is in world
// coordinates. A heading h points along (sin h, cos h) in (x, z) and grows to
// the LEFT, so a car that goes round anticlockwise, as Dutch traffic does, moves
// toward growing headings seen from the centre.
//
// An arm is a road that meets the ring square: `h` is its heading outward, `off`
// how far its lanes run from its middle. A car comes in along its lane, turns
// right onto the ring's centre line over an entry arc of 12 m radius, goes
// round, and turns right again over an exit arc onto the other lane of the arm
// it leaves by. It owns `travel`, the metres since the point where its entry arc
// met the ring (negative on the arc itself), so its pose never jumps.
//
// The arms of an aansluiting, in the order a car from the exit road meets them:
//
//   near ring (your carriageway)      far ring (the other carriageway)
//     exit road   (in)                  far exit road  (in, not fed yet)
//     local road  (in/out)              far local road (in/out)
//     on-ramp     (out)                 far on-ramp    (not driven yet)
//     bridge      (in/out)              bridge         (in/out)
//
// Traffic comes from the carriageway's exit and from the local road, and leaves
// onto the on-ramp, over the bridge to the other ring or out along the local
// road. The local road is 200 m of road to a cut behind trees, or, with
// `CONFIG.nroads`, the first N-road: then the arm has a `link` (nroad.js) and the
// cars on it are that road's own traffic.
//
// No Three.js: `src/roundaboutView.js` draws these cars.
import { CONFIG } from './config.js';
import { ringOf, RING, ARM_END } from './junctionDrive.js';
import { crossRoadY, exitPath } from './junctions.js';
import { mulberry32, clamp } from './util.js';

const KMH = 1 / 3.6;
const TAU = Math.PI * 2;
export const wrap = (a) => ((a % TAU) + TAU) % TAU;

export const ARM = { EXIT: 'exit', RAMP: 'ramp', LOCAL: 'local', BRIDGE: 'bridge' };

/** The ring lane's centre line, and the radius of the arcs onto and off it. */
export const RING_R = (RING.rOuter + RING.rIsland) / 2;
export const ARC_R = 12;

const cfg = () => CONFIG.roundabouts;

/** Is the roundabout traffic on? (it rides on the drivable junction, F-65) */
export const roundaboutOn = () => !!CONFIG.junctionDrive && CONFIG.roundabouts.enabled !== false;

const byT = ([lo, hi], v) => lo + (hi - lo) * clamp(((v && v.T) ?? 1.2) / 1.3, 0, 1);
/** A driver's critical gap (s), and its follow-up behind a car that just went. */
export const gapFor = (v) => byT(cfg().gapS, v);
export const followFor = (v) => byT(cfg().followS, v);

/** IDM, with a leader `gap` metres ahead driving at `vLead`, or free road with gap = Infinity. */
export function idmAcc(v, v0, gap, vLead, a, b, T, s0) {
  const free = a * (1 - Math.pow(v / Math.max(0.2, v0), 4));
  if (!(gap < 1e6)) return free;
  const dv = v - vLead;
  const sStar = s0 + Math.max(0, v * T + (v * dv) / (2 * Math.sqrt(a * b)));
  const g = Math.max(gap, 0.25);
  return free - a * (sStar / g) * (sStar / g);
}

/**
 * The most a driver may accelerate now to be at `vT` in `d` metres, braking at
 * about `b`. Far above it when there is still room, −b on the braking curve.
 */
export function brakeTo(v, vT, d, b = 1.4) {
  const vOk = Math.sqrt(vT * vT + 2 * b * Math.max(0, d));
  const e = v - vOk;
  if (e < -1) return Infinity;
  return clamp(-b * clamp(e + 1, 0, 1) - Math.max(0, e) * 1.5, -6, 3);
}

/** The arc between a lane `off` from an arm's middle and the ring: where it starts, meets and how long it is. */
export function arcFor(off, r = RING_R, R = ARC_R) {
  const th = Math.asin((off + R) / (r + R)); // angle past the arm where it meets the ring
  return { off, th, D: Math.sqrt((r + R) ** 2 - (off + R) ** 2), A: R * (Math.PI / 2 - th) };
}

/** The body of a car in boxes (a lorry's cab and trailer apart), from a pose function of metres ahead of its middle. */
export function bodyBoxes(car, poseAt, out = []) {
  // (in a tight bend a long body lies along the line between its axles, not along the road)
  const box = (mid, len) => {
    if (len < 5) return { ...poseAt(mid), len, width: car.width || 1.8, car };
    const f = poseAt(mid + len * 0.42), r = poseAt(mid - len * 0.42);
    return { x: (f.x + r.x) / 2, z: (f.z + r.z) / 2, yaw: Math.atan2(f.x - r.x, f.z - r.z), y: f.y, len, width: car.width || 1.8, car };
  };
  const fl = car.frontLen || car.len;
  if (fl > car.len - 1) out.push(box(0, car.len));
  else out.push(box(car.len / 2 - fl / 2, fl), box(-fl / 2, car.len - fl));
  return out;
}

/**
 * One ring: the cars on it (from the give-way line they left to the end of
 * their exit arc) and, for arms without a road of their own, the cars on those
 * arms. The owner steps it, and takes the cars that leave.
 */
export class Ring {
  /**
   * arms: [{ key, h, off, inn, out, w, link?, len?, y?(d), inPose?(e) }]
   *  w: weight as a destination; link: the road's own traffic (nroad.js);
   *  len: how much of a link-less arm there is; y(d): height d metres from the
   *  centre; inPose(e): the way in before the arc, when it is not straight.
   * onLeave(car, arm): a car at the end of its exit arc. True when it was taken.
   */
  constructor({ x, z, y = 0, arms, rng, onLeave = null }) {
    this.c = { x, z, y };
    this.r = RING_R;
    this.circ = TAU * this.r;
    this.rng = rng;
    this.onLeave = onLeave || (() => false);
    this.arms = {};
    this.list = arms;
    for (const a of arms) {
      a.h = wrap(a.h);
      a.arc = arcFor(a.off);
      a.phiIn = wrap(a.h + a.arc.th); // where its cars join the ring...
      a.phiOut = wrap(a.h - a.arc.th); // ...and where they leave it
      a.eLine = this.lineAt(a);
      a.lastEntry = -1e9;
      this.arms[a.key] = a;
    }
    this.cars = []; // past the give-way line, on the ring, or on an exit arc
    this.inCars = []; // on a link-less arm, driving in
    this.outCars = []; // on a link-less arm, driving out
    this.player = null; // the player's car, while it is on this ring
  }

  /** e (metres along the way in, 0 where the arc starts) of the give-way line. */
  lineAt(arm) {
    let a = -10, b = arm.arc.A;
    for (let i = 0; i < 30; i++) {
      const m = (a + b) / 2;
      const p = this.inPose(arm, m);
      if (Math.hypot(p.x - this.c.x, p.z - this.c.z) > RING.rOuter + 0.5) a = m;
      else b = m;
    }
    return a;
  }

  /** The way in, e metres past the start of the entry arc. */
  inPose(arm, e) {
    const { D, off } = arm.arc;
    const h = arm.h;
    const ux = Math.sin(h), uz = Math.cos(h), lx = uz, lz = -ux; // outward, and its left
    if (e <= 0) {
      if (arm.inPose) return arm.inPose(e);
      return { x: this.c.x + ux * (D - e) + lx * off, z: this.c.z + uz * (D - e) + lz * off, yaw: h + Math.PI, y: this.yAt(arm, D - e) };
    }
    const q = h + Math.PI - e / ARC_R;
    const k = off + ARC_R;
    return { x: this.c.x + ux * D + lx * k + ARC_R * Math.cos(q), z: this.c.z + uz * D + lz * k - ARC_R * Math.sin(q), yaw: q, y: this.c.y };
  }

  /** The way out, e metres past the point where the exit arc leaves the ring. */
  outPose(arm, e) {
    const { D, off, A } = arm.arc;
    const h = arm.h;
    const ux = Math.sin(h), uz = Math.cos(h), lx = uz, lz = -ux;
    if (e >= A) {
      const d = D + e - A;
      return { x: this.c.x + ux * d - lx * off, z: this.c.z + uz * d - lz * off, yaw: h, y: this.yAt(arm, d) };
    }
    const q = h + (A - e) / ARC_R;
    const k = off + ARC_R;
    return { x: this.c.x + ux * D - lx * k + ARC_R * Math.cos(q), z: this.c.z + uz * D - lz * k - ARC_R * Math.sin(q), yaw: q, y: this.c.y };
  }

  yAt(arm, d) {
    return arm.y ? arm.y(d) : this.c.y;
  }

  /** Where a car is, `ahead` metres in front of its middle. */
  pose(car, ahead = 0) {
    if (car.leg === 'in') return this.inPose(car.arm, car.e + ahead);
    if (car.leg === 'out') return this.outPose(car.arm, car.arm.arc.A + car.d + ahead);
    const t = car.travel + ahead;
    if (t < 0) return this.inPose(car.entry, car.entry.arc.A + t);
    if (t > car.dExit) return this.outPose(car.exit, t - car.dExit);
    const phi = car.entry.phiIn + t / this.r;
    return { x: this.c.x + this.r * Math.sin(phi), z: this.c.z + this.r * Math.cos(phi), yaw: phi + Math.PI / 2, y: this.c.y };
  }

  /** The heading, seen from the centre, that a car's place in the order of the ring stands for. */
  phi(car) {
    return car.isPlayer ? car.phi : car.entry.phiIn + car.travel / this.r;
  }

  /** Every car this ring is responsible for drawing. */
  all() {
    return [...this.cars, ...this.inCars, ...this.outCars];
  }

  exits(from) {
    return this.list.filter((a) => a.out && a.key !== from);
  }

  /** Roll a destination arm (once per car, never the one it came from; a lorry takes no pass while there is another way). */
  rollExit(from, car = null) {
    let cand = this.exits(from);
    if (car && car.type === 'truck' && cand.some((a) => a.pass) && cand.some((a) => !a.pass)) cand = cand.filter((a) => !a.pass);
    const tot = cand.reduce((s, a) => s + a.w, 0);
    let r = this.rng() * tot;
    for (const a of cand) {
      r -= a.w;
      if (r <= 0) return a.key;
    }
    return cand[cand.length - 1].key;
  }

  /** Metres round the ring from where `from`'s cars join it to where `to`'s leave it. */
  arcTo(from, to) {
    const d = wrap(to.phiOut - from.phiIn) * this.r;
    // (two arms close together: the exit just behind the entry is a lap away)
    return d;
  }

  /** Does the arm the car came by lead straight into the first arm round? Then it signals before entering. */
  firstArm(from, key) {
    let best = null, bd = Infinity;
    for (const a of this.exits(from.key)) {
      const d = this.arcTo(from, a);
      if (d < bd) {
        bd = d;
        best = a;
      }
    }
    return !!best && best.key === key;
  }

  /**
   * May this car, `dLine` metres before the give-way line, go? Everyone on the
   * ring is either far enough round to be followed, or needs longer to reach the
   * merge than the time to the line plus the driver's critical gap.
   */
  clear(arm, car, dLine, t) {
    const toMerge = arm.arc.A - (arm.eLine - (car.len || 4.5) / 2) + Math.max(0, dLine);
    const tLine = dLine / Math.max(2.5, car.v);
    if (car.v < 3 && t - arm.lastEntry < followFor(car)) return false;
    // (a lorry waits for the room it takes)
    // (and whoever has stood here a while settles for less; a lorry only a little: the ring would stop for it)
    const long = car.len > 9;
    const stood = car.atLine != null ? t - car.atLine - (long ? 8 : 12) : 0;
    const need = gapFor(car) + tLine + Math.max(0, car.len - 6) * 0.25 - clamp(stood * 0.12, 0, long ? 1.2 : 2.2);
    for (const o of this.player ? [...this.cars, this.player] : this.cars) {
      if (!o.isPlayer && o.travel > o.dExit) {
        // already leaving; but a lorry's tail swings past our nose when it leaves by our arm
        if (o.exit === arm && o.travel < o.dExit + o.len - 8) return false;
        continue;
      }
      const dm = wrap(arm.phiIn - this.phi(o)) * this.r;
      const room = dm - toMerge; // + : behind us, − : ahead of us, when we both go
      if (room < -((o.len + car.len) / 2 + 1.5)) continue; // it goes first; we follow it
      // its right indicator is on and this is the arm it takes: it will not get here
      if (o.isPlayer) {
        if (o.indicator === 1 && this.playerLeavesBefore(arm)) continue;
      } else if (o.indicator === 1 && o.dExit - o.travel < dm) continue;
      if ((dm - o.len / 2) / Math.max(5.5, o.v) <= need) return false;
    }
    return true;
  }

  /** The player signals right: do they reach an arm to leave by before `arm`'s entry? */
  playerLeavesBefore(arm) {
    const dm = wrap(arm.phiIn - this.player.phi);
    return this.list.some((a) => a.out && wrap(a.phiOut - this.player.phi) < dm);
  }

  /** How a driver comes up to the give-way line: the ceiling on its acceleration. */
  approach(arm, car, e, t) {
    const d = arm.eLine - car.len / 2 - e;
    if (d > 3) car.atLine = null;
    else if (car.v < 0.5) car.atLine ??= t;
    const vIn = (car.type === 'truck' ? 0.75 : 1) * cfg().enterKmh * KMH;
    let a = brakeTo(car.v, vIn, d - 1);
    // signal right before the ring when it is the first arm
    if (d < 60 && car.exitArm && this.firstArm(arm, car.exitArm)) car.indicator = 1;
    if (d < 30 && !this.clear(arm, car, d, t)) a = Math.min(a, brakeTo(car.v, 0, d - 0.3, 2.2), d < 0.5 ? -car.v * 4 : Infinity);
    return a;
  }

  /** Past the point of no return, with a clear ring: this car is going. */
  goes(arm, car, e, t) {
    const d = arm.eLine - car.len / 2 - e;
    return d <= clamp((car.v * car.v) / 6, 0.8, 10) && this.clear(arm, car, d, t);
  }

  /** Put a car on the ring from arm `key`, e metres along its way in. */
  enter(key, car, t, e = null) {
    const arm = this.arms[key];
    car.leg = 'ring';
    car.atLine = null;
    car.entry = arm;
    car.travel = (e ?? arm.eLine - car.len / 2) - arm.arc.A;
    car.acc = 0;
    car.brake = false;
    const base = (car.type === 'truck' ? cfg().ringTruckKmh : cfg().ringKmh) * KMH;
    car.ringV0 = base * (0.9 + 0.2 * (((car.seed ?? 1) % 1000) / 1000));
    this.setExit(car, car.exitArm || this.rollExit(key, car));
    arm.lastEntry = t;
    this.cars.push(car);
  }

  /** The arm this car takes, and how far round it is; `past` metres to look beyond (a missed arm). */
  setExit(car, key, past = 0) {
    const order = this.exits(car.entry.key).map((a) => {
      let d = this.arcTo(car.entry, a);
      while (d < past) d += this.circ;
      return { a, d };
    }).sort((p, q) => p.d - q.d);
    let i = key == null ? 0 : order.findIndex((o) => o.a.key === key);
    // (sent on past a full arm: the next one, for a lorry the next that is no pass)
    if (key == null && car.type === 'truck') i = order.findIndex((o) => !o.a.pass);
    if (i < 0) i = 0;
    car.exit = order[i].a;
    car.dExit = order[i].d;
    // right indicator on from the arm before it
    // (sent on past a full arm to one right behind it: it leaves it on)
    car.dInd = i > 0 ? order[i - 1].d + 3 : past > 0 ? Math.min(past, order[0].d - 12) : -1e9;
  }

  // ---------------------------------------------------------------- step
  step(dt, t) {
    this.stepRing(dt);
    this.stepIn(dt, t);
    this.stepOut(dt);
  }

  stepRing(dt) {
    const all = this.player ? [...this.cars, this.player] : this.cars;
    for (const car of this.cars) {
      const phi = this.phi(car);
      const left = car.dExit - car.travel; // metres to the exit arc
      let gap = Infinity, vLead = 0, roll = Infinity;
      for (const o of all) {
        if (o === car) continue;
        const oOut = o.isPlayer ? -1 : o.travel - o.dExit; // > 0: on its exit arc
        const same = !o.isPlayer && o.exit === car.exit;
        if (oOut > 4 && !same) continue; // it has left the ring
        let da;
        if (same && (left < 0 || oOut > 0)) {
          da = left - (o.dExit - o.travel); // both bound for one lane: measured along it
          if (da <= 0) continue;
        } else {
          if (left < -4) continue; // we have left it ourselves
          // (coming in at an arm beyond the one we leave by: we never meet)
          if (!o.isPlayer && o.travel < 0 && left < wrap(o.entry.phiIn - phi) * this.r) continue;
          da = wrap(this.phi(o) - phi) * this.r;
          if (da > this.circ - 3) continue; // (nose to nose at a merge: the other one follows)
        }
        let g = da - (car.len + o.len) / 2;
        // the tail of one still coming in is on its arm, not on the ring behind it:
        // it is in the way from where its arc closes in on the ring, 5.5 m before they meet
        if (!same && !o.isPlayer && o.travel - o.len / 2 < -5.5) {
          const dm = wrap(o.entry.phiIn - phi) * this.r;
          if (dm < this.circ * 0.6) {
            g = Math.max(g, dm - 5.5 - car.len / 2);
            // a long one takes its time: ease off now and roll in behind it, rather than drive up and stop
            if (o.len > 9 && left > dm - 5.5) roll = Math.min(roll, Math.max(2, (g - 2) / ((o.len / 2 - 5.5 - o.travel) / Math.max(2.5, o.v))));
          }
        }
        // its tail is past where we turn off: it never slows us
        // (one that stands there needs the room our nose swings through)
        if (!same && da - o.len / 2 > left + (o.v < 1.5 ? 5.2 : 3.5)) continue;
        if (g < gap) {
          gap = g;
          vLead = o.v;
        }
      }
      // the road it is turning into: the last car on it
      if (left < 25 && car.exit.link) {
        const tail = car.exit.link.tail();
        if (tail) {
          const g = left + car.exit.arc.A + tail.d - (car.len + tail.len) / 2;
          // no room there: the next arm, while there is still time
          if (left > 2 && left < 8 && g < 14 && tail.v < 1) this.setExit(car, null, car.dExit + 6);
          else if (g < gap) {
            gap = g;
            vLead = tail.v;
          }
        }
      }
      const vRing = Math.min(car.ringV0 ?? 8, 30 * KMH);
      const v0 = left < -2 ? 13 : Math.min(vRing, roll);
      car.v0 = v0;
      car.acc = clamp(idmAcc(car.v, v0, gap, vLead, car.type === 'truck' ? 0.9 : 1.4, 2.2, 1.1, 2.2), -6, 2.2);
      car.v = Math.max(0, car.v + car.acc * dt);
      car.brake = car.acc < -0.8 || car.v < 0.4;
    }
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const car = this.cars[i];
      car.travel += car.v * dt;
      car.indicator = car.travel >= car.dInd ? 1 : 0;
      if (car.travel < car.dExit + car.exit.arc.A) {
        // an arm that cannot take it any more is passed (a car never waits on the ring)
        if (car.exit.full && car.travel < car.dExit - 2 && car.travel > car.dExit - 8 && car.exit.full(car)) this.setExit(car, null, car.dExit + 6);
        continue;
      }
      this.cars.splice(i, 1);
      car.indicator = 0;
      if (this.onLeave(car, car.exit)) continue;
      if (car.exit.len) {
        car.leg = 'out';
        car.arm = car.exit;
        car.d = car.travel - car.dExit - car.exit.arc.A;
        this.outCars.push(car);
      }
    }
  }

  /** Put a car on a link-less arm, driving in, e metres past the start of its arc (negative: before it). */
  arrive(key, car, e) {
    car.leg = 'in';
    car.arm = this.arms[key];
    car.e = e;
    car.exitArm = this.rollExit(key, car);
    this.inCars.push(car);
  }

  /** The link-less arms: drive in, give way at the line, go. */
  stepIn(dt, t) {
    this.inCars.sort((a, b) => b.e - a.e); // nearest the ring first
    const lead = new Map();
    const go = [];
    const me = this.queued;
    for (const car of this.inCars) {
      const arm = car.arm;
      let L = lead.get(arm) || this.justEntered(arm);
      // (you, between it and the car ahead)
      if (me && me.arm === arm && me.e > car.e && (!L || me.e < L.e)) L = me;
      const gap = L ? L.e - car.e - (car.len + L.len) / 2 : Infinity;
      let acc = idmAcc(car.v, car.vArm ?? 12, gap, L ? L.v : 0, 1.4, 2.0, 1.1, 2.5);
      acc = Math.min(acc, this.approach(arm, car, car.e, t));
      car.acc = clamp(acc, -6, 2.5);
      car.v = Math.max(0, car.v + car.acc * dt);
      car.e += car.v * dt;
      car.brake = car.acc < -0.9 || car.v < 0.3;
      if (!lead.has(arm) && !(me && L === me) && this.goes(arm, car, car.e, t)) go.push(car);
      lead.set(arm, car);
    }
    for (const car of go) {
      this.inCars.splice(this.inCars.indexOf(car), 1);
      this.enter(car.arm.key, car, t, car.e);
    }
  }

  /** The last car that left this arm's give-way line and is still on the entry arc, in the arm's own measure. */
  justEntered(arm) {
    let best = null;
    for (const c of this.cars) {
      if (c.entry !== arm) continue;
      const e = c.travel + arm.arc.A;
      if (e < arm.arc.A + 8 && (!best || e < best.e)) best = { e, v: c.v, len: c.len, acc: c.acc };
    }
    return best;
  }

  stepOut(dt) {
    const vOut = cfg().localKmh * KMH;
    for (let i = this.outCars.length - 1; i >= 0; i--) {
      const car = this.outCars[i];
      let lead = null;
      for (const o of this.outCars) if (o !== car && o.arm === car.arm && o.d > car.d && (!lead || o.d < lead.d)) lead = o;
      const gap = lead ? lead.d - car.d - (car.len + lead.len) / 2 : Infinity;
      car.acc = clamp(idmAcc(car.v, vOut, gap, lead ? lead.v : 0, 1.2, 2, 1.2, 2.5), -6, 1.6);
      car.v = Math.max(0, car.v + car.acc * dt);
      car.d += car.v * dt;
      car.brake = car.acc < -0.9;
      if (car.d >= car.arm.len) {
        this.outCars.splice(i, 1);
        this.onLeave(car, car.arm, true);
      }
    }
  }

  /** The player's car, while it is on this ring, so ring traffic gives way to it and follows it. */
  setPlayer(p) {
    const dx = p ? p.x - this.c.x : 1e9, dz = p ? p.z - this.c.z : 1e9;
    if (!p || Math.hypot(dx, dz) > RING.rOuter + (this.player || p.v < 1.5 ? 0.4 : this.comingIn(p, dx, dz) ? 2.2 : 0.4) || Math.abs((p.y ?? 0) - this.c.y) > 2.5) {
      this.player = null;
      return null;
    }
    const car = (this.player ||= { id: -1, isPlayer: true, type: 'car', len: p.len || 4.8 });
    car.v = Math.max(0, p.v);
    car.phi = wrap(Math.atan2(dx, dz));
    car.indicator = p.ind;
    return car;
  }

  /** You in the queue on an arm without a road of its own: { arm, e, v, len }, or null. */
  playerQueued(p) {
    this.queued = null;
    if (!p || Math.abs((p.y ?? 0) - this.c.y) > 3) return;
    const dx = p.x - this.c.x, dz = p.z - this.c.z;
    if (Math.hypot(dx, dz) > 130) return;
    for (const arm of this.list) {
      if (!arm.inn || arm.link) continue;
      this.queued = this.onArm(arm, p);
      // (your nose over the line counts as on the ring; for whoever is behind you, you still stand on the arm)
      if (this.queued && this.player && this.queued.e > arm.eLine + 1) this.queued = null;
      if (this.queued) return;
    }
  }

  /** You on your way in along this arm: { arm, e, v, len }, or null. */
  onArm(arm, p) {
    const dx = p.x - this.c.x, dz = p.z - this.c.z;
    const d = dx * Math.sin(arm.h) + dz * Math.cos(arm.h);
    if (d < 8 || d > 130 || Math.abs((p.y ?? 0) - this.yAt(arm, d)) > 3) return null;
    let best = null, bd = 2.6;
    for (let e = d > arm.arc.D ? arm.arc.D - d : 0; e < arm.arc.A; e += 1) {
      const q = this.inPose(arm, e);
      const r = Math.hypot(q.x - p.x, q.z - p.z);
      if (r < bd && Math.cos(q.yaw - p.yaw) > 0.4) {
        bd = r;
        best = e;
      }
      if (e < 0) break; // (on the straight the first guess is it)
    }
    return best == null ? null : { arm, e: best, v: Math.max(0, p.v), len: p.len || 4.8, isPlayer: true };
  }

  /** Your nose is over the line and you are driving in: you count from there. */
  comingIn(p, dx, dz) {
    return Math.sin(p.yaw) * dx + Math.cos(p.yaw) * dz < 0;
  }

  /** Drop everything (it went out of the simulated range). */
  clearAll(onDrop) {
    for (const car of this.all()) onDrop(car);
    this.cars.length = this.inCars.length = this.outCars.length = 0;
  }
}

/** Metres before the exit road's arc where its cars leave the motorway's traffic for the ring's. */
const TAKE_M = 45;

/**
 * The roundabouts of one aansluiting: their two rings, the handovers to and
 * from the motorway (the exit road in, the on-ramp out), the bridge between
 * them, and the local road that feeds them. `links(sg)` gives the N-road that
 * starts at a ring's local arm, if there is one.
 */
export class JunctionRings {
  constructor(j, traffic, { road, seed = 1, onAdd = null, onDrop = null, links = null } = {}) {
    this.j = j;
    this.traffic = traffic;
    this.rng = mulberry32(seed);
    this.time = 0;
    this.onAdd = onAdd || ((v) => traffic.onAdd(v));
    this.onDrop = onDrop || ((v) => traffic.onRemove(v));
    this.links = links;
    this.near = this.makeRing(road, 1);
    this.far = this.makeRing(road, -1);
    this.near.other = this.far;
    this.far.other = this.near;
    this.rings = [this.near, this.far];
  }

  makeRing(road, sg) {
    const j = this.j;
    const c = ringOf(j, sg);
    const p = road.sample(j.sBridge, {});
    const lat = Math.abs(c.lat);
    const H = p.h;
    const back = sg > 0 ? H + Math.PI : H; // the exit road comes from here...
    const out = sg > 0 ? H - Math.PI / 2 : H + Math.PI / 2; // ...and the local road goes this way
    const link = this.links ? this.links(sg) : null;
    const arc0 = arcFor(0);
    const exitIn = (e) => {
      // (the last metres of the exit road are not quite straight: its own path)
      const s = j.sBridge - arc0.D + e;
      const q = exitPath(j, s), q2 = exitPath(j, s + 1);
      const w = road.toWorld(s, q.lat);
      return { x: w.x, z: w.z, yaw: w.h - Math.atan(q2.lat - q.lat), y: q.y };
    };
    const ring = new Ring({
      x: p.x + p.nx * c.lat,
      z: p.z + p.nz * c.lat,
      y: c.y,
      rng: this.rng,
      arms: [
        { key: ARM.EXIT, h: back, off: 0, inn: true, out: false, w: 0, inPose: sg > 0 ? exitIn : null },
        { key: ARM.RAMP, h: back + Math.PI, off: 0, inn: false, out: sg > 0, w: 0.4, full: (car) => !this.rampRoom(car) },
        link
          ? { key: ARM.LOCAL, h: out, off: link.off, inn: true, out: true, w: 0.3, link, y: (d) => crossRoadY(lat + d) }
          : { key: ARM.LOCAL, h: out, off: 1.75, inn: true, out: true, w: 0.3, len: ARM_END - 6 - lat - arcFor(1.75).D, y: (d) => crossRoadY(lat + d) },
        { key: ARM.BRIDGE, h: out + Math.PI, off: 1.75, inn: true, out: true, w: 0.3, y: (d) => crossRoadY(lat - d) },
      ],
      onLeave: (car, arm, end) => this.leave(ring, car, arm, end),
    });
    ring.sg = sg;
    ring.spawnT = 0;
    return ring;
  }

  /** The ramp and the exit of this junction, as the traffic holds them (free play or a scenario). */
  ramp() {
    return this.traffic.ramps.find((r) => r.sTop === this.j.rampTop) || null;
  }

  exit() {
    return this.traffic.exits.find((x) => x.b === this.j.b) || null;
  }

  step(dt, env = {}) {
    this.time += dt;
    const p = env.player || null;
    for (const ring of this.rings) {
      ring.setPlayer(p);
      ring.playerQueued(p);
      this.feed(ring, dt, p);
      ring.step(dt, this.time);
    }
    this.takeExitCars();
  }

  /** The local road brings traffic in from its cut, held while you are near it. */
  feed(ring, dt, p) {
    const arm = ring.arms[ARM.LOCAL];
    if (arm.link || ring.inCars.length >= 24) return;
    const cut = ring.inPose(arm, -arm.len);
    if (p && Math.hypot(p.x - cut.x, p.z - cut.z) < CONFIG.rampSpawnHoldM) return;
    ring.spawnT -= dt;
    if (ring.spawnT > 0) return;
    ring.spawnT = -Math.log(1 - this.rng()) * (60 / Math.max(0.01, cfg().localPerMin));
    const [type, variant] = this.traffic.randomTypeVariant();
    const veh = this.traffic.makeVehicle(type, variant);
    const last = ring.inCars.filter((c) => c.arm === arm).reduce((m, c) => Math.min(m, c.e - c.len / 2), Infinity);
    if (last < -arm.len + veh.len / 2 + 15) {
      ring.spawnT = 1; // (no room at the cut yet)
      return;
    }
    veh.v = cfg().localKmh * KMH;
    veh.vArm = (50 + this.rng() * 15) * KMH;
    this.onAdd(veh);
    ring.arrive(ARM.LOCAL, veh, -arm.len);
  }

  /** Cars on the exit road become the roundabout's before its give-way line, with their own speed. */
  takeExitCars() {
    const x = this.exit();
    if (!x) return;
    const tr = this.traffic;
    const ring = this.near;
    const arm = ring.arms[ARM.EXIT];
    const s0 = this.j.sBridge - arm.arc.D; // where e = 0
    for (let i = tr.vehicles.length - 1; i >= 0; i--) {
      const v = tr.vehicles[i];
      if (v.lane !== -1 || v.exit !== x || v.isObstacle) continue;
      const s = tr.dir * v.u;
      if (s < s0 - TAKE_M) continue;
      tr.vehicles.splice(i, 1); // (no onRemove: the car keeps its visual)
      v.vArm = 45 * KMH;
      v.exit = null;
      v.ramp = null;
      ring.arrive(ARM.EXIT, v, s - s0);
    }
    // what the cars still on the exit road see ahead: the back of the queue, or a free way on
    let tail = null;
    for (const c of ring.inCars) if (c.arm === arm && (!tail || c.e < tail.e)) tail = c;
    // (you, once you are in the ring's own stretch: further back there can be cars
    // of the motorway's between you and it, and they must not wait for you)
    if (ring.queued && ring.queued.arm === arm && ring.queued.e >= -TAKE_M && (!tail || ring.queued.e < tail.e)) tail = ring.queued;
    const nose = tail ? s0 + tail.e - tail.len / 2 : this.j.sBridge + 8;
    // (never past the bridge: the on-ramp's cars drive in the same outside lane, and start there)
    x.obs.u = tr.dir * Math.min(nose + x.obs.len / 2, this.j.sBridge + 8);
    x.obs.v = tail ? tail.v : 8;
  }

  /** Where the on-ramp's lane takes a car over from its exit arc. */
  rampS() {
    return this.j.sBridge + this.near.arms[ARM.RAMP].arc.D;
  }

  /** Can the on-ramp take this car? */
  rampRoom(car) {
    if (!this.ramp()) return false;
    const s = this.rampS();
    const tr = this.traffic;
    return !tr.vehicles.some((v) => v.lane === -1 && Math.abs(tr.dir * v.u - s) < (v.len + car.len) / 2 + 5);
  }

  /** A car at the end of its exit arc (or, with `end`, at the end of the local road). */
  leave(ring, car, arm, end) {
    if (end) {
      this.onDrop(car);
      return true;
    }
    if (arm.link) return arm.link.take(car);
    if (arm.key === ARM.RAMP) {
      // the ramp's own lane: from there the merge works as it always has
      const r = this.ramp();
      if (!r) this.onDrop(car);
      else {
        this.traffic.adopt(car, this.rampS(), -1);
        car.exit = null;
        car.ramp = r;
      }
      return true;
    }
    if (arm.key === ARM.BRIDGE) {
      const there = ring.other.arms[ARM.BRIDGE];
      const between = 2 * Math.abs(ringOf(this.j, 1).lat) - arm.arc.D - there.arc.D;
      car.vArm = 45 * KMH;
      ring.other.arrive(ARM.BRIDGE, car, -between);
      return true;
    }
    return false;
  }

  /** Drop everything this junction holds (it went out of the simulated range). */
  dispose() {
    for (const ring of this.rings) ring.clearAll(this.onDrop);
    const x = this.exit();
    if (x) {
      x.obs.u = this.traffic.dir * (this.j.exitTop + 10);
      x.obs.v = 0;
    }
  }
}
