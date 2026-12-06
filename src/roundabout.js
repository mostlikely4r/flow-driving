// F-31 section 5.4: the roundabout, as traffic.
//
// One aansluiting has two of them (a haltercombinatie, F-65): one on each side
// of the bridge. Each ring is one lane on an arc, so a car owns `travel`
// metres from the point where it entered; its angle is entry + travel / r.
// Cars follow by IDM on the arc, never give way once they are on it, and leave
// by the arm they rolled for, right indicator on from the arm before it.
//
// Arms, as angles in the motorway's (s, lat) plane, travel increasing:
//
//   near ring (your carriageway)      far ring (the other carriageway)
//     exit road   (in)      pi           far exit road  (in)       0
//     on-ramp     (out)      0           bridge link    (in/out)  pi/2
//     local road  (in/out)  pi/2         far on-ramp    (out)     pi
//     bridge link (out)     -pi/2        far local road (in/out) -pi/2
//
// So a car from the exit road meets the bridge first, then the on-ramp, then
// the local road: the third arm is the way out to the polder, as on a real
// Dutch roundabout. Traffic reaches the ring from the carriageway's exits and
// from the local road (which is cut behind a tree row, out of sight); it leaves
// onto the on-ramp (into the same carriageway's ramp lane), over the bridge to
// the other ring, or out along the local road.
//
// In this slice the far ring's on-ramp is not driven: the other carriageway's
// ramp lane is not simulated yet (F-31 step 2, the way back onto a motorway),
// so a car on the far ring rolls the local road or the bridge.
//
// No Three.js: the browser poses these cars through `src/roundaboutView.js`,
// and a headless tool reads the same marks.
import { CONFIG } from './config.js';
import { ringOf, RING, ARM_END } from './junctionDrive.js';
import { crossRoadY } from './junctions.js';
import { mulberry32, clamp } from './util.js';

const KMH = 1 / 3.6;
const TAU = Math.PI * 2;
const wrap = (a) => ((a % TAU) + TAU) % TAU;

export const ARM = { EXIT: 'exit', RAMP: 'ramp', LOCAL: 'local', BRIDGE: 'bridge' };

/** Where each arm meets the ring, as an angle in the (s, lat) plane. */
const ANGLE = {
  [ARM.EXIT]: (sg) => (sg > 0 ? Math.PI : 0),
  [ARM.RAMP]: (sg) => (sg > 0 ? 0 : Math.PI),
  [ARM.LOCAL]: (sg) => (sg > 0 ? Math.PI / 2 : -Math.PI / 2),
  [ARM.BRIDGE]: (sg) => (sg > 0 ? -Math.PI / 2 : Math.PI / 2),
};

const cfg = () => CONFIG.roundabouts;

/** Is the roundabout traffic on? (it rides on the drivable junction, F-65) */
export const roundaboutOn = () => !!CONFIG.junctionDrive && CONFIG.roundabouts.enabled !== false;

/** A driver's critical gap into the ring (s) and its follow-up behind a car that just went. */
const gapFor = (v) => {
  const [lo, hi] = cfg().gapS;
  const t = clamp(((v && v.T) ?? 1.2) / 1.3, 0, 1);
  return lo + (hi - lo) * t;
};
const followFor = (v) => {
  const [lo, hi] = cfg().followS;
  const t = clamp(((v && v.T) ?? 1.2) / 1.3, 0, 1);
  return lo + (hi - lo) * t;
};

/** IDM, with a leader `gap` metres ahead driving at `vLead`, or free road with gap = Infinity. */
function idmAcc(v, v0, gap, vLead, a, b, T, s0) {
  const free = a * (1 - Math.pow(v / Math.max(0.2, v0), 4));
  if (!(gap < 1e6)) return free;
  const dv = v - vLead;
  const sStar = s0 + Math.max(0, v * T + (v * dv) / (2 * Math.sqrt(a * b)));
  const g = Math.max(gap, 0.25);
  return free - a * (sStar / g) * (sStar / g);
}

/**
 * One ring: the cars on it, the cars on its approach arms and the cars leaving
 * along the local road. Three-free; the manager steps it and hands cars in and
 * out.
 */
