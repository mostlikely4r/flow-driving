// F-48, the high land, build C: the N-roads on the far land's map (src/farRoads.js, src/farGround.js), without
// a browser. The table is in docs/specs/F-48-high-land.md.
//  C1 five drives of the bot, each with its own traffic, over four links and a pass, 20 minutes or more: the car
//     and the cars round it are on the road, nothing jumps over a hub, nothing is hit
//  C2 the land meets the road: beside every link every 10 m, and 3 m of room under the guideway
//  C3 following the motorway's number from every hub ends at the junction
//  the junction: from either road of the map back to the motorway's junction, and out again
//  C5 what making a road and filling the picture's land costs
//  C7 off the road: the car is on the land, to 195 m out, and under a bridge as well as on it
//  D5, D7 (build D) you can stand in the viewpoints' lay-bys, and the guardrails hold the car
// Usage: npm run hightest [-- --only=C2] [-- --only=C1 --seed=3]
import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { CONFIG } from '../src/config.js';
import { createSim, advanceDrive, placeOnNroad, stepSim } from '../src/session.js';
import { MAP, MapLine, lineOf, unpack } from '../src/farMap.js';
import { CUT } from '../src/farGround.js';
import { Hills } from '../src/hills.js';
import { woodHere } from '../src/farFields.js';
import { nodeSurface, hubGroundY, N_FIELD_OUT, RAIL } from '../src/nroad.js';
import { ARM_END } from '../src/junctionDrive.js';
import { TUNNEL } from '../src/tunnel.js';
import { Perception } from '../src/perception.js';
import { BotDriver } from '../src/botDriver.js';
import { bodyBoxes } from '../src/roundabout.js';
import { KMH } from '../src/util.js';
import { touch } from './lib/boxes.js';

