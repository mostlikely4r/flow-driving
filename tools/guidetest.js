// The guideway (F-89) on the far land's map (F-48, the high land, build E), without a browser. The map and the
// game's seed are always the same; the seeds are the cars on it.
//  track   every ride there is, edge by edge: whole over nodes and joins; at the speed it is ridden at most 0.7 m/s² up
//          and down and 1.0 to the side after the bank; 1.51 along; past the nose no two decks nearer than that; at least
//          3 m over the land but near a gatehouse, 5 m over or under roads and other tracks;
//  jump    B2, E1: from 200 m before a gatehouse to 300 m past the next: place, heading and height never jump;
//  start   B3: taking over from bad starts: 40, 80, 120 km/h, 1 m either side, 5 degrees off, no hands;
//  long    B4, E1, E3: two hours hands off: never at a gatehouse, more than 3 laps in an hour, 200 all the way, no
//          jumps, flat memory;
//  choice  B5: left, right, off, taken back, too late (450 m);
//  back    B6: input at the count: yours; without: parked in the lay-by 5 minutes, one tap takes it;
//  stop    E5: at each stop on by the bot, off at the next, onto its N-road and down it: no touches;
//  onoff   B8: the bot with rides 'off', 20 minutes: 0 collisions;
//  chains  D1 to D6 (F-89 build D), 60 minutes: nobody touches, it is calm, you ride in chains and they come and go.
// Usage: npm run guidetest [-- --seeds=1,2,3,4,5 --parts=track,jump,...]
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { Guideway, GW, noseS, topAt, speedAt, bankAt, joinPose, defaultArm } from '../src/guideway.js';
import { mulberry32, wrapAngle } from '../src/util.js';
import { CONFIG } from '../src/config.js';
import { junction } from '../src/junctions.js';
import { MAP } from '../src/farMap.js';
import { createSim, placeAtGate, stepSim, advanceDrive } from '../src/session.js';
import { Perception } from '../src/perception.js';
import { BotDriver } from '../src/botDriver.js';
import { bayOuter, BAY } from '../src/ride.js';
import { CHAIN_BODIES, carPose } from '../src/chains.js';
import { VARIANTS } from '../src/variants.js';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `=${d}`).split('=')[1];
const SEEDS = arg('seeds', '1,2,3,4,5').split(',').map(Number), PARTS = arg('parts', 'long,chains,stop,back,onoff,start,jump,choice,track').split(',');
/** The runs of a part: the map's own once, a stop each, or a seed each. */
const runsOf = (part) => (part === 'track' ? [0] : part === 'stop' ? MAP.gates.map((g) => g.id + 1) : part === 'long' || part === 'onoff' ? SEEDS.slice(0, 3) : SEEDS);
if (!process.argv.includes('--one')) {
  // each in a process of its own, as many at once as the PC has room for
  const jobs = PARTS.flatMap((part) => runsOf(part).map((s) => [part, s]));
  let next = 0, failed = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(9, availableParallelism() - 3)) }, async () => {
    while (next < jobs.length) {
      const [part, s] = jobs[next++], out = [], t0 = Date.now();
      const code = await new Promise((res) => {
        const c = spawn(process.execPath, [process.argv[1], '--one', `--parts=${part}`, `--seeds=${s}`], { stdio: ['ignore', 'pipe', 'inherit'] });
        c.stdout.on('data', (d) => out.push(String(d)));
        c.on('close', res);
      });
      if (code) failed++;
      process.stdout.write(out.join('').replace(/\n$/, ` (${((Date.now() - t0) / 1000).toFixed(0)} s)\n`));
    }
  }));
  console.log(failed ? `FAIL: ${failed} of ${jobs.length} runs` : `ok: ${jobs.length} runs`);
  process.exit(failed ? 1 : 0);
}
const seed = SEEDS[0], part = PARTS[0];
const at = (what) => `${part} ${seed}: ${what}`;
let bad = 0, n = 0;
const check = (ok, what) => {
  n++;
  if (!ok && bad++ < 25) console.log('FAIL', what);
};
// F-89 D: following a car or parting from one, yours dips a little under 200 (up to 9 km/h)
const B4_SLOW = 0.2, B4_FLOOR = 0.94;
const NO = { steer: 0, throttle: 0, brake: 0, analog: false }, DEG = Math.PI / 180;
CONFIG.tunnels = CONFIG.splits = true;
CONFIG.lanes = 3;

