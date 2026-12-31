// F-48: what must hold round the tunnel to the future, without a browser (5 seeds):
//  1. the stretch from 5.9 to 14.5 km is clear: no junction, viaduct, closure, railway, landmark, estate or split;
//  2. where you are: inFarLand and worldAt at both ends, and turned round by F9; nothing on a branch's road;
//     and which world's body a vehicle has, both ways: the land's own, changed just before the end it comes out of;
//  3. the verge is as it was to 16 m past the asphalt; the land beside the road rises to the dyke and never jumps;
//     no plant stands in a tube, on a dyke's way in or at a hill's foot; the walls close in and open out smoothly;
//  4. the guideway comes out of the hills higher, over every lane, without a kink;
//  5. ten minutes of traffic both ways through both tunnels: nobody touches, nobody is lost.
//  6. your car stays between the tube's walls;
//  7. what stayed old: one on each side of the far land, clear of every road and never both in view; the airliner: clear
//     of the hill, its shadow on you and then the wing over you, in your windscreen for 15 s, heard after it has passed.
//  8. the far land's shared speed: the flow swells to 150 together, nobody far out of line, freight keeps up, the way
//     back is gentle and over in the tube, it stays safe, and your own car can do it.
// Usage: node tools/tunneltest.js [--seeds=1,2,3,4,5] [--min=10]
import { spawn } from 'node:child_process';
import { CONFIG } from '../src/config.js';
import { Route, SPLIT } from '../src/route.js';
import { Rails, bindRails } from '../src/rail.js';

import { TUNNEL as T, inFarLand, inFarOpen, worldAt, bodyWorldAt, otherWorld, tunnelAt, railLatAt, innerLatAt, nearTunnel, toPortal, trackLift, tubeWall, farLimit } from '../src/tunnel.js';
import { junctionsNear, junction, overpassS, inSplitZone, junctionShut } from '../src/junctions.js';
import { NroadNet } from '../src/nroad.js';
import { parallelOf } from '../src/parallelRoad.js';
import { createSim, advanceDrive } from '../src/session.js';
import { Perception } from '../src/perception.js';
import { BotDriver } from '../src/botDriver.js';
import { landH, landRow, rowH, estatesNear } from '../src/land.js';
import { landmarksNear, relicsNear } from '../src/landmarks.js';
import { AIR, comes, planFlight, poseAt, heardAt } from '../src/farAirliner.js';
import { plantsFor } from '../src/planting.js';
import { guardrailLat, outerEdgeLine, pavementEdge, vergeY } from '../src/layout.js';
import { trackUnder, lowSpans, riseLen } from '../src/futureScenery.js';
import { Traffic, gapBetween, leaderIn, idm } from '../src/traffic.js';
import { Player } from '../src/player.js';
import { mulberry32 } from '../src/util.js';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `=${d}`).split('=')[1];
const SEEDS = arg('seeds', '1,2,3,4,5').split(',').map(Number), MIN = +arg('min', 10);
const FAR = arg('far', ''); // "<seed>:<dir>": only the far land's flow checks, in this process
const NOFAR = process.argv.includes('--nofar');
const child = (args) => new Promise((r) => spawn(process.execPath, [process.argv[1], ...args], { stdio: 'inherit' }).on('close', r));
if (FAR) {
  const [fs, fd] = FAR.split(':').map(Number);
  process.exit(farChecks(fs, fd));
}
// each seed in a process of its own, side by side; the far land's flow in three seeds' processes of their own
if (SEEDS.length > 1) {
  const codes = await Promise.all([
    ...SEEDS.map((s) => child([`--seeds=${s}`, `--min=${MIN}`, '--nofar'])),
    ...SEEDS.slice(0, 3).flatMap((s) => [1, -1].map((d) => child([`--seeds=${s}`, `--far=${s}:${d}`]))),
  ]);
  console.log(codes.every((c) => c === 0) ? `ok: ${SEEDS.length} seeds` : 'FAIL');
  process.exit(codes.every((c) => c === 0) ? 0 : 1);
}
let bad = 0, n = 0;
const check = (ok, what) => {
  n++;
  if (!ok && bad++ < 25) console.log('FAIL', what);
};
CONFIG.tunnels = CONFIG.splits = true;
CONFIG.lanes = 3;
const OWN = CONFIG.seed; // (the far land's map lies on the game's own motorway only: there the seeds are the cars)

