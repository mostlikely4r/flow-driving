// F-48, the high land, build B: cars that feel a slope, without a browser and without the map: the tool gives a
// road a made-up height. The table is in docs/specs/F-48-high-land.md.
//  B1 a road that is level all the way gives, to the last digit, what a road without heights gives
//  B2 your car: it climbs, rolls faster downhill, holds itself standing still, and the cruise keeps its speed
//  B3 traffic: 20 minutes over a hill of 150 m, 3 seeds, 7 and 12 cars a minute each way
//  B4 the bot: over hills on every N-road, 10 minutes, 3 seeds
// Usage: npm run slopetest [-- --only=B3]
import { spawn } from 'node:child_process';
import { CONFIG } from '../src/config.js';
import { Road } from '../src/road.js';
import { Player } from '../src/player.js';
import { Traffic, gapBetween } from '../src/traffic.js';
import { climbAcc } from '../src/slope.js';
import { NCLASS_FAR } from '../src/nroad.js';
import { laneLat } from '../src/layout.js';
import { createSim, advanceDrive, placeOnNroad } from '../src/session.js';
import { Perception } from '../src/perception.js';
import { BotDriver } from '../src/botDriver.js';
import { Ring, bodyBoxes } from '../src/roundabout.js';
import { KMH, mulberry32 } from '../src/util.js';
import { touch } from './lib/boxes.js';

