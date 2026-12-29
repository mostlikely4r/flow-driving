// F-70 slice 1: a crash in the game. No Three.js, no DOM, no draws from anybody's random numbers.
//
// Cars drive by the game's own rules until a hit would change one's speed by 8 km/h or more. From the moment
// before that contact they are sliding bodies (crashBody.js), on the same road laid straight: z is the road
// position s, x is -lat, and the barrier and the rail are straight walls. Everybody else sees each body as an
// obstacle in the lanes it touches. A light one gives you your car back; a heavy one ends the drive.
//
// `new Crash(sim)` offers takePlayer(), takeCar(veh), step(dt), clear(), and `cars`: { veh | me, bodies, state }.
import { CONFIG } from './config.js';
import { Body, World, Wall, DEGREE, KMH, H } from './crashBody.js';
import { VARIANTS, HITCH } from './variants.js';
import { massOf, boxPush } from './player.js';
import { laneLat, lanesOccupied, laneAt, pavementEdge, guardrailLat, innerEdge, outerEdgeLine, nLanes } from './layout.js';
import { innerLatAt, railLatAt, toPortal } from './tunnel.js';
import { extraLanes } from './route.js';
import { junctionsNear, railGaps } from './junctions.js';
import { gantryIndexAt } from './msi.js';
import { clamp, wrapAngle, slipAngle } from './util.js';

const BARRIER = 0.3;
const TRACK = 0.78;
const BACK = 1 / 480, BACK_MAX = 0.05; // s: how far back the moment before contact is looked for
const LOOK_S = 3; // s of your driving that say whose mistake it was
/** The rail: soft at first, and past 40 cm the posts and the ground behind it hold. */
export const RAIL_METAL = { y0: 22e3, k: 70e3, hard: 0.4, kh: 4000e3 };
/** The yellow cushion at a split's nose folds up. */
const CUSHION_METAL = { y0: 45e3, k: 60e3, hard: 2.5, kh: 2000e3 };

/** The one or two bodies of a vehicle, in the game's own sizes. */
export function bodiesOf(variant) {
  const V = VARIANTS[variant] || VARIANTS.estate;
  if (variant === 'truck') {
    // tractor 7.5 t, loaded trailer 16.5 t: a third of the trailer rests on the tractor
    const T = { hitch: HITCH.truck.hitchZ, axle: HITCH.truck.axleDist, mid: -5.6, hl: 6.75 };
    const rear = (16500 * -T.mid) / T.axle, front = 16500 - rear;
    const w = [];
    for (const s of [1, -1]) w.push([s * 1.0, 2.15, 2350 + front * 0.12, true], [s * 1.0, -1.45, 1400 + front * 0.38]);
    const tractor = new Body({ len: V.frontLen, width: V.width, m: 7500, wheels: w, metal: 'heavy' });
    const tw = [];
    for (const s of [1, -1]) for (const d of [-1.3, 0, 1.3]) tw.push([s * 1.0, -T.axle - T.mid + d, rear / 6]);
    const trailer = new Body({ len: T.hl * 2, width: V.width, m: 16500, wheels: tw, metal: 'heavy' });
    return { list: [tractor, trailer], hinge: [[0, T.hitch], [0, -T.mid]], trailerMid: T.mid };
  }
  const single = (len, width, m, metal) => {
    const f = len / 2 - 0.82, r = -(len / 2 - 0.78), w = [];
    for (const s of [1, -1]) w.push([s * TRACK, f, m / 4, true], [s * TRACK, r, m / 4]);
    return new Body({ len, width, m, wheels: w, metal });
  };
  if (variant === 'caravan') {
    // (the body of the caravan runs from 1.25 to 7.15 m behind the hitch: workBody.js)
    const mid = -4.2, car = single(V.frontLen, 1.84, 1550, 'car');
    const van = new Body({ len: 5.9, width: V.width, m: 1350, wheels: [1, -1].map((s) => [s * 1.0, -HITCH.caravan.axleDist - mid, 675]), metal: 'car' });
    return { list: [car, van], hinge: [[0, HITCH.caravan.hitchZ], [0, -mid]], trailerMid: mid };
  }
  return { list: [single(V.len, V.width, massOf({ len: V.len }), V.type === 'truck' ? 'heavy' : 'car')] };
}