for (const seed of SEEDS) {
  CONFIG.seed = seed;
  const road = new Route(seed), rails = new Rails(road, seed);
  bindRails(rails);
  const at = (what) => `seed ${seed}: ${what}`;
  // 1. clear but for the one junction in the far land (F-48 nroad and hill, A)
  const farJ = junctionsNear(T.clearA, T.clearB);
  check(farJ.length === 1 && farJ[0].b === 2 && farJ[0].spanA >= T.openA && farJ[0].spanB <= T.openB, at(`junctions in the clear stretch: ${farJ.map((j) => `block ${j.b} at ${j.spanA.toFixed(0)}–${j.spanB.toFixed(0)}`).join(', ') || 'none'}`));
  check(T.openA >= T.b && T.openB <= T.c, at('the opening is not in the far land'));
  check(inFarOpen(farJ[0]?.spanA ?? 0, farJ[0]?.spanB ?? 0) === (farJ.length === 1), at('inFarOpen disagrees with the junction found'));
  check(junctionShut(junction(0)) === false && junctionShut(junction(1)) === true, at('junctionShut: junction 1 should be shut, junction 0 open'));
  for (let K = 5; K <= 14; K++) {
    const s = overpassS(K);
    check(s == null || s < T.clearA || s > T.clearB || inSplitZone(s, s), at(`viaduct at ${s}`));
  }
  check(estatesNear(T.clearA + 300, T.clearB).length === 0, at('an estate'));
  check(rails.near(T.clearA, T.clearB).length === 0, at('a railway'));
  check(landmarksNear(T.clearA, T.clearB, { road, salt: 0, n: 3, rails }).length === 0, at('a landmark'));
  check(road.nextAt - SPLIT.zoneBefore >= T.clearB, at(`the first split's zone begins at ${road.nextAt - SPLIT.zoneBefore}`));
  for (let s = T.clearA + 1; s < T.clearB; s += 50) check(inSplitZone(s, s), at(`${s} is not kept clear`)); // (signs, closures and msi.js go by this)
  // 2. where
  for (const home of ['now', 'promised']) for (const [s, w] of [[0, home], [T.a - 1, home], [T.a, null], [T.b - 0.1, null], [T.b, otherWorld(home)], [T.c - 0.1, otherWorld(home)], [T.c, null], [T.d - 0.1, null], [T.d, home], [30000, home]]) {
    check(worldAt(s, home) === w, at(`worldAt(${s}, ${home}) is ${worldAt(s, home)}`));
    check(inFarLand(s) === (s >= T.b && s < T.c), at(`inFarLand(${s})`));
    check(!!tunnelAt(s) === (w === null), at(`tunnelAt(${s})`));
  }
  for (const home of ['now', 'promised']) for (const dir of [1, -1]) {
    const turns = [];
    let was = home;
    for (let s = dir > 0 ? T.a - 100 : T.d + 100; s > T.a - 101 && s < T.d + 101; s += dir) {
      const w = bodyWorldAt(s, dir, home);
      if (!tunnelAt(s)) check(w === worldAt(s, home), at(`the body at ${s} is ${w}`));
      if (w !== was) turns.push(s);
      was = w;
    }
    const ends = dir > 0 ? [T.b, T.d] : [T.c, T.a]; // (where they come out)
    check(turns.length === 2 && turns.every((s, i) => (ends[i] - s) * dir > 0 && (ends[i] - s) * dir <= 25), at(`going ${dir}, bodies change at ${turns}`));
  }
  for (const s of [T.a, T.b, T.c, T.d]) check(s % 200 === 0, at(`${s} is not on a chunk's edge`));
  // 3. the land, the plants, the walls
  const E = pavementEdge(3), G = guardrailLat(3), oe = outerEdgeLine(3);
  for (let s = T.clearA; s <= T.clearB; s += 7) {
    if (tunnelAt(s)) continue;
    for (const sg of [1, -1]) {
      for (let d = 0; d <= 16; d += 0.5) check(landH(s, sg, d) === vergeY(d), at(`the verge at ${s}, ${d} m`));
      const row = landRow(s, sg, 0);
      let last = landH(s, sg, 16);
      for (let d = 16.5; d < 330; d += 0.5) {
        const y = rowH(row, d);
        check(Math.abs(y - last) < 0.75 && y < T.dykeH + 1, at(`the land at ${s}, ${d} m: ${last.toFixed(2)} to ${y.toFixed(2)}`));
        last = y;
      }
    }
    const w = railLatAt(s, G, oe), v = railLatAt(s + 1, G, oe);
    check(w >= tubeWall(oe) - 1e-9 && w <= G && (tunnelAt(s + 1) || Math.abs(w - v) < 0.05), at(`the wall at ${s}`));
  }
  check(landH(T.a - 1, 1, 100) > T.dykeH - 1.5 && landH(T.d + 1, -1, 280) > T.dykeH - 2.5, at('no dyke at the portal'));
  for (let s = T.clearA - 100; s < T.clearB; s += 200) for (const p of plantsFor(s, s + 200, { road, blocked: null, salt: 0, n: 3, rails })) {
    const d = Math.abs(p.lat) - E;
    check(!tunnelAt(p.s) && !(toPortal(p.s) < 60 && d < 145), at(`a ${p.kind} at ${p.s.toFixed(0)}, ${p.lat.toFixed(0)}`));
  }
  // 4. the guideway
  // 4. the guideway: high between bridges (with the lift at the mouths) and low only at the far junction's bridge
  const FL = riseLen(), dipSpans = lowSpans(T.b, T.c), fLo = CONFIG.future.lowUnder, fHi = CONFIG.future.highUnder;
  for (let s = T.b; s < T.c; s++) {
    const u = trackUnder(s), canDip = dipSpans.some(([a, b]) => s > a - FL - 1 && s < b + FL + 1);
    check(u >= fLo - 1e-9 && u <= fHi + 1.4 + 1e-9 && (canDip || u >= fHi - 1e-9) && Math.abs(trackUnder(s + 1) - u) < 0.02, at(`the guideway at ${s}: ${u}`));
  }
  check(Math.abs(trackLift(T.b) - 1.4) < 1e-9, at('the guideway at the mouth'));
  // 7. what stayed old
  const old = relicsNear(T.clearA, T.clearB, { road, salt: 0, n: 3 });
  check(old.length === 2 && old[0].sg !== old[1].sg, at(`${old.length} old places`));
  if (old.length === 2) check(old[1].s - old[0].s > 2600 + 650, at('both old places in view at once')); // (the haze ahead, the mirrors behind)
  for (const m of old) {
    check(inFarLand(m.s - m.r) && inFarLand(m.s + m.r) && m.d >= 400 && m.d <= 900, at(`the ${m.kind} at ${m.s}, ${m.d} m`));
    const p = road.toWorld(m.s, m.lat, {});
    for (let s = m.s - 2400; s <= m.s + 2400; s += 20) check(Math.hypot(road.sample(s).x - p.x, road.sample(s).z - p.z) > 340, at(`the ${m.kind} by the road at ${s}`));
  }
  check(relicsNear(T.clearA, T.clearB, { road, salt: 5, n: 3 }).length === 0, at('old places on another road'));
  // ...and the airliner, at three speeds, by the sun of a day (environment.js: 36 degrees up, from 205)
  const el = (36 * Math.PI) / 180, az = (205 * Math.PI) / 180, sun = { x: Math.cos(el) * Math.sin(az), y: Math.sin(el), z: Math.cos(el) * Math.cos(az) };
  for (const kmh of [80, 100, 150]) for (const kind of ['first', 'later']) {
    const v = kmh / 3.6, s0 = T.b + AIR.from + 5, me = (t) => road.toWorld(s0 + v * t, 8, {});
    const f = planFlight({ road, s: s0, dir: 1, ...(({ x, z }) => ({ x, z }))(me(0)), v, sun, kind });
    const what = (x) => at(`the ${kind} airliner at ${kmh}: ${x}`), A = road.sample(T.b, {}), h = A.h;
    let shade = [1e9], over = [1e9], loud = [0], seen = 0;
    for (let t = 0; t < 70; t += 0.05) {
      const a = poseAt(f, t), m = me(t), c = a.y / sun.y, dx = a.x - m.x, dz = a.z - m.z, d = Math.hypot(dx, dz);
      const out = (a.x - A.x) * Math.sin(h) + (a.z - A.z) * Math.cos(h);
      if (out > -175 && out < 25) check(a.y > 92, what(`${a.y.toFixed(0)} m high over the hill`));
      const sh = Math.hypot(a.x - sun.x * c - m.x, a.z - sun.z * c - m.z), k = heardAt(f, t, m.x, m.z).k;
      if (sh < shade[0]) shade = [sh, t];
      if (d < over[0]) over = [d, t];
      if (k > loud[0]) loud = [k, t];
      const up = Math.atan2(a.y, d), mh = road.sample(s0 + v * t, {}).h, left = Math.atan2(Math.sin(Math.atan2(dx, dz) - mh), Math.cos(Math.atan2(dx, dz) - mh)), side = Math.abs(left);
      if (up < 0.5 && left < 0.06 && side < 0.75 && d < 2300) seen += 0.05; // (further left the guideway is before it)
      if (side < 0.75) check(up > 0.09, what(`${((up * 180) / Math.PI).toFixed(1)} degrees over the road at ${t.toFixed(0)} s`)); // (over every car and sign)
    }
    if (kind === 'first') {
      check(shade[0] < 45 && over[0] < AIR.asideMost + 5 && over[1] > shade[1] + 0.8, what(`shadow ${shade[0].toFixed(0)} m off at ${shade[1].toFixed(1)}, wing ${over[0].toFixed(0)} m at ${over[1].toFixed(1)}`));
      check(loud[1] > over[1] + 0.5, what(`loudest at ${loud[1].toFixed(1)}, over you at ${over[1].toFixed(1)}`));
    } else check(over[0] > 300 && loud[0] < 0.45, what(`${over[0].toFixed(0)} m off, loud ${loud[0].toFixed(2)}`));
    check(seen >= 15, what(`in view for ${seen.toFixed(0)} s`));
  }
  check(comes(false, 0.99) === 'first' && comes(true, 0.1) === 'later' && comes(true, 0.2) === null, at('when it comes'));
  // 6. you, pushed against either wall in mid-tube, both ways
  for (const steer of [1, -1]) {
    const p = new Player(road);
    p.s = T.a + 100;
    p.placeInLane(1, 60);
    for (let i = 0; i < 400; i++) p.update(1 / 60, { steer: steer * 0.6, throttle: 0.3, brake: 0, analog: true }, { vehicles: [], lanes: [] });
    const lat = Math.abs(p.latLocal);
    check(lat < T.wall - 0.8 && lat > T.inner + 0.8, at(`your car stands at ${lat.toFixed(2)} in the tube`));
  }
  // 8. A4: the far land's N-roads are far six edges deep, with no gate and no parallel road; junctions 0 and 4 are not
  const net = new NroadNet({ road, seed }), far = (() => {
    CONFIG.seed = OWN;
    return new NroadNet({ road: new Route(OWN), seed: OWN });
  })();
  const deep = (roots, depth = 6) => {
    const out = [], todo = roots.map((e) => [e, 1]);
    while (todo.length) {
      const [e, d] = todo.shift();
      out.push(e);
      if (d >= depth) continue;
      for (const a of e.b.arms) if (a.edge !== e) todo.push([a.edge, d + 1]);
    }
    return out;
  };
  const farRoots = far.rootsOf(junction(2));
  for (const sg of [1, -1]) {
    const tree = deep([farRoots[sg]]);
    check(tree.length > 10, at(`the far tree at sg ${sg} has only ${tree.length} edges`));
    for (const e of tree) {
      check(e.far === true && e.a.far === true && e.b.far === true, at(`an edge of the far tree is not far (${e.id})`));
      check(!e.root || e.root.end === 0, at(`the far tree passes a gate (${e.id})`));
      check(parallelOf(e) === null, at(`the far tree has a parallel road (${e.id})`));
    }
  }
  CONFIG.seed = seed;
  for (const b of [0, 4]) for (const sg of [1, -1]) {
    for (const e of deep([net.rootsOf(junction(b))[sg]])) {
      check(e.far === false && e.a.far === false && e.b.far === false, at(`junction ${b} has a far edge (${e.id})`));
    }
  }
  // 9. A3: off at the future's exit, down the N-road, on: 6 minutes with the bot (three seeds)
  if (seed <= 3) {
    const start = junction(2).exitStart - 700;
    check(inFarLand(start) && start >= T.openA && start <= T.openB, at(`the exit start ${start.toFixed(0)} is not in the far land`));
    CONFIG.seed = OWN;
    const sim = createSim({ seed: OWN, timeOfDay: 'day', rng: mulberry32(seed + 3), scenario: { lanes: 3, timeOfDay: 'day', seed: OWN, density: CONFIG.trafficDensity, fill: true, fillClear: true, junctionDrive: true, nroads: true, player: { s: start, lane: 1, kmh: 100 }, vehicles: [] } });
    sim.net.seed = (seed * 7919) >>> 0;
    const bot = new BotDriver('forens', { seed, route: 'nroad' });
    let crashes = 0;
    const pp = sim.player, emit = pp.emit.bind(pp);
    pp.emit = (type, d) => {
      if (type === 'crash') crashes++;
      return emit(type, d);
    };
    advanceDrive(sim, { bot, perception: new Perception(), until: 360 });
    check(crashes === 0, at(`A3: ${crashes} collisions leaving the far junction`));
    check(bot.nroad.stats.nodes >= 1, at(`A3: the bot took ${bot.nroad.stats.nodes} nodes in 6 minutes from the exit`));
  }
}

