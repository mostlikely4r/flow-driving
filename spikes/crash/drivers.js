// F-70 crash test, steps 4 and 5: the set crashes and the stand-in drivers. No Three.js, no
// Math.random: the same case gives the same crash every time.
//
// Every car is a sliding body from the start. A driver only has a wheel, a throttle and a brake, so a
// car that gets hit needs no change of model: its driver just stops being any use.
import { Body, World, Wall, DEGREE, KMH, G, H } from './body.js';
import { VARIANTS } from '../../src/variants.js';
import { HITCH } from '../../src/workBody.js';
import { massOf } from '../../src/player.js';
import { laneLat, pavementEdge, guardrailLat } from '../../src/layout.js';
import { mulberry32, clamp, wrapAngle } from '../../src/util.js';

export const LANE = [laneLat(0), laneLat(1), laneLat(2)]; // right, middle, left
export const SHOULDER = pavementEdge() - 1.75;
const BARRIER = 0.3, RAIL = guardrailLat() - 0.08;
const TRACK = 0.78;
/** The rail: soft at first, and past 40 cm the posts and the ground behind it hold. */
export const RAIL_METAL = { y0: 22e3, k: 70e3, hard: 0.4, kh: 4000e3 };

/** The one or two bodies of a vehicle, in the game's own sizes. */
function bodiesOf(variant) {
  const V = VARIANTS[variant];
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
  const m = massOf({ len: V.len }), heavy = V.type === 'truck';
  const f = V.len / 2 - 0.82, r = -(V.len / 2 - 0.78);
  const w = [];
  for (const s of [1, -1]) w.push([s * TRACK, f, m / 4, true], [s * TRACK, r, m / 4]);
  return { list: [new Body({ len: V.len, width: V.width, m, wheels: w, metal: heavy ? 'heavy' : 'car' })] };
}

/** One vehicle: its bodies and whoever is at the wheel. */
class Car {
  constructor(world, o) {
    this.variant = o.variant || 'hatch';
    const made = bodiesOf(this.variant);
    this.bodies = made.list;
    this.body = made.list[0];
    this.trailerMid = made.trailerMid;
    this.name = o.name || '';
    this.role = o.role || 'traffic'; // me, struck, traffic
    this.lat = o.lat ?? LANE[o.lane ?? 0]; // where it wants to be
    this.lane = this.lat;
    this.v0 = (o.kmh ?? 100) * KMH;
    this.cruise = this.v0;
    this.react = o.react ?? 0.9;
    this.script = o.script || null;
    this.look = o.look || {};
    this.state = 'drive'; // drive, knock (to the shoulder), wreck
    this.brake = false;
    this.ind = 0;
    this.hazard = false;
    this.engine = true;
    this.throttle = 0.35;
    this.past = [];
    this.stood = 0;
    this.token = false;
    const b = this.body;
    b.yaw = o.yaw || 0;
    b.trig();
    b.x = -(o.at ?? this.lat);
    b.z = o.z || 0;
    if (made.hinge) {
      world.hinge(b, made.hinge[0], this.bodies[1], made.hinge[1]);
      this.bodies[1].x = b.x;
      this.bodies[1].z = b.z + made.hinge[0][1] - made.hinge[1][1];
    }
    for (const q of this.bodies) {
      q.vx = this.v0 * b.s;
      q.vz = this.v0 * b.c;
      q.car = this;
      world.add(q);
    }
  }
  get z0() { return Math.min(...this.bodies.map((b) => b.z - b.half()[1])); }
  get z1() { return Math.max(...this.bodies.map((b) => b.z + b.half()[1])); }
  get standing() { return this.body.speed < 0.3; }

  /** Steer to a place across the road: aim at a point ahead. */
  steerTo(lat, ahead = 0.9, most = 0.5) {
    const b = this.body, v = b.speed, Ld = Math.max(5.5, v * ahead);
    const a = wrapAngle(Math.atan2(-lat - b.x, Ld) - b.yaw);
    b.steer += clamp(clamp(Math.atan((2 * 2.8 * Math.sin(a)) / Ld), -most, most) - b.steer, -1.6 * H, 1.6 * H);
  }
}

