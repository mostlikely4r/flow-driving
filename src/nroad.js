// F-31 step 1: the N-road. Off the motorway, round the roundabout and away along
// an 80 km/h single carriageway that goes on for as long as you drive.
//
// The road is a tree made as you go: edges (one road between two places, with a
// centre line of its own) and nodes (an aansluiting's ring, a roundabout, a
// T-junction). Everything about an edge or a node follows from its seed. The
// plan's section 10 says how it fits F-30's route.
//
// `NroadNet` is the part that lives: which edges and nodes are simulated around
// you, their traffic, the frame you drive in (`player.road`, `s`, `lat`, `dir`)
// and the surface under your car. No Three.js: `nroadScenery.js` draws the
// roads and `roundaboutView.js` the cars.
import { CONFIG } from './config.js';
import { Road, ROAD_STEP } from './road.js';
import { Traffic } from './traffic.js';
import { laneLat, guardrailLat } from './layout.js';
import { ringOf, flare, RING, SPLITTER, ARM_END } from './junctionDrive.js';
import { bendOf } from './wander.js';
import { crossRoadY, junction, junctionsNear, ESTATE_BLOCK, ESTATE_SHARE } from './junctions.js';
import { junctionHasEstate } from './land.js';
import { parallelOf, SideLive } from './parallelRoad.js';
import { inFarLand } from './tunnel.js';
import { Ring, arcFor, bodyBoxes, brakeTo, gapFor, wrap } from './roundabout.js';
import { mulberry32, clamp, wrapAngle, smooth01, hash01, KMH } from './util.js';
import { HILL, hillOf, roadAt, hillRails, laneTurn } from './futureRoad.js';
import { Ride, gateD, bayOuter, BAY, BAY_HALF } from './ride.js';
import { CUT } from './farGround.js';
import { highLandOf } from './farRoads.js';

// ------------------------------------------------------------------ classes
/**
 * Cross-sections, in metres from the road's middle: `gap` half the green strip
 * between the lines, `half` the edge of the asphalt, `strip` of the grass-block
 * strip, then the verge to `ditch[0]` and the ditch to `ditch[3]`.
 */
export const NCLASS = {
  'N-80': { limit: 80, lane: 3.1, gap: 0.4, off: 1.95, half: 3.62, strip: 4.2, ditch: [7.0, 8.1, 9.0, 10.1] },
  'N-minor': { limit: 60, lane: 2.75, gap: 0, off: 1.375, half: 2.9, strip: 3.4, ditch: [5.6, 6.5, 7.2, 8.1] },
};

/** F-48: the far land's own: the planters stand where the verge was, and the water begins right behind them. */
export const NCLASS_FAR = {
  'N-80': { ...NCLASS['N-80'], strip: 3.8, ditch: [5.0, 5.4, 7.9, 8.3] },
  'N-minor': NCLASS['N-minor'],
};

/** Levels: the road, the field beside it, the ditch's bed and its water. */
export const NY = 0.1;
export const N_FIELD_Y = -0.27;
export const N_DITCH_Y = -1.15;
export const N_WATER_Y = -0.85;
export const N_FIELD_OUT = 200; // the drawn field stops here; so do you

/** What is simulated (10.4). */
export const LIVE = { ahead: 1200, behind: 700, arm: 500, sleep: 1200, wake: 1000 };

/** Trees hide where an arm is cut: from here to here along it, both sides. */
export const COVER = [250, 560];

/** Is there a row of trees along the edge at s (hiding a cut)? */
export const covered = (edge, s) => [0, 1].some((end) => {
  const d = end ? edge.L - s : s;
  return d > COVER[0] + (edge.rootAt(end) ? 60 : 0) && d < COVER[1];
});

// Made-up villages (no real ones).
export const VILLAGES = [
  'Oudelande', 'Westerbroek', 'Lagewaard', 'Hoogveen', 'Nieuwerdijk', 'Zandkamp', 'Moerwijk', 'Elzendorp', 'Kerkwetering',
  'Bovenmeer', 'Sluisoord', 'Weidehaven', 'Rietkerk', 'Achterdijk', 'Molenhoek', 'Broekhuizerdijk', 'Vlietzicht', 'Dorrewold',
];

const NO_BRIDGES = [];
const FLAT_M = 20; // m between the places where the high land's roads look how level it is beside them
/** The high land's bridges: the deck goes on this far past the grass-block strip, to its rail. */
export const DECK_OUT = 0.6;
/**
 * The high land's guardrails: where the land lies `near` m under the road at the strip's outer edge and `far` m at 60 m,
 * on that side, so far past the strip. (Its banks are 1 in 3 at most, so it never falls 3 m within 10 m of the verge.)
 */
export const RAIL = { near: 3.5, far: 10, at: 60, out: 0.75, least: 40, join: 60, ends: 60, soft: 12 };

const step2 = (x) => Math.max(ROAD_STEP, Math.round(x / ROAD_STEP) * ROAD_STEP);
const TAU = Math.PI * 2;