function makeSim() {
  const sim = createSim({
    seed: CONFIG.seed, timeOfDay: 'day', rng: mulberry32(seed + 3),
    scenario: {
      lanes: 3, timeOfDay: 'day', seed: CONFIG.seed, density: CONFIG.trafficDensity, fill: true, fillClear: true,
      junctionDrive: true, nroads: true, player: { s: junction(2).exitStart - 700, lane: 1, kmh: 100 }, vehicles: [],
    },
  });
  sim.net.seed = (seed * 7919) >>> 0;
  if (!sim.net.highLand()) throw new Error('the map does not lie on this road');
  return sim;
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
/** On along the edge you ride, to `left` m before its end (the edges are 10 to 25 km). */
const skip = (r, left = 1500) => { r.s = Math.max(r.s, r.edge.L - left); };
/** ...and on to a track edge that ends at a node of this type. */
function toNode(sim, type) {
  for (let i = 0; i < 12 && sim.net.ride.edge.end.type !== type; i++) {
    const r = sim.net.ride, e = r.edge;
    skip(r, 700);
    run(sim, 60, () => r.edge !== e);
  }
  check(sim.net.ride.edge.end.type === type, at(`no ${type} on the way`));
  skip(sim.net.ride);
}
const toOff = (sim) => toNode(sim, 'off');
/** What the ride holds on to. */
function held(net) {
  const E = new Set(), todo = [net.ride.gw.first, net.ride.gw.cur];
  while (todo.length) {
    const e = todo.pop();
    if (!e || E.has(e)) continue;
    E.add(e);
    for (const q of [e.from, e.end]) if (q) todo.push(q.edge, ...Object.values(q._arms || {}));
  }
  return E.size + net.live.size + net.nodes.size + net.quiet.vehicles.length;
}

// ------------------------------------------------------------------ the track itself
function track() {
  const sim = makeSim(), map = sim.net.highLand(), { guide, ground, frame } = map, most = { up: 0, side: 0, along: 0, bank: 0, gap: Infinity, low: Infinity, over: Infinity };
  const seen = new Map(), todo = [], lens = [];
  for (const g of guide.gates) todo.push(new Guideway({ map: guide, gate: g.id, seed: 5 }).first);
  while (todo.length) {
    const e = todo.pop(), key = `${e.dir}:${e.arm}:${e.kind}:${e.gate ? e.gate.id : ''}:${e.from ? `${e.from.type}${e.from.id}${Math.round(e.from.s)}` : ''}`;
    if (seen.has(key)) continue;
    seen.set(key, e);
    if (e.end) todo.push(...Object.values(e.end.arms));
  }
  for (const [key, e] of seen) {
    const { line, L } = e;
    if (e.kind === 'track') lens.push(L);
    // E2: at the speed it is ridden
    for (let s = 0; s <= L; s += 2) {
      const v = speedAt(e, s), k = (line.sample(Math.max(0, s - 5), {}).k + line.sample(s, {}).k + line.sample(Math.min(L, s + 5), {}).k) / 3;
      const up = (v * v * Math.abs(line.gradeAt(Math.min(L, s + 10)) - line.gradeAt(Math.max(0, s - 10)))) / (Math.min(L, s + 10) - Math.max(0, s - 10)), bank = bankAt(e, s), side = Math.abs(v * v * k - 9.81 * Math.tan(bank)), along = s + 2 <= L ? Math.abs((speedAt(e, s + 2) ** 2 - v * v) / 4) : 0;
      check(up <= 0.7, at(`${key}: ${up.toFixed(2)} m/s² up and down at ${s}`));
      check(side <= 1, at(`${key}: ${side.toFixed(2)} m/s² sideways at ${s}`));
      check(along <= 1.51, at(`${key}: ${along.toFixed(2)} m/s² along at ${s}`));
      most.up = Math.max(most.up, up);
      most.side = Math.max(most.side, side);
      most.along = Math.max(most.along, along);
      most.bank = Math.max(most.bank, Math.abs(bank) / DEG);
    }
    // whole over the node, and no nearer again past the nose
    if (e.end) {
      const p = line.sample(L, {}), arms = Object.values(e.end.arms);
      for (const a of arms) {
        const q = a.line.sample(0, {});
        check(Math.hypot(p.x - q.x, p.z - q.z) < 0.03 && Math.abs(topAt(a, 0) - topAt(e, L)) < 0.03, at(`${key}: arm ${a.arm} starts ${Math.hypot(p.x - q.x, p.z - q.z).toFixed(3)} m off, ${(topAt(a, 0) - topAt(e, L)).toFixed(3)} up`));
        check(Math.abs(wrapAngle(p.h - q.h)) < 0.5 * DEG && Math.abs(speedAt(a, 0) - speedAt(e, L)) < 0.1 && Math.abs(bankAt(a, 0) - bankAt(e, L)) < 0.5 * DEG, at(`${key}: arm ${a.arm} starts with another heading, speed or bank`));
      }
      check(arms.includes(defaultArm(e.end)) && defaultArm(e.end).kind === 'track', at(`${key}: the way on is no track`));
      const nose = noseS(e.end);
      check(nose < 700, at(`${key}: the nose is ${nose} m on`));
      apart(arms[0].line, arms[1].line, nose, Math.min(3000, arms[0].L, arms[1].L), 1, 0, key);
    }
    for (const j of e.joins) {
      const a = joinPose(j, 0), p = line.sample(j.s, {});
      check(Math.hypot(a.x - p.x, a.z - p.z) < 0.03 && Math.abs(a.y - topAt(e, j.s)) < 0.03 && Math.abs(wrapAngle(a.h - p.h)) < 0.5 * DEG, at(`${key}: the join at ${j.s.toFixed(0)} is ${Math.hypot(a.x - p.x, a.z - p.z).toFixed(3)} m off`));
      let d = 0;
      while (d < j.L && Math.abs(line.project(j.line.sample(d, {}).x, j.line.sample(d, {}).z, j.s - d, {}).lat) < GW.noseGap) d += 2;
      check(d < 700, at(`${key}: the join at ${j.s.toFixed(0)} still lies against it ${d} m before`));
      apart(j.line, line, d, Math.min(j.L, j.s), -1, j.s, key);
    }
  }
  /** Lines a and b, from a's `from` to `to`: nowhere nearer than two decks, where they are at one height. */
  function apart(a, b, from, to, way, s0, key) {
    const p = {};
    let s = s0 + way * from;
    for (let d = from; d <= to; d += 4) {
      a.sample(d, p);
      const q = b.project(p.x, p.z, s, {});
      s = q.s + way * 4;
      if (q.s < 0 || q.s > b.L || Math.abs(a.yAt(d) - b.yAt(q.s)) > 5) continue;
      if (Math.abs(q.lat) < most.gap) most.gap = Math.abs(q.lat);
      check(Math.abs(q.lat) >= GW.noseGap - 0.05, at(`${key}: decks ${Math.abs(q.lat).toFixed(2)} m apart and ${(a.yAt(d) - b.yAt(q.s)).toFixed(1)} up, ${d} m on`));
    }
  }
  // E4: over the land and clear of what crosses it
  const mine = guide.lines, p = {}, B = 60, near = new Map(), put = (x, z, y, half, who) => {
    const k = `${Math.floor(x / B)}:${Math.floor(z / B)}`;
    if (!near.has(k)) near.set(k, []);
    near.get(k).push({ x, z, y, half, who });
  };
  for (const l of MAP.links) for (let s = 0, e = map.edge(l.id).line; s <= e.L; s += 4) { e.sample(s, p); put(p.x, p.z, e.yAt(s), 7, `link ${l.id}`); }
  for (const g of guide.gates) for (let s = 40, e = map.gateEdge(g.id).line; s <= e.L; s += 4) { e.sample(s, p); put(p.x, p.z, e.yAt(s), 7, `gate ${g.id}`); }
  for (const e of mine) for (let s = 0; s <= e.line.L; s += 4) { e.line.sample(s, p); put(p.x, p.z, e.line.yAt(s), 2.3, e); }
  for (const e of mine) for (let s = 0; s <= e.line.L; s += 4) {
    e.line.sample(s, p);
    const y = e.line.yAt(s), toGate = e.gate ? (e.ramp === 'on' ? s : e.line.L - s) : Infinity;
    if (toGate > 420) {
      const h = y - GW.deckT - ground.at(p.x, p.z);
      check(h >= 2.45, at(`${e.id}: its underside only ${h.toFixed(2)} m over the land at ${s}`)); // (the deck 3 m)
      most.low = Math.min(most.low, h);
    }
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const q of near.get(`${Math.floor(p.x / B) + i}:${Math.floor(p.z / B) + j}`) || []) {
      if (q.who === e || Math.hypot(q.x - p.x, q.z - p.z) > q.half + 2.3) continue;
      if (typeof q.who === 'object' && Math.abs(q.y - y) < 1.5) continue; // (side by side, or one coming out of the other)
      if (typeof q.who === 'string' && toGate < 80) continue;
      most.over = Math.min(most.over, Math.abs(q.y - y));
      check(Math.abs(q.y - y) >= 5, at(`${e.id}: ${(q.y - y).toFixed(1)} m between it and ${q.who.id || q.who} at ${s}`));
    }
  }
  // the stops: one arm each at its hub, and a sign that says where it goes
  for (const g of guide.gates) {
    const arms = map.armsAt(g.hub).filter((a) => a.role === 'gate'), w = map.wayOff(g.id);
    check(arms.length === 1 && arms[0].edge === map.gateEdge(g.id) && !!w.num && !!w.place, at(`stop ${g.id}: ${arms.length} gate arms at its hub, sign ${w.num} ${w.place}`));
  }
  check(guide.gates.filter((g) => map.wayOff(g.id).motorway).length === 1, at('not one stop leads to the motorway'));
  console.log(`${seen.size} edges, tracks ${(Math.min(...lens) / 1000).toFixed(1)} to ${(Math.max(...lens) / 1000).toFixed(1)} km: up and down ${most.up.toFixed(2)}, sideways ${most.side.toFixed(2)}, along ${most.along.toFixed(2)} m/s², bank ${most.bank.toFixed(1)}°, decks ${most.gap.toFixed(2)} m apart, underside ${most.low.toFixed(1)} m over the land, ${most.over.toFixed(1)} m over roads and tracks`);
}

