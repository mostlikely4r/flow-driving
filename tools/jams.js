// Jams measured against real Dutch motorway numbers (F-22). Headless; each
// case runs its own Traffic with no player at limit 100, seed 7 unless said.
// Prints one line per measured value with its target and PASS / FAIL.
//
//   plain    plain 2-lane road, densities 8–40: the fundamental diagram
//   queue    both lanes blocked 150 s, then opened: queue discharge, start wave
//   closure  3 → 2 closure (as tools/closure.js) at densities 9, 14, 20, and cars only at 14
//   wave     tools/wave.js at reactionTime 1 and 1.4
//   onramp   tools/onramp.js, 2 lanes, density 16, seeds 7–10: does the jam clear
//
// Usage: node tools/jams.js [case ...] [--json]   (no case = all; ~5 min)
//
// The plain road's density: the spawner aims each zone at setting ×
// densityFactor (the slow waves along the road). With no player those factors
// are fixed: at s 0 they are 1.41 ahead and 1.24 behind, so "setting 26" would
// mean 35 veh/km/lane, and the two zones would ask for different densities of
// the same flow. The plain case flattens them on its own Traffic (factor 1), so
// the setting is the target everywhere; the game keeps its waves.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Traffic, gapBetween } from '../src/traffic.js';
import { CONFIG, DEFAULTS } from '../src/config.js';
import { MSI } from '../src/msi.js';
import { KMH } from '../src/util.js';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const asJson = argv.includes('--json');
const ALL = ['plain', 'queue', 'closure', 'wave', 'onramp'];
const want = argv.filter((a) => !a.startsWith('--'));
const cases = want.length ? want : ALL;
for (const c of cases) if (!ALL.includes(c)) { console.error(`unknown case "${c}" (cases: ${ALL.join(', ')})`); process.exit(2); }

const dt = 1 / 30;
const started = Date.now();
const out = {};
const lines = [];
let fails = 0;
const fmt = (x, d = 0) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(d));
function report(name, value, target, ok, d = 0) {
  if (ok === false) fails++;
  const tag = ok == null ? 'info' : ok ? 'PASS' : 'FAIL';
  const line = `  ${name.padEnd(46)} ${String(typeof value === 'number' ? fmt(value, d) : value).padStart(14)}   ${target.padEnd(26)} ${tag}`;
  lines.push(line);
  console.log(line);
}
const median = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return b[Math.floor((b.length - 1) / 2)]; };

// every case starts from the defaults (CONFIG is shared between Traffic objects)
const BASE = structuredClone(DEFAULTS);
function fresh(over = {}) {
  for (const k of Object.keys(CONFIG)) if (!(k in BASE)) delete CONFIG[k];
  Object.assign(CONFIG, structuredClone(BASE), over);
  for (const [k, v] of Object.entries(process.env)) if (k.startsWith('CFG_')) CONFIG[k.slice(4)] = +v;
}
function crashCheck(tr, set) {
  for (const list of tr.lanes) for (let k = 1; k < list.length; k++) if (gapBetween(list[k], list[k - 1]) < -0.2) set.add(list[k].id + ':' + list[k - 1].id);
}