// 5. traffic: a window round each tunnel's middle and the land between, both ways
const seen = [];
for (const seed of SEEDS) for (const dir of [1, -1]) {
  CONFIG.seed = seed;
  const road = new Route(seed), dt = 1 / 30;
  let gone = 0, made = 0;
  const t = new Traffic({ dir, density: 18, ahead: 1500, behind: 900, seed: seed * 10 + dir, limitKmh: 100, onAdd: () => made++, onRemove: () => gone++ });
  t.road = road;
  // the place you look from goes along at 90: 10 minutes takes it through both tunnels
  let s = dir > 0 ? 5200 : 15200;
  t.initialFill(s, null);
  const through = new Set();
  let touch = 0;
  for (let i = 0; i < (MIN * 60) / dt; i++) {
    s += dir * Math.min(25, 10000 / (MIN * 60)) * dt;
    t.step(dt, s, null);
    if (i % 15) continue;
    for (const lane of t.lanes) for (let k = 1; k < lane.length; k++) {
      const a = lane[k - 1], b = lane[k];
      if (a !== b && a.lane === b.lane && b.u - a.u < (a.len + b.len) / 2 - 0.05 && Math.abs(a.latLocal - b.latLocal) < 1.2) touch++;
    }
    for (const v of t.vehicles) {
      if (tunnelAt(dir * v.u)) through.add(v.id);
      check(Number.isFinite(v.u) && Number.isFinite(v.v), `seed ${seed} dir ${dir}: a car is lost`);
      if (tunnelAt(dir * v.u)) check(v.lane >= 0 && Math.abs(v.latLocal) < T.wall - 0.9, `seed ${seed} dir ${dir}: a car at lat ${v.latLocal} in a tube`);
    }
  }
  check(made - gone === t.vehicles.length, `seed ${seed} dir ${dir}: ${made} came, ${gone} went, ${t.vehicles.length} are here`);
  check(touch === 0, `seed ${seed} dir ${dir}: ${touch} contacts`);
  check(through.size > 20, `seed ${seed} dir ${dir}: only ${through.size} cars through a tube`);
  seen.push(through.size);
}
// a road without them has none of it
CONFIG.tunnels = false;
new Route(1);
check(!nearTunnel(7000, 13000) && worldAt(9000, 'now') === 'now' && bodyWorldAt(9000, 1, 'now') === 'now' && !tunnelAt(7100) && innerLatAt(7100, 0.32) === 0.32 && railLatAt(7100, 16.25, 11.85) === 16.25 && trackLift(7700) === 0 && farLimit(9000, 1) === null && farLimit(9000, -1) === null, 'tunnels off, and there is still one');
if (!NOFAR) {
  const codes = await Promise.all([1, -1].map((d) => child([`--seeds=${SEEDS[0]}`, `--far=${SEEDS[0]}:${d}`])));
  if (codes.some((c) => c)) bad++;
}
console.log(`${bad ? 'FAIL' : 'ok'}: seed ${SEEDS[0]}: ${n} checks, ${bad} failed, ${seen.join(' and ')} cars through a tube`);
process.exit(bad ? 1 : 0);