/** The largest jump from one step to the next: { step(sim, dt, where), check(name) }. */
function jumps(p) {
  const worst = { pos: [0, ''], yaw: [0, ''], y: [0, ''], lean: [0, ''] };
  let last = null;
  const more = (k, v, where) => { if (v > worst[k][0]) worst[k] = [v, where()]; };
  return {
    worst,
    step(dt, where) {
      const lean = p.track ? p.track.roll : 0;
      if (last) {
        more('pos', Math.abs(Math.hypot(p.x - last.x, p.z - last.z) - p.v * dt), where);
        more('yaw', Math.abs(wrapAngle(p.yaw - last.yaw)), where);
        if (last.dy != null) more('y', Math.abs(p.y - last.y - last.dy), where); // (against going on as it went)
        more('lean', Math.abs(lean - last.lean), where);
      }
      last = { x: p.x, z: p.z, yaw: p.yaw, y: p.y, dy: last ? p.y - last.y : null, lean };
    },
    check(name) {
      check(worst.pos[0] <= 0.03, at(`${name}: the place jumped ${(worst.pos[0] * 100).toFixed(1)} cm (${worst.pos[1]})`));
      check(worst.yaw[0] <= 0.5 * DEG, at(`${name}: the heading jumped ${(worst.yaw[0] / DEG).toFixed(2)}° (${worst.yaw[1]})`));
      check(worst.y[0] <= 0.03, at(`${name}: the height jumped ${(worst.y[0] * 100).toFixed(1)} cm (${worst.y[1]})`));
      check(worst.lean[0] <= 0.5 * DEG, at(`${name}: the car leant over ${(worst.lean[0] / DEG).toFixed(2)}° at once (${worst.lean[1]})`));
      return `${(worst.pos[0] * 100).toFixed(1)} cm, ${(worst.yaw[0] / DEG).toFixed(2)}°, ${(worst.y[0] * 100).toFixed(1)} cm up`;
    },
  };
}