export const CASES = [
  { id: 1, name: 'Into the back', note: 'a car 50 slower' },
  { id: 2, name: 'Half off centre', note: 'the same, half a car across' },
  { id: 3, name: 'Into a lorry', note: 'also 50 slower' },
  { id: 4, name: 'Side swipe', note: 'changing lane into a car' },
  { id: 5, name: 'Clipped from behind', note: 'a car cuts in and catches your rear corner' },
  { id: 6, name: 'Barrier', note: 'at a shallow angle' },
  { id: 7, name: 'Rail and back', note: 'off the rail, across the lanes' },
  { id: 8, name: 'Queue touch', note: '5 km/h' },
  { id: 9, name: 'Free driving', note: 'the car ahead brakes hard' },
];

const PAINT = [0x8d9296, 0x1a1b1d, 0xe9eaea, 0x1d2b4d, 0x5b5f63, 0x8e1c1c, 0x2e5aa8, 0x7a6a55];

export class Scene {
  constructor(id, { wet = false, round = 0 } = {}) {
    this.id = id;
    this.wet = wet;
    this.rail = new Wall({ x: -RAIL, side: -1, ...RAIL_METAL, rub: 0.22, name: 'rail' });
    this.concrete = new Wall({ x: -BARRIER, side: 1, rub: 0.3, name: 'barrier' });
    this.world = new World({ wet, walls: [this.rail, this.concrete], grassLat: pavementEdge() });
    this.rng = mulberry32(700 + id * 17 + round * 101);
    this.cars = [];
    this.events = []; // { t, kind, ... } for the picture and the sound
    this.t = 0;
    this.ended = false; // a heavy crash: this drive is over
    this.seen = 0;
    this.crashAt = null;
    this.keys = { steer: 0, throttle: 0, brake: 0 };
    this.build();
  }
  add(o) {
    const car = new Car(this.world, o);
    car.no = this.cars.length;
    this.cars.push(car);
    return car;
  }

