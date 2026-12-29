// Splits check (F-30 step 2): AI cars choosing a branch, measured headless.
//
// One drive by the bot through the split scenario (the gore 3000 m ahead), in
// the real sim (session.js) with an oncoming carriageway as the browser has
// it, until a minute past the cut. Reports section 3 of docs/specs/F-30-splits.md:
// the share of cars bound for the branch, how many of them miss it, how early
// they are in its lanes for good, their speed at the nose against the lane's,
// cars standing before the gore, braking under −4 caused by a move into the
// split's lanes, collisions (yours, the AI's, the oncoming side's) and
// emergency stops, and the vehicles in your window.
//
// `--nosplit` is the control: the same road, seed and drive with splits off.
// `--pocket` is the long run (step 2.5): free play at density 20 for 60 minutes,
// the bot taking a coin per split, with the vehicles in the window per 10-minute
// bucket against the spawner's target (no pocket: never past 1.10 of it) and
// the longest anyone stood before a gore (≤ 30 s), over at least 3 splits.
//
// Usage: node tools/splits.js [--density=8] [--seed=1] [--route=continue|branch|mix]
//        [--nosplit] [--pocket] [--min=60] [--json]
// CFG_<key>=<value> env overrides, as in tools/exits.js.
import { CONFIG } from '../src/config.js';
import { KMH, mulberry32 } from '../src/util.js';
import { createSim, advanceDrive } from '../src/session.js';
import { SCENARIOS } from '../src/scenarios.js';
import { Traffic, followerIn, gapBetween } from '../src/traffic.js';
import { Perception } from '../src/perception.js';
import { BotDriver } from '../src/botDriver.js';
import { SPLIT } from '../src/route.js';

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const asJson = argv.includes('--json');
const pocket = argv.includes('--pocket') || argv.includes('pocket');
const nosplit = argv.includes('--nosplit');
const density = Number(arg('density', pocket ? 20 : 8));
const seed = Number(arg('seed', 1));
const route = arg('route', pocket ? 'mix' : 'continue');
const minutes = Number(arg('min', 60));
CONFIG.lanes = 3;
CONFIG.trafficDensity = density;
for (const [k, v] of Object.entries(process.env)) if (k.startsWith('CFG_')) CONFIG[k.slice(4)] = +v;

const started = Date.now();
const sc = pocket ? null : { ...SCENARIOS.split, density, seed: 30 + seed }; // (the scenario seeds its drivers: one per run)
const sim = createSim({ seed, timeOfDay: 'day', scenario: sc, splits: nosplit ? false : pocket ? true : null, rng: mulberry32(seed + 3) }); // (seeded, as playtest: a rerun is the same run)
const { player: p } = sim;
const onc = new Traffic({ dir: -1, density: CONFIG.oncomingDensity, ahead: 2100, behind: 350, seed: seed + 2, limitKmh: sim.traffic.limitKmh, spawnBehind: false });
onc.initialFill(p.s, null);
sim.oncoming = onc;
sim.journal.start({ kind: 'bot', driver: 'forens', seed, scenario: pocket ? 'free' : 'split', player: p, recordFps: false });
const bot = new BotDriver('forens', { seed, route });
const perception = new Perception();
// (the control has no node: its drive ends at the same s the split drive would)
const g0 = pocket ? null : p.s + (sc.splitAheadM ?? 3000);
const endS = pocket ? Infinity : g0 + SPLIT.cutM + 60 * 27;
const maxT = pocket ? minutes * 60 : (endS - p.s) / (80 * KMH) + 120;

const nodes = () => (sim.route ? sim.route.nodes : []);
const lastOut = new Map(); // `${node}:${id}` -> last s in the trunk's own lanes while bound
const early = [];
const noseDiff = [];
const prevS = new Map(); // id -> s last step, per traffic
const tookSeen = new Set();
const standing = new Map(); // id -> seconds standing before a gore
let stands = 0;
let longestStand = 0;
const watches = [];
const moveSeen = new Set();
const braking = [];
const crashes = new Set();
const crashLog = [];
let oncCrashes = 0;
const emerg = new Set();
let winSum = 0, winN = 0;
const buckets = [];
const choices = [];

