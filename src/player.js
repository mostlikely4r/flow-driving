// The player's car: simple but honest highway physics.
// Longitudinal: power-limited drive, aero drag, rolling resistance, brakes,
// automatic gearbox (for sound). Lateral: the front wheels steer and pull, the
// rear ones follow (F-88), with speed-sensitive steering and optional
// curve-following assist.
import { CONFIG } from './config.js';
import { KMH, clamp, smooth01, wrapAngle } from './util.js';
import { laneLat, laneAt, lanesOccupied, guardrailLat, innerEdge, outerEdgeLine, nLanes, pavementEdge, inDitch } from './layout.js';
import { landH, landY } from './land.js';
import { leaderIn, gapBetween, idm } from './traffic.js';
import { junctionDriveAt } from './junctionDrive.js';
import { junctionsNear, mirrorS, railGaps } from './junctions.js';
import { innerLatAt, railLatAt } from './tunnel.js';
import { G, gradeOf } from './slope.js';

const MASS = 1480;
const POWER = 115e3; // W
const FMAX = 6200; // N
const CDA = 0.66;
const CRR = 0.011;
const BRAKE = 9.3; // m/s^2 at full pedal
const WHEELBASE = 3.2; // between the axles as they are drawn (carBody.js, the estate)
export const REAR_AXLE = 1.62; // m, how far the rear axle sits behind the car's middle
const GEARS = [3.6, 2.15, 1.45, 1.1, 0.88, 0.72];
const FINAL = 3.4;
const WHEEL_R = 0.32;
const REV_MAX = 6; // m/s backwards (about 22 km/h)
const ENGINE_BRAKE = 280; // N, off the throttle
const HOLD = 0.15; // the steepest road the car holds itself on, standing still (F-48)
const TRACK = 1.56; // m between the wheels across
// F-88: how the car turns
const MU = 9.3; // m/s², what the tyres hold on dry asphalt
const FRONT_LOAD = 0.6; // of the weight is on the front wheels, which also drive
const HANDS = 0.6; // rad/s at the front wheels: about 500° a second at the steering wheel
const SLIP_REAR = 0.005; // rad per m/s² of cornering: how far the rear tyres creep outward
const SLIP_FRONT = 0.0075; // the front ones a little more, so at speed you steer more for the same bend
const LEAN = 0.0075; // rad per m/s²: about 4° at 1 g
const ALIGNED = Math.cos(0.3); // nearer the road's direction than this, a touch is a swipe or a rear-end hit

/** Roughly what a vehicle weighs, from its size (kg). */
export function massOf(veh) {
  const L = veh.len;
  if (veh.type === 'bike') return 100;
  if (L > 14) return 24000; // articulated lorry
  if (L > 11) return 2900; // car and caravan
  if (L > 8) return 12000; // rigid truck
  if (L > 5.5) return 2400; // van
  return 1450;
}


/** F-72: how much of the slow steering counts at speed v: 1 at walking pace, exactly 0 from fromKmh up. */
export function slowShare(v) {
  const c = CONFIG.slowSteer;
  return 1 - smooth01((Math.abs(v) / KMH - c.fullKmh) / (c.fromKmh - c.fullKmh));
}

/** The keyboard's wheel (steerIn, -1..1) as a share of full lock: when slow a tap is smaller and the end steeper. */
export function keySteer(x, slow) {
  const a = Math.abs(x);
  const fast = x * a * 0.6 + x * 0.4;
  return fast + slow * (x * (0.25 + 0.75 * a * a) - fast);
}

/** F-89: the pedals that ask for acceleration `a` (m/s²) at speed v (the system's, as the car's own numbers give it). */
export function pedalsFor(a, v) {
  const vel = Math.max(Math.abs(v), 1);
  const fAvail = Math.min(FMAX, POWER / vel);
  const fRes = 0.5 * 1.2 * CDA * v * v + CRR * MASS * 9.81;
  if (a >= 0) return { throttle: clamp((MASS * a + fRes) / fAvail, 0, 1), brake: 0 };
  return { throttle: 0, brake: clamp(-a / BRAKE, 0, 1) };
}

/** Curvature (1/m, right-positive) for a share of full lock: the tyres' limit at speed, the wheels' lock below it. */
export function steerCurvature(steer, v, analog, grip = 1) {
  const c = CONFIG.slowSteer;
  const key = CONFIG.keyboardLatAccel;
  const latMax = (analog ? 6.0 : key + slowShare(v) * (Math.max(key, c.keyLatAccel) - key)) * grip;
  return (steer * latMax) / Math.max(Math.abs(v), Math.sqrt(latMax * c.radius)) ** 2;
}

/**
 * Box A against box B, as separating axes: (dx, dz) from B's middle to A's, each
 * box's unit direction, length and width. Null when they are apart, else how deep
 * and which way (from B to A) is the shortest way out. 5 cm of slack across.
 */
export function boxPush(dx, dz, ax, az, lenA, widA, bx, bz, lenB, widB) {
  if (Math.hypot(dx, dz) > (lenA + lenB) / 2 + 2) return null;
  const c = Math.abs(ax * bx + az * bz), s = Math.abs(ax * bz - az * bx);
  let pen = Infinity, nx = 0, nz = 0;
  for (const [ux, uz, ext] of [
    [bx, bz, (lenB + c * lenA + s * widA) / 2],
    [-bz, bx, (widB + c * widA + s * lenA) / 2 - 0.05],
    [ax, az, (lenA + c * lenB + s * widB) / 2],
    [-az, ax, (widA + c * widB + s * lenB) / 2 - 0.05],
  ]) {
    const d = dx * ux + dz * uz;
    const q = ext - Math.abs(d);
    if (q <= 0) return null;
    if (q >= pen) continue;
    pen = q;
    nx = d < 0 ? -ux : ux;
    nz = d < 0 ? -uz : uz;
  }
  return { pen, nx, nz };
}

/** Small bumps in grass and soil (m), the same field wherever you drive it. */
function bumps(s, lat) {
  return (
    0.028 * Math.sin(s * 1.9 + lat * 0.7) * Math.sin(lat * 2.3 - s * 0.45) +
    0.022 * Math.sin(s * 0.83 - lat * 1.3 + 1.7) +
    0.012 * Math.sin(s * 4.1 + lat * 3.7)
  );
}

/** Is the right-hand guardrail standing at s for a car driving in direction dir? */
function railAt(s, dir) {
  for (const j of junctionsNear(s - 1500, s + 1500)) {
    for (const [a, b] of railGaps(j)) {
      let lo = a, hi = b;
      if (dir < 0) {
        lo = mirrorS(j, b);
        hi = mirrorS(j, a);
      }
      if (s >= lo && s <= hi) return false;
    }
  }
  return true;
}

