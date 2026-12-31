// F-48 far skies, build C: the far land's hills (src/hills.js), without a browser. Per seed: 30 minutes on
// the guideway taking arms at random, 30 minutes on N-roads and tracks with the bot, and the motorway's far land.
//  C1 no hill moves in sight: what must still sink within 2,600 m (a road that folds back to you) does so
//     too slowly to see, under 0.1 degrees a second from where you are;
//  C2 nothing sinks or floats: every road, track, sight and landmark near you stands on level ground
//     (1 cm), as far out as its strip is drawn; no slope over 22%;
//  C3 a shift of the world changes nothing (it is in C1: the cells are followed on the land);
//  it is hills: how much of the land in sight is higher than 10 and 25 m, and the highest;
//  what is kept stays bounded; and what a frame of it costs.
// Usage: npm run hillstest -- [--seeds=1,2,3,4,5] [--min=15] [--legs=ride,ride2,nroad,nroad2,motorway] [--list]
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { performance } from 'node:perf_hooks';
import { CONFIG } from '../src/config.js';
import { Hills, HG } from '../src/hills.js';
import { createSim, placeAtGate, placeOnNroad, stepSim, advanceDrive } from '../src/session.js';
import { Perception } from '../src/perception.js';
import { BotDriver } from '../src/botDriver.js';
import { sightOf, SIZE } from '../src/rideSights.js';
import { relicsNear } from '../src/landmarks.js';
import { inFarLand, TUNNEL } from '../src/tunnel.js';
import { mulberry32 } from '../src/util.js';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `=${d}`).split('=')[1];
const SEEDS = arg('seeds', '1,2,3,4,5').split(',').map(Number);
const MIN = Number(arg('min', 15)), LEGS = arg('legs', 'ride,ride2,nroad,nroad2,motorway').split(',');
const LIST = process.argv.includes('--list');
if (SEEDS.length * LEGS.length > 1) {
  // each leg of each seed in a process of its own, as many at once as the PC has room for
  const jobs = LEGS.flatMap((leg) => SEEDS.map((s) => ({ s, leg })));
  let next = 0, failed = 0;
  const own = process.argv.slice(2).filter((a) => !/^--(seeds|legs)=/.test(a));
  const lane = async () => {
    while (next < jobs.length) {
      const { s, leg } = jobs[next++];
      await new Promise((res) => {
        const out = [];
        const c = spawn(process.execPath, [process.argv[1], ...own, `--seeds=${s}`, `--legs=${leg}`], { stdio: ['ignore', 'pipe', 'inherit'] });
        c.stdout.on('data', (d) => out.push(String(d)));
        c.on('close', (code) => {
          process.stdout.write(out.join(''));
          if (code) failed++;
          res();
        });
      });
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(10, availableParallelism() - 2)) }, lane));
  console.log(failed ? `FAIL: ${failed} of ${jobs.length} drives` : `ok: ${jobs.length} drives`);
  process.exit(failed ? 1 : 0);
}
const seed = SEEDS[0], N = HG.n, C = HG.cell, SEEN = 2600, DRAWN = 1700, SLOW = 0.1;
const NO = { steer: 0, throttle: 0, brake: 0, analog: false };
let bad = 0;

class Watch {
  constructor(name, sim) {
    Object.assign(this, { name, sim, hills: new Hills(seed), shift: { x: 0, z: 0 }, old: new Map(), sights: new WeakMap(), n: 0, moved: [new Map(), new Map()], fast: [0, 0], turn: 0, low: 0, lowMax: 0, lowAt: new Map(), steep: 0, tall: [], ms: [], things: 0, shifts: 0 });
  }

