// F-53: where cars sit across their lane. Drift, the lean before a move, looking past, bends (src/wander.js).
//
//   npm run lateral                 all checks; exits 1 on a failure
//   npm run lateral -- hash         only the hash of the traffic itself (u, v, lane, state): src/wander.js may never change it
//   npm run lateral -- expect=<hex> all checks, and the hash must be this one
//   npm run lateral -- min=3        shorter runs
//
// The runs do not depend on each other, so they go to a few worker threads.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { cpus } from 'node:os';
import { Traffic, gapBetween } from '../src/traffic.js';
import { CONFIG } from '../src/config.js';
import { laneLat } from '../src/layout.js';
import { KMH } from '../src/util.js';
import { SCENARIOS, applyScenario } from '../src/scenarios.js';

const DT = 1 / 60;
CONFIG.lanes = 3;

const mkPlayer = (lane = 1) => ({ isPlayer: true, u: 0, len: 4.8, width: 1.83, v: 100 * KMH, v0: 100 * KMH, T: 1.2, s0: 2, a: 1.5, b: 2, lanesOcc: [lane], lane, signalLane: -1 });
const mk = (o) => new Traffic({ dir: 1, ahead: 1500, behind: 900, limitKmh: 100, ...o });
const HIST = 200, CM = 0.01; // the offsets go in 1 cm bins

