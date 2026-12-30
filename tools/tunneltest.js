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
// Usage: node tools/tunneltest.js [--seeds=1,2,3,4,5] [--min=10]
import { spawn } from 'node:child_process';
import { CONFIG } from '../src/config.js';
import { Route, SPLIT } from '../src/route.js';
import { Rails, bindRails } from '../src/rail.js';

import { TUNNEL as T, inFarLand, worldAt, bodyWorldAt, otherWorld, tunnelAt, railLatAt, innerLatAt, nearTunnel, toPortal, trackLift, tubeWall } from '../src/tunnel.js';
import { junctionsNear, overpassS, inSplitZone } from '../src/junctions.js';
import { landH, landRow, rowH, estatesNear } from '../src/land.js';
import { landmarksNear, relicsNear } from '../src/landmarks.js';
import { AIR, comes, planFlight, poseAt, heardAt } from '../src/farAirliner.js';
import { plantsFor } from '../src/planting.js';
import { guardrailLat, outerEdgeLine, pavementEdge, vergeY } from '../src/layout.js';
import { trackUnder } from '../src/futureScenery.js';
import { Traffic } from '../src/traffic.js';
import { Player } from '../src/player.js';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `=${d}`).split('=')[1];
const SEEDS = arg('seeds', '1,2,3,4,5').split(',').map(Number), MIN = +arg('min', 10);
// each seed in a process of its own, side by side
if (SEEDS.length > 1) {
  const codes = await Promise.all(SEEDS.map((s) => new Promise((r) => spawn(process.execPath, [process.argv[1], `--seeds=${s}`, `--min=${MIN}`], { stdio: 'inherit' }).on('close', r))));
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

for (const seed of SEEDS) {
  CONFIG.seed = seed;
  const road = new Route(seed), rails = new Rails(road, seed);
  bindRails(rails);
  const at = (what) => `seed ${seed}: ${what}`;
  // 1. clear
  check(junctionsNear(T.clearA, T.clearB).length === 0, at('a junction in the clear stretch'));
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
  for (let s = T.b; s < T.c; s++) check(trackUnder(s) >= CONFIG.future.highUnder - 1e-9 && Math.abs(trackUnder(s + 1) - trackUnder(s)) < 0.02, at(`the guideway at ${s}: ${trackUnder(s)}`));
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
check(!nearTunnel(7000, 13000) && worldAt(9000, 'now') === 'now' && bodyWorldAt(9000, 1, 'now') === 'now' && !tunnelAt(7100) && innerLatAt(7100, 0.32) === 0.32 && railLatAt(7100, 16.25, 11.85) === 16.25 && trackLift(7700) === 0, 'tunnels off, and there is still one');
console.log(`${bad ? 'FAIL' : 'ok'}: seed ${SEEDS[0]}: ${n} checks, ${bad} failed, ${seen.join(' and ')} cars through a tube`);
process.exit(bad ? 1 : 0);
