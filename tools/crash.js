// F-70 slice 1, headless: your own crash on the game's own road and in its own traffic.
// Usage: npm run crash            every part
//        node tools/crash.js hits handover fault tunnel after quiet ends     only these parts
//   hits      the crash test's cases 1-8 (spikes/crash), staged on a straight and in a bend: the same degree and speeds
//   handover  place and speed never jump, going into a crash and coming out of it, and nothing goes through a wall
//   fault     whose mistake it was: one staged hit per rule, and three that are the traffic's
//   tunnel    in the tube (F-48) the walls are closer and hard, and a knocked car stops on the shoulder outside it
//   after     three minutes of traffic behind a crash, three seeds: nobody overlaps, no car gets lost
//   quiet     a drive without a crash is the same with and without all this, to the last digit
//   ends      thirty minutes of even driving in lane 0, twice: the traffic never runs into you
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { createSim, stepSim, drainEvents } from '../src/session.js';
import { journalHash } from '../src/journal.js';
import { CONFIG } from '../src/config.js';
import { KMH, wrapAngle } from '../src/util.js';
import { laneLat, guardrailLat } from '../src/layout.js';
import { touch } from './lib/boxes.js';
import { TUNNEL, railLatAt, innerLatAt, tunnelAt } from '../src/tunnel.js';
import { outerEdgeLine } from '../src/layout.js';

const PARTS = {};
const only = process.argv.slice(2);
let bad = 0;
const say = [];
const ok = (good, msg) => say.push([!!good, msg]);
const IDLE = { steer: 0, throttle: 0, brake: 0, analog: true };
const DT = 1 / 60;

/** An empty motorway with you in a lane, and these cars. */
function stage({ s = 3000, lane = 0, kmh = 100, vehicles = [], seed = 5, density = 0, fill = false, lanes = 3, closures = [] }) {
  CONFIG.splits = false;
  CONFIG.adaptiveCruise = false;
  const sim = createSim({
    seed: 7, timeOfDay: 'day', splits: false,
    scenario: { lanes, density, fill, fillClear: fill, seed, closures, player: { s, lane, kmh }, vehicles: vehicles.map((v, i) => ({ tag: `car ${i}`, type: 'car', ...v })) },
  });
  sim.journal.start({ kind: 'bot', player: sim.player });
  return sim;
}
const crashed = (sim) => sim.journal.data.events.filter((e) => e.type === 'crashed');
/** Put your car at an angle and a sideways speed, at road position s. */
function pose(p, { s = p.s, lat, yaw = 0, v, slide = 0, w = 0 }) {
  const q = p.road.toWorld(s, lat);
  Object.assign(p, { s, u: s, lat, latLocal: lat, x: q.x, z: q.z, yaw: q.h + yaw, v, vAlong: v, vLat: slide, spin: w });
  p.cc.on = false;
}
const road = createSim({ seed: 7, timeOfDay: 'day', splits: false, scenario: { lanes: 3, player: { s: 3000, lane: 0 }, vehicles: [] } }).road;
const place = (want) => { for (let s = 3000; ; s += 10) if ([-100, 0, 100, 200].every((d) => want(Math.abs(road.sample(s + d, {}).k)))) return s; };
const STRAIGHT = place((k) => k < 5e-5), BEND = place((k) => k > 3e-4);

