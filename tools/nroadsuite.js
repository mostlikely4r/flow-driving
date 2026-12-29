// The N-road matrix (F-31 step 2): density 3 and 6 × seeds 1 to 4, the bot
// taking a mix of arms, 12 minutes each. Every run is the real tool
// (tools/nroads.js --json) in its own process, a few at a time.
//
//   npm run nroadsuite                 the matrix, checked against section 3 of the plan
//   npm run nroadsuite -- pocket       four pocket runs of 60 minutes, and how full the window
//                                      stays over the four together (within 10% of the first 10 minutes)
//   ... --jobs=2                       fewer at a time (default 4)
//
// About 1.5 minutes, the pocket runs 3. Exit code 1 when a run misses a target.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const jobsArg = process.argv.slice(2).find((a) => a.startsWith('--jobs='));
const JOBS = jobsArg ? Number(jobsArg.slice(7)) : 4;
if (!Number.isInteger(JOBS) || JOBS < 1) {
  console.error('--jobs needs a positive whole number');
  process.exit(2);
}
const pocket = process.argv.includes('pocket');
const MINUTES = pocket ? 60 : 12;
const runs = [];
for (const density of pocket ? [6] : [3, 6]) for (const seed of [1, 2, 3, 4]) runs.push({ density, seed });

const one = (r) => new Promise((done) => {
  const c = spawn(process.execPath, [join(here, 'nroads.js'), `--seed=${r.seed}`, `--density=${r.density}`, `--min=${MINUTES}`, '--json', ...(pocket ? ['pocket'] : [])]);
  let out = '', err = '';
  c.stdout.on('data', (d) => (out += d));
  c.stderr.on('data', (d) => (err += d));
  c.on('close', (code) => {
    const line = out.split('\n').find((l) => l.startsWith('JSON '));
    try {
      done({ ...r, ...JSON.parse(line.slice(5)), code });
    } catch {
      done({ ...r, fails: [`no result (exit ${code}): ${err.trim().split('\n').slice(-3).join(' | ')}`], broken: true });
    }
  });
});

const started = Date.now();
const rows = new Array(runs.length);
let next = 0;
await Promise.all(Array.from({ length: Math.min(JOBS, runs.length) }, async () => {
  while (next < runs.length) {
    const i = next++;
    rows[i] = await one(runs[i]);
    console.error(`  D${runs[i].density} · S${runs[i].seed} done (${((Date.now() - started) / 1000).toFixed(0)} s)`);
  }
}));

const f = (x, d = 1) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(d));
console.log(`N-road matrix · ${runs.length} runs · ${MINUTES} min each\n`);
console.log('density seed  nodes rings  crash touch  stand   wait free/blocked  queue/still   signal least  overtakes  ramp/min  window');
for (const r of rows) {
  if (r.broken) continue;
  console.log([String(r.density).padStart(7), String(r.seed).padStart(4), String(r.nodes).padStart(6), String(r.rings).padStart(5), String(r.crashes).padStart(6), String(r.touches).padStart(5),
    `${f(r.stand)} s`.padStart(6), `${f(r.waitFree)} / ${f(r.waitBlocked)} s (${r.blocked} of ${r.entered})`.padStart(20), `${r.queueMax} / ${f(r.queueStand, 0)} s`.padStart(11),
    `${f(r.sigMin)} s`.padStart(13), String(r.overtakes).padStart(10), f(r.rampPerMin).padStart(9), r.share.map((x) => (x == null ? '–' : `${(100 * x).toFixed(0)}%`)).join(' ').padStart(11)].join(' '));
}
const dest = {};
for (const r of rows) for (const [k, d] of Object.entries(r.dest || {})) {
  (dest[k] ||= { got: 0, want: 0 }).got += d.got;
  dest[k].want += d.want;
}
const total = Object.values(dest).reduce((s, d) => s + d.got, 0);
console.log(`\nwhere they go (${total} cars): ${Object.entries(dest).map(([k, d]) => `${k} ${(100 * d.got / total).toFixed(0)}% (weight ${(100 * d.want / total).toFixed(0)}%)`).join(', ')}`);
let bad = 0;
for (const r of rows) for (const m of r.fails) {
  bad++;
  console.log(`FAIL density ${r.density} seed ${r.seed}: ${m}`);
}
if (pocket) {
  const at = (i) => {
    const x = rows.map((r) => r.buckets?.[i]).filter(Boolean);
    return x.reduce((s, b) => s + b.cars, 0) / x.reduce((s, b) => s + b.target, 0);
  };
  const w = [0, 1, 2, 3, 4, 5].map(at);
  console.log(`the window, all drives together, per 10 minutes: ${w.map((x) => `${(100 * x).toFixed(0)}%`).join(' ')}`);
  w.forEach((x, i) => {
    if (Math.abs(x / w[0] - 1) <= 0.1) return;
    bad++;
    console.log(`FAIL minutes ${i * 10}–${i * 10 + 10}: ${(100 * x).toFixed(0)}% of its cars, the first ${(100 * w[0]).toFixed(0)}%`);
  });
  console.log(`motorway → N-road → motorway: ${rows.map((r) => r.trips).join(', ')} times`);
}
// (over all runs: each arm's share against its weight, three standard errors)
for (const [k, d] of Object.entries(dest)) {
  const q = d.want / total;
  if (total > 400 && Math.abs(d.got / total - q) > 3 * Math.sqrt((q * (1 - q)) / total)) {
    bad++;
    console.log(`FAIL ${k}: ${d.got} cars where the weights ask ${d.want.toFixed(0)}`);
  }
}
console.log(`\n${bad ? `${bad} missed` : 'all targets met'} (${((Date.now() - started) / 1000).toFixed(0)} s)`);
process.exit(bad ? 1 : 0);
