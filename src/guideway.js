// F-89 build A, and F-48 the high land, build E: the guideway as you ride it. No Three.js, no world, no CONFIG: the
// sim never knows the world. A ride is a chain of one-lane edges from a gatehouse, each a piece of the map's lines
// (guideMap.js) from one node to the next: a way off at a stop, or the split of the two loops. On the way the ramps
// up from the stops and the other loop come in: an edge's `joins`.
import { GW, WayLine, placesOf } from './guideMap.js';
import { hash01, clamp, wrapAngle } from './util.js';

export { GW };
const JOIN_L = 1600; // m of the other loop that is a join

// ------------------------------------------------------------------ heights, speeds, banks
/** The top of the deck at s. */
export function topAt(edge, s) {
  return edge.line.yAt(s);
}

/** The speed the track asks at s: 200 km/h, less on the ramps (their bends, and 80 at the gatehouse). */
export function speedAt(edge, s) {
  const v = edge.vs;
  if (!v || s >= 2 * (v.length - 1)) return edge.kind === 'off' ? GW.vGate : GW.v;
  const u = Math.max(0, s / 2), i = Math.floor(u);
  return v[i] + ((v[i + 1] ?? v[i]) - v[i]) * (u - i);
}

/** The bank of a deck in a bend of `line` ridden at v (its bend taken over 20 m either side), radians: + to the left. */
export function bankOf(line, s, v) {
  const u = (s - line.sStart) / 2, i = Math.floor(u), f = u - i;
  let k = 0;
  for (let j = -10; j <= 10; j++) k += ((line.pk[i + j] || 0) * (1 - f) + (line.pk[i + j + 1] || 0) * f) / 21;
  const max = (GW.bankMax * Math.PI) / 180;
  return clamp(Math.atan((v * v * k) / 9.81), -max, max);
}
export function bankAt(edge, s) {
  return bankOf(edge.line, s, speedAt(edge, s));
}

/** The pose d metres before a join, facing the way you go. */
export function joinPose(join, d) {
  const p = join.line.sample(d, {});
  return { x: p.x, z: p.z, y: join.line.yAt(d), h: wrapAngle(p.h + Math.PI), k: -p.k };
}

/**
 * A row before a join is kept in time: metres before the join as they would be at 200 km/h. `rowOf` a place d m
 * before it on the line that comes in, `metresOf` the way back, `rowLeft` the same for a place on the edge itself.
 */
export function rowOf(join, d) {
  const w = join.w;
  if (!w) return d;
  const u = clamp(d / 2, 0, w.length - 1), i = Math.min(w.length - 2, Math.floor(u));
  return w[i] + (w[i + 1] - w[i]) * (u - i);
}
export function metresOf(join, r) {
  const w = join.w;
  if (!w) return r;
  let lo = 0, hi = w.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (w[m] <= r) lo = m;
    else hi = m;
  }
  return 2 * (lo + clamp((r - w[lo]) / (w[hi] - w[lo]), 0, 1));
}
export function rowLeft(edge, join, s) {
  const own = edge.gate && edge.joins[0]; // (a ramp up ends at the edge's first join)
  return own && s < own.s ? join.s - own.s + rowOf(rampJoin(edge.gate), own.s - s) : join.s - s;
}

/** The speed d metres before a join on the line that comes in. */
export function joinSpeed(join, d) {
  return join.vs ? join.vs[clamp(Math.round(d / 2), 0, join.vs.length - 1)] : GW.v;
}

// ------------------------------------------------------------------ pieces of the map's lines
const pose = (line, s) => {
  const p = line.sample(s, {});
  return { x: p.x, z: p.z, h: p.h, k: p.k, y: line.yAt(s) };
};
/** A line's places from exactly a to exactly b. */
function cut(line, a, b) {
  const i = 2 * Math.ceil((a + 0.4) / 2), j = 2 * Math.floor((b - 0.4) / 2);
  return [pose(line, a), ...(j >= i ? placesOf(line, i, j) : []), pose(line, b)];
}
const turned = (list) => list.reverse().map((p) => ({ ...p, h: p.h + Math.PI, k: -p.k }));

/** The last metres of a line up to s, seen from there back: { line, L }. On the main line it goes on round. */
function upstream(line, s, len, closed) {
  const got = cut(line, Math.max(0, s - len), s);
  const all = closed && s < len ? [...cut(line, line.L - (len - s), line.L), ...got.slice(1)] : got;
  const w = new WayLine(turned(all));
  return { line: w, L: w.L };
}

/** Which side of the line at s the joining line comes from, seen the way you go: 1 right, -1 left. */
const sideOf = (line, s, j) => {
  const p = j.line.sample(Math.min(j.L, 500), {});
  return line.project(p.x, p.z, Math.max(0, s - 500), {}).lat >= 0 ? 1 : -1;
};

