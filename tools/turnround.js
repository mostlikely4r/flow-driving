// F-72: slow steering, real-angle contact, and turning round on the N-road.
//
//   npm run turnround                 everything, three seeds
//   npm run turnround -- seeds=4 v=1  one seed, with the turn step by step
//
// Four parts. Steering: full lock near walking pace is a real car's circle, a
// tap stays small, nothing jumps between, and from CONFIG.slowSteer.fromKmh up
// it is exactly the old formula. Contact: a car of your own direction touches
// you when the two boxes touch, whatever your heading, and never before. The
// turn: a driver with yes/no keys turns round in the road with cars coming from
// both sides. Standing: parked across the road, both directions stop for you.
import { CONFIG } from '../src/config.js';
import { Player, REAR_AXLE, steerCurvature, keySteer, slowShare } from '../src/player.js';
import { createSim, stepSim, drainEvents, placeOnNroad } from '../src/session.js';
import { bodyBoxes } from '../src/roundabout.js';
import { pedalStep } from '../src/input.js';
import { laneLat } from '../src/layout.js';
import { KMH, clamp, wrapAngle, mulberry32 } from '../src/util.js';
import { steerKeys } from './lib/keys.js';
import { touch } from './lib/boxes.js';
import { carGeometry } from '../src/carBody.js';
import { refine } from '../src/crashDents.js';
import { turnKeys } from './lib/turn.js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const seeds = String(args.seeds || '1,2,3').split(',').map(Number);
const verbose = args.v != null;
const failures = [];
const fail = (m) => failures.length < 40 && failures.push(m);
const dt = 1 / 60;

// ---------------------------------------------------------------- steering
function steering() {
  const c = CONFIG.slowSteer;
  const old = (steer, v, latMax) => clamp((steer * latMax) / Math.max(Math.abs(v), 8) ** 2, -0.2, 0.2);
  for (let kmh = c.fromKmh; kmh <= 200; kmh += 0.5) for (const x of [-1, -0.6, 0.1, 0.35, 1]) {
    const v = kmh * KMH;
    const key = steerCurvature(keySteer(x, slowShare(v)), v, false);
    if (key !== old(x * Math.abs(x) * 0.6 + x * 0.4, v, CONFIG.keyboardLatAccel)) fail(`steering: the keyboard changed at ${kmh} km/h`);
    if (steerCurvature(x, v, true) !== old(x, v, 6)) fail(`steering: the gamepad changed at ${kmh} km/h`);
  }
  const R = (kmh, analog) => 1 / steerCurvature(1, kmh * KMH, analog);
  for (const analog of [false, true]) {
    if (Math.abs(R(5, analog) - c.radius) > 0.01) fail(`steering: full lock at 5 km/h is a ${R(5, analog).toFixed(1)} m radius`);
    let last = 0;
    for (let kmh = 0; kmh <= 130; kmh += 0.25) {
      const r = R(kmh, analog);
      if (r < last - 1e-9) fail(`steering: the circle gets tighter with speed at ${kmh} km/h`);
      if (last && r > last * 1.06) fail(`steering: a jump at ${kmh} km/h`);
      last = r;
    }
  }
  // a key held for a while, at 12 km/h: how far the car has turned a second later
  const held = (s) => {
    const p = new Player(flat);
    Object.assign(p, { x: 0, z: 0, yaw: 0, s: 0, v: 12 * KMH, net: PLAIN });
    let k = 0;
    for (let t = 0; t < s + 1; t += 1 / 120) {
      p.v = 12 * KMH;
      p.update(1 / 120, { steer: t < s ? 1 : 0, throttle: 0, brake: 0, analog: false }, NONE);
      k = Math.max(k, p.kappa);
    }
    return { k, yaw: Math.abs(p.yaw) * 57.3 };
  };
  const assist = CONFIG.steeringAssist;
  CONFIG.steeringAssist = 0;
  const tap = held(0.12), hold = held(1.4); // (hands need over a second for full lock, F-88)
  CONFIG.steeringAssist = assist;
  if (tap.yaw > 3) fail(`steering: a tap at 12 km/h turns the car ${tap.yaw.toFixed(1)}°`);
  if (hold.k < 0.98 / c.radius) fail(`steering: holding the key 1.4 s only reaches a ${(1 / hold.k).toFixed(1)} m radius`);
  console.log(`steering: full lock on the keyboard ${[5, 15, 20, 25, 30, 40, 50, 80].map((k) => `${k}: ${R(k, false).toFixed(1)} m`).join(', ')}`);
  console.log(`          on a gamepad ${[5, 15, 20, 25, 30, 40, 50, 80].map((k) => `${k}: ${R(k, true).toFixed(1)} m`).join(', ')}; a tap at 12 km/h turns ${tap.yaw.toFixed(1)}°, 1.4 s held ${hold.yaw.toFixed(0)}°`);
}

