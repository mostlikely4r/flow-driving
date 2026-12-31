// F-89 build A: the guideway's track, without a browser (seeds 1 to 5 side by side):
//  A1 it never ends: 1,000 edges per seed, random choices; odd k is off, L within its limits;
//  A2 it is smooth: pose continuous over nodes and joins, radius >= 2,490 m, slope and its change;
//  A3 it clears what is below: 4.6 m over a road, low in the last 500 m of an edge;
//  A4 tracks do not run into each other: arms past the nose, and a join beside its track;
//  A5 speed and slowing: vGate in the last 200 m of an off edge, and changes at most 1.51 m/s²;
//  A6 nothing piles up: at most 12 GwEdges reachable after 1,000 edges;
//  A7 shift moves every pose by exactly the shift.
// F-89 build B, the ride, the sim without a screen (seeds side by side):
//  B1 the way on exists: 5 seeds, both sides of the far junction: one gate arm at its first roundabout;
//  B2 nothing jumps: 200 m before the gatehouse to 300 m past the next: place, heading, height;
//  B3 taking over works from bad starts: 40, 80, 120 km/h, 1 m either side, 5° off, no hands;
//  B4 staying on is for ever: 2 hours at 60 frames: never off, 200 from 900 m on, near the park, flat memory;
//  B5 choices: left, right, off, taken back, too late (450 m);
//  B6 you get it back: input at the count: yours; without: parked in the bay 5 minutes, one tap takes it;
//  B7 home: 5 seeds, both sides: the way home meets the roundabout, then the bot drives onto the motorway;
//  B8 on and off again: the bot with rides 'off', 20 minutes, 3 seeds: at least 2 rides, 0 collisions.
// F-89 build D, the chains (60 minutes of riding per seed):
//  D1 nobody touches: the smallest bumper gap is 0.6 m or more, also at joins; 5 m or more at the nose between cars that part;
//  D2 it is calm: nobody over 1.51 m/s²; your own over 1.0 for less than 5% of the time at speed;
//  D3 you really ride in chains: 40 to 85% of the ride within 1.5 m of another car;
//  D4 they come and go: per 10 minutes at least 3 cars join and 3 leave your chain;
//  D5 endless: B4 again with the chains (never off, 200 from 900 m on, flat memory, shifts);
//  D6 budget: at most 20 draw calls more than C (the four far bodies, main and mirror sets).
// Usage: node tools/guidetest.js [--seeds=1,2,3,4,5]
import { spawn } from 'node:child_process';
import { Guideway, GW, walk, noseS, topAt, speedAt, bankAt, joinPose, defaultArm } from '../src/guideway.js';
import { mulberry32, wrapAngle } from '../src/util.js';
import { CONFIG } from '../src/config.js';
import { Route } from '../src/route.js';
import { NroadNet, rootSpec } from '../src/nroad.js';
import { junction } from '../src/junctions.js';
import { hillOf } from '../src/futureRoad.js';
import { parallelOf } from '../src/parallelRoad.js';
import { createSim, placeAtGate, stepSim, advanceDrive } from '../src/session.js';
import { Perception } from '../src/perception.js';
import { BotDriver } from '../src/botDriver.js';
import { inFarLand } from '../src/tunnel.js';
import { bayOuter, BAY } from '../src/ride.js';
import { CH, CHAIN_BODIES, carPose } from '../src/chains.js';
import { VARIANTS } from '../src/variants.js';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `=${d}`).split('=')[1];
const SEEDS = arg('seeds', '1,2,3,4,5').split(',').map(Number);
// each seed in a process of its own, side by side
if (SEEDS.length > 1) {
  const runs = await Promise.all(SEEDS.map((s) => new Promise((res) => {
    const out = [];
    const c = spawn(process.execPath, [process.argv[1], `--seeds=${s}`], { stdio: ['ignore', 'pipe', 'inherit'] });
    c.stdout.on('data', (d) => out.push(String(d)));
    c.on('close', (code) => res({ seed: s, code, text: out.join('') }));
  })));
  let failed = 0;
  const json = [];
  for (const r of runs) {
    for (const line of r.text.split('\n')) {
      if (line.startsWith('JSON ')) json.push(JSON.parse(line.slice(5)));
      else if (line) console.log(line);
    }
    if (r.code) failed++;
  }
  // B8: at least 2 rides over the 3 seeds, 0 collisions in each
  const b8 = json.filter((x) => x.b8 && x.seed <= 3);
  const rides = b8.reduce((a, x) => a + x.b8.rides, 0);
  const crashes = b8.reduce((a, x) => a + x.b8.crashes, 0);
  if (b8.length < 3) {
    console.log(`FAIL B8: only ${b8.length} of 3 seeds reported`);
    failed++;
  } else {
    if (rides < 2) {
      console.log(`FAIL B8: only ${rides} rides over 3 seeds in 20 minutes: ${b8.map((x) => x.b8.rides).join(', ')}`);
      failed++;
    }
    if (crashes > 0) {
      console.log(`FAIL B8: ${crashes} collisions with the bot over 3 seeds`);
      failed++;
    }
  }
  console.log(failed ? 'FAIL' : `ok: ${SEEDS.length} seeds: B8 ${rides} rides, ${crashes} collisions over 3 seeds`);
  process.exit(failed ? 1 : 0);
}
const seed = SEEDS[0];
const at = (what) => `seed ${seed}: ${what}`;
let bad = 0, n = 0;
const check = (ok, what) => {
  n++;
  if (!ok && bad++ < 25) console.log('FAIL', what);
};

const EPS = 1e-6;
// F-89 D: with the cars on the track the ride reaches 200 km/h by 900 m and stays there, except
// while you follow a car or part from one: your car then dips a little under 200 (measured: 0.5 km/h
// holding a gap, up to 9 km/h while parting to 8 m at 1 m/s). B4 and D5 check both: it reached 200
// km/h by 900 m, and never fell more than 6% under it (B4_FLOOR).
const B4_SLOW = 0.2;
const B4_FLOOR = 0.94;

/** Every GwEdge reachable from an edge (what Guideway.shift walks, and A6 counts). */
function reachableFrom(root) {
  const E = new Set(), N = new Set();
  const addE = (e) => {
    if (!e || E.has(e)) return;
    E.add(e);
    addN(e.from);
    addN(e.end);
  };
  const addN = (nn) => {
    if (!nn || N.has(nn)) return;
    N.add(nn);
    addE(nn.edge);
    if (nn._arms) for (const a of Object.values(nn._arms)) addE(a);
  };
  addE(root);
  return [...E];
}
/** ...from where the walk is, and from the Guideway's first edge (which must keep nothing of it). */
const reachable = (gw) => reachableFrom(gw.cur || gw.first);

/** Perpendicular distance from a point on line A at s to line B (projected near s). */
const sep = (A, s, B) => {
  const p = A.sample(s, {});
  return Math.abs(B.project(p.x, p.z, s, {}).lat);
};