const arg = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1];
const only = arg('only'), seedArg = Number(arg('seed') || 0);
let failed = 0;
const rule = (name, ok, text) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${text}`); };
const worst = (v = 0) => ({ v, at: '' });
const more = (w, v, at) => { if (v > w.v) { w.v = v; w.at = at; } };
const less = (w, v, at) => { if (v < w.v) { w.v = v; w.at = at; } };
CONFIG.tunnels = CONFIG.highLand = true;
const IDLE = { steer: 0, throttle: 0, brake: 0, analog: false };

/** The game on its own road, with traffic of its own (`seed`), before the far land's junction. */
function game(seed = 1) {
  const sim = createSim({
    seed: CONFIG.seed, timeOfDay: 'day',
    scenario: { lanes: 3, timeOfDay: 'day', seed: CONFIG.seed, density: CONFIG.trafficDensity, fill: true, fillClear: true, junctionDrive: true, nroads: true, player: { s: TUNNEL.openA - 300, lane: 1, kmh: 100 }, vehicles: [] },
  });
  if (!sim.net.highLand()) throw new Error('the map does not lie on this road');
  sim.net.seed = (seed * 7919) >>> 0;
  return sim;
}

// ------------------------------------------------------------------ C1
/** Ways of four links and a pass, the shortest first: [{ ids, from, m }], `from` the hub it starts at. */
function ways(map) {
  const len = map.rows.map((_, id) => lineOf(MAP.links[id], map.frame).L), out = [];
  const walk = (at, ids, been) => {
    if (ids.length === 5) {
      if (ids.some((id) => MAP.links[id].pass)) out.push({ ids, from: been[0], m: ids.reduce((s, id) => s + len[id], 0) });
      return;
    }
    for (const { link, end } of map.arms[at]) {
      const o = end ? link.a : link.b;
      if (!been.includes(o) && MAP.hubs[o].type === 'hub') walk(o, [...ids, link.id], [...been, o]);
    }
  };
  for (const h of MAP.hubs) if (h.type === 'hub') walk(h.id, [], [h.id]);
  return out.sort((a, b) => a.m - b.m);
}

function drive(seed) {
  const sim = game(seed), { net, player: p } = sim, map = net.map, all = ways(map), passes = MAP.links.filter((l) => l.pass).map((l) => l.id);
  // (each seed another pass, and another way over it)
  const mine = all.filter((w) => w.ids.includes(passes[seed % passes.length])), way = mine[Math.min(mine.length - 1, Math.floor(seed / passes.length) * 6)];
  const first = MAP.links[way.ids[0]], dir = first.a === way.from ? 1 : -1;
  placeOnNroad(sim, { link: first.id, s: dir > 0 ? 80 : -80, dir, kmh: 50 });
  const M = { crash: 0, touch: 0, off: 0, t: 0 }, high = worst(), jump = worst(), cars = worst(), done = new Set();
  const emit = p.emit.bind(p);
  p.emit = (type, d) => { if (type === 'crash') M.crash++; return emit(type, d); };
  const id = () => (net.at ? net.at.mapped.link.id : -1);
  const bot = new BotDriver('forens', { seed, route: 'nroad' });
  bot.armWeight = (a, node) => {
    const k = way.ids.indexOf(id()), next = k >= 0 && k < 4 ? way.ids[k + 1] : null;
    const n = map.nodes.find((q) => Math.hypot(q.x - node.x, q.z - node.z) < 2);
    const arm = n && n.hub && n.arms.find((q) => `${Math.round(q.h * 1000)}` === a.key);
    if (arm && next != null && n.arms.some((q) => q.edge.mapped.link.id === next)) return arm.edge.mapped.link.id === next ? 1 : 0;
    return a.sign && a.sign.motorway ? 0 : 1;
  };
  /** How far a height is from the nearest road's own curve, read from the map and not from the edge. */
  const off = (x, y, z) => {
    const m = map.frame.map(x, z);
    return Math.min(...map.ground.around(m.x, m.z, 1).filter((q) => q.d < (q.flat === CUT.hub ? 34 : 5)).map((q) => Math.abs(q.y - y)));
  };
  let last = null, n = 0;
  const end = {};
  try {
    advanceDrive(sim, {
      bot, perception: new Perception(), until: 3600,
      onStep: (sm, dt) => {
        M.t += dt;
        const E = net.at;
        if (!E) throw new Error('back at the motorway');
        done.add(id());
        const where = `link ${id()} at ${p.s.toFixed(0)}`;
        if (p.surface !== 'asphalt') M.off += dt;
        if (p.drive.kind === 'asphalt') {
          more(high, off(p.x, p.y, p.z), where);
          if (last) more(jump, Math.abs(Math.abs(p.y - last.y) - Math.abs(p.v * dt * E.line.gradeAt(p.s))), where);
          last = { y: p.y };
        } else last = null;
        if (++n % 6 === 0) {
          const me = { x: p.x, z: p.z, yaw: p.yaw, len: p.len, width: p.width }, boxes = [];
          net.eachCar((c, poseAt) => {
            const q = poseAt(0), d = Math.hypot(q.x - p.x, q.z - p.z);
            if (d < 30 && c.type !== 'bike') bodyBoxes(c, poseAt, boxes);
            if (n % 60 === 0) more(cars, off(q.x, q.y, q.z), `${where}, ${d.toFixed(0)} m away`);
          });
          if (boxes.some((o) => touch(me, o))) M.touch++;
        }
        if (M.t > 1200 && way.ids.every((q) => done.has(q)) && id() !== way.ids[4]) throw end;
        if (M.t > 1200 && way.ids.slice(0, 4).every((q) => done.has(q)) && id() === way.ids[4] && Math.min(p.s, E.L - p.s) > 600) throw end;
      },
    });
  } catch (err) {
    if (err !== end) throw err;
  }
  return { M, high, jump, cars, done, way };
}
function c1(seed) {
  const { M, high, jump, cars, done, way } = drive(seed), over = way.ids.filter((q) => done.has(q)).length;
  rule(`C1 traffic ${seed}`, over === 5 && !M.crash && !M.touch && M.off < 0.5 && high.v <= 0.01 && jump.v <= 0.02 && cars.v <= 0.01 && M.t >= 1200,
    `${(M.t / 60).toFixed(0)} min over ${way.ids.join(', ')} (${over} of 5) and ${done.size - over} more; your height within ${(high.v * 100).toFixed(2)} cm of the road's (${high.at}), no jump over ${(jump.v * 100).toFixed(2)} cm (${jump.at}); the others' within ${(cars.v * 100).toFixed(2)} cm (${cars.at}); ${M.touch} touches, ${M.crash} crashes, ${M.off.toFixed(1)} s off the asphalt`);
}

// ------------------------------------------------------------------ C2
function c2() {
  const map = game().net.map, g = map.ground, join = worst(), edge = worst(), over = worst(-9), strip = worst(-9), room = worst(99), bank = worst(), w = {};
  let n = 0, ditch = 0, sides = 0;
  for (const l of MAP.links) {
    const e = map.edge(l.id), C = e.C;
    for (let s = 0; s <= e.L; s += 10) {
      if (e.rootD(s) < ARM_END + 76 - (e.root ? e.root.lat : 0)) continue; // (the junction's own works)
      const y = e.roadY(s), under = !!e.bridgeAt(s), nearHub = [[e.a, s], [e.b, e.L - s]].some(([q, d]) => q.hub && d < CUT.hub);
      for (const sg of [1, -1]) {
        const name = `link ${l.id} at ${s} ${sg > 0 ? 'right' : 'left'}`, land = (a) => { e.line.toWorld(s, sg * a, w); return g.at(w.x, w.z); };
        n++;
        if (under) continue;
        sides++;
        if (e.ditchK(s, sg) > 0.5) ditch++;
        more(edge, Math.abs(e.groundY(s, sg * (C.strip + 1e-4)) - e.groundY(s, sg * (C.strip - 1e-4))), name);
        if (!nearHub) more(edge, Math.abs(e.groundY(s, sg * (C.ditch[3] + 1e-4)) - e.groundY(s, sg * (C.ditch[3] - 1e-4))), name);
        land(CUT.out);
        if (e.rootD(s) >= 376 - (e.root ? e.root.lat : 0)) more(join, Math.abs(e.groundY(s, sg * (CUT.out - 1e-4)) - e.landY(w.x, w.z)), name);
        for (let a = 0; a <= CUT.out; a += 1) {
          const h = land(a);
          if (a <= C.ditch[3]) more(over, h - y, name);
          if (a < CUT.out - 0.5 && !nearHub) more(strip, h - e.groundY(s, sg * a), `${name}, ${a} m out`);
        }
        const d = e.groundY(s, sg * 20) - e.groundY(s, sg * 12);
        more(bank, Math.abs(d) / 8, name);
      }
      for (let a = -CUT.out; a <= CUT.out; a += 4) {
        e.line.toWorld(s, a, w);
        const m = map.frame.map(w.x, w.z);
        for (const t of g.around(m.x, m.z, 2)) if (t.d < 8.3 && !(under && Math.abs(a) < 6)) less(room, t.y - e.groundY(s, a), `link ${l.id} at ${s}, ${a} m`);
      }
    }
  }
  for (const t of MAP.guideway.tracks) {
    const q = lineOf(t, map.frame);
    for (let s = 0; s <= q.L; s += 5) for (const a of [-8.3, 0, 8.3]) { q.toWorld(s, a, w); less(room, q.yAt(s) - g.at(w.x, w.z), `track ${t.id} at ${s}`); }
  }
  rule('C2 the land meets the road', join.v <= 0.05 && edge.v <= 0.05, `${n} places: at the asphalt's strip and the ditch's far side ${(edge.v * 100).toFixed(1)} cm (${edge.at}), where the road's own land ends ${(join.v * 100).toFixed(1)} cm (${join.at}); banks up to ${(bank.v * 100).toFixed(0)}% (${bank.at}); a ditch along ${((ditch / sides) * 100).toFixed(0)}%`);
  rule('C2 none over the road', over.v < -0.9 && strip.v <= 0.02, `the map's ground stays ${(-over.v).toFixed(2)} m under the asphalt (${over.at}) and ${(-strip.v * 100).toFixed(1)} cm under the road's own land (${strip.at})`);
  rule('C2 room under the guideway', room.v >= 3, `at least ${room.v.toFixed(2)} m (${room.at})`);
  // round every hub: from its own ground to the map's
  const ring = worst();
  for (const h of map.nodes) if (h.hub) for (let k = 0; k < 72; k++) {
    const at = (d) => [h.x + Math.sin(k / 11.46) * d, h.z + Math.cos(k / 11.46) * d];
    more(ring, Math.abs(hubGroundY(h, ...at(CUT.hubOut - 1e-3)) - g.at(...at(CUT.hubOut))), `hub ${h.hub.id}`);
    const a = nodeSurface(h, ...at(44.99));
    if (a) more(ring, Math.abs(a.y - hubGroundY(h, ...at(45.01))), `hub ${h.hub.id}`);
  }
  rule('C2 round the hubs', ring.v <= 0.05, `${(ring.v * 100).toFixed(1)} cm (${ring.at})`);
  const spans = MAP.links.flatMap((l) => map.edge(l.id).bridges.map((b) => `${l.id} at ${b.s0} (${b.s1 - b.s0} m)`));
  rule('C2 the bridges', spans.length === 6, `${spans.length}, where the map has a link over the guideway: ${spans.join(', ')}`);
}