/** F-88: the front wheels steer and the rear ones follow: nothing turns about the car's middle. */
function axles() {
  const assist = CONFIG.steeringAssist;
  CONFIG.steeringAssist = 0;
  const run = (kmh, secs, ctl = {}) => {
    const p = new Player(flat);
    Object.assign(p, { x: 0, z: 0, yaw: 0, s: 0, v: kmh * KMH, net: PLAIN, reversing: kmh < 0 });
    const at = (d) => [p.x + Math.sin(p.yaw) * d, p.z + Math.cos(p.yaw) * d];
    const o = { p, rear: 0, front: 0, lean: 0 }; // the widest angle between each axle's way and where its wheels point
    for (let t = 0; t < secs; t += 1 / 120) {
      p.v = kmh * KMH;
      const yaw = p.yaw, r = at(-REAR_AXLE), f = at(3.2 - REAR_AXLE);
      p.update(1 / 120, { steer: 1, throttle: 0, brake: 0, analog: false, reverse: kmh < 0, ...ctl }, NONE);
      const way = (a, b) => kmh > 0 ? Math.atan2(b[0] - a[0], b[1] - a[1]) : Math.atan2(a[0] - b[0], a[1] - b[1]);
      const mid = yaw + wrapAngle(p.yaw - yaw) / 2;
      if (kmh) {
        o.rear = Math.max(o.rear, Math.abs(wrapAngle(way(r, at(-REAR_AXLE)) - mid)));
        if (t > secs - 0.3) o.front = Math.abs(wrapAngle(way(f, at(3.2 - REAR_AXLE)) - mid - p.wheelAngle));
      }
    }
    return o;
  };
  const deg = (x) => (x * 57.3).toFixed(1);
  for (const kmh of [8, -8]) {
    const o = run(kmh, 3);
    if (o.rear > 0.02) fail(`axles: at ${kmh} km/h the rear wheels slide ${deg(o.rear)}° sideways`);
    if (o.front > 0.03) fail(`axles: at ${kmh} km/h the front wheels go ${deg(o.front)}° beside where they point`);
  }
  const still = run(0, 2).p;
  if (still.x || still.z || still.yaw) fail('axles: turning the wheel at a standstill moves the car');
  if (still.wheelAngle > -0.4) fail('axles: at a standstill the front wheels do not turn');
  const fast = run(100, 2);
  if (fast.rear > 0.03) fail(`axles: at 100 km/h the tail slides out ${deg(fast.rear)}°`);
  if (!(fast.p.body.roll < -0.015)) fail(`axles: turning right at 100 km/h the body leans ${deg(-fast.p.body.roll)}° left`);
  console.log(`axles: rear wheels slip ${deg(run(8, 3).rear)}° at 8 km/h, ${deg(run(40, 3).rear)}° at 40, ${deg(fast.rear)}° at 100; the body leans ${deg(-fast.p.body.roll)}° at 100`);
  CONFIG.steeringAssist = assist;
  // the body that can dent (yours, always) still knows its wheels: four that roll, two that steer, and nothing else
  for (const body of ['estate', 'far:estate']) {
    const g = refine(carGeometry(body, false, 'near')), w = g.attributes.aWheel, part = g.attributes.aPart;
    if (!w || w.count !== g.attributes.position.count) { fail(`axles: the ${body} that can dent has lost its wheels`); continue; }
    const at = new Set(), steer = new Set();
    for (let i = 0; i < w.count; i++) {
      const k = `${w.getX(i).toFixed(2)},${w.getY(i).toFixed(2)}`;
      if ((w.getZ(i) > 0) !== (part.getX(i) === 1) || (w.getW(i) > 0.5 && !(w.getZ(i) > 0))) { fail(`axles: a part of the ${body} that is no wheel turns like one`); break; }
      if (w.getZ(i) > 0) at.add(k);
      if (w.getW(i) > 0.5) steer.add(k);
    }
    if (at.size !== 4 || steer.size !== 2) fail(`axles: the ${body} has ${at.size} wheels, ${steer.size} of them steered`);
  }
}