export class Ring {
  constructor(j, sg) {
    this.j = j;
    this.sg = sg;
    this.c = ringOf(j, sg); // centre, in the motorway's (s, lat)
    this.r = (RING.rOuter + RING.rIsland) / 2; // the ring lane's centre line
    this.circ = TAU * this.r;
    this.arms = {};
    const out = sg > 0 ? 1 : -1;
    for (const kind of Object.values(ARM)) {
      const angle = wrap(ANGLE[kind](sg));
      const arm = { kind, angle, ring: this, len: 0, at: null };
      if (kind === ARM.LOCAL) {
        // out along the crossing road, to its cut (the barrier stands at ARM_END)
        arm.len = Math.max(20, ARM_END - 6 - (Math.abs(this.c.lat) + this.r));
        arm.at = (d) => ({ s: this.j.sBridge, lat: this.c.lat + out * (this.r + d) });
      } else if (kind === ARM.BRIDGE) {
        // over the bridge, from this ring's rim to the other ring's rim
        arm.len = Math.max(10, 2 * (Math.abs(this.c.lat) - this.r));
        arm.at = (d) => ({ s: this.j.sBridge, lat: this.c.lat - out * (this.r + d) });
      } else {
        arm.at = () => ({
          s: this.c.s + this.r * Math.cos(angle),
          lat: this.c.lat + this.r * Math.sin(angle),
        });
      }
      this.arms[kind] = arm;
    }
    this.cars = []; // on the ring
    this.inCars = []; // on an approach arm, driving in
    this.outCars = []; // on the local arm, driving out
    this.spawnT = 0;
    this.lastEntry = {}; // arm kind -> time the last car entered
    this.player = null; // the player's car, while it is on this ring
  }

  /** The arms a car may leave by on this ring (the far on-ramp is not driven yet). */
  exitArms() {
    return this.sg > 0 ? [ARM.RAMP, ARM.BRIDGE, ARM.LOCAL] : [ARM.BRIDGE, ARM.LOCAL];
  }

  /** Every car this ring is responsible for drawing. */
  all() {
    return [...this.cars, ...this.inCars, ...this.outCars];
  }

  /** Where a car is: on the ring, on an arm (its `d` metres from the give-way line), or out. */
  pose(car) {
    if (car.leg === 'ring') {
      const a = car.a;
      return {
        s: this.c.s + this.r * Math.cos(a),
        lat: this.c.lat + this.r * Math.sin(a),
        dirS: -Math.sin(a),
        dirLat: Math.cos(a),
        y: this.c.y,
        a,
      };
    }
    const p = car.arm.at(car.d);
    const outward = this.sg > 0 ? 1 : -1;
    const dirLat = car.leg === 'out' ? outward : -outward;
    // the crossing road's own surface (flat over the embankment, down into the
    // polder) and the right-hand half of it, so the two directions pass each other
    return {
      s: p.s + dirLat * 1.75,
      lat: p.lat,
      dirS: 0,
      dirLat,
      y: crossRoadY(Math.abs(p.lat)),
    };
  }

  /** Roll a destination arm (once per car, never the one it came from). */
  rollExit(from, rng) {
    const w = { [ARM.RAMP]: 0.4, [ARM.BRIDGE]: 0.3, [ARM.LOCAL]: 0.3 };
    const cand = this.exitArms().filter((k) => k !== from);
    if (!cand.length) return null;
    const tot = cand.reduce((s, k) => s + w[k], 0);
    let r = rng() * tot;
    for (const k of cand) {
      r -= w[k];
      if (r <= 0) return k;
    }
    return cand[cand.length - 1];
  }

  /** Is there room to enter at this arm now? (No side effects.) */
  clear(kind, car, t) {
    const entryA = this.arms[kind].angle;
    let minTta = Infinity;
    const ring = this.player ? [...this.cars, this.player] : this.cars;
    for (const o of ring) {
      // metres since that car passed this entry, going round (0..circumference)
      const past = wrap(o.a - entryA) * this.r;
      // a car on the line, or only a moment past it, is in the way
      if (past - (car.len + o.len) / 2 < Math.max(8, 1.1 * o.v)) return false;
      // otherwise it is upstream: it comes round here after the rest of the ring
      const tta = (this.circ - past) / Math.max(4, o.v);
      if (tta < minTta) minTta = tta;
    }
    // a car that just entered may be followed at the follow-up gap
    const follow = t - (this.lastEntry[kind] ?? -1e9) < followFor(car);
    const need = follow ? followFor(car) : gapFor(car);
    return minTta > need;
  }