// ------------------------------------------------------------------ C3
function c3() {
  const map = game().net.map, far = worst();
  let lost = 0, no = 0;
  for (const h of map.nodes) {
    if (!h.hub) continue;
    let n = h, m = 0, k = 0;
    for (; n.hub && k < 40; k++) {
      const arms = n.arms.filter((a) => n.armSign(a).motorway);
      if (arms.length !== 1) { no++; break; }
      const sign = n.armSign(arms[0]);
      if (sign.num !== map.j.route || !!sign.place !== map.homeD[n.hub.id] <= 15000) no++;
      m += arms[0].edge.L;
      n = arms[0].end ? arms[0].edge.a : arms[0].edge.b;
    }
    if (n.hub) lost++;
    more(far, m, `hub ${h.hub.id}`);
  }
  rule('C3 the way home', !lost && !no, `from ${map.nodes.length - 2} hubs, ${lost} lost, ${no} wrong signs; the furthest ${(far.v / 1000).toFixed(1)} km (${far.at})`);
  const stuck = map.nodes.filter((h) => h.hub && h.arms.filter((a) => !a.edge.pass).length === 1);
  rule('no lorry is sent to a dead end', !stuck.length, `${map.noLorries.size} links without lorries: ${[...map.noLorries].join(', ')}`);
}