/** One driver's vehicle in a crash. */
class CrashCar {
  constructor(variant, made = bodiesOf(variant)) {
    this.variant = variant;
    this.made = made;
    this.bodies = made.list;
    this.body = made.list[0];
    this.trailerMid = made.trailerMid;
    this.veh = null;
    this.me = false;
    this.state = 'slide'; // slide, knock (to the hard shoulder), wreck
    this.t0 = 0; // when it was taken
    this.hitT = 0; // when its state last changed
    this.lat = 0; // where its driver wants to be across the road
    this.v0 = 0;
    this.brake = false;
    this.hazard = false;
    this.engine = true;
    this.throttle = 0;
    this.stood = 0;
    this.touched = -Infinity; // the last moment metal met metal
    // on its springs, for the view only (as the player's `body`)
    this.rock = { pitch: 0, roll: 0, heave: 0, vp: 0, vr: 0, vh: 0 };
    for (const b of this.bodies) b.car = this;
  }
  /** Put it somewhere: { x, z, yaw, vx, vz, w }, its trailer straight behind it. */
  place(o) {
    const b = this.body;
    Object.assign(b, { x: o.x, z: o.z, yaw: o.yaw, w: o.w || 0 });
    b.trig();
    if (this.bodies[1]) {
      const [p, q] = this.made.hinge, t = this.bodies[1], [hx, hz] = b.at(...p);
      t.yaw = o.yawBack ?? o.yaw;
      t.trig();
      t.x = hx - q[1] * t.s;
      t.z = hz - q[1] * t.c;
    }
    for (const q of this.bodies) {
      Object.assign(q, { vx: o.vx, vz: o.vz, ax: 0, az: 0, asleep: false, lock: 0, acc: 0, steer: 0, dv: 0, worst: 0, past: null });
    }
    return this;
  }
  /** The same car at the same place, unhurt: to try out what a hit would do. */
  twin() {
    const c = new CrashCar(this.variant);
    c.bodies.forEach((b, i) => {
      const q = this.bodies[i];
      Object.assign(b, { x: q.x, z: q.z, yaw: q.yaw, vx: q.vx, vz: q.vz, w: q.w, lock: q.lock, steer: q.steer, acc: q.acc });
      b.trig();
    });
    return c;
  }
  shift(dx, dz) {
    for (const b of this.bodies) { b.x += dx; b.z += dz; }
  }
  join(world) {
    if (this.made.hinge) world.hinge(this.body, this.made.hinge[0], this.bodies[1], this.made.hinge[1]);
    for (const b of this.bodies) world.add(b);
  }
  get z0() { return Math.min(...this.bodies.map((b) => b.z - b.half()[1])); }
  get z1() { return Math.max(...this.bodies.map((b) => b.z + b.half()[1])); }
  get worst() { return Math.max(...this.bodies.map((b) => b.worst)); }
  get dv() { return Math.max(...this.bodies.map((b) => b.dv)); }
  /** Steer to a place across the road: aim at a point ahead. */
  steerTo(lat, ahead) {
    const b = this.body, Ld = Math.max(5.5, b.speed * ahead);
    const a = wrapAngle(Math.atan2(-lat - b.x, Ld) - b.yaw);
    b.steer += clamp(clamp(Math.atan((2 * 2.8 * Math.sin(a)) / Ld), -0.5, 0.5) - b.steer, -1.6 * H, 1.6 * H);
  }
}

/** Something that stands there and stays: an arrow-board truck, a split's cushion. */
function fixed({ len, width, x, z, metal, name }) {
  const b = new Body({ len, width, m: 1e7, wheels: [], metal });
  Object.assign(b, { x, z, asleep: true, fixed: true, name });
  return b;
}

/** Do two bodies overlap? How to get `a` out: { pen, nx, nz }, or null. */
const meet = (a, b) => boxPush(a.x - b.x, a.z - b.z, a.s, a.c, a.hl * 2, a.hw * 2, b.s, b.c, b.hl * 2, b.hw * 2);
function meets(A, B) {
  let worst = null;
  for (const a of A) for (const b of B) {
    const h = meet(a, b);
    if (h && (!worst || h.pen > worst.pen)) worst = h;
  }
  return worst;
}

/**
 * What you did in the last seconds, for whose mistake a hit was. Only looks: it changes nothing in the sim.
 */
export class Watch {
  constructor(sim) {
    this.sim = sim;
    this.list = [];
  }
  see(limit, base) {
    const p = this.sim.player, t = this.sim.time, L = this.list;
    L.push({ t, lanes: p.lanesOcc.slice(), lane: p.lane, v: p.vAlong, hard: p.brake > 0.04 && p.acc < -4 && p.v > 1, gap: p.leaderGap, slower: limit < base, turned: Math.abs(p.headingErr) });
    while (L.length && L[0].t < t - LOOK_S) L.shift();
  }
  /** Did you come into one of these lanes just now? (you were not in it, and then you were) */
  cameInto(lanes) {
    return lanes.some((l) => {
      let out = false;
      for (const q of this.list) {
        if (!q.lanes.includes(l)) out = true;
        else if (out) return true;
      }
      return out && this.sim.player.lanesOcc.includes(l);
    });
  }
  get last() {
    return this.list[this.list.length - 1];
  }
}