  /** Put a car on the ring at its entry arm, with the destination it came with. */
  enter(kind, car, t, rng) {
    const arm = this.arms[kind];
    car.leg = 'ring';
    car.ring = this;
    car.entryArm = kind;
    car.a0 = arm.angle;
    car.a = arm.angle;
    car.travel = 0;
    car.v = clamp(car.v, 4, 13);
    car.acc = 0;
    car.brake = false;
    car.indicator = 0;
    car.len = car.len || 4.5;
    const base = (car.type === 'truck' ? cfg().ringTruckKmh : cfg().ringKmh) * KMH;
    car.ringV0 = base * (0.9 + 0.2 * (((car.seed ?? 1) % 1000) / 1000));
    car.gap = gapFor(car);
    car.followUp = followFor(car);
    this.setExit(car, car.exitArm || this.rollExit(kind, rng));
    this.lastEntry[kind] = t;
    this.cars.push(car);
  }

  /** The arms this car will meet, in order from its entry, and the arm it takes. */
  setExit(car, kind) {
    if (!car.ahead || car.aheadEntry !== car.entryArm) {
      const ahead = [];
      for (const k of this.exitArms()) {
        if (k === car.entryArm) continue;
        let d = wrap(this.arms[k].angle - car.a0) * this.r;
        if (d < 1) d = this.circ;
        ahead.push({ k, d });
      }
      ahead.sort((a, b) => a.d - b.d);
      car.ahead = ahead;
      car.aheadEntry = car.entryArm;
      car.exitIdx = ahead.findIndex((x) => x.k === kind);
      if (car.exitIdx < 0) car.exitIdx = 0;
    }
    const ahead = car.ahead;
    const laps = Math.floor(car.exitIdx / ahead.length);
    const i = car.exitIdx % ahead.length;
    car.exit = ahead[i].k;
    car.dExit = ahead[i].d + laps * this.circ;
    car.dInd = (i > 0 ? ahead[i - 1].d : 0) + laps * this.circ;
    return car.exit;
  }

  /**
   * The next arm after the one this car just could not take: measure the arc
   * from the arm it is leaving, not from its entry (a full lap of the wrong arm
   * would look like the shortest way).
   */
  nextExit(car) {
    const cur = this.arms[car.exit].angle;
    let best = null, bestD = Infinity;
    for (const k of this.exitArms()) {
      if (k === car.entryArm || k === car.exit) continue;
      let d = wrap(this.arms[k].angle - cur) * this.r;
      if (d < 1) d = this.circ;
      if (d < bestD) { bestD = d; best = k; }
    }
    if (!best) return car.exit;
    const old = car.dExit;
    car.exit = best;
    car.dExit = old + bestD;
    car.dInd = old; // right indicator on from the arm it could not take
    return best;
  }

  // ---------------------------------------------------------------- step
  step(dt, t, mgr, env) {
    this.stepRing(dt, t, mgr, env);
    this.stepApproach(dt, t, mgr, env);
    this.stepOut(dt, mgr);
  }