// ------------------------------------------------------------------ A2, A3, A5 along an edge
function edgeChecks(edge) {
  const { line, L, kind } = edge;
  // A1 structural
  if (kind === 'off') {
    check(L === 1400, at(`an off edge of ${L} m`));
    check(edge.k % 2 === 1, at(`an off edge with k ${edge.k}`));
  } else {
    check(L >= 3800 && L <= 5200, at(`a track edge of ${L} m`));
    check(edge.end && edge.end.k === edge.k + 1, at(`track edge k ${edge.k} ends at node k ${edge.end?.k}`));
    check(edge.end.type === (edge.end.k % 2 ? 'off' : 'split'), at(`node k ${edge.end.k} is ${edge.end.type}`));
  }
  // A2 radius on the line itself (every 2 m, the line's own step)
  const p = {};
  for (let s = 0; s <= L; s += 2) {
    line.sample(s, p);
    check(Math.abs(p.k) <= 1 / 2490, at(`radius under 2,490 m at s ${s}: ${1 / Math.abs(p.k || 1e-9)}`));
  }
  // A2 top: slope <= 2.8%, and never changing faster than 1 per 5,000 m (5% slack)
  let y0 = topAt(edge, 0), y1 = topAt(edge, 1);
  for (let s = 1; s < L; s++) {
    const y2 = topAt(edge, s + 1);
    const slope = y2 - y1;
    check(Math.abs(slope) <= 0.028, at(`slope ${(slope * 100).toFixed(2)}% at s ${s}`));
    check(Math.abs(y2 - 2 * y1 + y0) <= 1.05 / 5000, at(`slope changes by ${(y2 - 2 * y1 + y0).toExponential(2)} at s ${s}`));
    y0 = y1;
    y1 = y2;
  }
  // A3 what passes below, and low in the last 500 m of a track edge
  for (const c of edge.crossings) {
    for (let ds = -12; ds <= 12; ds += 2) {
      const t = topAt(edge, c.s + ds);
      if (c.kind === 'road') check(t - GW.deckT - 0.1 >= GW.free - 1e-9, at(`road clearance ${(t - GW.deckT - 0.1).toFixed(3)} at ${c.s}${ds >= 0 ? '+' : ''}${ds}`));
      else check(t >= 3.4 - 1e-9, at(`canal top ${t.toFixed(3)} at ${c.s}${ds >= 0 ? '+' : ''}${ds}`));
    }
  }
  // crossings: 600 m apart, inside the edge's shape
  for (let i = 1; i < edge.crossings.length; i++) check(edge.crossings[i].s - edge.crossings[i - 1].s >= 600, at(`crossings ${edge.crossings[i - 1].s} and ${edge.crossings[i].s} less than 600 m apart`));
  if (kind === 'track') {
    for (let s = L - 500; s <= L; s += 2) check(Math.abs(topAt(edge, s) - GW.low) < 1e-9, at(`not low at s ${s}: ${topAt(edge, s)}`));
    check(edge.crossings.length >= 1 && edge.crossings.length <= 2, at(`${edge.crossings.length} crossings`));
    for (let i = 0; i < edge.crossings.length; i++) {
      const c = edge.crossings[i];
      check(c.s >= edge.sJoin + 300 && c.s <= L - 800, at(`crossing at ${c.s} outside ${edge.sJoin + 300}..${L - 800}`));
      check(c.kind === 'road' || c.kind === 'canal', at(`crossing kind ${c.kind}`));
      check(Math.abs(c.skew) <= 0.25 + 1e-12, at(`skew ${c.skew}`));
    }
  } else {
    check(Math.abs(topAt(edge, L) - GW.gateY) < 1e-9, at(`off edge ends at ${topAt(edge, L)}`));
  }
  if (kind === 'track' && edge.k === 0) check(Math.abs(topAt(edge, 0) - GW.gateY) < 1e-9, at(`first edge starts at ${topAt(edge, 0)}`));
  // A5 speed: change at most 1.51 m/s², and vGate in the last 200 m of an off edge
  for (let s = 0; s < L; s++) {
    const v = speedAt(edge, s);
    // acceleration: v * dv/ds, from a 1 m step
    const a = v * (speedAt(edge, s + 1) - v);
    check(Math.abs(a) <= 1.51, at(`acceleration ${a.toFixed(3)} m/s² at ${s}`));
    check(v <= GW.v + 1e-9, at(`speed over 200 km/h at ${s}`));
  }
  if (kind === 'off') for (let s = L - 200; s <= L; s += 2) check(Math.abs(speedAt(edge, s) - GW.vGate) < 1e-9, at(`off speed ${speedAt(edge, s)} at ${s}`));
  if (kind === 'track' && edge.k === 0) check(Math.abs(speedAt(edge, 0) - GW.vGate) < 1e-9, at(`first edge starts at ${speedAt(edge, 0)}`));
}

// ------------------------------------------------------------------ A2/A4 at a node, and A4 at a join
function nodeChecks(edge) {
  const node = edge.end;
  const pe = edge.line.sample(edge.L, {});
  const arms = Object.values(node.arms);
  // A2: pose continuous over the node, and the top too; bank starts at zero
  for (const arm of arms) {
    const ps = arm.line.sample(0, {});
    check(Math.hypot(ps.x - pe.x, ps.z - pe.z) < 0.01, at(`node k ${node.k}: an arm starts ${Math.hypot(ps.x - pe.x, ps.z - pe.z).toFixed(4)} m off`));
    check(Math.abs(wrapAngle(ps.h - pe.h)) < 0.001, at(`node k ${node.k}: an arm starts ${wrapAngle(ps.h - pe.h)} rad off`));
    check(Math.abs(topAt(arm, 0) - topAt(edge, edge.L)) < 1e-9, at(`node k ${node.k}: the top jumps`));
    check(Math.abs(bankAt(arm, 0)) < 1e-9, at(`node k ${node.k}: bank starts at ${bankAt(arm, 0)}`));
    // A5: speed continuous over the node
    check(Math.abs(speedAt(arm, 0) - speedAt(edge, edge.L)) < 1e-9, at(`node k ${node.k}: speed jumps ${speedAt(edge, edge.L)} to ${speedAt(arm, 0)}`));
  }
  // default arm: on at an off, main at a split; arms are the right pair
  const keys = Object.keys(node.arms).sort().join(',');
  check(keys === (node.type === 'off' ? 'off,on' : 'left,right'), at(`node k ${node.k} has arms ${keys}`));
  const def = defaultArm(node);
  check(arms.includes(def), at(`defaultArm at node k ${node.k} is not one of its arms`));
  if (node.type === 'split') check(def === node.arms[node.main], at(`defaultArm at a split is not main`));
  else check(def === node.arms.on, at(`defaultArm at an off is not on`));
  // A4: the two lines are never nearer than noseGap again after the nose, in the first 3,000 m
  const [a, b] = arms;
  const nose = noseS(node);
  check(nose < 300, at(`${node.type} node k ${node.k}: nose at ${nose}`));
  const lim = Math.min(3000, a.L, b.L);
  for (let s = nose; s <= lim; s += 2) {
    const d = sep(a.line, s, b.line);
    check(d >= GW.noseGap - EPS, at(`node k ${node.k}: arms ${d.toFixed(3)} m apart at ${s} m (nose ${nose})`));
  }
  // bank: never beyond bankMax
  const maxBank = (GW.bankMax * Math.PI) / 180;
  for (const arm of arms) for (let s = 0; s <= Math.min(arm.L, 3000); s += 50) check(Math.abs(bankAt(arm, s)) <= maxBank + 1e-12, at(`bank ${bankAt(arm, s)}`));
}

