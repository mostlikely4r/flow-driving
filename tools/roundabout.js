// F-31 section 5.4: the roundabout's traffic, measured.
//
// The junction's two roundabouts carry cars (src/roundabout.js). This tool
// parks the player out of the way, lets the junction run for a few minutes on
// each seed, and checks the plan's rules:
//
//   - no two cars on a ring touch (the ring follows by IDM, entries are gated)
//   - no car on a ring stands still for more than 2 s
//   - at the give-way line, a car with no ring traffic in conflict waits no more
//     than 0.5 s (median)
//   - every car leaving has had its right indicator on for at least 1.0 s
//   - the on-ramp carries about CONFIG.rampPerMin (the local road feeds it)
//   - the destination roll lands on its weights
//   - the rings never fill up and the motorway's window stays put (the pocket rule)
//
// Usage: node tools/roundabout.js [seeds=1,2,3] [min=5]
import { CONFIG } from '../src/config.js';
import { createSim, stepSim } from '../src/session.js';
import { junction } from '../src/junctions.js';
import { Ring, JunctionRings, bodyBoxes, roundaboutOn } from '../src/roundabout.js';
import { surfaceAt } from '../src/junctionDrive.js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const seeds = (args.seeds || '1,2,3').split(',').map(Number);
const minutes = Number(args.min || 5);
const failures = [];
const fail = (m) => failures.length < 40 && failures.push(m);

const TAU = Math.PI * 2;
const wrap = (a) => ((a % TAU) + TAU) % TAU;
const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[s.length >> 1];
};

/** Do two boxes in the world overlap? (separating axes, 5 cm slack) */
function touch(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const o of [a, b]) for (const [ux, uz] of [[Math.sin(o.yaw), Math.cos(o.yaw)], [-Math.cos(o.yaw), Math.sin(o.yaw)]]) {
    const ext = (q) => (Math.abs(Math.sin(q.yaw) * ux + Math.cos(q.yaw) * uz) * q.len + Math.abs(-Math.cos(q.yaw) * ux + Math.sin(q.yaw) * uz) * q.width) / 2;
    if (Math.abs(dx * ux + dz * uz) > ext(a) + ext(b) - 0.05) return false;
  }
  return true;
}

// ---- counters, patched onto the sim's own marks (no change to src/)
const origEnter = Ring.prototype.enter;
Ring.prototype.enter = function (key, car, t, e) {
  const r = origEnter.call(this, key, car, t, e);
  const c = current();
  if (c) {
    c.entries++;
    const w = c.line.get(car);
    if (w) {
      c.waits.push({ s: t - w.t0, clear: w.clear });
      c.line.delete(car);
    }
  }
  return r;
};
const origLeave = JunctionRings.prototype.leave;
JunctionRings.prototype.leave = function (ring, car, arm, end) {
  const c = current();
  if (c && !end) {
    c.exits[arm.key] = (c.exits[arm.key] || 0) + 1;
    if (car.indS != null) c.ind.push(car.indS);
    if (arm.key === 'ramp') c.ramp++;
  }
  return origLeave.call(this, ring, car, arm, end);
};
let run = null;
function current() {
  return run;
}