export class Player {
  constructor(road) {
    this.road = road;
    this.len = 4.8;
    this.width = 1.84;
    this.s = 0;
    this.lat = laneLat(Math.min(1, nLanes() - 1));
    // F-65: the direction you travel in. +1 our carriageway, −1 the other one
    // after the far on-ramp. `u` and `latLocal` are the travel frame's
    // coordinates (u = dir * s, latLocal = dir * lat), as a Traffic uses them.
    this.dir = 1;
    this.u = this.s;
    this.latLocal = this.lat;
    this.y = 0; // height of the surface under the car (a junction's embankment)
    this.drive = null; // the junction surface the car is on (null: the motorway)
    const p = road.toWorld(this.s, this.lat);
    this.x = p.x;
    this.z = p.z;
    this.yaw = p.h;
    this.v = 96 * KMH;
    this.vAlong = this.v;
    this.acc = 0;
    this.steerIn = 0; // -1..1 (right +)
    this.steerVis = 0;
    this.kappa = 0; // the curvature you are steering (1/m, right-positive)
    this.lock = 0; // rad, where your hands have the front wheels (right-positive, without the tyres' slip)
    this.wheelAngle = 0; // rad, where the front wheels point (left-positive, F-36): for the view only
    // F-88: the rear axle follows the front one, so the car's middle does not go where its nose points
    this.turn = 0; // the curvature the car has taken up (1/m, right-positive): a moment behind kappa at speed
    this.creep = 0; // rad, how far the rear tyres slip outward
    this.bend = 0; // rad, the same angle from the road's own bend, where the assist steers
    this.latAcc = 0; // m/s² to the right
    // F-72: the room the car takes across the road (half) and along it, wider when it stands across
    this.halfAcross = this.width / 2;
    this.alongLen = this.len;
    this.throttle = 0;
    this.brake = 0;
    this.cc = { on: false, set: 100, has: false, integ: 0, out: 0, accMode: false };
    this.ind = 0; // -1 left, +1 right
    this.indStartLane = 0;
    this.indT = 0;
    this.hazard = false;
    this.gear = 6;
    this.rpm = 2000;
    this.shiftT = 0;
    this.lane = laneAt(this.lat);
    this.lanesOcc = [this.lane];
    this.events = [];
    this.scrapeT = 0;
    // Sim clock (s), not wall time: a headless run is much faster than real
    // time, so a wall-clock crash gate would swallow most contacts.
    this.clock = 0;
    this.lastHit = -Infinity;
    this.flashT = 0;
    this.highBeam = false;
    this.lightsOn = false;
    // Reverse gear (human driver only: ctl.reverse). Hold the brake at a stop
    // to select R; the brake pedal then drives you backwards and the throttle
    // brakes. Hold the throttle at a stop to go back to D.
    this.reversing = false;
    this.revHold = 0;
    // After a knock: a sideways slide (m/s, + = to the car's right) and a yaw
    // rate (rad/s) that the tyres scrub off. Zero in normal driving.
    this.vLat = 0;
    this.spin = 0;
    // What is under the wheels: 'asphalt', 'grass' or 'water' (last step's),
    // and the ground's slope along and across the car there.
    this.surface = 'asphalt';
    this.grade = 0;
    this.cross = 0;
    // Body motion on its springs, for the view only (nothing in the sim reads it)
    // (dive and sway: the part of pitch and roll that is the body moving over its wheels, not the ground)
    this.body = { pitch: 0, roll: 0, heave: 0, vp: 0, vr: 0, vh: 0, dive: 0, sway: 0, vd: 0, vs: 0 };
    this.roadH = this.yaw;
    this.headingErr = 0;
    this.noInputT = 0;
    // F-89: the guideway's slope and bank, on top of the body's own springs (zero off the track)
    this.track = { pitch: 0, roll: 0 };
    this.leader = null;
    this.leaderGap = Infinity;
    // F-30: called after each step's projection with the s before it (session.js
    // sets it when the route has splits: the nose is where you choose)
    this.onRoute = null;
    // F-31: on an N-road, its net (src/nroad.js) says what is under the car; and
    // the cars you can hit that are not in your own lane's traffic (oncoming, on a ring)
    this.net = null;
    this.bodies = null;
    // F-70: `onHit(what)` asks whether a contact is a crash (crash.js); true: the crash has the car now, from
    // where it was at the start of this step (`was`). `wrecks`: what already lies on the road, as boxes.
    this.onHit = null;
    this.wrecks = null;
    this.was = { x: 0, z: 0, yaw: 0, v: 0, vLat: 0, spin: 0, s: 0, lat: 0 };
    this.wallSlack = 0; // handed back while leaning on a bent rail: how far past its line you may still be
    this.engineOff = false;
    // proxy seen by the traffic simulation
    this.proxy = { isPlayer: true, u: 0, len: this.len, v: this.v, v0: this.v, T: 1.2, s0: 2, a: 1.5, b: 2.0, lanesOcc: [1], signalLane: -1, lane: 1 };
  }

  emit(type, data) {
    this.events.push({ type, ...data });
  }

  /** Put the car in the centre of a lane at a speed with cruise engaged (scenarios). */
  placeInLane(lane, kmh) {
    this.latLocal = laneLat(lane);
    this.lat = this.dir * this.latLocal;
    const p = this.road.toWorld(this.s, this.lat);
    this.x = p.x;
    this.z = p.z;
    this.yaw = this.roadH = p.h;
    this.headingErr = 0;
    this.v = this.vAlong = kmh * KMH;
    this.acc = 0;
    this.steerIn = this.steerVis = 0;
    this.straighten();
    this.ind = 0;
    this.lane = lane;
    this.lanesOcc = [lane];
    this.cc.on = this.cc.has = true;
    this.cc.set = Math.round(kmh);
    this.cc.integ = this.cc.out = 0;
  }

  // ---------------- controls ----------------
  toggleCruise() {
    if (this.cc.on) {
      this.cc.on = false;
      this.emit('cc', { on: false });
    } else {
      const kmh = Math.round(this.vAlong / KMH);
      if (kmh < 30) {
        this.emit('msg', { text: 'Cruise control needs at least 30 km/h' });
        return;
      }
      this.cc.set = kmh;
      this.cc.on = true;
      this.cc.has = true;
      this.cc.integ = 0;
      this.emit('cc', { on: true, set: this.cc.set });
    }
  }
  resumeCruise() {
    if (!this.cc.has) return this.toggleCruise();
    if (this.vAlong < 30 * KMH) return;
    this.cc.on = true;
    this.cc.integ = 0;
    this.emit('cc', { on: true, set: this.cc.set, resume: true });
  }
  adjustCruise(delta) {
    if (!this.cc.on) {
      if (!this.cc.has) {
        this.toggleCruise();
        return;
      }
      this.cc.on = true;
      this.cc.set = Math.round(this.vAlong / KMH);
      this.cc.integ = 0;
    }
    this.cc.set = clamp(this.cc.set + delta, 30, 200);
    this.emit('cc', { on: true, set: this.cc.set, adjust: delta });
  }
  indicator(dir) {
    if (this.ind === dir) this.ind = 0;
    else {
      this.ind = dir;
      this.indStartLane = this.lane; // (laneAt(this.lat) as of the last step, split lanes included)
      this.indT = 0;
    }
    this.emit('indicator', { dir: this.ind });
  }