function joinChecks(edge) {
  const j = edge.join;
  if (!j) return;
  check(j.L === 1600 && j.s >= 1900 && j.s <= 2200 && (j.side === 1 || j.side === -1), at(`join ${JSON.stringify({ s: j.s, side: j.side, L: j.L })}`));
  check(j.side === (edge.arm === 'left' || edge.arm === 'on' ? -1 : edge.arm === 'right' ? 1 : j.side), at(`join side ${j.side} on a ${edge.arm} arm`));
  const at0 = joinPose(edge, 0), pj = edge.line.sample(j.s, {});
  check(Math.hypot(at0.x - pj.x, at0.z - pj.z) < 0.01, at(`join at ${j.s} starts ${Math.hypot(at0.x - pj.x, at0.z - pj.z).toFixed(4)} m off`));
  check(Math.abs(wrapAngle(at0.h - pj.h)) < 0.001, at(`join at ${j.s} starts ${wrapAngle(at0.h - pj.h)} rad off`));
  // A2: the joining line's radius
  const q = {};
  for (let d = 0; d <= j.L; d += 2) {
    j.line.sample(d, q);
    check(Math.abs(q.k) <= 1 / 2490, at(`join radius ${1 / Math.abs(q.k || 1e-9)} at d ${d}`));
  }
  // A4: beside a join, never nearer than noseGap again after its nose
  let nose = Infinity;
  for (let d = 0; d <= j.L; d += 2) {
    const jp = joinPose(edge, d);
    if (Math.abs(edge.line.project(jp.x, jp.z, j.s - d, {}).lat) >= GW.noseGap) {
      nose = d;
      break;
    }
  }
  check(nose < 300, at(`join at ${j.s}: nose at ${nose}`));
  for (let d = nose; d <= j.L; d += 2) {
    const jp = joinPose(edge, d);
    const dist = Math.abs(edge.line.project(jp.x, jp.z, j.s - d, {}).lat);
    check(dist >= GW.noseGap - EPS, at(`join at ${j.s}: ${dist.toFixed(3)} m from the track at d ${d} (nose ${nose})`));
  }
  // ...nor close to the sibling arm at the node the edge starts from
  if (edge.from) {
    for (const sib of Object.values(edge.from.arms)) {
      if (sib === edge) continue;
      for (let d = 0; d <= j.L; d += 2) {
        const jp = joinPose(edge, d);
        const dist = Math.abs(sib.line.project(jp.x, jp.z, j.s - d, {}).lat);
        check(dist >= GW.noseGap - EPS, at(`join at ${j.s} on a ${edge.arm} arm: ${dist.toFixed(3)} m from its sibling at d ${d}`));
      }
    }
  }
}

// ------------------------------------------------------------------ the walk: A1, A6
const rnd = mulberry32(seed * 7919 + 13);
let gw = new Guideway({ x: 0, z: 0, h: 0, seed });
let rides = 0, edges = 0, reach100 = 0, reach1000 = 0, first100 = 0, first1000 = 0, offs = 0, joins = 0, noses = [];
const choose = (node) => {
  const keys = Object.keys(node.arms);
  return keys[Math.floor(rnd() * keys.length)];
};
while (edges < 1000) {
  let last = null;
  for (const edge of walk(gw, choose, Infinity)) {
    edges++;
    last = edge;
    // A1: the next one exists (the node has arms; defaultArm gives one)
    if (edge.end) check(Object.keys(edge.end.arms).length > 0, at('a node with no arms'));
    edgeChecks(edge);
    if (edge.end) nodeChecks(edge);
    if (edge.join) joins++;
    if (edge.kind === 'off') offs++;
    if (edge.end?.type === 'off') noses.push(noseS(edge.end));
    if (edges === 100) [reach100, first100] = [reachable(gw).length, reachableFrom(gw.first).length];
    if (edges === 1000) [reach1000, first1000] = [reachable(gw).length, reachableFrom(gw.first).length];
    if (edge.end) joinChecks(edge);
    if (!edge.end || edges >= 1000) break;
  }
  if (edges >= 1000) break;
  // the gatehouse at the end of an off edge: a new Guideway starts there (as B.3 will do)
  const p = last.line.sample(last.L, {});
  rides++;
  gw = new Guideway({ x: p.x, z: p.z, h: p.h, seed: (last.seed ^ rides) >>> 0 });
}
check(edges === 1000, at(`walked ${edges} edges`));
check(offs > 0 && joins > 0, at(`walk saw ${offs} off edges and ${joins} joins`));
check(reach100 <= 12 && reach1000 <= 12, at(`reachable edges: ${reach100} at 100, ${reach1000} at 1,000`));
check(first100 <= 3 && first1000 <= 3, at(`the first edge still holds ${first100}/${first1000} edges`));
console.log(`seed ${seed}: ${edges} edges (${offs} off, ${joins} joins, ${rides + 1} rides), nose ${Math.min(...noses)}..${Math.max(...noses)} m, reachable ${reach100}/${reach1000}, from the first edge ${first100}/${first1000}`);

// ------------------------------------------------------------------ A7: shift moves every pose
{
  const g7 = new Guideway({ x: -5000.25, z: 3200.5, h: 1.1, seed: seed + 31 });
  let i = 0;
  for (const e of walk(g7, (node) => (node.type === 'off' ? 'on' : node.main), 20000)) if (++i > 8) break;
  const poses = () => {
    const out = [];
    for (const e of reachable(g7).sort((a, b) => a.id - b.id)) {
      for (const s of [0, e.L / 3, e.L]) {
        const p = e.line.sample(s, {});
        out.push([p.x, p.z, p.h]);
      }
      if (e.join) for (const d of [0, 800, 1600]) {
        const p = joinPose(e, d);
        out.push([p.x, p.z, p.h]);
      }
      if (e.from) out.push([e.from.x, e.from.z, e.from.h]);
      if (e.end) out.push([e.end.x, e.end.z, e.end.h]);
    }
    return out;
  };
  const before = poses();
  const dx = 4321.5, dz = -1234.25;
  g7.shift(dx, dz);
  const after = poses();
  check(before.length === after.length && before.length > 10, at(`A7: ${before.length} poses before, ${after.length} after`));
  let worst = 0;
  for (let k = 0; k < Math.min(before.length, after.length); k++) {
    worst = Math.max(worst, Math.abs(after[k][0] - before[k][0] - dx), Math.abs(after[k][1] - before[k][1] - dz), Math.abs(wrapAngle(after[k][2] - before[k][2])));
  }
  check(worst < 1e-6, at(`A7: a pose moved ${worst.toExponential(2)} off the shift`));
  // after a shift the line still reads the same shape: a second shift takes it back
  g7.shift(-dx, -dz);
  const back = poses();
  let worst2 = 0;
  for (let k = 0; k < Math.min(before.length, back.length); k++) worst2 = Math.max(worst2, Math.abs(back[k][0] - before[k][0]), Math.abs(back[k][1] - before[k][1]));
  check(worst2 < 1e-6, at(`A7: a shift back moved ${worst2.toExponential(2)}`));
}