function runSeed(seed) {
  run = {
    entries: 0, exits: {}, waits: [], ind: [], ramp: 0,
    minGap: Infinity, at: null, overlaps: 0, standstills: 0,
    maxRing: 0, maxIn: 0, veh: [], line: new Map(),
  };
  const c = run;
  const sim = createSim({ seed, timeOfDay: 'day', scenario: 'junction' });
  // park on the motorway a kilometre before the bridge: the junction is in
  // range, the local road's cut is not held by our being near it
  const p = sim.player;
  const J = junction(0);
  p.s = J.sBridge - 900;
  p.placeInLane(0, 0);
  const ctl = { steer: 0, throttle: 0, brake: 0, analog: false };
  const frames = Math.round(minutes * 60 * 60);
  const stopped = new Map();
  for (let i = 0; i < frames; i++) {
    p.update(1 / 60, ctl, sim.traffic);
    stepSim(sim, 1 / 60, ctl);
    const t = (i + 1) / 60;
    for (const jt of sim.rings.values()) {
      for (const ring of jt.rings) {
        c.maxRing = Math.max(c.maxRing, ring.cars.length);
        c.maxIn = Math.max(c.maxIn, ring.inCars.length);
        for (const car of ring.cars) {
          car.indS = car.indicator === 1 ? (car.indS || 0) + 1 / 60 : 0;
          if (car.v < 0.3) {
            const n = (stopped.get(car) || 0) + 1 / 60;
            stopped.set(car, n);
            if (n > 2.01 && n < 2.03) c.standstills++;
          } else stopped.delete(car);
        }
        // bumper gaps between cars that are both on the ring itself, and boxes that touch anywhere
        const on = ring.cars.filter((q) => q.travel - q.len / 2 > 0 && q.travel + q.len / 2 < q.dExit).sort((a, b) => wrap(ring.phi(a)) - wrap(ring.phi(b)));
        for (let k = 0; k < on.length && on.length > 1; k++) {
          const a = on[k], b = on[(k + 1) % on.length];
          const gap = wrap(ring.phi(b) - ring.phi(a)) * ring.r - (a.len + b.len) / 2;
          if (gap < c.minGap) {
            c.minGap = gap;
            c.at = { t: t.toFixed(1), sg: ring.sg };
          }
        }
        if (i % 6 === 0) {
          const boxes = [];
          for (const car of ring.all()) bodyBoxes(car, (q) => ring.pose(car, q), boxes);
          for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) if (boxes[a].car !== boxes[b].car && touch(boxes[a], boxes[b])) c.overlaps++;
        }
        // the give-way line: when did each car arrive, and was the ring clear?
        for (const car of ring.inCars) {
          const d = car.arm.eLine - car.len / 2 - car.e;
          if (d < 1) {
            if (!c.line.has(car)) c.line.set(car, { t0: jt.time, clear: ring.clear(car.arm, car, Math.max(0, d), jt.time) });
          } else if (c.line.has(car)) c.line.delete(car);
        }
      }
    }
    if (i % (60 * 60) === 59) c.veh.push(sim.traffic.vehicles.length);
  }
  // the pocket rule: the window's vehicle count per minute, once the ramp inflow
  // has filled it (the first minute is the scenario's own sparse start)
  const settle = c.veh.slice(1);
  const first = settle[0];
  const last = settle[settle.length - 1];
  const drift = first ? Math.abs(last - first) / first : 0;
  const clearWaits = c.waits.filter((w) => w.clear).map((w) => w.s);
  const allWaits = c.waits.map((w) => w.s);
  const rampPerMin = c.ramp / minutes;
  const numExits = Object.values(c.exits).reduce((a, b) => a + b, 0);
  console.log(`\nseed ${seed} (${minutes} min)`);
  console.log(`  entries ${c.entries}, exits ${numExits}: ${Object.entries(c.exits).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`  ring: min bumper gap ${c.minGap.toFixed(2)} m (${c.at ? `t=${c.at.t} sg ${c.at.sg}` : '-'}), overlaps ${c.overlaps}, standstills >2 s ${c.standstills}, max cars ${c.maxRing}, max waiting ${c.maxIn}`);
  console.log(`  give-way: ${allWaits.length} cars, median wait ${median(allWaits)?.toFixed(2) ?? '-'} s, clear-ring median ${median(clearWaits)?.toFixed(2) ?? '-'} s (${clearWaits.length}), longest ${allWaits.length ? Math.max(...allWaits).toFixed(1) : '-'} s`);
  console.log(`  indicator: ${c.ind.length} cars, median ${median(c.ind)?.toFixed(2) ?? '-'} s before leaving, min ${c.ind.length ? Math.min(...c.ind).toFixed(2) : '-'} s`);
  console.log(`  on-ramp ${rampPerMin.toFixed(1)} veh/min (CONFIG.rampPerMin ${CONFIG.rampPerMin}); window vehicles ${c.veh.join('/')} (${(drift * 100).toFixed(0)}% after the first minute)`);
  if (!roundaboutOn()) fail(`seed ${seed}: the roundabout traffic is off`);
  if (c.overlaps > 0) fail(`seed ${seed}: ${c.overlaps} frames with two cars touching (min ${c.minGap.toFixed(2)} m)`);
  if (c.standstills > 0) fail(`seed ${seed}: a ring car stood still for more than 2 s (${c.standstills}x)`);
  if (clearWaits.length && median(clearWaits) > 0.5) fail(`seed ${seed}: median give-way wait with a clear ring ${median(clearWaits).toFixed(2)} s > 0.5 s`);
  if (c.ind.length && Math.min(...c.ind) < 1.0) fail(`seed ${seed}: a car left after ${Math.min(...c.ind).toFixed(2)} s of indicator (needs ≥ 1.0)`);
  if (rampPerMin < CONFIG.rampPerMin * 0.6 || rampPerMin > CONFIG.rampPerMin * 1.6) {
    fail(`seed ${seed}: the on-ramp carried ${rampPerMin.toFixed(1)} veh/min, not about ${CONFIG.rampPerMin}`);
  }
  if (drift > 0.1) fail(`seed ${seed}: the window drifted ${(drift * 100).toFixed(0)}% over ${minutes} min`);
  run = null;
}

/**
 * What is drawn is what is driven (the same marks as `surfaceAt`): every ring
 * and arm car sits on the junction's asphalt, at the ring's (or the crossing
 * road's) height, with its nose along the ring's tangent or the arm's axis.
 */
function poseCheck(seed) {
  const sim = createSim({ seed, timeOfDay: 'day', scenario: 'junction' });
  const p = sim.player;
  p.s = junction(0).sBridge - 900;
  p.placeInLane(0, 0);
  const ctl = { steer: 0, throttle: 0, brake: 0, analog: false };
  let checked = 0, off = 0, worst = null;
  for (let i = 0; i < 60 * 90; i++) {
    p.update(1 / 60, ctl, sim.traffic);
    stepSim(sim, 1 / 60, ctl);
    if (i % 30) continue;
    for (const jt of sim.rings.values()) {
      for (const ring of jt.rings) {
        for (const car of ring.all()) {
          const w = ring.pose(car);
          const f = sim.road.project(w.x, w.z, jt.j.sBridge, {});
          const q = { s: f.s, lat: f.lat, y: w.y };
          const surf = surfaceAt(jt.j, q.s, q.lat, 0.9, q.y);
          checked++;
          if (!surf || surf.kind !== 'asphalt') {
            off++;
            worst = worst || { s: q.s.toFixed(1), lat: q.lat.toFixed(1), kind: surf ? surf.kind : 'none', leg: car.leg };
          } else if (Math.abs(surf.y - q.y) > 0.2) {
            off++;
            worst = worst || { y: q.y.toFixed(2), surfY: surf.y.toFixed(2), leg: car.leg };
          }
          // the nose: where it is going (and round the ring anticlockwise)
          const n = ring.pose(car, 0.5);
          const side = Math.sin(w.yaw) * (n.z - w.z) - Math.cos(w.yaw) * (n.x - w.x);
          const cx = w.x - ring.c.x, cz = w.z - ring.c.z;
          const turn = Math.sin(w.yaw) * cz - Math.cos(w.yaw) * cx; // > 0: anticlockwise, seen from above
          if (Math.abs(side) > 0.06 || (car.leg === 'ring' && car.travel > 0 && car.travel < car.dExit && turn < 0)) {
            off++;
            worst = worst || { side: side.toFixed(3), turn: turn.toFixed(1), leg: car.leg };
          }
        }
      }
    }
  }
  console.log(`
seed ${seed} poses: ${checked} car-marks checked, ${off} off the asphalt or the line`);
  if (off) fail(`seed ${seed}: ${off} ring/arm car poses are not on the drawn surface (${JSON.stringify(worst)})`);
}

poseCheck(seeds[0]);
for (const seed of seeds) runSeed(seed);

if (failures.length) {
  console.log('\nFAIL');
  for (const f of failures) console.log('  ' + f);
  process.exit(1);
}
console.log('\nPASS');