/** The junction itself, driven: off the motorway onto either of its roads, and back again. */
function through() {
  for (const sg of [1, -1]) {
    const sim = game(3), { net, player: p } = sim, stop = {}, M = { crash: 0, jump: worst(), out: 0, home: 0 };
    const emit = p.emit.bind(p);
    p.emit = (type, d) => { if (type === 'crash') M.crash++; return emit(type, d); };
    let last = null;
    const go = (bot, until, done) => {
      try {
        advanceDrive(sim, { bot, perception: new Perception(), until: sim.time + until, onStep: () => {
          if (last != null) more(M.jump, Math.abs(p.y - last) - Math.abs(p.v / 60) * 0.14, `${net.at ? `link ${net.at.mapped.link.id}` : 'the motorway'} at ${p.s.toFixed(0)}`);
          last = p.drive && p.drive.kind !== 'asphalt' ? null : p.y;
          if (done()) throw stop;
        } });
      } catch (e) { if (e !== stop) throw e; return true; }
      return false;
    };
    // (every junction's crossing road has a step of 6 cm at the foot of its ramp: crossRoadY)
    // home along its road, over the junction, and down onto the motorway or the other road
    placeOnNroad(sim, { sg, s: 1200, dir: -1 });
    if (go(new BotDriver('forens', { seed: 3, route: 'nroad' }), 240, () => !net.at)) M.home++;
    last = null;
    const bot = new BotDriver('forens', { seed: 3, route: 'nroad' });
    bot.armWeight = (a) => (a.sign && a.sign.motorway ? 0 : 1);
    if (go(bot, 400, () => net.at && net.at.rootD(p.s) > 900)) M.out++;
    rule(`the junction, ${sg > 0 ? 'near' : 'far'} side`, M.home && M.out && !M.crash && M.jump.v < 0.065, `back at the motorway's junction ${M.home ? 'yes' : 'no'}, and out again onto a road of the map ${M.out ? 'yes' : 'no'}; ${M.crash} crashes, no jump over ${(M.jump.v * 100).toFixed(1)} cm (${M.jump.at})`);
  }
}