// ------------------------------------------------------------------ the centre line
/** An edge's line: s = 0 in the parent node's centre, straight on past both ends. */
export class NLine extends Road {
  constructor(x, z, h, queue) {
    super(1);
    const pad = 120; // (a car on the node still has a frame on either side)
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

/**
 * The curves of an edge of about `want` metres, which is planned to the last
 * metre: straight, curve, straight, ... and 200 m straight into the next node.
 */
function planEdge(rng, cls, want, { lead = 140, tail = 200, firstSign = 0, bend = false } = {}) {
  const q = [];
  let len = 0, drift = 0;
  const bends = [];
  const add = (l, k0, k1) => {
    q.push({ len: l, k0, k1 });
    len += l;
  };
  const curve = (R, theta, sign, trans) => {
    const k = sign / R;
    const arc = step2(Math.max(20, theta * R - trans));
    add(trans, 0, k);
    add(arc, k, k);
    add(trans, k, 0);
    drift += sign * (arc + trans) / R;
  };
  add(step2(lead), 0, 0);
  // the first curve takes the far part of the arm out of sight of the node
  curve(cls === 'N-80' ? 400 + rng() * 150 : 280 + rng() * 120, 0.55 + rng() * 0.2, firstSign || (rng() < 0.5 ? -1 : 1), 60);
  let bendLeft = bend;
  while (true) {
    const straight = step2(180 + rng() * 700);
    const sign = Math.abs(drift) > 0.45 ? -Math.sign(drift) : rng() < 0.5 ? -1 : 1;
    if (bendLeft && len > want * 0.35) {
      // the odd right-angled bend, at an advisory 60
      const R = 250 + rng() * 60, theta = 1.25 + rng() * 0.3;
      if (len + straight + theta * R + 80 + 200 > want + 400) break;
      add(straight, 0, 0);
      const s0 = len;
      curve(R, theta, sign, 80);
      drift = 0;
      bends.push({ s0, s1: len, kmh: 60, sign });
      bendLeft = false;
      continue;
    }
    const R = 400 + rng() * 800, theta = 0.2 + rng() * 0.45;
    if (len + straight + theta * R + 160 > want - 150) break;
    add(straight, 0, 0);
    curve(R, theta, sign, step2(60 + rng() * 50));
  }
  add(step2(Math.max(tail, want - len)), 0, 0);
  return { queue: q, L: len, bends };
}

// ------------------------------------------------------------------ the motorways
/**
 * A motorway the N-roads meet (5.5). Only one is awake at a time, the one you
 * are near, and the `Route` object everyone holds is that one: `snap` keeps the
 * others as you left them, `pose` says where one you have not seen yet lies.
 */
export class Way {
  constructor({ salt = 0, pose = null } = {}) {
    this.salt = salt;
    this.pose = pose; // { seed, s, x, z, h, route }: how Route.retarget makes it
    this.snap = null;
    this.roots = new Map(); // junction block -> { 1: edge, -1: edge }
  }
}

/** The junction of another motorway an N-road comes out at: far along it, so it goes on both ways. */
const FAR_BLOCKS = [20, 60];
export function pickJunction(seed, avoid) {
  const ok = [];
  for (let b = FAR_BLOCKS[0]; b < FAR_BLOCKS[1]; b++) {
    const j = junction(b);
    // (never one that may have a distribution centre where the N-road comes in)
    if (j.route !== avoid && !(hash01(Math.floor(j.sBridge / ESTATE_BLOCK), 41) < ESTATE_SHARE)) ok.push(j);
  }
  return ok.length ? ok[Math.floor(hash01(seed, 502) * ok.length)] : junction(FAR_BLOCKS[0]);
}

// ------------------------------------------------------------------ edges and nodes
let NEXT = 1;

/** The first draws of an edge's own rng: how long it is and where it bends. */
function edgePlan(rng, cls, root, gate = false) {
  const want = cls === 'N-80' ? 2000 + rng() * 2700 : 1050 + rng() * 1700;
  const opt = root ? { lead: 340, firstSign: root.firstSign } : { bend: rng() < (cls === 'N-80' ? 0.3 : 0.4) };
  // (a gate's last stretch lies in the motorway's own land: straight, and no sharp bend that could bring it back there)
  return planEdge(rng, cls, want, gate ? { tail: 340 } : opt);
}

/** The N-road that starts at junction j's roundabout on side sg: its seed, its place and its first turn. */
export function rootSpec(road, netSeed, j, sg) {
  const c = ringOf(j, sg);
  const p = road.sample(j.sBridge, {});
  const seed = (Math.imul(netSeed + 101, 0x85ebca6b) ^ Math.imul(j.b * 2 + (sg > 0 ? 1 : 0) + 7, 0xc2b2ae35)) >>> 0;
  const rng = mulberry32(seed);
  // away from a distribution centre beside the junction (it lies past the bridge)
  const back = -sg; // the turn that takes you against the motorway's direction
  const firstSign = junctionHasEstate(j) ? back : rng() < 0.5 ? back : -back;
  return {
    seed, firstSign, num: `N${200 + Math.floor(rng() * 190)}`, lat: Math.abs(c.lat),
    x: p.x + p.nx * c.lat, z: p.z + p.nz * c.lat, h: sg > 0 ? p.h - Math.PI / 2 : p.h + Math.PI / 2,
  };
}

/** Where that N-road runs, { line, L }, without making the edge (the railway keeps clear of it, F-49). */
export function rootLine(road, netSeed, j, sg) {
  const r = rootSpec(road, netSeed >>> 0, j, sg);
  const plan = edgePlan(mulberry32(r.seed), 'N-80', r);
  return { line: new NLine(r.x, r.z, r.h, plan.queue), L: plan.L };
}

/**
 * One road from `from` (its arm `h` outward) to a node made with it. `since`
 * counts the roundabouts since the last aansluiting: about every third one is
 * the next (one in 2-4), and not onto the motorway you came from (`avoid`).
 */
export class NEdge {
  constructor({ from, h, cls, num, seed, root = null, since = 0, avoid = null, far = false, fixed = null, mapped = null }) {
    this.id = NEXT++;
    this.cls = cls;
    this.C = (far ? NCLASS_FAR : NCLASS)[cls];
    this.num = num;
    this.seed = seed >>> 0;
    this.a = from;
    this.since = since;
    this.avoid = avoid;
    this.far = !!far; // F-48: in the far land's own N-road: the future's road, made from a far one
    // {j, sg, lat, G, way, end}: one end of it is a motorway junction's ring (end 0: it starts there)
    this.root = root;
    this.mapped = mapped; // F-48, the high land: a link of the far land's map: { link, line, to, village, noLorries, ground }
    if (mapped) {
      const { link, line } = mapped;
      this.L = line.L;
      this.line = line;
      this.bends = link.bends;
      this.pass = mapped.noLorries;
      this.village = mapped.village;
      this.hill = link.terrace ? { c: (link.terrace[0] + link.terrace[1]) / 2 } : null;
      this.b = mapped.to;
      this.bays = mapped.bays || null; // the viewpoints' lay-bys, [{ c, sg, h }]
      this.flats = [1, -1].map(() => new Float32Array(Math.ceil(line.L / FLAT_M) + 2).fill(NaN));
      return;
    }
    const rng = mulberry32(this.seed);
    const gate = CONFIG.nroadBack && cls === 'N-80' && !root && since > 0 && !this.far && hash01(this.seed, 501) < 1 / Math.max(1, 4 - since);
    // F-89: a road whose shape is given (the arm to a gatehouse, the N-roads from one)
    const plan = fixed || edgePlan(rng, cls, root, gate);
    this.L = plan.L;
    this.bends = plan.bends || [];
    this.line = new NLine(from.x, from.z, h, plan.queue);
    this.pass = !!(fixed && fixed.pass); // F-48: a mountain pass: no lorries
    this.village = fixed ? fixed.village ?? null : VILLAGES[Math.floor(rng() * VILLAGES.length)];
    this.line.ensure(this.L + 20);
    const e = this.line.sample(this.L, {});
    const node = { x: e.x, z: e.z, h: e.h, parent: this, seed: (this.seed * 31 + 7) >>> 0 };
    if (gate) {
      // you arrive at the near roundabout, square to a motorway that runs to your left
      // and right: its on-ramp is the first arm right, the bridge is straight on
      const j = pickJunction(this.seed, avoid);
      const G = guardrailLat(Math.max(2, CONFIG.lanes | 0)), lat = G + 45;
      const H = e.h - Math.PI / 2;
      const way = new Way({
        salt: this.seed, pose: { seed: (this.seed ^ 0x5f3759df) >>> 1, s: j.sBridge, x: e.x + Math.cos(H) * lat, z: e.z - Math.sin(H) * lat, h: H, route: j.route },
      });
      this.root = { j, sg: 1, lat, G, way, end: 1 };
      way.roots.set(j.b, { 1: this });
      this.b = new NNode({ type: 'aansluiting', ...node, far: this.far });
      this.b._arms = [{ h: e.h + Math.PI, edge: this, end: 1, role: 'from' }];
    } else this.b = new NNode({ type: cls === 'N-80' ? 'roundabout' : 'tjunction', ...node, far: this.far });
    // (F-89: a fixed road has no hill unless its maker gives it one)
    if (fixed) this.hill = null;
  }

  /** Is this end (0: the start) a motorway junction's roundabout? */
  rootAt(end) {
    return !!this.root && this.root.end === end;
  }

  /** F-89: is this end (0: the start) a gatehouse? */
  gateAt(end) {
    const n = end ? this.b : this.a;
    return !!n && n.type === 'gate';
  }

  /** Metres from the motorway junction's roundabout at s (Infinity: this road has none). */
  rootD(s) {
    return !this.root ? Infinity : this.root.end ? this.L - s : s;
  }

  /** The node of the N-roads themselves you are at, within `r` metres. */
  nodeAt(s, r = 60) {
    return this.L - s < r && !this.rootAt(1) && !this.gateAt(1) ? this.b : s < r && !this.rootAt(0) && !this.gateAt(0) ? this.a : null;
  }

  /** The level of the asphalt: an aansluiting's crossing road lies on the field, the N-road just above it. */
  roadY(s) {
    if (this.mapped && !(this.rootD(s) < ARM_END + 76 - this.root?.lat)) return this.line.yAt(s);
    if (!this.root) return NY;
    const from = ARM_END - 4 - this.root.lat, d = this.rootD(s);
    if (d < from) return crossRoadY(this.root.lat + Math.max(0, d), this.root.G);
    return -0.24 + (NY + 0.24) * smooth01((d - from) / 80);
  }

  /**
   * How much of a ditch there is at s: none beside a node or the junction's own works, and 320 m from a gate.
   * On the map's roads a side has its own (`sg`; 0: the least of the two).
   */
  ditchK(s, sg = 0) {
    const from = (end) => (this.gateAt(end) ? 320 : this.rootAt(end) ? ARM_END + 60 - this.root.lat : 40);
    const k = Math.min(smooth01((s - from(0)) / 25), smooth01((this.L - from(1) - s) / 25));
    if (!this.mapped || !k) return k;
    return k * (sg ? this.flatK(s, sg) : Math.min(this.flatK(s, 1), this.flatK(s, -1)));
  }

  /** The high land: 1 where water would lie still beside the road, 0 where the road climbs 3% or the land falls away 8%. */
  flatK(s, sg) {
    const F = this.flats[sg > 0 ? 0 : 1], u = clamp(s / FLAT_M, 0, F.length - 1.001), i = Math.floor(u);
    const at = (k) => {
      if (Number.isNaN(F[k])) {
        const q = k * FLAT_M, l = this.C.ditch[3] + 20, w = this.line.toWorld(q, sg * l, {});
        const fall = (this.line.yAt(q) - CUT.field - this.mapped.ground.bareAt(w.x, w.z)) / 20;
        F[k] = this.bridges.some((b) => q > b.s0 - 25 && q < b.s1 + 25) || (this.bays && this.bays.some((b) => b.sg === sg && Math.abs(q - b.c) < BAY_HALF + 35)) ? 0
          : smooth01((0.08 - fall) / 0.02) * smooth01((0.03 - Math.abs(this.line.gradeAt(q))) / 0.015);
      }
      return F[k];
    };
    return at(i) + (at(i + 1) - at(i)) * (u - i);
  }

  /** The high land: where this road stands on a bridge over the guideway, [{ s0, s1 }]. */
  get bridges() {
    return this._bridges || NO_BRIDGES;
  }

  /** The bridge at s, or null. */
  bridgeAt(s) {
    return this.mapped ? this.bridges.find((b) => s > b.s0 && s < b.s1) || null : null;
  }

  /** The high land: the guardrails of side sg, [{ s0, s1 }]. */
  railsOn(sg) {
    this._rails ||= {};
    if (this._rails[sg]) return this._rails[sg];
    const out = [], { ground } = this.mapped, hill = this.hill, p = {};
    const falls = (s, l, by) => {
      this.line.toWorld(s, sg * l, p);
      return ground.bareAt(p.x, p.z) < this.line.yAt(s) - by;
    };
    for (let s = RAIL.ends; s <= this.L - RAIL.ends; s += 10) {
      if (this.rootD(s) < 400 || (hill && Math.abs(s - hill.c) < HILL.wide + 20)) continue;
      if (this.bays && this.bays.some((b) => b.sg === sg && Math.abs(s - b.c) < BAY_HALF + 10)) continue;
      if (this.bridgeAt(s) || !falls(s, CUT.out, RAIL.near) || !falls(s, RAIL.at, RAIL.far)) continue;
      const last = out[out.length - 1];
      const clear = (a, b) => !this.bridges.some((q) => q.s0 < b && q.s1 > a) && !(this.bays && this.bays.some((q) => q.sg === sg && q.c - BAY_HALF - 10 < b && q.c + BAY_HALF + 10 > a)) && !(hill && hill.c > a && hill.c < b);
      if (last && s - last.s1 <= RAIL.join && clear(last.s1, s)) last.s1 = s;
      else out.push({ s0: s, s1: s });
    }
    return (this._rails[sg] = out.filter((r) => r.s1 - r.s0 >= RAIL.least));
  }

  /** The high land: how far from the middle a guardrail or a lay-by's low wall stands at s on side sg, or null. */
  railAt(s, sg) {
    if (!this.mapped) return null;
    if (this.bays) for (const b of this.bays) if (b.sg === sg && Math.abs(s - b.c) <= BAY_HALF - BAY.taper + 4) return BAY.hi + 0.3;
    return this.railsOn(sg).some((r) => s >= r.s0 && s <= r.s1) ? this.C.strip + RAIL.out : null;
  }

  /** The high land: the ground at a place in the world past this road's own strip, with what the hubs at its ends lay on it. */
  landY(x, z) {
    let g = this.mapped.ground.at(x, z);
    for (const n of [this.a, this.b]) if (n.hub && Math.hypot(x - n.x, z - n.z) < CUT.hubOut) g = Math.max(g, Math.min(hubGroundY(n, x, z), n.y - CUT.field));
    return g;
  }

  /**
   * The high land: the ground beside a road of the map. Its own strip, hung from the road's height, to the
   * ditch; from there it goes over into the map's ground, on which it lies from CUT.out on.
   */
  mapGroundY(s, l) {
    const C = this.C, y = this.roadY(s), sg = l < 0 ? -1 : 1, a = Math.abs(l);
    if (a <= C.half || (this.bays && a <= bayOuter(this, s, sg))) return y;
    const D = this.rootD(s), lat = this.root ? this.root.lat : 0;
    if (D < ARM_END - 4 - lat) return Math.max(N_FIELD_Y, y - 0.02 - Math.max(0, a - 7) * 0.5);
    const w = this.line.toWorld(s, l, {}), bridge = this.bridgeAt(s);
    if (bridge) return a <= DECK_OUT + C.strip ? y - 0.02 : this.landY(w.x, w.z);
    const f = this.line.yAt(s) - CUT.field, d3 = C.ditch[3];
    if (a <= d3) return this.profile(s, a, y, f, this.ditchK(s, sg));
    let g = this.landY(w.x, w.z);
    // (the motorway draws its own land here, level with the field)
    if (D < 376 - lat) g = N_FIELD_Y + (g - N_FIELD_Y) * smooth01((D - 316 + lat) / 60);
    if (a >= CUT.out) return g;
    return Math.max(g, Math.min(f + (g - f) * smooth01((a - d3) / (CUT.out - d3)), this.mapped.ground.capAt(w.x, w.z)));
  }

  /** From the asphalt's edge to the ditch's far side: the road at y, the field at f. */
  profile(s, l, y, f, k) {
    const C = this.C, [d0, d1, d2, d3] = C.ditch;
    const v0 = Math.min(y - 0.12, f + 0.15), bed = f + (N_DITCH_Y - N_FIELD_Y) * k;
    const pts = [[C.half, y], [C.strip, y - 0.02], [d0, Math.min(v0, f + 0.05)], [d1, bed], [d2, bed], [d3, f]];
    for (let i = 1; i < pts.length; i++) {
      if (l <= pts[i][0]) return pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * (l - pts[i - 1][0])) / (pts[i][0] - pts[i - 1][0]);
    }
    return f;
  }

  /** The ground's height `l` metres from the road's middle (either side). */
  groundY(s, l) {
    if (this.mapped) return this.mapGroundY(s, l);
    const C = this.C, y = this.roadY(s);
    // F-89 B.5: the lay-by of an N-road from a gatehouse (on the right of s) is asphalt too
    const bay = l > 0 ? bayOuter(this, s) : 0;
    l = Math.abs(l);
    if (l <= C.half || (bay > C.half && l <= bay)) return y;
    // the crossing road's embankment: a 14 m top and 1:2 sides
    if (this.root && this.rootD(s) < ARM_END - 4 - this.root.lat) return Math.max(N_FIELD_Y, y - 0.02 - Math.max(0, l - 7) * 0.5);
    const [d0, d1, d2, d3] = C.ditch;
    const v0 = Math.min(y - 0.12, -0.12), f = N_FIELD_Y;
    const bed = f + (N_DITCH_Y - f) * this.ditchK(s);
    const pts = [[C.half, y], [C.strip, y - 0.02], [d0, Math.min(v0, f + 0.05)], [d1, bed], [d2, bed], [d3, f]];
    for (let i = 1; i < pts.length; i++) {
      if (l <= pts[i][0]) return pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * (l - pts[i - 1][0])) / (pts[i][0] - pts[i - 1][0]);
    }
    return f;
  }