// ================================================================== B: the ride (F-89 build B)
// (the sim without a screen: the same makeSim as tools/hilltest.js, from the far land's junction)
CONFIG.tunnels = CONFIG.splits = true;
CONFIG.lanes = 3;
CONFIG.seed = seed;
const NO = { steer: 0, throttle: 0, brake: 0, analog: false };
const DEG = Math.PI / 180;
const json = { seed };

function makeSim() {
  return createSim({
    seed, timeOfDay: 'day', rng: mulberry32(seed + 3),
    scenario: {
      lanes: 3, timeOfDay: 'day', seed, density: CONFIG.trafficDensity, fill: true, fillClear: true,
      junctionDrive: true, nroads: true, player: { s: junction(2).exitStart - 700, lane: 1, kmh: 100 }, vehicles: [],
    },
  });
}

/** Step `sim` for up to `seconds`, with controls `ctl` (an object or fn(sim, t)), until cond(sim, t). */
function run(sim, seconds, cond = null, ctl = NO, onStep = null) {
  const dt = 1 / 60;
  let t = 0;
  while (t < seconds - 1e-9) {
    stepSim(sim, dt, typeof ctl === 'function' ? ctl(sim, t) : ctl);
    t += dt;
    if (onStep) onStep(sim, dt, t);
    if (cond && cond(sim, t)) return t;
  }
  return t;
}

// ---------------------------------------------------------------- B1: the way on exists
{
  const road = new Route(seed);
  const net = new NroadNet({ road, seed });
  const j = junction(2);
  const far = net.rootsOf(j);
  for (const sg of [1, -1]) {
    const e = far[sg];
    const gates = e.b.arms.filter((a) => a.role === 'gate');
    check(gates.length === 1, at(`B1: ${gates.length} gate arms at the far roundabout, side ${sg}`));
    if (gates.length !== 1) continue;
    const g = gates[0].edge;
    check(g.cls === 'N-80' && g.L === 600 && g.far, at(`B1: the gate arm is ${g.cls}, ${g.L} m, far ${g.far}`));
    check(g.gateAt(1) && !g.gateAt(0), at(`B1: gateAt: ${g.gateAt(0)} at its start, ${g.gateAt(1)} at its end`));
    check(g.b.type === 'gate' && g.b._arms.length === 1 && g.b._arms[0].role === 'from', at(`B1: the gatehouse node is ${g.b.type}`));
    check(hillOf(g) === null, at('B1: the gate arm has a hill'));
    check(parallelOf(g) === null, at('B1: the gate arm has a parallel road'));
    let straight = true;
    for (let s2 = 0; s2 <= g.L; s2 += 2) if (Math.abs(g.line.sample(s2, {}).k) > 1e-12) straight = false;
    check(straight && g.bends.length === 0, at('B1: the gate arm is not straight'));
    check(e.b.armSign(gates[0]).place === 'Guideway', at(`B1: the sign says ${e.b.armSign(gates[0]).place}`));
    check(g.ditchK(300) === 0 && g.ditchK(350) === 0, at(`B1: ditchK beside the gate arm: 300 m ${g.ditchK(300)}, 350 m ${g.ditchK(350)}`));
  }
  // no road that is not far ever has one
  let gateArms = 0, armsSeen = 0;
  for (const b of [0, 1, 3]) {
    const r = net.rootsOf(junction(b));
    for (const sg of [1, -1]) {
      let e = r[sg];
      check(!e.far, at(`B1: the root road at junction ${b} is far`));
      for (let gen = 0; gen < 2 && e; gen++) {
        for (const a of e.b.arms) {
          if (a.role === 'from') continue;
          armsSeen++;
          if (a.role === 'gate') gateArms++;
        }
        e = (e.b.arms.find((a) => a.role === 'on') || {}).edge || null;
      }
    }
  }
  check(gateArms === 0 && armsSeen > 8, at(`B1: ${gateArms} gate arms on ${armsSeen} arms of roads that are not far`));
}

// ---------------------------------------------------------------- B2: nothing jumps
{
  const sim = makeSim();
  const p = sim.player, net = sim.net;
  const arm = placeAtGate(sim, { sg: 1 });
  const worst = { pos: 0, yaw: 0, y: 0 }, where = { pos: '', yaw: '', y: '' };
  let last = null, recording = false, picked = false, off = false, frames = 0, rideFrames = 0, nroadFrames = 0;
  const ctl = (s) => {
    const r = s.net.ride;
    if ((r && r.edge.kind === 'off' && r.toGate() < 3.5) || (s.net.at && s.net.at.gateFrom)) return { steer: 0, throttle: 0.15, brake: 0, analog: false };
    return NO;
  };
  run(sim, 400, (s) => off && s.net.at && s.net.at.gateFrom && s.player.s >= 300, ctl, (s, dt) => {
    const r = net.ride;
    if (r && !r.done && r.edge.end && r.edge.k === 0 && r.s > 120 && !picked) {
      picked = true;
      r.pick(1);
    }
    if (r && recording) rideFrames++;
    if (!r && !off && net.at && arm.L - p.s <= 200) recording = true;
    if (r) recording = true;
    if (!r && net.at && net.at.gateFrom) {
      off = true;
      if (net.at !== arm && p.s > 0 && p.s < 300) nroadFrames++;
    }
    if (recording && last) {
      const sh = s.shifted;
      const moved = Math.hypot(p.x - last.x - (sh ? sh.dx : 0), p.z - last.z - (sh ? sh.dz : 0));
      const pe = Math.abs(moved - p.v * dt), ye = Math.abs(wrapAngle(p.yaw - last.yaw)), he = Math.abs(p.y - last.y);
      frames++;
      if (pe > worst.pos) {
        worst.pos = pe;
        where.pos = r ? `ride s ${r.s.toFixed(1)}` : net.at ? `nroad s ${p.s.toFixed(1)} lat ${p.lat.toFixed(2)}` : 'arm';
      }
      if (ye > worst.yaw) {
        worst.yaw = ye;
        where.yaw = r ? `ride s ${r.s.toFixed(1)}` : `nroad s ${p.s.toFixed(1)}`;
      }
      if (he > worst.y) {
        worst.y = he;
        where.y = r ? `ride s ${r.s.toFixed(1)}` : `nroad s ${p.s.toFixed(1)}`;
      }
    }
    last = { x: p.x, z: p.z, yaw: p.yaw, y: p.y };
  });
  check(frames > 300 && rideFrames > 200 && nroadFrames > 260, at(`B2: ${frames} frames, ${rideFrames} on the track, ${nroadFrames} on the N-road`));
  check(picked && off && p.s >= 300, at(`B2: did not get through: picked ${picked}, off ${off}, s ${p.s.toFixed(0)}`));
  check(worst.pos <= 0.03, at(`B2: the place jumped ${(worst.pos * 100).toFixed(1)} cm (${where.pos})`));
  check(worst.yaw <= 0.5 * DEG, at(`B2: the heading jumped ${(worst.yaw / DEG).toFixed(2)}° (${where.yaw})`));
  check(worst.y <= 0.03, at(`B2: the height jumped ${(worst.y * 100).toFixed(1)} cm (${where.y})`));
}