// ------------------------------------------------------------------ C5, C7
function c5() {
  const sim = game(), map = sim.net.map, long = MAP.links.map((l) => [lineOf(l, map.frame).L, l]).sort((a, b) => b[0] - a[0])[0], ms = [];
  for (let k = 0; k < 25; k++) {
    const t = performance.now(), line = new MapLine(unpack(long[1].p), map.frame);
    map.ground.bridgesOn(line);
    ms.push(performance.now() - t);
  }
  ms.sort((a, b) => a - b);
  rule('C5 the longest link', ms[12] <= 4, `${(long[0] / 1000).toFixed(1)} km, its line and its bridges in ${ms[12].toFixed(1)} ms (the first time ${ms[24].toFixed(1)})`);
  // the picture's land over the same road, there at 80 and back at 100 km/h: every frame of it
  const hills = Object.assign(new Hills(1), { more: woodHere }), at = { x: 0, z: 0, yaw: 0, v: 22 }, fake = { net: sim.net, player: at }, line = lineOf(long[1], map.frame), took = [];
  for (const [dir, kmh] of [[1, 80], [-1, 100]]) for (let s = 0; s < line.L; s += (kmh * KMH) / 60) {
    line.sample(dir > 0 ? s : line.L - s, at);
    const t = performance.now();
    hills.update(fake, { x: 0, z: 0 });
    took.push(performance.now() - t);
  }
  const first = took.shift();
  took.sort((a, b) => a - b);
  const slow = took[Math.floor(took.length * 0.999)];
  rule("C5 the picture's land", slow <= 1, `${took.length} frames: 99.9% within ${slow.toFixed(2)} ms, half within ${took[took.length >> 1].toFixed(3)}, the worst ${took[took.length - 1].toFixed(1)}; ${first.toFixed(0)} at once where you are put down`);
}
function c7() {
  const sim = game(), { net, player: p } = sim, high = worst(), out = worst(), lean = worst();
  let n = 0, water = 0;
  for (const l of MAP.links) {
    const e = placeOnNroad(sim, { link: l.id, s: Math.floor(net.map.edge(l.id).L * 0.4), kmh: 40 });
    for (const sg of [1, -1]) {
      const q = e.line.toWorld(e.L * 0.4, sg * 20, {});
      Object.assign(p, { x: q.x, z: q.z, yaw: q.h - sg * 1.2, v: 12, vLat: 0 });
      net.moveTo(p, e, e.L * 0.4);
      for (let i = 0; i < 900 && net.at === e; i++) {
        stepSim(sim, 1 / 60, { ...IDLE, throttle: 0.7 });
        n++;
        if (net.at !== e || p.drive.ring || e.bridgeAt(p.s) || Math.min(p.s, e.L - p.s) < 80) continue;
        // (the height is of where the car stood before its last step)
        more(high, Math.abs(p.y - e.groundY(p.s, p.lat)) - Math.abs(p.v / 60) * Math.hypot(p.grade, p.cross), `link ${l.id} at ${p.s.toFixed(0)}, ${p.lat.toFixed(0)} m`);
        more(out, Math.abs(p.lat), `link ${l.id}`);
        more(lean, Math.abs(p.grade), `link ${l.id} at ${p.s.toFixed(0)}, ${p.lat.toFixed(0)} m`);
        if (p.surface === 'water') water++;
      }
    }
  }
  rule('C7 off the road', high.v <= 0.05 && out.v <= N_FIELD_OUT && Number.isFinite(lean.v), `${(n / 3600).toFixed(0)} minutes beside every link: within ${(high.v * 100).toFixed(1)} cm of the land (${high.at}), at most ${out.v.toFixed(0)} m out, ${(lean.v * 100).toFixed(0)}% steep (${lean.at})`);
  let on = 0, below = 0, rail = 0;
  for (const l of MAP.links) for (const b of net.map.edge(l.id).bridges) {
    const e = net.map.edge(l.id), s = (b.s0 + b.s1) / 2;
    placeOnNroad(sim, { link: l.id, s, kmh: 50 });
    p.yaw += 0.5;
    for (let i = 0; i < 60; i++) { stepSim(sim, 1 / 60, IDLE); if (e.bridgeAt(p.s)) rail = Math.max(rail, Math.abs(p.lat)); }
    if (Math.abs(p.y - e.roadY(p.s)) < 0.05) on++;
    const q = e.line.toWorld(s, 0, {});
    placeOnNroad(sim, { link: l.id, s, kmh: 0 });
    Object.assign(p, { x: q.x, z: q.z, y: e.landY(q.x, q.z), yaw: q.h + Math.PI / 2, v: 5 });
    net.moveTo(p, e, s);
    for (let i = 0; i < 60; i++) stepSim(sim, 1 / 60, IDLE);
    if (p.y < e.roadY(p.s) - 2.5 && p.surface === 'grass') below++;
  }
  rule('C7 the bridges', on === 6 && below === 6 && rail < 5.5, `${on} of 6 driven over, held ${rail.toFixed(1)} m from the middle, and ${below} of 6 driven under`);
}