// ---------- 1. plain road: the fundamental diagram ----------
function plainRun(density) {
  fresh({ lanes: 2 });
  const tr = new Traffic({ dir: 1, density, ahead: 1500, behind: 900, seed: 7, limitKmh: 100 });
  tr.densityFactor = () => 1;
  tr.initialFill(0, null);
  const lastU = new Map();
  let n = 0, cnt = 0, dens = 0, spd = 0, spdN = 0;
  const steps = Math.round(360 / dt);
  for (let i = 0; i < steps; i++) {
    tr.step(dt, 0, null);
    const counting = tr.time > 60;
    for (const v of tr.vehicles) {
      const p = lastU.get(v.id);
      if (counting && p != null && p < 200 && v.u >= 200) cnt++;
      lastU.set(v.id, v.u);
    }
    if (counting && i % 30 === 0) {
      let k = 0, vs = 0;
      for (const v of tr.vehicles) if (v.u > -500 && v.u < 1000) { k++; vs += v.v; }
      dens += k / 1.5 / 2;
      spd += vs; spdN += k;
      n++;
    }
  }
  return { density, measured: dens / n, kmh: spd / Math.max(1, spdN) / KMH, flow: (cnt / 300) * 3600 / 2 };
}
function plain() {
  console.log('plain road, 2 lanes, 6 min (first discarded): setting → measured density, speed, flow at s 200');
  const rows = [8, 14, 20, 26, 32, 40].map(plainRun);
  for (const r of rows) console.log(`    setting ${String(r.density).padStart(2)}  measured ${fmt(r.measured, 1).padStart(5)} veh/km/lane  ${fmt(r.kmh).padStart(3)} km/h  ${fmt(r.flow).padStart(5)} veh/h/lane`);
  const best = rows.reduce((a, b) => (b.flow > a.flow ? b : a));
  report('plain: highest flow (veh/h/lane)', best.flow, '1900–2200', best.flow >= 1900 && best.flow <= 2200);
  report('plain: density at the highest flow (veh/km/lane)', best.measured, '22–30', best.measured >= 22 && best.measured <= 30, 1);
  for (const r of rows) {
    const off = r.measured / r.density - 1;
    report(`plain: setting ${r.density} measured vs setting`, `${(off * 100).toFixed(0)}%`, r.density <= 32 ? 'within ±10%' : '(info: may fall short)', r.density <= 32 ? Math.abs(off) <= 0.1 : null);
  }
  out.plain = { rows, best };
}

// ---------- 2. queue release ----------
function queueRun(carsOnly) {
  fresh({ lanes: 2, ...(carsOnly ? { mix: { car: 1, van: 0, truck: 0, caravan: 0 } } : {}) });
  const tr = new Traffic({ dir: 1, density: 20, ahead: 1500, behind: 900, seed: 7, limitKmh: 100 });
  tr.initialFill(0, null);
  const cs = [tr.addClosure(0, 700, 710), tr.addClosure(1, 700, 710)];
  const OPEN = 150;
  const lastU = new Map();
  const crossings = [];
  const front = [];
  const crashes = new Set();
  const emerg = new Set();
  const lastLane = new Map();
  const changes = []; // times of lane changes (F-22: swap calming)
  const steps = Math.round((OPEN + 160) / dt);
  for (let i = 0; i < steps; i++) {
    if (cs.length && tr.time >= OPEN) for (const c of cs.splice(0)) tr.removeClosure(c);
    tr.step(dt, 0, null);
    crashCheck(tr, crashes);
    for (const v of tr.vehicles) {
      const p = lastU.get(v.id);
      if (p != null && p < 900 && v.u >= 900) crossings.push(tr.time);
      lastU.set(v.id, v.u);
      const pl = lastLane.get(v.id);
      if (pl != null && pl !== v.lane && pl >= 0 && v.lane >= 0) changes.push(tr.time);
      lastLane.set(v.id, v.lane);
      if (tr.time > OPEN && v.acc < -6) emerg.add(v.id);
    }
    const t = tr.time - OPEN;
    if (t >= 0 && t <= 150 && i % 300 === 0) {
      let f = null;
      for (const v of tr.vehicles) if (!v.isObstacle && v.v < 10 * KMH && v.u < 720 && (f == null || v.u > f)) f = v.u;
      if (f != null) front.push([t, f]);
    }
  }
  const t0 = crossings.find((t) => t > OPEN);
  const n = t0 == null ? 0 : crossings.filter((t) => t >= t0 + 10 && t < t0 + 100).length;
  const flow = (n / 90) * 3600 / 2;
  const laneChanges = t0 == null ? null : changes.filter((t) => t >= t0 && t < t0 + 100).length;
  // least-squares slope of the queue front, m/s → km/h (positive = moving back)
  let wave = null;
  if (front.length >= 3) {
    const mt = front.reduce((a, p) => a + p[0], 0) / front.length;
    const mf = front.reduce((a, p) => a + p[1], 0) / front.length;
    let num = 0, den = 0;
    for (const [t, f] of front) { num += (t - mt) * (f - mf); den += (t - mt) ** 2; }
    wave = (-num / den) / KMH;
  }
  return { flow, headway: n ? (90 * 2) / n : null, wave, frontSamples: front.length, frontLast: front.length ? front[front.length - 1] : null, laneChanges, collisions: crashes.size, emergency: emerg.size };
}
function queue() {
  console.log('queue release, 2 lanes, density 20: blocked 150 s, then opened; count at s 900');
  const mixed = queueRun(false);
  const cars = queueRun(true);
  for (const [k, r] of [['mixed', mixed], ['cars only', cars]]) console.log(`    ${k.padEnd(9)} discharge ${fmt(r.flow)} veh/h/lane (${fmt(r.headway, 1)} s per car per lane) · start wave ${fmt(r.wave, 1)} km/h back (${r.frontSamples} samples, front last at ${r.frontLast ? Math.round(r.frontLast[1]) : '–'} m) · lane changes in the count ${r.laneChanges ?? '–'} · collisions ${r.collisions} · emergency ${r.emergency}`);
  report('queue: discharge, mixed (veh/h/lane)', mixed.flow, '1650–1850', mixed.flow >= 1650 && mixed.flow <= 1850);
  report('queue: start wave, mixed (km/h back)', mixed.wave, '15–20', mixed.wave >= 15 && mixed.wave <= 20, 1);
  report('queue: discharge, cars only (veh/h/lane)', cars.flow, '(info)', null);
  report('queue: start wave, cars only (km/h back)', cars.wave, '(info)', null, 1);
  report('queue: lane changes in the 100 s count, mixed', mixed.laneChanges, '(info)', null);
  report('queue: collisions after opening, mixed', mixed.collisions, '0', mixed.collisions === 0);
  out.queue = { mixed, cars };
}

