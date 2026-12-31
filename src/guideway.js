// F-89 build A: the guideway's track, as numbers and lines only. No Three.js, no world, no
// CONFIG: the sim never knows the world. A track is a chain of one-lane edges from a gatehouse,
// with a way off (odd nodes) or a split (even nodes) at the end of each.
import { Road, ROAD_STEP } from './road.js';
import { hash01, mulberry32, clamp, smooth01, wrapAngle } from './util.js';

export const GW = {
  v: 200 / 3.6, vGate: 80 / 3.6, acc: 1.5, // m/s, m/s, m/s²
  low: 1.6, gateY: 0.1, deckT: 0.5, half: 2.3, laneHalf: 1.75, // m: track top, at a gatehouse, deck, half its width
  free: 4.6, vertR: 5000, bankMax: 7.5, // m under the deck over a road; m; degrees
  decide: 500, noseGap: 4.6, // m before a node your choice is fixed; the two decks part where their middles are this far apart
};

/** Made-up places for the tracks' branches: the same list the N-roads use for their villages. */
export const PLACES = [
  'Oudelande', 'Westerbroek', 'Lagewaard', 'Hoogveen', 'Nieuwerdijk', 'Zandkamp', 'Moerwijk', 'Elzendorp', 'Kerkwetering',
  'Bovenmeer', 'Sluisoord', 'Weidehaven', 'Rietkerk', 'Achterdijk', 'Molenhoek', 'Broekhuizerdijk', 'Vlietzicht', 'Dorrewold',
];
/** F-89 C: the name of a track arm (a split's branch, or an `on` arm's sign). */
export const placeOf = (seed) => PLACES[Math.floor(hash01(seed >>> 0, 617) * PLACES.length)];
/** The two names of a split's branches: always two different places, by its node's seed. */
export function splitPlaces(seed) {
  const n = PLACES.length;
  const a = Math.floor(hash01(seed >>> 0, 617) * n);
  const b = (a + 1 + Math.floor(hash01(seed >>> 0, 618) * (n - 1))) % n;
  return [PLACES[a], PLACES[b]];
}

const step2 = (x) => Math.max(ROAD_STEP, Math.round(x / ROAD_STEP) * ROAD_STEP);
const ROAD_H = 0.1 + GW.free + GW.deckT; // the top a road below needs (5.2 m)
const CANAL_H = 3.4; // the top a canal below needs
const OFF_L = 1400, JOIN_L = 1600, OFF_TURN = 0.35, GATE_R = 2500;
const riseLen = (h) => 2 * Math.sqrt(GW.vertR * h); // a rise from low to h, half sag and half crest

// ------------------------------------------------------------------ the line
/** A guideway edge's line: s = 0 in the node's centre, straight on for 400 m past both ends. */
export class GwLine extends Road {
  constructor(x, z, h, queue) {
    super(1);
    const pad = 400;
    this.sStart = -pad;
    this.heading = h;
    this.cx = x - Math.sin(h) * pad;
    this.cz = z - Math.cos(h) * pad;
    this.px = [this.cx];
    this.pz = [this.cz];
    this.ph = [h];
    this.pk = [0];
    this.queue = [{ len: pad, k0: 0, k1: 0 }, ...queue];
  }

  planMore() {
    this.queue.push({ len: 400, k0: 0, k1: 0 });
  }
}

/** Push a bend that eases in and out over 200 m; returns its length. */
function addBend(q, sign, R, theta) {
  const trans = 200, k = sign / R;
  const arc = step2(Math.max(20, theta * R - trans));
  q.push({ len: trans, k0: 0, k1: k }, { len: arc, k0: k, k1: k }, { len: trans, k0: k, k1: 0 });
  return trans + arc + trans;
}

