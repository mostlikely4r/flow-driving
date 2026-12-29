// F-31 step 1: does the N-road hold together? Drives a car off the motorway and
// along the N-roads without a screen, taking a different arm each time.
//
// (Step 1's probe: its own simple driver, on N-roads that never reach another motorway.
// `npm run nroads` is the one with the bot, the counts and the way back.)
//
//   npm run nroadprobe             three seeds, five nodes each, and one trip back to the motorway
//   npm run nroadprobe -- seeds=3 nodes=8 v=1
//
// Fails on: a jump of the car, a collision, a car standing on a ring, two cars
// inside each other, a car that appears or goes in sight, or a window that
// does not fill again after a node is left behind.
import { CONFIG } from '../src/config.js';
import { createSim, stepSim, drainEvents, placeOnNroad } from '../src/session.js';
import { Traffic } from '../src/traffic.js';
import { junction, exitPath, rampPath } from '../src/junctions.js';
import { laneLat } from '../src/layout.js';
import { ringOf, RING } from '../src/junctionDrive.js';
import { RING_R, arcFor, bodyBoxes, wrap } from '../src/roundabout.js';
import { NCLASS } from '../src/nroad.js';
import { KMH, clamp, wrapAngle, mulberry32 } from '../src/util.js';
import { steerCurvature } from '../src/player.js';
import { steerKeys } from './lib/keys.js';
import { touch } from './lib/boxes.js';

CONFIG.nroadBack = false;
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const seeds = String(args.seeds || '1,2,3').split(',').map(Number);
const NODES = Number(args.nodes || 5);
const verbose = args.v != null;
const failures = [];
const fail = (m) => failures.length < 40 && failures.push(m);

/** The gamepad's stick for a heading error: about the same curve at every speed. */
function stick(err, v) {
  const kappa = 0.28 * err * Math.max(1, 8 / Math.max(4, v)) * Math.min(1, 64 / Math.max(64, v * v));
  const share = Math.min(1, Math.abs(kappa) / steerCurvature(1, v, true));
  return -Math.sign(err) * Math.pow(share, 1 / 1.7); // (player.js bends the stick's travel by 1.7)
}

