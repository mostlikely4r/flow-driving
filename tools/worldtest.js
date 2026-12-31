// F-48 Toekomstflitsen: what must hold however the promised world grows.
//
//  1. The sim never knows. No sim module may reach a future module (src/future*, src/far*) through its
//     imports, and none may read CONFIG.world or CONFIG.future.
//  2. The guideway stays out of the way (slice 1b, rule 4 in the spec): below
//     2.6 m only inside the barrier's footprint, 2.6 m over the left lane, 4.3 m
//     over every lane a lorry may use; at a bridge the track top leaves 1.8 m;
//     the profile changes slowly; no track on a 2-lane road.
//  3. The branches keep 4.3 m over every road surface they cross, stay clear of
//     the gantries, and change slope as slowly as the main track.
//  4. The convoys ride their lane centre at 150 km/h, docked no closer than the gap.
//
//  5. The N-roads (F-31): 300 km of them, taking the arms in turn, join up without
//     a gap or a kink, with a roundabout every 2-5 km, a T-junction at the end of
//     every small road, and trees where an arm is cut off.
//
// Usage: node tools/worldtest.js
import { readFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../src/config.js';
import { Road } from '../src/road.js';
import { innerEdge, pavementEdge, guardrailLat } from '../src/layout.js';
import { junctionsNear, junction, nearestGantry, roadSegments, BRIDGE_UNDER, DECK_Y } from '../src/junctions.js';
import { VARIANTS } from '../src/variants.js';
import { NroadNet, LIVE, covered } from '../src/nroad.js';
import { RING, ringOf } from '../src/junctionDrive.js';
import { parallelOf, PARALLEL } from '../src/parallelRoad.js';
import { wrapAngle } from '../src/util.js';
import { Route, SPLIT } from '../src/route.js';
import { laneLat, outerEdgeLine, setRouteLanes } from '../src/layout.js';
import { overpassS, inSplitZone, setSplitZones } from '../src/junctions.js';
import {
  BRANCH_HALF,
  CONVOY_SPEED,
  DOCK_GAP,
  HEADROOM,
  LANE_C,
  LORRY_CLEAR,
  branchOf,
  branchPlan,
  bridgesNear,
  buildTrack,
  convoyCars,
  deckHalf,
  leanPoint,
  pillarShape,
  trackOn,
  trackPieces,
  trackSlope,
  trackUnder,
} from '../src/futureScenery.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rel = (p) => relative(ROOT, p).split(sep).join('/');
const failures = [];
const fail = (m) => failures.length < 200 && failures.push(m);
const TOL = 1e-6;
const deg = (r) => (r * 180) / Math.PI;
CONFIG.lanes = 3;
const F = CONFIG.future;
// the rule itself, not the knob: a 2.5 m van passes under the track (spec rule 4)
const VAN_CLEAR = 2.6;

// ------------------------------------------------------------------ 1. the sim
// The modules the drivers live in: they see the road and the rules, never a world.
const SIM = ['traffic.js', 'player.js', 'msi.js', 'session.js', 'perception.js', 'botDriver.js', 'variants.js'];
const IMPORTS = /import\s+(?:[^'"]*?\sfrom\s*)?['"]([^'"]+)['"]/g;
const seen = new Set();
const queue = SIM.map((f) => `src/${f}`);
const reached = [];
while (queue.length) {
  const file = queue.pop();
  if (seen.has(file)) continue;
  seen.add(file);
  let code;
  try {
    code = readFileSync(resolve(ROOT, file), 'utf8');
  } catch {
    fail(`sim import graph: cannot read ${file}`);
    continue;
  }
  if (/CONFIG\.(world|future)\b/.test(code)) fail(`${file} reads CONFIG.world / CONFIG.future`);
  for (const m of code.matchAll(IMPORTS)) {
    const spec = m[1];
    if (!spec.startsWith('.')) continue;
    const target = rel(resolve(ROOT, dirname(file), spec));
    // (F-48 nroad C: futureRoad.js looks like the future's files by its name, but it is the road's
    // own rules: no Three.js, no world, nothing in CONFIG.future)
    // (F-48, the high land: and so are the four that hold the far land's map: its roads and heights in numbers)
    if (/^src\/(future|far)/.test(target) && !['src/futureRoad.js', 'src/farLand.js', 'src/farMap.js', 'src/farGround.js', 'src/farRoads.js', 'src/farMap.json'].includes(target)) {
      fail(`${file} imports ${target}`);
      continue;
    }
    if (!seen.has(target)) queue.push(target);
  }
  reached.push(file);
}

// ------------------------------------------------------------------ 2. the track
const S0 = -1500, S1 = 21500;
const D = deckHalf();
const leftLaneOuter = innerEdge() + CONFIG.laneWidth; // the line to the middle lane
if (D > leftLaneOuter - 0.3 + TOL) fail(`the deck reaches ${D.toFixed(2)} m: it must stay 0.3 m inside the middle lane's line at ${leftLaneOuter}`);

// the profile, every metre of 20 km
let highM = 0;
let prevA = null;
const ang = [];
for (let s = S0; s <= S1; s += 1) {
  const u = trackUnder(s);
  if (u < VAN_CLEAR - TOL) fail(`track underside ${u.toFixed(3)} m at s=${s}: below the ${VAN_CLEAR} m a van needs`);
  if (u > F.highUnder + TOL) fail(`track underside ${u.toFixed(3)} m at s=${s}: above its high ${F.highUnder} m`);
  if (Math.abs(u - F.highUnder) < 1e-6) highM++;
  const a = Math.atan(trackSlope(s));
  if (Math.abs(deg(a)) > 3) fail(`track slope ${deg(a).toFixed(2)} deg at s=${s}`);
  ang.push(a);
  prevA = a;
}
for (let i = 10; i < ang.length; i++) {
  const d = Math.abs(deg(ang[i] - ang[i - 10]));
  if (d > 0.2 + 1e-9) fail(`track slope changes ${d.toFixed(3)} deg in 10 m at s=${S0 + i}`);
}
if (highM < 0.3 * (S1 - S0)) fail(`the track is high on only ${highM} m of ${S1 - S0}: a lorry would rarely see room under it`);

// at every bridge: the track top leaves the headroom under the bridge deck
const bridges = bridgesNear(S0, S1).filter((b) => b.s > S0 + 500 && b.s < S1 - 500);
for (const br of bridges) {
  for (let s = br.s - br.half; s <= br.s + br.half; s += 0.5) {
    const top = trackUnder(s) + F.deckT;
    if (top > BRIDGE_UNDER - HEADROOM + TOL) fail(`${br.kind} at ${Math.round(br.s)}: track top ${top.toFixed(2)} m leaves under ${HEADROOM} m to the bridge at s=${s}`);
  }
}
if (!bridges.some((b) => b.kind === 'viaduct')) fail('no viaduct in 20 km: the skewed bridge case went unchecked');

// the cross-section: below 2.6 m only inside |lat| <= 0.3; 4.3 m over the lanes lorries use
const pillarLow = (shape, lat) => {
  // the lowest solid point of the outline straight over `lat`
  let low = Infinity;
  for (let i = 0; i < shape.length; i++) {
    const [x0, y0] = shape[i], [x1, y1] = shape[(i + 1) % shape.length];
    if ((lat < Math.min(x0, x1) - TOL) || (lat > Math.max(x0, x1) + TOL)) continue;
    const y = Math.abs(x1 - x0) < 1e-9 ? Math.min(y0, y1) : y0 + ((y1 - y0) * (lat - x0)) / (x1 - x0);
    low = Math.min(low, y);
  }
  return low;
};
for (let under = F.lowUnder; under <= F.highUnder + 1e-9; under += 0.05) {
  const shape = pillarShape(under);
  for (let lat = -2.5; lat <= 2.5 + 1e-9; lat += 0.01) {
    const y = pillarLow(shape, lat);
    if (y === Infinity) continue;
    if (Math.abs(lat) > 0.3 + 1e-9 && y < VAN_CLEAR - TOL) fail(`pillar at underside ${under.toFixed(2)}: ${y.toFixed(2)} m at lat ${lat.toFixed(2)}, outside the barrier`);
  }
  for (const [l0, l1, y] of trackPieces(under)) {
    const wide = Math.max(Math.abs(l0), Math.abs(l1));
    if (wide > 0.3 && y < VAN_CLEAR - 0.01) fail(`a track piece at ${y.toFixed(3)} m reaches lat ${wide.toFixed(2)}`);
    if (wide > leftLaneOuter && y < LORRY_CLEAR - TOL) fail(`a track piece at ${y.toFixed(3)} m reaches over the middle lane`);
  }
}

// a 2-lane road gets no track, and no convoys
{
  const stub = { addGeo() { this.n++; }, quad() { this.n++; }, n: 0 };
  const road = new Road(CONFIG.seed);
  const fake = { s0: 1000, s1: 1200, bucket: () => stub, mat: () => null, road, ox: 0, oz: 0 };
  CONFIG.lanes = 2;
  if (trackOn() || buildTrack(fake) !== 0 || stub.n !== 0) fail('a track was built on a 2-lane road');
  if (convoyCars(road, 50, 0, 3000).length) fail('convoys ride a 2-lane road');
  for (const j of junctionsNear(0, 20000)) if (branchPlan(j, 1) || branchPlan(j, -1)) fail(`a branch at junction ${j.b} on a 2-lane road`);
  CONFIG.lanes = 3;
  if (buildTrack(fake) === 0 || stub.n === 0) fail('no track built on 3 lanes');
}

// ------------------------------------------------------------------ 3. the branches
// The road surfaces, from the junction geometry itself (independent of the
// scenery's helper): pavement, exit lane and strip, ramp and exit roads.
function surfaceY(s, lat) {
  const l = Math.abs(lat);
  const sg = lat >= 0 ? 1 : -1;
  let y = l <= pavementEdge() ? 0 : -Infinity;
  for (const j of junctionsNear(s, s)) {
    const m = (x) => (sg > 0 ? x : 2 * j.sBridge - x);
    for (const [a, b] of [[j.exitStart, j.exitGore], [j.s0 - 60, j.s1 + 80]]) {
      if (s >= Math.min(m(a), m(b)) && s <= Math.max(m(a), m(b)) && l <= j.stripOuter + 0.5) y = Math.max(y, 0);
    }
    for (const seg of roadSegments(j, sg)) {
      const sA = seg.sA - (seg.at(seg.sA).y > 5 ? 15 : 0);
      const sB = seg.sB + (seg.at(seg.sB).y > 5 ? 15 : 0);
      if (s < sA || s > sB) continue;
      const q = seg.at(Math.min(Math.max(s, seg.sA), seg.sB));
      const hw = CONFIG.laneWidth / 2 + 1.25 * Math.min(1, Math.max(0, q.y / DECK_Y));
      if (Math.abs(l - Math.abs(q.lat)) <= hw + 0.5) y = Math.max(y, q.y);
    }
  }
  return y;
}
const road = new Road(CONFIG.seed);
const G = guardrailLat();
let nBranches = 0;
let estateMissed = 0;
const plans = [];
for (const j of junctionsNear(0, 20000)) {
  if (j.sBridge < 0 || j.sBridge > 20000) continue;
  for (const sg of [1, -1]) {
    const plan = branchPlan(j, sg);
    if (!plan) continue;
    plans.push(plan);
    for (const kind of ['split', 'join']) {
      const br = branchOf(plan, kind, road);
      nBranches++;
      const pts = br.pts;
      const where = `junction ${j.b} ${sg > 0 ? 'your side' : 'other side'} ${kind}`;
      // ends on the track lane, at the track's height
      const onTrack = kind === 'split' ? pts[0] : pts[pts.length - 1];
      if (Math.abs(onTrack.l - LANE_C) > 1e-6) fail(`${where}: meets the track at l ${onTrack.l.toFixed(2)}, not its lane centre`);
      if (Math.abs(onTrack.y - (trackUnder(onTrack.s) + F.deckT) - 0.015) > 0.002) fail(`${where}: meets the track ${onTrack.y.toFixed(2)} m high, the track is at ${(trackUnder(onTrack.s) + F.deckT).toFixed(2)}`);
      if (Math.abs(onTrack.v - CONVOY_SPEED) > 0.01) fail(`${where}: ${(onTrack.v * 3.6).toFixed(0)} km/h where it meets the track`);
      let prev = null;
      const slopes = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (!p.deck) continue;
        // slope along the arc
        if (prev) {
          const ds = p.sigma - prev.sigma;
          if (ds > 0.2) slopes.push([p.sigma, Math.atan((p.y - prev.y) / ds)]);
        }
        prev = p;
        // clearance over road surfaces, across the leaned deck
        for (let o = -BRANCH_HALF; o <= BRANCH_HALF + 1e-9; o += 0.5) {
          const [x, yo] = leanPoint(o, -F.deckT, p.bank);
          const su = p.u - x * Math.sin(p.psi);
          const lu = p.l + x * Math.cos(p.psi);
          const s = j.sBridge + sg * su;
          const lat = sg * lu;
          if (Math.abs(lat) < D + 0.05) continue; // still on the main deck
          const surf = surfaceY(s, lat);
          if (surf === -Infinity) continue;
          const gap = p.y + yo - surf;
          if (gap < LORRY_CLEAR - 1e-6) fail(`${where}: ${gap.toFixed(2)} m over a road at s=${s.toFixed(0)} lat=${lat.toFixed(1)}`);
        }
        // the gantries' legs and beams
        const latC = Math.abs(p.lat);
        if (latC - BRANCH_HALF < G + 1.2 && nearestGantry(p.s) < 12) fail(`${where}: passes a gantry at s=${p.s.toFixed(0)}`);
        if (Math.abs(p.bank) > (36 * Math.PI) / 180) fail(`${where}: banked ${deg(p.bank).toFixed(0)} deg`);
      }
      for (const [sig, a] of slopes) if (Math.abs(deg(a)) > 3) fail(`${where}: slope ${deg(a).toFixed(2)} deg at ${sig.toFixed(0)} m along it`);
      for (let i = 0, k = 0; i < slopes.length; i++) {
        while (k < i && slopes[i][0] - slopes[k][0] > 10) k++;
        const d = Math.abs(deg(slopes[i][1] - slopes[k][1]));
        if (d > 0.2 + 1e-9) {
          fail(`${where}: slope changes ${d.toFixed(3)} deg in 10 m at ${slopes[i][0].toFixed(0)} m along it`);
          break;
        }
      }
    }
  }
}
if (!nBranches) fail('no branch on 20 km of road: the splits never show');
if (!branchPlan(junction(0), 1)) fail('the first junction of free play has no branches on your side');

// ------------------------------------------------------------------ 4. the convoys
let checkedCars = 0, docked = 0, branchCars = 0;
const tSamples = [];
for (let t = 0; t < 600; t += 3.7) tSamples.push(t);
for (const t of tSamples) {
  const a = convoyCars(road, t, 0, 20000);
  const b = new Map(convoyCars(road, t + 0.1, 0, 20000).map((c) => [c.id, c]));
  const bySide = { 1: [], '-1': [] };
  for (const c of a) {
    if (c.branch) {
      branchCars++;
      continue;
    }
    checkedCars++;
    if (c.id.includes(':d')) docked++;
    if (Math.abs(c.lat - c.side * LANE_C) > 1e-9) fail(`convoy car ${c.id} at lat ${c.lat}`);
    const n = b.get(c.id);
    if (n && !n.branch) {
      const v = Math.abs(n.s - c.s) / 0.1;
      if (Math.abs(v - CONVOY_SPEED) > 0.01) fail(`convoy car ${c.id} at ${(v * 3.6).toFixed(1)} km/h`);
    }
    bySide[c.side].push(c);
  }
  for (const side of [1, -1]) {
    const list = bySide[side].sort((p, q) => p.s - q.s);
    for (let i = 1; i < list.length; i++) {
      const gap = list[i].s - list[i - 1].s - (VARIANTS[list[i].variant].len + VARIANTS[list[i - 1].variant].len) / 2;
      if (gap < DOCK_GAP - 1e-6) fail(`convoy cars ${list[i - 1].id} and ${list[i].id} ${gap.toFixed(2)} m apart at t=${t}`);
    }
  }
}
if (!docked) fail('no car ever docked from a join');
if (!branchCars) fail('no car ever rode a branch');

// ------------------------------------------------------------------ 5. the splits (F-30)
// With splits off the route is its Road, sample for sample. With splits on,
// 500 km of route taking each branch in turn: every line continuous, the
// re-base moves nothing, the zone keeps junctions, viaducts, gantries,
// closures and the guideway out, the flyover clears the road it crosses.
const SPLIT_KM = 500;
let splitStats = { nodes: 0, branch: 0, classes: new Set(), spacing: [] };
{
  const seed = 7;
  const r0 = new Road(seed), r1 = new Route(seed, { splits: false });
  const a = {}, b = {};
  for (let s = -500; s < 20000; s += 7.3) {
    r0.sample(s, a);
    r1.sample(s, b);
    if (a.x !== b.x || a.z !== b.z || a.h !== b.h || a.k !== b.k) {
      fail(`splits off: route.sample(${s.toFixed(1)}) differs from Road`);
      break;
    }
    const pa = r0.project(a.x + 3, a.z - 2, s, {}), pb = r1.project(b.x + 3, b.z - 2, s, {});
    if (pa.s !== pb.s || pa.lat !== pb.lat) {
      fail(`splits off: route.project near ${s.toFixed(1)} differs from Road`);
      break;
    }
  }
  if (inSplitZone(0, 1e7)) fail('splits off: a split zone exists');
}
{
  const W = CONFIG.laneWidth;
  const route = new Route(11, { splits: true });
  // a line, every metre over [a, b]: no gap or kink; curvature limit inside [za, zb]
  const walkLine = (line, a, b, za, zb, tag) => {
    const p = {}, q = {};
    line.sample(a, p);
    for (let s = a + 1; s <= b; s += 1) {
      line.sample(s, q);
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (Math.abs(d - 1) > 0.01) return fail(`${tag}: a ${(d - 1).toFixed(3)} m gap at s ${s}`);
      const dh = Math.atan2(Math.sin(q.h - p.h), Math.cos(q.h - p.h));
      if (Math.abs(dh - 0.5 * (p.k + q.k)) > 0.001) return fail(`${tag}: heading jumps ${dh.toFixed(4)} rad at s ${s}`);
      if (s > za && s < zb && Math.abs(q.k) > 1 / 750 + 1e-9) return fail(`${tag}: radius ${(1 / Math.abs(q.k)).toFixed(0)} m at s ${s}, under 750`);
      Object.assign(p, q);
    }
  };
  let prevG = null, k = 0;
  let s = 0;
  while (s < SPLIT_KM * 1000) {
    route.ensureNodes(s + 30000);
    const node = route.pendingNode(s);
    if (!node) {
      fail(`no split after s ${s}`);
      break;
    }
    const { g } = node;
    const gap = prevG == null ? g : g - prevG;
    splitStats.spacing.push(gap);
    if (prevG == null ? gap < 8000 || gap > 12000 : gap < 15000 || gap > 25000) fail(`node ${node.id}: ${(gap / 1000).toFixed(1)} km after the last`);
    prevG = g;
    splitStats.nodes++;
    splitStats.classes.add(node.edge.cls);
    splitStats.classes.add(node.branch.cls);
    const N = node.edge.lanes, m = node.branch.lanes;
    const tag = `node ${node.id} (${node.edge.cls} → ${node.branch.cls})`;
    // the zone: no junction, viaduct, matrix gantry or closure in [g − 4000, g + 2500]
    const za = g - 4000, zb = g + 2500;
    if (junctionsNear(za, zb).length) fail(`${tag}: a junction in the split zone`);
    for (let K = Math.floor(za / 1000); K <= Math.floor(zb / 1000); K++) {
      const so = overpassS(K);
      if (so != null && so > za - 100 && so < zb + 100) fail(`${tag}: a viaduct at ${so}`);
    }
    for (let x = za + 1; x <= zb; x += 50) if (!inSplitZone(x)) fail(`${tag}: s ${x} is not in the zone (gantries and closures would be)`);
    // the guideway's convoys stop for the zone
    setRouteLanes(N);
    const cz = convoyCars(node.edge.road, 30, za + 1, zb - 1);
    if (cz.length) fail(`${tag}: ${cz.length} convoy cars in the split zone, first at s ${cz[0].s.toFixed(0)}${cz[0].branch ? ' (a branch)' : ''}`);
    setRouteLanes(null);
    // lines: the trunk through the zone, the branch from its start, joined smoothly at sD
    walkLine(node.edge.road, za, zb, za, zb, `${tag} trunk`);
    walkLine(node.branch.road, node.sD - 300, zb + 500, za, zb, `${tag} branch`);
    // the branches draw apart: 60 m by the tree belt
    const w9 = node.geo.wedgeT(g + SPLIT.beltM);
    if (w9 < 60) fail(`${tag}: only ${w9.toFixed(1)} m between the roads at g + ${SPLIT.beltM}`);
    // the flyover: 4.8 m under its deck wherever it is over a carriageway it crosses
    const c = node.geo.conn;
    const pav = outerEdgeLine(N) + CONFIG.hardShoulder + 0.5;
    let minClear = Infinity;
    for (let x = c.sB; x <= c.sA; x += 2) {
      const lat = c.latAt(x), y = c.yAt(x);
      if (Math.abs(lat) - c.half < pav && Math.abs(lat) + c.half > 0.3 && Math.abs(lat) < pav + 2) {
        // (it lands beside the oncoming carriageway: only the stretch that spans it counts)
        if (lat > -pav - 2 + c.half && y > 0.5) minClear = Math.min(minClear, y - (DECK_Y - BRIDGE_UNDER));
      }
    }
    if (!(minClear >= BRIDGE_UNDER - 1e-6)) fail(`${tag}: the flyover leaves ${minClear.toFixed(2)} m over the carriageway`);
    // choose; on the branch the re-base must move nothing
    const which = k++ % 2 ? 'branch' : 'continue';
    const before = [];
    for (let x = g - 3000; x <= g - 300; x += 250) for (let i = 0; i < N; i++) before.push(route.toWorld(x, laneLat(i, N), {}));
    route.choose(node, which);
    if (which === 'branch') {
      splitStats.branch++;
      // past the nose the branch's lane m−1, seen from the trunk, is lane −1 moved out by the wedge
      for (const x of [g + 0.5, g + 100, g + 400]) {
        const pA = route.toWorld(x, laneLat(m - 1, m), {});
        const pr = node.edge.road.project(pA.x, pA.z, x, {});
        const dl = pr.lat - (laneLat(-1, N) + node.geo.wedgeT(pr.s));
        if (Math.abs(dl) > 0.05) fail(`${tag}: at g + ${(x - g).toFixed(0)} the branch's lane ${m - 1} is ${dl.toFixed(2)} m off lane −1 and the wedge`);
      }
      route.rebase(node);
      let j = 0, worst = 0;
      for (let x = g - 3000; x <= g - 300; x += 250) {
        for (let i = 0; i < N; i++) {
          const pb = before[j++];
          // lane i of the old road is lane i + m of the branch's frame behind the gore
          const pa = route.toWorld(x, laneLat(i + m, m), {});
          worst = Math.max(worst, Math.hypot(pa.x - pb.x, pa.z - pb.z));
        }
      }
      if (worst > 0.01) fail(`${tag}: the re-base moves the road behind by ${worst.toFixed(3)} m`);
      if (route.edge !== node.branch) fail(`${tag}: after the re-base the route is not the branch`);
    }
    s = g + 1;
  }
  setSplitZones(null);
  setRouteLanes(null);
  if (!splitStats.classes.has('A-wide') || !splitStats.classes.has('A-narrow')) fail('splits: only one road class in 500 km');
}

// ------------------------------------------------------------------ 5. N-roads (F-31)
const nStats = { km: 0, nodes: 0, tees: 0, backs: 0, spacing: [], bends: 0, minR: Infinity, paths: 0, pathKm: 0, clear: Infinity };
{
  const road = new Route(33);
  const net = new NroadNet({ road, seed: 33 });
  // the parallel road (step 2): how close it comes to anybody else's asphalt, a roundabout's included
  const beside = (e) => {
    const P = parallelOf(e);
    if (!P) return;
    nStats.paths++;
    nStats.pathKm += P.len / 1000;
    const lines = [[e, 0, e.L]];
    for (const node of [e.a, e.b]) for (const a of node.arms) if (a.edge !== e) lines.push(a.end ? [a.edge, Math.max(0, a.edge.L - 900), a.edge.L] : [a.edge, 0, Math.min(900, a.edge.L)]);
    const nodes = [e.a, e.b];
    for (const p of P.pts) {
      for (const n of nodes) {
        const d = Math.hypot(p.x - n.x, p.z - n.z) - PARALLEL.half - RING.rOuter;
        nStats.clear = Math.min(nStats.clear, d);
        if (d < 3) fail(`N-road edge ${e.id}: its parallel road is ${d.toFixed(1)} m from a roundabout at s ${p.s.toFixed(0)}`);
      }
      for (const [o, s0, s1] of lines) {
        for (let s = s0; s <= s1; s += 5) {
          const q = o.line.sample(s, {}), d = Math.hypot(p.x - q.x, p.z - q.z) - PARALLEL.half - o.C.half;
          if (d < 20) nStats.clear = Math.min(nStats.clear, d);
          if (d < 3) return fail(`N-road edge ${e.id}: its parallel road is ${d.toFixed(1)} m from edge ${o.id} at s ${p.s.toFixed(0)}`);
        }
      }
    }
  };
  const turn = ['on', 'cross', 'minor', 'on', 'minor', 'cross'];
  let e = net.rootsOf(junction(0))[1];
  let sinceRing = 0;
  if (RING.rOuter !== 18 || RING.rOuter - RING.rIsland !== 5.5) fail(`N-road ring: outer ${RING.rOuter} m, lane ${RING.rOuter - RING.rIsland} m (18 and 5.5)`);
  for (let k = 0; nStats.km < 300; k++) {
    const at = (s) => e.line.sample(s, {});
    // the edge itself: no gap, no kink, no curve tighter than its class allows
    let q = at(0);
    for (let s = 2; s <= e.L; s += 2) {
      const r = at(s);
      const step = Math.hypot(r.x - q.x, r.z - q.z), turnBy = Math.abs(wrapAngle(r.h - q.h));
      if (Math.abs(step - 2) > 0.01) fail(`N-road edge ${e.id} s ${s}: a step of ${step.toFixed(3)} m`);
      if (turnBy > 1e-5) nStats.minR = Math.min(nStats.minR, 2 / turnBy);
      if (turnBy > 2 / 245) fail(`N-road edge ${e.id} s ${s}: a curve of R ${(2 / turnBy).toFixed(0)} m`);
      q = r;
    }
    nStats.km += e.L / 1000;
    nStats.bends += e.bends.length;
    const n = e.b, end = at(e.L);
    if (Math.hypot(end.x - n.x, end.z - n.z) > 0.01) fail(`N-road edge ${e.id} ends ${Math.hypot(end.x - n.x, end.z - n.z).toFixed(3)} m from its node`);
    if (Math.abs(wrapAngle(end.h - n.h)) > 0.001) fail(`N-road edge ${e.id} meets its node ${wrapAngle(end.h - n.h).toFixed(4)} rad off`);
    nStats.nodes++;
    beside(e);
    if (n.type === 'aansluiting') {
      // onto another motorway: its ring lies where the road ends, square to it, and it goes on both ways
      nStats.backs++;
      nStats.spacing.push(e.L);
      const { j, way } = e.root;
      road.retarget(way.pose);
      net.way = way;
      const c = ringOf(j, 1), p = road.sample(j.sBridge, {});
      const off = Math.hypot(p.x + p.nx * c.lat - n.x, p.z + p.nz * c.lat - n.z), turned = Math.abs(wrapAngle(p.h + Math.PI / 2 - end.h));
      if (off > 0.01 || turned > 0.001) fail(`N-road edge ${e.id}: the roundabout of its motorway lies ${off.toFixed(3)} m and ${turned.toFixed(4)} rad off`);
      for (const sg of [-1, 1]) {
        let a = road.sample(j.sBridge, {});
        for (let s = 5; s <= 8000; s += 5) {
          const b = road.sample(j.sBridge + sg * s, {});
          if (Math.abs(Math.hypot(b.x - a.x, b.z - a.z) - 5) > 0.02) fail(`motorway ${j.route}: a gap ${sg * s} m from junction ${j.number}`);
          a = b;
        }
      }
      // over the bridge the N-road goes on
      const on = net.rootsOf(j)[-1];
      if (net.rootsOf(j)[1] !== e || on.num !== e.num) fail(`N-road edge ${e.id} does not go on over the bridge`);
      e = on;
      continue;
    }
    if (e.cls === 'N-minor') {
      nStats.tees++;
      if (n.type !== 'tjunction' || e.L > 3050) fail(`N-road: small road ${e.id} of ${e.L} m ends at a ${n.type}`);
      if (n.arms.filter((a) => a.edge.cls === 'N-80').length !== 2) fail(`N-road: the T at the end of ${e.id} does not meet an N-80`);
    } else {
      nStats.spacing.push(e.L);
      if (e.L < 1950 || e.L > 5050) fail(`N-road: ${e.L} m between nodes (2-5 km)`);
    }
    if (e.root == null && k > 0 && Math.abs(e.line.sample(0, {}).x - e.a.x) > 0.01) fail(`N-road edge ${e.id} does not start at its node`);
    for (const a of n.arms) {
      if (a.role === 'from') continue;
      const s0 = a.edge.line.sample(0, {});
      if (Math.hypot(s0.x - n.x, s0.z - n.z) > 0.01 || Math.abs(wrapAngle(s0.h - a.h)) > 0.001) fail(`N-road: arm ${a.role} of node after ${e.id} starts off its node`);
      for (const s of [LIVE.arm - 60, LIVE.arm]) if (!covered(a.edge, s)) fail(`N-road: no trees where edge ${a.edge.id} is cut at ${s} m`);
      for (const o of n.arms) if (o !== a && Math.abs(wrapAngle(o.h - a.h)) < 1.2) fail(`N-road: two arms ${wrapAngle(o.h - a.h).toFixed(2)} rad apart after ${e.id}`);
    }
    const want = turn[k % turn.length];
    e = (n.arms.find((a) => a.role === want) || n.arms.filter((a) => a.role !== 'from')[k % (n.arms.length - 1)]).edge;
    e.a.parent = null; // (the road behind can go: this walk only looks ahead)
  }
}

{
  // (about one roundabout in three is an aansluiting)
  const rings = nStats.nodes - nStats.tees, share = nStats.backs / rings;
  if (share < 0.2 || share > 0.45) fail(`N-roads: ${nStats.backs} of ${rings} roundabouts lead onto a motorway (about one in three)`);
  if (!nStats.paths) fail('N-roads: no parallel road in 300 km');
}

// ------------------------------------------------------------------ report
console.log(`sim modules walked: ${reached.length} (${reached.filter((f) => f.startsWith('src/')).length} in src/)`);
console.log(`track: ${S1 - S0} m walked, high on ${highM} m; ${bridges.length} bridges checked for ${HEADROOM} m headroom`);
console.log(`branches: ${nBranches} on ${plans.length} junction sides over 20 km`);
console.log(`convoys: ${checkedCars} car-poses on the track (${docked} docked from a join), ${branchCars} on branches, ${tSamples.length} moments`);
console.log(`splits: ${splitStats.nodes} nodes in ${SPLIT_KM} km (${splitStats.branch} taken off), spacing ${(Math.min(...splitStats.spacing.slice(1)) / 1000).toFixed(1)}–${(Math.max(...splitStats.spacing.slice(1)) / 1000).toFixed(1)} km`);
console.log(`N-roads: ${nStats.km.toFixed(0)} km, ${nStats.nodes} nodes (${nStats.tees} T-junctions), spacing ${(Math.min(...nStats.spacing) / 1000).toFixed(1)}–${(Math.max(...nStats.spacing) / 1000).toFixed(1)} km, ${nStats.bends} sharp bends, tightest R ${nStats.minR.toFixed(0)} m; ${nStats.backs} of ${nStats.nodes - nStats.tees} roundabouts lead onto a motorway; ${nStats.paths} parallel roads (${nStats.pathKm.toFixed(0)} km), at least ${nStats.clear.toFixed(1)} m clear of any road`);
if (failures.length) {
  console.log(`\n${failures.length} problem(s):`);
  for (const f of failures.slice(0, 25)) console.log(`  - ${f}`);
  process.exit(1);
}
console.log('the sim never knows; the promise stays out of the way');