  get speedKmh() {
    return this.vAlong / KMH;
  }

  // ---------------- update ----------------
  /** What your hands do with the wheel: returns it (-1..1, right +), and sets the curvature you ask for. */
  steering(dt, ctl) {
    let steer;
    const slow = slowShare(this.v);
    if (ctl.analog) {
      const a = ctl.steer;
      steer = Math.sign(a) * Math.pow(Math.abs(a), 1.7);
      this.steerIn = steer;
    } else {
      const target = ctl.steer;
      const rate = CONFIG.keyboardSteerRate;
      if (target !== 0) {
        const r = Math.sign(target) !== Math.sign(this.steerIn) && this.steerIn !== 0 ? rate * 2.5 : rate;
        this.steerIn += clamp(target - this.steerIn, -r * dt, r * dt);
      } else {
        const back = 4 + slow * (CONFIG.slowSteer.keyReturnRate - 4);
        this.steerIn += clamp(-this.steerIn, -back * dt, back * dt);
      }
      steer = keySteer(this.steerIn, slow);
    }
    let k = steerCurvature(steer, this.v, ctl.analog, this.grip); // right-positive
    const most = this.cornering() / Math.max(this.v * this.v, 1);
    if (Math.abs(k) > most) k = Math.sign(k) * most;
    // the wheels go no faster than hands can turn them
    const want = Math.atan(WHEELBASE * k), d = HANDS * dt;
    if (Math.abs(want - this.lock) <= d) this.lock = want;
    else {
      this.lock += Math.sign(want - this.lock) * d;
      k = Math.tan(this.lock) / WHEELBASE;
    }
    this.kappa = k;
    return steer;
  }
  /** F-88: the cornering (m/s²) the front tyres have left: they also pull the car, and do most of the braking. */
  cornering() {
    const mu = MU * this.grip;
    const pull = this.reversing ? 0 : (this.throttle * Math.min(FMAX, POWER / Math.max(Math.abs(this.v), 1))) / (MASS * FRONT_LOAD);
    const used = Math.min(0.92, Math.max(pull, this.brake * BRAKE) / mu);
    return mu * Math.sqrt(1 - used * used);
  }
  /** F-88: the angle between where the nose points and where the car's middle goes (right-positive). */
  get drift() {
    return this.turn * REAR_AXLE - this.creep + this.bend;
  }
  /** How fast the middle goes sideways (m/s, right-positive): in a turn, and after a knock. */
  get slide() {
    return this.v * this.drift + this.vLat;
  }
  /** Wheels straight, going where the nose points (put somewhere new). */
  straighten() {
    this.lock = this.kappa = this.turn = this.creep = this.bend = this.latAcc = 0;
  }
  /** F-70: yours again after a crash, going sideways at `side` and turning at `w` (rad/s). */
  regain(v, side, w) {
    this.v = v;
    this.turn = this.kappa;
    this.creep = this.bend = 0;
    this.vLat = side - v * this.drift;
    this.spin = clamp(w + v * this.turn, -2.2, 2.2);
    if (Math.abs(v) < 0.3) this.v = this.vLat = this.spin = 0;
  }
  /** Off the asphalt the tyres hold far less: the car runs wide. */
  get grip() {
    return this.surface === 'asphalt' ? 1 : this.surface === 'water' ? 0.35 : 0.55;
  }

