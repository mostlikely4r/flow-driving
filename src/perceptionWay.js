// F-31 step 2: what a driver sees on an N-road and at a junction, for the bot.
//
// Part of perception.js's percept (`way`), and under the same rule: only what
// can be seen from the seat. Your own lane as far as you can see it, the signs
// (the limit, a sharp bend, the blue board before a roundabout), where the
// roads meet and how, and the other cars as bodies: where they are, how fast,
// their brake lights and indicators. Never where they are going.
//
// World coordinates, as nroad.js: heading h points along (sin h, cos h).
import { junctionsNear, exitPath, rampPath, rampProfile, junction, RAMP_TOP_LAT } from './junctions.js';
import { laneLat } from './layout.js';
import { roadAt } from './futureRoad.js';

const SEE = 130; // m of your own lane
const BOARD = 300; // m: the blue board stands here
const CARS = 220; // m: the other cars
const STEP = 4;

/** The whitelisted fields of a car, with the place of its body. */
function body(car, q, out, tail = null) {
  const k = car.len * 0.46;
  out.push({
    id: car.id, type: car.type, len: car.len, width: car.width || 1.8, v: car.v, ind: car.indicator | 0, brake: !!car.brake, x: q.x, z: q.z, yaw: q.yaw,
    // (in a bend a lorry's tail is not straight behind its middle)
    tx: tail ? tail.x : q.x - Math.sin(q.yaw) * k, tz: tail ? tail.z : q.z - Math.cos(q.yaw) * k,
  });
}

/** Your own car, which you feel at every moment (no reaction time on that). */
export const ownCar = (p) => ({ x: p.x, z: p.z, yaw: p.yaw, v: p.v, kappa: p.kappa, len: p.len, acc: p.acc });

const nodeKey = (c) => `${Math.round(c.x)}:${Math.round(c.z)}`;

/** A junction's roundabout: its arms and what the signs say of them. */
function junctionRing(jt, sg, from, d, net) {
  const ring = sg > 0 ? jt.near : jt.far;
  const j = jt.j;
  const sign = {
    exit: null,
    ramp: { num: j.route, motorway: true },
    bridge: { over: true },
    local: net ? { num: net.rootsOf(j)[sg].num } : {},
  };
  return {
    kind: 'ring', key: nodeKey(ring.c), x: ring.c.x, z: ring.c.z, d, from,
    arms: ring.list.map((a) => ({ key: a.key, h: a.h, off: a.off, inn: a.inn, out: a.out, sign: sign[a.key] })),
  };
}

/** One of the N-roads' own nodes, from the arm you come by. */
function roadNode(node, E, end, d) {
  const out = { kind: node.type === 'tjunction' ? 'tee' : 'ring', key: nodeKey(node), x: node.x, z: node.z, d, from: null, arms: [] };
  for (const a of node.arms) {
    const key = `${Math.round(a.h * 1000)}`;
    if (a.edge === E && a.end === end) out.from = key;
    out.arms.push({ key, h: a.h, off: a.edge.C.off, inn: true, out: true, small: a.edge.cls === 'N-minor', sign: node.armSign(a) });
  }
  return out;
}

/** Cars on the motorway's own ramps and lane 0 near you, as bodies. */
function motorwayCars(traffic, road, p, out) {
  for (const v of traffic.vehicles) {
    const s = traffic.dir * v.u;
    if (Math.abs(s - p.s) > CARS || v.lane > 0) continue;
    let lat = v.latLocal, y = 0;
    if (v.lane === -1 && v.ramp && s < v.ramp.s0) ({ lat, y } = rampProfile(v.ramp.sTop, v.ramp.s0, s));
    else if (v.lane === -1 && v.exit && s > v.exit.sGore) ({ lat, y } = exitPath(junction(v.exit.b), s));
    if (Math.abs(y - p.y) > (v.lane < 0 ? 2 + 0.07 * Math.abs(s - p.s) : 2.5)) continue;
    const w = road.toWorld(s, lat, {});
    body(v, { x: w.x, z: w.z, yaw: w.h }, out);
  }
}