// ------------------------------------------------------------------ the runs
const JOBS = {
  /** The traffic itself: every car's u, v, lane and state, every second. */
  hash({ density, seed }) {
    const f = new Float64Array(1), b = new Uint32Array(f.buffer);
    let h = 0x811c9dc5;
    const eat = (x) => {
      f[0] = x;
      h = Math.imul(h ^ b[0], 0x01000193) >>> 0;
      h = Math.imul(h ^ b[1], 0x01000193) >>> 0;
      h = (h ^ (h >>> 15)) >>> 0;
    };
    const STATES = ['none', 'signal', 'move'];
    const tr = mk({ density, seed }), p = mkPlayer();
    tr.initialFill(0, p);
    for (let i = 1; i <= 4 * 60 * 60; i++) {
      p.u += p.v * DT;
      tr.step(DT, p.u, p);
      if (i % 60 === 0) for (const v of tr.vehicles) for (const x of [v.u, v.v, v.lane, STATES.indexOf(v.state)]) eat(x);
    }
    return h;
  },

  /** Free traffic on three lanes: the offsets, the jumps, the steadiness of a wish, the looks. */
  free({ density, seed, min }) {
    const tr = mk({ density, seed }), p = mkPlayer(), seen = new Map();
    const r = { hist: new Array(HIST).fill(0), over: 0, margin: 9, jump: 0, unsteady: 0, wishes: 0, looks: 0, lookOut: 0, beside: 0, min, density };
    tr.initialFill(0, p);
    for (let i = 0; i < min * 3600; i++) {
      p.u += p.v * DT;
      tr.step(DT, p.u, p);
      const left = i % 6 === 0;
      for (const v of tr.vehicles) {
        let m = seen.get(v.id);
        if (!m) seen.set(v.id, (m = { rate: null, lane: v.lane, wish: 0, look: false }));
        const still = v.state !== 'move' && m.lane === v.lane;
        if (still && m.rate != null) r.jump = Math.max(r.jump, Math.abs(v.latRate - m.rate));
        m.rate = still ? v.latRate : null;
        m.lane = v.lane;
        if (v.state === 'move') {
          m.wish = 0;
          continue;
        }
        const off = v.latLocal - laneLat(v.lane, 3), room = CONFIG.laneWidth / 2 - v.width / 2 - Math.abs(off);
        r.margin = Math.min(r.margin, room);
        if (room < 0) r.over++;
        if (left) r.hist[Math.min(HIST - 1, Math.floor(Math.abs(off) / CM))]++;
        const wants = v.state === 'signal' || (v.intent >= 0 && v.intent !== v.lane);
        m.wish = wants && v.v > 30 * KMH ? m.wish + DT : 0;
        if (m.wish >= 2 && m.wish < 2 + DT) {
          r.wishes++;
          if (Math.abs(v.sw.x) > 0.03) r.unsteady++;
        }
        const look = !!v.sw && v.sw.look > 0;
        if (look && !m.look) r.looks++;
        m.look = look;
        // well out to the left, with a body beside it there
        if (look && off < -0.45) {
          r.lookOut++;
          for (const o of [...(tr.lanes[v.lane + 1] || [])]) if (o !== v && gapBetween(o, v) < 0 && gapBetween(v, o) < 0) r.beside++;
        }
      }
    }
    return r;
  },

  /** Everybody stands still for a minute. */
  standing({ seed }) {
    const tr = mk({ density: 25, seed }), p = mkPlayer();
    tr.initialFill(0, p);
    for (let i = 0; i < 1200; i++) {
      p.u += p.v * DT;
      tr.step(DT, p.u, p);
    }
    p.v = 0;
    tr.control = () => -6;
    for (let i = 0; i < 1200; i++) tr.step(DT, p.u, p);
    const at = new Map(tr.vehicles.map((v) => [v, { lo: v.latLocal, hi: v.latLocal, moved: v.state === 'move' }]));
    for (let i = 0; i < 3600; i++) {
      tr.step(DT, p.u, p);
      for (const v of tr.vehicles) {
        const m = at.get(v);
        if (!m) continue;
        if (v.state === 'move') m.moved = true;
        m.lo = Math.min(m.lo, v.latLocal);
        m.hi = Math.max(m.hi, v.latLocal);
      }
    }
    const still = [...at.values()].filter((m) => !m.moved);
    return { n: still.length, max: Math.max(0, ...still.map((m) => m.hi - m.lo)) };
  },

  /** A road of a kilometre straight, a kilometre to the left, a kilometre to the right (as the road runs). */
  bends({ dir, seed, min }) {
    const tr = mk({ dir, density: 12, seed }), p = mkPlayer();
    const part = (s) => Math.floor(((s % 3000) + 3000) % 3000 / 1000);
    tr.bendAt = (s) => [0, 1 / 2500, -1 / 2500][part(s)];
    tr.initialFill(0, p);
    const sum = [0, 0, 0], n = [0, 0, 0];
    for (let i = 0; i < min * 3600; i++) {
      p.u += p.v * DT;
      tr.step(DT, dir * p.u, p);
      if (i % 10) continue;
      for (const v of tr.vehicles) {
        const s = dir * v.u, k = part(s), f = (((s % 1000) + 1000) % 1000) / 1000;
        if (v.state !== 'none' || v.intent >= 0 || f < 0.3 || f > 0.7) continue;
        sum[k] += v.latLocal - laneLat(v.lane, 3);
        n[k]++;
      }
    }
    // (as the driver sees it: going the other way the road's left bend is a right one)
    const [mid, l, rr] = sum.map((x, k) => x / n[k]);
    return { dir, mid, left: dir > 0 ? l : rr, right: dir > 0 ? rr : l };
  },

  /** `?scenario=drift`: the car behind the lorry looks past it, and the sloppy one is seen to wander. */
  scenario() {
    const tr = mk({ density: 0, seed: 1 }), p = mkPlayer(), r = { first: null, looks: 0, out: 0, sloppy: 0 };
    const cars = applyScenario(tr, SCENARIOS.drift, 0), who = (t) => cars.find((v) => v.tag === t);
    const looker = who('looker'), sloppy = who('sloppy');
    let was = 0;
    for (let i = 0; i < 60 * 60; i++) {
      p.u += p.v * DT;
      tr.step(DT, p.u, p);
      if (looker.sw.look && !was) {
        r.looks++;
        r.first ??= i * DT;
      }
      was = looker.sw.look;
      r.out = Math.max(r.out, laneLat(0, 3) - looker.latLocal);
      r.sloppy = Math.max(r.sloppy, Math.abs(sloppy.latLocal - laneLat(0, 3)));
    }
    return r;
  },

  /** One lane of an N-road: everybody stays in it. */
  nroad({ lane, narrow, limit, seed, min }) {
    const tr = mk({ lanes: 1, density: 12, seed, limitKmh: limit });
    tr.single = true;
    tr.laneW = lane;
    tr.narrow = narrow;
    tr.oncomingNear = () => false;
    tr.initialFill(900, null);
    const r = { lane, car: 9, heavy: 9, looks: 0 }, on = new Set();
    for (let i = 0; i < min * 3600; i++) {
      tr.step(DT, 900 + i * DT * limit * KMH * 0.9, null);
      for (const v of tr.vehicles) {
        // (a lorry on a 60 road keeps 17 cm to the right, away from the other lane: only its left side counts)
        const off = v.latLocal - laneLat(0, 1), room = (lane - v.width) / 2 - (narrow ? Math.max(0, -off) : Math.abs(off));
        const k = v.type === 'truck' ? 'heavy' : 'car';
        r[k] = Math.min(r[k], room);
        const look = v.sw.look > 0;
        if (look && !on.has(v)) r.looks++;
        if (look) on.add(v);
        else on.delete(v);
      }
    }
    return r;
  },
};

if (!isMainThread) {
  parentPort.on('message', ({ i, name, o }) => parentPort.postMessage({ i, out: JOBS[name](o) }));
} else await main();