// ------------------------------------------------------------------ B2: nothing jumps
function jump() {
  const sim = makeSim(), p = sim.player, net = sim.net, arm = placeAtGate(sim, { stop: seed % 7 }), J = jumps(p);
  let on = false, off = false, picked = false, ride = 0, road = 0;
  const ctl = (s) => ((s.net.ride && s.net.ride.edge.kind === 'off' && s.net.ride.toGate() < 3.5) || off ? { ...NO, throttle: 0.15 } : NO);
  run(sim, 1500, () => off && p.s >= 300, ctl, (s, dt) => {
    const r = net.ride;
    if (r && r.edge.end && r.edge.end.type === 'off' && !picked) picked = r.pick(1);
    if (r) ride++;
    if (!r && on && ride) off = true;
    if (off) road++;
    if (r || (net.at === arm && p.s <= 200)) on = true;
    if (on) J.step(dt, () => (r ? `ride s ${r.s.toFixed(0)} of ${r.edge.L.toFixed(0)}` : `N-road s ${p.s.toFixed(0)}, ${p.lat.toFixed(2)}`));
  });
  check(picked && off && ride > 2000 && road > 200, at(`did not get through: picked ${picked}, off ${off}, ${ride} frames on the track, ${road} on the N-road`));
  console.log(`a ride of ${(ride / 3600).toFixed(1)} minutes: ${J.check('B2')}`);
}