  /** The limit's advisory at s, or null. */
  bendAt(s) {
    return this.bends.find((b) => s > b.s0 && s < b.s1) || null;
  }
}

/** A place where roads meet. Its other arms are made when it is first needed. */
export class NNode {
  constructor({ type, x, z, y = NY, h, parent = null, seed, far = false, hub = null }) {
    this.type = type;
    this.x = x;
    this.z = z;
    this.y = y; // the level of its asphalt
    this.hub = hub; // F-48, the high land: { id, map }: a hub of the far land's map, whose arms are its links
    this.h = h; // the heading you arrive with
    this.parent = parent;
    this.seed = seed;
    this.far = !!far; // F-48: every road that leaves it is a far one
    this._arms = null;
  }

  /**
   * [{ h, edge, end, role }]: `end` 0 where the edge starts here, 1 where it
   * ends here; `role` is 'on' (the same road continuing), 'cross' (another
   * N-80), 'minor' or 'from' (the road you came by as the world was made).
   */
  get arms() {
    return this._arms || this.expand();
  }

  expand() {
    if (this.hub) return (this._arms = this.hub.map.armsAt(this.hub.id));
    const rng = mulberry32(this.seed);
    const P = this.parent;
    const arms = [{ h: this.h + Math.PI, edge: P, end: 1, role: 'from' }];
    this._arms = arms;
    const child = (h, cls, num, role) => arms.push({
      h, end: 0, role,
      edge: new NEdge({
        from: this, h, cls, num, seed: (this.seed ^ Math.imul(arms.length + 1, 0x9e3779b1)) >>> 0,
        since: P.since + (this.type === 'roundabout' ? 1 : 0), avoid: P.avoid, far: this.far,
      }),
    });
    const other = () => {
      let n;
      do n = `N${200 + Math.floor(rng() * 190)}`; while (n === P.num);
      return n;
    };
    const skew = () => (rng() - 0.5) * 0.24; // about right angles, never quite
    if (this.type === 'tjunction') {
      const num = other();
      child(this.h + Math.PI / 2, 'N-80', num, 'cross');
      child(this.h - Math.PI / 2, 'N-80', num, 'cross');
      return arms;
    }
    const L = Math.PI / 2, r = rng();
    if (r < 0.25) {
      // two N-roads cross
      const num = other(), t = skew();
      child(this.h + L + t, 'N-80', num, 'cross');
      child(this.h, 'N-80', P.num, 'on');
      child(this.h - L + t, 'N-80', num, 'cross');
    } else if (r < 0.65) {
      // straight on, and a small road to one side
      const sg = rng() < 0.5 ? 1 : -1;
      if (sg > 0) child(this.h + L + skew(), 'N-minor', null, 'minor');
      child(this.h + skew() * 0.5, 'N-80', P.num, 'on');
      if (sg < 0) child(this.h - L + skew(), 'N-minor', null, 'minor');
    } else if (r < 0.8) {
      // a small road either side
      child(this.h + L + skew(), 'N-minor', null, 'minor');
      child(this.h, 'N-80', P.num, 'on');
      child(this.h - L + skew(), 'N-minor', null, 'minor');
    } else {
      // the N-road turns off, the small road is the one opposite you or aside
      const sg = rng() < 0.5 ? 1 : -1;
      child(this.h + sg * L + skew(), 'N-80', P.num, 'on');
      child(this.h + skew() * 0.5, 'N-minor', null, 'minor');
    }
    // F-89 B.1: on a far roundabout one arm becomes the way to a gatehouse: the first minor
    // arm (the first cross arm when there is none). The other arms keep their seeds and shapes.
    if (this.far && (P.root && P.root.end === 0 || hash01(this.seed, 613) < 1 / 3)) {
      let j = arms.findIndex((a) => a.role === 'minor');
      if (j < 0) j = arms.findIndex((a) => a.role === 'cross');
      if (j >= 0) {
        const arm = arms[j];
        const seed = (this.seed ^ Math.imul(j + 2, 0x9e3779b1)) >>> 0;
        const e = new NEdge({
          from: this, h: arm.h, cls: 'N-80', num: P.num, seed, since: P.since + (this.type === 'roundabout' ? 1 : 0), avoid: P.avoid, far: true,
          fixed: { queue: [{ len: 600, k0: 0, k1: 0 }], L: 600 },
        });
        e.b = gateNode(e, 1);
        arms[j] = { h: arm.h, edge: e, end: 0, role: 'gate' };
      }
    }
    return arms;
  }

  /** What the signs say about an arm: road numbers and places. */
  armSign(arm) {
    const e = arm.edge, pass = this.hub && e.mapped && this.hub.map.passBy[this.hub.id] === e.mapped.link.id;
    return pass ? { ...this.nameSign(arm), pass } : this.nameSign(arm); // (F-48, the high land: the way to a mountain pass)
  }

  nameSign(arm) {
    const e = arm.edge;
    if (arm.role === 'gate') return { num: null, place: 'Guideway' };
    if (this.hub && this.hub.map.leadsHome(this.hub.id, e)) return this.hub.map.homeSign(this.hub.id);
    if (e.rootAt(1 - arm.end)) return { num: e.root.j.route, place: e.root.j.place[0], motorway: true };
    return { num: e.num, place: e.village, minor: e.cls === 'N-minor' };
  }
}

/** F-89: a gatehouse at one end of a road: a node that never expands, with the one arm `from`. */
function gateNode(edge, end) {
  const q = edge.line.sample(end ? edge.L : 0, {});
  const n = new NNode({
    type: 'gate', x: q.x, z: q.z, h: end ? q.h : wrapAngle(q.h + Math.PI), parent: edge, seed: (edge.seed * 31 + 7) >>> 0, far: edge.far,
  });
  n._arms = [{ h: end ? wrapAngle(q.h + Math.PI) : q.h, edge, end, role: 'from' }];
  return n;
}

const armKey = (a) => `${a.edge.id}:${a.end}`;
/** Heading outward and distance from the node of a point on one of its arms. */
const distAt = (edge, end, s) => (end ? edge.L - s : s);
const sAt = (edge, end, d) => (end ? edge.L - d : d);

// ------------------------------------------------------------------ surfaces
const inTri = (p, w0, w1, d0, d1) => p.d > d0 && p.d < d1 && Math.abs(p.t) < w0 + ((w1 - w0) * (p.d - d0)) / (d1 - d0);

/** The high land: the ground round a roundabout, to 60 m from its middle: down to the field, and over into the map's ground. */
export function hubGroundY(node, x, z) {
  const rho = Math.hypot(x - node.x, z - node.z);
  const y = node.y - 0.12, f = node.y - CUT.field;
  if (rho <= CUT.hub) return y - Math.max(0, Math.min(1, (rho - 34) / (CUT.hub - 34))) * (y - f);
  const g = node.hub.map.ground.at(x, z);
  return rho >= CUT.hubOut ? g : Math.max(g, f + (g - f) * smooth01((rho - CUT.hub) / (CUT.hubOut - CUT.hub)));
}

/** What lies at (x, z) within about 45 m of a node: {y, kind}, or null when it is the edges' business. */
export function nodeSurface(node, x, z) {
  const dx = x - node.x, dz = z - node.z;
  const rho = Math.hypot(dx, dz);
  if (rho > 45) return null;
  const y = node.y;
  let onArm = rho > 45;
  if (node.type === 'roundabout') {
    if (rho < RING.rApron) return { y: y + 0.12, kind: 'island' };
    if (rho < RING.rIsland) return { y: y + 0.03, kind: 'apron' };
    if (rho <= RING.rOuter) return { y, kind: 'asphalt' };
  }
  for (const a of node.arms) {
    const ux = Math.sin(a.h), uz = Math.cos(a.h);
    const p = { d: dx * ux + dz * uz, t: dx * uz - dz * ux };
    if (p.d < 0) continue;
    if (p.d > 31 && Math.abs(p.t) <= a.edge.C.ditch[1]) onArm = true;
    if (node.type === 'roundabout') {
      if (inTri(p, SPLITTER.w0, SPLITTER.w1, SPLITTER.d0, SPLITTER.d1)) return { y: y + SPLITTER.y, kind: 'apron' };
      if (p.d < 32 && Math.abs(p.t) <= flareAt(a.edge.C, p.d)) return { y, kind: 'asphalt' };
    } else if (p.d < 32 && Math.abs(p.t) <= mouthAt(node, a, p.d)) return { y, kind: 'asphalt' };
  }
  // the ground between the arms, falling to the field
  if (node.hub) return onArm ? null : { y: hubGroundY(node, x, z), kind: 'grass' };
  return onArm ? null : { y: y - 0.12 - Math.max(0, rho - 34) * ((y - 0.12 - N_FIELD_Y) / 12), kind: 'grass' };
}

/** Half the width of an arm's asphalt d metres from a roundabout's centre: it widens along the arcs. */
export function flareAt(C, d) {
  return flare(C.half, C.off, d);
}

/** The same at a T-junction: the minor arm's mouth opens out with 9 m corners. */
export const T_CORNER = 9;
export function mouthAt(node, arm, d) {
  const C = arm.edge.C;
  if (arm.edge.cls !== 'N-minor') return C.half;
  const main = node.arms.find((a) => a !== arm).edge.C.half;
  const x = T_CORNER - (d - main);
  if (x <= 0) return C.half;
  return C.half + T_CORNER - Math.sqrt(Math.max(0, T_CORNER ** 2 - Math.min(x, T_CORNER) ** 2));
}