  build() {
    const R = this.rng, id = this.id, queue = id === 8;
    const me = { role: 'me', variant: 'estate', kmh: 100, lane: 0, look: { color: 0x23344d, lights: 'std' }, react: 0.8 };
    const other = { role: 'struck', lane: 0, look: { color: 0x9a1f1a, lights: 'modern' } };
    if (id === 1) { this.me = this.add(me); this.add({ ...other, variant: 'hatch', kmh: 50, z: 34, at: LANE[0] - 0.12 }); }
    if (id === 2) { this.me = this.add(me); this.add({ ...other, variant: 'sedan', kmh: 50, z: 34, lat: LANE[0] - 0.92 }); }
    if (id === 3) { this.me = this.add(me); this.add({ ...other, variant: 'truck', kmh: 50, z: 41, look: { color: 0x1f3d7a } }); }
    if (id === 4) {
      this.me = this.add({ ...me, lane: 1, script: (c, t) => { if (t > 1.2 && !this.crashAt) { c.lat = LANE[0] + 0.8; c.ind = 1; c.sharp = 0.75; } else if (this.crashAt) { c.lat = LANE[1]; c.sharp = 1.6; } } });
      this.add({ ...other, variant: 'suv', kmh: 97, z: 1.4 });
    }
    if (id === 5) {
      this.me = this.add({ ...me, lane: 1 });
      this.add({ ...other, variant: 'sedan', kmh: 128, lane: 2, z: -21, script: (c, t) => { if (t > 0.95 && !this.crashAt) { c.lat = LANE[1] + 0.6; c.ind = 1; c.sharp = 0.62; } } });
    }
    if (id === 6) this.me = this.add({ ...me, lane: 2, script: (c, t) => { if (t > 1 && !this.crashAt) c.hold = 0.12; } });
    if (id === 7) {
      this.me = this.add({ ...me, lane: 0, script: (c, t) => {
        if (t > 1 && !this.crashAt) c.hold = -0.14;
        // the fright: a yank at the wheel, too much of it
        if (!this.crashAt || c.state !== 'drive') return;
        const d = t - this.crashAt;
        const yank = this.wet ? 1.7 : 1.2;
        c.panic = d < yank + 1;
        c.wheel = d < 0.12 ? null : d < yank ? 0.34 : c.panic ? -0.3 : null;
        if (!c.panic) this.set(c, 'knock', 0);
      } });
    }
    if (id === 8) { this.me = this.add({ ...me, kmh: 5, script: (c, t) => { c.creep = t < 20 && !this.crashAt; } }); this.add({ ...other, variant: 'hatch', kmh: 0, z: 8.2 }); }
    if (id === 9) { this.me = this.add({ ...me, kmh: 98 }); this.add({ ...other, variant: 'sedan', kmh: 100, z: 36 }); this.next = 5 + R() * 5; }
    this.struck = this.cars[1] || null;

    // the traffic: stand-ins, a few in each lane, behind and a little ahead
    const kinds = ['hatch', 'estate', 'suv', 'sedan', 'van', 'hatch'];
    let k = 0;
    const put = (lane, z, kmh, variant) => this.add({
      variant: variant || kinds[k % 6], lane, z, kmh: kmh ?? 100 + (lane - 1) * 6 + R() * 6, react: 0.6 + R() * 0.6,
      look: { color: PAINT[(k++ * 5 + id) % 8], lights: ['std', 'modern', 'bar', 'eco'][k % 4] },
    });
    if (queue) {
      for (const [lane, z] of [[0, 16], [0, 24.5], [0, -9], [0, -17], [1, -13], [1, -4.6], [1, 4], [1, 12.4], [1, 21], [2, -15], [2, -6], [2, 2.5], [2, 11], [2, 20]]) put(lane, z + R() * 0.8, 0);
      for (const c of this.cars) if (c !== this.me) { c.hold0 = 7 + Math.max(0, 30 - c.body.z) * 0.12; c.cruise = 14 * KMH; }
      this.me.cruise = 14 * KMH;
      return;
    }
    const mine = this.me.lane;
    for (const lane of [0, 1, 2]) {
      const own = Math.abs(LANE[lane] - mine) < 1;
      for (let i = 0; i < 4; i++) {
        const z = own ? -78 - i * 44 : (lane === 2 ? -64 : -92) - i * 47;
        put(lane, z - R() * 12 - (this.wet ? 28 + i * 8 : 0), null, lane === 0 && i === 1 ? 'rigid' : undefined);
      }
    }
    if (id !== 7) put(id === 6 ? 0 : 2, 95, 108);
    put(id === 4 || id === 3 ? 2 : 1, 130, 100);
  }

  // ------------------------------------------------------------------ one step of 1/240 s
  step() {
    const W = this.world;
    this.t = W.t;
    if (this.id === 9) this.free();
    for (const c of this.cars) {
      if (c.script) c.script(c, this.t);
      this.drive(c);
    }
    W.step();
    this.judge();
  }

  /** Case 9: the car ahead brakes hard now and then. */
  free() {
    const s = this.struck, t = this.t;
    if (s.state !== 'drive' || this.ended) return;
    if (t > this.next) {
      s.slam = t + 1.6 + this.rng() * 1.6;
      this.next = t + 12 + this.rng() * 9;
    }
    // it stays a sporting distance ahead
    const gap = s.z0 - this.me.z1;
    s.v0 = clamp(this.me.body.along + (gap < 24 ? 3 : gap > 45 ? -4 : 0), 60 * KMH, 125 * KMH);
  }