// The test's own numbers, a tenth of a second before the hit (spikes/crash/drivers.js, dry), and what came of it.
// The degree is yours; `after`: your speed and the other's when the metal lets go.
const CASES = [
  { id: 1, name: 'into the back', me: { lat: 10.1, v: 27.66 }, o: { variant: 'hatch', lat: 10.063, v: 13.725, dz: 5.838 }, after: [71.8, 77], degree: 'heavy', dv: 28 },
  { id: 2, name: 'half off centre', me: { lat: 10.1, v: 27.66 }, o: { variant: 'sedan', lat: 9.18, v: 13.726, dz: 6.186 }, after: [72.7, 76.1], degree: 'heavy', dv: 27.3 },
  { id: 3, name: 'into a lorry', me: { lat: 10.1, v: 27.669 }, o: { type: 'truck', variant: 'truck', lat: 10.1, v: 13.744, dz: 17.539 }, after: [46.1, 52.5], degree: 'heavy', dv: 53.5 },
  { id: 4, name: 'side swipe', me: { lat: 7.635, yaw: -0.1384, v: 27.56, slide: -0.847, w: -0.0839 }, o: { variant: 'suv', lat: 10.1, v: 26.753, dz: -0.235 }, after: [98, 94.6], degree: 'touch', dv: 7.8 },
  { id: 5, name: 'clipped from behind', me: { lat: 6.6, v: 27.66 }, o: { variant: 'sedan', lat: 5.263, v: 34.88, latRate: 4.099, dz: -5.495 }, after: [113.2, 106.7], degree: 'knock', dv: 15.4 },
  { id: 6, name: 'barrier', me: { lat: 1.728, yaw: 0.1026, v: 27.619, slide: 0.251, w: 0.0315 }, after: [95.7], degree: 'knock', dv: 12.2 },
  { id: 7, name: 'rail', me: { lat: 14.57, yaw: -0.1357, v: 27.615, slide: -0.056 }, after: [92.7], degree: 'knock', dv: 10 },
  { id: 8, name: 'queue touch', me: { lat: 10.1, v: 1.359 }, o: { variant: 'hatch', lat: 10.1, v: 0, dz: 4.59 }, after: [0, 0], degree: 'touch', dv: 7.2 },
];

/** Somebody at the wheel who wants to go straight on. */
const straight = (sim) => ({ ...IDLE, steer: sim.crash ? Math.max(-0.5, Math.min(0.5, sim.player.headingErr * 1.5)) : 0 });

/** Play one of them. `each(sim, i)` after every frame. */
function play(c, s, each = null, secs = 6) {
  const lane = c.me.lat < 5 ? 2 : c.me.lat < 8.3 ? 1 : 0;
  const sim = stage({ s, lane, vehicles: c.o ? [{ type: c.o.type || 'car', variant: c.o.variant, lane: 0, ds: 60, kmh: c.o.v / KMH }] : [] });
  const p = sim.player, veh = sim.traffic.vehicles[0] || null;
  pose(p, { s, ...c.me });
  const hold = veh && { u: s + c.o.dz - veh.len / 2 + veh.frontLen / 2, lat: c.o.lat, rate: c.o.latRate || 0 };
  let after = null, first = null;
  for (let i = 0; i < secs / DT; i++) {
    if (veh && !sim.crash) {
      // (as the test had it: straight on at one speed, whatever a driver would do)
      Object.assign(veh, { u: hold.u + c.o.v * i * DT, latLocal: hold.lat + hold.rate * i * DT, latRate: hold.rate, v: c.o.v });
    }
    stepSim(sim, DT, c.id === 8 ? { ...IDLE, throttle: i < 20 ? 0.08 : 0 } : straight(sim));
    if (each) each(sim, i);
    const k = sim.crash;
    if (k && !first && k.t > 0.5) first = { ...crashed(sim)[0] }; // (the hit itself, not what you slide into after it)
    if (k && !after && k.t > 0.03 && !k.world.touching.length) after = [p.v / KMH, veh ? veh.v / KMH : null];
  }
  return { sim, after, note: first };
}