const trafficsFwd = () => [sim.traffic, ...sim.others];
const laneSpeed = (tr, veh) => {
  let sum = 0, n = 0;
  for (const o of tr.vehicles) {
    if (o === veh || o.lane !== veh.lane || Math.abs(o.u - veh.u) > 100) continue;
    sum += o.v;
    n++;
  }
  return n ? sum / n : null;
};
const overlaps = (tr, tag) => {
  const by = new Map();
  for (const v of tr.vehicles) {
    if (v.isObstacle) continue;
    if (!by.has(v.lane)) by.set(v.lane, []);
    by.get(v.lane).push(v);
  }
  let n = 0;
  for (const list of by.values()) {
    list.sort((a, b) => a.u - b.u);
    for (let k = 1; k < list.length; k++) {
      if (gapBetween(list[k], list[k - 1]) >= -0.2) continue;
      const key = `${list[k].id}:${list[k - 1].id}`;
      if (crashes.has(key)) continue;
      crashes.add(key);
      n++;
      if (crashLog.length < 6) crashLog.push(`${tag} t ${sim.time.toFixed(1)} #${list[k].id} into #${list[k - 1].id} lane ${list[k].lane} s ${Math.round(tr.dir * list[k].u)}`);
    }
  }
  return n;
};

const onStep = (s_, dt, t) => {
  // the window: vehicles within your simulated range, on every road in your direction
  let w = 0;
  for (const tr of trafficsFwd()) for (const v of tr.vehicles) if (tr.dir * v.u > p.s - CONFIG.rangeBehind && tr.dir * v.u < p.s + CONFIG.rangeAhead) w++;
  winSum += w;
  winN++;
  if (pocket) {
    // (a pocket is your road holding more than its spawner aims for: the count in
    // your window against that target, which follows the road's own busy and
    // quiet stretches; the raw count is reported too)
    const tr = sim.traffic;
    let own = 0;
    for (const v of tr.vehicles) if (tr.dir * v.u > p.s - tr.behind && tr.dir * v.u < p.s + tr.ahead) own++;
    const target = ((tr.density * tr.N) / 1000) * (tr.ahead + tr.behind) * tr.densityFactor(p.s);
    const b = Math.floor(t / 600);
    const B = buckets[b] || (buckets[b] = { sum: 0, n: 0, ratio: 0, v: 0 });
    B.sum += w;
    B.ratio += own / Math.max(1, target);
    B.v += p.v;
    B.n++;
  }
  for (const tr of trafficsFwd()) {
    for (const veh of tr.vehicles) {
      const s = tr.dir * veh.u;
      if (veh.acc < -6) emerg.add(veh.id);
      // bound for a branch: where it last was outside the split's lanes
      if (veh.splitTo && veh.lane >= 0) lastOut.set(`${veh.splitTo.id}:${veh.id}`, s);
      // handed over at a nose: in the split's lanes for good from its last s outside them
      if (veh.splitTook != null && !tookSeen.has(veh.id)) {
        tookSeen.add(veh.id);
        const n = nodes().find((x) => x.id === veh.splitTook);
        const lo = lastOut.get(`${veh.splitTook}:${veh.id}`);
        if (n && lo != null) early.push(n.g - lo);
        const ls = laneSpeed(tr, veh);
        if (ls != null) noseDiff.push((veh.v - ls) / KMH);
      }
      // through a nose on the trunk
      const ps = prevS.get(veh.id);
      for (const n of nodes()) {
        if (ps != null && ps < n.g && s >= n.g && veh.lane >= 0 && veh.splitTook !== n.id) {
          const ls = laneSpeed(tr, veh);
          if (ls != null) noseDiff.push((veh.v - ls) / KMH);
        }
        // standing before the gore
        if (s > n.g - SPLIT.lane1M && s < n.g && veh.v < 1) {
          const st = (standing.get(veh.id) || 0) + dt;
          standing.set(veh.id, st);
          longestStand = Math.max(longestStand, st);
        } else if (standing.has(veh.id) && Math.abs(s - n.g) < 2000) {
          if (standing.get(veh.id) > 1) stands++;
          standing.delete(veh.id);
        }
      }
      prevS.set(veh.id, s);
      // a move into the split's lanes: what it costs the car behind there, over 5 s
      if (veh.state === 'move' && veh.targetLane < 0 && veh.targetLane !== veh.lane) {
        const key = `${veh.id}:${veh.targetLane}`;
        if (!moveSeen.has(key)) {
          moveSeen.add(key);
          const nf = followerIn(tr.laneList(veh.targetLane), veh);
          if (nf && nf !== veh && !nf.isObstacle && !nf.isPlayer && gapBetween(veh, nf) < 120) {
            const idx = braking.length;
            braking.push(0);
            watches.push({ veh: nf, tr, until: sim.time + 5, idx });
          }
        }
      }
    }
    overlaps(tr, tr === sim.traffic ? 'mine' : 'other');
  }
  oncCrashes += overlaps(onc, 'oncoming');
  for (const v of onc.vehicles) {
    if (!(v.conn && v.lane < 0)) continue;
    if (v.v < 1) v._standT = (v._standT || 0) + dt;
    else if (v._standT) {
      if (v._standT > 1) onc.joinStands = (onc.joinStands || 0) + 1;
      v._standT = 0;
    }
  }
  for (let k = watches.length - 1; k >= 0; k--) {
    const w2 = watches[k];
    if (!w2.tr.vehicles.includes(w2.veh)) {
      watches.splice(k, 1);
      continue;
    }
    braking[w2.idx] = Math.min(braking[w2.idx], w2.veh.acc);
    if (sim.time >= w2.until) watches.splice(k, 1);
  }
  for (const n of nodes()) if (n.chosen && !choices.find((c) => c.id === n.id)) choices.push({ id: n.id, chose: n.chosen, laneBefore: null });
};