  stepRing(dt, t, mgr, env) {
    // the cars on the ring, plus the player's own car if it is on it, in ring order
    const cars = this.player ? [...this.cars, this.player] : [...this.cars];
    cars.sort((a, b) => a.a - b.a);
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (car.isPlayer) continue;
      const lead = cars[(i + 1) % cars.length];
      let gap = Infinity;
      if (lead !== car) {
        gap = wrap(lead.a - car.a) * this.r - (car.len + lead.len) / 2;
        if (gap < -2) gap += this.circ; // (just wrapped past us)
      }
      const v0 = Math.min(car.ringV0 ?? 8, 30 * KMH);
      car.v0 = v0;
      const a = idmAcc(car.v, v0, gap, lead === car ? car.v : lead.v, 1.2, 2.2, 1.2, 2.5);
      car.acc = clamp(a, -5.5, 2.2);
      car.v = Math.max(0, car.v + car.acc * dt);
      car.brake = car.acc < -0.8 || car.v < 0.4;
      const arc = car.v * dt;
      car.travel += arc;
      car.a = wrap(car.a + arc / this.r);
      car.indicator = car.travel >= car.dInd && car.travel < car.dExit ? 1 : 0;
    }
    // leaving
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const car = this.cars[i];
      if (car.travel < car.dExit) continue;
      this.cars.splice(i, 1);
      this.leave(car, mgr, env);
    }
  }

  leave(car, mgr, env) {
    car.indicator = 0;
    const kind = car.exit;
    if (kind === ARM.RAMP && mgr.rampOut(this, car, env)) return;
    if (kind === ARM.BRIDGE && mgr.bridgeOut(this, car, env)) return;
    if (kind === ARM.LOCAL && mgr.localOut(this, car, env)) return;
    // the arm could not take it: the next one round (a car never waits on the ring)
    this.nextExit(car);
    this.cars.push(car);
  }

  stepApproach(dt, t, mgr, env) {
    // the local road brings traffic in from its cut, held while you are near it
    const arm = this.arms[ARM.LOCAL];
    const cut = arm.at(arm.len);
    const p = env.player;
    const nearCut = p && Math.abs(p.s - cut.s) < CONFIG.rampSpawnHoldM && Math.abs(p.lat - cut.lat) < CONFIG.rampSpawnHoldM;
    if (!nearCut && this.inCars.length < 24) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = -Math.log(1 - mgr.rng()) * (60 / Math.max(0.01, cfg().localPerMin));
        const [type, variant] = env.traffic.randomTypeVariant();
        const veh = env.traffic.makeVehicle(type, variant);
        veh.leg = 'arm';
        veh.arm = arm;
        veh.d = arm.len;
        veh.v = 45 * KMH;
        veh.len = veh.len || 4.5;
        veh.vArm = (50 + mgr.rng() * 15) * KMH;
        veh.exitArm = this.rollExit(ARM.LOCAL, mgr.rng);
        mgr.onAdd(veh);
        this.inCars.push(veh);
      }
    }
    // drive in, give way at the line
    const byArm = new Map();
    for (const car of this.inCars) {
      if (!byArm.has(car.arm)) byArm.set(car.arm, []);
      byArm.get(car.arm).push(car);
    }
    for (const list of byArm.values()) {
      list.sort((a, b) => b.d - a.d); // furthest first
      for (let i = 0; i < list.length; i++) {
        const car = list[i];
        const lead = list[i + 1] || null;
        const clear = this.clear(car.arm.kind, car, t);
        const vEntry = cfg().enterKmh * KMH;
        // come down to the entry speed by the line...
        let v0 = Math.min(car.vArm ?? vEntry, Math.sqrt(vEntry * vEntry + 2 * 1.2 * Math.max(0, car.d)));
        // ...and, with no gap, stop exactly at it (never 10 m short: that is not a give-way)
        if (!clear) v0 = Math.min(v0, Math.sqrt(2 * 2.0 * Math.max(0, car.d - 0.4)));
        let acc;
        if (lead) {
          const gap = car.d - lead.d - (car.len + lead.len) / 2;
          acc = idmAcc(car.v, v0, gap, lead.v, 1.2, 2.0, 1.2, 3);
        } else {
          acc = idmAcc(car.v, v0, Infinity, 0, 1.2, 2.0, 1.2, 3);
        }
        car.acc = clamp(acc, -6, 2.5);
        car.v = Math.max(0, car.v + car.acc * dt);
        car.d -= car.v * dt;
        if (car.d < 0.4) {
          car.d = 0.4;
          car.v = 0;
        }
        car.brake = car.acc < -0.9 || car.v < 0.3;
        car.indicator = 0;
      }
    }
    // the one at the line enters when the ring has room
    for (let i = this.inCars.length - 1; i >= 0; i--) {
      const car = this.inCars[i];
      if (car.d > 0.9) continue;
      if (!this.clear(car.arm.kind, car, t)) continue;
      this.inCars.splice(i, 1);
      this.enter(car.arm.kind, car, t, mgr.rng);
    }
  }

  stepOut(dt, mgr) {
    const vOut = cfg().localKmh * KMH;
    for (let i = this.outCars.length - 1; i >= 0; i--) {
      const car = this.outCars[i];
      car.v = Math.min(car.v + 1.1 * dt, vOut);
      car.d += car.v * dt;
      car.acc = 0;
      car.brake = false;
      car.indicator = 0;
      if (car.d >= car.arm.len) {
        this.outCars.splice(i, 1);
        mgr.onDrop(car);
      }
    }
  }

  /** The player's car, while it is on this ring, so ring traffic gives way to it. */
  setPlayer(p) {
    if (p && p.drive && p.drive.ring === this.sg && p.drive.junction === this.j) {
      const car = (this.player ||= {
        id: -1,
        isPlayer: true,
        type: 'car',
        variant: 'hatch',
        len: (p.proxy && p.proxy.len) || 4.5,
        brake: false,
        indicator: 0,
        v: 0,
        a: 0,
      });
      car.v = p.v;
      car.a = wrap(Math.atan2(p.lat - this.c.lat, p.s - this.c.s));
      return car;
    }
    this.player = null;
    return null;
  }
}