// ---------- 3. closure 3 → 2 ----------
function closureRun(density, carsOnly = false) {
  fresh({ lanes: 3, ...(carsOnly ? { mix: { car: 1, van: 0, truck: 0, caravan: 0 } } : {}) });
  const tr = new Traffic({ dir: 1, density, ahead: 1500, behind: 1500, seed: 7, limitKmh: 100 });
  tr.initialFill(0, null);
  const msi = new MSI(tr);
  tr.msi = msi;
  tr.addClosure(0, 700, 1400);
  const lastU = new Map();
  const perMin = new Array(10).fill(0);
  const hw = { 1: [], 2: [] };
  const lastPass = { 1: null, 2: null };
  const crashes = new Set();
  const emerg = new Set();
  const lastLane = new Map();
  // only cars that came through the closure count: past it the zone ahead is
  // short of cars, and the edge spawner adds some in its band at 1350–1500
  const queued = new Set();
  let swaps = 0, swapsBlock = 0;
  const zipKmh = [];
  let spd = 0, spdN = 0;
  const steps = Math.round(600 / dt);
  for (let i = 0; i < steps; i++) {
    tr.step(dt, 0, null);
    msi.update(dt, 0);
    crashCheck(tr, crashes);
    const late = tr.time >= 180;
    for (const v of tr.vehicles) {
      const p = lastU.get(v.id);
      if (v.u < 690) queued.add(v.id);
      const came = queued.has(v.id);
      if (came && p != null && p < 1500 && v.u >= 1500) perMin[Math.min(9, Math.floor(tr.time / 60))]++;
      if (came && p != null && p < 1450 && v.u >= 1450 && (v.lane === 1 || v.lane === 2)) {
        if (late && lastPass[v.lane] != null) hw[v.lane].push(tr.time - lastPass[v.lane]);
        lastPass[v.lane] = tr.time;
      }
      lastU.set(v.id, v.u);
      if (v.acc < -6) emerg.add(v.id);
      // every lane change from minute 4 on (F-22): swaps between the open lanes,
      // and the speed of each zip out of the closed lane
      const pl = lastLane.get(v.id);
      if (tr.time >= 180 && pl != null && pl !== v.lane) {
        const s = v.u;
        if ((pl === 1 && v.lane === 2) || (pl === 2 && v.lane === 1)) {
          if (s > -200 && s < 1400) swaps++;
          if (s >= 800 && s < 1400) swapsBlock++;
        } else if (pl === 0 && v.lane === 1) zipKmh.push(v.v / KMH);
      }
      lastLane.set(v.id, v.lane);
    }
    if (tr.time >= 240 && i % 30 === 0) for (const v of tr.vehicles) if (v.u > 0 && v.u < 700) { spd += v.v; spdN++; }
  }
  const through = perMin.slice(3).reduce((a, b) => a + b, 0) / 7;
  const lanes = [1, 2].map((l) => ({ lane: l, median: median(hw[l]), over4: hw[l].length ? hw[l].filter((h) => h > 4).length / hw[l].length : null }));
  const zipMedian = median(zipKmh);
  const zipStand = zipKmh.length ? zipKmh.filter((x) => x < 5).length / zipKmh.length : null;
  return { density, perMin, through, lanes, kmh: spdN ? spd / spdN / KMH : null, swaps, swapsBlock, zips: zipKmh.length, zipMedian, zipStand, collisions: crashes.size, emergency: emerg.size };
}
function closure() {
  console.log('closure 3 → 2 (lane 0, 700–1400 m, MSI on), 10 min');
  const rows = [9, 14, 20].map((d) => closureRun(d));
  // the zip itself, without lorries: every lorry ends up in lane 1, where each
  // takes ~41 m of lane at 50 km/h to a car's ~25 m (F-22 slice 1, section 9)
  const cars = closureRun(14, true);
  for (const r of rows) {
    console.log(`    d ${String(r.density).padStart(2)}  through/min ${r.perMin.join(' ')} · min 4–10 ${fmt(r.through, 1)}/min · 0–700 m ${fmt(r.kmh)} km/h (min 5–10)`);
    console.log(`          headways at 1450: ${r.lanes.map((l) => `lane ${l.lane} median ${fmt(l.median, 1)} s, ${fmt(100 * (l.over4 ?? NaN))}% over 4 s`).join(' · ')} · collisions ${r.collisions} · emergency ${r.emergency}`);
    console.log(`          from min 4: lane 1 ↔ 2 swaps ${r.swaps} (${r.swapsBlock} alongside the block) · zips ${r.zips}, speed median ${fmt(r.zipMedian, 1)} km/h, ${fmt(100 * (r.zipStand ?? NaN))}% under 5 km/h`);
  }
  for (const r of rows) {
    report(`closure d ${r.density}: lane 1 ↔ 2 swaps (alongside block)`, `${r.swaps} (${r.swapsBlock})`, '(info)', null);
    report(`closure d ${r.density}: zip speed median / share < 5 km/h`, `${fmt(r.zipMedian, 1)} / ${fmt(100 * (r.zipStand ?? NaN))}%`, '(info)', null);
  }
  console.log(`    cars only, d 14  through/min ${cars.perMin.join(' ')} · min 4–10 ${fmt(cars.through, 1)}/min · 0–700 m ${fmt(cars.kmh)} km/h · zips ${cars.zips}, median ${fmt(cars.zipMedian, 1)} km/h · collisions ${cars.collisions} · emergency ${cars.emergency}`);
  // Targets (F-22 slice 1, decided with the user): the mixed traffic's flow is
  // judged on the mean of d 14 and d 20 (one run swings ±4 veh/min); the zip
  // itself on the cars-only run.
  const d9 = rows.find((r) => r.density === 9);
  report('closure d 9: mean speed 0–700 m, min 5–10 (km/h)', d9.kmh, '(info: was 22)', null);
  for (const r of rows) if (r.density !== 9) report(`closure d ${r.density}: through-flow min 4–10 (veh/min)`, r.through, '(info)', null, 1);
  const both = rows.filter((r) => r.density !== 9).reduce((a, r) => a + r.through, 0) / 2;
  report('closure d 14 + 20: mean through-flow (veh/min)', both, '40–50', both >= 40 && both <= 50, 1);
  report('closure cars only d 14: through-flow (veh/min)', cars.through, '≥ 45', cars.through >= 45, 1);
  report('closure cars only d 14: collisions / emergency', `${cars.collisions} / ${cars.emergency}`, '0 / ≤ 1', cars.collisions === 0 && cars.emergency <= 1);
  for (const r of rows) report(`closure d ${r.density}: collisions / emergency stops`, `${r.collisions} / ${r.emergency}`, '0 / ≤ 1', r.collisions === 0 && r.emergency <= 1);
  out.closure = { rows, cars };
}

