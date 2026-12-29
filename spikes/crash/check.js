// F-70 crash test, headless: node spikes/crash/check.js   (about ten seconds, six cases at a time; --brief: only what fails)
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Body, World, Wall, H, KMH } from '../../src/crashBody.js';
import { Scene, CASES, RAIL_METAL, run } from './drivers.js';

const kmh = (v) => (v / KMH).toFixed(1);
const say = [];
const ok = (good, msg) => say.push([!!good, msg]);
const car = (o) => Object.assign(new Body({ len: 4.8, width: 1.84, m: o.m || 1450, wheels: o.wheels === false ? [] : [[0.78, 1.6, 362.5, true], [-0.78, 1.6, 362.5, true], [0.78, -1.6, 362.5], [-0.78, -1.6, 362.5]], metal: o.metal }), o.set);

const JOBS = {
  // bare hits, no tyres: speed times mass, turning, energy
  hits() {
    const kinds = [
      ['straight', { x: 0, vz: 27.8 }, { x: 0, z: 5.2, vz: 13.9 }],
      ['half off', { x: 0, vz: 27.8 }, { x: 0.92, z: 5.2, vz: 13.9 }],
      ['small overlap', { x: 0, vz: 27.8 }, { x: 1.7, z: 5.2, vz: 13.9 }],
      ['corner', { x: 0, vz: 27.8, yaw: 0.5 }, { x: 0.6, z: 5.6, vz: 5 }],
      ['into the flank', { x: 0, vz: 20 }, { x: 0.4, z: 3.8, yaw: Math.PI / 2 }],
      ['side swipe', { x: 0, vz: 27, vx: 3 }, { x: 2.1, z: 0.7, vz: 25 }],
      ['very hard', { x: 0, vz: 45 }, { x: 0.2, z: 5.2, vz: 0 }],
      ['heavy one ahead', { x: 0, vz: 27.8 }, { x: 0.3, z: 5.2, vz: 13.9 }, 12000],
    ];
    for (const [name, a0, b0, m] of kinds) {
      const W = new World({});
      const a = W.add(car({ wheels: false, set: a0 })), b = W.add(car({ wheels: false, m, metal: m && 'heavy', set: b0 }));
      a.trig(); b.trig();
      const sum = () => [a.m * a.vx + b.m * b.vx, a.m * a.vz + b.m * b.vz, a.I * a.w + b.I * b.w + a.m * (a.vx * a.z - a.vz * a.x) + b.m * (b.vx * b.z - b.vz * b.x)];
      const p0 = sum(), e0 = a.energy + b.energy;
      let eMax = e0, first = null, last = 0, deep = 0;
      for (let i = 0; i < 1.2 / H; i++) {
        W.step();
        eMax = Math.max(eMax, a.energy + b.energy);
        if (W.touching.length) { first ??= W.t; last = W.t; }
        deep = Math.max(deep, a.maxCrush(), b.maxCrush());
      }
      const p1 = sum(), size = Math.hypot(p0[0], p0[1]);
      const dp = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / size, dl = Math.abs(p1[2] - p0[2]) / (size * 2.4);
      ok(first != null && dp < 0.01 && dl < 0.01 && eMax <= e0 * 1.001, `${name}: mass times speed off by ${(dp * 100).toFixed(3)}%, turning ${(dl * 100).toFixed(3)}%, energy never above ${((eMax / e0) * 100).toFixed(1)}%, touching ${((last - first) * 1000).toFixed(0)} ms, ${(deep * 100).toFixed(0)} cm deep`);
      if (name === 'straight') ok(last - first > 0.06 && last - first < 0.16, `a hit lasts about a tenth of a second (${((last - first) * 1000).toFixed(0)} ms)`);
      if (name === 'straight') { const e = (b.vz - a.vz) / 13.9; ok(e >= 0 && e < 0.15, `hardly any bounce (${e.toFixed(2)})`); }
    }
  },
  slides() {
    for (const [wet, lo, hi] of [[false, 30, 40], [true, 45, 60]]) {
      for (const lock of [1, 0]) {
        const W = new World({ wet }), a = W.add(car({ set: { vz: 80 * KMH, yaw: Math.PI / 2, lock } }));
        a.trig();
        while (a.speed > 0.1 && W.t < 20) W.step();
        // (rolling wheels turn the car back into its slide, so only blocked ones must meet the plan's distance)
        ok(lock ? a.z > lo && a.z < hi : a.z > lo * 0.8, `sideways from 80, ${wet ? 'wet' : 'dry'}, wheels ${lock ? 'blocked' : 'rolling'}: stops in ${a.z.toFixed(1)} m${lock ? ` (${lo}-${hi})` : ''}`);
      }
    }
  },
  walls() {
    for (const [name, o] of [['barrier', {}], ['rail', RAIL_METAL]]) for (const deg of [5, 15, 45, 90]) {
      const w = new Wall({ x: 3, side: 1, name, ...o }), W = new World({ walls: [w] });
      const a = W.add(car({ set: { yaw: (deg * Math.PI) / 180, vx: 33 * Math.sin((deg * Math.PI) / 180), vz: 33 * Math.cos((deg * Math.PI) / 180) } }));
      a.trig();
      const e0 = a.energy;
      let past = -Infinity, e = e0, up = 0; // up: what comes back out of the springy metal, the bounce
      for (let i = 0; i < 2 / H; i++) { W.step(); past = Math.max(past, a.x - 3); e = Math.min(e, a.energy); up = Math.max(up, (a.energy - e) / e0); }
      let give = 0; for (const v of w.give.values()) give = Math.max(give, v);
      ok(past < 0 && up < 0.03 && a.energy < e0, `120 km/h into the ${name} at ${deg}°: its middle stays ${(-past).toFixed(2)} m clear, wall gives ${(give * 100).toFixed(0)} cm, car ${(a.maxCrush() * 100).toFixed(0)} cm, ${(up * 100).toFixed(1)}% of the energy bounces back`);
    }
  },
};