// ------------------------------------------------------------------ the T-junction
/** A smooth path between two poses, by arc length. */
export class Path {
  constructor(p, q) {
    const k = Math.hypot(q.x - p.x, q.z - p.z) * 0.42;
    const a = [p.x + Math.sin(p.yaw) * k, p.z + Math.cos(p.yaw) * k];
    const b = [q.x - Math.sin(q.yaw) * k, q.z - Math.cos(q.yaw) * k];
    this.pts = [];
    let s = 0;
    for (let i = 0; i <= 40; i++) {
      const t = i / 40, u = 1 - t;
      const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      const x = w[0] * p.x + w[1] * a[0] + w[2] * b[0] + w[3] * q.x;
      const z = w[0] * p.z + w[1] * a[1] + w[2] * b[1] + w[3] * q.z;
      const L = this.pts[i - 1];
      if (L) s += Math.hypot(x - L.x, z - L.z);
      this.pts.push({ x, z, s });
    }
    this.len = s;
    this.p = p;
    this.q = q;
    this.y = p.y ?? NY;
  }

  at(s) {
    const from = s < 0 ? this.p : this.q;
    if (s < 0 || s > this.len) {
      const d = s < 0 ? s : s - this.len;
      return { x: from.x + Math.sin(from.yaw) * d, z: from.z + Math.cos(from.yaw) * d, yaw: from.yaw, y: this.y };
    }
    let i = 1;
    while (i < 40 && this.pts[i].s < s) i++;
    const a = this.pts[i - 1], b = this.pts[i];
    const t = (s - a.s) / Math.max(1e-6, b.s - a.s);
    const A = this.pts[Math.max(0, i - 2)], B = this.pts[Math.min(40, i + 1)];
    const y0 = Math.atan2(b.x - A.x, b.z - A.z), y1 = Math.atan2(B.x - a.x, B.z - a.z);
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, yaw: y0 + wrapAngle(y1 - y0) * t, y: this.y };
  }
}

export const T_IN = 13; // metres before the middle where a turning path starts or ends on the main road
export const T_LINE = 7.5; // the shark's teeth on the minor arm, metres from the middle

/**
 * A T-junction: the minor arm gives way to both directions of the main road, by
 * the ring's own entry rule with the longer gaps an 80 road asks for. `links`
 * are the three arms' roads (minor, left, right as the minor road arrives).
 */
class Tee {
  constructor(node, links, rng) {
    this.node = node;
    this.rng = rng;
    this.links = links;
    [this.M, this.L, this.R] = links;
    this.cars = []; // turning
    this.lastGo = -1e9;
    this.player = null;
    const M = this.M, dM = T_LINE + 1;
    this.paths = {
      left: new Path(M.inPose(dM), this.L.outPose(T_IN + 3)),
      right: new Path(M.inPose(dM), this.R.outPose(T_IN)),
      into: new Path(this.L.inPose(T_IN + 4), M.outPose(T_IN + 2)), // (from the left arm, the minor road is on the right)
    };
    this.dM = dM;
  }

  all() {
    return this.cars;
  }

  pose(car, ahead = 0) {
    const p = car.path.at(car.travel + ahead);
    return p;
  }

  /** Metres and seconds to the junction's middle of the nearest car coming along the main road from `link`. */
  gapFrom(link) {
    let t = Infinity;
    for (const v of link.inTr.vehicles) {
      const d = link.dist(link.inTr.dir * v.u);
      if (v.turnsInto && d < 60) continue; // its right indicator is on: it turns off before us
      if (d > -8) t = Math.min(t, Math.max(0, d - v.len / 2 - 4) / Math.max(5, v.v));
    }
    const p = this.player;
    if (p && p.link === link && p.inward && p.d > -8) t = Math.min(t, Math.max(0, p.d - 6) / Math.max(5, p.v));
    return t;
  }

  clear(car, turn, t) {
    if (car.v < 3 && t - this.lastGo < 2.5) return false;
    // from the left always, and from the right as well for a left turn
    // (a lorry takes some 8 s to have all of itself out of the way)
    const slow = car.type === 'truck' ? 3 : 0;
    if (this.gapFrom(this.L) < gapFor(car) + 2.2 + slow) return false;
    if (turn === 'left' && this.gapFrom(this.R) < gapFor(car) + 2.8 + slow) return false;
    // nobody in the way: a car still turning, or just past on the main road
    for (const o of this.cars) if (o.path === this.paths.left || (o.path === this.paths.right && turn === 'right')) {
      if (o.path.len - o.travel > 4 && t - this.lastGo < 4) return false;
    }
    if (this.player && this.player.near < 14) return false;
    const into = turn === 'left' ? this.L : this.R;
    const tail = into.tail();
    return !tail || tail.d > T_IN + (tail.len + car.len) / 2 + 3;
  }

  approach(link, car, d, t) {
    if (link === this.M) {
      car.turn ||= this.rng() < 0.5 ? 'left' : 'right';
      if (d < 70) car.indicator = car.turn === 'left' ? -1 : 1;
      const dl = d - T_LINE - car.len / 2;
      const v = brakeTo(car.v, 18 * KMH, dl - 1);
      if (dl < 25 && !this.clear(car, car.turn, t)) return Math.min(v, brakeTo(car.v, 0, dl - 0.3, 2.2), dl < 0.5 ? -car.v * 4 : Infinity);
      return v;
    }
    if (link === this.L) {
      if (car.turnsInto == null && d < 400) car.turnsInto = this.rng() < 0.12;
      if (car.turnsInto && d < 400) {
        if (d < 130) car.indicator = 1;
        return brakeTo(car.v, 22 * KMH, d - T_IN - 6);
      }
    }
    return Infinity;
  }

  step(dt, t) {
    // over the line, or off the main road
    const m = this.M.front();
    if (m && m.d - T_LINE - m.car.len / 2 < 0.9 && this.clear(m.car, m.car.turn || 'right', t)) {
      const path = this.paths[m.car.turn || 'right'];
      this.M.release(m.car);
      this.begin(m.car, path, this.dM - m.d, m.car.turn === 'left' ? this.L : this.R);
      this.lastGo = t;
    }
    for (const car of [...this.L.inTr.vehicles]) {
      const d = this.L.dist(this.L.inTr.dir * car.u);
      if (!car.turnsInto || d > T_IN + 4) continue;
      this.L.release(car);
      this.begin(car, this.paths.into, T_IN + 4 - d, this.M);
    }
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const car = this.cars[i];
      const left = car.path.len - car.travel;
      const tail = car.to.tail();
      let gap = Infinity, vL = 0;
      if (tail) {
        gap = left + tail.d - car.outD - (car.len + tail.len) / 2;
        vL = tail.v;
      }
      for (const o of this.cars) if (o !== car && o.path === car.path && o.travel > car.travel) {
        const g = o.travel - car.travel - (car.len + o.len) / 2;
        if (g < gap) {
          gap = g;
          vL = o.v;
        }
      }
      const v0 = left < 5 ? 12 : car.type === 'truck' ? 5.5 : 7.5;
      const s = 2.2 + Math.max(0, car.v * 1.1 + (car.v * (car.v - vL)) / 3.4);
      car.acc = clamp((car.type === 'truck' ? 1 : 1.7) * (1 - (car.v / v0) ** 4 - (gap < 1e6 ? (s / Math.max(0.3, gap)) ** 2 : 0)), -6, 2);
      car.v = Math.max(0, car.v + car.acc * dt);
      car.travel += car.v * dt;
      car.brake = car.acc < -0.8;
      if (car.travel < car.path.len) continue;
      this.cars.splice(i, 1);
      car.to.outTr.adopt(car, car.to.s(car.outD + car.travel - car.path.len));
      car.turn = null;
      car.turnsInto = null;
    }
    // straight on along the main road: from one edge to the next
    for (const [a, b] of [[this.L, this.R], [this.R, this.L]]) {
      for (const car of [...a.inTr.vehicles]) {
        const d = a.dist(a.inTr.dir * car.u);
        if (d > 0) continue;
        const { acc, brake } = car;
        a.release(car);
        b.outTr.adopt(car, b.s(-d));
        Object.assign(car, { acc, brake, turnsInto: null });
      }
    }
  }

  begin(car, path, travel, to) {
    car.leg = 'tee';
    car.path = path;
    car.travel = travel;
    car.to = to;
    car.outD = to === this.M ? T_IN + 2 : to === this.L ? T_IN + 3 : T_IN;
    this.cars.push(car);
  }

  /** Things ahead on the main road that the edges' own traffic cannot see (called before the traffic steps). */
  phantoms() {
    for (const [a, b] of [[this.L, this.R], [this.R, this.L]]) {
      // the first cars beyond the middle, and whoever is turning onto that lane
      const seen = [];
      const tail = b.tail();
      if (tail) seen.push({ d: tail.d, v: tail.v, len: tail.len, acc: tail.acc });
      for (const c of this.cars) {
        if (c.to !== b) continue;
        const o = { d: c.outD - (c.path.len - c.travel), v: c.v, len: c.len, acc: c.acc };
        if (c.path.len - c.travel < 9) seen.push(o);
      }
      const p = this.player;
      if (p && p.cross) seen.push({ d: b === this.R ? p.alongR : -p.alongR, v: p.cross === b ? Math.max(0, p.vAlong(b)) : 0, len: 4.8, acc: 0 });
      for (const o of seen) a.phantom(-o.d, o);
      for (const c of this.cars) if (c.to === b) b.phantomOut(c.outD - (c.path.len - c.travel), c);
    }
    for (const c of this.cars) {
      if (c.to === this.M) this.L.phantom(T_IN + 4 - c.travel, c);
      if (c.path !== this.paths.into && c.travel < 14) this.M.phantom(this.dM - c.travel, c);
    }
  }
}

// ------------------------------------------------------------------ one arm of a live node
/**
 * A live node's view of one arm's road: distances from the node's centre, the
 * traffic toward it (`inTr`) and away from it (`outTr`).
 */
class Link {
  constructor(live, arm) {
    this.live = live; // LiveEdge
    this.edge = live.edge;
    this.arm = arm;
    this.end = arm.end;
    this.off = live.edge.C.off;
    this.inTr = live.tr[arm.end ? 1 : -1];
    this.outTr = live.tr[arm.end ? -1 : 1];
    this._t = {};
  }

  dist(s) {
    return distAt(this.edge, this.end, s);
  }

  s(d) {
    return sAt(this.edge, this.end, d);
  }

  /** Where a car on the way in (or out) is, d metres from the centre. */
  inPose(d) {
    return this.edgePose(d, true);
  }

  outPose(d) {
    return this.edgePose(d, false);
  }

  edgePose(d, inward) {
    const dir = (inward ? this.inTr : this.outTr).dir;
    const s = this.s(d);
    const p = this.edge.line.sample(s, this._t);
    return { x: p.x + p.nx * dir * this.off, z: p.z + p.nz * dir * this.off, yaw: p.h + (dir < 0 ? Math.PI : 0), y: this.edge.roadY(s) };
  }

  /** The last car driving away from the node: what the next one follows. */
  tail() {
    let best = null;
    const look = (v, len) => {
      const d = this.dist(this.outTr.dir * v.u);
      if (d > -12 && d < 120 && (!best || d < best.d)) best = { d, v: v.v, len, acc: v.acc || 0 };
    };
    for (const v of this.outTr.vehicles) look(v, v.len);
    const p = this.live.proxyOn(this.outTr.dir);
    if (p) look(p, p.len);
    return best;
  }