  update(dt, ctl, traffic) {
    this.clock += dt;
    if (this.onHit) {
      const w = this.was;
      w.x = this.x; w.z = this.z; w.yaw = this.yaw; w.v = this.v; w.vLat = this.slide; w.spin = this.spin; w.s = this.s; w.lat = this.lat;
    }
    const road = this.road;
    let dir = this.dir; // (the far ramp's foot may flip it below)
    // ---- steering
    const steer = this.steering(dt, ctl);
    const v = Math.max(this.v, 0);
    const grip = this.grip;

    const rp = road.project(this.x, this.z, this.s);
    this.roadH = rp.h;
    // (signed: backing up, the same wheel turns the car the other way)
    // F-65: driving the other way, the road's curvature is seen reversed
    const roadK = CONFIG.steeringAssist >= 1 && this.v >= 0 ? rp.k * dir : 0;
    // F-88: the car takes up a turn a moment after the wheels, longer at speed
    const v2 = this.v * this.v;
    const take = 1 - Math.exp(-dt / (0.02 + 0.0035 * Math.abs(this.v)));
    this.turn += (this.kappa - this.turn) * take;
    if (Math.abs(this.turn) < 1e-7) this.turn = 0;
    this.creep += (SLIP_REAR * v2 * this.turn - this.creep) * take;
    if (Math.abs(this.creep) < 1e-7) this.creep = 0;
    let yawRate = -this.v * this.turn + v * roadK;
    // In the road's own bend the assist keeps the car's middle on its line, so there the nose turns
    // to make room for the rear axle: outward when slow, inward at speed.
    const bend = (-roadK * (REAR_AXLE - SLIP_REAR * v2) - this.bend) * (1 - Math.exp((-v * dt) / 4));
    this.bend += bend;
    this.yaw += bend;
    this.latAcc = v2 * (this.turn - roadK);
    this.wheelAngle = Math.atan(WHEELBASE * (roadK - this.kappa)) - (SLIP_FRONT - SLIP_REAR) * this.latAcc;
    const err = wrapAngle(this.yaw - rp.h - (dir < 0 ? Math.PI : 0));
    this.headingErr = err;
    if (Math.abs(steer) < 0.02) this.noInputT += dt;
    else this.noInputT = 0;
    if (CONFIG.steeringAssist >= 2 && !(this.net && this.drive && this.drive.ring) && this.noInputT > 0.15 && Math.abs(err) < 0.12 && v > 5) {
      yawRate += -(err - this.drift) * 1.5; // (the way it goes, not its nose)
    }
    this.yaw += yawRate * dt;
    this.steerVis = steer;
    // a knock's spin and slide, scrubbed off by the tyres
    if (this.spin !== 0 || this.vLat !== 0) {
      this.yaw += this.spin * dt;
      this.spin *= Math.exp(-2.6 * grip * dt);
      if (Math.abs(this.spin) < 0.002) this.spin = 0;
      const scrub = 7.5 * grip * dt;
      this.vLat = Math.abs(this.vLat) <= scrub ? 0 : this.vLat - Math.sign(this.vLat) * scrub;
    }

    // ---- longitudinal
    let thr = ctl.throttle;
    let brk = ctl.brake;
    if (ctl.reverse) this.selectGear(dt, thr, brk);
    else if (this.reversing) this.reversing = false;
    if (brk > 0.04 && this.cc.on && !this.reversing) {
      this.cc.on = false;
      this.emit('cc', { on: false, braked: true });
    }
    const vel = Math.max(v, 1);
    const fAvail = Math.min(FMAX, POWER / vel);
    const fRes = 0.5 * 1.2 * CDA * v * v + CRR * MASS * 9.81;
    // leader in our lane (for ACC and stats)
    this.findLeader(traffic);
    // the slope under the car (from last step's place): the ground's off the road, a road's own on it (F-48)
    const off = this.surface !== 'asphalt';
    const slope = this.grade * G;
    const hill = off ? 0 : slope;
    if (this.cc.on) {
      const target = this.cc.set * KMH;
      const e = target - v;
      this.cc.integ = clamp(this.cc.integ + e * dt, -6, 6);
      let aDes = clamp(0.55 * e + 0.06 * this.cc.integ, -0.8, 0.9);
      if (CONFIG.adaptiveCruise && this.leader) {
        const me = { u: 0, len: 0, v, v0: target, a: 1.2, b: 2.0, s0: 4, T: CONFIG.accTimeGap };
        const aAcc = idm(me, { u: this.leaderGap + this.leader.len * 0.5, len: this.leader.len, v: this.leader.v, acc: this.leader.acc }, 1);
        if (aAcc < aDes) {
          aDes = Math.max(aAcc, -3.5);
          this.cc.integ = Math.min(this.cc.integ, 0);
        }
      }
      const ccThr = clamp((MASS * aDes + fRes + MASS * hill) / fAvail, 0, 1);
      this.cc.out += clamp(ccThr - this.cc.out, -1.2 * dt, 0.6 * dt);
      thr = Math.max(thr, this.cc.out);
      if (CONFIG.adaptiveCruise && aDes < -0.6) brk = Math.max(brk, (-aDes - 0.4 - Math.min(hill, 0)) / BRAKE);
      // (down a slope the cruise brakes, for what the engine and the air don't hold back)
      const push = -(MASS * (aDes + hill) + fRes + ENGINE_BRAKE);
      if (hill < 0 && push > 0) brk = Math.max(brk, Math.min(push / MASS, -hill) / BRAKE);
    } else {
      this.cc.out = 0;
    }
    // the ground: grass and water drag, hills push (from last step's surface)
    const drag = this.surface === 'water' ? 1.6 + 0.3 * Math.abs(this.v) : off ? 0.9 + 0.1 * Math.abs(this.v) : 0;
    // standing on a road's slope with no pedal down, the car holds itself
    const holds = !off && Math.abs(this.v) < 0.1 && Math.abs(this.grade) <= HOLD;
    if (this.reversing) {
      // the pedals swap: brake drives you back, throttle brakes
      const pRev = brk, pBrk = thr;
      this.throttle = pRev;
      this.brake = pBrk;
      const vb = Math.max(0, -this.v);
      const fRev = vb < REV_MAX ? Math.min(3800, 40e3 / Math.max(vb, 1)) : 0;
      const fResB = 0.5 * 1.2 * CDA * vb * vb + CRR * MASS * G + (pRev < 0.02 ? ENGINE_BRAKE : 0);
      // (aB is the acceleration backwards; a slope that climbs ahead helps it)
      const aB = Math.min((pRev * fRev - fResB) / MASS, off ? 3 : 3.5) - pBrk * BRAKE - drag + slope;
      const held = holds && slope > 0 && pRev < 0.02;
      this.v = held ? 0 : -Math.max(0, vb + aB * dt);
      this.acc = held ? 0 : -aB;
    } else {
      this.throttle = thr;
      this.brake = brk;
      const fEngineBrake = thr < 0.02 ? ENGINE_BRAKE : 0;
      let a = (thr * fAvail - fRes - fEngineBrake) / MASS - brk * BRAKE;
      a = Math.min(a, off ? 3.2 : 4.2);
      if (off) a -= drag + slope;
      else a -= slope;
      const held = holds && slope < 0 && thr < 0.02;
      if (held) a = 0;
      this.v = held ? 0 : Math.max(0, this.v + a * dt);
      this.acc = a;
    }

    // ---- integrate position
    const slide = this.slide;
    this.x += Math.sin(this.yaw) * this.v * dt - Math.cos(this.yaw) * slide * dt;
    this.z += Math.cos(this.yaw) * this.v * dt + Math.sin(this.yaw) * slide * dt;
    let pp = road.project(this.x, this.z, this.s);
    const sPrev = this.s;
    this.s = pp.s;
    this.lat = pp.lat;
    // F-30: crossing a gore nose picks the road (and may re-measure lat from the branch)
    const rt = this.onRoute && dir > 0 ? this.onRoute(this, sPrev) : null;
    if (rt) {
      if (rt.crash) return; // (F-70: into the cushion at the nose)
      pp = road.project(this.x, this.z, this.s);
      if (rt.traffic) traffic = rt.traffic; // (on the branch, the cars around you are the branch's)
    }
    this.s = pp.s;
    this.lat = pp.lat;
    this.u = dir * this.s;
    this.latLocal = dir * this.lat;
    // F-65: off the motorway the road's own direction means little (a roundabout,
    // the crossing road): the HUD shows the speed the car is actually doing.
    const turned = wrapAngle(this.yaw - pp.h - (dir < 0 ? Math.PI : 0));
    this.vAlong = this.drive ? this.v : this.v * Math.cos(turned);
    // F-72: standing across the road you fill more of it (nothing changes at the
    // angles of an ordinary lane change)
    const cs = Math.abs(Math.cos(turned)), sn = Math.abs(Math.sin(turned));
    const across = smooth01((sn - 0.1) / 0.25);
    this.halfAcross = this.width / 2 + across * ((cs * this.width + sn * this.len) / 2 - this.width / 2);
    this.alongLen = this.len + across * (cs * this.len + sn * this.width - this.len);

    // ---- barriers, and the junction's own surfaces (F-65)
    const hw = this.width / 2;
    const salt = road.edgeAt ? road.edgeAt(this.s).salt : 0; // F-68: the land is this road's
    this.drive = this.net ? this.net.surface(this) : junctionDriveAt(this.s, this.lat, hw, this.y, salt);
    let clamped = false, parapet = false;
    let wallLat = 0; // the wall is on the +lat (+1) or the −lat (−1) side
    let surface = 'asphalt';
    let groundAt = null; // the ground's height a distance across the road from the car
    if (this.drive) {
      const d = this.drive;
      // a corridor: a raised ribbon's own rail, the bridge parapets, the arm's end
      if (d.latLo != null && this.lat < d.latLo) {
        this.lat = d.latLo;
        clamped = true;
        wallLat = -1;
      } else if (d.latHi != null && this.lat > d.latHi) {
        this.lat = d.latHi;
        clamped = true;
        wallLat = 1;
      }
      const dsb = d.junction ? this.s - d.junction.sBridge : 0;
      if (d.dLo != null && dsb < d.dLo) {
        this.s = d.junction.sBridge + d.dLo;
        parapet = true;
        clamped = true;
      } else if (d.dHi != null && dsb > d.dHi) {
        this.s = d.junction.sBridge + d.dHi;
        parapet = true;
        clamped = true;
      }
      this.y = d.y;
      // grass, an apron or the island: the car drags and slows (in the next longitudinal step)
      if (d.kind === 'grass' || d.kind === 'island') surface = 'grass';
      else if (d.kind === 'water') surface = 'water';
      // out in the polder the verge and its ditch run on: their slope pushes
      // (an embankment's own side is left out: it is short, and steep only near the top)
      if (d.nroad) {
        if (d.ground) groundAt = (dl) => d.ground(dl * this.dir);
      } else if (surface !== 'asphalt' && Math.abs(d.y - landY(this.s, this.lat, salt)) < 0.05) {
        groundAt = (dl) => landY(this.s, this.lat + dl * this.dir, salt);
      }
      // the foot of the far on-ramp: you are on the other carriageway now
      if (d.flip && this.dir > 0) this.dir = -1;
      this.drive = d;
    } else {
      // (F-30: a split's rails move with its lanes and converge at its nose;
      // driving the other way, the split's rails are not yours)
      const bar = dir > 0 && road.barriersAt ? road.barriersAt(this.s) : null;
      // (F-48: towards a tunnel both move in to the tube's walls, whichever way you drive)
      let minLat = (bar ? bar.lo : innerLatAt(this.s, 0.32)) + hw;
      let maxLat = (bar ? bar.hi : railLatAt(this.s, guardrailLat(), outerEdgeLine()) - 0.12) - hw;
      if (this.wallSlack) {
        this.wallSlack = Math.min(this.wallSlack, Math.max(0, this.latLocal - maxLat, minLat - this.latLocal));
        minLat -= this.wallSlack;
        maxLat += this.wallSlack;
      }
      // F-65: with the junctions drivable you can leave the motorway on the
      // outer side, but only where the guardrail stops (where a ramp or an exit
      // road leaves): the rail you can see is a rail you hit. The median
      // barrier always holds.
      const offRoad = CONFIG.junctionDrive && this.latLocal > maxLat && !bar && !railAt(this.s, dir);
      if (this.onHit) {
        // F-70: a corner at the barrier or the rail, hard enough to be a crash
        const ext = cs * hw + (sn * this.len) / 2 - hw;
        if (this.latLocal - ext < minLat ? this.onHit({ wall: 'barrier' }) : !offRoad && this.latLocal + ext > maxLat && this.onHit({ wall: 'rail' })) return;
      }
      if (this.latLocal < minLat) {
        this.latLocal = minLat;
        this.lat = this.dir * this.latLocal;
        clamped = true;
        wallLat = -this.dir;
      } else if (!offRoad && this.latLocal > maxLat) {
        this.latLocal = maxLat;
        this.lat = this.dir * this.latLocal;
        clamped = true;
        wallLat = this.dir;
      }
      // the verge slopes down to the ditch and up again to the field
      // (F-30: in a split zone the pavement goes out with the rail: the split's
      // lanes are asphalt, not verge)
      const wideE = bar ? Math.max(0, bar.hi + 0.12 - guardrailLat()) : 0;
      const dE = this.latLocal - pavementEdge() - wideE;
      const side = this.lat < 0 ? -1 : 1;
      this.y = landH(this.s, side, dE, salt);
      if (dE > 0.3) {
        surface = inDitch(dE) ? 'water' : 'grass';
        groundAt = (dl) => landH(this.s, side, dE + dl, salt);
      }
    }
    // the grade under the car along its heading, and across it
    const errNow = wrapAngle(this.yaw - pp.h - (this.dir < 0 ? Math.PI : 0));
    if (groundAt) {
      const k = -Math.sin(errNow) * (WHEELBASE / 2); // how far across the road the front axle sits from the middle
      this.grade = (groundAt(k) - groundAt(-k)) / WHEELBASE;
      const c = Math.cos(errNow) * (TRACK / 2);
      this.cross = (groundAt(c) - groundAt(-c)) / TRACK;
    } else {
      this.grade = 0;
      this.cross = 0;
    }
    // a road that climbs (F-48): along the way you point, and across it when you stand askew
    const g = gradeOf(this.road, this.s) * this.dir, land = this.drive && this.drive.land;
    if (land) {
      // (beside a road of the high land: the land itself, both ways)
      this.grade = (land(WHEELBASE / 2, 0) - land(-WHEELBASE / 2, 0)) / WHEELBASE;
      this.cross = (land(0, TRACK / 2) - land(0, -TRACK / 2)) / TRACK;
    } else if (g) {
      this.grade += g * Math.cos(errNow);
      this.cross += g * Math.sin(errNow);
    }
    this.surface = surface;
    if (clamped) {
      const p = road.sample(this.s);
      this.x = p.x + p.nx * this.lat;
      this.z = p.z + p.nz * this.lat;
      if (this.drive) {
        // a junction's corridors curve, so their walls do not lie along s or
        // lat: no impact there, the car scrapes and is turned along the road
        this.v *= 1 - 0.9 * dt;
        // (the bridge's parapets run across the motorway: along those, the way you were going)
        const off = parapet ? wrapAngle(errNow - (errNow < 0 ? -1 : 1) * (Math.PI / 2)) : errNow;
        this.yaw -= off * Math.min(1, 6 * dt);
        this.scrapeT = 0.15;
        if (this.clock - this.lastHit > 0.7) {
          this.emit('scrape', {});
          this.lastHit = this.clock;
        }
      } else {
        // the motorway's rails run along the road: the wall's normal, from
        // the road into the wall
        this.hitWall(p.nx * wallLat, p.nz * wallLat, errNow, dt);
      }
    }
    this.scrapeT = Math.max(0, this.scrapeT - dt);
    dir = this.dir;
    this.u = dir * this.s;
    this.latLocal = dir * this.lat;

    // ---- collisions with traffic in our direction
    if (this.collide(traffic)) return;
    if (this.bodies) this.collideBodies(this.bodies(this));
    if (this.wrecks && this.collideBodies(this.wrecks(this))) return;
    this.settle(dt, thr, turned, across, err);
  }