/** One or two things pass below a track edge, at least 600 m apart and forming an edge's shape. */
function planCrossings(rng, a, b) {
  const out = [];
  const room = b - a;
  const two = room >= 600 && rng() < 0.5;
  const first = two ? a + (room - 600) * rng() : a + room * rng();
  const push = (raw) => {
    const s = step2(raw);
    out.push({ s, kind: rng() < 0.6 ? 'road' : 'canal', skew: (rng() * 2 - 1) * 0.25 });
    return s;
  };
  const s1 = push(first);
  if (two) push(Math.min(b, s1 + 600 + Math.max(0, b - s1 - 600) * rng()));
  return out;
}

/** A track edge's bends: turn away, straight to the join, bends, then the last 500 m straight. */
function planTrack(seed, arm) {
  const rng = mulberry32(seed);
  const q = [];
  let len = 0;
  const add = (l, k0 = 0, k1 = 0) => {
    q.push({ len: l, k0, k1 });
    len += l;
  };
  // 1. the turn away from the node (none for `on` and the first edge)
  let turnEnd = 0;
  if (arm === 'left' || arm === 'right') {
    len += addBend(q, arm === 'left' ? 1 : -1, 5000, 0.2);
    turnEnd = len;
  }
  // 2. straight to sJoin: at least 700 m before it
  const sJoin = step2(1900 + 300 * rng());
  add(sJoin - len);
  // 4. L, then 3. bends until L - 500
  const L = step2(3800 + 1400 * rng());
  let first = true;
  while (true) {
    const straight = step2(200 + 300 * rng());
    const theta = 0.2 + 0.35 * rng();
    const R = 2500 + 2500 * rng();
    const arc = step2(Math.max(20, theta * R - 200));
    const bend = 400 + arc;
    if (len + straight + bend > L - 500) break;
    // the first bend turns away from the sibling: left to the left, right to the right, on to the left
    const sign = first ? (arm === 'right' ? -1 : 1) : rng() < 0.5 ? 1 : -1;
    first = false;
    add(straight);
    len += addBend(q, sign, R, theta);
  }
  add(L - len);
  const crossings = planCrossings(rng, sJoin + 300, L - 800);
  return { queue: q, L, sJoin, turnEnd, crossings };
}

/** The two heights' spans merged where their rises would overlap, at the higher height. */
function spansOf(crossings) {
  const raw = crossings
    .map((c) => ({ a: c.s - 15, b: c.s + 15, H: c.kind === 'road' ? ROAD_H : CANAL_H, rise: riseLen((c.kind === 'road' ? ROAD_H : CANAL_H) - GW.low) }))
    .sort((p, q) => p.a - q.a);
  const out = [];
  for (const r of raw) {
    const last = out[out.length - 1];
    if (last && r.a - last.b < Math.max(last.rise, r.rise)) {
      last.b = Math.max(last.b, r.b);
      if (r.H > last.H) {
        last.H = r.H;
        last.rise = riseLen(r.H - GW.low);
      }
      continue;
    }
    out.push({ ...r });
  }
  return out;
}

/** Metres above `low` at d metres outside a span whose height above low is h. */
function fallAbove(h, d) {
  if (d <= 0) return h;
  const L = riseLen(h);
  if (d >= L) return 0;
  return d < L / 2 ? h - (d * d) / (2 * GW.vertR) : ((L - d) * (L - d)) / (2 * GW.vertR);
}

/** The top of the deck at s: `low`, risen over what passes below, and to `gateY` at a gatehouse. */
export function topAt(edge, s) {
  let y = GW.low;
  const gateD = edge.kind === 'off' ? edge.L - s : edge.kind === 'track' && edge.k === 0 ? s : null;
  if (gateD != null) y = Math.min(y, GW.low - fallAbove(GW.low - GW.gateY, gateD));
  for (const sp of edge.spans) {
    const d = s < sp.a ? sp.a - s : s > sp.b ? s - sp.b : 0;
    if (d >= sp.rise) continue;
    const v = GW.low + fallAbove(sp.H - GW.low, d);
    if (v > y) y = v;
  }
  return y;
}