// ---------------------------------------------------------------- B3: taking over works from bad starts
for (const kmh of [40, 80, 120]) {
  for (const side of [1, -1]) {
    const sim = makeSim();
    const p = sim.player, net = sim.net;
    const arm = placeAtGate(sim, { sg: 1 });
    const s0 = arm.L - 150;
    const w = arm.line.toWorld(s0, 1.95 + side, {});
    // 5° off, toward the lane (a car pointed 5° away at 120 km/h and 1 m right of the lane is off the road in 8 m)
    Object.assign(p, { x: w.x, z: w.z, yaw: w.h + side * 5 * DEG, v: kmh / 3.6, vLat: 0, spin: 0 });
    net.moveTo(p, arm, s0);
    p.straighten();
    p.cc.on = false;
    p.y = arm.roadY(s0);
    let gate = null;
    run(sim, 30, (s) => !!s.net.ride, NO, () => {
      // (the last thing the N-road's frame says before the track takes the car)
      if (!net.ride && net.at === arm && arm.L - p.s <= 2) gate = { lat: p.lat, err: wrapAngle(p.yaw - arm.line.sample(p.s, {}).h), kmh: p.v * 3.6 };
    });
    check(!!gate, at(`B3: from ${kmh} km/h, side ${side}: did not reach the gatehouse`));
    if (gate) {
      check(Math.abs(gate.lat - 1.95) <= 0.3, at(`B3: from ${kmh} km/h, ${side} m off: lat ${gate.lat.toFixed(2)} at the gatehouse`));
      check(Math.abs(gate.err) / DEG <= 2, at(`B3: from ${kmh} km/h, ${side} m off: ${(gate.err / DEG).toFixed(2)}° off the lane at the gatehouse`));
      check(gate.kmh >= 75 && gate.kmh <= 85, at(`B3: from ${kmh} km/h, ${side} m off: ${gate.kmh.toFixed(1)} km/h at the gatehouse`));
    }
  }
}

// ---------------------------------------------------------------- B4: staying on is for ever
{
  const sim = makeSim();
  const p = sim.player, net = sim.net;
  placeAtGate(sim, { sg: 1 });
  const park = net.park();
  check(!!park, at('B4: no park'));
  let maxD = 0, slow = 0, off = 0, shifted = 0, first = null, rode = 0, mem10 = null, mem2 = null, got200 = false;
  const mem = () => {
    const r = net.ride;
    return reachableFrom(r.gw.first).length + reachableFrom(r.gw.cur).length + net.live.size + net.nodes.size + net.quiet.vehicles.length + r.ways.length;
  };
  const N2 = 60 * 60 * 120;
  for (let i = 0; i < N2; i++) {
    stepSim(sim, 1 / 60, NO);
    if (!net.ride) {
      if (first) {
        off++;
        break;
      }
      continue;
    }
    first = 1;
    rode++;
    if (sim.shifted) shifted++;
    const d = Math.hypot(p.x - park.x, p.z - park.z);
    if (d > maxD) maxD = d;
    if (net.ride.edge.k === 0 && net.ride.s > 900) {
      if (p.v >= GW.v - B4_SLOW) got200 = true;
      if (p.v < GW.v * B4_FLOOR) slow++;
    }
    // (what is held at the same point of the ride: the most over four minutes, at 10 min and at 2 h)
    const m = mem();
    if (i >= 60 * 480 && i < 60 * 720) mem10 = Math.max(mem10 ?? 0, m);
    if (i >= N2 - 60 * 240) mem2 = Math.max(mem2 ?? 0, m);
  }
  check(off === 0 && rode >= N2 - 60 * 40, at(`B4: off after ${rode} of ${N2} frames (${off})`));
  check(got200 && slow === 0, at(`B4: 200 km/h by 900 m ${got200}, ${slow} frames under 94% of it`));
  check(maxD <= 26000, at(`B4: ${(maxD / 1000).toFixed(1)} km from the park`));
  check(shifted >= 10, at(`B4: only ${shifted} shifts in 2 hours`));
  check(mem10 != null && mem2 != null && mem2 <= mem10 * 1.1 + 0.5, at(`B4: memory ${mem10} after 10 min, ${mem2} after 2 hours`));
}