/**
 * From s on line `id` of direction `dir` to the next node, after the ramp of `gate` when you come from there:
 * { line, L, vs, joins, end: { type, gate, id, s } }. Made once: the next lap is the same.
 */
function stretch(map, dir, id, s, gate = null) {
  map.kept ||= new Map();
  const key = `${dir}:${id}:${s}:${gate ? gate.id : ''}`, had = map.kept.get(key);
  if (had) return had;
  const D = map.dirs[dir], places = [], marks = [];
  const add = (list) => places.push(...(places.length ? list.slice(1) : list));
  /** What comes in where the places end now. */
  const join = (make) => marks.push({ i: places.length - 1, make });
  if (gate) {
    add(cut(gate.on.line, 0, gate.on.line.L));
    join(() => ({ ...upstream(D[id], s, JOIN_L, id === 'main'), loops: false }));
  }
  let at = s, on = id, end = null;
  while (!end) {
    const line = D[on], mine = map.gates.filter((g) => g.dir === dir);
    const nodes = mine.filter((g) => g.off.on === on && g.off.s > at + 10).map((g) => ({ type: 'off', gate: g, id: on, s: g.off.s }));
    if (on === 'main' && D.split > at + 10) nodes.push({ type: 'split', gate: null, id: on, s: D.split });
    nodes.sort((p, q) => p.s - q.s);
    end = nodes[0] || null;
    const to = end ? end.s : line.L;
    for (const g of mine.filter((q) => q.on.on === on && q.on.s > at + 1 && q.on.s < to).sort((p, q) => p.on.s - q.on.s)) {
      add(cut(line, at, g.on.s));
      at = g.on.s;
      join(() => rampJoin(g));
    }
    add(cut(line, at, to));
    if (end) break;
    // (both loops end where the main line starts: the other one comes in)
    const other = on === 'main' ? D.side : D.main;
    join(() => ({ ...upstream(other, other.L, JOIN_L, false), loops: true }));
    on = 'main';
    at = 0;
  }
  // (what lies before and after, so the line runs on: a bank looks 20 m either way)
  const pre = gate ? [] : cut(D[id], s - 100, s).slice(0, -1), post = cut(D[on], end.s, end.s + 100).slice(1);
  const line = new WayLine([...pre, ...places, ...post], pre.length, pre.length + places.length - 1);
  const far = [0];
  for (let i = 1; i < places.length; i++) far.push(far[i - 1] + Math.hypot(places[i].x - places[i - 1].x, places[i].z - places[i - 1].z));
  const scale = line.L / far[far.length - 1];
  const joins = marks.map(({ i, make }) => {
    const j = make();
    return { vs: null, w: null, row: j.L, ...j, s: far[i] * scale, side: sideOf(line, far[i] * scale, j) };
  });
  const got = { line, L: line.L, vs: gate ? gate.on.vs : null, joins, end };
  map.kept.set(key, got);
  return got;
}

function rampJoin(g) {
  g.join ||= (() => {
    const line = new WayLine(turned(cut(g.on.line, 0, g.on.line.L)));
    const vs = Float32Array.from(g.on.vs).reverse(), w = new Float32Array(vs.length);
    for (let i = 1; i < w.length; i++) w[i] = w[i - 1] + (4 * GW.v) / (vs[i - 1] + vs[i]);
    return { line, L: line.L, vs, w, row: w[w.length - 1], gate: g };
  })();
  return g.join;
}

// ------------------------------------------------------------------ nodes and edges
let NEXT = 1;
const TAG = { first: 0, on: 1, off: 2, left: 3, right: 4 };

function armSeed(parentSeed, k, arm) {
  return (Math.imul(parentSeed + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k * 8 + TAG[arm], 0xc2b2ae35)) >>> 0;
}

export class GwNode {
  constructor({ type, gate, id, s, k, edge }) {
    this.type = type; // 'off' | 'split'
    this.gate = gate; // the stop you can get off at
    this.id = id; // the line it is on, and where
    this.s = s;
    this.k = k;
    this.edge = edge; // the track edge that ends here
    const p = edge.line.sample(edge.L, {});
    this.x = p.x;
    this.z = p.z;
    this.h = p.h;
    this.seed = (Math.imul(edge.seed + 0x7f4a7c15, 0x9e3779b1) ^ Math.imul(k, 0x85ebca6b)) >>> 0;
    // (with no choice made you stay on the loop you are on)
    this.main = type === 'split' ? (edge.loop === edge.map.dirs[edge.dir].sideLoop ? 'left' : 'right') : null;
    this._arms = null;
    this._nose = null;
  }

  get arms() {
    return this._arms ?? (this._arms = buildArms(this));
  }
}

