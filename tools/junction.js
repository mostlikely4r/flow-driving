// F-65 probe: drive the aansluiting the way a player does, in the real sim
// (session.js, with an oncoming carriageway as the browser has it), and check
// that what you drive on is what is drawn.
//
// Per seed: the motorway to the junction, up the exit road, round the near
// roundabout, over the bridge, round the far roundabout, down its on-ramp, and
// away along the other carriageway. A waypoint follower steers; the probe
// watches the surface under every step, the height, the direction flip, the
// traffic you end up among, and collisions.
//
// Also a table test of the surfaces themselves: the exit road, the rings, the
// crossing road and both on-ramps must join with no step at their edges.
//
// Usage: node tools/junction.js [seeds=1,2,3] [v=1]
import { CONFIG } from '../src/config.js';
import { KMH, clamp, wrapAngle } from '../src/util.js';
import { laneLat } from '../src/layout.js';
import { createSim, stepSim, drainEvents } from '../src/session.js';
import { Traffic } from '../src/traffic.js';
import { junction, exitPath, rampPath, mirrorS, RAMP_TOP_LAT, crossRoadY } from '../src/junctions.js';
import { ringsOf, surfaceAt, RING, ARM_END } from '../src/junctionDrive.js';
import { steerKeys } from './lib/keys.js';

// The probe drives the rings alone (it never gives way): the traffic on them is
// checked by `npm run roundabout` (F-31 5.4).
CONFIG.roundabouts.enabled = false;

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const seeds = (args.seeds || '1,2,3').split(',').map(Number);
const failures = [];
const fail = (m) => failures.length < 40 && failures.push(m);

const TAU = Math.PI * 2;
const J = junction(0);

// ---------------------------------------------------------------- surfaces
/** Walk a path of (s, lat) points at 2 m, in segments, and report the biggest height step. */
function walk(label, segs) {
  let maxStep = 0, at = null;
  const kinds = new Set();
  for (const pts of segs) {
    let prev = null;
    for (const { s, lat } of pts) {
      const r = surfaceAt(J, s, lat, 0.92, prev ? prev.y : 0);
      if (!r) {
        fail(`${label}: no surface at s ${s.toFixed(0)} lat ${lat.toFixed(1)}`);
        prev = null;
        continue;
      }
      kinds.add(r.kind);
      if (prev && Math.abs(r.y - prev.y) > 0.15) {
        const step = Math.abs(r.y - prev.y);
        if (step > maxStep) {
          maxStep = step;
          at = `${s.toFixed(0)}/${lat.toFixed(1)}`;
        }
      }
      prev = { y: r.y, s, lat };
    }
  }
  return { maxStep, at, kinds: [...kinds] };
}