// ---------------------------------------------------------------- B5: choices
{
  const sim = makeSim();
  const p = sim.player, net = sim.net;
  placeAtGate(sim, { sg: 1 });
  const ride = () => net.ride;
  const step = (sec, cond = null, onStep = null) => {
    const dt = 1 / 60;
    for (let t = 0; t < sec; t += dt) {
      stepSim(sim, dt, NO);
      if (onStep) onStep();
      if (cond && cond()) return true;
    }
    return false;
  };
  const nextEdge = (e, sec = 300) => step(sec, () => !net.ride || net.ride.edge !== e);
  // (a) at an off: 1 is off, the same again takes it back, -1 is stay on
  check(step(120, () => !!net.ride), at('B5: no ride after the gatehouse'));
  let r = ride(), e = r.edge;
  const n1 = e.end;
  check(n1 && n1.type === 'off' && e.k === 0, at(`B5: the first node is ${n1 && n1.type}, k ${e.k}`));
  r.pick(1);
  check(r.choice === 'off', at(`B5: pick 1 at an off gives ${r.choice}`));
  r.pick(1);
  check(r.choice === null, at(`B5: pick 1 again gives ${r.choice} (taken back)`));
  r.pick(1);
  r.pick(-1);
  check(r.choice === null, at(`B5: pick -1 at an off leaves ${r.choice} (must stay on)`));
  // with no choice: no indicator, and the 'on' arm
  let indEarly = 0, indLate = 0;
  step(300, () => !net.ride || ride().edge !== e, () => {
    if (!net.ride || ride().edge !== e) return;
    if (ride().s > e.L - 620 && ride().s < e.L - 520) indEarly = Math.max(indEarly, Math.abs(p.ind));
    if (ride().s > e.L - 480) indLate = Math.max(indLate, Math.abs(p.ind));
  });
  check(indEarly === 0 && indLate === 0, at(`B5: the indicator with no choice: ${indEarly} then ${indLate}`));
  check(ride() && ride().edge === n1.arms.on, at(`B5: with no choice at the off it took ${ride() && ride().edge.arm}`));
  // (b) left at the split (the edge now on ends at split k 2)
  r = ride();
  e = r.edge;
  const A = e.end;
  check(A && A.type === 'split', at(`B5: the second node is ${A && A.type}`));
  r.pick(-1);
  check(r.choice === 'left', at(`B5: pick -1 at a split gives ${r.choice}`));
  // (the indicator blinks only when you leave the default arm: `main` at this split)
  const indA = A.main === 'left' ? 0 : -1;
  let ind0 = 0;
  step(300, () => !net.ride || ride().edge !== e || ride().s >= e.L - 470, () => {
    if (net.ride && ride().edge === e && ride().s > e.L - 620 && ride().s < e.L - 520) ind0 = Math.max(ind0, Math.abs(p.ind));
  });
  check(ind0 === 0, at(`B5: the indicator is ${ind0} before decide`));
  check(p.ind === indA, at(`B5: the left choice at a ${A.main} split shows indicator ${p.ind} from decide`));
  nextEdge(e);
  check(ride() && ride().edge === A.arms.left, at(`B5: left taken gives arm ${ride() && ride().edge.arm}`));
  let indNose = [];
  step(60, () => !net.ride || ride().s > noseS(A) - 6, () => indNose.push(p.ind));
  check(indA === 0 || indNose.includes(indA), at(`B5: the left indicator is ${indNose[0]} past the node`));
  step(60, () => !net.ride || ride().s > noseS(A) + 2);
  check(p.ind === 0, at(`B5: the indicator is still ${p.ind} past the nose`));
  // too late: 450 m before the off node (the edge on ends at off k 3)
  r = ride();
  e = r.edge;
  const O = e.end;
  check(O && O.type === 'off', at(`B5: the third node is ${O && O.type}`));
  step(300, () => !net.ride || ride().edge !== e || ride().s >= e.L - 450);
  check(ride().edge === e && ride().s > e.L - 500, at(`B5: not 450 m before the node: s ${ride().s.toFixed(0)} of ${e.L}`));
  check(ride().pick(1) === false && ride().choice === null, at(`B5: a pick at 450 m changed the choice to ${ride().choice}`));
  nextEdge(e);
  check(ride() && ride().edge === O.arms.on, at(`B5: with a pick too late it took ${ride() && ride().edge.arm}`));
  // (c) right at the next split, taken back; then right again at the one after
  const toSplit = () => step(400, () => !net.ride || (ride().edge.end && ride().edge.end.type === 'split' && ride().s < ride().edge.L - 700));
  check(toSplit(), at('B5: no split ahead within the ride'));
  r = ride();
  e = r.edge;
  const B2 = e.end;
  const dirB = B2.main === 'left' ? 1 : -1; // the arm that is not the default
  r.pick(dirB);
  check(r.choice === (dirB < 0 ? 'left' : 'right'), at(`B5: pick ${dirB} at a split gives ${r.choice}`));
  r.pick(dirB);
  check(r.choice === null, at(`B5: pick ${dirB} again gives ${r.choice} (taken back)`));
  r.pick(dirB);
  r.pick(-dirB); // (the default arm itself: still no indicator)
  check(r.choice === B2.main, at(`B5: picking the default side gives ${r.choice}, not ${B2.main}`));
  step(300, () => !net.ride || ride().edge !== e || ride().s >= e.L - 470);
  check(p.ind === 0, at(`B5: on the default arm the indicator is ${p.ind} at decide`));
  nextEdge(e);
  check(ride() && ride().edge === B2.arms[B2.main], at(`B5: the default arm at the split took ${ride() && ride().edge.arm}, not ${B2.main}`));
  check(toSplit(), at('B5: no second split ahead within the ride'));
  r = ride();
  e = r.edge;
  const C2 = e.end;
  r.pick(1);
  check(r.choice === 'right', at(`B5: pick 1 at the second split gives ${r.choice}`));
  const indC = C2.main === 'right' ? 0 : 1;
  step(300, () => !net.ride || ride().edge !== e || ride().s >= e.L - 470);
  check(p.ind === indC, at(`B5: the right choice at a ${C2.main} split shows indicator ${p.ind} from decide`));
  nextEdge(e);
  check(ride() && ride().edge === C2.arms.right, at(`B5: right taken gives arm ${ride() && ride().edge.arm}`));
}


// ---------------------------------------------------------------- B6: you get it back
{
  // (a) with input at the count: yours at the gatehouse
  const sim = makeSim();
  const p = sim.player, net = sim.net;
  const arm = placeAtGate(sim, { sg: 1 });
  run(sim, 100, (s) => !!s.net.ride, NO);
  net.ride.pick(1);
  const ctlIn = (s) => (s.net.ride && s.net.ride.edge.kind === 'off' && s.net.ride.toGate() < 3.2 ? { steer: 0.1, throttle: 0.05, brake: 0, analog: false } : NO);
  run(sim, 400, (s) => !s.net.ride && s.net.at !== arm, ctlIn);
  check(net.auto === null, at(`B6: with input at the count the system still holds the wheel: auto ${net.auto ? 'on' : 'null'}`));
  check(net.ride === null && net.at && net.at.gateFrom, at('B6: not on the N-road from the gatehouse'));
  check(net.at.ditchK(100) === 0 && net.at.ditchK(300) === 0 && net.at.ditchK(360) > 0.9, at(`B6: ditchK from the gatehouse: ${net.at.ditchK(100)}, ${net.at.ditchK(300)}, ${net.at.ditchK(360)}`));
  const lat0 = p.lat;
  run(sim, 2, null, { steer: 0.6, throttle: 0.2, brake: 0, analog: false });
  check(Math.abs(p.lat - lat0) > 0.8, at(`B6: with the wheel, 2 s of steering moved lat ${(p.lat - lat0).toFixed(2)} m`));
  check(net.auto === null, at('B6: the system took the wheel back'));
  // (b) without input: parked in the bay, 0 touches in 5 minutes, one tap makes it yours
  const sim2 = makeSim();
  const q = sim2.player, net2 = sim2.net;
  const arm2 = placeAtGate(sim2, { sg: 1 });
  let touches = 0;
  const emit = q.emit.bind(q);
  q.emit = (type, d) => {
    if (type === 'crash' || type === 'scrape') touches++;
    return emit(type, d);
  };
  run(sim2, 100, (s) => !!s.net.ride, NO);
  net2.ride.pick(1);
  let sawInd = 0;
  run(sim2, 400, (s) => !s.net.ride && s.net.at && s.net.at.gateFrom && q.v < 0.05 && q.s > 234, NO, () => {
    if (net2.auto && net2.auto.bay && q.s > 100 && q.s < 170 && q.ind === 1) sawInd = 1;
  });
  check(net2.auto && net2.auto.bay, at('B6: without input the bay was not taken'));
  check(Math.abs(q.s - BAY.stop) <= 1.5, at(`B6: parked at s ${q.s.toFixed(2)} (not ${BAY.stop})`));
  check(Math.abs(q.lat - BAY.out) <= 0.1, at(`B6: parked at lat ${q.lat.toFixed(2)} (not ${BAY.out})`));
  check(q.surface === 'asphalt', at(`B6: the bay is ${q.surface}`));
  check(q.lanesOcc.length === 0, at(`B6: in the bay, in lanes ${q.lanesOcc}`));
  check(sawInd === 1, at('B6: no indicator into the bay'));
  check(q.ind === 0, at(`B6: still indicating in the bay: ${q.ind}`));
  const bay = net2.at;
  check(bayOuter(bay, 200) === BAY.hi && bayOuter(bay, 130) === BAY.hi && bayOuter(bay, 50) === 0, at(`B6: bayOuter ${bayOuter(bay, 50)}, ${bayOuter(bay, 130)}, ${bayOuter(bay, 200)}`));
  let moved = 0, maxV = 0;
  const s0 = q.s;
  for (let i = 0; i < 60 * 300; i++) {
    stepSim(sim2, 1 / 60, NO);
    maxV = Math.max(maxV, q.v);
    moved = Math.max(moved, Math.abs(q.s - s0));
  }
  check(moved <= 0.5 && maxV <= 0.05, at(`B6: in the bay 5 minutes it moved ${moved.toFixed(2)} m, up to ${maxV.toFixed(3)} m/s`));
  check(touches === 0, at(`B6: ${touches} touches in the bay`));
  check(net2.auto !== null, at('B6: the bay let go by itself'));
  stepSim(sim2, 1 / 60, { steer: 0, throttle: 0.3, brake: 0, analog: false });
  check(net2.auto === null, at('B6: a throttle tap did not take the wheel'));
  run(sim2, 4, null, { steer: 0, throttle: 0.4, brake: 0, analog: false });
  check(q.v > 5 && q.s > s0 + 3, at(`B6: after the tap v ${q.v.toFixed(1)} m/s, s ${q.s.toFixed(1)}`));
  q.emit = emit;
}