/** Build D: the guardrails and the viewpoints' low walls hold the car, from both sides, and a lay-by is road to stand on. */
function d7() {
  const sim = game(), { net, player: p } = sim, past = worst(-9), jump = worst(), level = worst(), side = worst(-9);
  let rails = 0, km = 0, bays = 0, still = 0;
  Object.assign(p, { bodies: null, wrecks: null, collide: () => false }); // (the rails, not a bump with another car)
  const into = (e, s, sg, name) => {
    placeOnNroad(sim, { link: e.mapped.link.id, s, kmh: 60 });
    p.yaw -= sg * 0.3; // (yaw grows to the left)
    let lat = p.lat, in0 = false;
    for (let i = 0; i < 150; i++) {
      stepSim(sim, 1 / 60, IDLE);
      if (net.at !== e) return;
      const wall = e.railAt(p.s, sg);
      // (one that ran off the road where there is no rail, and comes along behind the next, is not past it)
      if (wall != null && in0 && e.railAt(p.s - RAIL.soft, sg) != null && e.railAt(p.s + RAIL.soft, sg) != null) more(past, sg * p.lat + p.halfAcross - wall, name);
      in0 = wall != null && sg * p.lat < wall;
      more(jump, Math.abs(p.lat - lat), `${name}, now ${p.s.toFixed(0)}, ${lat.toFixed(1)} to ${p.lat.toFixed(1)} m`);
      lat = p.lat;
    }
  };
  for (const l of MAP.links) {
    const e = net.map.edge(l.id);
    for (const sg of [1, -1]) for (const [k, r] of e.railsOn(sg).entries()) {
      rails++;
      km += (r.s1 - r.s0) / 1000;
      if (k % 3 === 0) into(e, (r.s0 + r.s1) / 2, sg, `link ${l.id} at ${Math.round((r.s0 + r.s1) / 2)}`);
      // and back in from the land: the rail's end lets you by, its middle does not
      if (k % 9) continue;
      const s = (r.s0 + r.s1) / 2, q = e.line.toWorld(s, sg * 16, {});
      placeOnNroad(sim, { link: l.id, s, kmh: 20 });
      Object.assign(p, { x: q.x, z: q.z, y: e.groundY(s, sg * 16), yaw: q.h + sg * 1.2, v: 5 });
      net.moveTo(p, e, s);
      for (let i = 0; i < 120 && net.at === e; i++) {
        stepSim(sim, 1 / 60, IDLE);
        const wall = e.railAt(p.s, sg);
        if (wall != null) more(side, wall - (sg * p.lat - p.halfAcross), `link ${l.id} at ${Math.round(p.s)}`);
      }
    }
    for (const b of e.bays || []) {
      bays++;
      into(e, b.c - 20, b.sg, `link ${l.id}'s lay-by`);
      const lat = b.sg * 5.4;
      placeOnNroad(sim, { link: l.id, s: b.c, kmh: 0 });
      const q = e.line.toWorld(b.c, lat, {});
      Object.assign(p, { x: q.x, z: q.z, yaw: q.h + (b.sg > 0 ? 0 : Math.PI), v: 0 });
      net.moveTo(p, e, b.c);
      for (let i = 0; i < 30; i++) stepSim(sim, 1 / 60, { ...IDLE, brake: 1 });
      if (p.surface === 'asphalt' && Math.abs(p.v) < 0.1) still++;
      for (let s = b.c - 60; s <= b.c + 60; s += 10) more(level, Math.abs(e.groundY(s, lat) - e.roadY(s)), `link ${l.id}`);
    }
  }
  rule('D7 the guardrails', past.v <= 0.35 && side.v <= 0.35 && jump.v < 0.6, `${rails} of them, ${km.toFixed(1)} km: driven into, the car comes at most ${(past.v * 100).toFixed(0)} cm past one (${past.at}), from the land ${(side.v * 100).toFixed(0)} cm (${side.at}); never more than ${(jump.v * 100).toFixed(0)} cm aside in a step (${jump.at})`);
  rule('D5 the lay-bys', bays === 6 && still === 6 && level.v < 1e-6, `${bays}, and in ${still} you stand on asphalt, level with the road`);
}

const parts = { C5: c5, C2: c2, C3: c3, junction: through, C7: c7 }; // (what is timed goes first, alone)
if (only === 'C1' && seedArg) c1(seedArg);
else {
  for (const [k, f] of Object.entries(parts)) if (!only || only === k) f();
  if (!only || only === 'D7') d7();
  if (!only || only === 'C1') {
    const outs = await Promise.all([1, 2, 3, 4, 5].map((s) => new Promise((res) => {
      let out = '';
      const c = spawn(process.execPath, [process.argv[1], '--only=C1', `--seed=${s}`], { stdio: ['ignore', 'pipe', 'inherit'] });
      c.stdout.on('data', (d) => (out += d));
      c.on('close', (code) => { if (code) failed++; res(out); });
    })));
    process.stdout.write(outs.join(''));
  }
  console.log(failed ? `\nFAIL: ${failed} rules broken` : '\nPASS: the roads lie on the high land');
}
process.exitCode = failed ? 1 : 0;