PARTS.hits = () => {
  for (const [where, s] of [['straight', STRAIGHT], ['bend', BEND]]) for (const c of CASES) {
    let out = -Infinity, deep = 0;
    const { sim, after, note } = play(c, s, (q) => {
      const p = q.player;
      out = Math.max(out, 0.3 + 0.2 - p.lat, p.lat + 0.2 - guardrailLat());
      if (!q.crash?.world) return;
      const B = q.crash.world.bodies.filter((b) => !b.fixed);
      for (let i = 0; i < B.length; i++) {
        out = Math.max(out, 0.3 + 0.2 + B[i].x, -B[i].x + 0.2 - guardrailLat());
        for (let j = i + 1; j < B.length; j++) if (B[i].mate !== B[j]) deep = Math.max(deep, through(q.crash.world, B[i], B[j]));
      }
    });
    const degree = note ? note.degree : 'touch', off = after ? after.map((v, i) => (c.after[i] == null ? 0 : v - c.after[i])) : [];
    // (a case that lies within 2 km/h of a degree's limit may fall on either side of it)
    const edge = Math.min(Math.abs(c.dv - 8), Math.abs(c.dv - 24)) < 2;
    ok((edge || degree === c.degree) && (!note || Math.abs(note.dv - c.dv) < 5) && off.every((d) => Math.abs(d) < 5), `${where}, ${c.id} ${c.name}: ${degree}${note ? ` (${note.dv} km/h, the test ${c.dv}), to ${after.filter((v) => v != null).map((v) => v.toFixed(0)).join(' and ')} (the test: ${c.after.map((v) => v.toFixed(0)).join(' and ')})` : ''}`);
    ok(out < 0 && deep < 0.12, `${where}, ${c.id} ${c.name}: nothing goes through a wall (${(-out).toFixed(2)} m) or a car (${(deep * 100).toFixed(1)} cm)`);
    ok(!!sim.crash?.ended === (c.degree === 'heavy'), `${where}, ${c.id} ${c.name}: ${c.degree === 'heavy' ? 'the drive is over' : 'the drive goes on'}`);
  }
};
/** How deep two bent outlines are inside each other (as spikes/crash/check.js). */
function through(W, a, b) {
  if (Math.hypot(a.x - b.x, a.z - b.z) > 16) return 0;
  let least = Infinity;
  for (const q of [a, b]) for (const [x, z] of [[q.c, -q.s], [q.s, q.c]]) {
    const g = Math.sign(x * (b.x - a.x) + z * (b.z - a.z)) || 1;
    least = Math.min(least, W.strips(a, b, x * g, z * g, 0, null));
  }
  return Math.max(0, least);
}

PARTS.handover = () => {
  for (const c of CASES.filter((q) => q.degree !== 'touch')) {
    let was = null, worst = 0, turn = 0, jump = 0, into = null, back = null, had = false;
    const { sim } = play(c, STRAIGHT, (q) => {
      const p = q.player, sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), now = { x: p.x, z: p.z, yaw: p.yaw, vx: p.v * sy - p.vLat * cy, vz: p.v * cy + p.vLat * sy };
      const mine = !!q.crash?.me;
      if (was) {
        const v = Math.max(Math.hypot(now.vx, now.vz), Math.hypot(was.vx, was.vz));
        // (more than it can have driven in this frame)
        worst = Math.max(worst, Math.hypot(now.x - was.x, now.z - was.z) - v * DT);
        turn = Math.max(turn, Math.abs(wrapAngle(now.yaw - was.yaw)));
        if (mine !== had) {
          const dv = Math.hypot(now.vx - was.vx, now.vz - was.vz);
          if (mine) into = dv; else { back = dv; jump = Math.max(jump, dv); }
        }
      }
      was = now;
      had = mine;
    }, 14);
    ok(worst < 0.1 && turn < 0.1, `${c.id} ${c.name}: no jump in place (${(worst * 100).toFixed(1)} cm more than it drove, ${turn.toFixed(3)} rad in a frame)`);
    if (c.degree === 'knock') ok(back != null && jump < 0.5 && !sim.crash.ended, `${c.id} ${c.name}: you get it back${back != null ? `, ${(jump / KMH).toFixed(1)} km/h different` : ': never'} (went in ${(into / KMH).toFixed(1)} km/h different)`);
    else ok(back == null, `${c.id} ${c.name}: you do not get it back`);
  }
};