  /** What the car in front of `c` is doing, as `c` saw it a moment ago. */
  ahead(c) {
    const b = c.body, back = Math.round(c.react / 0.05);
    const latNow = -b.x, hw = b.half()[0] + 0.3;
    const lo = Math.min(latNow, c.token ? latNow : c.lat) - hw, hi = Math.max(latNow, c.token ? latNow : c.lat) + hw;
    let gap = Infinity, v = 0, who = null;
    for (const o of this.cars) {
      if (o === c || o.z1 < b.z) continue;
      for (const q of o.bodies) {
        const [hx, hz] = q.half();
        if (-q.x - hx > hi || -q.x + hx < lo) continue;
        const p = o.past[Math.max(0, o.past.length - 1 - back)];
        const seen = p ? p.v : q.vz, gone = p ? (o.past.length - 1 - Math.max(0, o.past.length - 1 - back)) * 0.05 : 0;
        const at = p ? p.z0 + (q.z - hz - o.z0) + seen * gone : q.z - hz;
        // nobody drives into what is right before the bumper, however slowly they looked
        const g = Math.min(at, q.z - hz + 4) - c.z1;
        if (q.z + hz < c.z1 - 1) continue;
        // on the way round it: the place beside it is known to be free
        if (c.token && o.state !== 'drive' && g > 1) continue;
        if (g < gap) { gap = g; v = seen; who = o; }
      }
    }
    return { gap, v, who };
  }

  drive(c) {
    const b = c.body, dry = this.wet ? 0.65 : 1;
    if (Math.round(this.t / H) % 12 === 0) {
      c.past.push({ z0: c.z0, v: b.vz });
      if (c.past.length > 40) c.past.shift();
    }
    if (c.state === 'wreck') {
      // nobody drives this any more: the wheels block as fast as a foot and a bent wing allow
      const lock = this.t - c.hitT < 0.12 ? b.lock : Math.min(1, b.lock + H / 0.22);
      for (const q of c.bodies) { q.lock = lock; q.acc = 0; }
      c.engine = false;
      c.throttle = 0;
      c.brake = b.speed > 0.2 && this.t - c.hitT < 6;
      if (c.standing) { c.stood += H; if (c.stood > 0.7) c.hazard = true; }
      return;
    }
    if (c.role === 'me' && this.id === 9 && !this.ended) {
      const k = this.keys, v = b.along;
      const most = 0.45 / (1 + (v / 9) ** 2);
      b.steer += clamp(k.steer * most - b.steer, -0.9 * H, 0.9 * H);
      b.acc = k.brake ? -9 * k.brake : k.throttle * Math.min(3.4, 78 / Math.max(v, 8)) - 0.0004 * v * v - (k.throttle ? 0 : 0.25);
      if (k.brake && v < 0.3) b.acc = -3;
      c.throttle = k.throttle;
      c.brake = k.brake > 0.05;
      return;
    }

    let v0 = c.v0, lat = c.lat, s0 = 2.5, T = this.wet ? 1.6 : 1.25;
    if (c.hold0 != null) v0 = this.t > c.hold0 && !this.ended ? c.cruise : 0;
    if (c.role === 'me' && this.id === 8) v0 = c.creep ? 5 * KMH : this.t > (this.crashAt ?? 0) + 4 ? c.cruise : 0;
    if (c.state === 'knock') {
      // off to the shoulder with the hazards on
      const since = this.t - c.hitT;
      c.hazard = since > 0.9;
      if (since > 1.4) { lat = SHOULDER; v0 = Math.abs(-b.x - SHOULDER) < 0.8 ? 0 : Math.min(c.v0, 60 * KMH); }
      else v0 = b.along - 3;
    }
    const a = this.ahead(c);
    const W = this.wreck;
    if (W && c.state === 'drive' && c !== this.me) {
      const toIt = W.z0 - c.z1, by = c.z0 - W.z1;
      if (by > 14) { c.v0 = v0 = c.cruise; c.token = false; if (by > 30) c.lat = lat = c.lane; }
      else if (toIt < 90) {
        // slowly past, everyone looking
        v0 = Math.min(v0, toIt < 25 ? 22 * KMH : 45 * KMH);
        if (toIt < 45 && b.speed < 9) this.zip(c, W);
        lat = c.lat;
        if (c.token) v0 = Math.min(v0, 13 * KMH);
      }
      if (a.who && a.who.state !== 'drive') s0 = c.token ? 1 : 12;
    }
    // the game's follower model, with the brake pedal's own limit
    const v = Math.max(0, b.along);
    const want = s0 + Math.max(0, v * T + (v * (v - Math.max(0, a.v))) / (2 * Math.sqrt(1.4 * 2.6)));
    let acc = v0 > 0.05 ? 1.4 * (1 - (v / v0) ** 4) : -2.2;
    if (a.gap < 250 && !(c.role === 'me' && !this.crashAt) && !(c.role === 'struck' && !this.crashAt)) acc = Math.min(acc, 1.4 * (1 - (v / Math.max(v0, 0.1)) ** 4) - 1.4 * (want / Math.max(a.gap, 0.4)) ** 2);
    if (c.slam && this.t < c.slam) acc = -8.2;
    // up to the hit, and a moment after, your own car keeps on: nobody was looking
    if (c.role === 'me' && (!this.crashAt || this.t < this.crashAt + 0.4) && this.id !== 8) acc = clamp((c.v0 - v) * 0.8, -0.5, 0.8);
    if (c.panic) acc = -2;
    acc = clamp(acc, -8.4 * dry, 2);
    if (v < 0.25 && acc < 0.05) acc = -2;
    c.brake = acc < (c.brake ? -0.4 : -0.9) || (v < 0.25 && acc < 0);
    c.throttle = clamp(acc / 2 + 0.2, 0, 1);
    for (const q of c.bodies) q.acc = acc;
    if (c.wheel != null) b.steer += clamp(c.wheel - b.steer, -1.1 * H, 1.1 * H);
    else if (c.hold != null && !this.crashAt) { const dy = c.hold - b.yaw; b.steer += clamp(clamp(dy * 0.5 - b.w * 0.1, -0.06, 0.06) - b.steer, -0.4 * H, 0.4 * H); }
    else c.steerTo(lat, c.state === 'knock' ? 2.4 : c.sharp ?? (c.token ? 0.8 : 1.5));
    if (c.state === 'drive' && c !== this.me && c.role !== 'struck') {
      const off = lat - -b.x;
      c.ind = Math.abs(off) > 1.2 ? Math.sign(off) : 0;
    } else if (this.crashAt && c.state === 'drive') c.ind = 0;
  }

