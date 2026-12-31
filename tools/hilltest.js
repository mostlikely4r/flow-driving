// F-48 nroad build C: two lanes each way at the hill, and the zip (seeds side by side).
//  C2 the shape: roadAt at x 0, 200, 265, 330 and 400; the road's middle and half-width step
//     at most 0.1 m a metre, a lane centre at most 0.12 (6.6 degrees; the pose cap is 5.6)
//  C3 people overtake: at 7 a minute at least 5 in 30 minutes over 3 seeds together, at 14 too;
//     none outside m - 226 to m + 247
//  C4 nobody touches: 0 contacts, 0 cars in lane 1 outside that stretch (a car that has begun
//     its move out of lane 1 is crossing over, not in lane 1)
//  C5 the zip is calm: at 7 a minute no braking over -4.5 m/s², at most 20 s of standing per
//     direction in 30 minutes; at 14: no braking over -6, at most 60 s
//  C6 you can drive it: the bot, 5 minutes on 3 seeds: 0 collisions, no jump over 5 cm
//  D2 the hill leaves the road free: no triangle of the hill, its walkway or its barriers, near
//     or far, comes into the way through (lateral 6.25 to 14.65, from 0.2 to 4.6 m high)
//  D6 the light and the sound inside: insideHill against s, 0 to 1 over 10 m and back
// Usage: node tools/hilltest.js [--seeds=1,2,3]
import { spawn } from 'node:child_process';
import { CONFIG } from '../src/config.js';
import { Route } from '../src/route.js';
import { NroadNet } from '../src/nroad.js';
import { junction } from '../src/junctions.js';
import { HILL_BODY, hillOf, insideHill, roadAt } from '../src/futureRoad.js';
import { hillPieces } from '../src/futureHill.js';
import { createSim, advanceDrive, placeOnNroad } from '../src/session.js';
import { Perception } from '../src/perception.js';
import { BotDriver } from '../src/botDriver.js';
import { mulberry32, KMH } from '../src/util.js';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `=${d}`).split('=')[1];
const SEEDS = arg('seeds', '1,2,3').split(',').map(Number);
const MIN = 30;
const RATES = [7, 14];
const LIMIT = { 7: { brake: -4.5, stand: 20 }, 14: { brake: -6, stand: 60 } };

if (SEEDS.length > 1) {
  //  each seed in a process of its own, side by side
  const runs = await Promise.all(SEEDS.map((s) => new Promise((res) => {
    const out = [];
    const c = spawn(process.execPath, [process.argv[1], `--seeds=${s}`], { stdio: ['ignore', 'pipe', 'inherit'] });
    c.stdout.on('data', (d) => out.push(String(d)));
    c.on('close', (code) => res({ seed: s, code, text: out.join('') }));
  })));
  let bad = 0;
  const all = [];
  for (const r of runs) {
    for (const line of r.text.split('\n')) {
      if (line.startsWith('FAIL') || line.startsWith('D6')) console.log(line);
      if (line.startsWith('JSON ')) all.push(...JSON.parse(line.slice(5)));
    }
    if (r.code) bad++;
  }
  const seven = all.filter((x) => x.rate === 7);
  const over = seven.reduce((a, x) => a + x.overtakes, 0);
  if (over < 5) { console.log(`FAIL C3: only ${over} overtakes at 7 a minute over ${SEEDS.length} seeds, both ways`); bad++; }
  if (bad) { console.log('FAIL'); process.exit(1); }
  console.log(`ok: ${SEEDS.length} seeds: overtakes at 7 a minute ${over} over ${SEEDS.length} seeds, both ways, ${seven.length} runs`);
  process.exit(0);
}