/** The deepest that two bent outlines are inside each other. */
function overlap(s) {
  const W = s.world, B = W.bodies;
  let deep = 0;
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
    const a = B[i], b = B[j];
    if (a.mate === b || Math.hypot(a.x - b.x, a.z - b.z) > 16) continue;
    let least = Infinity;
    for (const q of [a, b]) for (const [x, z] of [[q.c, -q.s], [q.s, q.c]]) {
      const g = Math.sign(x * (b.x - a.x) + z * (b.z - a.z)) || 1;
      least = Math.min(least, W.strips(a, b, x * g, z * g, 0, null));
    }
    deep = Math.max(deep, least);
  }
  return deep;
}

function oneCase(id, wet) {
  const name = `${id} ${CASES[id - 1].name}, ${wet ? 'wet' : 'dry'}`;
  let deep = 0, out = -Infinity, before = null, after = null;
  const passed = new Set(), SAME = 9 / H, place = (q) => [q.me.body.x, q.me.body.z, q.me.body.yaw];
  let mark = null;
  const s = run(id, { wet, secs: 30, each(q, i) {
    if (i === SAME - 1) mark = place(q);
    if (i % 4 === 0) deep = Math.max(deep, overlap(q));
    for (const b of q.world.bodies) out = Math.max(out, b.x + 0.3 + 0.2, -b.x - 16.17 + 0.2);
    if (q.crashAt == null) before = [q.me.body.along, q.struck?.body.along];
    else if (!after && q.t > q.crashAt + 0.03 && !q.world.touching.length) after = [q.me.body.along, q.struck?.body.along];
    if (q.restAt && q.wreck) for (const c of q.cars) if (c.state === 'drive' && c !== q.me && c.z0 > q.wreck.z1) passed.add(`${c.no}:${c.moved || 0}`);
  } });
  ok(s.crashAt != null, `${name}: it crashes, at ${s.crashAt?.toFixed(2)} s`);
  // (dents are kept every 10 cm of outline, so a corner can sit a little inside for a moment)
  ok(deep < 0.12, `${name}: nothing goes through a car (${(deep * 1000).toFixed(1)} mm)`);
  ok(out < 0, `${name}: nobody's middle comes near a wall (${(-out).toFixed(2)} m)`);
  const extra = s.world.log.filter((h) => h.a.car.role === 'traffic' || (h.b?.car && h.b.car.role === 'traffic'));
  ok(!extra.length, `${name}: the cars behind touch nothing${extra.length ? ` (${extra.map((h) => `${h.t.toFixed(1)} s`)})` : ''}`);
  if ([1, 2, 3].includes(id)) ok(s.ended && s.restAt, `${name}: a heavy one, and the drive ends (${kmh(s.me.body.worst)} km/h lost)`);
  if (id === 8) ok(!s.ended && s.me.state === 'drive' && s.struck.state === 'drive' && s.me.body.maxCrush() < 0.03, `${name}: nothing much (${kmh(s.me.body.worst)} km/h, ${(s.me.body.maxCrush() * 1000).toFixed(0)} mm)`);
  if (s.ended) ok(passed.size >= 2, `${name}: ${passed.size} cars found their way past`);
  if (id === 1) ok(Math.abs(after[0] / KMH - 73) < 5 && Math.abs(after[1] / KMH - 81) < 5, `${name}: ${kmh(before[0])} -> ${kmh(after[0])} and ${kmh(before[1])} -> ${kmh(after[1])} (today 73 and 81)`);
  // the same again, with the picture at other rates: the steps stay 1/240 s
  const ends = [60, 240, 47].map((fps) => {
    const q = new Scene(id, { wet });
    let left = 0, n = 0;
    while (n < SAME) for (left += 1 / fps; left >= H && n < SAME; left -= H, n++) q.step();
    return place(q);
  });
  ok(ends.every((e) => e.every((v, i) => v === mark[i])), `${name}: the same place every run, at 60, 47 and any other rate`);
}

const jobs = [...Object.keys(JOBS), ...CASES.flatMap((c) => [[c.id, false], [c.id, true]])];
if (isMainThread) {
  const t0 = Date.now(), results = [];
  let next = 0;
  const lane = async () => {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await new Promise((done) => {
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: i });
        w.on('message', done);
        w.on('error', (e) => done([[false, `${jobs[i]}: ${e.stack}`]]));
      });
    }
  };
  await Promise.all([0, 1, 2, 3, 4, 5].map(lane));
  const all = results.flat(), bad = all.filter(([g]) => !g), brief = process.argv.includes('--brief');
  for (const [good, msg] of all) if (!good || !brief) console.log(good ? '  ok ' : 'FAIL ', msg);
  console.log(`${all.length - bad.length} of ${all.length} passed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exitCode = bad.length ? 1 : 0;
} else {
  const j = jobs[workerData];
  if (typeof j === 'string') JOBS[j](); else oneCase(...j);
  parentPort.postMessage(say);
}