  /** The car nearest the node on its way in. */
  front() {
    let best = null;
    for (const car of this.inTr.vehicles) {
      const d = this.dist(this.inTr.dir * car.u);
      if (!best || d < best.d) best = { d, car };
    }
    return best;
  }

  release(car) {
    const i = this.inTr.vehicles.indexOf(car);
    if (i >= 0) this.inTr.vehicles.splice(i, 1);
  }

  /** From the ring: at the end of its exit arc a car drives on here. */
  take(car) {
    const { D } = arcFor(this.off);
    const over = car.travel - car.dExit - car.exit.arc.A;
    this.outTr.adopt(car, this.s(D + over));
    return true;
  }

  phantom(d, o) {
    this.push(this.inTr, d, o);
  }

  phantomOut(d, o) {
    this.push(this.outTr, d, o);
  }

  push(tr, d, o) {
    tr.phantoms.push({ u: tr.dir * this.s(d), v: o.v, len: o.len, acc: o.acc || 0, isObstacle: true, lane: 0, v0: o.v, a: 1, b: 2, T: 1, s0: 2, state: 'none', targetLane: 0, type: 'obstacle' });
  }
}

// ------------------------------------------------------------------ live edges and nodes
class LiveEdge {
  constructor(net, edge) {
    this.net = net;
    this.edge = edge;
    this.lo = this.hi = null; // simulated from lo to hi
    this.ends = [null, null]; // the live node at s = 0 and at s = L
    this.proxy = null; // {dir, proxy} while the player is on it
    const hill = hillOf(edge);
    const mk = (dir) => {
      const minor = edge.cls === 'N-minor';
      const tr = new Traffic({
        dir, lanes: hill ? 2 : 1, density: minor ? CONFIG.nroadMinorDensity : CONFIG.nroadDensity,
        ahead: LIVE.ahead, behind: LIVE.behind, limitKmh: edge.C.limit,
        seed: ((edge.seed * 17 + (dir > 0 ? 3 : 5)) ^ (edge.mapped ? net.seed : 0)) >>> 0, // (a map's roads are the same in every game, not who drives there)
        onAdd: net.onAdd, onRemove: net.onRemove,
      });
      tr.single = tr.managed = true;
      tr.latShift = edge.C.off - laneLat(0, 1);
      tr.narrow = edge.cls === 'N-minor' ? edge.L : 0;
      tr.road = edge.line;
      tr.nroad = edge;
      // F-53: the lane's width, the bends, and who is coming the other way within 60 m
      tr.laneW = edge.C.lane;
      tr.bendAt = bendOf(tr, edge.line);
      tr.oncomingNear = (s) => {
        const near = (o) => o && (-dir * o.u - s) * dir > 0 && Math.abs(-dir * o.u - s) < 60;
        return near(this.proxyOn(-dir)) || this.tr[-dir].vehicles.some(near);
      };
      tr.phantoms = [];
      tr.control = (veh) => this.control(tr, veh);
      tr.due = [0, 0]; // cars that should have come in at lo and at hi, and how many make the next one
      tr.wait = [0.5 + tr.rng(), 0.5 + tr.rng()];
      if (hill) {
        // F-48 nroad C: two lanes each way over the hill's stretch, lane 1 closing after the
        // middle (its closure in u, put here and not with addClosure: no gantry, and no car goes)
        tr.single = false;
        tr.latShift = 0;
        tr.latOf = (lane, s) => {
          const r = roadAt(edge, s);
          return lane === 1 ? r.lane1 : r.lane0;
        };
        tr.enterM = 100;
        tr.zipAll = true;
        tr.keepRight = true;
        const m = dir * hill.c;
        tr.hillFrom = m - 226;
        tr.hillEnd = m + 247;
        // (no stopped block in lane 1: the lane ends by the closure's cross and its pressure, and
        // the open lane makes room for a zipper at its end; see Traffic.letZipperIn)
        const s0 = m + 247, s1 = s0 + 6000, sX = m + 20;
        tr.closures.push({ lane: 1, s0, s1, sX, obs: null });
      }
      net.dress(tr);
      return tr;
    };
    this.tr = { 1: mk(1), [-1]: mk(-1) };
    const side = parallelOf(edge);
    this.side = side ? new SideLive(net, side) : null; // the parallel road's users
  }

  proxyOn(dir) {
    return this.proxy && this.proxy.dir === dir && this.proxy.p.lanesOcc.length ? this.proxy.p : null;
  }

  /** Bends and the node ahead: the most this driver may accelerate now. */
  control(tr, veh) {
    const s = tr.dir * veh.u;
    let a = Infinity;
    const into = this.edge.mapped ? 0 : 30; // (a bend of the map is tight from its first metre)
    for (const b of this.edge.bends) {
      const d = tr.dir > 0 ? b.s0 + into - s : s - (b.s1 - into);
      const len = b.s1 - b.s0 - 2 * into;
      if (d > 250 || d < -len) continue;
      a = Math.min(a, brakeTo(veh.v, (b.kmh + (veh.type === 'truck' ? -4 : 3)) * KMH, d, 1.2));
    }
    // (nobody keeps their motorway habits here: 80 is 80, give or take)
    const vMax = (this.edge.C.limit + 12) * KMH;
    if (veh.v > vMax) a = Math.min(a, -0.6);
    const n = this.ends[tr.dir > 0 ? 1 : 0];
    if (n) {
      const d = tr.dir > 0 ? this.edge.L - s : s;
      if (d < 500) a = Math.min(a, n.approach(this, tr, veh, d));
    }
    return a;
  }

  count() {
    return this.tr[1].vehicles.length + this.tr[-1].vehicles.length;
  }

  target() {
    return ((this.hi - this.lo) / 1000) * (this.tr[1].density + this.tr[-1].density) * this.net.densityScale;
  }

  /** New limits: fill what came in at once, let what comes in by driving flow in, remove what fell off. */
  setRange(lo, hi, dt) {
    const first = this.lo == null;
    const wLo = first ? 0 : (lo - this.lo) / dt, wHi = first ? 0 : (hi - this.hi) / dt;
    const jump = 25;
    if (first) this.fill(lo, hi);
    else {
      if (lo < this.lo - jump) this.fill(lo, this.lo);
      if (hi > this.hi + jump) this.fill(this.hi, hi);
    }
    const jumped = first || Math.abs(lo - this.lo) > jump || Math.abs(hi - this.hi) > jump;
    this.lo = lo;
    this.hi = hi;
    const L = this.edge.L;
    for (const dir of [1, -1]) {
      const tr = this.tr[dir];
      for (let i = tr.vehicles.length - 1; i >= 0; i--) {
        const v = tr.vehicles[i];
        const s = dir * v.u;
        const gone = (s < lo - 5 && (lo > 0 || !this.ends[0])) || (s > hi + 5 && (hi < L || !this.ends[1]));
        if (!gone) continue;
        tr.vehicles.splice(i, 1);
        this.net.onRemove(v);
      }
      if (jumped) continue;
      // an open end is a place on a road that goes on: cars cross it at the rate
      // the density and the speeds give, and never where a live node feeds it
      const vc = this.edge.C.limit * 0.95 * KMH;
      const perM = (tr.density / 1000) * this.net.densityScale;
      const open = [lo > 0 || !this.ends[0], hi < L || !this.ends[1]];
      const rate = [open[0] ? dir * vc - wLo : 0, open[1] ? wHi - dir * vc : 0];
      for (const k of [0, 1]) {
        if (!(rate[k] > 1)) continue;
        tr.due[k] = Math.min(3, tr.due[k] + rate[k] * perM * dt * this.net.topUp);
        if (tr.due[k] < tr.wait[k]) continue;
        const [type, variant] = tr.randomTypeVariant(this.edge.pass ? 0 : CONFIG.nroadTruckShare);
        const veh = tr.insertAt(k ? hi - 1 : lo + 1, 0, type, variant);
        if (!veh) continue;
        tr.due[k] -= tr.wait[k];
        // (the next one: exponential spacing, on average one)
        tr.wait[k] = clamp(-Math.log(1 - tr.rng()), 0.15, 2.5);
      }
    }
  }

  /** Traffic at the road's density between a and b. */
  fill(a, b) {
    const p = this.proxy && this.proxy.p;
    for (const dir of [1, -1]) {
      const tr = this.tr[dir];
      tr.buildLanes(null);
      const mean = 1000 / Math.max(0.05, tr.density * this.net.densityScale);
      // (never in the last stretch to a node: that is where a car would have to be braking already)
      const lo = Math.max(a, dir < 0 ? 170 : 30), hi = Math.min(b, dir > 0 ? this.edge.L - 170 : this.edge.L - 30);
      for (let s = lo - Math.log(1 - tr.rng()) * mean * 0.8; s < hi; s += 25 - Math.log(1 - tr.rng()) * Math.max(10, mean - 25)) {
        if (p && Math.abs(s - this.proxy.dir * p.u) < 60) continue;
        const [type, variant] = tr.randomTypeVariant(this.edge.pass ? 0 : CONFIG.nroadTruckShare);
        tr.insertAt(s, 0, type, variant);
      }
    }
  }

  drop() {
    for (const tr of Object.values(this.tr)) {
      for (const v of tr.vehicles) this.net.onRemove(v);
      tr.vehicles.length = 0;
    }
    if (this.side) this.side.drop();
  }
}

class LiveNode {
  constructor(net, node, rings = null) {
    this.net = net;
    this.node = node;
    this.rng = mulberry32(((node.seed * 5 + 11) ^ (node.hub ? net.seed : 0)) >>> 0);
    this.links = [];
    this.ring = null;
    this.tee = null;
    for (const arm of node.arms) {
      const live = net.liveEdge(arm.edge);
      const link = new Link(live, arm);
      live.ends[arm.end] = this;
      this.links.push(link);
    }
    if (node.type === 'tjunction') this.tee = new Tee(node, this.links, this.rng);
    else {
      const w = { on: 0.6, cross: 0.4, minor: 0.15, gate: 0.15 };
      this.ring = new Ring({
        x: node.x, z: node.z, y: node.y, rng: this.rng,
        arms: this.links.map((k) => ({
          key: armKey(k.arm), h: k.arm.h, off: k.off, inn: true, out: true, link: k, pass: !!k.edge.pass,
          w: k.arm.role === 'from' ? (k.edge.cls === 'N-minor' ? 0.15 : 0.6) : w[k.arm.role],
        })),
        onLeave: (car, arm) => arm.link.take(car),
      });
      for (const k of this.links) k.ringArm = this.ring.arms[armKey(k.arm)];
    }
  }

  linkOf(live, tr) {
    return this.links.find((k) => k.live === live && k.inTr === tr);
  }

  approach(live, tr, veh, d) {
    const k = this.linkOf(live, tr);
    if (!k) return Infinity;
    if (this.tee) return this.tee.approach(k, veh, d, this.net.time);
    veh.exitArm ||= this.ring.rollExit(k.ringArm.key, veh);
    return this.ring.approach(k.ringArm, veh, k.ringArm.arc.D - d, this.net.time);
  }

  phantoms(me) {
    if (this.tee) return this.tee.phantoms();
    ringPhantoms(this.ring, this.links, me);
  }