// drive in pieces, so the split drive can stop a minute past the cut
const pieces = Math.ceil(maxT / 10);
for (let i = 0; i < pieces; i++) {
  advanceDrive(sim, { bot, perception, until: 10, onStep: (s_, dt, t) => onStep(s_, dt, i * 10 + t) });
  if (p.s > endS) break;
}
for (const st of standing.values()) if (st > 1) stands++;

const pct = (a, q) => {
  if (!a.length) return null;
  const b = [...a].sort((u, v) => u - v);
  return b[Math.min(b.length - 1, Math.max(0, Math.round((b.length - 1) * q)))];
};
const fmt = (v, d = 0) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(d));
const st = { rolled: 0, bound: 0, taken: 0, missed: 0, stray: 0 };
for (const n of nodes()) if (n.stats) for (const k of Object.keys(st)) st[k] += n.stats[k] || 0;
const share = st.rolled ? st.bound / st.rolled : null;
const missShare = st.taken + st.missed ? st.missed / (st.taken + st.missed) : null;
const playerCrashes = sim.journal.data.events.filter((e) => e.type === 'crash' || e.type === 'crashed').length;
const under4 = braking.filter((a) => a < -4).length;
const passed = nodes().filter((n) => n.chosen).length;

console.log(`splits check · ${nosplit ? 'CONTROL (no split) · ' : ''}${pocket ? `pocket ${minutes} min · ` : ''}density ${density} · seed ${seed} · route ${route}\n`);
if (!nosplit) {
  console.log(`bound for the branch  ${st.bound} of ${st.rolled} rolled (${fmt(share * 100, 1)}%; setting ${CONFIG.splitShare * 100}%) · taken ${st.taken} · missed ${st.missed} (${fmt(missShare * 100, 1)}%)${st.stray ? ` · ${st.stray} unbound in its lanes` : ''}`);
  console.log(`in its lanes for good p10 ${fmt(pct(early, 0.1))} · p50 ${fmt(pct(early, 0.5))} · p90 ${fmt(pct(early, 0.9))} m before the nose`);
  console.log(`at the nose           speed against the lane p10 ${fmt(pct(noseDiff, 0.1), 1)} · p50 ${fmt(pct(noseDiff, 0.5), 1)} km/h (${noseDiff.length} cars)`);
  console.log(`standing before gore  ${stands} (> 1 s) · longest ${fmt(longestStand, 1)} s`);
  console.log(`moves into its lanes  ${braking.length} with a car behind · ${under4} made it brake under −4`);
  console.log(`your choices          ${choices.map((c) => c.chose).join(', ') || '–'} (${passed} split${passed === 1 ? '' : 's'})`);
}
if (!nosplit) console.log(`oncoming over the bridge ${onc.joinMerged || 0} cars came in and merged · ${onc.joinStands || 0} stood (> 1 s) at a lane end`);
console.log(`collisions            AI ${crashes.size - oncCrashes} · oncoming ${oncCrashes} · yours ${playerCrashes} · emergency stops ${emerg.size}`);
console.log(`vehicles in window    mean ${fmt(winN ? winSum / winN : null, 1)}`);
if (pocket) {
  console.log(`per 10 min            ${buckets.map((b) => fmt(b.sum / b.n, 1)).join(' · ')} vehicles`);
  console.log(`  your speed          ${buckets.map((b) => fmt(b.v / b.n / KMH, 0)).join(' · ')} km/h`);
  // (a pocket is traffic piling up: the window filling past its target. The swing
  // from bucket to bucket is the window's own refill noise: the no-split control
  // moves 0.64–1.02 over the same hour, so it is reported, not judged.)
  const ratios = buckets.map((b) => b.ratio / b.n);
  const high = Math.max(...ratios);
  const swing = Math.max(...ratios.map((r) => Math.abs(r / ratios[0] - 1)));
  console.log(`  against the target  ${ratios.map((r) => fmt(r, 2)).join(' · ')} · highest ${fmt(high, 2)} (≤ 1.10) · swing ${fmt(swing * 100, 1)}% from the first bucket (info)`);
  console.log(`  standing at a gore  longest ${fmt(longestStand, 1)} s (≤ 30 s) · ${passed} splits passed (≥ 3)`);
  console.log(`${high <= 1.1 && longestStand <= 30 && passed >= 3 ? 'PASS' : 'FAIL'}  no pocket`);
}
for (const l of crashLog) console.log('  ' + l);
console.log(`run time ${Math.round((Date.now() - started) / 1000)} s · drove ${fmt(sim.time / 60, 1)} min`);

if (asJson) {
  console.log('JSON ' + JSON.stringify({
    params: { density, seed, route, nosplit, pocket, minutes },
    ...st,
    share,
    missShare,
    early10: pct(early, 0.1),
    early50: pct(early, 0.5),
    nose50: pct(noseDiff, 0.5),
    nose10: pct(noseDiff, 0.1),
    noseN: noseDiff.length,
    stands,
    longestStand,
    moves: braking.length,
    under4,
    aiCrashes: crashes.size - oncCrashes,
    oncCrashes,
    playerCrashes,
    emergency: emerg.size,
    window: winN ? winSum / winN : null,
    buckets: buckets.map((b) => b.sum / b.n),
    bucketRatio: buckets.map((b) => b.ratio / b.n),
    chose: choices.map((c) => c.chose),
    passed,
    joinMerged: onc.joinMerged || 0,
    joinStands: onc.joinStands || 0,
    driveMin: sim.time / 60,
  }));
}
