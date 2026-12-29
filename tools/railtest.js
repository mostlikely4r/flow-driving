// F-49: the railway's own rules (npm run railtest), over 100 km and three seeds, with
// and without splits: no bend under 1,000 m, the track clear of every junction, N-road,
// viaduct, split, estate and landmark, open land beside it; and the train: it draws
// level where the track is close at every steady speed, it is only ever moved while the
// wood hides it, it keeps to 140 after that, and the same drive meets the same train.
import { CONFIG } from '../src/config.js';
import { Route } from '../src/route.js';
import { NroadNet } from '../src/nroad.js';
import { pavementEdge, guardrailLat } from '../src/layout.js';
import { junction, junctionsNear, overpassS, inJunction, inSplitZone } from '../src/junctions.js';
import { estatesNear, enclosedAt, landRow } from '../src/land.js';
import { landmarksNear } from '../src/landmarks.js';
import { plantsFor } from '../src/planting.js';
import { Rails, RailTraffic, RAIL, TRAIN, bindRails } from '../src/rail.js';
import { KMH } from '../src/util.js';

const KM = 100;
const NEAR_M = 101; // "close": rail.js plans the meeting inside this
const t0 = performance.now();
let bad = 0;
const count = new Map();
const fail = (what, more) => {
  bad++;
  const n = (count.get(what) || 0) + 1;
  count.set(what, n);
  if (n <= 3) console.error(`  FAIL ${what}: ${more}`);
};
const mid = (x) => [...x].sort((a, b) => a - b)[x.length >> 1];
const span = (x) => `${Math.round(Math.min(...x))}-${Math.round(Math.max(...x))}, mostly ${Math.round(mid(x))}`;

/**
 * Drive past one stretch: `speed(s, t)` in km/h. When and where the train is level with
 * you, how long some of it is beside you, and whether the rules held.
 */
function meet(rails, st, speed, { from = st.s0 - 2000, dir = 1, until = 900 } = {}) {
  const tr = new RailTraffic(rails);
  const dt = 1 / 30, half = TRAIN.len / 2;
  let s = from, was = null, side = null;
  const out = { level: null, beside: 0, trains: 0, log: [], starts: [] };
  for (let t = 0; t < until && s < st.s1 + 1200 && s > st.s0 - 2600; t += dt) {
    const v = speed(s, t) * KMH;
    s += dir * v * dt;
    tr.update(dt, { s, v, dir, salt: 0 });
    const now = tr.on.get(st.id);
    if (!now || !now.train) { was = side = null; continue; }
    const { u, dir: way } = now.train;
    const hidden = way > 0 ? u + half <= 1e-6 : u - half >= st.L - 1e-6;
    if (!now.set && !hidden) fail('a train in view is still being moved', `${st.id} u ${u.toFixed(0)}`);
    if (now.set && was && was.set) {
      const w = Math.abs(u - was.u) / dt / KMH;
      if (Math.abs(w - TRAIN.kmh) > 0.01) fail('the train changes speed', `${st.id} ${w.toFixed(1)} km/h`);
    }
    if (now.set && !(was && was.set)) {
      out.trains++;
      out.starts.push(t);
      const n = st.at(u + way * half), me = rails.route.sample(s, {});
      if (Math.hypot(n.x - me.x, n.z - me.z) < 650) fail('a train starts close to you', `${st.id}`);
    }
    was = { u, set: now.set };
    if (!now.set) continue;
    const mine = st.uAt(s), q = st.at(mine);
    if (Math.abs(mine - u) < half && q.lat > -330 && out.trains === 1) out.beside += dt;
    const sd = Math.sign(u - mine);
    // (near its own speed you are level with it twice: once with the wood still far off to the side)
    if (side && sd !== side && out.trains === 1 && !(out.level && out.level.aside < -q.lat)) out.level = { s, t, aside: -q.lat };
    side = sd;
    if (Math.round(t / dt) % 300 === 0) out.log.push(Math.round(u));
  }
  return out;
}