const arg = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1];
const only = arg('only'), seedArg = arg('seed');
let failed = 0;
const rule = (name, ok, text) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${text}`); };
const DT = 1 / 60, IDLE = { steer: 0, throttle: 0, brake: 0, analog: false };

/** A hill as the map's roads have them: level, up at `max`, over a top of radius R, down again, level. From s = a to b. */
function hill(a, b, max, R = 1500) {
  const bend = max * R, half = (b - a) / 2; // (metres from level to the full slope)
  const up = (u) => (u <= 0 || u >= half ? 0 : max * Math.min(1, u / bend, (half - u) / bend));
  const grade = (s) => (s < a || s > b ? 0 : s < a + half ? up(s - a) : -up(b - s));
  const h = [0];
  for (let s = a + 1; s <= b; s++) h.push(h[h.length - 1] + grade(s - 0.5));
  const y = (s) => { const u = Math.min(Math.max(s - a, 0), h.length - 1.001), i = Math.floor(u); return h[i] + (h[i + 1] - h[i]) * (u - i); };
  return { grade, y, top: Math.max(...h) };
}

// ------------------------------------------------------------------ your car
function car(grade, kmh) {
  const road = new Road(CONFIG.seed);
  if (grade != null) road.gradeAt = typeof grade === 'function' ? grade : () => grade;
  const p = new Player(road);
  p.update(0.001, IDLE, { vehicles: [], lanes: [] });
  p.placeInLane(0, kmh);
  p.cc.on = false;
  return p;
}
const drive = (p, t, ctl = {}, see = null) => { for (let i = 0; i < t / DT; i++) { p.update(DT, { ...IDLE, ...ctl }, { vehicles: [], lanes: [] }); if (see) see(p, i * DT); } return p.v / KMH; };

function yours() {
  let low = Infinity;
  const up = drive(car(0.08, 80), 20, { throttle: 1 }, (p) => (low = Math.min(low, p.v / KMH)));
  rule('B2 full throttle up 8% from 80', low >= 79.9 && up > 80, `never under ${low.toFixed(1)}, ${up.toFixed(0)} after 20 s (${drive(car(null, 80), 20, { throttle: 1 }).toFixed(0)} on the level)`);
  const down = drive(car(-0.06, 80), 20), level = drive(car(null, 80), 20);
  rule('B2 hands off down 6% from 80', down > 81, `${down.toFixed(0)} after 20 s (${level.toFixed(0)} on the level)`);
  for (const g of [0.12, -0.12, 0.15, -0.15]) {
    const p = car(g, 0), s = p.s;
    const v = drive(p, 10);
    rule(`B2 standing on ${g * 100}%`, v === 0 && Math.abs(p.s - s) < 0.01, `${v.toFixed(2)} km/h after 10 s`);
  }
  const stop = car(-0.08, 50);
  drive(stop, 6, { brake: 0.6 });
  const s = stop.s;
  drive(stop, 10);
  rule('B2 braked to a stop on -8%, pedal up', stop.v === 0 && Math.abs(stop.s - s) < 0.01, `it stays (${(stop.s - s).toFixed(2)} m)`);
  rule('B2 pulling away', drive(car(0.12, 0), 5, { throttle: 0.6 }) > 15 && drive(car(-0.12, 0), 5, { throttle: 0.1 }) > 15, 'up and down 12%');
  rule('B2 too steep to hold', drive(car(-0.2, 0), 3) > 5, 'it rolls down 20%');
  const back = car(0.1, 0);
  back.reversing = true;
  drive(back, 5, { reverse: true });
  rule('B2 in reverse on 10%', back.v === 0, 'it holds there too');
  const H = hill(1000, 6000, 0.065);
  for (const kmh of [80, 100]) {
    let p0 = Infinity; // (level until it is there)
    const p = car((q) => (p0 < Infinity ? H.grade(q - p0) : 0), kmh);
    p0 = p.s;
    p.cc.set = kmh;
    p.cc.on = true;
    let lo = Infinity, hi = 0, pitch = 0, jerk = 0, was = null;
    drive(p, 5400 / (kmh * KMH), {}, (q, t) => {
      if (t < 15) return;
      lo = Math.min(lo, q.v / KMH); hi = Math.max(hi, q.v / KMH);
      pitch = Math.max(pitch, Math.abs(q.body.pitch + Math.atan(q.grade)));
      if (was != null) jerk = Math.max(jerk, Math.abs(q.acc - was) / DT);
      was = q.acc;
    });
    rule(`B2 cruise at ${kmh} over ${H.top.toFixed(0)} m, 6.5%`, lo > kmh - 2 && hi < kmh + 2 && pitch < 0.0175, `${lo.toFixed(1)} to ${hi.toFixed(1)}; the body leans with the road within ${(pitch * 57.3).toFixed(1)} degrees (1); at most ${jerk.toFixed(1)} m/s3`);
  }
}

// ------------------------------------------------------------------ traffic
const LEN = 7000;
function flow({ seed, perMin, dir, H, min = 20, level = false }) {
  const rng = mulberry32(seed * 31 + dir);
  const C = NCLASS_FAR['N-80'];
  const tr = new Traffic({ dir, lanes: 1, density: 5, ahead: 1200, behind: 700, limitKmh: C.limit, seed: seed * 17 + dir, onAdd() {}, onRemove() {} });
  tr.single = tr.managed = true;
  tr.latShift = C.off - laneLat(0, 1);
  if (H || level) tr.road = { gradeAt: H ? H.grade : () => 0 };
  tr.control = (v) => (v.v > (C.limit + 12) * KMH ? -0.6 : Infinity); // (as LiveEdge has it)
  const M = { hits: 0, still: 0, n: 0, slow: 0, free: new Set(), lorry: Infinity, bins: [], sum: 0, tight: Infinity, room: [0, 0] };
  tr.buildLanes(null);
  let due = 0, step = 0;
  for (let t = 0; t < min * 60; t += DT) {
    if (t >= due) {
      const [type, variant] = tr.randomTypeVariant(CONFIG.nroadTruckShare);
      if (tr.insertAt(dir > 0 ? 5 : LEN - 5, 0, type, variant)) { M.n++; due = t - Math.log(1 - rng()) * (60 / perMin); }
    }
    tr.step(DT, 0, null);
    for (let i = tr.vehicles.length - 1; i >= 0; i--) if (dir * tr.vehicles[i].u < 0 || dir * tr.vehicles[i].u > LEN) tr.vehicles.splice(i, 1);
    if (++step % 6) continue; // (looked at ten times a second)
    const list = [...tr.vehicles].sort((a, b) => b.u - a.u);
    list.forEach((v, i) => {
      const lead = list[i - 1], g = lead ? gapBetween(lead, v) : Infinity, s = dir * v.u, d = dir > 0 ? s : LEN - s;
      if (g <= 0) M.hits++;
      M.tight = Math.min(M.tight, g);
      if (v.v < 5) M.still++;
      M.sum = (M.sum * 31 + v.u) % 1e9;
      const k = Math.floor(d / 250), b = (M.bins[k] ||= { v: 0, n: 0 });
      if (v.type !== 'truck') { b.v += v.v; b.n++; }
      if (d > 650 && d < 750) v.was = g > 150 ? v.v : null; // (its speed on the level, the road before it free)
      if (d < 750 || d > 6300) return;
      if (v.type === 'truck') M.lorry = Math.min(M.lorry, v.v / KMH);
      // a car with a free road all the way: what the hill does to its speed
      else if (g <= 150) v.was = null;
      else if (v.was) { M.free.add(v.id); M.slow = Math.max(M.slow, Math.abs(v.was - v.v) / KMH); }
    });
  }
  return M;
}

function traffic(seed) {
  const H = hill(800, 800 + 2 * (150 / 0.065 + 0.065 * 1500), 0.065), S = hill(1300, 1300 + 2 * (150 / 0.08 + 0.08 * 1500), 0.08);
  const perMin = Number(arg('flow')), plain = [1, -1].map((dir) => flow({ seed, perMin, dir, H: null }));
  const flat = Math.max(...plain.map((r) => r.slow)), crawl = Math.min(...plain.map((r) => r.lorry));
  for (const [h, name] of [[H, '6.5%'], [S, '8%']]) {
    const runs = [1, -1].map((dir) => flow({ seed, perMin, dir, H: h }));
    // by place: the cars' mean speed there beside the same road without the hill
    let gap = 0;
    const mean = (rs, k) => { const b = rs.map((r) => r.bins[k]).filter(Boolean), n = b.reduce((w, q) => w + q.n, 0); return b.reduce((w, q) => w + q.v, 0) / n / KMH; };
    for (let k = 3; k < 25; k++) for (const i of [0, 1]) gap = Math.max(gap, Math.abs(mean([runs[i]], k) - mean([plain[i]], k)));
    const slow = Math.max(...runs.map((r) => r.slow)), lorry = Math.min(...runs.map((r) => r.lorry));
    const hits = runs.reduce((w, r) => w + r.hits, 0), still = runs.reduce((w, r) => w + r.still, 0), n = runs.reduce((w, r) => w + r.n, 0);
    const ok = !hits && !still && slow <= 6 && (name === '8%' || gap <= 6); // (up 8% a lorry slows down, and so does who is behind it)
    rule(`B3 seed ${seed}, ${perMin} a minute, ${h.top.toFixed(0)} m at ${name}`, ok, `${n} cars; ${hits} collisions, ${still} standing, nearest ${Math.min(...runs.map((r) => r.tight)).toFixed(1)} m; ${runs.reduce((w, r) => w + r.free.size, 0)} free cars at most ${slow.toFixed(1)} km/h off their speed before it (6; ${flat.toFixed(1)} with no hill), all cars at any place ${gap.toFixed(1)} off the level road's; the slowest lorry ${lorry.toFixed(0)} (${crawl.toFixed(0)} on the level)`);
  }
}