/** A straight road and nobody on it. */
const flat = {
  sample: (s, o = {}) => Object.assign(o, { x: 0, z: s, h: 0, k: 0, tx: 0, tz: 1, nx: -1, nz: 0 }),
  toWorld: (s, lat, o = {}) => Object.assign(o, { x: -lat, z: s, h: 0, k: 0 }),
  project: (x, z, g, o = {}) => Object.assign(o, { s: z, lat: -x, h: 0, k: 0 }),
};
/** Asphalt wherever you go, without barriers. */
const PLAIN = { surface: () => ({ kind: 'asphalt', y: 0, lane: 0, occ: [0] }) };
const NONE = { vehicles: [], lanes: [], closures: [] };

// ---------------------------------------------------------------- contact
function contact() {
  const rng = mulberry32(72);
  let hits = 0, wrong = 0;
  for (let i = 0; i < 20000; i++) {
    const p = new Player(flat);
    const u = 1000, lat = 5;
    const yaw = i % 4 ? rng() * Math.PI * 2 : (rng() - 0.5) * 0.4;
    Object.assign(p, { x: -lat, z: u, s: u, u, lat, latLocal: lat, yaw, roadH: 0, v: 5 });
    const veh = { u: u + (rng() - 0.5) * 16, latLocal: lat + (rng() - 0.5) * 9, len: rng() < 0.3 ? 12 : 4.5, width: rng() < 0.3 ? 2.5 : 1.8, v: 8 };
    const box = (o) => ({ x: -o.latLocal, z: o.u, yaw: 0, len: o.len, width: o.width });
    const me = () => ({ x: p.x, z: p.z, yaw: p.yaw, len: p.len, width: p.width });
    const real = touch(me(), box(veh));
    const was = { x: p.x, z: p.z, vu: veh.u };
    p.collide({ vehicles: [veh], lanes: [], closures: [] });
    const felt = p.x !== was.x || p.z !== was.z || veh.u !== was.vu;
    if (real) hits++;
    // (the slack is measured differently along the length: 6 cm either way is a graze)
    if (real !== felt) {
      const slack = (d) => touch({ ...me(), x: was.x, z: was.z, len: p.len + d, width: p.width + d }, { ...box({ ...veh, u: was.vu }) });
      if (slack(-0.12) || !slack(0.12)) wrong++;
    }
  }
  if (wrong) fail(`contact: ${wrong} of 20000 placements touch where the boxes do not, or the other way round`);
  // side by side at 90°, a car creeping past must not turn you back along the road
  const p = new Player(flat);
  Object.assign(p, { x: -5, z: 1000, s: 1000, u: 1000, lat: 5, latLocal: 5, yaw: Math.PI / 2, roadH: 0, v: 0 });
  const veh = { u: 1000 - (4.5 + p.width) / 2 + 0.02, latLocal: 5, len: 4.5, width: 1.8, v: 0.5 };
  p.collide({ vehicles: [veh], lanes: [], closures: [] });
  if (Math.abs(p.yaw - Math.PI / 2) > 1e-9) fail(`contact: a touch at 90° turned the car ${((p.yaw * 57.3) - 90).toFixed(0)}°`);
  console.log(`contact: 20000 placements, ${hits} of them touching, ${wrong} judged wrong`);
}

