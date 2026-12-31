// F-31 step 2: the bot off the motorway, round the roundabouts, along the
// N-roads and back onto a motorway, and what the traffic there does meanwhile.
//
//   npm run nroads                              one run: seed 1, density 6, 12 minutes
//   npm run nroads -- --seed=3 --density=3 --min=20
//   npm run nroads -- pocket --seed=1           60 minutes, with the pocket run's own checks
//   ... --v      what the bot does, node by node;  --json  one line for the suite
//
// It measures (section 3 of docs/specs/F-31-nroad.md): collisions, cars standing on
// a ring, the wait at the give-way line with and without anyone in the way, the
// queues before it, how long cars signal before they leave, where they go against
// the weights, the on-ramp's flow, overtakes (none), jumps of your car, and
// how full the window stays. Ends with exit code 1 when a target is missed.
import { CONFIG } from '../src/config.js';
import { createSim, advanceDrive } from '../src/session.js';
import { Perception } from '../src/perception.js';
import { BotDriver } from '../src/botDriver.js';
import { RING_R, bodyBoxes, wrap } from '../src/roundabout.js';
import { mulberry32 } from '../src/util.js';
import { hillOf } from '../src/futureRoad.js';
import { touch } from './lib/boxes.js';

const argv = process.argv.slice(2);
const flags = Object.fromEntries(argv.filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const pocket = argv.includes('pocket');
const unknown = Object.keys(flags).find((k) => !['seed', 'density', 'min', 'v', 'json'].includes(k)) || argv.find((a) => !a.startsWith('--') && a !== 'pocket');
if (unknown) {
  console.error(`unknown argument ${unknown}`);
  process.exit(2);
}
const seed = Number(flags.seed ?? 1), density = Number(flags.density ?? 6), MIN = Number(flags.min ?? (pocket ? 60 : 12));
if (![seed, density, MIN].every((x) => Number.isFinite(x) && x > 0)) {
  console.error('--seed, --density and --min are positive numbers');
  process.exit(2);
}
CONFIG.nroadDensity = density;

const sim = createSim({ seed, timeOfDay: 'day', scenario: null, nroads: true, rng: mulberry32(seed + 3) }); // (seeded, as splits: a rerun is the same run)
const { player: p, net } = sim;
const bot = new BotDriver('forens', { seed, route: 'nroad' });

const M = { crashes: [], touches: 0, tee: 0, stand: 0, jump: 0, drop: 0, overtakes: 0, still: 0, queueMax: 0, queueStand: 0, rampCars: 0, rampMin: 0 };
const emit = p.emit.bind(p);
p.emit = (type, d) => {
  if (type === 'crash') {
    const near = p.bodies(p).map((o) => ({ o, d: Math.hypot(o.x - p.x, o.z - p.z) })).sort((a, b) => a.d - b.d)[0];
    M.crashes.push({ t: +sim.time.toFixed(1), at: net.at ? `N ${net.at.id}` : 'M', s: Math.round(p.s), lat: +p.lat.toFixed(1), bot: bot.state, strength: +(d.strength ?? 0).toFixed(2), with: near && near.d < 15 ? near.o.car.id : null });
  }
  return emit(type, d);
};
const routes = [];
sim.journal.routeEvent = (e) => { if (e.kind !== 'rebase') routes.push({ t: Math.round(sim.time), kind: e.kind, onto: e.onto ?? null, role: e.role ?? null }); };

/** Every ring that is simulated, with its clock and the front car of each arm's queue. */
function* rings() {
  for (const ln of net.nodes.values()) if (ln.ring) yield { ring: ln.ring, t: net.time };
  for (const jt of sim.rings.values()) for (const ring of jt.rings) yield { ring, t: jt.time };
}
function* queue(ring, arm) {
  // the cars on their way in, from the line back: { car, d } metres to the line
  if (arm.link) {
    const tr = arm.link.inTr;
    for (const car of tr.vehicles) yield { car, d: arm.link.dist(tr.dir * car.u) - arm.arc.D + arm.eLine - car.len / 2 };
  } else for (const car of ring.inCars) if (car.arm === arm) yield { car, d: arm.eLine - car.len / 2 - car.e };
}

const waits = new Map(); // car -> { free, blocked } seconds standing at the line
const done = { free: [], blocked: [] };
const stand = new Map(), queued = new Map(), signals = [], onRing = new Map();
const dest = {}; // role -> { got, want }
const roleOf = (arm) => (arm.link ? arm.link.arm.role : arm.key);
const order = new Map(); // traffic -> the cars' order
const buckets = [];
const ramped = new WeakSet(), known = new WeakMap(); // (ring -> when we first saw it)

/** A car in a few words, for --v. */
const what = (c) => `${c.id} ${c.type} ${c.leg || 'road'}${c.leg === 'ring' ? ` ${c.entry.key}→${c.exit.key} ${c.travel.toFixed(1)}/${c.dExit.toFixed(1)}` : ''} ${(c.v * 3.6).toFixed(0)} km/h`;

function look(dt) {
  for (const { ring } of rings()) {
    const cars = new Set(ring.cars);
    for (const c of ring.cars) {
      let r = onRing.get(c);
      if (!r || r.ring !== ring) {
        // it just went in: its wait, and where it is going
        onRing.set(c, (r = { ring, sig: 0, left: false }));
        // (a node that wakes up has cars on its ring already: those we did not see come in)
        if (c.travel > 0 || !(sim.time - known.get(ring) > 3)) {
          r.left = true;
          continue;
        }
        const w = waits.get(c);
        waits.delete(c);
        if (w && w.blocked) done.blocked.push(w.blocked);
        else done.free.push(w ? w.free : 0);
        const cand = ring.exits(c.entry.key), tot = cand.reduce((s, a) => s + a.w, 0);
        for (const a of cand) (dest[roleOf(a)] ||= { got: 0, want: 0 }).want += a.w / tot;
        dest[roleOf(c.exit)].got++;
      }
      if (c.travel < c.dExit) {
        if (c.indicator === 1) r.sig += dt;
      } else if (!r.left) {
        r.left = true;
        signals.push(r.sig);
        if (flags.v && r.sig < 1) console.log(`  ${sim.time.toFixed(1)} s: car ${c.id} (${c.type}) signalled ${r.sig.toFixed(1)} s, ${c.entry.key} → ${c.exit.key}, ${c.travel.toFixed(0)} m round, ${Math.hypot(ring.c.x - p.x, ring.c.z - p.z).toFixed(0)} m from you`);
      }
      if (c.travel > 0 && c.travel < c.dExit && c.v < 0.3) {
        const n = (stand.get(c) || 0) + dt;
        stand.set(c, n);
        M.stand = Math.max(M.stand, n);
        if (flags.v && n > 1 && n - dt <= 1) console.log(`  ${sim.time.toFixed(1)} s: ${what(c)} stands, ${Math.hypot(ring.c.x - p.x, ring.c.z - p.z).toFixed(0)} m from you; on the ring: ${ring.cars.filter((o) => o !== c).map((o) => `${what(o)} ${(wrap(ring.phi(o) - ring.phi(c)) * RING_R).toFixed(0)} m on`).join(', ')}${ring.player ? `, you ${(wrap(ring.player.phi - ring.phi(c)) * RING_R).toFixed(0)} m on` : ''}`);
      } else stand.delete(c);
    }
    if (!known.has(ring)) known.set(ring, sim.time);
    for (const [c, r] of onRing) if (r.ring === ring && !cars.has(c)) onRing.delete(c);
    for (const arm of ring.list) {
      if (!arm.inn) continue;
      const q = [...queue(ring, arm)].filter((x) => x.d < 200).sort((a, b) => a.d - b.d);
      const front = q[0];
      if (front && front.d < 3 && front.car.v < 0.5) {
        // anyone on the ring who still comes by this entry, within some 45 m of it (you too)?
        const inWay = [...ring.cars, ...(ring.player ? [ring.player] : [])].some((o) => (o.isPlayer || o.travel < o.dExit) && wrap(arm.phiIn - ring.phi(o)) * RING_R < 45);
        const w = waits.get(front.car) || { free: 0, blocked: 0 };
        w[inWay ? 'blocked' : 'free'] += dt;
        waits.set(front.car, w);
      }
      let n = 0, back = -Infinity;
      for (const x of q) {
        if (x.car.v > 1 || (n && x.d - back > 25)) break;
        n++;
        back = x.d;
      }
      M.queueMax = Math.max(M.queueMax, n);
      // (a queue that does not move at all)
      const id = `${Math.round(ring.c.x)}:${arm.key}`, moving = n < 2 || q.slice(0, n).some((x) => x.car.v > 0.3);
      const s = moving ? 0 : (queued.get(id) || 0) + dt;
      queued.set(id, s);
      M.queueStand = Math.max(M.queueStand, s);
      if (flags.v && s > 20 && s - dt <= 20) console.log(`  ${sim.time.toFixed(1)} s: a queue of ${n} at ${roleOf(arm)} (${id}) has not moved for 20 s, ${Math.hypot(ring.c.x - p.x, ring.c.z - p.z).toFixed(0)} m from you; first ${what(front.car)} ${front.d.toFixed(1)} m from its line; on the ring: ${ring.cars.map(what).join(', ')}${ring.player ? ', you' : ''}`);
    }
  }
  // nobody passes anybody on an N-road (F-48 nroad C: at a hill, cars overtake between m - 226 and m + 247;
  // the cars in that stretch are skipped)
  for (const l of net.live.values()) for (const tr of Object.values(l.tr)) {
    const h = hillOf(l.edge), m = h ? tr.dir * h.c : null;
    const now = tr.vehicles.filter((c) => m == null || c.u < m - 226 || c.u > m + 247).sort((a, b) => a.u - b.u), was = order.get(tr);
    if (was) {
      const at = new Map(now.map((c, i) => [c, i]));
      let last = -1;
      for (const c of was) {
        const i = at.get(c);
        if (i == null) continue;
        if (i < last) M.overtakes++;
        last = i;
      }
    }
    order.set(tr, now);
  }
  for (const tr of order.keys()) if (![...net.live.values()].some((l) => l.tr[1] === tr || l.tr[-1] === tr)) order.delete(tr);
  // the on-ramps, while a motorway is awake
  if (!net.asleep) {
    const tr = net.away ? net.home.traffic : sim.traffic;
    for (const jt of sim.rings.values()) if (jt.ramp()) M.rampMin += dt / 60;
    for (const v of tr.vehicles) if (v.ramp && v.entry && !ramped.has(v)) {
      ramped.add(v);
      M.rampCars++;
    }
  }
}

function touches() {
  const boxes = [];
  net.eachCar((car, poseAt) => { if (car.type !== 'bike' && car.type !== 'tractor') bodyBoxes(car, poseAt, boxes); });
  boxes.sort((a, b) => a.x - b.x);
  for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length && boxes[b].x - boxes[a].x < 14; b++) {
    if (boxes[a].car !== boxes[b].car && Math.abs(boxes[a].z - boxes[b].z) < 14 && touch(boxes[a], boxes[b])) {
      // (lorries meeting at a T-junction's mouth: F-84, counted by itself)
      if ([boxes[a], boxes[b]].some((o) => o.car.leg === 'tee') && [boxes[a], boxes[b]].every((o) => o.car.type === 'truck')) M.tee++;
      else M.touches++;
      if (flags.v) console.log(`  ${sim.time.toFixed(1)} s: touching ${what(boxes[a].car)} | ${what(boxes[b].car)}, ${Math.hypot(boxes[a].x - p.x, boxes[a].z - p.z).toFixed(0)} m from you`);
    }
  }
}