PARTS.fault = () => {
  const run = (o, act = () => IDLE, secs = 12) => {
    const sim = stage({ s: STRAIGHT, ...o });
    const cars = sim.traffic.vehicles.slice();
    if (o.stand) sim.player.cc.on = false;
    for (let i = 0, more = 20; i < secs / DT && more > 0; i++) {
      if (crashed(sim).length) more--;
      const ctl = act(sim, i * DT, cars) || IDLE;
      stepSim(sim, DT, { ...IDLE, ...ctl });
    }
    return crashed(sim)[0];
  };
  const is = (name, note, yours, withWhat) => ok(note && note.yours === yours && (withWhat == null || note.with === withWhat), `${name}: ${note ? `${note.yours ? 'yours' : "the traffic's"} (${note.degree}, ${note.dv} km/h, with ${note.with})` : 'no crash'}`);
  const blind = (car, kmh, lat = null) => { car.v = kmh * KMH; car.acc = 0; if (lat != null) car.latLocal = lat; }; // a driver who sees nothing
  const turn = (sim, yaw) => ({ steer: Math.max(-1, Math.min(1, -(yaw - sim.player.headingErr) * 4)) });
  const at = laneLat;
  is('into the rail', run({}, (q) => turn(q, -0.14)), true, 'rail');
  is('into the barrier', run({ lane: 2 }, (q) => turn(q, 0.2)), true, 'barrier');
  is('into the arrow-board truck', run({ closures: [{ lane: 0, ds: 250, len: 300 }] }), true, 'board');
  {
    const sim = createSim({ seed: 7, timeOfDay: 'day', splits: true, scenario: { lanes: 3, splits: true, player: { s: 0, lane: 0 }, vehicles: [], seed: 5 } });
    const node = sim.route.nodesNear(0, 60000)[0], q = sim.route.cushion(node), p = sim.player;
    sim.journal.start({ kind: 'bot', player: p });
    pose(p, { s: node.g - 40, lat: q.lat, v: 25 });
    let far = 0;
    for (let i = 0; i < 6 / DT; i++) { stepSim(sim, DT, IDLE); far = Math.max(far, p.s - node.g); }
    is("into the cushion at a split's nose", crashed(sim)[0], true, 'cushion');
    ok(sim.crash?.ended && far < 2, `into the cushion at a split's nose: it stops you there (${far.toFixed(1)} m past the nose)`);
  }
  is('into a standing car', run({ vehicles: [{ variant: 'hatch', lane: 0, ds: 90, kmh: 0, want: 0 }] }, (q, t, c) => blind(c[0], 0)), true);
  is('into the back of a slower one', run({ vehicles: [{ variant: 'hatch', lane: 0, ds: 60, kmh: 60 }] }, (q, t, c) => blind(c[0], 60)), true);
  // you change lane right in front of a faster one
  is('you cut in', run({ lane: 0, kmh: 90, vehicles: [{ variant: 'sedan', lane: 1, ds: -30, kmh: 125 }] }, (q, t, c) => { blind(c[0], 125); return turn(q, q.player.lat > at(1) + 0.6 ? 0.11 : 0); }), true);
  is('you brake for nothing', run({ vehicles: [{ variant: 'sedan', lane: 0, ds: -22, kmh: 100 }] }, (q, t, c) => { blind(c[0], 100); return t > 0.5 ? { brake: 1 } : {}; }), true);
  is('you crawl on an open road', run({ kmh: 30, vehicles: [{ variant: 'sedan', lane: 0, ds: -60, kmh: 80 }] }, (q, t, c) => blind(c[0], 80)), true);
  is('you stand across the road', run({ kmh: 0, stand: true, vehicles: [{ variant: 'sedan', lane: 0, ds: -60, kmh: 80 }, { variant: 'hatch', lane: 0, ds: 14, kmh: 0 }] }, (q, t, c) => { if (t < 0.02) pose(q.player, { lat: at(0), yaw: 1.3, v: 0 }); blind(c[0], 80); blind(c[1], 0); return { brake: 1 }; }), true);
  is('you drive under a red cross', run({ kmh: 70, lane: 0, vehicles: [{ variant: 'sedan', lane: 0, ds: -60, kmh: 100 }, { variant: 'hatch', lane: 0, ds: 30, kmh: 70 }] }, (q, t, c) => { const f = q.sim_x || (q.sim_x = q.msi.face.bind(q.msi)); q.msi.face = (i, l) => (l === 0 ? { face: 'x' } : f(i, l)); blind(c[0], 100); blind(c[1], 70); }), true);
  // and these are not
  is('hit from behind in a queue', run({ kmh: 0, stand: true, vehicles: [{ variant: 'hatch', lane: 0, ds: 8, kmh: 0 }, { variant: 'suv', lane: 0, ds: -60, kmh: 60 }] }, (q, t, c) => { blind(c[0], 0); blind(c[1], 60); return { brake: 1 }; }), false);
  is('hit from behind while you drive evenly', run({ vehicles: [{ variant: 'sedan', lane: 0, ds: -50, kmh: 135 }] }, (q, t, c) => blind(c[0], 135)), false);
  is('somebody cuts into you', run({ lane: 1, vehicles: [{ variant: 'sedan', lane: 2, ds: 1, kmh: 100 }] }, (q, t, c) => { const v = c[0]; blind(v, 100); if (t > 0.5) { v.latRate = 4.2; v.latLocal = at(2) + (t - 0.5) * 4.2; } }), false);
};