function surfaceTable() {
  const near = ringsOf(J)[0];
  const far = ringsOf(J)[1];
  const segs = [];
  const line = (f) => {
    const pts = [];
    f((s, lat) => pts.push({ s, lat }));
    segs.push(pts);
  };
  // up the exit road's centre line, then round the near ring, then over the bridge
  line((add) => {
    for (let s = J.exitGore; s <= J.exitTop; s += 2) add(s, exitPath(J, Math.min(s, J.exitTop)).lat);
  });
  line((add) => {
    for (let a = Math.PI; a >= -Math.PI / 2 - 1e-6; a -= TAU / 240) add(J.sBridge + Math.cos(a) * 14, near.lat + Math.sin(a) * 14);
  });
  line((add) => {
    for (let lat = near.lat - 14; lat >= far.lat + 14; lat -= 2) add(J.sBridge, lat);
  });
  line((add) => {
    for (let a = Math.PI / 2; a >= -Math.PI - 1e-6; a -= TAU / 240) add(J.sBridge + Math.cos(a) * 14, far.lat + Math.sin(a) * 14);
  });
  line((add) => {
    for (let s = mirrorS(J, J.rampTop); s >= mirrorS(J, J.s0); s -= 2) add(s, -rampPath(J, mirrorS(J, s)).lat);
  });
  // out along the crossing road to its end
  line((add) => {
    for (let lat = far.lat - 14; lat >= -ARM_END + 4; lat -= 2) add(J.sBridge, lat);
  });
  const w = walk('the loop', segs);
  // (a 1:2 embankment side is 0.25 m per 2 m sample: that is a slope, not a step)
  if (w.maxStep > 0.3) fail(`surfaces: a ${w.maxStep.toFixed(2)} m step at s/lat ${w.at}`);
  if (w.kinds.includes('island')) fail(`surfaces: the path crosses the island (${w.kinds})`);
  // the crossing road's height is crossRoadY's, and the rings sit on the plateau
  for (const lat of [0, 8, 23, 40, 61.25, 80, 100, 130, 200, 290]) {
    const r = surfaceAt(J, J.sBridge, lat, 0.92, 6.1);
    if (!r) fail(`surfaces: nothing on the crossing road at lat ${lat}`);
    else if (Math.abs(r.y - crossRoadY(Math.abs(lat))) > 0.15) fail(`surfaces: y ${r.y.toFixed(2)} at lat ${lat}, crossRoadY ${crossRoadY(Math.abs(lat)).toFixed(2)}`);
  }
  return w;
}