// ---------- 4. brake tap ----------
function waveRun(rt) {
  const p = spawnSync(process.execPath, [join(here, 'wave.js'), 'wave', '90'], { encoding: 'utf8', cwd: here, env: { ...process.env, RT: String(rt) } });
  const m = /collisions (\d+) .*400 m\+ back: lowest speed avg (-?\d+) km\/h/.exec(p.stdout || '');
  if (!m) { console.error(`wave.js at RT ${rt} gave no result: ${(p.stderr || '').trim().slice(-300)}`); return { rt, lowest: null, collisions: null }; }
  return { rt, lowest: +m[2], collisions: +m[1] };
}
function wave() {
  console.log("brake tap (tools/wave.js, scenario 'wave', 90 s)");
  const a = waveRun(1), b = waveRun(1.4);
  report('wave rt 1: 400 m+ back lowest (km/h) / collisions', `${fmt(a.lowest)} / ${a.collisions ?? '–'}`, '≥ 40 / 0 (fades)', a.lowest >= 40 && a.collisions === 0);
  // (information since F-22: queues pulling away on what they see ahead damp
  // a single tap even at slow reactions; collisions still count)
  report('wave rt 1.4: 400 m+ back lowest (km/h)', b.lowest, '(info: was stop-and-go)', null);
  report('wave rt 1.4: collisions', b.collisions, '0', b.collisions === 0);
  out.wave = { rt1: a, rt14: b };
}