// ---------------------------------------------------------------- 8. the far land's shared speed (slice 3)
/**
 * Ten minutes of traffic coming through the hill into the far land and down to the way back, going `dir` at
 * `density`. The window stands still over the whole crossing (6800..13600): its upstream edge is 800 m before
 * the way in, so every car has driven the tunnel, the far land and the slope down to 100 by itself. The first
 * 150 s let the flow come through.
 */
function farRun(seed, dir, density, minutes = 10) {
  CONFIG.seed = seed;
  const road = new Route(seed), dt = 1 / 30;
  const sPlayer = dir > 0 ? T.b : T.c;
  const t = new Traffic({
    dir, density, seed: seed * 10 + dir, limitKmh: 100,
    ahead: dir > 0 ? 6000 : 800, behind: dir > 0 ? 800 : 6000, // (the window covers 6800..13600 either way)
    spawnBehind: dir > 0, // (the flow comes from before the way in: the behind edge going 1, the ahead edge going -1)
  });
  t.places = true;
  t.road = road;
  t.initialFill(sPlayer, null);
  const at2 = dir > 0 ? T.b + 2000 : T.c - 2000; // 2 km after the way in
  const back = dir > 0 ? T.c : T.b; // the entrance of the way back
  const kmh = (v) => v * 3.6;
  const cross = (p, q, at) => (dir > 0 ? p < at && q >= at : p > at && q <= at);
  const prev = new Map(), carAt2 = [], carBack = [], truckFree = [];
  let minFree = 0, contacts = 0, slow1000 = 0;
  const warm = 150, steps = Math.round((minutes * 60) / dt);
  for (let i = 0; i < steps; i++) {
    t.step(dt, sPlayer, null);
    if (i * dt < warm) {
      for (const v of t.vehicles) prev.set(v.id, dir * v.u);
      continue;
    }
    if (i % 15 === 0) for (const lane of t.lanes) for (let k = 1; k < lane.length; k++) {
      const a = lane[k - 1], b = lane[k];
      if (a !== b && a.lane === b.lane && b.u - a.u < (a.len + b.len) / 2 - 0.05 && Math.abs(a.latLocal - b.latLocal) < 1.2) contacts++;
    }
    for (const v of t.vehicles) {
      const s = dir * v.u, was = prev.get(v.id);
      if (was != null) {
        if (cross(was, s, at2)) {
          if (v.type === 'car' || v.type === 'van') carAt2.push(kmh(v.v));
          else if (v.type === 'truck') {
            const ld = leaderIn(t.lanes[v.lane], v), g = ld ? gapBetween(ld, v) : Infinity;
            // "unless a car ahead is slower": a leader within 100 m holds it, and a slower one within 200 m
            if (!(g < 100 || (ld && g < 200 && ld.v < v.v))) truckFree.push(kmh(v.v));
          }
        }
        if (cross(was, s, back) && (v.type === 'car' || v.type === 'van')) carBack.push(kmh(v.v));
      }
      prev.set(v.id, s);
      const dBack = (back - s) * dir; // metres before the way back
      if (dBack >= 0 && dBack <= 1000 && kmh(v.v) < 60) slow1000++;
      if (dBack >= 0 && dBack <= 600) {
        const ld = leaderIn(t.lanes[v.lane], v), g = ld ? gapBetween(ld, v) : Infinity;
        if (g >= 100) minFree = Math.min(minFree, idm(v, null)); // (the driver's own braking from the limit, without traffic)
      }
    }
  }
  const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : NaN; };
  const median2 = med(carAt2), medianBack = med(carBack);
  const within25 = carAt2.length ? carAt2.filter((x) => Math.abs(x - median2) <= 25).length / carAt2.length : 0;
  return { carAt2, carBack, truckFree, median2, medianBack, within25, minFree, contacts, slow1000 };
}