PARTS.tunnel = () => {
  CONFIG.tunnels = true;
  for (const [name, s, yaw, lane] of [['right-hand wall', 7200, -0.4, 0], ['wall between the tubes', 7200, 0.4, 2], ['rail as it closes in', 6900, -0.3, 0], ['wall past the portal', 7640, -0.4, 0]]) {
    const sim = stage({ s, lane }), p = sim.player;
    pose(p, { lat: laneLat(lane), yaw, v: 27 });
    let out = 0, bent = 0;
    for (let i = 0; i < 10 / DT; i++) {
      stepSim(sim, DT, IDLE);
      const k = sim.crash;
      if (!k?.world) continue;
      for (const c of k.cars) for (const b of c.bodies) {
        // (the outline as it is dented by now, both ways, every 20 cm along the road)
        for (let d = -b.half()[1] + 0.1; d < b.half()[1]; d += 0.2) {
          const z = b.z + d, q = {};
          if (b.surface(-1, 0, 0, 1, d, q)) out = Math.max(out, -b.x + q.s - railLatAt(z, guardrailLat(), outerEdgeLine()) - k.rail.giveAt(z));
          if (b.surface(1, 0, 0, 1, d, q)) out = Math.max(out, innerLatAt(z, 0.3) + b.x + q.s);
        }
        if (tunnelAt(b.z)) bent = Math.max(bent, k.rail.giveAt(b.z));
      }
    }
    // (the first corner to hit reads up to 34 cm for one frame, on the open road too)
    ok(sim.crash?.ended && out < 0.35, `${name}: it holds you (${(out * 100).toFixed(0)} cm in at most, ${crashed(sim)[0]?.dv} km/h)`);
    if (tunnelAt(s)) ok(bent === 0, `${name}: concrete does not bend`);
  }
  for (const s of [6780, 7100, 7500]) {
    const sim = stage({ s, lane: 0, kmh: 100, vehicles: [{ variant: 'hatch', lane: 0, ds: 30, kmh: 82 }] }), car = sim.traffic.vehicles[0];
    let c = null;
    for (let i = 0; i < 100 / DT; i++) {
      if (!c) car.v = 82 * KMH;
      stepSim(sim, DT, crashed(sim).length ? { ...IDLE, brake: 0.5 } : IDLE);
      c = sim.crash?.cars.find((q) => q.veh === car) || c;
      if (c && c.state === 'knock' && c.body.speed < 0.1 && i > 20 / DT) break;
    }
    const b = c?.body;
    ok(c && c.state === 'knock' && b.speed < 0.1 && !tunnelAt(b.z) && Math.abs(-b.x - sim.crash.shoulder) < 1, `knocked at ${s} m: ${c ? `${c.state}, stands at ${b.z.toFixed(0)} m, ${(-b.x).toFixed(1)} m out (shoulder ${sim.crash.shoulder.toFixed(1)}), ${(b.speed / KMH).toFixed(0)} km/h` : 'no crash'}`);
  }
};