function makeTrack({ map, dir, id, s, seed, from, k, arm, loop, gate = null }) {
  const way = stretch(map, dir, id, s, gate);
  const edge = {
    id: NEXT++, seed: seed >>> 0, kind: 'track', map, dir, line: way.line, L: way.L, k, vs: way.vs,
    from, end: null, joins: way.joins, arm, loop, gate,
  };
  edge.end = new GwNode({ ...way.end, k: k + 1, edge });
  return edge;
}

function buildArms(node) {
  const { edge, k, gate } = node, { map, dir, loop } = edge, seed = (arm) => armSeed(edge.seed, k, arm);
  if (node.type === 'off') {
    return {
      on: makeTrack({ map, dir, id: node.id, s: node.s, seed: seed('on'), from: node, k, arm: 'on', loop }),
      off: { id: NEXT++, seed: seed('off'), kind: 'off', map, dir, line: gate.off.line, L: gate.off.line.L, k, vs: gate.off.vs, from: node, end: null, joins: [], arm: 'off', loop, gate },
    };
  }
  const D = map.dirs[dir];
  return {
    left: makeTrack({ map, dir, id: 'side', s: 0, seed: seed('left'), from: node, k, arm: 'left', loop: D.sideLoop }),
    right: makeTrack({ map, dir, id: 'main', s: node.s, seed: seed('right'), from: node, k, arm: 'right', loop: D.mainLoop }),
  };
}

/** The arm you take with no choice made: `on` at a way off, at a split the loop you are on. */
export function defaultArm(node) {
  return node.type === 'off' ? node.arms.on : node.arms[node.main];
}

/** The next stop's name down a line from s on: what a sign calls the way there. */
function nextStop(map, dir, id, s) {
  const { end } = stretch(map, dir, id, s);
  if (end.type === 'off') return end.gate.name;
  // (a split first: the main loop's)
  return nextStop(map, dir, 'main', end.s);
}
/** The names of the ways on from a node: { on } at a stop, { left, right } at a split. */
export function namesAt(map, dir, node) {
  if (node.type === 'off') {
    const { end } = stretch(map, dir, node.id, node.s);
    return { on: end.type === 'off' ? end.gate.name : `${nextStop(map, dir, 'side', 0)} / ${nextStop(map, dir, 'main', end.s)}` };
  }
  return { left: nextStop(map, dir, 'side', 0), right: nextStop(map, dir, 'main', node.s) };
}
export const nodeNames = (node) => namesAt(node.edge.map, node.edge.dir, node);

/** The first s on the arms, in steps of 2 m, where the two lines are `noseGap` apart. */
export function noseS(node) {
  if (node._nose != null) return node._nose;
  const [a, b] = Object.values(node.arms);
  const limit = Math.min(a.L, b.L, 2000);
  let found = Infinity;
  for (let s = 0; s <= limit; s += 2) {
    const p = a.line.sample(s, {});
    if (Math.abs(b.line.project(p.x, p.z, s, {}).lat) >= GW.noseGap) {
      found = s;
      break;
    }
  }
  node._nose = found;
  return found;
}

// ------------------------------------------------------------------ the track
export class Guideway {
  /** map: a GuideMap; gate: the stop you get on at; seed: whose ride it is (its cars). */
  constructor({ map, gate, seed }) {
    this.seed = seed >>> 0;
    this.map = map;
    const g = map.gates[gate], D = map.dirs[g.dir], own = g.on.on === 'side' ? D.sideLoop : g.on.s > D.split ? D.mainLoop : null;
    this.first = makeTrack({
      map, dir: g.dir, id: g.on.on, s: g.on.s, seed: this.seed, from: null, k: 0, arm: 'first', gate: g,
      loop: own || (hash01(this.seed, 623) < 0.5 ? 'left' : 'right'), // (from the shared stretch: either)
    });
    this.cur = this.first;
  }

  /**
   * Enter an edge: forget `from` of the one before, so nothing behind it is reachable, and its
   * `end` too, so the first edge does not hold the whole ride.
   */
  trim(edge) {
    this.cur = edge;
    const prev = edge.from && edge.from.edge;
    if (prev) {
      prev.from = null;
      prev.end = null;
    }
  }
}

/**
 * Ride along the track without a car: yields each edge entered, calls choose(node) for the
 * next arm (a name or an edge; defaultArm when it gives nothing) until `metres` or a gatehouse.
 */
export function* walk(gw, choose = null, metres = Infinity) {
  let edge = gw.first, gone = 0;
  while (edge && gone < metres) {
    gw.trim(edge);
    yield edge;
    gone += edge.L;
    if (!edge.end) return;
    const node = edge.end;
    const pick = choose ? choose(node) : null;
    edge = pick == null ? defaultArm(node) : typeof pick === 'string' ? node.arms[pick] : pick;
  }
}