/** Run [name, options] pairs on a few threads; the results in the same order. */
function runAll(jobs) {
  const n = Math.min(jobs.length, Math.max(1, Math.min(6, cpus().length - 2)));
  const out = new Array(jobs.length);
  let next = 0, left = jobs.length;
  return new Promise((resolve, reject) => {
    for (let k = 0; k < n; k++) {
      const w = new Worker(new URL(import.meta.url), );
      const give = () => {
        if (next >= jobs.length) return void w.terminate();
        const i = next++;
        w.postMessage({ i, name: jobs[i][0], o: jobs[i][1] });
      };
      w.on('error', reject);
      w.on('message', (m) => {
        out[m.i] = m.out;
        if (--left === 0) resolve(out);
        give();
      });
      give();
    }
  });
}

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => (a.includes('=') ? a.split('=') : [a, true])));
  const min = +(args.min || 10);
  const jobs = [];
  if (!args.hash) {
    for (const density of [12, 4]) for (const seed of [1, 2, 3]) jobs.push(['free', { density, seed, min }]);
    for (const dir of [1, -1]) jobs.push(['bends', { dir, seed: 4, min: 5 }]);
    jobs.push(['nroad', { lane: 3.1, narrow: 0, limit: 80, seed: 5, min: 5 }], ['nroad', { lane: 2.75, narrow: 20000, limit: 60, seed: 6, min: 5 }]);
    jobs.push(['standing', { seed: 7 }], ['scenario', {}]);
  }
  if (args.hash || args.expect) for (const density of [16, 8]) for (let seed = 1; seed <= 5; seed++) jobs.push(['hash', { density, seed }]);
  const out = await runAll(jobs);
  const of = (name) => out.filter((_, i) => jobs[i][0] === name);
  const hash = of('hash').reduce((h, x) => (Math.imul(h ^ x, 0x01000193) ^ (x >>> 13)) >>> 0, 0x811c9dc5).toString(16).padStart(8, '0');
  if (args.hash) return console.log(hash);

  let bad = 0;
  const ok = (good, text) => {
    if (!good) bad++;
    console.log(`${good ? 'ok  ' : 'FAIL'}  ${text}`);
  };
  const cm = (x) => `${(x * 100).toFixed(1)} cm`;
  if (args.expect) ok(hash === args.expect, `the traffic is the same: hash ${hash}, expected ${args.expect}`);
  const free = of('free'), all = (k) => free.reduce((a, r) => a + r[k], 0);
  for (const density of [4, 12]) {
    const h = new Array(HIST).fill(0);
    for (const r of free) if (r.density === density) r.hist.forEach((x, i) => (h[i] += x));
    const n = h.reduce((a, b) => a + b, 0);
    const pct = (q) => {
      let c = 0;
      for (let i = 0; i < HIST; i++) if ((c += h[i]) >= q * n) return (i + 0.5) * CM;
      return HIST * CM;
    };
    const p50 = pct(0.5), p90 = pct(0.9);
    ok(p50 >= 0.08 && p50 <= 0.2 && p90 >= 0.25 && p90 <= 0.4, `offset at density ${density}: p50 ${cm(p50)} (8–20), p90 ${cm(p90)} (25–40), p99 ${cm(pct(0.99))}`);
  }
  ok(all('over') === 0, `over a line: ${all('over')} vehicle-steps; the closest a side came to one: ${cm(Math.min(...free.map((r) => r.margin)))}`);
  const jump = Math.max(...free.map((r) => r.jump));
  ok(jump <= 0.05, `largest jump in lateral speed in a frame: ${jump.toFixed(3)} m/s (0.05)`);
  const st = of('standing')[0];
  ok(st.n > 20 && st.max < 0.01, `standing still for a minute: ${st.n} cars, the most any moved sideways ${cm(st.max)} (1)`);
  ok(all('wishes') > 50 && all('unsteady') / all('wishes') < 0.01, `steady 2 s after wanting a lane: ${all('wishes') - all('unsteady')} of ${all('wishes')}`);
  ok(all('looks') > 0 && all('beside') === 0, `looks past: ${all('looks')} (${(all('looks') / all('min')).toFixed(1)} per minute over the whole road); beside another car: ${all('beside')} vehicle-steps`);
  for (const b of of('bends')) ok(b.left < b.mid - 0.01 && b.right > b.mid + 0.01, `bends, dir ${b.dir}: left ${cm(b.left)}, straight ${cm(b.mid)}, right ${cm(b.right)} (+ is right)`);
  for (const r of of('nroad')) ok(r.car > 0.04 && r.heavy > 0.04, `N-road lane ${r.lane} m: least room left, car ${cm(r.car)}, lorry ${cm(r.heavy)}; ${r.looks} looks past`);
  const sc = of('scenario')[0];
  ok(sc.first != null && sc.first < 15 && sc.out > 0.5 && sc.sloppy > 0.35, `scenario drift: the first look after ${(sc.first ?? NaN).toFixed(1)} s, ${sc.looks} in a minute, ${cm(sc.out)} out; the sloppy car up to ${cm(sc.sloppy)}`);
  console.log(bad ? `\n${bad} failed` : '\nPASS');
  process.exitCode = bad ? 1 : 0;
}