/** The speed the track asks at s: 200 km/h, from 80 at a gatehouse and back down to 80 before one. */
export function speedAt(edge, s) {
  if (edge.kind === 'off') {
    if (s <= 260) return GW.v;
    return Math.sqrt(Math.max(GW.vGate * GW.vGate, GW.v * GW.v - 2 * GW.acc * (s - 260)));
  }
  if (edge.k === 0) return Math.min(GW.v, Math.sqrt(GW.vGate * GW.vGate + 2 * GW.acc * Math.max(0, s - 20)));
  return GW.v;
}

export function bankAt(edge, s) {
  const v = speedAt(edge, s), k = edge.line.sample(s, {}).k;
  const max = (GW.bankMax * Math.PI) / 180;
  let b = clamp(Math.atan((v * v * k) / 9.81), -max, max);
  if (edge.from) b *= smooth01((s - noseS(edge.from)) / 150);
  return b;
}

/** The pose d metres before a join, facing the way you go; null without a join. */
export function joinPose(edge, d) {
  const j = edge.join;
  if (!j) return null;
  const p = j.line.sample(d, {});
  return { x: p.x, z: p.z, h: wrapAngle(p.h + Math.PI), k: -p.k };
}

// ------------------------------------------------------------------ nodes and edges
let NEXT = 1;
const TAG = { first: 0, on: 1, off: 2, left: 3, right: 4 };

function armSeed(parentSeed, k, arm) {
  return (Math.imul(parentSeed + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k * 8 + TAG[arm], 0xc2b2ae35)) >>> 0;
}

export class GwNode {
  constructor({ type, k, edge, x, z, h, seed }) {
    this.type = type; // 'off' | 'split'
    this.k = k;
    this.edge = edge; // the track edge that ends here
    this.x = x;
    this.z = z;
    this.h = h;
    this.seed = seed;
    this.main = type === 'split' ? (hash01(seed, 623) < 0.5 ? 'left' : 'right') : null;
    this._arms = null;
    this._nose = null;
  }

  get arms() {
    return this._arms ?? (this._arms = buildArms(this));
  }
}

function makeTrack({ seed, from, k, arm, x, z, h, first = false }) {
  const seedN = seed >>> 0;
  const plan = planTrack(seedN, arm);
  const line = new GwLine(x, z, h, plan.queue);
  line.ensure(plan.L + 20);
  const edge = {
    id: NEXT++, seed: seedN, kind: 'track', line, L: plan.L, k,
    from, end: null, join: null, crossings: plan.crossings, turnEnd: plan.turnEnd,
    arm, sJoin: plan.sJoin, spans: spansOf(plan.crossings),
  };
  const e = line.sample(plan.L, {});
  const nk = k + 1;
  const nodeSeed = (Math.imul(seedN + 0x7f4a7c15, 0x9e3779b1) ^ Math.imul(nk, 0x85ebca6b)) >>> 0;
  edge.end = new GwNode({ type: nk % 2 ? 'off' : 'split', k: nk, edge, x: e.x, z: e.z, h: e.h, seed: nodeSeed });
  // joins: half the track edges, and always the first one
  if (first || hash01(seedN, 621) < 0.5) {
    // the arm's own side, away from its sibling (an `on` arm's sibling went right, at an off node);
    // the first edge has no sibling, so its side comes from its seed
    const side = arm === 'left' || arm === 'on' ? -1 : arm === 'right' ? 1 : hash01(seedN, 622) < 0.5 ? -1 : 1;
    const q = [];
    const bend = addBend(q, side, GATE_R, OFF_TURN); // made backwards from the join
    q.push({ len: JOIN_L - bend, k0: 0, k1: 0 });
    const p = line.sample(plan.sJoin, {});
    const jline = new GwLine(p.x, p.z, wrapAngle(p.h + Math.PI), q);
    jline.ensure(JOIN_L + 20);
    edge.join = { s: plan.sJoin, side, line: jline, L: JOIN_L };
  }
  return edge;
}