// ------------------------------------------------------------------ B3: taking over works from bad starts
function start() {
  for (const kmh of [40, 80, 120]) {
    for (const side of [1, -1]) {
      const sim = makeSim();
      const p = sim.player, net = sim.net;
      const arm = placeAtGate(sim, { stop: seed % 7 });
      const s0 = 150; // (the gatehouse is at the road's s 0)
      const w = arm.line.toWorld(s0, -1.95 - side, {});
      // 5° off, toward the lane (a car pointed 5° away at 120 km/h and 1 m right of the lane is off the road in 8 m)
      Object.assign(p, { x: w.x, z: w.z, yaw: w.h + Math.PI + side * 5 * DEG, v: kmh / 3.6, vLat: 0, spin: 0 });
      net.moveTo(p, arm, s0);
      p.straighten();
      p.cc.on = false;
      p.y = arm.roadY(s0);
      let gate = null;
      run(sim, 30, (s) => !!s.net.ride, NO, () => {
        // (the last thing the N-road's frame says before the track takes the car)
        if (!net.ride && net.at === arm && p.s <= 2) gate = { lat: -p.lat, err: wrapAngle(p.yaw - arm.line.sample(p.s, {}).h - Math.PI), kmh: p.v * 3.6 };
      });
      check(!!gate, at(`B3: from ${kmh} km/h, side ${side}: did not reach the gatehouse`));
      if (gate) {
        check(Math.abs(gate.lat - 1.95) <= 0.3, at(`B3: from ${kmh} km/h, ${side} m off: lat ${gate.lat.toFixed(2)} at the gatehouse`));
        check(Math.abs(gate.err) / DEG <= 2, at(`B3: from ${kmh} km/h, ${side} m off: ${(gate.err / DEG).toFixed(2)}° off the lane at the gatehouse`));
        check(gate.kmh >= 75 && gate.kmh <= 85, at(`B3: from ${kmh} km/h, ${side} m off: ${gate.kmh.toFixed(1)} km/h at the gatehouse`));
      }
    }
  }
  console.log('six bad starts');
}