  /** One car at a time finds a way past. */
  zip(c, W) {
    const hw = c.body.hw + 0.4, lat = -c.body.x;
    const free = (x) => x - hw > BARRIER + 0.1 && x + hw < RAIL - 0.1 && W.spans.every(([p, q]) => x + hw < p || x - hw > q);
    if (free(c.lat) && Math.abs(c.lat - lat) < 0.4) { c.token = false; return; }
    if (c.token) return;
    let to = null;
    for (const x of [...LANE, SHOULDER]) if (free(x) && (to == null || Math.abs(x - lat) < Math.abs(to - lat))) to = x;
    if (to == null) for (let x = BARRIER + 1; x < RAIL - 1; x += 0.1) if (free(x) && (to == null || Math.abs(x - lat) < Math.abs(to - lat))) to = x;
    if (to == null) return;
    if (free(c.lat)) return;
    // the first in line goes, when the gap beside it is there and nobody else is on the way over
    for (const o of this.cars) {
      if (o === c || o.state !== 'drive' || o === this.me) continue;
      if (o.token && o.z0 < W.z1) return;
      const olat = -o.body.x, same = Math.abs(olat - lat) < 1.6, there = (!same && olat > Math.min(lat, to) - 2.4 && olat < Math.max(lat, to) + 2.4) || Math.abs(o.lat - to) < 1;
      if (same && o.body.z > c.body.z && o.z1 < W.z1) return;
      if (there && o.z1 > c.z0 - 3 - o.body.speed * 1.8 && o.z0 < c.z1 + 7) return;
    }
    if (c.body.speed > 5) return;
    c.token = true;
    c.lat = to;
  }