function makeOff({ seed, from, k, x, z, h }) {
  const q = [];
  const bend = addBend(q, -1, GATE_R, OFF_TURN); // right 0.35 rad, then straight
  q.push({ len: OFF_L - bend, k0: 0, k1: 0 });
  const line = new GwLine(x, z, h, q);
  line.ensure(OFF_L + 20);
  return {
    id: NEXT++, seed: seed >>> 0, kind: 'off', line, L: OFF_L, k,
    from, end: null, join: null, crossings: [], turnEnd: bend,
    arm: 'off', spans: [],
  };
}

function buildArms(node) {
  const { x, z, h, k } = node;
  const ps = node.edge.seed;
  if (node.type === 'off') {
    return {
      on: makeTrack({ seed: armSeed(ps, k, 'on'), from: node, k, arm: 'on', x, z, h }),
      off: makeOff({ seed: armSeed(ps, k, 'off'), from: node, k, x, z, h }),
    };
  }
  return {
    left: makeTrack({ seed: armSeed(ps, k, 'left'), from: node, k, arm: 'left', x, z, h }),
    right: makeTrack({ seed: armSeed(ps, k, 'right'), from: node, k, arm: 'right', x, z, h }),
  };
}

/** The arm you take with no choice made: `on` at a way off, `main` at a split. */
export function defaultArm(node) {
  return node.type === 'off' ? node.arms.on : node.arms[node.main];
}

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

/** The second track at a gatehouse (drawn, never ridden): from the N-road's left lane, bending away from yours. */
export const SECOND_L = 1000;
export function secondLine(gateEdge) {
  const end = gateEdge.gateAt(1) ? 1 : 0;
  const q = gateEdge.line.sample(end ? gateEdge.L : 0, {}), off = gateEdge.C.off;
  const h = end ? q.h : wrapAngle(q.h + Math.PI);
  // which side of it, looking out from the gate, is our own track?
  const sign = q.nx * -Math.cos(h) + q.nz * Math.sin(h) > 0 ? 1 : -1;
  const trans = 200, turn = 0.35, R = 2200, k = sign / R;
  const arc = Math.max(20, Math.round((turn * R - trans) / ROAD_STEP) * ROAD_STEP);
  const queue = [{ len: trans, k0: 0, k1: k }, { len: arc, k0: k, k1: k }, { len: trans, k0: k, k1: 0 }, { len: SECOND_L - (2 * trans + arc), k0: 0, k1: 0 }];
  const line = new GwLine(q.x - q.nx * off, q.z - q.nz * off, h, queue);
  line.ensure(SECOND_L + 20);
  return line;
}

// ------------------------------------------------------------------ the track
export class Guideway {
  constructor({ x, z, h, seed }) {
    this.seed = seed >>> 0;
    this.first = makeTrack({ seed: this.seed, from: null, k: 0, arm: 'first', x, z, h, first: true });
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

  /** Move every line and node still held by (dx, dz). */
  shift(dx, dz) {
    const seenE = new Set(), seenN = new Set(), seenL = new Set();
    const doLine = (ln) => {
      if (!ln || seenL.has(ln)) return;
      seenL.add(ln);
      for (let i = 0; i < ln.px.length; i++) {
        ln.px[i] += dx;
        ln.pz[i] += dz;
      }
      ln.cx += dx;
      ln.cz += dz;
    };
    const doNode = (n) => {
      if (!n || seenN.has(n)) return;
      seenN.add(n);
      n.x += dx;
      n.z += dz;
      doEdge(n.edge);
      if (n._arms) for (const a of Object.values(n._arms)) doEdge(a);
    };
    const doEdge = (e) => {
      if (!e || seenE.has(e)) return;
      seenE.add(e);
      doLine(e.line);
      if (e.join) doLine(e.join.line);
      doNode(e.from);
      doNode(e.end);
    };
    // the Guideway still holds its first edge, so shift moves it too
    doEdge(this.first);
    doEdge(this.cur);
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