let n = 0, last = null, still = 0, told = 0;
const started = Date.now();
advanceDrive(sim, {
  bot, perception: new Perception(), until: MIN * 60,
  onStep: (s, dt, t) => {
    if (last) {
      M.jump = Math.max(M.jump, Math.hypot(p.x - last.x, p.z - last.z) - p.v * dt);
      if (Math.abs(p.y - last.y) > 0.12) M.drop++;
    }
    last = { x: p.x, y: p.y, z: p.z };
    still = p.v < 0.3 ? still + dt : 0;
    M.still = Math.max(M.still, still);
    if (flags.v && still > 15 && still - dt <= 15) console.log(`  ${t.toFixed(0)} s: you have stood for 15 s, ${bot.state} ${net.at ? `N ${net.at.id}` : 'motorway'} s ${p.s.toFixed(0)} lat ${p.lat.toFixed(1)} y ${p.y.toFixed(1)}, on ${bot.nroad.seen?.way?.on}, ${p.leader ? `${p.leaderGap.toFixed(0)} m behind ${what(p.leader)}` : 'nobody ahead'}, ${[...sim.rings.values()].map((j) => `junction at ${(p.s - j.j?.sBridge).toFixed(0)}`).join(' ')}`);
    if (++n % 6 === 0) look(6 * dt);
    if (n % 12 === 0 && net.away) touches();
    if (net.away) {
      const b = (buckets[Math.floor(t / 600)] ||= { cars: 0, target: 0 });
      b.cars += net.count() * dt;
      b.target += net.target() * dt;
    }
    for (; flags.v && told < bot.nroad.stats.arms.length; told++) {
      const a = bot.nroad.stats.arms[told];
      console.log(`  ${t.toFixed(0)} s: ${a.kind}, took ${a.to === 'ramp' ? 'the on-ramp of ' : ''}${a.num || (a.small ? 'a small road' : a.to)}`);
    }
  },
});