// ---------------------------------------------------------------- the N-road
function setUp(seed, dir) {
  const sim = createSim({ seed, timeOfDay: 'day', scenario: 'nroad' });
  drainEvents(sim);
  const p = sim.player;
  stepSim(sim, dt, { steer: 0, throttle: 0, brake: 0, analog: false });
  const E = placeOnNroad(sim, { s: 1100, dir, kmh: 50 });
  p.cc.on = false;
  // cars from both sides, close enough to matter and far enough to stop
  const live = sim.net.live.get(E);
  for (const d of [1, -1]) {
    const tr = live.tr[d];
    const near = tr.vehicles.filter((v) => Math.abs(d * v.u - p.s) < 160);
    for (const v of near) {
      tr.vehicles.splice(tr.vehicles.indexOf(v), 1);
      tr.onRemove(v);
    }
    for (const back of [95, 125]) tr.insertAt(p.s - d * back, 0, ...tr.randomTypeVariant(back > 100 ? 1 : 0));
  }
  return { sim, p, E, live };
}

/** The cars closest by, for a trace. */
function near(sim) {
  const p = sim.player, out = [];
  sim.net.eachCar((car, poseAt, tr) => {
    const q = poseAt(0);
    if (Math.hypot(q.x - p.x, q.z - p.z) < 14 && tr) out.push(`${car.type} dir ${tr.dir} ahead ${(p.dir * (tr.dir * car.u - p.s)).toFixed(1)} v ${car.v.toFixed(1)} acc ${car.acc.toFixed(1)}`);
  });
  return out.join(' | ');
}

/** The worst that happened between you and every car near: boxes inside each other, crashes, and how many stood waiting. */
function watch(sim, T) {
  const p = sim.player;
  for (const ev of drainEvents(sim)) if (ev.type === 'crash') {
    T.crashes++;
    if (verbose && T.crashes < 4) console.log(`  crash ${JSON.stringify(ev)} yaw ${(p.yaw - p.roadH).toFixed(2)} s ${p.s.toFixed(1)} lat ${p.lat.toFixed(1)} v ${p.v.toFixed(1)} dir ${p.dir}: ${near(sim)}`);
  }
  const me = { x: p.x, z: p.z, yaw: p.yaw, len: p.len, width: p.width };
  sim.net.eachCar((car, poseAt, tr) => {
    const q = poseAt(0);
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d > 60) return;
    if (car.v < 0.3 && tr) T.waited.add(tr.dir * 1e6 + car.id);
    for (const b of bodyBoxes(car, poseAt, [])) if (touch(me, b)) T.inside++;
    T.closest = Math.min(T.closest, d - (car.len + p.alongLen) / 2);
  });
}

/** Would the car touch another within `m` metres, forward or (negative) backward? */
function blocked(sim, m) {
  const p = sim.player;
  const me = { x: p.x + Math.sin(p.yaw) * m, z: p.z + Math.cos(p.yaw) * m, yaw: p.yaw, len: p.len, width: p.width };
  let hit = false;
  sim.net.eachCar((car, poseAt) => {
    const q = poseAt(0);
    if (Math.hypot(q.x - p.x, q.z - p.z) < 25) for (const b of bodyBoxes(car, poseAt, [])) if (touch(me, b)) hit = true;
  });
  return hit;
}

/** Seconds until the first oncoming car is here. */
function oncomingIn(sim, live) {
  const p = sim.player, tr = live.tr[-p.dir];
  let s = Infinity;
  for (const v of tr.vehicles) {
    const d = tr.dir * p.s - v.u;
    if (d > -8) s = Math.min(s, d / Math.max(5, v.v));
  }
  return s;
}