// ------------------------------------------------------------------ B4, E3: staying on is for ever
function long() {
  const sim = makeSim(), p = sim.player, net = sim.net;
  placeAtGate(sim, { stop: (seed * 2) % 7 });
  const N = 60 * 60 * 120, J = jumps(p), seenLoops = new Set();
  let rode = 0, slow = 0, off = false, mem10 = 0, mem2 = 0, hour = 0, splits = 0, was = null;
  for (let i = 0; i < N && !off; i++) {
    stepSim(sim, 1 / 60, NO);
    const r = net.ride;
    if (!r) {
      off = rode > 0;
      continue;
    }
    rode++;
    J.step(1 / 60, () => `edge ${r.edge.k}, s ${r.s.toFixed(0)}`);
    if (r.edge !== was) {
      if (was && (r.edge.arm === 'left' || r.edge.arm === 'right')) splits++;
      seenLoops.add(r.edge.loop);
      was = r.edge;
    }
    if (rode === 60 * 3600) hour = splits;
    if ((r.edge.k > 0 || r.s > r.edge.joins[0].s) && p.v < GW.v * B4_FLOOR) slow++;
    if (i >= 60 * 480 && i < 60 * 1200) mem10 = Math.max(mem10, held(net));
    if (i >= N - 60 * 720) mem2 = Math.max(mem2, held(net));
  }
  check(!off && rode >= N - 60 * 40, at(`E3: at a gatehouse after ${(rode / 3600).toFixed(0)} minutes`));
  check(slow === 0, at(`B4: ${slow} frames under 94% of 200`));
  check(hour >= 3 && seenLoops.size === 1, at(`E3: ${hour} laps in an hour, over ${seenLoops.size} loops`));
  check(mem2 <= mem10 * 1.1 + 0.5, at(`B4: it holds ${mem10} things after 20 minutes, ${mem2} after 2 hours`));
  console.log(`two hours, ${splits} laps (${hour} in the first), ${mem10} things held, then ${mem2}: ${J.check('E1')}`);
}

// ------------------------------------------------------------------ B5: choices
function choice() {
  const sim = makeSim(), p = sim.player, net = sim.net;
  placeAtGate(sim, { stop: seed % 7 });
  run(sim, 100, () => !!net.ride);
  const r = net.ride;
  check(!!r, at('no ride after the gatehouse'));
  const nextEdge = (e) => run(sim, 120, () => net.ride !== r || r.edge !== e), toDecide = (e, d) => run(sim, 120, () => r.edge !== e || r.s >= e.L - d);
  // at a way off: 1 is off, again takes it back, -1 is stay on
  toNode(sim, 'off');
  let e = r.edge, node = e.end;
  r.pick(1);
  check(r.choice === 'off', at(`pick 1 at an off gives ${r.choice}`));
  r.pick(1);
  check(r.choice === null, at(`pick 1 again gives ${r.choice}`));
  r.pick(1);
  r.pick(-1);
  check(r.choice === null, at(`pick -1 at an off leaves ${r.choice}`));
  let ind = 0;
  run(sim, 120, () => r.edge !== e, NO, () => { ind = Math.max(ind, Math.abs(p.ind)); });
  check(ind === 0 && r.edge === node.arms.on, at(`with no choice: indicator ${ind}, arm ${r.edge.arm}`));
  // too late
  toNode(sim, 'off');
  e = r.edge;
  node = e.end;
  toDecide(e, 450);
  check(r.pick(1) === false && r.choice === null, at(`a pick at 450 m changed the choice to ${r.choice}`));
  nextEdge(e);
  check(r.edge === node.arms.on, at(`a pick too late took ${r.edge.arm}`));
  // the split: to either side, and taken back
  for (const [dir, twice] of [[-1, false], [1, false], [-1, true], [1, true]]) {
    toNode(sim, 'split');
    e = r.edge;
    node = e.end;
    const side = dir < 0 ? 'left' : 'right';
    r.pick(dir);
    check(r.choice === side, at(`pick ${dir} at a split gives ${r.choice}`));
    if (twice) {
      r.pick(dir);
      check(r.choice === null, at(`pick ${dir} again gives ${r.choice}`));
    }
    const want = twice ? node.main : side, blink = want === node.main ? 0 : dir;
    check(p.ind === 0, at(`the indicator is ${p.ind} before the choice is fixed`));
    toDecide(e, 470);
    check(p.ind === blink, at(`${side}${twice ? ', taken back' : ''}: indicator ${p.ind} once it is fixed, not ${blink}`));
    nextEdge(e);
    check(r.edge === node.arms[want], at(`${side}${twice ? ', taken back' : ''}: it took ${r.edge.arm}`));
    run(sim, 60, () => r.s > noseS(node) + 4);
    check(p.ind === 0, at(`the indicator is still ${p.ind} past the nose`));
  }
  console.log('off, on, left, right, taken back and too late');
}