  /** The end of a step: which lanes you are in, the indicator, the gears, the springs, and what the traffic sees. */
  settle(dt, thr, turned, across, err) {
    const { road, dir } = this;
    // ---- lanes (F-30: inside a split zone the lanes −1, −2 on the right are lanes too)
    const lo = road.layoutAt && dir > 0 ? road.layoutAt(this.s).lo : 0;
    // (step 2: near the nose the split lanes have drawn away with the branch; read
    // them where they are, so your lane is the lane the cars there see you in)
    const wd = lo < 0 && road.wedgeAt ? road.wedgeAt(this.s) : 0;
    const latL = wd > 0 && this.latLocal > innerEdge() + nLanes() * CONFIG.laneWidth + wd / 2 ? this.latLocal - wd : this.latLocal;
    this.laneLo = lo;
    this.wedge = wd;
    this.lane = laneAt(latL, nLanes(), lo);
    this.lanesOcc = lanesOccupied(latL, this.halfAcross, 0.3, nLanes(), lo);
    if (this.lanesOcc.length === 0 && this.lane >= 0) this.lanesOcc = [this.lane];
    if (this.overhead) this.lanesOcc = []; // (on the bridge you are in nobody's lane)
    if (this.net && this.drive) {
      this.lane = this.drive.lane; // (F-31: one lane each way)
      this.lanesOcc = this.drive.occ;
    }

    // ---- indicators: auto cancel after completing a lane change
    if (this.ind !== 0) {
      this.indT += dt;
      const cur = this.lane;
      if (cur !== this.indStartLane && cur >= lo && Math.abs(latL - laneLat(cur)) < 0.55 && Math.abs(err) < 0.03) {
        this.ind = 0;
        this.emit('indicator', { dir: 0, auto: true });
      }
    }
    this.flashT = Math.max(0, this.flashT - dt);

    // ---- gearbox (for engine sound)
    this.shiftT = Math.max(0, this.shiftT - dt);
    const wheelRpm = (Math.abs(this.v) / (2 * Math.PI * WHEEL_R)) * 60;
    const rpmIn = (g) => wheelRpm * GEARS[g - 1] * FINAL;
    const up = 1900 + thr * 3300;
    const down = 1050 + thr * 1700;
    if (this.shiftT <= 0) {
      if (this.gear < 6 && rpmIn(this.gear) > up) {
        this.gear++;
        this.shiftT = 0.6;
      } else if (this.gear > 1 && rpmIn(this.gear) < down) {
        this.gear--;
        this.shiftT = 0.6;
      }
    }
    this.rpm = Math.max(800, rpmIn(this.gear));
    if (!this.onHit || !this.sliding) this.updateBody(dt); // (F-70: a crash has springs of its own)

    // ---- proxy for the traffic model
    const px = this.proxy;
    px.u = this.u;
    // (on an N-road vAlong is the HUD's; turning across it you are barely moving along it)
    px.v = Math.max(0, this.net && this.drive && !this.drive.ring ? this.v * Math.cos(turned) : this.vAlong);
    px.len = this.alongLen;
    px.onStrip = this.lane === -1 || (!this.net && across > 0 && latL + this.halfAcross > outerEdgeLine() + 0.3);
    // (up an exit road, or down an on-ramp before its strip: the cars behind you there must see you)
    px.onArm = !this.net && !!this.drive && (this.drive.ribbon === 'ramp' || this.drive.ribbon === 'exit');
    px.v0 = Math.max(px.v, this.cc.on ? this.cc.set * KMH : px.v) + 0.5;
    px.lanesOcc = this.lanesOcc;
    px.lane = this.lane;
    px.width = this.width;
    let sig = -1;
    if (this.ind !== 0 && this.lane >= 0) {
      sig = this.lane + (this.ind < 0 ? 1 : -1);
      if (sig < 0 || sig >= nLanes()) sig = -1;
    }
    px.signalLane = sig;
  }

