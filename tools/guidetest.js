// F-89 build A: the guideway's track, without a browser (seeds 1 to 5 side by side):
//  A1 it never ends: 1,000 edges per seed, random choices; odd k is off, L within its limits;
//  A2 it is smooth: pose continuous over nodes and joins, radius >= 2,490 m, slope and its change;
//  A3 it clears what is below: 4.6 m over a road, low in the last 500 m of an edge;
//  A4 tracks do not run into each other: arms past the nose, and a join beside its track;
//  A5 speed and slowing: vGate in the last 200 m of an off edge, and changes at most 1.51 m/s²;
//  A6 nothing piles up: at most 12 GwEdges reachable after 1,000 edges;
//  A7 shift moves every pose by exactly the shift.
// Usage: node tools/guidetest.js [--seeds=1,2,3,4,5]
import { spawn } from 'node:child_process';
import { Guideway, GW, walk, noseS, topAt, speedAt, bankAt, joinPose, defaultArm } from '../src/guideway.js';
import { mulberry32, wrapAngle } from '../src/util.js';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `=${d}`).split('=')[1];
const SEEDS = arg('seeds', '1,2,3,4,5').split(',').map(Number);
// each seed in a process of its own, side by side
if (SEEDS.length > 1) {
  const codes = await Promise.all(SEEDS.map((s) => new Promise((r) => spawn(process.execPath, [process.argv[1], `--seeds=${s}`], { stdio: 'inherit' }).on('close', r))));
  console.log(codes.every((c) => c === 0) ? `ok: ${SEEDS.length} seeds` : 'FAIL');
  process.exit(codes.every((c) => c === 0) ? 0 : 1);
}
const seed = SEEDS[0];
const at = (what) => `seed ${seed}: ${what}`;
let bad = 0, n = 0;
const check = (ok, what) => {
  n++;
  if (!ok && bad++ < 25) console.log('FAIL', what);
};

const EPS = 1e-6;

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

console.log(`${bad ? 'FAIL' : 'ok'}: seed ${seed}: ${n} checks, ${bad} failed`);
process.exit(bad ? 1 : 0);