// ------------------------------------------------------------------ B6: you get it back
function back() {
  // (a) with input at the count: yours at the gatehouse
  const sim = makeSim();
  const p = sim.player, net = sim.net;
  const arm = placeAtGate(sim, { stop: seed % 7 });
  run(sim, 100, (s) => !!s.net.ride, NO);
  toOff(sim);
  net.ride.pick(1);
  const ctlIn = (s) => (s.net.ride && s.net.ride.edge.kind === 'off' && s.net.ride.toGate() < 3.2 ? { steer: 0.1, throttle: 0.05, brake: 0, analog: false } : NO);
  run(sim, 400, (s) => !s.net.ride, ctlIn);
  check(net.auto === null, at(`B6: with input at the count the system still holds the wheel: auto ${net.auto ? 'on' : 'null'}`));
  check(net.ride === null && net.at && net.at.gateFrom, at('B6: not on the N-road from the gatehouse'));
  const lat0 = p.lat;
  run(sim, 2, null, { steer: 0.6, throttle: 0.2, brake: 0, analog: false });
  check(Math.abs(p.lat - lat0) > 0.8, at(`B6: with the wheel, 2 s of steering moved lat ${(p.lat - lat0).toFixed(2)} m`));
  check(net.auto === null, at('B6: the system took the wheel back'));
  // (b) without input: parked in the bay, 0 touches in 5 minutes, one tap makes it yours
  const sim2 = makeSim();
  const q = sim2.player, net2 = sim2.net;
  const arm2 = placeAtGate(sim2, { stop: (seed + 3) % 7 });
  let touches = 0;
  const emit = q.emit.bind(q);
  q.emit = (type, d) => {
    if (type === 'crash' || type === 'scrape') touches++;
    return emit(type, d);
  };
  run(sim2, 100, (s) => !!s.net.ride, NO);
  toOff(sim2);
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
  check(moved <= 0.5 && maxV <= 0.1, at(`B6: in the bay 5 minutes it moved ${moved.toFixed(2)} m, up to ${maxV.toFixed(3)} m/s`));
  check(touches === 0, at(`B6: ${touches} touches in the bay`));
  check(net2.auto !== null, at('B6: the bay let go by itself'));
  stepSim(sim2, 1 / 60, { steer: 0, throttle: 0.3, brake: 0, analog: false });
  check(net2.auto === null, at('B6: a throttle tap did not take the wheel'));
  run(sim2, 4, null, { steer: 0, throttle: 0.4, brake: 0, analog: false });
  check(q.v > 1.5 && q.s > s0 + 3, at(`B6: after the tap v ${q.v.toFixed(1)} m/s, s ${q.s.toFixed(1)}`));
  q.emit = emit;
  console.log('taken at the count, and parked for five minutes');
}

// ------------------------------------------------------------------ E5, B8: with the bot
/** Count what you touch. */
function touching(p) {
  const got = { n: 0 }, emit = p.emit.bind(p);
  p.emit = (type, d) => {
    if (type === 'crash' || type === 'scrape') {
      got.n++;
      const { at: E } = p.net || {};
      console.log(`touch: ${type} on ${E ? E.mapped.link.id : 'the motorway'} at ${p.s.toFixed(0)}, lat ${p.lat.toFixed(1)}, ${(p.v * 3.6).toFixed(0)} km/h, ${JSON.stringify(d)}`);
    }
    return emit(type, d);
  };
  return got;
}
function stop() {
  const id = seed - 1, sim = makeSim(), p = sim.player, net = sim.net, touches = touching(p), map = net.highLand();
  placeAtGate(sim, { stop: id });
  const bot = new BotDriver('forens', { seed, route: 'nroad', rides: 'off' });
  let next = null, onto = null, down = 0, over = null;
  advanceDrive(sim, {
    bot, perception: new Perception(), until: 1700, stop: () => over && down > 150,
    onStep: (s, dt) => {
      const r = net.ride;
      if (r && r.edge.kind === 'off' && next == null) next = r.edge.gate.id;
      if (!r && next != null && !onto) onto = net.at;
      if (onto) down += dt;
      if (onto && !over && net.at && net.at !== onto) over = net.at;
    },
  });
  check(next != null, at(`on at stop ${id}, never off`));
  check(!!onto && onto === map.gateEdge(next), at(`off at stop ${next}, onto ${onto && onto.mapped.link.id}`));
  check(!!over && over.mapped && [over.mapped.link.a, over.mapped.link.b].includes(MAP.gates[next ?? 0].hub), at(`not on past the hub of stop ${next}`));
  check(touches.n === 0, at(`${touches.n} touches`));
  console.log(`on at stop ${id}, off at ${next}, down its N-road and on to link ${over && over.mapped.link.id}: ${touches.n} touches`);
}
function onoff() {
  const sim = makeSim(), net = sim.net, touches = touching(sim.player);
  placeAtGate(sim, { stop: (seed * 3) % 7 });
  advanceDrive(sim, { bot: new BotDriver('forens', { seed, route: 'nroad', rides: 'off' }), perception: new Perception(), until: 1200 });
  check(touches.n === 0, at(`B8: ${touches.n} collisions with the bot on and off the track`));
  console.log(`20 minutes, ${net.rides} rides, ${touches.n} collisions`);
}