function drive(seed, keys) {
  const sim = createSim({ seed, timeOfDay: 'day', scenario: 'nroad' });
  const { player: p, road } = sim;
  const onc = new Traffic({ dir: -1, density: CONFIG.oncomingDensity, ahead: 2100, behind: 350, seed: seed + 2, limitKmh: 100, spawnBehind: false });
  sim.oncoming = onc;
  onc.initialFill(p.s, null);
  const net = sim.net;
  const J = junction(0);
  const rng = mulberry32(seed * 7 + 1);
  // the first part: the motorway, the exit, the near ring, and out along the N-road
  const wp = [];
  const add = (x, z, kmh) => wp.push({ x, z, kmh });
  const atS = (s, lat, kmh) => {
    const w = road.toWorld(s, lat, {});
    add(w.x, w.z, kmh);
  };
  for (let s = p.s + 30; s < J.exitGore - 20; s += 25) atS(s, laneLat(s > J.exitStart + 60 ? -1 : 0), 100);
  for (let s = J.exitGore + 5; s <= J.sBridge - 34; s += 6) atS(s, exitPath(J, s).lat, s < J.exitGore + 120 ? 65 : 45);
  const T = { t: 0, node: 0, arms: [], cls: new Set(), maxJump: 0, crashes: 0, stand: 0, touches: 0, away: null, tees: 0, fills: [], yaw: 0, pops: 0 };
  const ringPath = (c, from, to) => {
    // in along the arm's lane, round, and out
    const a = arcFor(from.off), b = arcFor(to.off);
    const R = 12;
    const inn = (e) => c.ring.inPose(from, e), out = (e) => c.ring.outPose(to, e);
    for (let e = -8; e < a.A; e += 2) { const q = inn(e); add(q.x, q.z, 26); }
    const span = wrap(to.phiOut - from.phiIn);
    for (let d = 0; d < span * RING_R; d += 2) {
      const f = from.phiIn + d / RING_R;
      add(c.ring.c.x + Math.sin(f) * RING_R, c.ring.c.z + Math.cos(f) * RING_R, 25);
    }
    for (let e = 0; e < b.A + 25; e += 2) { const q = out(e); add(q.x, q.z, 32); }
  };
  let planned = null; // the node whose way through is planned
  let i = 0;
  let lastY = p.y;
  let lastX = p.x, lastZ = p.z, lastYaw = p.yaw;
  const stand = new Map();
  const dt = 1 / 60;
  let shortT = 0;
  let recover = null;
  let hold = false; // waiting at a give-way line
  let waitT = 0;
  let committed = null; // the line you are past stopping for
  const seen = new Set();
  while (T.t < 1800 && T.node < NODES) {
    // ---- plan the way through the next node
    let target;
    if (!net.away) {
      const jt = sim.rings.get(0);
      if (jt && planned !== jt && p.s > J.exitGore) {
        planned = jt;
        ringPath({ ring: jt.near }, jt.near.arms.exit, jt.near.arms.local);
      }
      while (i < wp.length - 1 && Math.hypot(wp[i].x - p.x, wp[i].z - p.z) < clamp(5 + p.v * 0.75, 6, 26)) i++;
      target = wp[i];
      const d = J.sBridge - p.s;
      hold = jt && Math.abs(p.lat - ringOf(J, 1).lat) < 8 && d > 18 && d < 60
        ? { ring: jt.near, arm: jt.near.arms.exit, e: jt.near.arms.exit.arc.D - Math.hypot(p.x - jt.near.c.x, p.z - jt.near.c.z), t: jt.time } : null;
    } else {
      if (T.away == null) {
        T.away = T.t;
        planned = null;
        wp.length = 0;
        i = 0;
      }
      const E = net.at, C = E.C;
      const node = p.dir > 0 ? E.b : E.a;
      const d = p.dir > 0 ? E.L - p.s : p.s;
      const ln = net.nodes.get(node);
      if (ln && planned !== ln && d < 90) {
        planned = ln;
        wp.length = 0;
        i = 0;
        const from = ln.links.find((k) => k.live.edge === E && k.end === (p.dir > 0 ? 1 : 0));
        // a different kind of arm each time, never back
        const kinds = ['on', 'minor', 'cross', 'on', 'cross', 'minor'];
        const want = kinds[(T.node + seed) % kinds.length];
        const others = ln.links.filter((k) => k !== from);
        const to = others.find((k) => k.arm.role === want) || others[Math.floor(rng() * others.length)];
        T.arms.push(`${node.type === 'tjunction' ? 'T:' : ''}${to.arm.role}(${to.edge.num || 'minor'})`);
        T.cls.add(to.edge.cls);
        if (ln.ring) ringPath(ln, from.ringArm, to.ringArm);
        else {
          T.tees++;
          const path = to === ln.tee.L ? ln.tee.paths.left : ln.tee.paths.right;
          for (let s = -6; s < path.len + 25; s += 1.5) { const q = path.at(s); add(q.x, q.z, s < path.len ? 20 : 35); }
        }
      }
      const inNode = planned && (planned.ring || planned.tee) && i < wp.length - 1 && wp.length;
      if (inNode && (d < 32 || i > 0 || (p.drive && p.drive.ring))) {
        while (i < wp.length - 1 && Math.hypot(wp[i].x - p.x, wp[i].z - p.z) < clamp(3 + p.v * 0.55, 4, 14)) i++;
        target = wp[i];
        if (i >= wp.length - 2) {
          wp.length = 0;
          i = 0;
          T.node++;
          planned = 'done';
          recover = { t: T.t, node: T.node };
        }
      } else {
        // along the lane
        const ahead = p.s + p.dir * clamp(6 + p.v * 0.8, 8, 26);
        const w = E.line.toWorld(ahead, p.dir * C.off, {});
        const bend = E.bends.some((b) => (p.dir > 0 ? p.s > b.s0 - 90 && p.s < b.s1 : p.s < b.s1 + 90 && p.s > b.s0));
        target = { x: w.x, z: w.z, kmh: Math.min(bend ? 60 : C.limit, d < 260 && planned !== 'done' ? Math.max(28, d * 0.33) : 200) };
        if (planned === 'done' && d > 150) planned = null;
      }
      const k = ln && ln.links.find((q) => q.live.edge === E && q.end === (p.dir > 0 ? 1 : 0));
      hold = ln && k && d < 70 && d > (ln.tee ? 8.2 : 18.4) && !(p.drive && p.drive.ring)
        ? (ln.ring ? { ring: ln.ring, arm: k.ringArm, e: k.ringArm.arc.D - d, t: net.time } : { tee: ln.tee, d }) : null;
    }
    // ---- drive to it
    const err = wrapAngle(Math.atan2(target.x - p.x, target.z - p.z) - p.yaw);
    let want = target.kmh * KMH;
    const me = { len: p.len, v: p.v, T: 1.2 };
    let stopAt = Infinity;
    if (!hold) committed = null;
    if (hold && hold.ring) {
      const dl = hold.arm.eLine - p.len / 2 - hold.e;
      // (as the other drivers: once it is too late to stop, and the ring was clear, you go)
      if (committed !== hold.arm) {
        if (!hold.ring.clear(hold.arm, me, Math.max(0, dl), hold.t)) stopAt = Math.max(0, dl - 0.4);
        else if (dl < Math.max(0.8, (p.v * p.v) / 8)) committed = hold.arm;
      }
    } else if (hold && hold.tee) {
      const dl = hold.d - 7.5 - p.len / 2;
      const turn = T.arms.length && wp.length && planned.tee ? (wp[wp.length - 1] && Math.hypot(wp[wp.length - 1].x - hold.tee.paths.left.q.x, wp[wp.length - 1].z - hold.tee.paths.left.q.z) < 40 ? 'left' : 'right') : 'left';
      const keep = hold.tee.player;
      hold.tee.player = null;
      if (committed !== hold.tee) {
        if (!hold.tee.clear(me, turn, net.time)) stopAt = Math.max(0, dl - 0.4);
        else if (dl < Math.max(0.8, (p.v * p.v) / 8)) committed = hold.tee;
      }
      hold.tee.player = keep;
    }
    // (with keys: off the ring at the speed you took it, as the keyboard's circle asks)
    if (keys && target.kmh <= 32) want = Math.min(want, 25 * KMH);
    if (stopAt < 60) want = Math.min(want, Math.sqrt(2 * 2.5 * stopAt));
    // the car ahead, in the lane or on the ring
    let gap = p.leader ? p.leaderGap : Infinity, vL = p.leader ? p.leader.v : 0;
    if (!p.leader || (p.drive && p.drive.ring)) {
      const f = [Math.sin(p.yaw), Math.cos(p.yaw)];
      for (const o of p.bodies(p)) {
        const dx = o.x - p.x, dz = o.z - p.z;
        const a = dx * f[0] + dz * f[1], c = dx * -f[1] + dz * f[0];
        if (a < 1 || a > 24 || Math.abs(c + (err * a) / 2) > 2.3 || Math.cos(o.yaw - p.yaw) < 0) continue;
        const g = a - (o.len + p.len) / 2;
        if (g < gap) { gap = g; vL = o.car.v; }
      }
    }
    const rg = net.away ? planned && planned.ring : planned && planned.near;
    if (rg && rg.player) {
      for (const o of rg.cars) {
        const da = wrap(rg.phi(o) - rg.player.phi) * RING_R;
        if (o.travel > o.dExit + 5 || da > 26) continue;
        const g = da - (o.len + p.len) / 2;
        if (g < gap) { gap = g; vL = o.v; }
      }
    }
    if (gap < 80) want = Math.min(want, Math.max(0, vL + (gap - 3 - p.v * 1.2) * 0.35));
    const dv = want - p.v;
    const ctl = { steer: keys ? steerKeys(p, target) : stick(err, p.v), throttle: clamp(dv / 3, 0, 1), brake: clamp(-dv / 5, 0, 0.9), analog: !keys };
    p.cc.on = false;
    stepSim(sim, dt, ctl);
    T.t += dt;
    for (const ev of drainEvents(sim)) if (ev.type === 'crash') {
      T.crashes++;
      const hit = p.bodies(p).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      if (verbose && hit) console.log('  hit box', JSON.stringify({ dx: +(hit.x - p.x).toFixed(2), dz: +(hit.z - p.z).toFixed(2), yaw: +hit.yaw.toFixed(2), len: hit.len, w: hit.width, me: +p.yaw.toFixed(2), entry: hit.car.entry?.key, exit: hit.car.exit?.key, eh: hit.car.entry?.h, phi: +(hit.car.entry ? wrap(hit.car.entry.phiIn + hit.car.travel / RING_R) : 0).toFixed(2) }), net.at && net.nodes.size ? [...net.nodes.values()].map((n) => (Math.atan2(p.x - n.node.x, p.z - n.node.z)).toFixed(2) + '@' + Math.hypot(p.x - n.node.x, p.z - n.node.z).toFixed(1)).join(' ') : '');
      if (verbose) console.log(`  ${hit ? desc(hit.car, net) : ''} crash t ${T.t.toFixed(1)} edge ${net.at?.id} s ${p.s.toFixed(0)} lat ${p.lat.toFixed(1)} v ${(p.v / KMH).toFixed(0)} node ${T.node} ${T.arms.at(-1)}`);
    }
    // ---- checks
    const jump = Math.hypot(p.x - lastX, p.z - lastZ) - p.v * dt;
    if (jump > T.maxJump) T.maxJump = jump;
    if (verbose && jump > 0.05) console.log(`  jump ${(jump * 100).toFixed(0)} cm t ${T.t.toFixed(1)} edge ${net.at?.id} s ${p.s.toFixed(1)} lat ${p.lat.toFixed(1)} v ${(p.v / KMH).toFixed(0)} y ${p.y.toFixed(2)} kind ${p.drive?.kind}`);
    T.yaw = Math.max(T.yaw, Math.abs(wrapAngle(p.yaw - lastYaw)));
    if (Math.abs(p.y - lastY) > 0.12) { T.drop = (T.drop || 0) + 1; if (verbose) console.log(`  drops ${(p.y - lastY).toFixed(2)} m at edge ${net.at?.id} s ${p.s.toFixed(1)} lat ${p.lat.toFixed(1)}`); }
    lastY = p.y;
    lastX = p.x; lastZ = p.z; lastYaw = p.yaw;
    if (p.v < 0.5) waitT += dt; else waitT = 0;
    if (waitT > 90) { fail(`seed ${seed}: the car stood still for 90 s at node ${T.node} (${T.arms.at(-1)}), s ${p.s.toFixed(0)} lat ${p.lat.toFixed(1)}`); break; }
    for (const jt of sim.rings.values()) for (const r of jt.rings) for (const c of r.all()) seen.add(c.id);
    if (args.trace && T.t > +args.trace && T.t < +args.trace + 30 && Math.round(T.t / dt) % 30 === 0) console.log(`t ${T.t.toFixed(1)} v ${(p.v / KMH).toFixed(0)} s ${p.s.toFixed(1)} lat ${p.lat.toFixed(1)} want ${(want / KMH).toFixed(0)} stop ${stopAt.toFixed(1)} gap ${gap.toFixed(1)} err ${err.toFixed(2)} wp ${i}/${wp.length} hold ${!!hold} kind ${p.drive?.kind}`);
    if (!net.away) continue;
    const boxes = [];
    let count = 0;
    const now = new Set();
    net.eachCar((car, poseAt, tr) => {
      if (car.type === 'bike' || car.type === 'tractor') return; // (the parallel road's)
      count++;
      const q = poseAt(0);
      now.add(car.id);
      if (!seen.has(car.id) && T.away != null && T.t > T.away + 1) {
        const dd = Math.hypot(q.x - p.x, q.z - p.z);
        T.nearest = Math.min(T.nearest ?? 1e9, dd);
        if (dd < 300) { T.pops++; if (verbose) console.log(`  appears at ${dd.toFixed(0)} m, t ${T.t.toFixed(1)}`); }
      }
      if (Math.hypot(q.x - p.x, q.z - p.z) < 700) bodyBoxes(car, poseAt, boxes);
      if (!tr && car.leg === 'ring' && car.travel > 0) {
        if (car.v < 0.3) {
          const n = (stand.get(car) || 0) + dt;
          stand.set(car, n);
          if (n > T.stand) T.stand = n;
          if (verbose && n > 1 && n - dt <= 1) console.log(`  stands: ${desc(car, net)} ${Math.hypot(q.x - p.x, q.z - p.z).toFixed(0)} m from us (v ${(p.v * 3.6).toFixed(0)}, ring ${!!p.drive?.ring})${standers(net, car)} t ${T.t.toFixed(1)}`);
        } else stand.delete(car);
      }
    });
    for (const id of now) seen.add(id);
    if (Math.round(T.t / dt) % 6 === 0) {
      boxes.sort((a, b) => a.x - b.x);
      for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length && boxes[b].x - boxes[a].x < 14; b++) {
        if (boxes[a].car === boxes[b].car || Math.abs(boxes[a].z - boxes[b].z) > 14) continue;
        if (touch(boxes[a], boxes[b])) {
          T.touches++;
          if (verbose && T.touches % 10 === 1) console.log(`  touch t ${T.t.toFixed(1)} ${desc(boxes[a].car, net)} | ${desc(boxes[b].car, net)}`);
        }
      }
    }
    const share = count / Math.max(1, net.target());
    if (recover) {
      if (share > 0.7) { T.fills.push(T.t - recover.t); recover = null; }
      else if (T.t - recover.t > 60) { fail(`seed ${seed}: 60 s after node ${recover.node} the window holds ${(share * 100).toFixed(0)}% of its cars`); recover = null; }
    }
    T.share = T.share == null ? share : T.share + (share - T.share) * dt / 30;
  }
  const route = sim.journal ? T.arms.join(' → ') : '';
  console.log(`seed ${seed}: ${T.node} nodes in ${(T.t / 60).toFixed(1)} min, ${T.tees} T-junction(s): ${route}`);
  console.log(`  biggest jump ${(T.maxJump * 100).toFixed(1)} cm, collisions ${T.crashes}, touching cars ${T.touches}, longest stand on a ring ${T.stand.toFixed(1)} s, window ${(100 * (T.share ?? 0)).toFixed(0)}% of its target, back in ${T.fills.map((x) => x.toFixed(0)).join('/')} s, nearest car to appear ${T.nearest?.toFixed(0)} m`);
  if (T.node < NODES) fail(`seed ${seed}: only ${T.node} of ${NODES} nodes`);
  if (T.maxJump > 0.05) fail(`seed ${seed}: the car jumped ${(T.maxJump * 100).toFixed(1)} cm in a frame`);
  if (T.drop) fail(`seed ${seed}: the road's height jumped ${T.drop} times`);
  if (T.crashes) fail(`seed ${seed}: ${T.crashes} collisions`);
  // (traffic against traffic is the stick pass's to judge; the keys pass is about your car)
  if (T.touches && !keys) fail(`seed ${seed}: cars inside each other in ${T.touches} looks`);
  if (T.stand > 2) fail(`seed ${seed}: a car stood ${T.stand.toFixed(1)} s on a ring`);
  if (T.pops) fail(`seed ${seed}: ${T.pops} cars appeared within 300 m`);
  return T;
}