  /** Gear selector at a standstill: hold the brake for R, the throttle for D. */
  selectGear(dt, thr, brk) {
    const stopped = Math.abs(this.v) < 0.35;
    const want = !this.reversing ? brk > 0.3 && thr < 0.05 && !this.cc.on : thr > 0.3 && brk < 0.05;
    if (stopped && want) {
      this.revHold += dt;
      if (this.revHold > (this.reversing ? 0.25 : 0.5)) {
        this.reversing = !this.reversing;
        this.revHold = 0;
        this.v = 0;
        this.emit('gear', { reverse: this.reversing });
      }
    } else this.revHold = 0;
  }

  /**
   * Into a barrier whose normal (from the road into the wall) is (wx, wz). The
   * speed into it bounces back a little (e = 0.25), the contact's friction eats
   * some of the speed along it, and the corner that hit swings the nose away. A
   * glancing touch is a scrape; a real impact is a crash.
   */
  hitWall(wx, wz, err, dt) {
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const slide = this.slide;
    let vx = sy * this.v - cy * slide;
    let vz = cy * this.v + sy * slide;
    const vn = vx * wx + vz * wz; // speed into the wall
    if (vn > 0.05) {
      const e = 0.25, mu = 0.35;
      let tx = vx - vn * wx, tz = vz - vn * wz;
      const vt = Math.hypot(tx, tz);
      if (vt > 1e-6) {
        tx /= vt;
        tz /= vt;
      }
      const vt2 = Math.max(0, vt - mu * (1 + e) * vn);
      vx = tx * vt2 - wx * e * vn;
      vz = tz * vt2 - wz * e * vn;
      // back into the car's frame: forward speed and sideways slide
      this.v = vx * sy + vz * cy;
      if (!this.reversing) this.v = Math.max(0, this.v);
      this.vLat = -vx * cy + vz * sy - this.v * this.drift;
      // the corner that hit swings the nose away from the wall: a wall on the
      // car's right turns it left (yaw up), going forwards
      const onRight = wx * -cy + wz * sy;
      this.spin = clamp(this.spin + Math.sign(onRight) * 0.09 * vn * (this.v < 0 ? -1 : 1), -2.2, 2.2);
    }
    // in steady contact the rail scrubs speed and turns you along it
    this.v *= 1 - 0.6 * dt;
    this.yaw -= err * Math.min(1, 3 * dt);
    this.scrapeT = 0.15;
    if (this.clock - this.lastHit > 0.7) {
      this.lastHit = this.clock;
      if (vn > 2.5) this.emit('crash', { strength: Math.min(3, vn / 4) });
      else this.emit('scrape', {});
    }
  }