function sameAsLevel() {
  const a = flow({ seed: 1, perMin: 12, dir: -1, H: null, min: 5 }), b = flow({ seed: 1, perMin: 12, dir: -1, H: null, min: 5, level: true });
  rule('B1 traffic on a level road', a.sum === b.sum, 'the same to the last digit');
  const run = (g) => { const p = car(g, 60); p.cc.set = 90; p.cc.on = true; drive(p, 20); p.cc.on = false; drive(p, 8, { brake: 0.4, steer: 0.05 }); return [p.x, p.z, p.v, p.yaw, p.body.pitch].join(); };
  rule('B1 your car on a level road', run(null) === run(0), 'the same to the last digit');
  const v = climbAcc('truck', 90 * KMH, 0.065);
  rule('B3 a lorry up 6.5%', Math.abs(v) < 0.02, `at 90 km/h its engine has ${v.toFixed(3)} m/s2 left`);
}

/** Lorries take no pass while a ring has another way out; the others do. */
function passes() {
  const ring = (arms) => new Ring({ x: 0, z: 0, rng: mulberry32(4), arms: arms.map((pass, i) => ({ key: `a${i}`, h: (i * Math.PI * 2) / arms.length, off: 1.75, inn: true, out: true, w: 1, pass })) });
  const n = (r, type) => Array.from({ length: 300 }, () => r.rollExit('a0', { type })).filter((k) => k === 'a1').length;
  const three = ring([false, true, false]), only = ring([false, true]);
  // sent on past the full arm a2: the pass a3 is next, a lorry goes on to a1
  const four = ring([false, false, false, true]), sent = (type) => { const c = { type, entry: four.arms.a0 }, d = four.arcTo(four.arms.a0, four.arms.a2); four.setExit(c, 'a2'); four.setExit(c, null, d + 1); return c.exit.key; };
  const on = [sent('truck'), sent('car')], passTo = four.arms.a3;
  rule('B3 a lorry sent on past a full arm', !four.arms[on[0]].pass && on[1] === passTo.key, `a lorry to ${on[0]}, a car to ${on[1]} (the pass is ${passTo.key})`);
  rule('B3 lorries and passes', n(three, 'truck') === 0 && n(three, 'car') > 100 && n(only, 'truck') === 300, `of 300 lorries ${n(three, 'truck')} onto a pass, of 300 cars ${n(three, 'car')}; with no other way out they go`);
}