PARTS.after = (seed) => {
  {
    const sim = stage({ s: 6000, seed, density: 12, fill: true });
    const tr = sim.traffic, p = sim.player;
    let added = tr.vehicles.length, removed = 0;
    const [add, rem] = [tr.onAdd, tr.onRemove];
    tr.onAdd = (v) => { added++; add(v); };
    tr.onRemove = (v) => { removed++; rem(v); };
    // five seconds of ordinary driving, and then hard into the barrier
    for (let t = 0; t < 5; t += DT) stepSim(sim, DT, IDLE);
    pose(p, { lat: p.lat, yaw: 0.5, v: 28 });
    for (let t = 0; t < 10 && !sim.crash?.ended; t += DT) stepSim(sim, DT, IDLE);
    if (!sim.crash?.ended) return ok(false, `seed ${seed}: no heavy crash to look behind`);
    const c = sim.crash;
    let overlaps = 0, lost = 0, late = 0, jam = 0;
    const seen = new Set();
    for (let i = 0; i < 180 / DT; i++) {
      const n0 = c.stat.taken;
      stepSim(sim, DT, IDLE);
      if (c.stat.taken > n0) late += c.stat.taken - n0;
      if (i % 6) continue;
      const V = tr.vehicles.filter((v) => Math.abs(v.u - p.s) < 900).map((v) => ({ v, x: -v.latLocal, z: v.u, yaw: 0, len: v.len, width: v.width })).sort((a, b) => a.z - b.z);
      for (let a = 0; a < V.length; a++) {
        for (let b = a + 1; b < V.length && V[b].z - V[a].z < 20; b++) if (touch(V[a], V[b])) { overlaps++; seen.add(`${V[a].v.id}/${V[b].v.id}`); }
        // (a car that stops against a wreck touches it, to a few millimetres)
        for (const q of c.world.bodies) if (!q.fixed && touch(V[a], { x: q.x, z: q.z, yaw: q.yaw, len: q.hl * 2 - 0.02, width: q.hw * 2 - 0.02 })) { overlaps++; seen.add(`${V[a].v.id}/wreck`); }
      }
      const here = c.cars.filter((q) => q.veh).length;
      if (added - removed !== tr.vehicles.length || c.stat.taken - c.stat.gone !== here) lost++;
      jam = Math.max(jam, V.filter((q) => q.v.v < 1).length);
    }
    ok(overlaps === 0, `seed ${seed}: nobody overlaps in three minutes${overlaps ? ` (${overlaps}: ${[...seen].slice(0, 5)})` : ''}; ${c.cars.length} in the crash, ${late} of them later, at most ${jam} standing behind it`);
    ok(lost === 0, `seed ${seed}: every car is accounted for (${added} came, ${removed} went, ${c.stat.taken} in the crash)`);
  }
};