export class Crash {
  constructor(sim) {
    this.sim = sim;
    this.world = null;
    this.cars = [];
    this.me = null; // your car, while it is a body here
    this.mine = null; // ...and with its dents, also when you have it back
    this.ended = false; // a heavy one of yours: this drive is over
    this.restAt = null; // when you stood still after that
    this.t = 0;
    this.left = 0;
    this.events = []; // { t, kind: hit | knock | wreck | take | gone | back | end | rest, ... } for the picture and the sound
    this.hits = []; // every hit you were in, with `yours`
    this.head = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }; // your head, thrown once (for the view only)
    this.note = null; // this crash's line in the journal
    this.tries = new Map(); // what was tried a moment ago and would not be a crash
    this.stat = { taken: 0, gone: 0 };
  }

  // ------------------------------------------------------------------ the road, laid straight
  /** Lay the world out round road position s. Cars still lying on another road are left behind. */
  anchor(s) {
    const { sim } = this, road = sim.road, tr = sim.traffic, line = road.lineAt ? road.lineAt(s) : road;
    if (this.world && this.tr === tr && this.line === line) return this.statics(s);
    this.clear();
    this.tr = tr;
    this.line = line;
    const N = (this.N = nLanes());
    this.shoulder = pavementEdge(N) - 1.75;
    const rail = (this.rail = new Wall({ x: -(guardrailLat(N) - 0.08), side: -1, ...RAIL_METAL, rub: 0.22, name: 'rail' }));
    const wall = (this.barrier = new Wall({ x: -BARRIER, side: 1, rub: 0.3, name: 'barrier' }));
    rail.open = (z) => this.gapAt(z);
    rail.solid = (z) => toPortal(z) === 0;
    rail.at = (z, x) => -this.railLat(z, -x);
    wall.at = (z, x) => -this.barrierLat(z, -x);
    this.world = new World({ wet: !!sim.rain, walls: [rail, wall], grassLat: pavementEdge(N) });
    this.t = 0;
    this.seen = 0;
    this.statics(s);
  }
  /** The things that stand on this stretch, and the split and the gaps in the rail near it. */
  statics(s) {
    const { sim, world: W } = this, route = sim.route;
    W.wet = !!sim.rain;
    this.node = route ? route.nodesNear(s, s).find((n) => n.edge.road === this.line || n.branch.road === this.line) || null : null;
    W.grassLat = this.node ? Infinity : pavementEdge(this.N);
    this.gaps = [];
    for (const j of junctionsNear(s - 1500, s + 1500)) this.gaps.push(...railGaps(j));
    const there = new Set(W.bodies.filter((b) => b.fixed).map((b) => b.name));
    const put = (b) => { if (!there.has(b.name)) W.add(b); };
    for (const c of this.tr.closures) if (Math.abs(c.s0 - s) < 500) put(boardBody(c));
    if (this.node && !this.node.chosen) put(cushionBody(route, this.node));
  }
  gapAt(z) {
    return !!CONFIG.junctionDrive && !this.node && this.gaps.some(([a, b]) => z >= a && z <= b);
  }
  /** How far from the median the rail stands beside a body there (F-30: it moves with a split's lanes). */
  railLat(z, lat) {
    const n = this.node, G = railLatAt(z, guardrailLat(this.N), outerEdgeLine(this.N)) - 0.08; // (F-48: a tube's wall is closer)
    if (!n || n.branch.road === this.line) return G;
    const wide = z < n.sD ? extraLanes(n, z) * CONFIG.laneWidth : n.branch.lanes * CONFIG.laneWidth + n.geo.wedgeT(z);
    if (z < n.g) return z < n.sD && !extraLanes(n, z) ? G : G + wide;
    const mid = this.wedgeMid(z);
    return lat < mid ? Math.min(G, mid - 0.35) : G + wide;
  }
  barrierLat(z, lat) {
    const n = this.node;
    if (!n || z < n.g) return innerLatAt(z, BARRIER);
    if (n.branch.road === this.line) return Math.max(BARRIER, innerEdge() - n.geo.wedgeB(z) / 2 + 0.35);
    const mid = this.wedgeMid(z);
    return lat < mid ? BARRIER : mid + 0.35;
  }
  wedgeMid(z) {
    return innerEdge() + this.node.edge.lanes * CONFIG.laneWidth + this.node.geo.wedgeT(z) / 2;
  }
  /** Is there a hard shoulder from here on? (F-48: not in a tunnel, nor just before one) */
  shoulderAt(z) {
    const G = guardrailLat(this.N) - 0.09;
    return this.railLat(z, 0) >= G && this.railLat(z + 75, 0) >= G && this.railLat(z + 150, 0) >= G;
  }
  /** Which way past the nose of a split a car at (z, lat) is. */
  sideAt(node, lat) {
    return lat > this.sim.route.cushion(node).lat ? 'branch' : 'continue';
  }
  /** From here to the world: { x, z, h } (h: the road's heading there). */
  place(x, z, out = {}) {
    const p = this.line.sample(z, this._p || (this._p = {}));
    out.x = p.x - p.nx * x;
    out.z = p.z - p.nz * x;
    out.h = p.h;
    return out;
  }

  // ------------------------------------------------------------------ would this be a crash?
  /** Where you were at the start of this step, as a body here. */
  meNow() {
    const p = this.sim.player, q = p.was;
    const h = this.sim.road.sample(q.s, this._p || (this._p = {})).h;
    const yaw = wrapAngle(q.yaw - h), sy = Math.sin(yaw), cy = Math.cos(yaw);
    // (+vLat slides to the car's right, -x at yaw 0; the road's own curve is laid straight)
    return { x: -q.lat, z: q.s, yaw, vx: q.v * sy - q.vLat * cy, vz: q.v * cy + q.vLat * sy, w: q.spin - q.v * (p.kappa || 0) };
  }
  static vehNow(veh) {
    return {
      x: -veh.latLocal, z: veh.u + veh.len / 2 - veh.frontLen / 2,
      yaw: -slipAngle(veh.latRate, veh.v), vx: -(veh.latRate || 0), vz: veh.v, w: 0,
    };
  }
  /** The moment before contact: `a` goes back along the way it came at `b`, and whatever is left it is moved out. */
  apart(a, b) {
    const A = a.body, B = b[0], rx = A.vx - B.vx, rz = A.vz - B.vz;
    let back = 0;
    while (meets(a.bodies, b) && back < BACK_MAX) { a.shift(-rx * BACK, -rz * BACK); back += BACK; }
    for (let i = 0; i < 4; i++) {
      const h = meets(a.bodies, b);
      if (!h) break;
      a.shift(h.nx * (h.pen + 0.002), h.nz * (h.pen + 0.002));
    }
  }
  /** The same for a car at a wall. */
  offWall(a) {
    const b = a.body;
    for (const w of [this.rail, this.barrier]) {
      if (w.open && w.open(b.z)) continue;
      const over = () => b.half()[0] - (w.at(b.z, b.x) - b.x) * w.side - w.giveAt(b.z);
      let back = 0;
      while (over() > 0 && back < BACK_MAX && b.vx * w.side > 0) { a.shift(-b.vx * BACK, -b.vz * BACK); back += BACK; }
      if (over() > 0) a.shift(-w.side * (over() + 0.002), 0);
    }
  }
  /** Play it out for a third of a second: the biggest change of speed anybody gets. */
  trial(cars, solid = null) {
    const W = new World({ wet: this.world.wet, walls: this.world.walls.map((w) => Object.assign(new Wall(w), { at: w.at, open: w.open, solid: w.solid })), grassLat: this.world.grassLat });
    for (const c of cars) c.twin().join(W);
    if (solid) W.add(fixed({ len: solid.hl * 2, width: solid.hw * 2, x: solid.x, z: solid.z, metal: solid.metal.F, name: solid.name }));
    let worst = 0;
    for (let i = 0; i < 0.35 / H && worst < DEGREE.knock; i++) {
      W.step();
      for (const b of W.bodies) if (!b.fixed) worst = Math.max(worst, b.worst);
    }
    return worst;
  }

  /**
   * The player's hook: a contact in this step. `what`: { veh }, { car } (one lying here), { wall: 'rail' |
   * 'barrier' }, { board: closure } or { cushion: node }. True: it is a crash, and your car is a body now.
   */
  contact(what) {
    const { sim } = this, p = sim.player, q = p.was;
    if (this.me || p.drive || p.dir < 0 || p.overhead || (sim.net && sim.net.away)) return false;
    const key = what.veh || what.car || what.board || what.cushion || what.wall, tried = this.tries.get(key);
    if (tried != null && sim.time >= tried && sim.time - tried < 0.1) return false;
    // (cheap things first: nobody's speed changes by more than the two differ)
    const o = what.veh ? Crash.vehNow(what.veh) : what.car ? what.car.body : { vx: 0, vz: 0 };
    const mine = this.meNow();
    if (what.wall ? Math.abs(mine.vx) < 0.75 * DEGREE.knock : Math.hypot(mine.vx - o.vx, mine.vz - o.vz) < 0.9 * DEGREE.knock) return false;
    this.anchor(q.s);
    const me = new CrashCar('estate').place(mine);
    me.body.acc = clamp(p.acc, -9, 3);
    let other = null, solid = null;
    if (what.veh) this.apart((other = new CrashCar(what.veh.variant).place(o)), me.bodies);
    else if (what.car) this.apart(me, (other = what.car).bodies);
    else if (what.board || what.cushion) this.apart(me, [(solid = what.board ? boardBody(what.board) : cushionBody(sim.route, what.cushion))]);
    else this.offWall(me);
    if (this.trial(other ? [me, other] : [me], solid) < DEGREE.knock) {
      if (this.tries.size > 20) this.tries.clear();
      this.tries.set(key, sim.time);
      return false;
    }
    this.tries.clear();
    this.takePlayer(me.body);
    if (what.veh) this.takeCar(what.veh, other.body);
    return true;
  }

  // ------------------------------------------------------------------ handover
  /** Your car becomes a body, where it is or at `at`; the dents of an earlier knock are still on it. */
  takePlayer(at = null) {
    const p = this.sim.player;
    if (!at) this.anchor(p.s);
    const from = at || this.meNow();
    const c = (this.mine ||= new CrashCar('estate'));
    c.place(from);
    Object.assign(c, { me: true, state: 'slide', t0: this.t, hitT: this.t, touched: this.t, lat: -from.x, v0: Math.max(0, c.body.along), engine: true, hazard: p.hazard, stood: 0 });
    c.rock = p.body;
    c.join(this.world);
    this.cars.push(c);
    this.me = c;
    p.sliding = true;
    this.note = null;
    this.lane0 = p.lane;
    p.cc.on = false;
    p.reversing = false;
    p.ind = 0;
    Object.assign(this.head, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
    this.events.push({ t: this.t, kind: 'take', car: c });
    return c;
  }
  /** A traffic car becomes a body, where it is or at `at`: it is no longer in the traffic's own list. */
  takeCar(veh, at = null) {
    const i = this.tr ? this.tr.vehicles.indexOf(veh) : this.sim.traffic.vehicles.indexOf(veh);
    if (i < 0) return null;
    if (!this.world) this.anchor(veh.u);
    const c = new CrashCar(veh.variant).place(at || Crash.vehNow(veh));
    Object.assign(c, { veh, t0: this.t, hitT: this.t, v0: veh.v, lat: laneLat(clamp(laneAt(veh.latLocal, this.N), 0, this.N - 1), this.N), drawn: veh.vis });
    this.tr.vehicles.splice(i, 1);
    this.tr.onRemove(veh);
    c.join(this.world);
    this.cars.push(c);
    this.stat.taken++;
    this.events.push({ t: this.t, kind: 'take', car: c });
    return c;
  }
  /** You drive again, dents and all. */
  giveBack() {
    const c = this.me, b = c.body, p = this.sim.player;
    this.drop(c);
    this.me = null;
    p.sliding = false;
    p.v = b.along;
    p.vLat = -(b.vx * b.c - b.vz * b.s);
    p.spin = clamp(b.w + p.v * (p.kappa || 0), -2.2, 2.2);
    if (Math.abs(p.v) < 0.3) p.v = p.vLat = p.spin = 0;
    p.lastHit = p.clock;
    // what you still lean on does not throw you off it: it lets go as you move away
    p.wallSlack = 1;
    for (const o of this.solids()) o.slack = (meet(b, o)?.pen || 0) + 0.03;
    this.events.push({ t: this.t, kind: 'back', car: c });
    this.closeNote();
  }
  drop(c) {
    for (const b of c.bodies) this.world.remove(b);
    this.cars = this.cars.filter((q) => q !== c);
  }
  /** Everything away: the drive starts again, or this road is out of reach. */
  clear() {
    for (const c of this.cars) this.events.push({ t: this.t, kind: 'gone', car: c });
    this.stat.gone += this.cars.filter((c) => c.veh).length;
    this.cars = [];
    if (this.me) this.sim.player.sliding = false;
    this.me = null;
    this.world = this.line = null;
    if (this.tr) this.tr.wrecks = this.tr.taken = null;
    this.tr = null;
  }

  /** The bodies you can drive into while you have your own car. */
  solids() {
    return this.world ? this.cars.filter((c) => !c.me).flatMap((c) => c.bodies) : [];
  }
  /** ...as boxes in the world, for Player.collideBodies. */
  boxesNear(p) {
    const out = [];
    if (this.me || !this.world || p.drive) return out;
    for (const b of this.solids()) {
      if (Math.abs(b.z - p.s) > 30) continue;
      const w = this.place(b.x, b.z);
      const yaw = w.h + b.yaw;
      if (b.slack) {
        const h = boxPush(p.x - w.x, p.z - w.z, Math.sin(p.yaw), Math.cos(p.yaw), p.len, p.width, Math.sin(yaw), Math.cos(yaw), b.hl * 2, b.hw * 2);
        b.slack = h ? Math.min(b.slack, h.pen + 0.03) : 0;
      }
      const s = b.slack || 0;
      out.push({ x: w.x, z: w.z, yaw, len: (b.hl - s) * 2, width: (b.hw - s) * 2, crash: b.car, car: { v: b.along, len: b.car.veh.len, type: b.car.veh.type } });
    }
    return out;
  }

  // ------------------------------------------------------------------ time
  /** dt of driving time, in fixed steps of 1/240 s. `ctl`: your keys, for as long as you still drive. */
  step(dt, ctl = null) {
    if (!this.world) return;
    const p = this.sim.player, me = this.me;
    const hands = me && me.state !== 'wreck' ? p.hands(dt, ctl || { steer: 0, throttle: 0, brake: 0, analog: false }) : null;
    this.left += dt;
    while (this.left >= H - 1e-9) {
      this.left = Math.max(0, this.left - H);
      this.t += H;
      for (const c of this.cars) this.drive(c, hands);
      for (const b of this.world.bodies) { b.was = b.along; b.wasV = b.speed; }
      this.world.step();
      this.judge();
      this.springs();
    }
    this.meetTraffic();
    if (this.me) {
      this.carry(dt, hands);
      if (this.steady()) this.giveBack();
    }
    this.show();
    const far = this.behindOf() - CONFIG.rangeBehind - 400;
    for (const c of this.cars) if (!c.me && c.z1 < far) {
      this.drop(c);
      this.stat.gone++;
      this.events.push({ t: this.t, kind: 'gone', car: c });
    }
  }
  behindOf() {
    const { net, player } = this.sim;
    return net && net.away ? net.home.sBridge : player.s;
  }

  drive(c, hands) {
    const b = c.body;
    if (c.state === 'wreck') {
      // nobody drives this any more: the wheels block as fast as a foot and a bent wing allow
      const lock = this.t - c.hitT < 0.12 ? b.lock : Math.min(1, b.lock + H / 0.22);
      for (const q of c.bodies) { q.lock = lock; q.acc = 0; }
      c.engine = false;
      c.throttle = 0;
      c.brake = b.speed > 0.2 && this.t - c.hitT < 6;
      if (b.speed < 0.3) { c.stood += H; if (c.stood > 0.7) c.hazard = true; }
      return;
    }
    if (c.me) {
      // shaken, but it is still your wheel and your feet
      const v = b.along;
      // (in a slide the front wheels turn themselves into the way the car goes, as castor makes them: with the
      // wheel left alone it catches itself, and your hands come on top of that)
      const drift = v > 3 ? 0.85 * Math.atan2(b.vx * b.c - b.vz * b.s, v) : 0;
      b.steer += clamp(clamp(drift - Math.atan(3.2 * hands.kappa), -0.5, 0.5) - b.steer, -1.6 * H, 1.6 * H);
      b.acc = hands.brk > 0.02 ? -9 * hands.brk : hands.thr * Math.min(3.4, 78 / Math.max(v, 8)) - 0.0004 * v * v - (hands.thr > 0.02 ? 0 : 0.25);
      if (hands.brk > 0.02 && v < 0.3) b.acc = -3;
      c.throttle = hands.thr;
      c.brake = hands.brk > 0.05;
      return;
    }
    if (b.asleep) return;
    const since = this.t - c.hitT, v = Math.max(0, b.along);
    let v0 = v - 3;
    if (c.state === 'knock') {
      c.hazard ||= since > 0.9;
      if (since > 1.4) {
        // off to the shoulder with the hazards on, a lane at a time, when there is room beside it
        const off = Math.abs(-b.x - this.shoulder) < 0.8;
        if (!off && Math.abs(-b.x - c.lat) < 0.7 && Math.round(this.t / H) % 24 === 0) {
          const lane = laneAt(c.lat, this.N), to = lane > 0 ? laneLat(lane - 1, this.N) : this.shoulderAt(b.z) ? this.shoulder : c.lat;
          if (to !== c.lat && this.free(c, to)) c.lat = to;
        }
        v0 = off ? 0 : Math.min(c.v0, (c.lat === this.shoulder ? 60 : 50) * KMH);
      }
    }
    const a = this.ahead(c), s0 = 2.5, T = this.world.wet ? 1.6 : 1.25;
    const want = s0 + Math.max(0, v * T + (v * (v - Math.max(0, a.v))) / (2 * Math.sqrt(1.4 * 2.6)));
    let acc = v0 > 0.05 ? 1.4 * (1 - (v / Math.max(v0, 0.5)) ** 4) : -2.2;
    if (a.gap < 250) acc = Math.min(acc, 1.4 - 1.4 * (want / Math.max(a.gap, 0.4)) ** 2);
    acc = clamp(acc, this.world.wet ? -5.5 : -8.4, 2);
    if (v < 0.25 && acc < 0.05) {
      acc = -2;
      // where it stands it stays
      if (v0 === 0 && b.speed < 0.1) for (const q of c.bodies) q.lock = 1;
    }
    c.brake = acc < (c.brake ? -0.4 : -0.9) || (v < 0.25 && acc < 0);
    c.throttle = clamp(acc / 2 + 0.2, 0, 1);
    for (const q of c.bodies) q.acc = acc;
    c.steerTo(c.lat, 2.4);
  }
  /** Everything a driver here can see on the road: [z0, z1, lat, half width, v]. */
  *things(c) {
    for (const o of this.cars) if (o !== c) for (const b of o.bodies) { const [hx, hz] = b.half(); yield [b.z - hz, b.z + hz, -b.x, hx, b.vz]; }
    for (const b of this.world.bodies) if (b.fixed) yield [b.z - b.hl, b.z + b.hl, -b.x, b.hw, 0];
    for (const v of this.tr.vehicles) if (Math.abs(v.u - c.body.z) < 250) yield [v.u - v.len / 2, v.u + v.len / 2, v.latLocal, v.width / 2, v.v];
    const p = this.sim.player;
    if (!this.me && this.sim.traffic === this.tr) yield [p.u - p.alongLen / 2, p.u + p.alongLen / 2, p.latLocal, p.halfAcross, p.vAlong];
  }
  ahead(c) {
    const b = c.body, hw = b.half()[0] + 0.3, lo = Math.min(-b.x, c.lat) - hw, hi = Math.max(-b.x, c.lat) + hw, front = b.z + b.half()[1];
    let gap = Infinity, v = 0;
    for (const [z0, z1, lat, half, vo] of this.things(c)) {
      if (z1 < front - 1 || lat - half > hi || lat + half < lo) continue;
      if (z0 - front < gap) { gap = z0 - front; v = vo; }
    }
    return { gap, v };
  }
  free(c, to) {
    const hw = c.body.hw + 0.4, v = c.body.along;
    for (const [z0, z1, lat, half, vo] of this.things(c)) {
      if (lat - half > to + hw || lat + half < to - hw) continue;
      if (z0 < c.z1 + 6 + Math.max(0, v - vo) * 2 && z1 > c.z0 - 6 - Math.max(0, vo - v) * 3.5) return false;
    }
    return true;
  }

  /** After a step: how hard were the hits, and what does that make of everyone? */
  judge() {
    const W = this.world, me = this.me;
    for (const h of W.touching) for (const b of [h.a, h.b]) if (b && b.car) b.car.touched = this.t;
    for (; this.seen < W.log.length; this.seen++) {
      const h = W.log[this.seen], ca = h.a.car || null, cb = h.b?.car || null, mine = !!me && (ca === me || cb === me);
      const hit = {
        t: this.t, kind: 'hit', x: h.x, z: h.z, nx: h.nx, nz: h.nz, a: h.a, b: h.b || null, wall: h.wall?.name || null, closing: h.closing,
        dv: Math.max(h.a.fixed ? 0 : h.dvA, h.b && !h.b.fixed ? h.dvB : 0), mine,
      };
      this.events.push(hit);
      if (!mine) continue;
      const o = ca === me ? h.b : h.a, own = ca === me ? h.a : h.b;
      hit.with = h.wall ? h.wall.name : o.fixed ? o.name.split(' ')[0] : o.car.veh.id;
      hit.dvMine = ca === me ? h.dvA : h.dvB;
      hit.yours = this.yours(hit, own, o);
      this.hits.push(hit);
      if (!this.note) this.openNote(hit);
    }
    // (the log is only ever read once)
    if (W.log.length > 200) { W.log.length = 0; this.seen = 0; }
    for (const c of this.cars) {
      if (c.bodies.every((b) => b.asleep)) continue;
      const dv = c.dv, off = Math.abs(wrapAngle(c.body.yaw));
      if (c.state === 'wreck') continue;
      // thrown right round, or stopped across the road: that is the end of driving too
      if (dv > DEGREE.heavy || (off > 1 && c.worst > 0.3)) this.set(c, 'wreck');
      else if (!c.me && c.state === 'slide' && (dv > DEGREE.knock || this.t - c.t0 > 0.4)) this.set(c, 'knock');
    }
    if (this.note && me) {
      this.note.dv = Math.round((me.worst / KMH) * 10) / 10;
      if (me.state === 'wreck') this.note.degree = 'heavy';
    }
    if (me && me.state === 'wreck' && !this.ended) {
      this.ended = true;
      this.events.push({ t: this.t, kind: 'end' });
    }
    if (this.ended && this.restAt == null && me && me.body.speed < 0.05) {
      this.restAt = this.t;
      this.events.push({ t: this.t, kind: 'rest' });
    }
  }
  set(c, state) {
    c.state = state;
    c.hitT = this.t;
    this.events.push({ t: this.t, kind: state, car: c });
  }

  /** On their springs, and your head on your neck: for the view only, but it wants every step of the hit. */
  springs() {
    for (const c of this.cars) {
      const b = c.body, r = c.rock, heavy = c.bodies[0].m > 5000 ? 0.35 : 1;
      if (b.asleep && Math.abs(r.pitch) + Math.abs(r.roll) + Math.abs(r.vp) + Math.abs(r.vr) < 1e-4) continue;
      const aF = clamp(b.ax * b.s + b.az * b.c, -16, 16), aL = clamp(b.ax * b.c - b.az * b.s, -14, 14);
      r.vp += ((-aF * 0.0045 * heavy - r.pitch) * 88 - r.vp * 8) * H;
      r.pitch += r.vp * H;
      r.vr += ((aL * 0.0075 * heavy - r.roll) * 80 - r.vr * 7) * H;
      r.roll += r.vr * H;
      r.vh += (-r.heave * 100 - r.vh * 12) * H;
      r.heave += r.vh * H;
    }
    const h = this.head, k = 330, d = 24, b = this.me?.body;
    const aF = b ? b.ax * b.s + b.az * b.c : 0, aL = b ? b.ax * b.c - b.az * b.s : 0;
    h.vx += (-aL - h.x * k - h.vx * d) * H; h.x += h.vx * H;
    h.vz += (-aF - h.z * k - h.vz * d) * H; h.z += h.vz * H;
  }

  /** Traffic that ran into something here: hard, and it is in the crash too; softly, and it stops against it. */
  meetTraffic() {
    const bodies = this.world.bodies.filter((b) => !b.fixed);
    if (!bodies.length) return;
    const lo = Math.min(...bodies.map((b) => b.z)) - 20, hi = Math.max(...bodies.map((b) => b.z)) + 20;
    for (const veh of [...this.tr.vehicles]) {
      if (veh.u < lo || veh.u > hi) continue;
      for (const b of bodies) {
        const h = boxPush(-veh.latLocal - b.x, veh.u - b.z, 0, 1, veh.len, veh.width, b.s, b.c, b.hl * 2, b.hw * 2);
        if (!h) continue;
        if (Math.hypot(-(veh.latRate || 0) - b.vx, veh.v - b.vz) >= DEGREE.knock) {
          const c = new CrashCar(veh.variant).place(Crash.vehNow(veh));
          this.apart(c, [b, ...(b.mate ? [b.mate] : [])]);
          this.takeCar(veh, c.body);
          break;
        }
        const on = h.nz < 0;
        if (Math.abs(h.nz) > 0.5) veh.u += h.nz * h.pen;
        else if (!b.asleep) {
          // (side against side, softly: what slides stops against the one that drives, which stays in its lane)
          b.x -= h.nx * h.pen;
          const into = (b.vx + (veh.latRate || 0)) * h.nx;
          if (into > 0) b.vx -= into * h.nx;
          continue;
        }
        veh.v = on ? Math.min(veh.v, Math.max(0, b.vz)) : Math.max(veh.v, b.vz);
      }
    }
  }

  /** No longer sliding: you can have it back. */
  steady() {
    const c = this.me, b = c.body;
    if (c.state === 'wreck' || this.t - c.touched < 0.3 || this.t - c.t0 < 0.4) {
      // (leaning on what you hit, both standing: nothing more is going to happen)
      if (c.state === 'wreck' || this.t - c.t0 < 1 || b.speed > 0.15 || Math.abs(b.w) > 0.03) return false;
    }
    if (b.speed < 0.3) return Math.abs(b.w) < 0.05;
    const side = b.vx * b.c - b.vz * b.s, turn = -b.along * (this.sim.player.kappa || 0);
    return b.along > 0 && Math.abs(side) < 0.5 && Math.abs(b.w - turn) < 0.2;
  }

  /** The player's own numbers follow the body. */
  carry(dt, hands) {
    const { sim } = this, p = sim.player, c = this.me, b = c.body, f = this.left;
    const x = b.x + b.vx * f, z = b.z + b.vz * f, w = this.place(x, z);
    p.carried(dt, {
      x: w.x, z: w.z, yaw: w.h + b.yaw + b.w * f, s: z, lat: -x, other: this.line !== (sim.road.lineAt ? sim.road.lineAt(z) : sim.road),
      v: b.along, vLat: -(b.vx * b.c - b.vz * b.s), acc: b.ax * b.s + b.az * b.c, steer: b.steer, thr: hands ? hands.thr : 0, brk: hands ? hands.brk : c.brake ? 1 : 0,
    });
    if (c.state === 'wreck') { p.hazard = c.hazard; p.engineOff = true; }
  }

  /** What the rest of the traffic sees: an obstacle in every lane a body touches, and the cars for the journal. */
  show() {
    const obs = [], taken = [];
    for (const c of this.cars) {
      const b = c.body;
      if (c.veh) {
        const veh = c.veh;
        veh.u = c.bodies[1] ? (c.z0 + c.z1) / 2 : b.z;
        veh.v = Math.max(0, b.vz);
        veh.latLocal = -b.x;
        veh.latRate = -b.vx;
        veh.lane = laneAt(veh.latLocal, this.N);
        veh.brake = c.brake;
        veh.indicator = 0;
        taken.push(veh);
      }
      if (c.me) continue; // (you are in the lanes yourself)
      c.obs ||= c.bodies.map((q, i) => ({
        id: -5000 - c.veh.id * 2 - i, isObstacle: true, isWreck: true, type: 'obstacle', state: 'none',
        width: q.hw * 2, v0: 0, acc: 0, a: 1, b: 2, T: 1, s0: 2, brake: true, signalLane: -1, indicator: 0,
      }));
      c.bodies.forEach((q, i) => {
        const [hx, hz] = q.half(), lat = -q.x, o = c.obs[i];
        o.u = q.z;
        o.len = hz * 2;
        o.latLocal = lat;
        o.v = Math.max(0, q.vz);
        o.v0 = o.v;
        o.lanesOcc = lanesOccupied(lat, hx, 0.05, this.N);
        o.lane = o.targetLane = laneAt(lat, this.N);
        o.onStrip = lat + hx > innerEdge() + this.N * CONFIG.laneWidth + 0.3;
        obs.push(o);
      });
    }
    this.tr.wrecks = obs.length ? obs : null;
    this.tr.taken = taken.length ? taken : null;
  }

  // ------------------------------------------------------------------ whose mistake
  /**
   * Was this hit of yours your own mistake? `own` is your body, `o` the other's (null: a wall). Nothing in the
   * game tells you: it is for the journal, and later for what the others do.
   */
  yours(hit, own, o) {
    if (!o || o.fixed) return true; // a wall, a cushion, an arrow-board truck
    if (o.wasV < 0.5 && own.wasV > 0.5) return true; // something that stood there
    const dx = hit.x - own.x, dz = hit.z - own.z, front = dx * own.s + dz * own.c > own.hl - 0.6;
    if (front && own.was > o.was) return true; // into the back of it
    const watch = this.sim.watch, last = watch.last;
    if (!last) return false;
    if (watch.cameInto(lanesOccupied(-o.x, o.half()[0], 0.6, this.N))) return true; // you came into its lane
    if (watch.list.some((q) => q.hard && !q.slower && q.gap > 2 * Math.max(q.v, 1))) return true; // braked for nothing
    if (last.lanes.length && last.lane >= 0) {
      if (last.v < 40 * KMH && last.gap > 50) return true; // crawling or standing on an open road
      if (last.turned > 0.6 && last.v < 40 * KMH) return true; // across it
      const msi = this.sim.msi, f = msi ? msi.face(gantryIndexAt(this.sim.player.s), last.lane) : null;
      if (f && f.face === 'x') return true; // under a red cross
    }
    return false;
  }
  openNote(hit) {
    const { journal, player: p } = this.sim;
    this.note = {
      degree: this.me.state === 'wreck' ? 'heavy' : 'knock', dv: Math.round((hit.dvMine / KMH) * 10) / 10,
      yours: hit.yours, with: hit.with, s: Math.round(p.was.s * 10) / 10, lane: this.lane0,
    };
    const kept = journal.event('crashed', this.note);
    if (kept) this.note = kept;
    this.events.push({ t: this.t, kind: 'crashed', note: this.note });
  }
  closeNote() {
    this.note = null;
  }
}

/** Is it `body` that stands in the way: the truck with the arrow at a closure... */
function boardBody(c) {
  return fixed({ len: 6.5, width: c.obs.width, x: -c.obs.latLocal, z: c.s0 + 3.25, metal: 'heavy', name: `board ${Math.round(c.s0)}` });
}
/** ...and the cushion at a split's nose. */
export function cushionBody(route, node) {
  const q = route.cushion(node);
  return fixed({ len: 5, width: q.half * 2, x: -q.lat, z: q.s + 2.5, metal: CUSHION_METAL, name: `cushion ${node.id}` });
}
