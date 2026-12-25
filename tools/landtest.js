// F-68: the land's own rules, over 40 km and three seeds (npm run landtest):
// the verge is untouched to 16 m, no slope steeper than 0.3, flat ground at every
// junction, estate and split, stretch lengths and share within range, both kinds
// in free play's first 4 km, and every plant on the ground, off the road. And the far
// landmarks: apart, over open land, off every road, and the same however you ask.
import { CONFIG } from '../src/config.js';
import { Route } from '../src/route.js';
import { pavementEdge, vergeY } from '../src/layout.js';
import { junctionsNear, junction, overpassS, inSplitZone, inJunction } from '../src/junctions.js';
import { landY, landRow, rowH, stretchAt, enclosedAt, estatesNear, FIELD_Y, junctionHalf, ditchS } from '../src/land.js';
import { plantsFor, PLANT_CHUNK } from '../src/planting.js';
import { landmarksNear, onLandmark } from '../src/landmarks.js';
import { hash01 } from '../src/util.js';

const KM = 40;
let bad = 0;
const count = new Map();
const fail = (what, more) => {
  bad++;
  const n = (count.get(what) || 0) + 1;
  count.set(what, n);
  if (n <= 3) console.error(`  FAIL ${what}: ${more}`);
};

for (const seed of [CONFIG.seed, 3, 77]) for (const splits of [false, true]) {
  CONFIG.seed = seed;
  CONFIG.splits = splits;
  const route = new Route(seed, { splits });
  const E = pavementEdge();
  const S1 = KM * 1000;
  // ---- the ground
  for (let s = -500; s < S1; s += 5) {
    for (const sg of [1, -1]) {
      const row = landRow(s, sg), next = landRow(s + 1, sg);
      let p = null;
      for (let d = 0; d <= 335; d += d < 100 ? 1 : 3) {
        const y = rowH(row, d);
        if (d <= 16 && y !== vergeY(d)) fail('verge changed', `s ${s} d ${d}`);
        if (d > 16) {
          const step = d <= 100 ? 1 : 3;
          if (p != null && Math.abs(y - p) > 0.3 * step + 1e-9) fail('too steep across', `s ${s} sg ${sg} d ${d}: ${Math.abs(y - p).toFixed(2)}`);
          const along = Math.abs(rowH(next, d) - y);
          if (along > 0.3) fail('too steep along', `s ${s} sg ${sg} d ${d}: ${along.toFixed(2)}`);
        }
        p = y;
      }
    }
  }
  const flat = (what, a, b, sides, dMax = 295) => {
    for (let s = a; s <= b; s += 20) for (const sg of sides) for (let d = 17; d <= dMax; d += 9) {
      if (Math.abs(landY(s, sg * (E + d)) - FIELD_Y) > 1e-6) return fail(`not flat at ${what}`, `s ${Math.round(s)} sg ${sg} d ${d}`);
    }
  };
  for (const j of junctionsNear(0, S1)) flat('a junction', j.sBridge - junctionHalf(), j.sBridge + junctionHalf(), [1, -1]);
  for (const e of estatesNear(0, S1)) flat('an estate', e.sA - 25, e.sB + 25, [e.sg]);
  if (splits) for (const n of route.nodesNear(0, S1)) flat('a split', n.g - 3900, n.g + 2900, [1, -1]);
  for (let K = 0; K < KM; K++) if (overpassS(K) != null) flat('a viaduct', overpassS(K) - 30, overpassS(K) + 30, [1, -1], 90);

  // ---- the stretches (counted outside the split zones, which are always open)
  const runs = [];
  let enc = 0, tot = 0, one = 0;
  for (let s = 0; s < S1; s += 10) {
    const t = stretchAt(s);
    if (inSplitZone(s, s)) continue;
    tot++;
    if (t.t > 0) {
      if (t.kind === 'enclosed') {
        enc++;
        if (Math.min(t.left, t.right) < 0.5) one++;
      }
      if (!runs.length || s - runs[runs.length - 1][1] > 150) runs.push([s, s]);
      runs[runs.length - 1][1] = s;
    }
  }
  const share = enc / tot;
  // (the window's end cuts the last stretch; a split drops every stretch it touches, so less is left)
  const lens = runs.filter(([, b]) => b < S1 - 20).map(([a, b]) => b - a - 200).filter((x) => x > 0);
  if (share < (splits ? 0.25 : 0.33) || share > 0.5) fail('enclosed share', share.toFixed(2));
  if (lens.some((l) => l < 850 || l > 3100)) fail('stretch length', lens.join(' '));
  const first = [];
  for (let s = 0; s < 4000; s += 50) first.push(stretchAt(s).kind);
  if (!first.includes('open') || !first.includes('enclosed')) fail('first 4 km', 'only one kind of land');
  for (let k = 0; k < 400; k++) for (const sg of [1, -1]) {
    const w = ditchS(k + 1, sg) - ditchS(k, sg);
    if (w < 55 || w > 125) fail('ditch spacing', w);
  }

  // ---- the far landmarks
  const marks = landmarksNear(-600, S1, { road: route });
  const by = [];
  for (let s = -600; s < S1; s += PLANT_CHUNK) by.push(...landmarksNear(s, s + PLANT_CHUNK, { road: route }));
  if (JSON.stringify(by) !== JSON.stringify(marks)) fail('landmarks by chunk differ', `${by.length} against ${marks.length}`);
  if (marks.length < (splits ? 3 : 5)) fail('few landmarks', `${marks.length} in ${KM} km`);
  marks.forEach((m, i) => {
    const what = `${m.kind} s ${m.s}`;
    // (the scenery reaches from 600 m behind you to 2,800 m ahead, plus a chunk either end)
    if (i && m.s - marks[i - 1].s < 3800) fail('two landmarks in view', what);
    if (m.d < 400 || m.d > 1200) fail('landmark distance', `${what} d ${m.d}`);
    if (inSplitZone(m.s - m.r, m.s + m.r)) fail('landmark in a split zone', what);
    for (let s = m.s - 1000; s <= m.s + 200; s += 20) {
      if (enclosedAt(s, m.sg) > 0) return fail('landmark behind a bank', what);
      if (estatesNear(s, s).some((e) => e.sg === m.sg)) return fail('landmark behind an estate', what);
    }
    const p = route.toWorld(m.s, m.lat);
    for (let s = m.s - 2400; s <= m.s + 2400; s += 20) {
      const q = route.sample(s);
      if (Math.hypot(q.x - p.x, q.z - p.z) < 340) return fail('landmark by the road', what);
    }
  });

  // ---- the plants
  const byKind = {};
  let plants = 0;
  for (let i = 0; i < S1 / PLANT_CHUNK; i++) {
    const list = plantsFor(i * PLANT_CHUNK, (i + 1) * PLANT_CHUNK, { road: route, blocked: null });
    plants += list.length;
    for (const p of list) {
      byKind[p.kind] = (byKind[p.kind] || 0) + 1;
      const d = Math.abs(p.lat) - E;
      if (p.kind !== 'reed' && d < 18) fail('a tree within 18 m', `${p.kind} s ${Math.round(p.s)} d ${d.toFixed(1)}`);
      if (inJunction(p.s, p.lat, 4)) fail('a plant on a junction', `${p.kind} s ${Math.round(p.s)} lat ${p.lat.toFixed(0)}`);
      if (onLandmark(marks, p.s, Math.sign(p.lat), d)) fail('a plant on a landmark', `${p.kind} s ${Math.round(p.s)} d ${d.toFixed(0)}`);
      if (Math.abs(p.y - landY(p.s, p.lat)) > 0.3) fail('a plant off the ground', `${p.kind} s ${Math.round(p.s)} d ${d.toFixed(0)}`);
    }
  }
  const again = JSON.stringify(plantsFor(600, 800, { road: route, blocked: null }));
  if (again !== JSON.stringify(plantsFor(600, 800, { road: route, blocked: null }))) fail('not deterministic', 'chunk 3');
  console.log(`seed ${seed} splits ${splits ? 'on ' : 'off'}: enclosed ${(share * 100).toFixed(0)}% (one side only ${((one / enc) * 100).toFixed(0)}% of it), ${lens.length} stretches of ${Math.min(...lens)}-${Math.max(...lens)} m, ${marks.length} landmarks (${marks.map((m) => m.kind[0]).join('')}), ${Math.round(plants / KM)} plants a km ${JSON.stringify(byKind)}`);
}
console.log(bad ? `land: ${bad} failures` : 'land: all rules hold');
process.exit(bad ? 1 : 0);