  step(dt, p) {
    const t = this.net.time;
    if (this.tee) {
      this.tee.player = p && this.teePlayer(p);
      this.tee.step(dt, t);
      return;
    }
    this.ring.setPlayer(p);
    ringEntries(this.ring, this.links, t);
    this.ring.step(dt, t);
  }

  /** The player, as the T-junction's drivers see them. */
  teePlayer(p) {
    const n = this.node, T = this.tee;
    const dx = p.x - n.x, dz = p.z - n.z;
    const near = Math.hypot(dx, dz);
    if (near > 260) return null;
    const hR = T.R.arm.h;
    const ux = Math.sin(hR), uz = Math.cos(hR);
    const alongR = dx * ux + dz * uz, lat = dx * -uz + dz * ux; // + : right of someone driving toward R
    const vR = p.v * Math.cos(wrapAngle(p.yaw - hR));
    const onMain = Math.abs(lat) < 4.2;
    const link = alongR > 0 ? T.R : T.L;
    // (lanes: toward R on the right of the middle, toward L on the left)
    const to = lat > 0 ? T.R : T.L;
    return {
      near: near < 14 && !(onMain && Math.abs(vR) > 4) ? near : 1e9,
      link, d: Math.abs(alongR), inward: onMain && vR * alongR < 0, v: Math.abs(vR),
      cross: onMain && near < 21 ? to : null, // (from there on you are on that road)
      alongR, vAlong: (b) => (b === T.R ? vR : -vR),
    };
  }

  drop() {
    const cars = this.ring ? this.ring.all() : this.tee.cars;
    for (const c of cars) this.net.onRemove(c);
    if (this.ring) this.ring.cars.length = 0;
    else this.tee.cars.length = 0;
    for (const k of this.links) k.live.ends[k.end] = null;
  }
}

/** Cars that just left a give-way line are still ahead of the ones behind them on the arm. */
function ringPhantoms(ring, links, me) {
  ring.meOn = null;
  for (const k of links) {
    // you, waiting at the line, when the arm's own traffic does not hold you
    // (you are in the roundabout's or the motorway's frame there already)
    const q = me && !ring.player ? ring.onArm(k.ringArm, me) : null;
    if (q) {
      ring.meOn = q;
      k.phantom(k.ringArm.arc.D - q.e, q);
    }
    const last = ring.justEntered(k.ringArm);
    if (last) k.phantom(k.ringArm.arc.D - last.e, last);
  }
}

/** The first car on each arm goes when the ring lets it. */
function ringEntries(ring, links, t) {
  for (const k of links) {
    const f = k.front();
    if (!f) continue;
    const e = k.ringArm.arc.D - f.d;
    if (ring.meOn && ring.meOn.arm === k.ringArm && ring.meOn.e > e) continue; // (behind you)
    if (!ring.goes(k.ringArm, f.car, e, t)) continue;
    k.release(f.car);
    ring.enter(k.ringArm.key, f.car, t, e);
  }
}

// ------------------------------------------------------------------ the net
const EMPTY = { vehicles: [], lanes: [], closures: [], phantoms: null };

export class NroadNet {
  constructor({ road, seed = 1, onAdd = () => {}, onRemove = () => {} }) {
    this.road = road; // the motorway's route
    this.seed = seed >>> 0;
    this.onAdd = onAdd;
    this.onRemove = onRemove;
    this.time = 0;
    this.live = new Map(); // edge -> LiveEdge
    this.nodes = new Map(); // node -> LiveNode
    this.way = new Way(); // the motorway the route is now (session.js swaps it)
    this.at = null; // the edge you are on; null: the motorway and its junction
    this.ride = null; // F-89: the guideway's ride, when you are on the track
    this.rides = 0; // ...how many times you have gone onto it
    this.auto = null; // F-89 B.5: the system has the wheel after a gatehouse: { edge, bay }
    this.gateAt = -Infinity; // F-89 C.8: the net's time when you came off the track at a gatehouse
    this.inputAt = -Infinity; // the last time your hands were on the wheel or a pedal
    this.shifted = null; // F-89 B.4: { dx, dz } the world moved by, for one frame
    // F-89 B.3.2: what the sim's traffic is while you ride: nothing, made once and never stepped
    this.quiet = new Traffic({ dir: 1, lanes: 1, density: 0, ahead: LIVE.ahead, behind: LIVE.behind, seed: 1, limitKmh: 200 });
    this.quiet.single = this.quiet.managed = true;
    this.quiet.bendAt = null;
    this.quiet.phantoms = [];
    this.asleep = false; // the motorway, once you are far enough down the N-road
    this.night = false;
    this.wet = false;
    this.densityScale = 1;
    this.topUp = 1;
    this.lastArm = null;
    this.events = []; // route events for the journal
    this.passed = 0; // nodes you have left behind (tools read it)
  }

  /** Lights, rain and the hour, on one new Traffic. */
  dress(tr) {
    tr.night = this.night;
    tr.setWet(this.wet);
  }

  setConditions({ night = this.night, wet = this.wet, densityScale = this.densityScale } = {}) {
    Object.assign(this, { night, wet, densityScale });
    for (const l of this.live.values()) for (const tr of Object.values(l.tr)) this.dress(tr);
  }

  /** The N-roads at the roundabouts of this motorway's junctions, by block. */
  get roots() {
    return this.way.roots;
  }

  /** F-48: the far land's map, with `CONFIG.highLand` on and on the road it was made for; else null. */
  highLand() {
    if (this.way.salt) return null;
    if (this.map === undefined) this.map = highLandOf(this);
    return this.map;
  }

  /** The two N-roads at junction j's roundabouts: starting there, but for the one you came by. */
  rootsOf(j) {
    const r = this.roots.get(j.b) || {};
    if (r[1] && r[-1]) return r;
    const map = inFarLand(j.sBridge) && this.highLand();
    if (map) {
      for (const sg of [1, -1]) r[sg] = map.root(sg);
      this.roots.set(j.b, r);
      return r;
    }
    const came = r[1] || null;
    for (const sg of [1, -1]) {
      if (r[sg]) continue;
      const o = rootSpec(this.road, this.seed + this.way.salt, j, sg);
      // F-48: the far land's junction starts roads of the future; no other junction does
      const far = inFarLand(j.sBridge) && !this.way.salt;
      const node = new NNode({ type: 'aansluiting', x: o.x, z: o.z, h: 0, seed: o.seed, far });
      const edge = new NEdge({
        from: node, h: o.h, cls: 'N-80', num: o.num, seed: o.seed, avoid: j.route, far,
        root: { j, sg, lat: o.lat, G: guardrailLat(), way: this.way, end: 0, firstSign: o.firstSign },
      });
      if (came) edge.num = came.num; // (over the bridge the road is the same one)
      node._arms = [{ h: o.h, edge, end: 0, role: 'on' }];
      r[sg] = edge;
    }
    this.roots.set(j.b, r);
    return r;
  }

  liveEdge(edge) {
    let l = this.live.get(edge);
    if (!l) this.live.set(edge, (l = new LiveEdge(this, edge)));
    return l;
  }

  /**
   * The link for a junction ring's local arm (JunctionRings asks for it when it
   * is made): the N-road's traffic hands over to that ring, and the other way.
   */
  rootLink(j, sg) {
    const edge = this.rootsOf(j)[sg];
    const live = this.liveEdge(edge);
    return new Link(live, (edge.root.end ? edge.b : edge.a).arms[0]);
  }

  /** The junction's rings are there (or gone): their arms' roads begin (or stop) at them. */
  bindRings(j, jt) {
    for (const ring of jt.rings) {
      const arm = ring.arms.local;
      const k = arm.link;
      if (!k) continue;
      k.ringArm = arm;
      k.live.ends[k.end] = {
        root: jt, links: [k],
        approach: (live, tr, veh, d) => {
          veh.exitArm ||= ring.rollExit(arm.key);
          return ring.approach(arm, veh, arm.arc.D - d, jt.time);
        },
        phantoms: (me) => ringPhantoms(ring, [k], me),
        entries: () => ringEntries(ring, [k], jt.time),
      };
    }
  }

  unbindRings(jt) {
    for (const l of this.live.values()) for (const e of [0, 1]) if (l.ends[e] && l.ends[e].root === jt) l.ends[e] = null;
  }

  // ---------------------------------------------------------------- where you are
  /** The motorway junction you are near enough to for its motorway to be awake: the edge's root, or null. */
  rootNear(p) {
    return this.at && this.at.rootD(p.s) <= (this.asleep ? LIVE.wake : LIVE.sleep) ? this.at.root : null;
  }

  get away() {
    return !!this.at || !!this.ride;
  }

  /** The traffic around you: your own direction's, or nothing on a roundabout or on the track. */
  near(p) {
    if (this.ride) return EMPTY;
    if (!this.at) return null;
    if (p.drive && p.drive.ring) return EMPTY;
    const l = this.live.get(this.at);
    return l ? l.tr[p.dir] : EMPTY; // (a road you were just put on is made at the next step)
  }

  /** F-89 B.4: the park: 15 km out from the bridge of the junction you left the motorway by, square to it, on the side you left it. */
  park() {
    const h = this.home;
    if (!h || h.sBridge == null) return null;
    const p = h.road.sample(h.sBridge, {});
    const sg = h.sg || 1;
    return { x: p.x + p.nx * 15000 * sg, z: p.z + p.nz * 15000 * sg };
  }

  /** F-89 B.5.4: hands on the wheel or a pedal: remembered, and the wheel is yours at once. */
  noteInput(ctl) {
    const on = Math.abs(ctl.steer || 0) > 0.06 || (ctl.throttle || 0) > 0.02 || (ctl.brake || 0) > 0.02;
    if (!on) return;
    this.inputAt = this.time;
    if (this.auto) this.auto = null; // (the car is yours from this step on)
  }

  /** F-89 B.5.5: the lay-by. Nobody took the wheel by s 90: indicate, move over, stand still at s 235. */
  autoStep(p) {
    const a = this.auto;
    if (!a) return;
    if (this.at !== a.edge || p.dir < 0) {
      this.auto = null;
      return;
    }
    if (!a.bay && p.s >= BAY.a0) a.bay = true;
    p.ind = a.bay && p.s < BAY.move + 6 ? 1 : 0;
  }

  /** F-89 B.4: move an N-road edge (and its two nodes) by (dx, dz). */
  shiftEdge(e, dx, dz) {
    const ln = e.line;
    for (let i = 0; i < ln.px.length; i++) {
      ln.px[i] += dx;
      ln.pz[i] += dz;
    }
    ln.cx += dx;
    ln.cz += dz;
    for (const n of [e.a, e.b]) if (n) {
      n.x += dx;
      n.z += dz;
    }
  }