/**
 * And back: 1,350 m down the N-road (the motorway asleep), home to the junction,
 * right round its ring to the on-ramp and onto the motorway.
 */
function back(seed, keys) {
  const sim = createSim({ seed, timeOfDay: 'day', scenario: 'nroad' });
  const { player: p, net } = { player: sim.player, net: sim.net };
  const J = junction(0);
  const step = (ctl) => stepSim(sim, 1 / 60, ctl);
  step({ steer: 0, throttle: 0, brake: 0, analog: true });
  const e = placeOnNroad(sim, { s: 1350, dir: -1, kmh: 75 });
  p.cc.on = false;
  let lx = p.x, lz = p.z, ly = p.y, jump = 0, drop = 0, crashes = 0, slept = false, woke = false, home = null, t = 0;
  let wp = null, i = 0;
  for (; t < 260; t += 1 / 60) {
    let tgt, want;
    const jt = sim.rings.get(0);
    if (!wp && jt && net.away && p.s < 70) {
      wp = [];
      const g = jt.near, from = g.arms.local, to = g.arms.ramp;
      for (let q = -30; q < from.arc.A; q += 2) wp.push(g.inPose(from, q));
      for (let d = 0; d < wrap(to.phiOut - from.phiIn) * RING_R; d += 2) wp.push({ x: g.c.x + Math.sin(from.phiIn + d / RING_R) * RING_R, z: g.c.z + Math.cos(from.phiIn + d / RING_R) * RING_R });
      for (let q = 0; q < to.arc.A; q += 2) wp.push(g.outPose(to, q));
      for (let s = J.sBridge + to.arc.D + 4; s < J.s0 + 150; s += 6) wp.push({ ...sim.road.toWorld(s, s < J.s0 ? rampPath(J, s).lat : laneLat(-1), {}) });
    }
    if (wp) {
      while (i < wp.length - 1 && Math.hypot(wp[i].x - p.x, wp[i].z - p.z) < clamp(3 + p.v * 0.55, 4, 14)) i++;
      tgt = wp[i];
      want = home == null || p.s < J.sBridge + 40 ? 24 : 70;
      if (jt && jt.near.player == null && net.away && p.s > 20) {
        const dl = jt.near.arms.local.eLine - p.len / 2 - (jt.near.arms.local.arc.D - p.s);
        if (dl > -0.4 && dl < 25 && !jt.near.clear(jt.near.arms.local, { len: p.len, v: p.v, T: 1.2 }, Math.max(0, dl), jt.time)) want = Math.min(want, Math.sqrt(5 * Math.max(0, dl - 0.4)) * 3.6);
      }
      if (i >= wp.length - 1) break;
    } else {
      tgt = e.line.toWorld(p.s - clamp(6 + p.v * 0.8, 8, 26), -e.C.off, {});
      want = Math.min(75, Math.max(26, (p.s - 40) * 0.33));
    }
    if (p.leader && p.leaderGap < 80) want = Math.min(want, Math.max(0, p.leader.v + (p.leaderGap - 3 - p.v * 1.2) * 0.35) * 3.6);
    if (jt && jt.near.player) for (const o of jt.near.cars) {
      const g = wrap(jt.near.phi(o) - jt.near.player.phi) * RING_R - (o.len + p.len) / 2;
      if (o.travel < o.dExit + 5 && g < 20) want = Math.min(want, Math.max(0, o.v + (g - 3 - p.v * 1.2) * 0.35) * 3.6);
    }
    const err = wrapAngle(Math.atan2(tgt.x - p.x, tgt.z - p.z) - p.yaw), dv = want * KMH - p.v;
    step({ steer: keys ? steerKeys(p, tgt) : stick(err, p.v), throttle: clamp(dv / 3, 0, 1), brake: clamp(-dv / 5, 0, 0.9), analog: !keys });
    for (const ev of drainEvents(sim)) if (ev.type === 'crash') crashes++;
    jump = Math.max(jump, Math.hypot(p.x - lx, p.z - lz) - p.v / 60);
    drop = Math.max(drop, Math.abs(p.y - ly));
    lx = p.x; lz = p.z; ly = p.y;
    if (net.asleep) slept = true;
    else if (slept) woke = true;
    if (home == null && !net.away) home = sim.traffic.vehicles.length;
  }
  console.log(`seed ${seed}: back to the motorway in ${t.toFixed(0)} s: slept ${slept}, woke ${woke}, ${home} cars there on arrival, now at s ${p.s.toFixed(0)} lat ${p.lat.toFixed(1)}; biggest jump ${(jump * 100).toFixed(1)} cm, biggest height step ${(drop * 100).toFixed(0)} cm, collisions ${crashes}`);
  if (!slept || !woke || !home || home < 40) fail(`seed ${seed}: the motorway did not wake up filled (${home} cars)`);
  if (net.away || p.s < J.s0) fail(`seed ${seed}: did not get back onto the motorway`);
  if (jump > 0.05 || drop > 0.12) fail(`seed ${seed}: a jump on the way back (${(jump * 100).toFixed(0)} cm, height ${(drop * 100).toFixed(0)} cm)`);
  if (crashes) fail(`seed ${seed}: ${crashes} collisions on the way back`);
}