// ---------------------------------------------------------------- B7: home
{
  const j = junction(2);
  for (const sg of [1, -1]) {
    const sim = makeSim();
    const p = sim.player, net = sim.net;
    const arm = placeAtGate(sim, { sg });
    let picked = false, homed = false, got = null;
    const r = rootSpec(net.road, (net.seed + (net.way.salt || 0)) >>> 0, j, 1);
    const target = { x: r.x, z: r.z, h: wrapAngle(r.h + Math.PI) };
    run(sim, 500, (s) => !s.net.ride && s.net.at !== arm, NO, () => {
      const rr = net.ride;
      if (rr && !rr.done && rr.edge.end && rr.edge.end.k === 3 && rr.s < rr.edge.L - 700 && !picked) {
        picked = true;
        rr.pick(1);
      }
      if (rr && rr.homed) homed = true;
      if (!rr && !got && net.at !== arm) {
        const e = net.at;
        const end = e.line.sample(e.L, {});
        got = {
          gateFrom: !!e.gateFrom, root: e.root && e.root.end === 1 && e.root.sg === 1 && e.root.way === net.way,
          j: e.root && e.root.j && e.root.j.b === j.b,
          dist: Math.hypot(end.x - target.x, end.z - target.z), dh: wrapAngle(end.h - target.h),
          roots: net.way.roots.get(j.b) && net.way.roots.get(j.b)[1] === e,
          kind: e.num === j.route && e.village === j.place[0],
        };
      }
    });
    check(picked && homed, at(`B7: side ${sg}: picked ${picked}, homed ${homed}`));
    check(!!got && got.gateFrom && got.root && got.j, at(`B7: side ${sg}: the N-road is not the way home: ${JSON.stringify(got)}`));
    if (got) {
      check(got.dist <= 0.05, at(`B7: side ${sg}: the end of the N-road is ${got.dist.toFixed(3)} m off the roundabout`));
      check(Math.abs(got.dh) / DEG <= 0.1, at(`B7: side ${sg}: its heading is ${(got.dh / DEG).toFixed(3)}° off`));
      check(got.roots, at(`B7: side ${sg}: net.way.roots has not got it at the junction`));
      check(got.kind, at(`B7: side ${sg}: its sign is not ${j.route} ${j.place[0]}`));
    }
    // the bot drives onto the motorway
    const bot = new BotDriver('forens', { seed, route: 'nroad' });
    let crashes = 0;
    const emit = p.emit.bind(p);
    p.emit = (type, d) => {
      if (type === 'crash') crashes++;
      return emit(type, d);
    };
    let homeAt = -1, farAtHome = false;
    advanceDrive(sim, {
      bot, perception: new Perception(), until: 240,
      onStep: (s, dt, tt) => {
        if (homeAt < 0 && p.net === null && p.road === net.home.road) {
          homeAt = tt;
          farAtHome = inFarLand(p.s);
        }
      },
    });
    p.emit = emit;
    check(crashes === 0, at(`B7: side ${sg}: ${crashes} collisions with the bot`));
    check(homeAt >= 0 && farAtHome, at(`B7: side ${sg}: home at ${homeAt.toFixed(1)} s, inFarLand there ${farAtHome}`));
  }
}

// ---------------------------------------------------------------- B8: on and off again
if (seed <= 3) {
  const sim = makeSim();
  const p = sim.player, net = sim.net;
  const arm = placeAtGate(sim, { sg: 1 });
  const bot = new BotDriver('forens', { seed, route: 'nroad', rides: 'off' });
  let crashes = 0;
  const emit = p.emit.bind(p);
  p.emit = (type, d) => {
    if (type === 'crash') crashes++;
    return emit(type, d);
  };
  advanceDrive(sim, { bot, perception: new Perception(), until: 1200 });
  p.emit = emit;
  check(crashes === 0, at(`B8: ${crashes} collisions with the bot on and off the track`));
  json.b8 = { rides: net.rides, crashes };
}