  /** After the step: how hard were the hits, and what does that make of everyone? */
  judge() {
    const W = this.world;
    for (; this.seen < W.log.length; this.seen++) {
      const h = W.log[this.seen];
      const mine = [h.a.car, h.b?.car].includes(this.me);
      if (mine && this.crashAt == null) this.crashAt = this.t;
      this.events.push({ t: this.t, kind: 'hit', x: h.x, z: h.z, nx: h.nx, nz: h.nz, a: h.a, b: h.b || null, wall: h.wall?.name || null, dv: Math.max(h.dvA, h.b && !h.wall ? h.dvB : 0), mine, dvMine: h.a.car === this.me ? h.dvA : h.b?.car === this.me ? h.dvB : 0, closing: h.closing });
    }
    for (const c of this.cars) {
      const dv = Math.max(...c.bodies.map((b) => b.dv));
      if (dv > DEGREE.heavy && c.state !== 'wreck') this.set(c, 'wreck', dv);
      else if (dv > DEGREE.knock && c.state === 'drive' && !c.panic) {
        // (in free driving you decide for yourself what to do with a dented car)
        if (c === this.me && this.id === 9) { if (!c.dented) this.events.push({ t: this.t, kind: 'dented', car: c, dv }); c.dented = true; }
        else this.set(c, 'knock', dv);
      }
      // thrown right round, or stopped across the road: that is the end of driving too
      const b = c.body, off = Math.abs(wrapAngle(b.yaw));
      if (c.state !== 'wreck' && this.crashAt != null && c.bodies.some((q) => q.worst > 0.3) && off > 1.0) this.set(c, 'wreck', dv);
    }
    // the lorry a car ran into: its driver stops, on the shoulder if they can
    const heavy = this.cars.filter((c) => c.state === 'wreck');
    if (heavy.length) {
      const s = this.struck;
      if (s && s.state === 'drive' && s.bodies.some((b) => b.worst > 0.3)) this.set(s, 'knock', 0);
    }
    if (Math.round(this.t / H) % 24 === 0) this.look();
    if (this.me.state === 'wreck' && !this.ended) { this.ended = true; this.events.push({ t: this.t, kind: 'end' }); }
    if (this.ended && this.restAt == null && this.me.body.speed < 0.05) { this.restAt = this.t; this.events.push({ t: this.t, kind: 'rest' }); }
    this.recycle();
  }
  set(c, state, dv) {
    c.state = state;
    c.hitT = this.t;
    c.hitDv = dv;
    c.wheel = null;
    c.panic = false;
    c.ind = 0;
    this.events.push({ t: this.t, kind: state, car: c, dv });
  }

  /** What the drivers behind see lying across the road. */
  look() {
    const list = this.cars.filter((c) => c.state === 'wreck' && c.body.speed < 9);
    if (!list.length) { this.wreck = null; return; }
    for (const c of this.cars) if (c.state === 'knock' && c.standing) list.push(c);
    const spans = [];
    for (const c of list) for (const b of c.bodies) { const [hx] = b.half(); spans.push([-b.x - hx, -b.x + hx]); }
    this.wreck = { z0: Math.min(...list.map((c) => c.z0)), z1: Math.max(...list.map((c) => c.z1)), spans };
  }

  /** The road stays busy: who has gone far ahead comes back at the end of the queue. */
  recycle() {
    if (!this.wreck || Math.round(this.t / H) % 60) return;
    for (const c of this.cars) {
      if (c.state !== 'drive' || c === this.me || c.role === 'struck' || c.bodies.length > 1 || c.z0 < this.wreck.z1 + 190) continue;
      const lane = LANE[Math.floor(this.rng() * 3)];
      let z = this.wreck.z0 - 230;
      for (const o of this.cars) if (Math.abs(-o.body.x - lane) < 2 && o.z0 < z + 30) z = Math.min(z, o.z0 - 30);
      const b = c.body;
      Object.assign(b, { x: -lane, z, yaw: 0, vx: 0, vz: 16, w: 0, steer: 0 });
      b.trig();
      Object.assign(c, { lane, lat: lane, token: false, past: [], v0: c.cruise });
      c.moved = (c.moved || 0) + 1;
    }
  }
}

/** Run a case on its own. `until(scene)` stops it. */
export function run(id, { wet = false, secs = 40, each = null, round = 0 } = {}) {
  const s = new Scene(id, { wet, round });
  const n = Math.round(secs / H);
  for (let i = 0; i < n; i++) {
    s.step();
    if (each && each(s, i) === false) break;
  }
  return s;
}
export { G, H, KMH };