const med = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);
const pct = (a, q) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] : 0);
const st = bot.nroad.stats;
const ringsDone = st.arms.filter((a) => a.kind === 'ring').length;
const share = buckets.map((b) => (b ? b.cars / b.target : null));
const first = share.find((x) => x != null);
// motorway → N-road → motorway: an exit taken, and later down an on-ramp
const trips = Math.min(st.exits, st.motorways);
const out = {
  seed, density, min: MIN, nodes: st.nodes, rings: ringsDone, trips, otherMotorways: routes.filter((r) => r.kind === 'other-motorway').length,
  crashes: M.crashes.length, touches: M.touches, tee: M.tee, stand: M.stand, jump: M.jump, drop: M.drop, overtakes: M.overtakes, still: M.still,
  waitFree: med(done.free), waitBlocked: med(done.blocked), blocked: done.blocked.length, entered: done.free.length + done.blocked.length,
  queueMax: M.queueMax, queueStand: M.queueStand,
  sigMin: Math.min(...signals), sigMed: med(signals), sigShort: signals.filter((x) => x < 1).length, signals: signals.length,
  botSigMin: st.signals.length ? Math.min(...st.signals) : null, botWaitMax: Math.max(0, ...st.waits),
  dest, rampPerMin: M.rampMin ? M.rampCars / M.rampMin : null, share, first, buckets: buckets.map((b) => b ?? null), crashList: M.crashes, routes,
};