// ================================================================== D: the chains (F-89 build D)
{
  const sim = makeSim();
  const p = sim.player, net = sim.net;
  placeAtGate(sim, { sg: 1 });
  const dt = 1 / 60;
  let started = false;
  for (let i = 0; i < 60 * 60 && !started; i++) {
    stepSim(sim, dt, NO);
    started = !!net.ride;
  }
  check(started, at('D: no ride after the gatehouse'));
  const ride = net.ride;
  check(!!ride && !!ride.chains, at('D: the ride has no chains'));
  const ch = ride && ride.chains;
  const N = 60 * 60 * 60; // 60 minutes
  const rectGap = (ax, az, ayaw, alen, awid, bx, bz, byaw, blen, bwid) => {
    // (nearly parallel cars: the other's box in this car's frame)
    const fx = Math.sin(ayaw), fz = Math.cos(ayaw), rx = -Math.cos(ayaw), rz = Math.sin(ayaw);
    const dx = bx - ax, dz = bz - az;
    const along = Math.abs(dx * fx + dz * fz), side = Math.abs(dx * rx + dz * rz);
    return Math.hypot(Math.max(0, along - (alen + blen) / 2), Math.max(0, side - (awid + bwid) / 2));
  };
  const W = 6, joins = new Array(W).fill(0), leaves = new Array(W).fill(0);
  let minGap = Infinity, minGapAt = '', minNose = Infinity, minNoseAt = '';
  let maxA = 0, maxAat = '';
  let myHigh = 0, myAtSpeed = 0, onFrames = 0, nearFrames = 0;
  let mem10 = 0, mem60 = 0, gone = false, k0slow = 0, minK0 = Infinity, shifts = 0, maxD = 0, got200 = false;
  const park = net.park();
  let prevSet = new Set();
  // D5: B4's count (what the ride and the track hold; the cars are capped at 14, checked below)
  const mem = () => reachableFrom(ride.gw.first).length + reachableFrom(ride.gw.cur).length + net.live.size + net.nodes.size + net.quiet.vehicles.length + ride.ways.length;
  let maxCars = 0;
  for (let i = 0; i < N; i++) {
    stepSim(sim, dt, NO);
    if (!net.ride || net.ride !== ride || ride.done) {
      gone = true;
      break;
    }
    onFrames++;
    if (sim.shifted) shifts++;
    // every vehicle on the track: you and the cars
    const ents = [{ x: p.x, z: p.z, yaw: p.yaw, len: p.len, wid: p.width, s: ride.s, edge: ride.edge, a: ch.me.a, me: true }];
    for (const c of ch.cars) {
      const q = carPose(c);
      ents.push({ x: q.x, z: q.z, yaw: q.yaw, len: c.len, wid: VARIANTS[c.variant].width, s: c.s, edge: c.edge, join: c.join, a: c.a, car: c });
    }
    // D1: bumper gaps between every two vehicles that are near each other
    for (let a = 0; a < ents.length; a++) {
      for (let b = a + 1; b < ents.length; b++) {
        const A = ents[a], B = ents[b];
        if (Math.hypot(A.x - B.x, A.z - B.z) > 40) continue;
        const g = rectGap(A.x, A.z, A.yaw, A.len, A.wid, B.x, B.z, B.yaw, B.len, B.wid);
        if (g < minGap) {
          minGap = g;
          minGapAt = `frame ${i}, ${A.me ? 'you' : 'car ' + A.car.id} and ${B.me ? 'you' : 'car ' + B.car.id}`;
        }
        // ... and at the nose of a node between two cars that took different arms of it
        if (A.edge && B.edge && A.edge !== B.edge && A.edge.from && A.edge.from === B.edge.from) {
          const node = A.edge.from;
          const nose = noseS(node);
          if (Math.abs(A.s - nose) <= 1.5 || Math.abs(B.s - nose) <= 1.5) {
            if (g < minNose) {
              minNose = g;
              minNoseAt = `frame ${i}, node k ${node.k}, ${A.me ? 'you' : 'car ' + A.car.id} and ${B.me ? 'you' : 'car ' + B.car.id}`;
            }
          }
        }
      }
    }
    // D2: no acceleration over 1.51 m/s²; your own over 1.0 while at speed
    for (const e of ents) {
      const m = Math.abs(e.a);
      if (m > maxA) {
        maxA = m;
        maxAat = `frame ${i}, ${e.me ? 'you' : 'car ' + e.car.id}`;
      }
    }
    maxCars = Math.max(maxCars, ch.cars.length);
    if (p.v > 0.9 * GW.v) {
      myAtSpeed++;
      if (Math.abs(ch.me.a) > 1.0) myHigh++;
    }
    // D3: within 1.5 m of another car
    if (ch.myGap <= 1.5) nearFrames++;
    // D4: cars joining and leaving your chain, per 10 minutes
    const cur = new Set();
    for (const c of ch.cars) if (c.linked) cur.add(c.id);
    const w = Math.min(W - 1, Math.floor(i / (60 * 60 * 10)));
    for (const id of cur) if (!prevSet.has(id)) joins[w]++;
    for (const id of prevSet) if (!cur.has(id)) leaves[w]++;
    prevSet = cur;
    // D5: endless as B4
    const r = ride;
    if (r.edge.k === 0 && r.s > 900) {
      if (p.v < minK0) minK0 = p.v;
      if (p.v >= GW.v - B4_SLOW) got200 = true;
      if (p.v < GW.v * B4_FLOOR) k0slow++;
    }
    if (park) maxD = Math.max(maxD, Math.hypot(p.x - park.x, p.z - park.z));
    if (i % 30 === 0) {
      const m = mem();
      if (i >= 60 * 60 * 10 && i < 60 * 60 * 14) mem10 = Math.max(mem10, m);
      if (i >= N - 60 * 60 * 4) mem60 = Math.max(mem60, m);
    }
  }
  check(!gone && onFrames >= N - 60 * 30, at(`D5: the ride ended after ${onFrames} of ${N} frames`));
  // D1
  check(minGap >= 0.6, at(`D1: the smallest bumper gap was ${minGap.toFixed(2)} m (${minGapAt})`));
  check(minNose >= 5, at(`D1: only ${minNose.toFixed(2)} m at the nose between cars that part (${minNoseAt})`));
  // D2
  check(maxA <= 1.51, at(`D2: an acceleration of ${maxA.toFixed(3)} m/s² (${maxAat})`));
  const highShare = myAtSpeed ? myHigh / myAtSpeed : 0;
  check(myAtSpeed > 0 && highShare < 0.05, at(`D2: your own over 1.0 m/s² for ${(highShare * 100).toFixed(1)}% of the time at speed`));
  // D3
  const share = nearFrames / onFrames;
  check(share >= 0.4 && share <= 0.85, at(`D3: in a chain ${(share * 100).toFixed(1)}% of the ride (40 to 85%)`));
  // D4
  for (let w = 0; w < W; w++) check(joins[w] >= 3 && leaves[w] >= 3, at(`D4: in the ${w + 1}0 minutes ${joins[w]} joined and ${leaves[w]} left your chain`));
  // D5
  check(got200 && k0slow === 0, at(`D5: 200 km/h by 900 m ${got200}, ${k0slow} frames under 94% of it (lowest ${(minK0 * 3.6).toFixed(2)} km/h)`));
  check(shifts >= 10, at(`D5: only ${shifts} shifts in an hour`));
  check(!park || maxD <= 26000, at(`D5: ${(maxD / 1000).toFixed(1)} km from the park`));
  check(mem60 <= mem10 * 1.1 + 0.5, at(`D5: memory ${mem10} at 10 min, ${mem60} at 60 min`));
  check(maxCars <= 14, at(`D5: ${maxCars} cars were on the track at once`));
  // D6: the renderer's draw calls are measured in `guideshots` (D6: with the chain cars and without
  // them); here the most the chain drawing can touch: the four far bodies, each into the main set
  // and the mirror set
  const calls = CHAIN_BODIES.length * 2;
  check(calls <= 20, at(`D6: the chains can touch ${calls} batch sets (at most 20)`));
  json.d = { minGap, minNose, maxA, highShare, share, joins, leaves, k0slow, mem10, mem60, shifts, calls, maxCars };
  console.log(`seed ${seed}: D min gap ${minGap.toFixed(2)} m (nose ${minNose.toFixed(2)} m), max a ${maxA.toFixed(2)} m/s², yours over 1.0 at speed ${(highShare * 100).toFixed(2)}%, in a chain ${(share * 100).toFixed(1)}%, joins ${joins.join('/')} leaves ${leaves.join('/')}, lowest ${(minK0 * 3.6).toFixed(2)} km/h, memory ${mem10} -> ${mem60} (cars <= ${maxCars}), ${shifts} shifts, ${calls} draw calls`);
}

console.log(`JSON ${JSON.stringify(json)}`);
console.log(`${bad ? 'FAIL' : 'ok'}: seed ${seed}: ${n} checks, ${bad} failed`);
process.exit(bad ? 1 : 0);