  /** After every sim step. */
  see() {
    const { sim, hills, shift } = this, p = sim.player;
    if (sim.shifted) {
      shift.x += sim.shifted.dx;
      shift.z += sim.shifted.dz;
      this.shifts++;
    }
    const v0 = hills.version, t0 = performance.now();
    hills.update(sim, shift);
    this.ms.push(performance.now() - t0);
    this.n++;
    if (hills.version !== v0) this.changed = true;
    if (this.changed && this.n % 30 === 0) this.compare(p.x - shift.x, p.z - shift.z);
    if (this.n % 120 === 0) this.level(p);
    if (this.n % 1200 === 0) this.shape(p.x - shift.x, p.z - shift.z);
    this.things = Math.max(this.things, hills.things.length);
  }

  /**
   * C1: the cells in sight against what each was when it came there (kept a little wider, so it is known as it
   * comes in), and how fast any of them goes: near you, and beyond 1,400 m (you drive on while it sinks).
   */
  compare(x, z) {
    const next = new Map(), r = Math.ceil(SEEN / C) + 3, ci = Math.round(x / C), cj = Math.round(z / C);
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      const d = Math.hypot(i * C - x, j * C - z);
      if (d > SEEN + 40) continue;
      const key = i * 1e6 + j, h = this.hills.cell(i, j), o = this.old.get(key) || { h, first: h };
      const step = Math.abs(h - o.h), by = Math.abs(h - o.first);
      next.set(key, { h, first: o.first });
      if (step < 1e-5 || by <= 0.01 || d >= SEEN) continue;
      const k = d < 1400 ? 0 : 1, v = (step * 60) / 30;
      this.fast[k] = Math.max(this.fast[k], v);
      this.turn = Math.max(this.turn, ((v / d) * 180) / Math.PI);
      const m = this.moved[k].get(key) || { by: 0, d: Infinity, t: this.n / 60 };
      this.moved[k].set(key, { by: Math.max(m.by, by), d: Math.min(m.d, d), t: m.t });
    }
    this.old = next;
    this.changed = false;
  }

  low1(what, x, z, r = 0) {
    for (const [a, b] of r ? [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]] : [[0, 0]]) {
      const h = this.hills.at(x + a, z + b);
      if (h <= 0.01) continue;
      this.low++;
      this.lowMax = Math.max(this.lowMax, h);
      this.lowAt.set(what, (this.lowAt.get(what) || 0) + 1);
    }
  }

  /** C2: what the sim itself has near you, read from its own roads and not from the hills' list. */
  level(p) {
    const { sim } = this, { net } = sim, q = {};
    const line = (what, ln, a, b, out) => {
      for (let s = a; s <= b; s += 60) {
        ln.sample(s, q);
        if (Math.hypot(q.x - p.x, q.z - p.z) > SEEN) continue;
        for (const l of [0, 0.5, -0.5, 1, -1]) this.low1(what, q.x + q.nx * out * l, q.z + q.nz * out * l);
      }
    };
    const nr = (e, a, b) => line('N-road', e.line, a, b, 218);
    const track = (e, s) => { // (you are at s on it, or -s before it)
      line('track', e.line, Math.max(0, s - DRAWN), Math.min(e.L, s + DRAWN), 218);
      if (e.join && Math.abs(e.join.s - s) < DRAWN) line('join', e.join.line, 0, e.join.L, 218);
      let c = this.sights.get(e); // (the view asks once and keeps it, and so do we)
      if (!c) this.sights.set(e, (c = { v: sightOf(e), ...this.shift }));
      const v = c.v, dx = this.shift.x - c.x, dz = this.shift.z - c.z;
      if (v) for (const [x, z] of v.at.map(([a, b]) => [a + dx, b + dz])) if (Math.hypot(x - p.x, z - p.z) < SEEN) this.low1(v.kind, x, z, SIZE[v.kind].r);
      if (e.wayOff && e.L - s < DRAWN) nr(e.wayOff.edge, 0, s + DRAWN - e.L);
    };
    const ride = net.ride && !net.ride.done ? net.ride : null;
    let road = null;
    if (ride) {
      const E = ride.edge;
      track(E, ride.s);
      for (const [n, d] of [[E.from, ride.s], [E.end, E.L - ride.s]]) if (n && d < DRAWN) for (const e of Object.values(n.arms)) if (e !== E) track(e, -d);
    } else if (net.at) {
      const E = net.at;
      nr(E, Math.max(0, p.s - DRAWN), Math.min(E.L, p.s + DRAWN));
      for (const n of [E.a, E.b]) if (n && n.type !== 'gate' && (n === E.a ? p.s : E.L - p.s) < DRAWN - 300) for (const a of n.arms) nr(a.edge, a.end ? a.edge.L - 620 : 0, a.end ? a.edge.L : 620);
      if (E.root && E.root.way === net.way && !net.way.salt && E.rootD(p.s) < 1500) road = net.home.road;
    } else road = p.road;
    if (road && !(net.away && !net.home)) {
      const s0 = net.away ? net.home.sBridge : p.s;
      if (inFarLand(s0)) {
        line('motorway', road, Math.max(TUNNEL.a, s0 - 2600), Math.min(TUNNEL.d, s0 + 2600), 330);
        for (const m of relicsNear(TUNNEL.b, TUNNEL.c, { road })) {
          const w = road.toWorld(m.s, m.lat, {});
          if (Math.hypot(w.x - p.x, w.z - p.z) < SEEN) this.low1(m.kind, w.x, w.z, m.r);
        }
      }
    }
  }

  /** How hilly it is in sight, and how steep. */
  shape(x, z) {
    const r = Math.ceil(SEEN / C), ci = Math.round(x / C), cj = Math.round(z / C), H = this.hills;
    let n = 0, a = 0, b = 0, top = 0;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      if (i * i + j * j > r * r) continue;
      const h = H.cell(ci + i, cj + j), g = Math.hypot(H.cell(ci + i + 1, cj + j) - H.cell(ci + i - 1, cj + j), H.cell(ci + i, cj + j + 1) - H.cell(ci + i, cj + j - 1)) / (2 * C);
      n++;
      if (h > 10) a++;
      if (h > 25) b++;
      top = Math.max(top, h);
      this.steep = Math.max(this.steep, g);
    }
    let up = 0, clear = 0; // the skyline: the highest land in 36 directions, in degrees over an eye 3 m above the fields
    for (let k = 0; k < 36; k++) {
      let e = 0;
      for (let d = 200; d < SEEN; d += C) e = Math.max(e, (H.cell(Math.round((x + Math.sin(k / 5.73) * d) / C), Math.round((z + Math.cos(k / 5.73) * d) / C)) - 3) / d);
      up += (Math.atan(e) * 180) / Math.PI / 36;
      clear += e > 0.035 ? 1 / 36 : 0; // (2 degrees: over a 12 m tree at 350 m)
    }
    this.tall.push([a / n, b / n, top, up, clear]);
  }

  done() {
    const mean = (k) => this.tall.reduce((a, t) => a + t[k], 0) / Math.max(1, this.tall.length);
    const ms = this.ms.slice(1).sort((a, b) => a - b), [near, off] = this.moved.map((m) => [...m.values()].sort((a, b) => a.d - b.d)), most = (l) => Math.max(0, ...l.map((m) => m.by)).toFixed(0);
    const fails = [];
    if (this.turn > SLOW) fails.push(`C1 land moved at ${this.turn.toFixed(3)} degrees a second as you see it, over ${SLOW}`);
    if (near.length && !this.name.startsWith('nroad')) fails.push(`C1 ${near.length} cells moved within 1,400 m, which only an N-road's may`);
    if (this.low) fails.push(`C2 ${this.low} places not level, up to ${this.lowMax.toFixed(2)} m (${[...this.lowAt].map(([k, v]) => `${k} ${v}`).join(', ')})`);
    if (this.steep > 0.22) fails.push(`C2 a slope of ${(this.steep * 100).toFixed(1)}%`);
    bad += fails.length;
    console.log(`${fails.length ? 'FAIL' : 'ok  '} seed ${seed} ${this.name.padEnd(8)} ${(this.n / 3600).toFixed(0)} min, ${this.shifts} shifts: over 10 m ${(mean(0) * 100).toFixed(0)}%, over 25 m ${(mean(1) * 100).toFixed(0)}%, top ${mean(2).toFixed(0)} m (${Math.min(...this.tall.map((t) => t[2])).toFixed(0)} to ${Math.max(...this.tall.map((t) => t[2])).toFixed(0)}), skyline ${mean(3).toFixed(1)} degrees, over 2 in ${(mean(4) * 100).toFixed(0)}% of it, steepest ${(this.steep * 100).toFixed(1)}%; sank in sight: ${near.length} cells near (from ${near.length ? near[0].d.toFixed(0) : '-'} m, by ${most(near)} m at ${this.fast[0].toFixed(2)} m/s), ${off.length} far (by ${most(off)} m at ${this.fast[1].toFixed(2)} m/s), ${this.turn.toFixed(3)} degrees/s; at most ${this.things} things; ms first ${this.ms[0].toFixed(0)}, 99.9% ${ms[Math.floor(ms.length * 0.999)].toFixed(1)}, worst ${ms[ms.length - 1].toFixed(1)}`);
    for (const f of fails) console.log(`     ${f}`);
    if (LIST) {
      const by = new Map();
      for (const m of near) by.set(Math.floor(m.t), [...(by.get(Math.floor(m.t)) || []), m]);
      for (const [t, l] of [...by].sort((a, b) => a[0] - b[0])) console.log(`       at ${t} s: ${l.length} cells from ${Math.min(...l.map((m) => m.d)).toFixed(0)} m, up to ${Math.max(...l.map((m) => m.by)).toFixed(1)} m`);
    }
  }
}