const fails = [];
const need = (ok, m) => ok || fails.push(m);
need(!out.crashes, `${out.crashes} collisions: ${JSON.stringify(M.crashes.slice(0, 4))}`);
need(!out.touches, `cars inside each other in ${out.touches} looks`);
need(out.stand <= 2, `a car stood ${out.stand.toFixed(1)} s on a ring`);
need(out.waitFree <= 0.5, `the median wait with nobody in the way is ${out.waitFree.toFixed(1)} s`);
need(!out.sigShort, `${out.sigShort} of ${out.signals} cars signalled for under a second before leaving`);
need(out.botSigMin == null || out.botSigMin >= 1, `the bot signalled for only ${out.botSigMin?.toFixed(1)} s`);
need(!out.overtakes, `${out.overtakes} overtakes on an N-road`);
need(out.jump <= 0.05 && !out.drop, `your car jumped ${(out.jump * 100).toFixed(1)} cm, and ${out.drop} times in height`);
need(out.queueStand <= 30, `a queue stood still for ${out.queueStand.toFixed(0)} s`);
if (pocket) {
  need(out.rings >= 15, `only ${out.rings} roundabouts`);
  need(trips >= 1, 'no trip motorway → N-road → motorway');
  // (some 20 cars that come at random: one drive's ten minutes swing by more than 10% on
  // their own. `nroadsuite -- pocket` holds four drives together to the plan's 10%)
  share.forEach((x, i) => need(x == null || Math.abs(x - 1) <= 0.2, `minutes ${i * 10}–${i * 10 + 10}: the window holds ${(100 * x).toFixed(0)}% of its target`));
}
out.fails = fails;
if (flags.json) console.log(`JSON ${JSON.stringify(out)}`);
else {
  const f = (x, d = 1) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(d));
  console.log(`N-roads · seed ${seed} · density ${density} · ${MIN} min (${((Date.now() - started) / 1000).toFixed(0)} s)`);
  console.log(`  the bot: ${st.nodes} nodes, ${ringsDone} of them roundabouts; exits taken ${st.exits}, back on a motorway ${st.motorways}×, another motorway reached ${out.otherMotorways}×; collisions ${out.crashes}; longest standstill ${f(M.still, 0)} s; signals ≥ ${f(out.botSigMin)} s before leaving`);
  console.log(`  ${routes.map((r) => `${r.kind}${r.onto ? ` ${r.onto}` : ''}`).join(' → ')}`);
  console.log(`  give-way lines: ${out.entered} cars, ${out.blocked} had to wait (median ${f(out.waitBlocked)} s), the others ${f(out.waitFree)} s; longest queue ${out.queueMax}, longest it stood still ${f(out.queueStand, 0)} s`);
  console.log(`  on the rings: longest stand ${f(out.stand)} s, right indicator ${f(out.sigMed)} s before leaving (5% under ${f(pct(signals, 0.05))}, least ${f(out.sigMin)}), overtakes ${out.overtakes}, touching ${out.touches}${out.tee ? `, and lorries at a T-junction ${out.tee} (F-84)` : ''}`);
  console.log(`  where they go: ${Object.entries(dest).map(([k, d]) => `${k} ${d.got} (weights: ${d.want.toFixed(0)})`).join(', ')}`);
  console.log(`  on-ramps: ${f(out.rampPerMin)} cars a minute (rampPerMin ${CONFIG.rampPerMin}); window ${share.map((x) => (x == null ? '–' : `${(100 * x).toFixed(0)}%`)).join(' ')} of its target per 10 min; biggest jump ${(100 * M.jump).toFixed(1)} cm`);
  for (const m of fails) console.log(`  FAIL ${m}`);
  if (!fails.length) console.log('  all targets met');
}
process.exit(fails.length ? 1 : 0);