  /** The body on its springs: pitch, roll and heave toward what the ground and the pedals ask. */
  updateBody(dt) {
    const b = this.body;
    const off = this.surface !== 'asphalt';
    // the pedals pitch it, a turn leans it outward (F-88; +roll lifts the left side), a knock rocks it
    const dive = clamp(-this.acc * 0.004, -0.012, 0.018);
    const sway = clamp(-this.latAcc * LEAN, -0.06, 0.06) + clamp(this.vLat * 0.02, -0.05, 0.05);
    let tp = dive, tr = sway, th = 0;
    if (off) {
      // the slope of the ground under the car, and the bumps in it
      const s = this.s, l = this.lat, d = this.dir;
      const front = bumps(s + (WHEELBASE / 2) * d, l), rear = bumps(s - (WHEELBASE / 2) * d, l);
      const left = bumps(s, l - (TRACK / 2) * d), right = bumps(s, l + (TRACK / 2) * d);
      tp += -Math.atan(this.grade) + (rear - front) / WHEELBASE;
      // (+roll lifts the left side, model +x: ground lower on the right rolls it that way)
      tr += -Math.atan(this.cross) - (right - left) / TRACK;
      th = (front + rear + left + right) / 4;
    } else if (this.grade || this.cross) {
      tp -= Math.atan(this.grade);
      tr -= Math.atan(this.cross);
    }
    const k = off ? 220 : 140, c = off ? 13 : 16;
    const n = Math.max(1, Math.ceil(dt / 0.01));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      b.vp += (k * (tp - b.pitch) - c * b.vp) * h;
      b.vr += (k * (tr - b.roll) - c * b.vr) * h;
      b.vh += (k * (th - b.heave) - c * b.vh) * h;
      b.vd += (k * (dive - b.dive) - c * b.vd) * h;
      b.vs += (k * (sway - b.sway) - c * b.vs) * h;
      b.dive += b.vd * h;
      b.sway += b.vs * h;
      b.pitch += b.vp * h;
      b.roll += b.vr * h;
      b.heave += b.vh * h;
    }
  }

  findLeader(traffic) {
    this.leader = null;
    this.leaderGap = Infinity;
    if (!traffic.lanes.length) return;
    for (const li of this.lanesOcc) {
      const list = traffic.lanes[li];
      if (!list) continue;
      const ld = leaderIn(list, this.proxy);
      if (ld) {
        const g = gapBetween(ld, this.proxy);
        if (g < this.leaderGap) {
          this.leaderGap = g;
          this.leader = ld;
        }
      }
    }
  }

  /**
   * F-31: cars at any angle, as boxes in the world (nroad.js): oncoming traffic
   * and the cars on a roundabout. Pushed apart along the shallower side, with
   * the speeds along that line shared by weight.
   */
  collideBodies(list) {
    for (const o of list) {
      const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw);
      const hit = boxPush(this.x - o.x, this.z - o.z, Math.sin(this.yaw), Math.cos(this.yaw), this.len, this.width, fx, fz, o.len, o.width);
      if (!hit) continue;
      if (o.crash && this.onHit && this.onHit({ car: o.crash })) return true;
      this.x += hit.nx * hit.pen;
      this.z += hit.nz * hit.pen;
      this.knock(o.car, massOf(o.car), hit.nx, hit.nz, fx, fz);
    }
    return false;
  }

  /** F-70: your hands and feet while your car slides (crash.js moves it). */
  hands(dt, ctl) {
    this.steerVis = this.steering(dt, ctl);
    return { kappa: this.kappa, thr: ctl.throttle, brk: ctl.brake };
  }

  /**
   * F-70: the crash has the car. `at`: where it is in the world and along the road, how fast it goes along its
   * own nose and sideways, and the pedals. Everything the rest of the game reads from the car follows here.
   */
  carried(dt, at) {
    const { road } = this;
    this.clock += dt;
    this.x = at.x;
    this.z = at.z;
    this.yaw = at.yaw;
    let s = at.s, lat = at.lat;
    if (at.other) ({ s, lat } = road.project(at.x, at.z, at.s)); // (past a split's nose, on the branch)
    this.s = this.u = s;
    this.lat = this.latLocal = lat;
    this.roadH = road.sample(s).h;
    this.v = at.v;
    this.turn = this.kappa;
    this.creep = this.bend = this.spin = this.latAcc = 0;
    this.vLat = at.vLat - at.v * this.drift; // (so that `slide` is what the crash says)
    this.acc = at.acc;
    this.throttle = at.thr;
    this.brake = at.brk;
    this.wheelAngle = at.steer;
    const turned = (this.headingErr = wrapAngle(this.yaw - this.roadH));
    this.vAlong = at.v * Math.cos(turned) + at.vLat * Math.sin(turned);
    const cs = Math.abs(Math.cos(turned)), sn = Math.abs(Math.sin(turned)), across = smooth01((sn - 0.1) / 0.25);
    this.halfAcross = this.width / 2 + across * ((cs * this.width + sn * this.len) / 2 - this.width / 2);
    this.alongLen = this.len + across * (cs * this.len + sn * this.width - this.len);
    const bar = road.barriersAt ? road.barriersAt(s) : null;
    const dE = lat - pavementEdge() - (bar ? Math.max(0, bar.hi + 0.12 - guardrailLat()) : 0);
    this.y = landH(s, 1, dE, road.edgeAt ? road.edgeAt(s).salt : 0);
    this.surface = dE > 0.3 ? (inDitch(dE) ? 'water' : 'grass') : 'asphalt';
    this.grade = this.cross = 0;
    this.scrapeT = 0;
    this.leader = null;
    this.leaderGap = Infinity;
    this.track = { pitch: 0, roll: 0 };
    this.settle(dt, at.thr, turned, across, turned);
  }

  /**
   * F-89: the guideway carries the car. `at`: where it is on the track and along it — {road, x, z, yaw, y, s, v,
   * acc, thr, slope, bank}. As `carried`, but the track's own line, no barriers and no land under it.
   */
  riding(dt, at) {
    const road = (this.road = at.road);
    this.clock += dt;
    this.x = at.x;
    this.z = at.z;
    this.yaw = at.yaw;
    this.s = this.u = at.s;
    this.lat = this.latLocal = 0;
    this.roadH = road.sample(at.s).h;
    this.v = at.v;
    this.turn = this.kappa = this.creep = this.bend = this.spin = this.latAcc = 0;
    this.vLat = 0;
    this.acc = at.acc;
    this.throttle = at.thr || 0;
    this.brake = 0;
    this.wheelAngle = 0;
    this.steerVis = 0;
    const turned = (this.headingErr = wrapAngle(this.yaw - this.roadH));
    this.vAlong = at.v * Math.cos(turned);
    this.halfAcross = this.width / 2;
    this.alongLen = this.len;
    this.drive = null;
    this.y = at.y;
    this.surface = 'asphalt';
    this.grade = this.cross = 0;
    this.scrapeT = 0;
    this.leader = null;
    this.leaderGap = Infinity;
    // (+roll lifts the left side: in a bend to the left the left side goes down)
    this.track = { pitch: -Math.atan(at.slope || 0), roll: -(at.bank || 0) };
    this.settle(dt, at.thr || 0, turned, 0, turned);
  }

  /** Two bodies that met along (nx, nz), from the other to us; the other drives along (fx, fz). */
  knock(car, m2, nx, nz, fx, fz) {
    const px = Math.sin(this.yaw), pz = Math.cos(this.yaw);
    const slide = this.slide;
    const vx = px * this.v - pz * slide, vz = pz * this.v + px * slide;
    const closing = -((vx - fx * car.v) * nx + (vz - fz * car.v) * nz);
    if (closing <= 0) return;
    const share = m2 === Infinity ? 1 : m2 / (MASS + m2);
    const j = 1.15 * closing * share;
    const wx = vx + nx * j, wz = vz + nz * j;
    const was = this.v;
    this.v = wx * px + wz * pz;
    if (!this.reversing && was >= 0) this.v = Math.max(0, this.v);
    this.vLat = clamp(-wx * pz + wz * px - this.v * this.drift, -8, 8);
    car.v = Math.max(0, car.v - 1.15 * closing * (1 - share) * (fx * nx + fz * nz));
    this.spin = clamp(this.spin + (px * nz - pz * nx) * 0.08 * closing, -2.2, 2.2);
    if (this.clock - this.lastHit > 0.9) {
      this.lastHit = this.clock;
      this.emit('crash', { strength: clamp(closing / 4, 0.3, 3) });
    }
  }

  /** Up on an aansluiting's bridge, with the motorway underneath. */
  get overhead() {
    return !this.net && this.y > 2.5;
  }

  /** Move the car in the travel frame: du along the road, dl to its right. */
  shove(du, dl) {
    const p = this.road.sample(this.s);
    const dir = this.dir;
    this.x += (p.tx * du + p.nx * dl) * dir;
    this.z += (p.tz * du + p.nz * dl) * dir;
    this.u += du;
    this.s = dir * this.u;
    this.latLocal += dl;
    this.lat = dir * this.latLocal;
  }

  /**
   * Your own direction's traffic, and the arrow-board truck at a closure. They
   * stand along the road; you are where your heading puts you (F-72). Within
   * ALIGNED of the road a touch is a side swipe or a rear-end hit; further round
   * it is two bodies at an angle, as collideBodies has them. True: it was a crash (F-70).
   */
  collide(traffic) {
    const dir = this.dir;
    const hTravel = this.roadH + (dir < 0 ? Math.PI : 0);
    /** Our box against one along the road, in the travel frame (u, lat): how to get apart, or null. */
    const meet = (u, lat, len, width) => {
      const du = this.u - u;
      if (Math.abs(du) > 25) return null;
      const e = wrapAngle(this.yaw - hTravel);
      return boxPush(du, this.latLocal - lat, Math.cos(e), -Math.sin(e), this.len, this.width, 1, 0, len, width);
    };
    const aligned = () => Math.cos(this.yaw - hTravel) > ALIGNED;
    /** The same hit in the world, for a body at an angle. */
    const angled = (car, m2, hit) => {
      const p = this.road.sample(this.s);
      this.shove(hit.nx * hit.pen, hit.nz * hit.pen);
      this.knock(car, m2, (p.tx * hit.nx + p.nx * hit.nz) * dir, (p.tz * hit.nx + p.nz * hit.nz) * dir, p.tx * dir, p.tz * dir);
    };
    // lane closures: the arrow-board truck at the start is solid (ours only)
    for (const c of dir > 0 ? traffic.closures || [] : []) {
      if (!c.obs) continue; // (F-48 nroad C: the hill's lane 1 closes without a board)
      const hit = meet(c.s0 + 3.25, c.obs.latLocal, 6.5, c.obs.width);
      if (!hit) continue;
      if (this.onHit && this.onHit({ board: c })) return true;
      if (!aligned()) {
        angled({ v: 0 }, Infinity, hit);
        continue;
      }
      this.shove(-Math.max(0, this.u + this.len / 2 - c.s0), 0);
      const was = this.v;
      this.v = 0;
      if (was > 1 && this.clock - this.lastHit > 0.9) {
        this.lastHit = this.clock;
        this.emit('crash', { strength: Math.min(3, was / 5) });
      }
    }
    // (F-20 slice 4: the end of an acceleration strip is not solid. Past the
    // strip the hard shoulder is just the hard shoulder; the AI's stop marker
    // out at the end of the run-out is AI-only, and nothing here may trap a
    // player who cannot reverse.)
    for (const veh of traffic.vehicles) {
      if (veh.lane >= 0 && this.overhead) continue;
      const hit = meet(veh.u, veh.latLocal, veh.len, veh.width);
      if (!hit) continue;
      if (this.onHit && this.onHit({ veh })) return true;
      const m2 = massOf(veh);
      if (!aligned()) {
        angled(veh, m2, hit);
        continue;
      }
      const share = m2 / (MASS + m2); // how much of a knock we take
      const dl = veh.u - this.u, dlat = veh.latLocal - this.latLocal;
      // how far off-centre the other car is, -1..1 (+: to our right)
      const off = clamp(dlat / ((veh.width + this.width) / 2), -1, 1);
      let impact = 0;
      if (Math.abs(hit.nz) > Math.abs(hit.nx)) {
        // side swipe: push apart, and the sideways speed between the two
        // bounces (our own sideways speed: the heading off the road, and a slide)
        const side = Math.sign(dlat) || 1;
        this.shove(0, hit.nz * hit.pen);
        const e = wrapAngle(this.yaw - hTravel);
        const vSide = -this.v * Math.sin(e) + this.vLat;
        const closing = vSide * side;
        if (closing > 0) {
          this.vLat -= side * (1 + 0.3) * closing * share;
          impact = closing;
        }
        // the rub along the sides evens the two speeds a little
        const dv = this.v - veh.v;
        this.v -= dv * 0.12 * share;
        veh.v = Math.max(0, veh.v + dv * 0.12 * (1 - share));
        // the contact is ahead of or behind our middle: the nose swings
        this.spin = clamp(this.spin + side * Math.sign(dl) * 0.12 * Math.max(closing, 0.5) * share, -2.2, 2.2);
        // sliding along it lays you along it, when you were nearly so already
        this.yaw -= e * 0.2 * (1 - smooth01((Math.abs(e) - 0.1) / 0.2));
      } else if (dl > 0) {
        // we ran into the one ahead: momentum shared, a little bounce (e 0.15)
        this.shove(hit.nx * hit.pen, 0);
        const vRel = this.v - veh.v;
        if (vRel > 0) {
          this.v -= (1 + 0.15) * vRel * share;
          veh.v += (1 + 0.15) * vRel * (1 - share);
          // hit off-centre, our nose is turned toward the side that hit
          this.spin = clamp(this.spin - off * 0.1 * vRel * share, -2.2, 2.2);
          this.vLat -= Math.sign(dlat) * Math.abs(off) * 0.25 * vRel * share;
          impact = vRel;
        }
      } else {
        // hit from behind: the same, the other way round
        veh.u -= hit.pen;
        const vRel = veh.v - this.v;
        if (vRel > 0) {
          this.v += (1 + 0.15) * vRel * share;
          veh.v = Math.max(0, veh.v - (1 + 0.15) * vRel * (1 - share));
          // shoved at the back off-centre: the tail goes the other way
          this.spin = clamp(this.spin + off * 0.1 * vRel * share, -2.2, 2.2);
          impact = vRel;
        }
      }
      if (this.clock - this.lastHit > 0.9) {
        this.lastHit = this.clock;
        this.emit('crash', { strength: clamp(impact / 4, 0.3, 3) });
      }
    }
    return false;
  }
}
