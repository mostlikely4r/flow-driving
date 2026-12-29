// F-30 step 1 probe: drive the player through one split in each group, on a
// few seeds, in the real sim (session.js), with an oncoming carriageway as the
// browser has it. A small lane-keeping controller holds the lane you ask for:
// lane 1 to go straight on, lane −2 (the right branch lane) to bear off.
//
// Checks, per run: the route is continuous (your car never jumps in the world,
// nor does any vehicle), you chose the group you were in, a branch choice is
// followed by the re-base, after which the lanes and the limit are the
// branch's; no vehicle is ever in a lane its road does not have at its s; the
// window's vehicle count is back near its target within 60 s of the cut; no
// collisions.
//
// Usage: node tools/splitprobe.js [seeds=1,2,3]
import { CONFIG } from '../src/config.js';
import { KMH, clamp, wrapAngle } from '../src/util.js';
import { laneLat, nLanes } from '../src/layout.js';
import { createSim, stepSim, drainEvents, playerLimit } from '../src/session.js';
import { Traffic } from '../src/traffic.js';
import { SPLIT, joinPose } from '../src/route.js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const seeds = (args.seeds || '1,2,3').split(',').map(Number);
const failures = [];
const fail = (m) => failures.length < 60 && failures.push(m);

function run(seed, group) {
  CONFIG.lanes = 3;
  CONFIG.trafficDensity = 10;
  CONFIG.adaptiveCruise = true; // (the probe keeps its distance; it is not testing your brakes)
  const sim = createSim({ seed, timeOfDay: 'day', scenario: 'split' });
  const { player: p, route } = sim;
  // the other carriageway, as main.js has it (visuals only, but it is cut and re-based too)
  const onc = new Traffic({ dir: -1, density: CONFIG.oncomingDensity, ahead: 2100, behind: 350, seed: seed + 2, limitKmh: 100, spawnBehind: false });
  onc.initialFill(p.s, null);
  sim.oncoming = onc;
  sim.journal.start({ kind: 'bot', driver: 'probe', seed, scenario: 'split', player: p, recordFps: false });
  const node = route.pendingNode(p.s, 4000);
  if (!node) return fail(`seed ${seed}: no split ahead of the scenario start`);
  const tag = `seed ${seed} ${group}`;
  const N = node.edge.lanes, m = node.branch.lanes;
  const want = group === 'branch' ? -m : 1; // the rightmost branch lane, or the middle lane
  const dt = 1 / 60;
  let t = 0;
  let last = { x: p.x, z: p.z };
  const lastPos = new Map(); // vehicle id -> {x, z, v}
  let crashes = 0, cushions = 0;
  let chooseT = null, rebaseT = null, cutT = null;
  let countAtCut = null, countLater = null;
  const worldOf = (tr, veh) => {
    const road = tr.road || route;
    const s = tr.dir * veh.u;
    // (step 3: coming in over the flyover, or out on the branch's oncoming side past A)
    if (veh.conn && veh.lane < 0 && s > veh.conn.sB) return joinPose(veh.conn, s, veh.latLocal, tr.N);
    const q = road.sample(s, {});
    const lat = tr.dir * veh.latLocal;
    return { x: q.x + q.nx * lat, z: q.z + q.nz * lat };
  };
  const until = (node.g - p.s) / (90 * KMH) + 200;
  while (t < until) {
    // lane keeping: before the nose the target is `want` in the trunk's frame; after it the same lane renumbered
    // (a lane that has not opened yet is not one to aim for)
    const open = node.chosen ? 0 : -Math.floor(route.layoutAt(p.s).extra + 1e-9);
    const lane = node.chosen === 'branch' ? want + m : Math.max(want, open);
    const target = laneLat(lane, nLanes());
    const err = wrapAngle(p.yaw - p.roadH);
    const e = target - p.lat;
    const steer = clamp(0.22 * e + 2.2 * err, -1, 1);
    const ctl = { steer, throttle: 0, brake: 0, analog: true };
    if (!p.cc.on) p.toggleCruise();
    p.cc.set = 100;
    stepSim(sim, dt, ctl);
    // (the oncoming carriageway is stepped inside stepSim now: F-65)
    for (const ev of drainEvents(sim)) {
      if (ev.type === 'crash') {
        crashes++;
        if (args.v) {
          console.log(`  crash t ${t.toFixed(2)} s ${p.s.toFixed(1)} lat ${p.lat.toFixed(2)} lane ${p.lane} ${JSON.stringify(ev)}`);
          for (const tr of [sim.traffic, ...sim.others]) for (const v of tr.vehicles) if (Math.abs(v.u - p.s) < 30) console.log(`    ${tr === sim.traffic ? 'mine' : 'other'} N${tr.N} id ${v.id} s ${v.u.toFixed(1)} lane ${v.lane} lat ${v.latLocal.toFixed(2)} v ${(v.v * 3.6).toFixed(0)}`);
        }
        if (ev.cushion) cushions++;
      }
    }
    // (F-70: a hit of 8 km/h or more is not a `crash` event any more, but crash.js's)
    for (const h of sim.crash ? sim.crash.hits.splice(0) : []) {
      crashes++;
      if (h.with === 'cushion') cushions++;
      if (args.v) console.log(`  hit t ${t.toFixed(2)} s ${p.s.toFixed(1)} with ${h.with}, ${(h.dvMine * 3.6).toFixed(0)} km/h`);
    }
    t += dt;
    // your car: continuous in the world
    const step = Math.hypot(p.x - last.x, p.z - last.z);
    if (step > p.v * dt + 0.05) fail(`${tag}: your car jumped ${step.toFixed(2)} m at t ${t.toFixed(2)} s ${p.s.toFixed(1)}`);
    last = { x: p.x, z: p.z };
    // everyone else: continuous, and in a lane their road has
    const seen = new Set();
    for (const tr of [sim.traffic, ...sim.others, onc]) {
      for (const veh of tr.vehicles) {
        seen.add(veh.id);
        // (step 2: a car bound for the branch is in the split's lanes −1..−m before the nose)
        const lo = veh.splitTo ? -veh.splitTo.branch.lanes : veh.conn ? -veh.conn.m : -1;
        if (veh.lane < lo || veh.lane >= tr.N || veh.targetLane >= tr.N || veh.targetLane < lo) fail(`${tag}: vehicle ${veh.id} in lane ${veh.lane} of a ${tr.N}-lane road`);
        if (veh.lane === -1 && !veh.ramp && !veh.exit && !veh.splitTo && !veh.conn) fail(`${tag}: vehicle ${veh.id} on the hard shoulder`);
        if (veh.lane < 0 && veh.splitTo && tr.dir * veh.u > veh.splitTo.g + 5) fail(`${tag}: vehicle ${veh.id} still in the trunk's lane ${veh.lane} ${(tr.dir * veh.u - veh.splitTo.g).toFixed(0)} m past the nose`);
        const w = worldOf(tr, veh);
        const pr = lastPos.get(veh.id);
        if (pr && Math.hypot(w.x - pr.x, w.z - pr.z) > pr.v * dt + 2.0) fail(`${tag}: vehicle ${veh.id} jumped ${Math.hypot(w.x - pr.x, w.z - pr.z).toFixed(1)} m at t ${t.toFixed(2)}`);
        lastPos.set(veh.id, { x: w.x, z: w.z, v: Math.max(veh.v, 1) });
      }
    }
    for (const id of [...lastPos.keys()]) if (!seen.has(id)) lastPos.delete(id);
    if (node.chosen && chooseT == null) chooseT = t;
    if (node.rebased && rebaseT == null) rebaseT = t;
    if (node.chosen && cutT == null && p.s > node.cut) {
      cutT = t;
      countAtCut = sim.traffic.vehicles.length;
    }
    if (cutT != null && countLater == null && t > cutT + 60) countLater = sim.traffic.vehicles.length;
    if (cutT != null && t > cutT + 61) break;
  }
  const tr = sim.traffic;
  const target = ((tr.density * tr.N) / 1000) * (tr.ahead + tr.behind) * tr.densityFactor(p.s) * (tr.densityScale ?? 1);
  if (!node.chosen) fail(`${tag}: never reached the nose`);
  else if (node.chosen !== group) fail(`${tag}: held lane ${want} but took the ${node.chosen}`);
  if (group === 'branch') {
    if (!node.rebased) fail(`${tag}: no re-base after the branch`);
    if (nLanes() !== m || tr.N !== m) fail(`${tag}: after the re-base the road has ${nLanes()} lanes (traffic ${tr.N}), not the branch's ${m}`);
    if (playerLimit(sim) !== 100) fail(`${tag}: limit ${playerLimit(sim)} after the branch, not 100`);
    if (onc.N !== m) fail(`${tag}: oncoming has ${onc.N} lanes after the re-base`);
  } else if (nLanes() !== N) fail(`${tag}: straight on, the road has ${nLanes()} lanes`);
  if (sim.others.length) fail(`${tag}: ${sim.others.length} other road(s) still simulated a minute after the cut`);
  if (countLater != null && countLater < 0.75 * target) fail(`${tag}: ${countLater} vehicles 60 s after the cut, target ~${target.toFixed(0)}`);
  if (crashes) fail(`${tag}: ${crashes} collision(s)${cushions ? ` (${cushions} into the cushion)` : ''}`);
  const routeEv = sim.journal.data.events.filter((e) => e.type === 'route');
  console.log(
    `${tag.padEnd(18)} chose ${node.chosen ?? '-'} at ${chooseT?.toFixed(0) ?? '-'} s, re-base ${rebaseT?.toFixed(0) ?? '-'} s, ` +
      `lanes ${nLanes()}, limit ${playerLimit(sim)}, vehicles ${countAtCut ?? '-'} at the cut → ${countLater ?? '-'} a minute on (target ~${target.toFixed(0)}), ` +
      `route events ${routeEv.map((e) => e.kind).join('+') || '-'}, crashes ${crashes}`,
  );
}

const t0 = Date.now();
for (const seed of seeds) for (const group of ['continue', 'branch']) run(seed, group);
console.log(`\n${failures.length ? failures.map((f) => `FAIL ${f}`).join('\n') : 'ok: both groups on every seed'} · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
process.exit(failures.length ? 1 : 0);