const seed = SEEDS[0];
CONFIG.tunnels = CONFIG.splits = true;
CONFIG.lanes = 3;
CONFIG.seed = seed;
const road = new Route(seed);
const net0 = new NroadNet({ road, seed });
const far = net0.rootsOf(junction(2));
const edge = [far[1], far[-1]].find((e) => hillOf(e));
if (!edge) { console.log(`FAIL seed ${seed}: no far N-80 edge has a hill`); process.exit(1); }
const hill = hillOf(edge);
const c = hill.c;
let bad = 0;
const check = (ok, what) => { if (!ok) { console.log(`FAIL seed ${seed}: ${what}`); bad++; } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

// ---------------------------------------------------------------- C2: the shape
const at = (x) => roadAt(edge, c + x);
const near2 = (r, o) => near(r.k, o.k, 1e-9) && near(r.off, o.off, 1e-9) && near(r.w, o.w, 1e-9) && near(r.lane0, o.lane0, 1e-9) && near(r.lane1, o.lane1, 1e-9);
const shape = [
  [0, { k: 1, off: 10.45, w: 3.45, lane0: 12, lane1: 8.9 }],
  [200, { k: 1, off: 10.45, w: 3.45, lane0: 12, lane1: 8.9 }],
  [265, { k: 0.5, off: 6.2, w: 2.56, lane0: 6.975, lane1: 5.425 }],
  [330, { k: 0, off: 1.95, w: 1.67, lane0: 1.95, lane1: 1.95 }],
  [400, { k: 0, off: 1.95, w: 1.67, lane0: 1.95, lane1: 1.95 }],
];
for (const [x, want] of shape) {
  for (const s of [c - x, c + x]) {
    const r = roadAt(edge, s);
    check(near2(r, want), `roadAt at x ${x} (s ${s}): ${JSON.stringify(r)}`);
  }
}
// no step: the road's middle and half-width change by at most 0.1 m a metre, and the lanes stay
// inside its edges; the steepest lane centre is 0.116 m/m (6.6°, the pose cap is 5.6°)
let prev = roadAt(edge, c - 420);
let dOff = 0, dW = 0, dLane = 0;
for (let x = -419; x <= 420; x++) {
  const r = roadAt(edge, c + x);
  check(r.lane0 <= r.off + r.w + 1e-9 && r.lane1 >= r.off - r.w - 1e-9 && r.lane0 >= r.lane1, `lanes outside the road at x ${x}`);
  dOff = Math.max(dOff, Math.abs(r.off - prev.off));
  dW = Math.max(dW, Math.abs(r.w - prev.w));
  dLane = Math.max(dLane, Math.abs(r.lane0 - prev.lane0), Math.abs(r.lane1 - prev.lane1));
  prev = r;
}
check(dOff <= 0.1 + 1e-9, `the road's middle steps ${dOff.toFixed(3)} m a metre`);
check(dW <= 0.1 + 1e-9, `the road's half-width steps ${dW.toFixed(3)} m a metre`);
check(dLane <= 0.12 + 1e-9, `a lane centre steps ${dLane.toFixed(3)} m a metre`);

// ---------------------------------------------------------------- D2: the way through is free
// (the box against every triangle, clipped: a big one can cross it with no corner inside; the road
// itself lies under 0.2 m)
const BOX = [[6.25, 14.65], [0.2, 4.6]];
const inBox = (tri) => {
  for (const mirror of [1, -1]) {
    let poly = tri.map(([x, y]) => [x * mirror, y]);
    for (let a = 0; a < 2 && poly.length; a++) for (const [lim, sg] of [[BOX[a][0] + 1e-4, 1], [BOX[a][1] - 1e-4, -1]]) {
      const next = [];
      poly.forEach((p, i) => {
        const q = poly[(i + 1) % poly.length], dp = (p[a] - lim) * sg, dq = (q[a] - lim) * sg;
        if (dp >= 0) next.push(p);
        if (dp >= 0 !== dq >= 0) next.push([0, 1].map((k) => p[k] + ((q[k] - p[k]) * dp) / (dp - dq)));
      });
      poly = next;
    }
    if (poly.length) return true;
  }
  return false;
};
check(inBox([[0, 2], [20, 2], [20, 3]]) && !inBox([[0, 5], [20, 5], [20, 6]]), 'D2: the box test itself');
for (const s of [edge.seed >>> 0, seed * 7919, seed * 104729]) for (const near of [true, false]) {
  let hits = 0, first = '', tris = 0;
  for (const [name, { p }] of Object.entries(hillPieces(s, near))) for (let i = 0; i < p.length; i += 9) {
    tris++;
    const tri = [0, 3, 6].map((k) => [p[i + k], p[i + k + 1], p[i + k + 2]]);
    if (inBox(tri) && !hits++) first = `${name} ${tri.map((v) => v.map((n) => n.toFixed(2)).join(' ')).join(' | ')}`;
  }
  check(hits === 0, `D2: ${hits} triangles in the way through (${near ? 'near' : 'far'}, hill ${s}), first ${first}`);
  check(tris > (near ? 50000 : 1000) && tris < (near ? 120000 : 5000), `D4: ${tris} triangles (${near ? 'near' : 'far'})`);
}

// ---------------------------------------------------------------- D6: inside, against s
{
  const rows = [];
  let step = 0;
  for (let x = -45; x <= 45; x += 5) rows.push(`${x}:${insideHill(edge, c + x).toFixed(2)}`);
  for (let x = -60; x < 60; x += 0.5) step = Math.max(step, Math.abs(insideHill(edge, c + x + 0.5) - insideHill(edge, c + x)));
  console.log(`D6 seed ${seed}: ${rows.join(' ')}`);
  const D = HILL_BODY.deep;
  check([-D, D].every((x) => insideHill(edge, c + x) < 1e-9) && [-D + 10, 0, D - 10].every((x) => insideHill(edge, c + x) > 1 - 1e-9), 'D6: 0 at the openings, 1 from 10 m in');
  check(step <= 0.08, `D6: it jumps ${step.toFixed(2)} in half a metre`);
}

// ---------------------------------------------------------------- the traffic, both ways, 30 minutes
const dt = 1 / 30;
const vc = edge.C.limit * 0.95 * KMH;
const lo = Math.max(0, c - 600), hi = Math.min(edge.L, c + 600);

function run(rate, dir) {
  const net = new NroadNet({ road, seed });
  const live = net.liveEdge(edge);
  const density = (rate * 1000) / (vc * 60);
  for (const d of [1, -1]) live.tr[d].density = density;
  const tr = live.tr[dir];
  const m = dir * c;
  const stats = { seed, rate, dir, overtakes: 0, contacts: 0, outLane1: 0, worstBrake: 0, stand: 0, standMax: 0, cars: 0 };
  const standOf = new Map(), passOf = new Map();
  const wasL1 = new Map();
  const steps = Math.round((MIN * 60) / dt);
  for (let i = 0; i < steps; i++) {
    live.setRange(lo, hi, dt);
    live.tr[1].step(dt, 0, null);
    live.tr[-1].step(dt, 0, null);
    // -- what the zip does in this direction (every step)
    const byId = new Map();
    for (const v of tr.vehicles) byId.set(v, v);
    for (const v of tr.vehicles) {
      const u = v.u;
      if (v.v > 0.5 && v.acc < stats.worstBrake) stats.worstBrake = v.acc;
      if (v.v < 0.5) {
        const s = (standOf.get(v) || 0) + dt;
        standOf.set(v, s);
        stats.stand += dt;
        if (s > stats.standMax) stats.standMax = s;
      } else standOf.set(v, 0);
      const l1 = (v.lane === 1 && !(v.state === 'move' && v.targetLane === 0)) || (v.state === 'move' && v.targetLane === 1);
      if (l1 && (u < m - 226 - 1e-6 || u > m + 247 + 1e-6)) stats.outLane1++;
      // overtaking: entering lane 1, and passing a car that was ahead in lane 0
      const was = wasL1.get(v);
      if (v.lane === 1 && !was) {
        const ahead = new Set();
        for (const o of tr.vehicles) if (o !== v && o.lane === 0 && o.u > v.u + 0.5) ahead.add(o);
        passOf.set(v, { ahead, done: false });
      } else if (v.lane !== 1 && was) {
        passOf.delete(v);
      }
      const rec = passOf.get(v);
      if (rec && v.lane === 1 && !rec.done) {
        for (const o of rec.ahead) {
          if (o.lane !== 0) { rec.ahead.delete(o); continue; } // (it moved out itself; not our pass)
          if (v.u > o.u + 0.5) {
            rec.done = true;
            stats.overtakes++;
            break;
          }
        }
      }
      wasL1.set(v, v.lane === 1);
    }
    for (const v of [...wasL1.keys()]) if (!byId.has(v)) { wasL1.delete(v); passOf.delete(v); standOf.delete(v); }
    // -- contacts, every half second
    if (i % 15 === 0) {
      const vs = tr.vehicles;
      for (let a = 0; a < vs.length; a++) for (let b = a + 1; b < vs.length; b++) {
        const A = vs[a], B = vs[b];
        if (Math.abs(A.u - B.u) < (A.len + B.len) / 2 - 0.05 && Math.abs(A.latLocal - B.latLocal) < ((A.width ?? 1.8) + (B.width ?? 1.8)) / 2 - 0.05) stats.contacts++;
      }
    }
    if (i === steps - 1) stats.cars = tr.vehicles.length;
  }
  return stats;
}

const runs = [];
for (const rate of RATES) for (const dir of [1, -1]) {
  const r = run(rate, dir);
  runs.push(r);
  const lim = LIMIT[rate];
  check(r.contacts === 0, `C4: ${r.contacts} contacts at ${rate} a minute, dir ${dir}`);
  check(r.outLane1 === 0, `C4: ${r.outLane1} times a car in lane 1 outside m-226..m+247 at ${rate} a minute, dir ${dir}`);
  check(r.worstBrake >= lim.brake - 1e-6, `C5: braking ${r.worstBrake.toFixed(2)} m/s² at ${rate} a minute, dir ${dir} (limit ${lim.brake})`);
  check(r.stand <= lim.stand + 1e-6, `C5: ${r.stand.toFixed(1)} s of standing at ${rate} a minute, dir ${dir} (limit ${lim.stand} s)`);
}

// ---------------------------------------------------------------- C6: the bot drives it
{
  const start = junction(2).exitStart - 700;
  const sim = createSim({ seed, timeOfDay: 'day', rng: mulberry32(seed + 3), scenario: { lanes: 3, timeOfDay: 'day', seed, density: CONFIG.trafficDensity, fill: true, fillClear: true, junctionDrive: true, nroads: true, player: { s: start, lane: 1, kmh: 100 }, vehicles: [] } });
  const sg = [1, -1].find((k) => hillOf(far[k])) ?? 1;
  placeOnNroad(sim, { sg, s: 500, kmh: 80 });
  const bot = new BotDriver('forens', { seed, route: 'nroad' });
  let crashes = 0, jump = 0, drop = 0, onHill = 0, last = null;
  const p = sim.player, emit = p.emit.bind(p);
  p.emit = (type, d) => {
    if (type === 'crash') {
      crashes++;
      if (process.argv.includes('--v')) console.log(`  crash at t ${sim.time.toFixed(1)}: ${JSON.stringify(d)} s ${sim.player.s.toFixed(0)} lat ${sim.player.lat.toFixed(1)} at ${sim.net.at ? sim.net.at.id : '-'}`);
    }
    return emit(type, d);
  };
  advanceDrive(sim, {
    bot, perception: new Perception(), until: 300,
    onStep: (s, dtn) => {
      if (last) {
        jump = Math.max(jump, Math.hypot(p.x - last.x, p.z - last.z) - p.v * dtn);
        if (Math.abs(p.y - last.y) > 0.12) drop++;
      }
      last = { x: p.x, y: p.y, z: p.z };
      const e = sim.net.at, h = e && hillOf(e);
      if (h && Math.abs(p.s - h.c) < 250) onHill += dtn;
    },
  });
  check(crashes === 0, `C6: ${crashes} collisions with the bot`);
  check(jump <= 0.05 + 1e-9, `C6: the car jumped ${(jump * 100).toFixed(1)} cm`);
  check(drop === 0, `C6: the car dipped in height ${drop} times`);
  check(onHill > 5, `C6: the bot was on a hill for only ${onHill.toFixed(1)} s`);
  runs.push({ seed, bot: { crashes, jump, drop, onHill } });
}

console.log(`JSON ${JSON.stringify(runs)}`);
console.log(`seed ${seed}: ${runs.filter((r) => r.rate).map((r) => `${r.rate}/${r.dir > 0 ? '→' : '←'} ${r.overtakes} ov ${r.worstBrake.toFixed(2)} ${r.stand.toFixed(1)} s`).join(' | ')} | bot jump ${(runs.at(-1).bot ? runs.at(-1).bot.jump * 100 : 0).toFixed(1)} cm, hill ${runs.at(-1).bot?.onHill.toFixed(0)} s`);
process.exit(bad ? 1 : 0);