/** Requirements 2 to 8 of slice 3, one seed and one direction (both densities, ten minutes each). */
function farChecks(seed, dir) {
  CONFIG.tunnels = CONFIG.splits = true;
  CONFIG.lanes = 3;
  let n = 0, bad = 0, passed = null;
  const check = (ok, what) => { n++; if (!ok) { bad++; console.log('FAIL', `seed ${seed}, going ${dir}: ${what}`); } };
  const at = (density, what) => `density ${density}: ${what}`;
  const notes = [];
  for (const density of [10, 25]) {
    const r = farRun(seed, dir, density);
    notes.push(`d${density}: 2 km ${r.median2.toFixed(0)} km/h, ${(r.within25 * 100).toFixed(0)}% within 25, lorries ${r.truckFree.length ? Math.min(...r.truckFree).toFixed(0) + '..' + Math.max(...r.truckFree).toFixed(0) : '-'}, way back ${r.medianBack.toFixed(0)}, braking ${r.minFree.toFixed(2)}`);
    // 5. the way back is gentle: 100 m free ahead in its lane, the driver's own braking from the limit
    check(r.minFree >= -1.5, at(density, `a driver with 100 m free ahead brakes at ${r.minFree.toFixed(2)} m/s² in the last 600 m (at most 1.5)`));
    // 7. it stays safe: no contact
    check(r.contacts === 0, at(density, `${r.contacts} contacts`));
    // (at density 25 the flow is a jam in this model, as on any 100 road: the free-flow numbers are at density 10)
    if (density !== 10) continue;
    // 2. the flow swells together: 2 km after the way in the median car is at 150, give or take
    check(r.carAt2.length >= 30, at(density, `only ${r.carAt2.length} cars 2 km after the way in`));
    check(r.median2 >= 138 && r.median2 <= 160, at(density, `median car speed 2 km after the way in is ${r.median2.toFixed(1)} km/h (138..160)`));
    // 3. nobody is far out of line
    check(r.within25 >= 0.9, at(density, `only ${(r.within25 * 100).toFixed(0)}% of cars are within 25 km/h of the median`));
    // 4. freight keeps up
    check(r.truckFree.length >= 10, at(density, `only ${r.truckFree.length} lorries with 100 m free ahead`));
    const off = r.truckFree.filter((x) => x < 112 || x > 122);
    check(off.length === 0, at(density, `${off.length} lorries with 100 m free ahead outside 112..122: ${off.slice(0, 6).map((x) => x.toFixed(0)).join(', ')}`));
    // 6. it is over in the tube: 100 by the entrance of the way back
    check(r.carBack.length >= 30, at(density, `only ${r.carBack.length} cars at the way back`));
    check(r.medianBack >= 100 && r.medianBack <= 110, at(density, `median car speed at the entrance of the way back is ${r.medianBack.toFixed(1)} km/h (100..110)`));
    // 7. no jam that starts in the last 1,000 m
    check(r.slow1000 === 0, at(density, `${r.slow1000} car-steps under 60 km/h in the last 1,000 m before the way back`));
  }
  // 8. your car can do it: on cruise 150, from 100, it passes 145 within 60 s
  {
    const p = new Player(new Route(seed));
    p.s = T.b + 300;
    p.placeInLane(1, 100);
    p.adjustCruise(CONFIG.tunnel.farKmh - CONFIG.tunnel.homeKmh);
    const idle = { steer: 0, throttle: 0, brake: 0, analog: false };
    for (let t = 0; t < 60; t += 1 / 60) {
      p.update(1 / 60, idle, { vehicles: [], lanes: [] });
      if (p.speedKmh >= 145) { passed = t; break; }
    }
    check(passed != null, `your car on cruise 150 only reached ${p.speedKmh.toFixed(1)} km/h in 60 s (145 needed)`);
  }
  console.log(`${bad ? 'FAIL' : 'ok'}: seed ${seed}, going ${dir}: ${n} checks, ${bad} failed · ${notes.join(' · ')} · 100 to 145 in ${passed.toFixed(1)} s`);
  return bad ? 1 : 0;
}