/**
 * The roundabouts of one aansluiting: their two rings, the handovers to and
 * from the motorway (the exit road in, the on-ramp out), the bridge between
 * them, and the local road that feeds them.
 */
export class JunctionRings {
  constructor(j, traffic, { seed = 1, onAdd = null, onDrop = null } = {}) {
    this.j = j;
    this.traffic = traffic;
    this.near = new Ring(j, 1);
    this.far = new Ring(j, -1);
    this.rings = [this.near, this.far];
    this.rng = mulberry32(seed);
    this.time = 0;
    this.onAdd = onAdd || ((v) => traffic.onAdd(v));
    this.onDrop = onDrop || ((v) => traffic.onRemove(v));
    this.replay = false;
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
    const e = { traffic: this.traffic, player: env.player || null, ...env };
    this.near.setPlayer(e.player);
    this.far.setPlayer(e.player);
    for (const ring of this.rings) ring.step(dt, this.time, this, e);
    this.takeExitCars();
  }

  /** Cars leaving a carriageway's exit road come onto its roundabout with their own speed. */
  takeExitCars() {
    const x = this.exit();
    if (!x) return;
    const tr = this.traffic;
    let lead = null;
    for (const v of tr.vehicles) {
      if (v.lane !== -1 || v.exit !== x || v.isObstacle) continue;
      const s = tr.dir * v.u;
      if (s > x.sTop + 4 || s < x.sTop - 40) continue;
      if (!lead || s > lead.s) lead = { v, s };
    }
    if (!lead) return;
    const ring = this.near;
    if (!ring.clear(ARM.EXIT, lead.v, this.time)) return;
    const i = tr.vehicles.indexOf(lead.v);
    if (i < 0) return;
    const car = lead.v;
    tr.vehicles.splice(i, 1); // (no onRemove: the car keeps its visual as it joins the ring)
    car.ramp = null;
    car.exitArm = ring.rollExit(ARM.EXIT, this.rng);
    ring.enter(ARM.EXIT, car, this.time);
  }

  /** Onto the on-ramp's own lane: from there the tight merge works as it always has. */
  rampOut(ring, car, env) {
    const r = this.ramp();
    if (!r) return false;
    const p = env.player;
    if (p && Math.abs(p.s - r.sTop) < CONFIG.rampSpawnHoldM) return false;
    const veh = this.traffic.insertAt(r.sTop, -1, car.type, car.variant, { v: Math.min(13, Math.max(6, car.v)) });
    if (!veh) return false;
    veh.ramp = r;
    this.onDrop(car);
    return true;
  }

  /** Over the bridge: the other ring's approach, from its own rim. */
  bridgeOut(ring, car) {
    const other = ring === this.near ? this.far : this.near;
    car.leg = 'arm';
    car.arm = other.arms[ARM.BRIDGE];
    car.d = other.arms[ARM.BRIDGE].len;
    car.v = Math.max(6, Math.min(car.v, 10));
    car.indicator = 0;
    other.inCars.push(car);
    return true;
  }

  /** Out along the local road, to its cut. */
  localOut(ring, car) {
    car.leg = 'out';
    car.arm = ring.arms[ARM.LOCAL];
    car.d = 0.4;
    car.v = Math.max(6, car.v);
    car.indicator = 0;
    ring.outCars.push(car);
    return true;
  }

  /** Drop everything this junction holds (it went out of the simulated range). */
  dispose() {
    for (const ring of this.rings) {
      for (const car of [...ring.cars, ...ring.inCars, ...ring.outCars]) this.onDrop(car);
      ring.cars.length = 0;
      ring.inCars.length = 0;
      ring.outCars.length = 0;
    }
  }
}