CONFIG.seed = seed;
CONFIG.tunnels = CONFIG.splits = true;
const fresh = (s, lane = 1) => createSim({
  seed, timeOfDay: 'day', rng: mulberry32(seed + 5),
  scenario: { lanes: 3, timeOfDay: 'day', seed, density: CONFIG.trafficDensity, fill: true, fillClear: true, junctionDrive: true, nroads: true, player: { s, lane, kmh: 100 }, vehicles: [] },
});
const LEG = LEGS[0], half = LEG.endsWith('2') ? 1 : 0; // (each 30 minutes in two halves, one from either side of the junction)
if (LEG.startsWith('ride')) {
  const sim = fresh(TUNNEL.openA - 300), rng = mulberry32(seed * 77 + 3 + half);
  placeAtGate(sim, { sg: (seed + half) % 2 ? 1 : -1 });
  const w = new Watch(LEG, sim);
  let last = null;
  for (let i = 0; i < 3600 * MIN; i++) {
    stepSim(sim, 1 / 60, NO);
    const r = sim.net.ride;
    if (r && r.edge !== last) {
      last = r.edge;
      if (r.edge.end && r.edge.end.type === 'split' && rng() < 0.5) r.pick(rng() < 0.5 ? -1 : 1);
    }
    w.see();
  }
  w.done();
}
const drive = (name, sim, bot, min, stop) => {
  const w = new Watch(name, sim), over = {};
  try {
    advanceDrive(sim, {
      bot, perception: new Perception(), until: min * 60,
      onStep: () => {
        if (stop()) throw over;
        w.see();
      },
    });
  } catch (e) {
    if (e !== over) throw e;
  }
  w.done();
};
if (LEG.startsWith('nroad')) {
  const sim = fresh(TUNNEL.openA - 300);
  placeOnNroad(sim, { sg: (seed + half) % 2 ? 1 : -1 });
  drive(LEG, sim, new BotDriver('forens', { seed, route: 'nroad', rides: 'off' }), MIN, () => !sim.net.away && !inFarLand(sim.player.s));
}
if (LEG === 'motorway') {
  const sim = fresh(TUNNEL.b + 20);
  drive('motorway', sim, new BotDriver('forens', { seed }), 6, () => !sim.net.away && !inFarLand(sim.player.s));
}
process.exit(bad ? 1 : 0);