function turn(seed, dir) {
  const { sim, p, E, live } = setUp(seed, dir);
  const T = { crashes: 0, inside: 0, waited: new Set(), closest: 1e9 };
  const st = { thr: 0, brk: 0, thrHeld: 0, brkHeld: 0 };
  const tag = `turn seed ${seed}${dir < 0 ? ' back' : ''}`;
  const goal = wrapAngle(E.line.sample(p.s).h + (dir > 0 ? Math.PI : 0));
  const way = {};
  let t = 0, reach = 0, done = null;
  for (; t < 90; t += dt) {
    const left = wrapAngle(goal - p.yaw); // how far there is still to turn
    const ahead = E.line.toWorld(p.s - dir * clamp(6 + p.v * 0.8, 8, 26), -dir * E.C.off, {});
    const keys = turnKeys(way, p, {
      left, half: E.C.half, h: E.line.sample(p.s).h, go: oncomingIn(sim, live) > 5, front: blocked(sim, 1.2), back: blocked(sim, -1), steer: steerKeys(p, ahead),
    });
    if (way.leg === 'away') {
      if (Math.abs(-dir * p.lat - E.C.off) < 0.5 && Math.abs(left) < 0.05) done ??= t;
      if (done != null && t - done > 4) break;
    }
    reach = Math.max(reach, Math.abs(way.nose), Math.abs(way.tail));
    if (verbose && Math.round(t / dt) % 30 === 0) console.log(`  t ${t.toFixed(1)} ${way.leg} v ${(p.v / KMH).toFixed(0)} lat ${p.lat.toFixed(1)} left ${(left * 57.3).toFixed(0)}° dir ${p.dir} occ ${p.lanesOcc} closest ${T.closest.toFixed(1)}`);
    stepSim(sim, dt, { ...pedalStep(st, keys, dt), reverse: true });
    watch(sim, T);
  }
  console.log(`${tag}: round in ${done == null ? 'never' : `${done.toFixed(0)} s`}, reversing ${way.legs} time(s), out to ${reach.toFixed(1)} m from the middle, ${T.waited.size} cars stopped for it, collisions ${T.crashes}`);
  if (done == null) fail(`${tag}: not round after ${t.toFixed(0)} s (${way.leg})`);
  if (way.legs > 3) fail(`${tag}: ${way.legs} times in reverse`);
  if (T.crashes) fail(`${tag}: ${T.crashes} collisions`);
  if (T.inside) fail(`${tag}: a car was inside yours in ${T.inside} looks`);
}

function stand(seed, dir) {
  const { sim, p, E, live } = setUp(seed, dir);
  // across the middle of the road
  const w = E.line.toWorld(p.s, 0, {});
  Object.assign(p, { x: w.x, z: w.z, yaw: w.h + Math.PI / 2, v: 0, lat: 0, latLocal: 0 });
  const T = { crashes: 0, inside: 0, waited: new Set(), closest: 1e9 };
  for (let t = 0; t < 40; t += dt) {
    stepSim(sim, dt, { steer: 0, throttle: 0, brake: 1, analog: false });
    watch(sim, T);
  }
  const sides = new Set([...T.waited].map((k) => Math.sign(k)));
  console.log(`standing across, seed ${seed}${dir < 0 ? ' back' : ''}: ${T.waited.size} cars waiting on ${sides.size} side(s), nearest ${T.closest.toFixed(1)} m, collisions ${T.crashes}, car turned ${(Math.abs(wrapAngle(p.yaw - w.h - Math.PI / 2)) * 57.3).toFixed(0)}°`);
  if (sides.size < 2) fail(`standing seed ${seed}: only ${sides.size} direction(s) stopped`);
  if (T.crashes || T.inside) fail(`standing seed ${seed}: ${T.crashes} collisions, inside each other in ${T.inside} looks`);
  if (live.tr[1].vehicles.length + live.tr[-1].vehicles.length < 4) fail(`standing seed ${seed}: no traffic to stop`);
}

/** Across two lanes of the motorway the cars in both see you. */
function motorway() {
  const sim = createSim({ seed: 1, timeOfDay: 'day', scenario: 'junction' });
  const p = sim.player;
  const w = p.road.toWorld(p.s, (laneLat(0) + laneLat(1)) / 2, {});
  Object.assign(p, { x: w.x, z: w.z, yaw: w.h + Math.PI / 2, v: 0 });
  p.cc.on = false;
  stepSim(sim, dt, { steer: 0, throttle: 0, brake: 1, analog: false });
  if (!(p.lanesOcc.includes(0) && p.lanesOcc.includes(1))) fail(`motorway: across lanes 0 and 1 you are only seen in ${p.lanesOcc}`);
}

const t0 = Date.now();
steering();
axles();
contact();
motorway();
for (const s of seeds) for (const dir of [1, -1]) turn(s, dir);
for (const s of seeds) for (const dir of [1, -1]) stand(s, dir);
console.log(`\n${failures.length ? 'FAIL' : 'PASS'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
for (const f of failures) console.log('  ' + f);
process.exit(failures.length ? 1 : 0);