  /**
   * F-89 B.5: the far N-80 that leads on from the gatehouse at the end of an off edge, made
   * once with its edge: kind `hill`, `home` (the way back to the motorway, B.6) or `plain`.
   */
  wayOff(off) {
    if (off.wayOff) return off.wayOff;
    const Cn = NCLASS_FAR['N-80'];
    const q = off.line.sample(off.L, {});
    const h0 = q.h;
    const rest = (((off.k - 1) / 2) % 3 + 3) % 3;
    const seed = (off.seed ^ 0x51ed270b) >>> 0;
    const rng = mulberry32(seed);
    // the N-road's right lane is where the track ends
    const ax = q.x - q.nx * Cn.off, az = q.z - q.nz * Cn.off;
    let kind, fixed, num, village, hill = null, root = null, j = null, target = null;
    if (rest === 1) {
      // home: the way back to the motorway (B.6): 300 m straight, one bend, 900 m straight
      kind = 'home';
      const sB = this.home ? this.home.sBridge : junction(2).sBridge;
      j = junctionsNear(sB - 500, sB + 500).find((x) => Math.abs(x.sBridge - sB) < 1) || junction(2);
      const r = rootSpec(this.road, (this.seed + (this.way.salt || 0)) >>> 0, j, 1);
      const wanted = wrapAngle(r.h + Math.PI);
      const turn = wrapAngle(wanted - h0);
      const qs = [];
      let len = 0;
      const add = (l, k0 = 0, k1 = 0) => {
        qs.push({ len: l, k0, k1 });
        len += l;
      };
      add(300);
      if (Math.abs(turn) >= 0.02) {
        const a = step2(Math.max(20, 600 * Math.abs(turn) - 60));
        const kk = turn / (a + 60);
        add(60, 0, kk);
        add(a, kk, kk);
        add(60, kk, 0);
      }
      add(900);
      fixed = { queue: qs, L: len, bends: [] };
      num = j.route;
      village = j.place[0];
      root = { j, sg: 1, lat: r.lat, G: guardrailLat(Math.max(2, CONFIG.lanes | 0)), way: this.way, end: 1 };
      target = { x: r.x, z: r.z };
    } else if (rest === 0) {
      // hill: 1,260 m straight, then as planEdge makes it: its hill stands at 1,030
      kind = 'hill';
      fixed = planEdge(rng, 'N-80', 2000 + rng() * 800, { lead: 1260 });
      hill = { c: HILL.first };
      num = `N${200 + Math.floor(rng() * 190)}`;
      village = VILLAGES[Math.floor(rng() * VILLAGES.length)];
    } else {
      // plain: 400 m straight, then as planEdge makes it, no hill
      kind = 'plain';
      fixed = planEdge(rng, 'N-80', 2000 + rng() * 800, { lead: 400 });
      num = `N${200 + Math.floor(rng() * 190)}`;
      village = VILLAGES[Math.floor(rng() * VILLAGES.length)];
    }
    const a = new NNode({ type: 'gate', x: ax, z: az, h: wrapAngle(h0 + Math.PI), seed: (seed * 31 + 7) >>> 0, far: true });
    const edge = new NEdge({ from: a, h: h0, cls: 'N-80', num, seed, fixed: { ...fixed, village }, far: true, root });
    edge.gateFrom = true;
    edge.hill = hill;
    edge.a = a;
    a._arms = [{ h: h0, edge, end: 0, role: 'from' }];
    if (kind === 'home') {
      // the aansluiting at the junction's roundabout, as the gate code in NEdge makes it
      const end = edge.line.sample(edge.L, {});
      edge.b = new NNode({ type: 'aansluiting', x: end.x, z: end.z, h: end.h, parent: edge, seed: (seed * 31 + 7) >>> 0, far: true });
      edge.b._arms = [{ h: wrapAngle(end.h + Math.PI), edge, end: 1, role: 'from' }];
    }
    off.wayOff = { edge, kind, num, village, j, target };
    return off.wayOff;
  }

  /** F-89 B.3.1: past a gatehouse, onto the track. */
  startRide(p, edge, end) {
    this.ride = new Ride(this, p, edge, end);
    this.at = null;
    this.auto = null;
    return false;
  }

  /** From the motorway's junction onto one of its N-roads: true when you just did. */
  tryLeave(p, jts) {
    for (const jt of jts.values()) {
      if (Math.abs(jt.j.sBridge - p.s) > 60) continue;
      for (const sg of [1, -1]) {
        const edge = this.rootsOf(jt.j)[sg];
        if (p.lat * sg < edge.root.lat + 34) continue;
        const out = Math.abs(p.lat) - edge.root.lat;
        const q = edge.line.project(p.x, p.z, edge.root.end ? edge.L - out : out, {});
        const d = edge.rootD(q.s);
        if (d < 34 || d > ARM_END + 200 || Math.abs(q.lat) > 6 || Math.abs(p.y - edge.roadY(q.s)) > 7) continue;
        this.home = { road: p.road, onRoute: p.onRoute, sBridge: jt.j.sBridge, sg };
        p.onRoute = null;
        p.net = this;
        this.moveTo(p, edge, q.s);
        this.events.push({ kind: 'nroad', from: jt.j.route, exit: jt.j.number, onto: edge.num, edge: edge.id });
        return true;
      }
    }
    return false;
  }

  /** Your frame is this edge's line from now on. */
  moveTo(p, edge, sGuess) {
    this.at = edge;
    p.road = edge.line;
    const q = edge.line.project(p.x, p.z, sGuess, {});
    p.s = q.s;
    p.lat = q.lat;
    p.dir = Math.cos(p.yaw - q.h) >= 0 ? 1 : -1;
    p.u = p.dir * p.s;
    p.latLocal = p.dir * p.lat;
    p.ind = 0;
    p.proxy.u = p.u;
  }

  /** Back in the motorway's frame. */
  goHome(p) {
    p.road = this.home.road;
    p.onRoute = this.home.onRoute;
    p.net = null;
    this.at = null;
    this.asleep = false;
  }

  /** After each step of the car: a new arm, a turn in the road, or back at the motorway. */
  track(p) {
    const E = this.at;
    if (!E) return false;
    // F-89 B.3.1: past a gatehouse (within 1 m of that end, driving toward it, from either side)
    if (E.gateAt(1) && p.dir > 0 && E.L - p.s <= 1) return this.startRide(p, E, 1);
    if (E.gateAt(0) && p.dir < 0 && p.s <= 1) return this.startRide(p, E, 0);
    if (E.rootD(p.s) < 28) {
      // back at the junction's roundabout: the motorway's frame again
      this.goHome(p);
      const q = p.road.project(p.x, p.z, this.home.sBridge, {});
      p.s = q.s;
      p.lat = q.lat;
      p.dir = 1;
      p.u = p.proxy.u = p.s;
      p.latLocal = p.lat;
      this.events.push({ kind: 'motorway', exit: E.root.j.number, onto: E.root.j.route, edge: E.id });
      return true;
    }
    const node = E.nodeAt(p.s);
    if (node) {
      const dx = p.x - node.x, dz = p.z - node.z;
      const rho = Math.hypot(dx, dz);
      if (rho > 20 && rho < 60) {
        let best = null, bd = 0.42;
        for (const a of node.arms) {
          const d = Math.abs(wrapAngle(Math.atan2(dx, dz) - a.h));
          if (d < bd) {
            bd = d;
            best = a;
          }
        }
        const outward = best && Math.cos(p.yaw - best.h) > 0.3;
        if (best && best.edge !== E) {
          this.moveTo(p, best.edge, best.end ? best.edge.L - rho : rho);
          this.choose(node, best, E);
        } else if (best && outward && this.lastArm !== node && this.wasOnRing === node) this.choose(node, best, E); // (all the way round, and back)
      } else if (rho < 18) this.wasOnRing = node;
    }
    // turned round on the road
    if (!(p.drive && p.drive.ring)) {
      const c = Math.cos(p.yaw - this.at.line.sample(p.s).h) * p.dir;
      if (c < -0.35) {
        p.dir = -p.dir;
        p.u = p.dir * p.s;
        p.latLocal = p.dir * p.lat;
        p.proxy.u = p.u;
        // (F-72: seen at once from both sides, also in the step where it flips)
        const d = this.surface(p);
        p.proxy.lanesOcc = p.lanesOcc = d.occ;
        p.proxy.lane = p.lane = d.lane;
        p.proxy.v = Math.max(0, -c * p.v);
      }
    }
    return false;
  }

  choose(node, arm, from) {
    this.lastArm = this.wasOnRing = null;
    this.events.push({
      kind: 'arm', node: node.type, role: arm.role, onto: arm.edge.num || arm.edge.village, cls: arm.edge.cls, edge: arm.edge.id, back: arm.edge === from,
    });
  }

  /**
   * The surface under the player's car, in the shape `player.update` reads (as
   * F-65's junctions give it): height, kind, how far you can go, the lane you
   * are in and the ground beside you.
   */
  surface(p) {
    const E = this.at, C = E.C;
    const lat = p.lat, s = p.s;
    const out = { latLo: -N_FIELD_OUT + 5, latHi: N_FIELD_OUT - 5, nroad: E, lane: -1, occ: [], ring: 0 };
    // F-89 B.2: in the last 40 m before a gatehouse, 1.2 to 2.7 m right of the middle, seen the way you drive
    const gd = this.ride ? null : gateD(this, p);
    if (gd != null && gd < 40) {
      out.latLo = p.dir > 0 ? 1.2 : -2.7;
      out.latHi = p.dir > 0 ? 2.7 : -1.2;
    }
    const hill = hillOf(E);
    const r = hill ? roadAt(E, s) : null;
    const node = E.nodeAt(s);
    if (node) {
      if (node.type === 'roundabout' && Math.hypot(p.x - node.x, p.z - node.z) < RING.rOuter + 0.6) out.ring = 1;
      const n = nodeSurface(node, p.x, p.z);
      if (n) {
        out.y = n.y;
        out.kind = n.kind;
      }
    }
    const bridge = out.kind == null ? E.bridgeAt(s) : null;
    if (E.mapped) this.onLand(p, E, out, bridge);
    if (out.kind == null && r) {
      // F-48 nroad C: two roads either side of a planted middle, and the rails on your side of it
      const x = Math.abs(s - hill.c), sg = lat < 0 ? -1 : 1;
      const [inner, outer] = hillRails(x, N_FIELD_OUT);
      const open = inner > 0 ? inner : null;
      if (sg > 0) {
        if (open != null) out.latLo = open;
        out.latHi = E.mapped ? Math.min(out.latHi, outer) : outer; // (a guardrail further along holds as well)
      } else {
        out.latLo = E.mapped ? Math.max(out.latLo, -outer) : -outer;
        if (open != null) out.latHi = -open;
      }
      const l = Math.abs(lat);
      const onBay = Math.abs(lat) <= bayOuter(E, s, lat < 0 ? -1 : 1);
      if (Math.abs(l - r.off) <= r.w || (r.k < 0.1 && (l <= C.half || onBay))) {
        out.y = E.roadY(s);
        out.kind = 'asphalt';
      } else if (l < r.off - r.w) {
        out.y = E.roadY(s);
        out.kind = 'grass'; // (the planter between the two roads)
      } else {
        out.y = E.groundY(s, lat);
        out.kind = l <= C.strip ? 'apron' : l > C.ditch[1] - 0.3 && l < C.ditch[2] + 0.3 && E.ditchK(s) > 0.5 ? 'water' : 'grass';
        if (l > C.strip) out.ground = (dl) => E.groundY(s, lat + dl);
      }
    } else if (out.kind == null) {
      const l = Math.abs(lat);
      out.y = E.groundY(s, lat);
      // F-89 B.5: the lay-by is asphalt (on the right of s)
      const onBay = Math.abs(lat) <= bayOuter(E, s, lat < 0 ? -1 : 1);
      out.kind = l <= C.half || onBay ? 'asphalt' : l <= C.strip ? 'apron' : l > C.ditch[1] - 0.3 && l < C.ditch[2] + 0.3 && E.ditchK(s) > 0.5 ? 'water' : 'grass';
      if (l > C.strip && !onBay) out.ground = (dl) => E.groundY(s, lat + dl);
    }
    if (E.mapped) this.feelLand(p, E, out, node);
    if (!out.ring && !out.below) {
      const x = p.latLocal, hw = p.halfAcross;
      if (r) {
        // (the hill: the nearest lane's middle, and both lanes when you are across the line)
        const occ = [], half = HILL.laneW / 2;
        for (const [i, lc] of [[0, r.lane0], [1, r.lane1]]) if (Math.abs(x - lc) < half + hw - 0.25) occ.push(i);
        out.occ = occ;
        out.lane = occ.length ? (Math.abs(x - r.lane0) <= Math.abs(x - r.lane1) ? 0 : 1) : -1;
      } else {
        // your half of the road is the lane; on the other half you are in the way
        if (x + hw > 0.1 && x - hw < C.half + 0.3) out.occ = [0];
        if (x > 0 && x < C.half + 0.5) out.lane = 0;
      }
    }
    return out;
  }