function standers(net, car) {
  for (const n of net.nodes.values()) if (n.ring && n.ring.cars.includes(car)) return '\n    ring: ' + n.ring.cars.map((c) => `${desc(c, net)} phi ${wrap(n.ring.phi(c)).toFixed(2)} len ${c.len}`).join(' | ') + ' tail ' + JSON.stringify(car.exit.link?.tail());
  return '';
}

function desc(c, net) {
  return `${c.type}#${c.id} ${c.leg || 'road'} v ${(c.v * 3.6).toFixed(0)}${c.travel != null && c.leg ? ` travel ${c.travel.toFixed(1)}/${(c.dExit ?? 0).toFixed(1)}` : ''}`;
}

const t0 = Date.now();
const classes = new Set();
let tees = 0;
const DRIVERS = args.keys === '1' ? [true] : args.keys === '0' ? [false] : [false, true];
for (const keys of DRIVERS) for (const s of seeds) {
  if (s === seeds[0]) console.log(keys ? '\nsteering with keys (F-72)' : 'steering with a stick');
  back(s, keys);
  const T = drive(s, keys);
  for (const c of T.cls) classes.add(c);
  tees += T.tees;
}
if (seeds.length > 1 && (!classes.has('N-minor') || !tees)) fail('no seed drove a minor road to its T-junction');
console.log(`\n${failures.length ? 'FAIL' : 'PASS'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
for (const f of failures) console.log('  ' + f);
process.exit(failures.length ? 1 : 0);