const table = new Map();
for (const seed of [CONFIG.seed, 3, 77]) for (const splits of [true, false]) {
  CONFIG.seed = seed;
  const route = new Route(seed, { splits });
  const rails = new Rails(route, seed);
  bindRails(rails);
  const net = new NroadNet({ road: route, seed });
  const list = rails.near(0, KM * 1000);
  if (list.length < KM / (splits ? 18 : 12)) fail('few railways', `${list.length} in ${KM} km`);
  const E = pavementEdge(), G = guardrailLat();
  for (const st of list) {
    const what = `seed ${seed} s ${Math.round(st.s0)}`;
    const P = st.pts;
    if (st.L < 3000 || st.L > 7500) fail('stretch length', `${what} ${st.L.toFixed(0)} m`);
    if (st.near[1] - st.near[0] < 1200) fail('close for too short', what);
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], d = Math.hypot(b.x - a.x, b.z - a.z);
      if (Math.abs(d - st.step) > 0.15) fail('a gap in the track', `${what} ${d.toFixed(2)} m`);
      if (Math.abs(b.h - a.h) / d > 1 / 1000) fail('a bend under 1,000 m', `${what} ${(d / Math.abs(b.h - a.h)).toFixed(0)} m`);
      if (Math.abs(b.y - a.y) / d > 0.012) fail('a slope over 1.2%', `${what}`);
      if (b.s < a.s) fail('the track turns back', what);
    }
    for (const p of P) {
      const l = -p.lat;
      if (l < RAIL.lat - 1) fail('too close to the road', `${what} ${l.toFixed(0)}`);
      if (inJunction(p.s, p.lat, 10)) fail('on a junction', what);
      for (let K = Math.floor(p.s / 1000) - 1; K <= p.s / 1000 + 1; K++) {
        const o = overpassS(K);
        if (o != null && Math.abs(o - p.s) < 40 && l < G + 7 + 45 + 20) fail('on a viaduct', what);
      }
      for (const e of estatesNear(p.s - 20, p.s + 20)) if (e.sg < 0 && l > E + e.d0 - 70 && l < E + e.dMax + 35) fail('on an estate', what);
      if (l < 320 && enclosedAt(p.s, -1) > 0) fail('a bank before the track', `${what} at ${Math.round(p.s)}`);
      if (l < 320 && landRow(p.s, -1).dyke > 0) fail('a dyke across the track', `${what} at ${Math.round(p.s)}`);
    }
    if (inSplitZone(st.s0, st.s1)) fail('in a split zone', what);
    for (const j of junctionsNear(st.s0 - 3000, st.s1 + 3000)) {
      if (j.sBridge > st.s0 && j.sBridge < st.s1) fail('past a bridge', what);
      const e = net.rootsOf(j)[-1];
      for (let s = 0; s < Math.min(2900, e.L); s += 25) {
        const q = e.line.sample(s, {});
        if (st.within(q.x, q.z, 200)) { fail('an N-road by the track', `${what} ${e.num}`); break; }
      }
    }
    const env = { road: route, rails };
    for (const m of landmarksNear(st.s0 - 400, st.s1 + 400, env)) {
      const q = route.toWorld(m.s, m.lat, {});
      if (st.within(q.x, q.z, m.r + 25)) fail('a landmark on the track', `${what} ${m.kind}`);
    }
    for (let s = Math.floor(st.s0 / 200) * 200; s < st.s1; s += 1000) {
      for (const q of plantsFor(s, s + 200, env)) {
        const w = route.toWorld(q.s, q.lat, {});
        if (q.kind !== 'reed' && st.within(w.x, w.z, 24)) fail('a tree by the track', `${what} ${q.kind}`);
      }
    }
  }
  if (JSON.stringify(new Rails(route, seed).near(20000, 60000).map((x) => x.pts[9])) !== JSON.stringify(rails.near(20000, 60000).map((x) => x.pts[9]))) fail('not the same track twice', seed);

  // ---- the meetings
  for (const st of list) {
    const aim = st.near[0] + (st.near[1] - st.near[0]) * 0.45;
    for (const kmh of [80, 100, 120, 130, 150, 170]) {
      const m = meet(rails, st, () => kmh);
      if (!m.level) { fail('no meeting', `s ${Math.round(st.s0)} at ${kmh}`); continue; }
      if (Math.abs(m.level.s - aim) > 100) fail('level at the wrong place', `s ${Math.round(st.s0)} at ${kmh}: ${Math.round(m.level.s - aim)} m off`);
      if (m.level.aside > NEAR_M) fail('level too far off', `s ${Math.round(st.s0)} at ${kmh}: ${Math.round(m.level.aside)} m`);
      if (!table.has(kmh)) table.set(kmh, []);
      table.get(kmh).push(m.beside);
      const want = TRAIN.len / (Math.abs(TRAIN.kmh - kmh) * KMH);
      if (want < 30 && Math.abs(m.beside - want) > 3) fail('beside you for the wrong time', `s ${Math.round(st.s0)} at ${kmh}: ${m.beside.toFixed(0)} s, not ${want.toFixed(0)}`);
    }
    // the other way, on the other carriageway
    const back = meet(rails, st, () => 100, { from: st.s1 + 1000, dir: -1 });
    if (!back.level || back.level.aside > NEAR_M) fail('no meeting the other way', `s ${Math.round(st.s0)}`);
    // begun in the middle of it: still one, from out of sight (meet() checks where it starts)
    const here = meet(rails, st, () => 100, { from: st.near[0] + 300 });
    if (!here.trains) fail('none after a start in the middle', `s ${Math.round(st.s0)}`);
    // standing still beside it: one within 2.5 minutes, the next 4 to 7 after each has gone
    const still = meet(rails, st, (s) => (s < aim ? 60 : 0), { from: st.near[0], until: 1500 });
    if (still.trains < 3) fail('too few trains while you stand', `s ${Math.round(st.s0)}: ${still.trains}`);
    const run = (st.L + TRAIN.len) / (TRAIN.kmh * KMH);
    still.starts.slice(1).forEach((t, i) => {
      const w = t - still.starts[i] - run;
      if (w < 238 || w > 422) fail('the wait for the next', `${w.toFixed(0)} s`);
    });
  }
  const st = list[0];
  const uneven = (s, t) => 100 + 25 * Math.sin(t / 9);
  if (JSON.stringify(meet(rails, st, uneven)) !== JSON.stringify(meet(rails, st, uneven))) fail('another train on the same drive', seed);
  const late = meet(rails, st, (s) => (s > st.near[0] ? 110 : 100));
  const starts = list.map((x) => x.near[0]);
  console.log(`seed ${seed} splits ${splits ? 'on ' : 'off'}: ${list.length} railways in ${KM} km, the first at km ${(starts[0] / 1000).toFixed(1)}, ` +
    `${span(starts.slice(1).map((x, i) => (x - starts[i]) / 1000))} km apart, close for ${span(list.map((x) => x.near[1] - x.near[0]))} m; ` +
    `100 then 110: level ${late.level ? `${Math.round(late.level.aside)} m aside` : 'never'}, beside ${late.beside.toFixed(0)} s`);
}
// ---- another motorway, where an N-road brings you (F-31): tracks of its own, clear of its own N-roads
{
  let ways = 0, tracks = 0;
  const route = new Route(7, { splits: true });
  const rails = new Rails(route, 7);
  bindRails(rails);
  const net = new NroadNet({ road: route, seed: 7 });
  rails.way = () => net.way.salt;
  let e = net.rootsOf(junction(3))[-1];
  for (let k = 0; ways < 4 && k < 200; k++) {
    if (e.b.type !== 'aansluiting') {
      const arms = e.b.arms.filter((a) => a.role !== 'from');
      e = (arms.find((a) => a.edge.cls === 'N-80') || arms[0]).edge;
      continue;
    }
    ways++;
    const { j, way } = e.root;
    const old = rails.near(j.sBridge - 60000, j.sBridge + 60000).map((st) => st.id);
    route.retarget(way.pose);
    net.way = way;
    const list = rails.near(j.sBridge - 60000, j.sBridge + 60000);
    if (!list.length) fail('no railway on another motorway', j.route);
    if (list.some((st) => old.includes(st.id))) fail('a track of the motorway you left', j.route);
    tracks += list.length;
    for (const st of list) {
      const p = st.at(st.L / 2), w = route.toWorld(p.s, p.lat, {});
      if (Math.hypot(p.x - w.x, p.z - w.z) > 1) fail('a track beside the wrong motorway', `${j.route} ${st.id}`);
      for (const q of junctionsNear(st.s0 - 3000, st.s1 + 3000)) {
        for (const r of Object.values(net.rootsOf(q))) {
          for (let s = 0; s < Math.min(2900, r.L); s += 25) {
            const c = r.line.sample(r.root.end ? r.L - s : s, {});
            if (st.within(c.x, c.z, 200)) { fail('an N-road by the track', `${j.route} ${st.id} ${r.num}`); break; }
          }
        }
      }
    }
    e = net.rootsOf(j)[-1];
  }
  console.log(`${ways} other motorways: ${tracks} railways within 60 km of where you arrive`);
}
bindRails(null);
for (const [kmh, l] of table) console.log(`  at ${kmh}: beside you for ${span(l)} s`);
console.log(`${bad ? `rail: ${bad} failures` : 'rail: all rules hold'} (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(bad ? 1 : 0);