// ---------- 5. on-ramp: does the jam clear ----------
function onrampRun(seed) {
  const p = spawnSync(process.execPath, [join(here, 'onramp.js'), '2', '16', '6', '10', String(seed), '400', '--json'], { encoding: 'utf8', cwd: here });
  const line = (p.stdout || '').split('\n').find((l) => l.startsWith('JSON '));
  if (!line) { console.error(`onramp.js seed ${seed} gave no result: ${(p.stderr || '').trim().slice(-300)}`); return { seed, clears: false, series: [], collisions: null }; }
  const j = JSON.parse(line.slice(5));
  const series = j.lane0Near30 || [];
  const first = series.findIndex((x) => x != null && x < 40);
  const jammed = first >= 0;
  const clears = !jammed || series.slice(first + 1).some((x) => x != null && x > 70);
  return { seed, jammed, clears, series, collisions: j.collisions, stopsPerMerge: j.stopsPerMerge };
}
function onramp() {
  console.log('on-ramp, 2 lanes, density 16, 6/min, 10 min, road 400: lane-0 speed near the ramp per 30 s');
  const rows = [7, 8, 9, 10].map(onrampRun);
  for (const r of rows) console.log(`    seed ${String(r.seed).padStart(2)} ${r.jammed ? (r.clears ? 'jams, clears ' : 'jams, stays  ') : 'never jams   '} stops/merge ${fmt(r.stopsPerMerge, 2)} · collisions ${r.collisions ?? '–'} · ${r.series.map((x) => fmt(x)).join(' ')}`);
  const nClear = rows.filter((r) => r.clears).length;
  const coll = rows.reduce((a, r) => a + (r.collisions ?? 99), 0);
  report('onramp d 16: runs that clear (of 4) / collisions', `${nClear} / ${coll}`, '≥ 3 / 0', nClear >= 3 && coll === 0);
  out.onramp = rows;
}

const RUN = { plain, queue, closure, wave, onramp };
for (const c of cases) { RUN[c](); console.log(''); }
console.log(`${fails ? `${fails} FAIL` : 'all PASS'} · run time ${Math.round((Date.now() - started) / 1000)} s`);
if (asJson) console.log('JSON ' + JSON.stringify(out));