  /**
   * F-48, the high land: a bridge holds you between its rails, unless you drive on the land below it. A guardrail
   * or a lay-by's wall holds you on the side of it you are on. And
   * beside the road (feelLand) the car feels the land both ways: `land`, the height so far ahead and to its right.
   */
  onLand(p, E, out, bridge) {
    const { s, lat } = p, edge = E.C.strip + DECK_OUT;
    if (bridge) {
      if (p.y > E.roadY(s) - 2.5) {
        if (Math.abs(lat) < edge + 1) {
          out.latHi = edge - p.halfAcross;
          out.latLo = -out.latHi;
        }
      } else {
        out.y = E.landY(p.x, p.z);
        out.kind = 'grass';
        out.below = true;
      }
      return;
    }
    if (out.kind != null) return; // (a roundabout)
    for (const sg of [1, -1]) {
      const a = sg * lat;
      if (a < 0) continue;
      const rail = E.railAt(s, sg);
      if (rail == null) continue;
      // (coming in from the side of its end you are eased past it, never thrown)
      let give = 0;
      if (Math.abs(a - rail) < p.halfAcross) {
        let k = 0;
        while (k < RAIL.soft && E.railAt(s - k, sg) != null && E.railAt(s + k, sg) != null) k++;
        give = (p.halfAcross - Math.abs(a - rail)) * (1 - k / RAIL.soft);
      }
      if (a < rail) out[sg > 0 ? 'latHi' : 'latLo'] = sg * (rail - p.halfAcross + give);
      else out[sg > 0 ? 'latLo' : 'latHi'] = sg * (rail + p.halfAcross - give);
    }
  }

  /** Set on `out` once its kind is known: only off the road, and not between the terrace hill's rails. */
  feelLand(p, E, out, node) {
    if ((out.kind !== 'grass' && out.kind !== 'water') || (Math.abs(p.lat) <= E.C.strip && !out.below)) return;
    const { s, lat } = p;
    const c = Math.cos(p.yaw), n = Math.sin(p.yaw), t = E.line.sample(s, {}), far = out.below || Math.abs(lat) > CUT.out + 3;
    out.land = (ahead, right) => {
      const dx = n * ahead - c * right, dz = c * ahead + n * right;
      const on = node && nodeSurface(node, p.x + dx, p.z + dz);
      if (on) return on.y;
      if (far) return E.landY(p.x + dx, p.z + dz);
      return E.groundY(s + dx * t.tx + dz * t.tz, lat + dx * t.nx + dz * t.nz);
    };
  }

  limit() {
    if (this.ride) return 200; // F-89 B.3.2: on the track
    return this.at ? this.at.C.limit : null;
  }

  // ---------------------------------------------------------------- the step
  /**
   * Which edges and nodes are simulated, and how much of them. `jts` are the
   * motorway junctions' rings in range, so their arms' first N-road is too.
   */
  window(p, dt, jts) {
    const wantN = new Set();
    const range = new Map(); // edge -> [lo, hi]
    const need = (e, lo, hi) => {
      const r = range.get(e);
      if (!r) range.set(e, [lo, hi]);
      else {
        r[0] = Math.min(r[0], lo);
        r[1] = Math.max(r[1], hi);
      }
    };
    const E = this.at;
    if (E) {
      const [back, fwd] = p.dir > 0 ? [LIVE.behind, LIVE.ahead] : [LIVE.ahead, LIVE.behind];
      need(E, Math.max(0, p.s - back), Math.min(E.L, p.s + fwd));
      if (p.s + fwd >= E.L && !E.rootAt(1) && !E.gateAt(1)) wantN.add(E.b);
      if (p.s - back <= 0 && !E.rootAt(0) && !E.gateAt(0)) wantN.add(E.a);
    }
    if (jts) for (const jt of jts.values()) for (const ring of jt.rings) {
      const k = ring.arms.local.link;
      if (k) need(k.edge, k.end ? k.edge.L - LIVE.arm : 0, k.end ? k.edge.L : LIVE.arm);
    }
    for (const n of wantN) for (const a of n.arms) need(a.edge, a.end ? a.edge.L - LIVE.arm : 0, a.end ? a.edge.L : LIVE.arm);
    // what fell out of range goes: nodes first, then their roads
    for (const [n, ln] of this.nodes) {
      if (wantN.has(n)) continue;
      ln.drop();
      this.nodes.delete(n);
      this.passed++;
      this.events.push({ kind: 'rebase', node: n.type, edge: E ? E.id : null });
    }
    for (const [e, l] of this.live) {
      if (range.has(e)) continue;
      l.drop();
      this.live.delete(e);
    }
    for (const n of wantN) if (!this.nodes.has(n)) this.nodes.set(n, new LiveNode(this, n));
    // (the edges first, so a road you were just put on already knows where you are when it fills)
    for (const e of range.keys()) this.liveEdge(e);
    for (const l of this.live.values()) l.proxy = l.edge === E ? { dir: p.dir, p: p.proxy } : null;
    // (a little faster than the plain rate while the window is short of cars)
    this.topUp = clamp(1 + 2 * (1 - this.count() / Math.max(1, this.target())), 0.6, 2.5);
    for (const [e, [lo, hi]] of range) this.live.get(e).setRange(lo, hi, dt);
  }

  count() {
    let n = 0;
    for (const l of this.live.values()) n += l.count();
    for (const ln of this.nodes.values()) n += ln.ring ? ln.ring.cars.length : ln.tee.cars.length;
    return n;
  }

  target() {
    let n = 0;
    for (const l of this.live.values()) if (l.lo != null) n += l.target();
    return n;
  }

  /** One traffic step (≤ 1/30 s). `jts`: the motorway junctions' rings, stepped by session.js after this. */
  step(dt, p, jts) {
    this.time += dt;
    this.window(p, dt, jts);
    if (this.at && this.at.mapped) this.map.warm(this.at);
    for (const l of this.live.values()) for (const tr of Object.values(l.tr)) tr.phantoms.length = 0;
    const ends = new Set();
    for (const l of this.live.values()) for (const n of l.ends) if (n) ends.add(n);
    const onE = this.at ? this.live.get(this.at) : null;
    const held = onE && !(p.drive && p.drive.ring) && p.proxy.lanesOcc.length;
    for (const n of ends) n.phantoms(held ? null : p);
    if (onE && !(p.drive && p.drive.ring)) {
      // on the other half of the road you are what the oncoming cars brake for
      const x = p.latLocal, hw = p.halfAcross;
      const hill = hillOf(onE.edge);
      const r = hill ? roadAt(onE.edge, p.s) : null;
      const ghost = (lane) => ({ u: -p.dir * p.s, v: 0, len: p.alongLen, acc: 0, isObstacle: true, lane, targetLane: lane, state: 'none', v0: 0, a: 1, b: 2, T: 1, s0: 2, type: 'obstacle' });
      if (r && r.k >= 0.1) {
        // (F-48 nroad C: past that, the wrong side is the other direction's road: the lanes you are in)
        for (const [lane, lc] of [[0, r.lane0], [1, r.lane1]]) {
          if (Math.abs(x + lc) < HILL.laneW / 2 + hw - 0.25) onE.tr[-p.dir].phantoms.push(ghost(lane));
        }
      } else if (x - hw < -0.15 && x + hw > -onE.edge.C.half) {
        onE.tr[-p.dir].phantoms.push(ghost(0));
      }
    }
    for (const l of this.live.values()) {
      for (const dir of [1, -1]) l.tr[dir].step(dt, 0, l === onE && dir === p.dir && p.proxy.lanesOcc.length ? p.proxy : null);
    }
    for (const n of ends) if (n.entries) n.entries();
    for (const ln of this.nodes.values()) ln.step(dt, p);
    for (const l of this.live.values()) if (l.side) l.side.step(dt, p);
  }

  // ---------------------------------------------------------------- bodies
  /** Every car on the N-roads with its pose function: fn(car, poseAt(ahead), tr). */
  eachCar(fn) {
    const t = {};
    for (const l of this.live.values()) {
      const e = l.edge;
      const hill = hillOf(e);
      for (const dir of [1, -1]) {
        for (const car of l.tr[dir].vehicles) {
          fn(car, (ahead) => {
            const s = dir * (car.u + ahead);
            const q = e.line.sample(s, t);
            const lat = dir * car.latLocal;
            const yaw = q.h + (dir < 0 ? Math.PI : 0) + (hill ? laneTurn(e, car.lane, s, dir) : 0);
            const o = { x: q.x + q.nx * lat, z: q.z + q.nz * lat, yaw, y: e.roadY(s) };
            if (e.mapped) o.climb = dir * e.line.gradeAt(s); // (metres up a metre, the way it drives)
            return o;
          }, l.tr[dir], e.far);
        }
      }
    }
    for (const ln of this.nodes.values()) {
      const o = ln.ring || ln.tee;
      for (const car of o.all()) fn(car, (ahead) => o.pose(car, ahead), null, ln.node.far);
    }
    for (const l of this.live.values()) if (l.side) l.side.each((car, poseAt, tr) => fn(car, poseAt, tr, l.edge.far));
  }

  /** The cars you can touch that your own lane's traffic does not hold: oncoming, and on a ring. */
  bodiesNear(p, r = 30) {
    const out = [];
    if (this.ride) return out; // F-89 B.3.2: there is nothing else on the track
    const own = this.near(p);
    this.eachCar((car, poseAt, tr) => {
      if (tr && tr === own) return;
      const q = poseAt(0);
      if (Math.abs(q.x - p.x) > r || Math.abs(q.z - p.z) > r) return;
      bodyBoxes(car, poseAt, out);
    });
    return out;
  }
}