/** The N-road's part of the percept, or null on the plain motorway. */
export function seeWay(p, { net, rings, traffic }) {
  const others = [];
  // (a car further up the slope is higher than you; one under the bridge is not in your way)
  const near = (q) => Math.abs(q.x - p.x) < CARS && Math.abs(q.z - p.z) < CARS && Math.abs((q.y ?? p.y) - p.y) < 2 + 0.07 * Math.hypot(q.x - p.x, q.z - p.z);
  const way = { me: ownCar(p), on: 'motorway', limitKmh: null, line: [], bend: null, node: null, exit: null, strip: null, others };
  const line = (x, z, kmh = null) => way.line.push({ x, z, kmh });
  const ringCars = () => {
    for (const jt of rings.values()) for (const r of jt.rings) for (const c of r.all()) {
      const q = r.pose(c);
      if (near(q)) body(c, q, others, r.pose(c, -c.len * 0.46));
    }
  };

  if (net.ride) {
    // F-89 B.3.7: the track carries you: the bot rides along and holds no keys
    way.on = 'ride';
    const r = net.ride, to = r.edge.end ? r.edge.L - r.s : Infinity;
    if (to < 2000) way.board = { type: r.edge.end.type, d: to, choice: r.choice }; // (the first board before a node)
    return way;
  }

  if (net.away) {
    const E = net.at, dir = p.dir, end = dir > 0 ? 1 : 0;
    const d = end ? E.L - p.s : p.s;
    way.on = p.drive && p.drive.ring ? 'ring' : 'nroad';
    way.limitKmh = E.C.limit;
    for (let q = STEP; q < SEE && q < d - 8; q += STEP) {
      const s = p.s + dir * q;
      const w = E.line.toWorld(s, dir * roadAt(E, s).lane0, {});
      line(w.x, w.z);
    }
    for (const b of E.bends) {
      const to = dir > 0 ? b.s0 - p.s : p.s - b.s1, past = dir > 0 ? p.s > b.s1 : p.s < b.s0;
      if (past || to >= 200) continue;
      // (more than one in sight: the one that asks you to slow down first)
      const bend = { d: Math.max(0, to), kmh: b.kmh }, asks = (q) => (q.kmh / 3.6) ** 2 + 3 * q.d;
      if (!way.bend || asks(bend) < asks(way.bend)) way.bend = bend;
    }
    if (d < BOARD + 30) {
      if (!E.rootAt(end)) {
        if (!E.gateAt(end)) way.node = roadNode(end ? E.b : E.a, E, end, d);
      } else {
        const jt = rings.get(E.root.j.b);
        if (jt) way.node = junctionRing(jt, E.root.sg, 'local', d, net);
      }
    }
    net.eachCar((car, poseAt) => {
      const q = poseAt(0);
      if (near(q)) body(car, q, others, poseAt(-car.len * 0.46));
    });
    ringCars();
    return way;
  }

  if (p.dir < 0) return null; // (the other carriageway: the bot never takes the far on-ramp)
  const road = p.road, s = p.s, lat = p.lat, top = RAMP_TOP_LAT();
  const at = (q, l, kmh) => {
    const w = road.toWorld(q, l, {});
    line(w.x, w.z, kmh);
  };
  for (const j of junctionsNear(s - 100, s + 1300)) {
    const jt = rings.get(j.b);
    const dsb = s - j.sBridge;
    if (dsb < -1900 || s > j.s1 + 700) continue;
    if (s < j.exitGore && lat < laneLat(-1) + 2) {
      // the blue signs at 1,200 and 600 m, then the exit lane beside you
      if (s < j.exitStart + 120) way.exit = { d: j.exitStart - s, key: j.b };
    }
    if (!jt) continue;
    const bySg = lat > 0 ? 1 : -1, ring = bySg > 0 ? jt.near : jt.far;
    const rho = Math.hypot(p.x - ring.c.x, p.z - ring.c.z);
    if (s > j.exitStart - 220 && s < j.sBridge - 18 && lat > 0 && Math.abs(lat - exitLaneLat(j, s)) < 5) {
      way.on = s < j.exitGore ? 'motorway' : 'exit';
      for (let q = s + STEP; q < Math.min(s + SEE, j.sBridge - 8); q += STEP) at(q, exitLaneLat(j, q), q < j.exitGore ? 100 : q < j.exitGore + 120 ? 65 : 45);
      if (s > j.exitGore) way.node = junctionRing(jt, 1, 'exit', -dsb, net);
    } else if (rho < 40 && Math.abs(p.y - ring.c.y) < 2) {
      way.on = 'ring';
      way.node = junctionRing(jt, bySg, null, rho, net);
      // (off it, down the ramp)
      if (bySg > 0 && dsb > 18) rampLine(j);
      else if (Math.abs(dsb) < 8 && Math.abs(lat) < top) bridgeLine(j, jt);
    } else if (Math.abs(dsb) < 9 && Math.abs(lat) <= top && p.y > 3) {
      way.on = 'bridge';
      bridgeLine(j, jt);
    } else if (lat > 0 && dsb > 18 && s < j.s0 && Math.abs(lat - rampPath(j, s).lat) < 6) {
      way.on = 'ramp';
      rampLine(j);
    } else if (s >= j.s0 && s < j.s1 + 600 && lat > laneLat(0) + 1.2 && lat < laneLat(-1) + 4) {
      way.on = 'strip';
      way.strip = { end: j.s1 - s };
      rampLine(j);
    }
  }
  function rampLine(j) {
    for (let q = s + STEP; q < s + SEE; q += STEP) at(q, q < j.s0 ? rampPath(j, q).lat : laneLat(-1), q < j.s0 - 140 ? 60 : 100);
  }
  function bridgeLine(j, jt) {
    // toward whichever roundabout you are driving to
    const h = road.sample(j.sBridge, {}).h;
    const sg = Math.cos(p.yaw - (h - Math.PI / 2)) > 0 ? 1 : -1; // (right of the motorway is h − 90°)
    const ring = sg > 0 ? jt.near : jt.far, arm = ring.arms.bridge;
    const d = Math.abs(sg * top - lat);
    for (let e = arm.arc.D - d + STEP; e < 0 && way.line.length * STEP < SEE; e += STEP) {
      const q = ring.inPose(arm, e);
      line(q.x, q.z, 45);
    }
    way.node = junctionRing(jt, sg, 'bridge', d, net);
  }
  if (way.on !== 'motorway' || way.line.length) {
    motorwayCars(traffic, road, p, others);
    ringCars();
    net.eachCar((car, poseAt) => {
      const q = poseAt(0);
      if (near(q)) body(car, q, others, poseAt(-car.len * 0.46));
    });
  }
  return way;
}

/** The way off the motorway: lane 0, over into the exit lane once it is there, and up the exit road. */
export function exitLaneLat(j, s) {
  if (s >= j.exitGore) return exitPath(j, Math.min(s, j.exitTop)).lat;
  const k = Math.min(1, Math.max(0, (s - j.exitStart - 55) / 90));
  return laneLat(0) + (laneLat(-1) - laneLat(0)) * k * k * (3 - 2 * k);
}
