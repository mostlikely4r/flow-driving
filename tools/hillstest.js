// F-48: the far land's hills as the picture has them (src/hills.js), without a browser: along the whole guideway at
// 200 km/h and over every N-road of the map, frame by frame. (What the car drives on is the ground itself: hightest.)
//  H1 the drawn land stays under what lies on it: the guideway's deck, and the asphalt of every road;
//  H2 no hill moves in sight: where the picture goes from coarse cells to fine ones the land changes under 0.1 degrees
//     a second, as you see it;
//  H3 every sight along the guideway stands on level land, neither sunk nor floating;
//  H4 a frame of it costs under 8 ms at 200 km/h (over the N-roads: hightest, C5).
// Usage: npm run hillstest
import { performance } from 'node:perf_hooks';
import { spawn } from 'node:child_process';
import { CONFIG } from '../src/config.js';
import { createSim } from '../src/session.js';
import { MAP } from '../src/farMap.js';
import { FAR_Y } from '../src/land.js';
import { Hills } from '../src/hills.js';
import { GW } from '../src/guideway.js';
import { levelFor } from '../src/rideSights.js';
import { TUNNEL } from '../src/tunnel.js';

const part = (process.argv.find((a) => a.startsWith('--part=')) || '').split('=')[1];
if (!part) {
  const run = (p) => new Promise((res) => spawn(process.execPath, [process.argv[1], `--part=${p}`], { stdio: 'inherit' }).on('close', res));
  const codes = [await run('guide'), ...await Promise.all(['roads0', 'roads1', 'roads2', 'sights'].map(run))]; // (the first is timed)
  console.log(codes.some(Boolean) ? 'FAIL' : 'ok: the hills hold');
  process.exit(codes.some(Boolean) ? 1 : 0);
}
let failed = 0;
const rule = (name, ok, text) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${text}`); };
CONFIG.tunnels = true;
const sim = createSim({
  seed: CONFIG.seed, timeOfDay: 'day',
  scenario: { lanes: 3, timeOfDay: 'day', seed: CONFIG.seed, density: 5, nroads: true, junctionDrive: true, player: { s: TUNNEL.openA - 300, lane: 1, kmh: 100 }, vehicles: [] },
});
const map = sim.net.highLand(), { ground, guide } = map, hills = new Hills(), p = {}, took = [];
const go = (x, z) => { const t = performance.now(); hills.update(ground, x, z); took.push(performance.now() - t); };

/** Drive along a line, a frame at a time; `see(s)` every 10 m. H2 over places all round you, each followed as you pass. */
let turn = 0, turnAt = '';
function along(line, v, name, see) {
  const ds = v / 60, watch = new Map();
  let next = 0, k = 0;
  for (let s = 0; s <= line.L; s += ds) {
    line.sample(s, p);
    const { x, z } = p;
    go(x, z);
    if (s >= next) {
      next += 10;
      see(s, x, z);
    }
    if (k++ % 30) continue; // (twice a second)
    const seen = new Map(), ci = Math.round(x / 260), cj = Math.round(z / 260);
    for (let i = -18; i <= 18; i += 1) for (let j = -18; j <= 18; j += 1) {
      const a = (ci + i) * 260, b = (cj + j) * 260, d = Math.hypot(a - x, b - z), key = `${ci + i},${cj + j}`;
      if (d < 200 || d > 4700) continue;
      const h = hills.at(a, b), was = watch.get(key);
      seen.set(key, h);
      if (was == null) continue;
      const deg = ((Math.abs(h - was) / d) * 57.3) / 0.5;
      if (deg > turn) { turn = deg; turnAt = `${name} at ${s.toFixed(0)}, ${d.toFixed(0)} m off`; }
    }
    watch.clear();
    for (const [q, h] of seen) watch.set(q, h);
  }
}
let worst = -Infinity, where = '';
const over = (v, at) => { if (v > worst) { worst = v; where = at; } };
if (part === 'guide') {
  for (const e of guide.lines) along(e.line, 200 / 3.6, e.id, (s, x, z) => {
    const toGate = e.gate ? (e.ramp === 'on' ? s : e.line.L - s) : Infinity;
    over(hills.at(x, z) + FAR_Y - (e.line.yAt(s) - (toGate < 420 ? 0 : GW.deckT)), `${e.id} at ${s.toFixed(0)}`);
  });
  rule('H1 the guideway', worst < -0.1, `the drawn land stays ${(-worst).toFixed(2)} m under it at the least (${where})`);
}
if (part.startsWith('roads')) {
  const all = [...MAP.links.map((l) => map.edge(l.id)), ...guide.gates.map((g) => map.gateEdge(g.id))].filter((_, i) => i % 3 === +part[5]);
  for (const e of all) along(e.line, 80 / 3.6, `${e.mapped.link.id}`, (s, x, z) => {
    if (!e.bridgeAt(s)) over(hills.at(x, z) + FAR_Y - e.line.yAt(s), `road ${e.mapped.link.id} at ${s.toFixed(0)}`);
  });
  rule(`H1 ${all.length} roads`, worst < -0.02, `the drawn land stays ${(-worst * 100).toFixed(0)} cm under the asphalt at the least (${where})`);
}
if (part === 'sights') {
  let off = 0, n = 0;
  for (const v of levelFor()) {
    const q = { ...v, ...map.frame.world(v.x, v.z) };
    go(q.x, q.z);
    for (let i = 0; i < 2; i++) go(q.x, q.z);
    for (let a = 0; a < 6.28; a += 0.5) for (const r of [0, 0.5, 0.95]) {
      const x = q.x + Math.sin(a) * q.r * r, z = q.z + Math.cos(a) * q.r * r, d = Math.abs(hills.at(x, z) + FAR_Y - q.y);
      n++;
      if (d > off) { off = d; where = `${x.toFixed(0)}, ${z.toFixed(0)}`; }
    }
  }
  rule('H3 the sights', off < 0.1, `${levelFor().length} places, ${n} points: at most ${(off * 100).toFixed(1)} cm off level (${where})`);
} else {
  took.shift();
  took.sort((a, b) => a - b);
  const slow = took[Math.floor(took.length * 0.999)];
  rule(`H2 nothing moves (${part})`, turn < 0.1, `at most ${turn.toFixed(3)} degrees a second (${turnAt})`);
  if (part === 'guide') rule('H4 its cost', slow < 8, `99.9% of ${took.length} frames within ${slow.toFixed(2)} ms`);
}
process.exit(failed ? 1 : 0);