// ================================================================== D: the chains (F-89 build D)
function chains() {
  const sim = makeSim();
  const p = sim.player, net = sim.net;
  placeAtGate(sim, { stop: seed % 7 });
  const dt = 1 / 60;
  let started = false;
  for (let i = 0; i < 60 * 60 && !started; i++) {
    stepSim(sim, dt, NO);
    started = !!net.ride;
  }
  check(started, at('D: no ride after the gatehouse'));
  if (!started) return;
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
  let mem10 = 0, mem60 = 0, gone = false, k0slow = 0, minK0 = Infinity, got200 = false;
  let prevSet = new Set();
  // D5: B4's count (what the ride and the track hold; the cars are capped at 14, checked below)
  const mem = () => held(net);
  let maxCars = 0;
  for (let i = 0; i < N; i++) {
    stepSim(sim, dt, NO);
    if (!net.ride || net.ride !== ride || ride.done) {
      gone = true;
      break;
    }
    onFrames++;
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
    if (r.edge.k > 0 || (r.edge.joins[0] && r.s > r.edge.joins[0].s)) {
      if (p.v < minK0) minK0 = p.v;
      if (p.v >= GW.v - B4_SLOW) got200 = true;
      if (p.v < GW.v * B4_FLOOR) k0slow++;
    }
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
  // (over the hour: the map's stops lie minutes apart, so ten minutes can pass without one)
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  check(sum(joins) >= 15 && sum(leaves) >= 15, at(`D4: in the hour ${sum(joins)} joined and ${sum(leaves)} left your chain`));
  // D5
  check(got200 && k0slow === 0, at(`D5: 200 km/h at the end of the ramp ${got200}, ${k0slow} frames under 94% of it (lowest ${(minK0 * 3.6).toFixed(2)} km/h)`));
  check(mem60 <= Math.max(8, mem10 * 1.1 + 0.5), at(`D5: memory ${mem10} at 10 min, ${mem60} at 60 min`));
  check(maxCars <= 14, at(`D5: ${maxCars} cars were on the track at once`));
  // D6: the renderer's draw calls are measured in `guideshots` (D6: with the chain cars and without
  // them); here the most the chain drawing can touch: the four far bodies, each into the main set
  // and the mirror set
  const calls = CHAIN_BODIES.length * 2;
  check(calls <= 20, at(`D6: the chains can touch ${calls} batch sets (at most 20)`));
  console.log(`min gap ${minGap.toFixed(2)} m (nose ${minNose.toFixed(2)} m), max a ${maxA.toFixed(2)} m/s², yours over 1.0 at speed ${(highShare * 100).toFixed(2)}%, in a chain ${(share * 100).toFixed(1)}%, joins ${joins.join('/')} leaves ${leaves.join('/')}, lowest ${(minK0 * 3.6).toFixed(2)} km/h, memory ${mem10} -> ${mem60} (cars <= ${maxCars}), ${calls} draw calls`);
}

const log = console.log;
console.log = (...a) => log(a[0] === 'FAIL' ? '' : `${part} ${seed}:`, ...a);
({ track, jump, start, long, choice, back, stop, onoff, chains })[part]();
console.log = log;
console.log(`${bad ? 'FAIL' : 'ok'} ${part} ${seed}: ${n} checks, ${bad} failed`);
process.exit(bad ? 1 : 0);