// ---------------------------------------------------------------- the drive
function run(seed, keys) {
  CONFIG.lanes = 3;
  CONFIG.trafficDensity = 10;
  CONFIG.junctionDrive = true;
  const sim = createSim({ seed, timeOfDay: 'day', scenario: 'junction' });
  const { player: p, road } = sim;
  // no traffic on your own carriageway for the probe; the other one is filled
  for (const v of sim.traffic.vehicles) sim.traffic.onRemove(v);
  sim.traffic.vehicles.length = 0;
  sim.traffic.ramps.length = 0;
  sim.traffic.exits.length = 0;
  sim.traffic.buildLanes(null);
  const onc = new Traffic({ dir: -1, density: CONFIG.oncomingDensity, ahead: 2100, behind: 350, seed: seed + 2, limitKmh: 100, spawnBehind: false });
  sim.oncoming = onc;
  onc.initialFill(p.s, null);
  // a clear gap at the far ramp's foot, so the merge is not a gamble (the probe
  // tests the surfaces and the flip, not your gap choice)
  const mergeS = mirrorS(J, J.s0);
  const clearGap = () => {
    onc.vehicles = onc.vehicles.filter((v) => Math.abs(-v.u - mergeS) > 250);
    onc.buildLanes(null);
  };
  clearGap();
  sim.journal.start({ kind: 'bot', driver: 'junction', seed, scenario: 'junction', player: p, recordFps: false });

  const latC = RAMP_TOP_LAT();
  const wp = [];
  const add = (s, lat, kmh) => {
    const w = road.toWorld(s, lat, {});
    wp.push({ x: w.x, z: w.z, kmh });
  };
  // 1. the motorway, then the exit lane
  for (let s = p.s + 30; s < J.exitGore - 20; s += 25) add(s, laneLat(0), 100);
  add(J.exitGore - 10, laneLat(0), 90);
  // 2. up the exit road
  for (let s = J.exitGore + 5; s <= J.exitTop; s += 8) add(s, exitPath(J, s).lat, s < J.exitGore + 120 ? 65 : 45);
  // 3. round the near ring, right and round to the bridge's arm (3/4); the line
  // runs a little outside the middle so that a chord is still on the asphalt
  for (let a = Math.PI; a >= -Math.PI / 2 - 1e-6; a -= 0.06) add(J.sBridge + Math.cos(a) * 15.2, latC + Math.sin(a) * 15.2, 24);
  // 4. over the bridge to the far ring
  for (let lat = latC - 15.2; lat >= -latC + 15.2; lat -= 4) add(J.sBridge, lat, 40);
  // 5. round the far ring to its on-ramp (3/4)
  for (let a = Math.PI / 2; a >= -Math.PI - 1e-6; a -= 0.06) add(J.sBridge + Math.cos(a) * 15.2, -latC + Math.sin(a) * 15.2, 24);
  // 6. down the far on-ramp
  for (let s = mirrorS(J, J.rampTop) - 5; s >= mirrorS(J, J.s0); s -= 8) add(s, -rampPath(J, mirrorS(J, s)).lat, 45);
  // 7. merge and away along the other carriageway
  // (just outside lane 0's centre: in the lane's list for the AI behind you, and
  // clear of a car driving the lane's middle, so the probe is not a merge gamble)
  for (let s = mirrorS(J, J.s0) - 20; s >= mirrorS(J, J.s0) - 900; s -= 25) add(s, -(laneLat(0) + 1.8), 100);

  const dt = 1 / 60;
  let t = 0;
  const until = 300;
  let i = 0;
  let flipT = null, flipS = null;
  let crashes = 0;
  let yMin = Infinity, yMax = -Infinity;
  const kinds = new Map();
  let nullOffBand = 0;
  let inLanes = 0;
  let stuckT = 0;
  while (t < until) {
    // pure pursuit: the first waypoint beyond a speed-dependent look-ahead
    const look = clamp(6 + p.v * 0.85, 8, 26);
    while (i < wp.length - 1) {
      const d = Math.hypot(wp[i].x - p.x, wp[i].z - p.z);
      if (d < look) i++;
      else break;
    }
    const tgt = wp[i];
    const dx = tgt.x - p.x, dz = tgt.z - p.z;
    const desired = Math.atan2(dx, dz);
    const err = wrapAngle(desired - p.yaw);
    const steer = keys ? steerKeys(p, tgt) : clamp(-err * 3.0, -1, 1);
    // keep some distance to the car ahead (the oncoming traffic's, once you are on it)
    const lead = p.leader;
    const wantKmh = lead && p.leaderGap < 90 ? Math.min(tgt.kmh, lead.v / KMH + (p.dir < 0 && !p.drive ? clamp((p.leaderGap - 25) / 3, -15, 8) : 8)) : tgt.kmh;
    const want = wantKmh * KMH;
    const dv = want - p.v;
    const ctl = { steer, throttle: clamp(dv / 4, 0, 1), brake: clamp(-dv / 6, 0, 0.85), analog: !keys };
    p.cc.on = false;
    stepSim(sim, dt, ctl);
    for (const ev of drainEvents(sim)) {
      if (ev.type !== 'crash') continue;
      crashes++;
      if (args.v) console.log(`  crash t ${t.toFixed(1)} s ${p.s.toFixed(0)} lat ${p.lat.toFixed(1)} dir ${p.dir} v ${(p.v * 3.6).toFixed(0)} drive ${p.drive ? p.drive.kind + ':' + (p.drive.ribbon || '') : 'none'} ${JSON.stringify(ev)}`);
    }
    crashes += sim.crash ? sim.crash.hits.splice(0).length : 0; // (F-70: from 8 km/h a hit is crash.js's)
    t += dt;
    yMin = Math.min(yMin, p.y);
    yMax = Math.max(yMax, p.y);
    if (p.drive) {
      kinds.set(p.drive.kind, (kinds.get(p.drive.kind) || 0) + dt);
      if (p.drive.kind === 'island') fail(`seed ${seed}${keys ? ' (keys)' : ''}: drove across the island at t ${t.toFixed(1)} s`);
    } else if (Math.abs(p.latLocal) > 18) nullOffBand++;
    if (flipT == null && p.dir < 0) {
      flipT = t;
      flipS = p.s;
      // (and again now: three minutes on, others have driven into it)
      clearGap();
    }
    if (p.dir < 0 && Math.abs(p.latLocal) < 16) inLanes++;
    if (p.v < 0.5) stuckT += dt;
    else stuckT = 0;
    if (stuckT > 6) {
      fail(`seed ${seed}: stopped for 6 s at s ${p.s.toFixed(0)} lat ${p.lat.toFixed(1)} y ${p.y.toFixed(1)} drive ${p.drive ? p.drive.kind : 'none'}`);
      break;
    }
    if (i >= wp.length - 1 && t > 1) break;
  }
  const tag = `seed ${seed}${keys ? ' (keys)' : ''}`;
  if (i < wp.length - 1) fail(`${tag}: only reached waypoint ${i}/${wp.length}`);
  if (flipT == null) fail(`${tag}: never reached the other carriageway`);
  else {
    if (!(flipS > mirrorS(J, J.s0) - 30 && flipS < mirrorS(J, J.rampTop))) fail(`${tag}: the flip came at s ${flipS.toFixed(0)}, not at the far ramp's foot`);
    if (p.dir !== -1) fail(`${tag}: direction ${p.dir} at the end`);
    if (Math.abs(p.u + p.s) > 0.01) fail(`${tag}: u ${p.u.toFixed(2)} is not −s ${(-p.s).toFixed(2)}`);
    if (!(p.lat < 0)) fail(`${tag}: on the other carriageway lat is ${p.lat.toFixed(1)}`);
    const inOnc = onc.lanes.some((l) => l.includes(p.proxy));
    if (!inOnc) fail(`${tag}: the oncoming traffic's lanes do not contain you`);
    if (onc.vehicles.length < 20) fail(`${tag}: only ${onc.vehicles.length} cars on the other carriageway`);
  }
  if (crashes) fail(`${tag}: ${crashes} collisions`);
  if (nullOffBand > 3) fail(`${tag}: ${nullOffBand} steps off the motorway with no surface`);
  if (yMax < 5.5) fail(`${tag}: the highest surface was ${yMax.toFixed(2)} m (the embankment was never reached)`);
  if (yMin < -0.5) fail(`${tag}: y went to ${yMin.toFixed(2)}`);
  if (!kinds.has('asphalt')) fail(`${tag}: never on asphalt?`);
  if (!(inLanes > 3)) fail(`${tag}: never in the other carriageway's lanes`);
  // the outer side is not a wall: park in the polder beside the junction and
  // check that nothing snaps you back onto the motorway
  const w = road.toWorld(J.sBridge, 150, {});
  Object.assign(p, { x: w.x, z: w.z, v: 0, dir: 1, u: p.s, latLocal: p.lat });
  stepSim(sim, 1 / 60, { steer: 0, throttle: 0, brake: 1, analog: true });
  if (Math.abs(Math.abs(p.lat) - 150) > 2) fail(`${tag}: the polder snapped you back to lat ${p.lat.toFixed(1)}`);
  if (Math.abs(p.y + 0.24) > 0.05) fail(`${tag}: polder y ${p.y.toFixed(2)}, not the field's level`);
  return { yMax, yMin, kinds: [...kinds.keys()], flipT };
}

// ---------------------------------------------------------------- main
const t0 = Date.now();
const tab = surfaceTable();
console.log(`surfaces: ${tab.kinds.join(', ')}; biggest step ${tab.maxStep.toFixed(2)} m${tab.at ? ` at ${tab.at}` : ''}`);
const DRIVERS = args.keys === '1' ? [true] : args.keys === '0' ? [false] : [false, true];
for (const keys of DRIVERS) for (const seed of seeds) {
  const r = run(seed, keys);
  console.log(`seed ${seed}${keys ? ' (keys)' : ''}: y ${r.yMin.toFixed(2)}..${r.yMax.toFixed(2)} m, ${r.kinds.join('/')}, flip at ${r.flipT ? r.flipT.toFixed(1) + ' s' : 'never'}`);
}
console.log(`\n${failures.length === 0 ? 'PASS' : 'FAIL'} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
for (const f of failures) console.log(`  ${f}`);
process.exit(failures.length ? 1 : 0);
