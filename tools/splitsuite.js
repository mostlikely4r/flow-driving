// The split matrix (F-30 step 2): density 8, 12 × seeds 1–4 × the bot going
// straight on or taking the branch, each with a control run of the same road,
// seed and drive with splits off (tools/splits.js --nosplit). The control is
// what the emergency stops may not exceed and the window density is read
// against. Checks the targets in section 3 of docs/specs/F-30-splits.md.
//
// Each run is the real tool (tools/splits.js --json) in its own process.
//
// Usage:
//   node tools/splitsuite.js            run the matrix
//   node tools/splitsuite.js --runs=4   only the first four density-8 runs
//
// About 8 min. Run it in the background with the output to a log.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { CONFIG } from '../src/config.js';

const here = dirname(fileURLToPath(import.meta.url));
const tool = join(here, 'splits.js');
const argv = process.argv.slice(2);
const only = argv.find((a) => a.startsWith('--runs='));
const SEEDS = [1, 2, 3, 4];

let runs = [];
for (const density of [8, 12]) for (const seed of SEEDS) for (const route of ['continue', 'branch']) runs.push({ density, seed, route });
if (only) runs = runs.filter((r) => r.density === 8).slice(0, Math.max(1, Number(only.slice(7)) | 0));

const fmt = (x, d = 0) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(d));
const pctS = (x, d = 1) => (x == null || !Number.isFinite(x) ? '–' : `${(100 * x).toFixed(d)}%`);
const med = (a) => {
  const b = a.filter(Number.isFinite).sort((x, y) => x - y);
  return b.length ? b[Math.round((b.length - 1) / 2)] : null;
};
const sum = (rows, k) => rows.reduce((s, r) => s + (Number.isFinite(r[k]) ? r[k] : 0), 0);

const one = (r, control) => {
  const args = [tool, `--density=${r.density}`, `--seed=${r.seed}`, `--route=${r.route}`, '--json'];
  if (control) args.push('--nosplit');
  const p = spawnSync(process.execPath, args, { encoding: 'utf8', cwd: here });
  if (p.error || p.status !== 0) {
    const tail = (p.stderr || '').replace(/[\r\n]+/g, ' | ').trim().slice(-300);
    console.error(`run (d${r.density} S${r.seed} ${r.route}${control ? ' control' : ''}) failed: ${tail}`);
    process.exit(1);
  }
  const line = (p.stdout || '').split('\n').find((l) => l.startsWith('JSON '));
  return JSON.parse(line.slice(5));
};

const t0 = Date.now();
const rows = [];
console.log('density seed route    | bound/rolled  taken missed | early p50 | nose p50 | stand | <−4 | crashes AI/onc/you | emerg (ctl) | window (ctl) | chose');
for (const r of runs) {
  const a = one(r, false);
  const c = one(r, true);
  rows.push({ ...r, a, c });
  console.log(
    `${String(r.density).padStart(7)} ${String(r.seed).padStart(4)} ${r.route.padEnd(8)} | ${String(a.bound).padStart(3)}/${String(a.rolled).padEnd(4)} ${pctS(a.share).padStart(6)} ${String(a.taken).padStart(4)} ${String(a.missed).padStart(6)} | ${fmt(a.early50).padStart(9)} | ${fmt(a.nose50, 1).padStart(8)} | ${String(a.stands).padStart(5)} | ${String(a.under4).padStart(3)} | ${String(a.aiCrashes).padStart(7)}/${a.oncCrashes}/${a.playerCrashes}`.padEnd(140) +
      ` | ${String(a.emergency).padStart(4)} (${c.emergency}) | ${fmt(a.window, 1).padStart(6)} (${fmt(c.window, 1)}) | ${a.chose.join(',')}`,
  );
}

const checks = [];
const check = (ok, what) => checks.push(`${ok ? 'PASS' : 'FAIL'}  ${what}`);
const all = rows.map((x) => x.a);
const bound = sum(all, 'bound'), rolled = sum(all, 'rolled');
const shareAll = rolled ? bound / rolled : null;
check(shareAll != null && Math.abs(shareAll - CONFIG.splitShare) <= 0.05, `share taking the branch ${pctS(shareAll)} (setting ${pctS(CONFIG.splitShare, 0)} ± 5 points; ${bound} of ${rolled})`);
for (const d of [8, 12]) {
  const rs = rows.filter((x) => x.density === d).map((x) => x.a);
  const taken = sum(rs, 'taken'), missed = sum(rs, 'missed');
  const miss = taken + missed ? missed / (taken + missed) : null;
  check(miss != null && miss <= (d === 8 ? 0.05 : 0.15), `density ${d}: ${pctS(miss)} of cars bound for the branch miss it (≤ ${d === 8 ? 5 : 15}%; ${missed} of ${taken + missed})`);
  const st = sum(rs, 'stands');
  check(st === 0, `density ${d}: ${st} cars standing (> 1 s) before a gore`);
}
const early = med(all.map((a) => a.early50));
check(early != null && early >= 800, `in the branch's lanes for good: median ${fmt(early)} m before the nose (≥ 800)`);
const nose = med(all.map((a) => a.nose50));
check(nose != null && nose >= -10, `speed at the nose against the lane: median ${fmt(nose, 1)} km/h (≥ −10)`);
const crashes = sum(all, 'aiCrashes') + sum(all, 'playerCrashes');
check(crashes === 0, `${crashes} collisions (AI and yours); oncoming side ${sum(all, 'oncCrashes')} (reported)`);
const em = sum(all, 'emergency'), emC = sum(rows.map((x) => x.c), 'emergency');
check(em <= emC, `emergency stops ${em} against ${emC} in the no-split control`);
const u4 = sum(all, 'under4'), mv = sum(all, 'moves');
checks.push(`info  moves into the branch's lanes with a car behind: ${mv}, ${u4} made it brake under −4`);
checks.push(`info  oncoming over the flyover (step 3): ${sum(all, 'joinMerged')} cars came in, ${sum(all, 'joinStands')} stood (> 1 s) at a lane end, ${sum(all, 'oncCrashes')} collisions`);
const wA = med(rows.map((x) => x.a.window)), wC = med(rows.map((x) => x.c.window));
checks.push(`info  vehicles in your window: median ${fmt(wA, 1)} against ${fmt(wC, 1)} in the control`);
const wrong = rows.filter((x) => x.a.chose[0] !== x.route);
check(!wrong.length, `the bot took the road it was told to in ${rows.length - wrong.length} of ${rows.length} runs`);
console.log('\n' + checks.join('\n'));
console.log(`\n${rows.length} runs + controls · ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(checks.some((c) => c.startsWith('FAIL')) ? 1 : 0);