// ------------------------------------------------------------------ the bot
function bot(seed) {
  CONFIG.nroadDensity = 6;
  const sim = createSim({ seed, timeOfDay: 'day', scenario: null, nroads: true, rng: mulberry32(seed + 3) }), { player: p, net } = sim;
  const hills = new Map();
  /** A hill on every road: level near its ends, 6 to 8% as long as it is long enough. */
  const raise = (e) => {
    if (hills.has(e)) return;
    const a = 380, b = e.L - 380, H = b - a > 900 ? hill(a, b, 0.06 + 0.005 * (e.seed % 5)) : null, y = e.roadY.bind(e);
    hills.set(e, H);
    if (!H) return;
    e.line.gradeAt = H.grade;
    e.roadY = (s) => y(s) + H.y(s);
  };
  const live = net.liveEdge.bind(net);
  net.liveEdge = (e) => { raise(e); return live(e); };
  placeOnNroad(sim, { s: 380, kmh: 60 });
  const M = { crash: 0, touch: 0, off: 0, over: 0, bend: 0, climb: 0, jump: 0, high: 0, t: 0, slow: 0, still: 0 };
  const emit = p.emit.bind(p);
  p.emit = (type, d) => { if (type === 'crash') M.crash++; return emit(type, d); };
  let n = 0, last = null;
  const driver = new BotDriver('forens', { seed, route: 'nroad' });
  // (it stays on the N-roads)
  driver.armWeight = (a) => (a.sign && (a.sign.motorway || a.sign.over) ? 0 : 1);
  advanceDrive(sim, {
    bot: driver, perception: new Perception(), until: 600,
    onStep: (sm, dt) => {
      const E = net.at, H = E && hills.get(E);
      if (last && last.E === E && E && !p.drive.ring) {
        M.jump = Math.max(M.jump, Math.abs(p.y - last.y) - Math.abs(p.v * dt * 0.09));
        M.climb += Math.max(0, p.y - last.y);
      }
      last = { E, y: p.y };
      if (H) {
        const g = H.grade(p.s);
        M.high = Math.max(M.high, H.y(p.s));
        if (Math.abs(g) > 0.03) {
          M.t += dt;
          M.over = Math.max(M.over, p.v / KMH - E.C.limit);
          if (p.leaderGap > 120 && !E.bends.length && p.v / KMH < E.C.limit - 6) M.slow += dt;
          const b = E.bendAt(p.s);
          if (b) M.bend = Math.max(M.bend, p.v / KMH - b.kmh);
        }
        if (p.surface !== 'asphalt') M.off += dt;
      }
      if (++n % 6 === 0) {
        const mine = { x: p.x, z: p.z, yaw: p.yaw, len: p.len, width: p.width }, boxes = [];
        net.eachCar((c, poseAt) => { const q = poseAt(0); if (Math.hypot(q.x - p.x, q.z - p.z) < 30 && c.type !== 'bike') bodyBoxes(c, poseAt, boxes); });
        if (boxes.some((o) => touch(mine, o))) M.touch++;
      }
    },
  });
  rule(`B4 the bot, seed ${seed}`, !M.crash && !M.touch && M.off < 0.5 && M.t > 60 && M.over < 8 && M.bend < 8 && M.jump < 0.02, `${M.touch} touches, ${M.crash} crashes, ${M.off.toFixed(1)} s off the asphalt; ${M.climb.toFixed(0)} m climbed, up to ${M.high.toFixed(0)} m, ${(M.t / 60).toFixed(1)} min on a slope; at most ${M.over.toFixed(1)} km/h over the limit there and ${M.bend.toFixed(1)} over a bend's; ${M.slow.toFixed(0)} s slow with a free road; no jump over ${(Math.max(0, M.jump) * 100).toFixed(1)} cm`);
}

if (seedArg) {
  if (only === 'B3') traffic(Number(seedArg));
  else bot(Number(seedArg));
} else {
  if (!only || only === 'B1') sameAsLevel();
  if (!only || only === 'B3') passes();
  if (!only || only === 'B2') yours();
  // the long ones in processes of their own
  const jobs = [['B3', 7], ['B3', 12], ['B4', 6]].filter(([k]) => !only || only === k).flatMap(([k, f]) => [1, 2, 3].map((s) => [k, s, f]));
  const outs = await Promise.all(jobs.map(([k, s, f]) => new Promise((res) => {
    let out = '';
    const c = spawn(process.execPath, [process.argv[1], `--only=${k}`, `--seed=${s}`, `--flow=${f}`], { stdio: ['ignore', 'pipe', 'inherit'] });
    c.stdout.on('data', (d) => (out += d));
    c.on('close', (code) => { if (code) failed++; res(out); });
  })));
  process.stdout.write(outs.join(''));
  console.log(failed ? `\nFAIL: ${failed}` : '\nPASS: cars feel the slope');
}
process.exitCode = failed ? 1 : 0;