PARTS.quiet = (off) => {
    const sim = stage({ s: 4000, seed: 9, density: 12, fill: true, lane: 1 });
    if (off) { sim.player.onHit = sim.player.wrecks = null; sim.watch.see = () => {}; }
    for (let i = 0; i < 240 / DT; i++) {
      const p = sim.player, lane = 1 + Math.round(Math.sin(i / 1500) * 0.7);
      stepSim(sim, DT, { ...IDLE, steer: Math.max(-0.3, Math.min(0.3, (laneLat(lane) - p.lat) * 0.06 + p.headingErr * 1.2)), brake: p.leader && p.leaderGap < p.v * 1.2 ? 0.35 : 0 });
      drainEvents(sim);
    }
  return journalHash(sim.journal.finish()) + (sim.crash ? ' (crashed)' : '');
};

PARTS.ends = ([density, seed]) => {
  {
    const sim = stage({ s: 3000, lane: 0, kmh: 90, seed, density, fill: true });
    let hits = 0, first = null;
    for (let i = 0; i < 900 / DT; i++) {
      const p = sim.player;
      // evenly along in lane 0, and no nearer the one ahead than anybody
      const gap = p.leader ? p.leaderGap : Infinity, want = Math.min(90 * KMH, gap < 200 ? Math.max(0, (gap - 4) / 1.8) : 99), a = (want - p.v) * 0.6;
      p.cc.on = false;
      stepSim(sim, DT, { ...IDLE, steer: Math.max(-0.4, Math.min(0.4, (laneLat(0) - p.lat) * 0.06 + p.headingErr * 1.2)), throttle: Math.max(0, Math.min(1, 0.2 + a * 0.5)), brake: Math.max(0, Math.min(0.6, -a * 0.12 - 0.03)) });
      drainEvents(sim);
      if (sim.crash && crashed(sim).length > hits) { hits++; first ??= `${(i * DT).toFixed(0)} s: ${JSON.stringify(crashed(sim)[0])}`; }
      if (sim.crash?.ended) break;
    }
    ok(hits === 0, `a quarter of an hour at density ${density} (seed ${seed}, ${((sim.player.s - 3000) / 1000).toFixed(0)} km): ${hits ? `run into ${hits} times, ${first}` : 'nobody runs into you'}`);
  }
};

// The parts that run minutes of traffic go one run to a thread, four at a time.
const JOBS = { after: [5, 21, 77], quiet: [false, true], ends: [[10, 31], [10, 32], [18, 31], [18, 32]] }; // (ends: half an hour per density, in two halves)
if (isMainThread) {
  const jobs = Object.keys(PARTS).filter((n) => !only.length || only.includes(n)).flatMap((n) => (JOBS[n] || [null]).map((arg) => ({ name: n, arg })));
  let next = 0;
  await Promise.all([0, 1, 2, 3].map(async () => {
    while (next < jobs.length) {
      const j = jobs[next++];
      j.out = await new Promise((done) => {
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: j });
        w.on('message', done);
        w.on('error', (e) => done({ say: [[false, `${j.name}: ${e.stack}`]], secs: 0 }));
      });
    }
  }));
  const q = jobs.filter((j) => j.name === 'quiet').map((j) => j.out.value);
  if (q.length) jobs.find((j) => j.name === 'quiet').out.say.push([!!q[0] && q[0] === q[1], `four minutes of traffic without a crash, with and without crash.js: ${q.join(' and ')}`]);
  for (const j of jobs) {
    console.log(`${j.name}${j.arg == null ? '' : ` ${j.arg}`} (${j.out.secs.toFixed(1)} s):`);
    for (const [good, msg] of j.out.say) { if (!good) bad++; console.log(good ? '  ok ' : 'FAIL ', msg); }
  }
  console.log(bad ? `\nFAILED: ${bad}` : '\nok: crash');
  process.exitCode = bad ? 1 : 0;
} else {
  const t0 = Date.now(), value = PARTS[workerData.name](workerData.arg);
  parentPort.postMessage({ say, value, secs: (Date.now() - t0) / 1000 });
}
