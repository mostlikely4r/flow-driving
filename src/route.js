// The route you drive (F-30): edges with a road class, split nodes, and the
// route frame the sim, the player and the scenery all measure along.
//
// An edge is one road: a class (lanes, limit, signs) and a centre line of its
// own (a `Road`). A node is where edges meet; this slice has one kind, the
// split (wegsplitsing): one edge in, the same road continuing, and a branch of
// the other class bearing off to the right. Every edge is open at both ends:
// traffic enters and leaves it, nothing is a closed loop (no pocket).
//
// The route frame: one coordinate `s`, the distance along the route you drive.
// `Route` offers the `Road` API (`sample`, `toWorld`, `project`, `ensure`,
// `sStart`, `sEnd`), so a route without splits is exactly its `Road`. Past a
// node both roads share `s`, each measured along its own centre line; once you
// have chosen the branch, the route's line past the gore is the branch's, and
// after the re-base it is the branch's everywhere. Positions never move, only
// the line that measures them. No Three.js here: the sim reads it.
import { CONFIG, speedLimitKmh } from './config.js';
import { Road, ROAD_STEP } from './road.js';
import { mulberry32, clamp } from './util.js';
import { innerEdge, guardrailLat } from './layout.js';
import { ROUTES, DUTCH_PLACES, setSplitZones } from './junctions.js';
import { TUNNEL, setTunnels, nearTunnel } from './tunnel.js';

// ------------------------------------------------------------------ classes
/** Road classes (5.2). The branch is always the other class from the road it leaves. */
export const ROAD_CLASSES = {
  'A-wide': { lanes: () => Math.max(3, CONFIG.lanes | 0), limitKmh: () => speedLimitKmh(), plain: false },
  'A-narrow': { lanes: () => 2, limitKmh: () => 100, plain: true },
};
export const startClass = () => ((CONFIG.lanes | 0) >= 3 ? 'A-wide' : 'A-narrow');
export const otherClass = (c) => (c === 'A-wide' ? 'A-narrow' : 'A-wide');

// ------------------------------------------------------------------ the split's marks (5.3)
// Along route s, from the gore nose g. The branch's centre line leaves the
// trunk's at sD = g − DIVERGE_M (it starts N lanes out, so the branch lanes are
// the lanes −1..−m of the 5-lane stretch), and the painted wedge between the
// groups is ~2.6 m wide at the nose, where the crash cushion stands.
export const SPLIT = {
  signM: 2000, // blue pre-announcement sign
  lane1M: 1600, // lane −1 opens (taper)
  gantry1M: 1200, // first lane gantry
  lane2M: 1000, // lane −2 opens (taper)
  gantry2M: 600, // second lane gantry
  solidM: 300, // the solid line between the groups starts
  taperM: 80,
  divergeM: 235, // branch centre line leaves the trunk's this far before the nose
  beltM: 900, // tree belt from here
  cutM: 1500, // the road you didn't take ends here, out of sight
  zoneBefore: 4000, // no junction, gantry, viaduct or closure from g − this...
  zoneAfter: 3000, // ...to g + this (the plan's 2500, plus the scenery reach at the choice)
  litBefore: 2200,
  litAfter: 1500,
  connA: 850, // the branch's oncoming carriageway leaves its median here (branch s past g)
};
// The branch's turn away from the trunk, as curvature relative to it: a ramp up,
// a hold, a ramp down, then the branch's own generated curves. 0.12 rad in all,
// relative radius 3.3 km, so with the trunk's tightest curve (1.7 km) the branch
// is never tighter than ~1.1 km (≥ 750 m, 5.3).
// Past the turn it holds that angle to the trunk (following the trunk's own
// curves) through the rest of the drawn zone, so the roads keep drawing apart
// whichever way the trunk bends; only out of sight does it take curves of its own.
const REL = { L1: 250, L2: 150, theta: 0.12, hold: 2600 };
REL.kmax = REL.theta / (REL.L1 + REL.L2);
REL.len = 2 * REL.L1 + REL.L2;
export function relTheta(d) {
  const { L1, L2, kmax } = REL;
  if (d <= 0) return 0;
  if (d <= L1) return (kmax * d * d) / (2 * L1);
  if (d <= L1 + L2) return (kmax * L1) / 2 + kmax * (d - L1);
  if (d <= 2 * L1 + L2) {
    const e = d - L1 - L2;
    return (kmax * L1) / 2 + kmax * L2 + kmax * (e - (e * e) / (2 * L1));
  }
  return REL.theta;
}
export function relKappa(d) {
  const { L1, L2, kmax } = REL;
  if (d <= 0 || d >= 2 * L1 + L2) return 0;
  if (d <= L1) return (kmax * d) / L1;
  if (d <= L1 + L2) return kmax;
  return kmax * (1 - (d - L1 - L2) / L1);
}

// Made-up knooppunt names (no real ones).
const KNOOPPUNTEN = ['Hoornwijk', 'Elsweide', 'Oudebrug', 'Vennenhoek', 'Kruisvelden', 'Lindewaard', 'Moerkamp', 'Hazenberg', 'Rietveen', 'Waterlinde', 'Bosschenveld', 'Gaasterhout'];

// ------------------------------------------------------------------ the branch centre line
/**
 * The branch's centre line: from sD it starts `off` metres right of the
 * trunk's, with the trunk's heading, and turns away from it by `relTheta`;
 * past that it runs on its own seeded curves. Before sD it is the trunk's line
 * offset by `off` (what the route is behind the gore after a re-base).
 */
export class BranchRoad extends Road {
  constructor(seed, trunk, sD, off) {
    super(seed);
    this.trunk = trunk;
    this.sD = sD;
    this.off = off;
    this._t = {};
    const p = trunk.sample(sD, {});
    this.sStart = sD;
    this.cx = p.x + p.nx * off;
    this.cz = p.z + p.nz * off;
    this.heading = p.h;
    this.px = [this.cx];
    this.pz = [this.cz];
    this.ph = [p.h];
    this.pk = [p.k];
    this.queue = [{ len: 900, k0: 0, k1: 0 }]; // a straight, then its own curves
    this.seg = null;
    this.relEnd = sD + REL.len + REL.hold;
  }

  extend() {
    const s = this.sEnd;
    if (s >= this.relEnd) return super.extend();
    const d = s - this.sD;
    const t = this.trunk;
    // (heading grows to the LEFT: the branch bears right, so it subtracts)
    const hm = t.sample(s + ROAD_STEP * 0.5, this._t).h - relTheta(d + ROAD_STEP * 0.5);
    const k = this._t.k - relKappa(d + ROAD_STEP * 0.5);
    this.cx += Math.sin(hm) * ROAD_STEP;
    this.cz += Math.cos(hm) * ROAD_STEP;
    this.heading = t.sample(s + ROAD_STEP, this._t).h - relTheta(d + ROAD_STEP);
    this.px.push(this.cx);
    this.pz.push(this.cz);
    this.ph.push(this.heading);
    this.pk.push(k);
  }

  sample(s, out = this._tmp) {
    if (s >= this.sD) return super.sample(s, out);
    const p = this.trunk.sample(s, this._t);
    out.x = p.x + p.nx * this.off;
    out.z = p.z + p.nz * this.off;
    out.h = p.h;
    out.k = p.k;
    out.tx = p.tx;
    out.tz = p.tz;
    out.nx = p.nx;
    out.nz = p.nz;
    return out;
  }
}

// ------------------------------------------------------------------ the route
let NODE_ID = 1;

export class Route {
  /**
   * @param {number} seed the trunk's seed (the same `Road` as without splits)
   * @param {object} o
   * @param {boolean} [o.splits] splits on (default CONFIG.splits)
   * @param {boolean} [o.tunnels] F-48's tunnels on the start road (default CONFIG.tunnels)
   * @param {number} [o.firstAt] the first gore nose at this s (a scenario); else 8–12 km in
   */
  constructor(seed, { splits = CONFIG.splits, tunnels = CONFIG.tunnels, firstAt = null } = {}) {
    this.seed = seed;
    this.trunk = new Road(seed);
    this.splits = !!splits;
    this.rng = mulberry32((seed * 7919 + 4243) >>> 0); // never the road's or the traffic's
    const cls = startClass();
    this.edge = this.makeEdge(cls, this.trunk, 0, ROUTES[2]);
    this.line = this.trunk;
    this.sw = null; // {s, line}: past s the route's line is this one (chosen, not yet re-based)
    this.nodes = []; // split nodes on the route, in order (generated lazily)
    this.nextAt = firstAt != null ? firstAt : 8000 + this.rng() * 4000;
    this.nodeEdge = this.edge; // the edge new nodes are placed on
    // F-48: the tunnels are a place on the road you start on, never on a branch or
    // another motorway; the first split comes after them
    this.tunnels = !!tunnels;
    if (this.tunnels && firstAt == null) this.nextAt = TUNNEL.clearB + SPLIT.zoneBefore + (this.nextAt - 8000) / 2;
    setTunnels(this.tunnels ? (s) => this.tunnels && !this.edgeAt(s).salt : null);
    if (this.splits || this.tunnels) setSplitZones((a, b) => this.zoneOverlaps(a, b) || nearTunnel(a, b));
    else setSplitZones(null);
  }

  makeEdge(cls, road, salt, routeNo) {
    const C = ROAD_CLASSES[cls];
    return { id: salt, cls, lanes: C.lanes(), limitKmh: C.limitKmh, plain: C.plain, road, salt, route: routeNo };
  }

  // ---- another motorway (F-31 5.5)
  /** What makes this route the road it is: kept while you are on another one. */
  snapshot() {
    const { seed, trunk, line, edge, sw, nodes, nextAt, nodeEdge, rng, tunnels } = this;
    return { seed, trunk, line, edge, sw, nodes, nextAt, nodeEdge, rng, tunnels };
  }

  restore(snap) {
    Object.assign(this, snap);
  }

  /**
   * This object becomes another motorway, whose place s lies at (x, z) with
   * heading h: everything that measures along the route goes on holding it.
   */
  retarget({ seed, s, x, z, h, route }) {
    this.seed = seed;
    this.trunk = new Road(seed);
    this.trunk.place(s, x, z, h);
    this.rng = mulberry32((seed * 7919 + 4243) >>> 0);
    this.edge = this.makeEdge(startClass(), this.trunk, 0, route);
    this.line = this.trunk;
    this.sw = null;
    this.nodes = [];
    this.nextAt = s + 8000 + this.rng() * 4000;
    this.nodeEdge = this.edge;
    this.tunnels = false; // (F-48)
  }

  // ---- the Road API, along the route
  /** The centre line that measures route position s. */
  lineAt(s) {
    return this.sw && s >= this.sw.s ? this.sw.line : this.line;
  }
  get sStart() {
    return this.line.sStart;
  }
  get sEnd() {
    return this.lineAt(Infinity).sEnd;
  }
  ensure(s) {
    this.lineAt(s).ensure(s);
  }
  sample(s, out) {
    return out ? this.lineAt(s).sample(s, out) : this.lineAt(s).sample(s);
  }
  toWorld(s, lat, out = {}) {
    return this.lineAt(s).toWorld(s, lat, out);
  }
  project(x, z, sGuess, out = {}) {
    const L = this.lineAt(sGuess);
    const r = L.project(x, z, sGuess, out);
    // (just past a chosen nose the branch's own arc length is a few dm short of
    // the trunk's: keep the position on the branch's side of the switch, or the
    // branch's lat would be read in the trunk's frame)
    if (this.sw && L === this.sw.line && r.s < this.sw.s) r.s = this.sw.s;
    return r;
  }

  // ---- nodes
  /** Make sure the nodes up to s exist (cheap; nothing happens with splits off). */
  ensureNodes(s) {
    if (!this.splits) return;
    while (this.nextAt < s + SPLIT.zoneAfter + 8000) {
      this.nodes.push(this.makeNode(this.nextAt));
      this.nextAt += 15000 + this.rng() * 10000;
    }
  }

  makeNode(g) {
    const r = this.rng;
    const edge = this.nodeEdge;
    const id = NODE_ID++;
    const N = edge.lanes;
    const off = N * CONFIG.laneWidth;
    const sD = g - SPLIT.divergeM;
    const bCls = otherClass(edge.cls);
    let bRoute = ROUTES[Math.floor(r() * ROUTES.length)];
    if (bRoute === edge.route) bRoute = ROUTES[(ROUTES.indexOf(bRoute) + 3) % ROUTES.length];
    const bSeed = ((this.seed * 31 + id * 977 + 17) >>> 0) % 2147483647;
    const bRoad = new BranchRoad(bSeed, edge.road, sD, off);
    const branch = this.makeEdge(bCls, bRoad, 100 + id, bRoute);
    const places = (k) => DUTCH_PLACES[Math.floor(r() * DUTCH_PLACES.length)].slice(0, k);
    const node = {
      id,
      kind: 'split',
      g,
      sD,
      edge, // the edge in (and the continuing road: the same line goes on)
      branch,
      name: KNOOPPUNTEN[Math.floor(r() * KNOOPPUNTEN.length)],
      contPlace: places(1)[0],
      branchPlace: places(1)[0],
      chosen: null, // 'continue' | 'branch'
      rebased: false,
      cut: g + SPLIT.cutM,
    };
    node.geo = splitGeometry(node);
    return node;
  }

  /** Nodes whose zone reaches into [a, b]. */
  nodesNear(a, b) {
    this.ensureNodes(b);
    const out = [];
    for (const n of this.nodes) if (n.g + SPLIT.zoneAfter > a && n.g - SPLIT.zoneBefore < b) out.push(n);
    return out;
  }

  /** The node whose gore is next at or after s (not yet chosen), if within `within` m. */
  pendingNode(s, within = Infinity) {
    this.ensureNodes(s);
    for (const n of this.nodes) if (!n.chosen && n.g >= s - 1 && n.g - s <= within) return n;
    return null;
  }

  /** Does [a, b] overlap a split zone (junctions, gantries, viaducts and closures stay out)? */
  zoneOverlaps(a, b) {
    if (!this.splits) return false;
    this.ensureNodes(b);
    for (const n of this.nodes) if (a < n.g + SPLIT.zoneAfter && b > n.g - SPLIT.zoneBefore) return true;
    return false;
  }

  /** What is kept clear within [a, b], as [from, to]: the split zones and F-48's tunnels. */
  zonesNear(a, b) {
    const out = this.splits ? this.nodesNear(a, b).map((n) => [n.g - SPLIT.zoneBefore, n.g + SPLIT.zoneAfter]) : [];
    if (nearTunnel(a, b)) out.push([TUNNEL.clearA, TUNNEL.clearB]);
    return out;
  }

  /** Is the route lit at s because of a split (knooppunten are)? */
  splitLitAt(s) {
    if (!this.splits) return false;
    for (const n of this.nodesNear(s, s)) if (s > n.g - SPLIT.litBefore && s < n.g + SPLIT.litAfter) return true;
    return false;
  }

  /**
   * The lane layout of the route's road at s, in its frame (5.5): `n` lanes
   * 0..n−1, plus `extra` lanes −1..−extra on the right inside a split zone
   * before the gore (fractional on a taper), and the node if there is one.
   */
  layoutAt(s) {
    const n = this.edge.lanes;
    if (!this.splits) return { n, extra: 0, lo: 0, node: null };
    for (const node of this.nodesNear(s, s)) {
      if (node.edge !== this.edge || node.chosen) continue;
      const ex = extraLanes(node, s);
      return { n, extra: ex, lo: -Math.ceil(ex - 1e-9), node };
    }
    return { n, extra: 0, lo: 0, node: null };
  }

  /**
   * How far the split lanes have drawn away with the branch at s, before a
   * nose still to choose (0 elsewhere): on top of laneLat for lanes −1..−m.
   */
  wedgeAt(s) {
    if (!this.splits) return 0;
    for (const node of this.nodesNear(s, s)) {
      if (node.edge !== this.edge || node.chosen) continue;
      if (s >= node.sD && s < node.g) return node.geo.wedgeT(s);
    }
    return 0;
  }

  // ---- choosing and re-basing (5.5)
  /** You crossed the gore nose: the group your car was in is your route. */
  choose(node, which) {
    node.chosen = which;
    if (which === 'branch') this.sw = { s: node.g, line: node.branch.road };
    // the next node is on the road you are on
    this.nodes = this.nodes.filter((n) => n === node || n.g < node.g);
    this.nodeEdge = which === 'branch' ? node.branch : node.edge;
    this.nextAt = node.g + 15000 + this.rng() * 10000;
  }

  /** The branch becomes the route everywhere (its line behind the gore is the trunk's, offset). */
  rebase(node) {
    node.rebased = true;
    this.line = node.branch.road;
    this.edge = node.branch;
    this.sw = null;
  }

  /**
   * Where the barriers are at s, in the frame of the route's line there:
   * {lo, hi} lateral limits for a body's centre line plus its half width
   * (the player subtracts its own). Null on plain road. Before the nose the
   * guardrail moves out with the extra lanes; just past it the rails converge
   * on the crash cushion between the two roads.
   */
  barriersAt(s) {
    if (!this.splits) return null;
    const W = CONFIG.laneWidth;
    const ie = innerEdge();
    for (const node of this.nodesNear(s, s)) {
      const N = node.edge.lanes, m = node.branch.lanes;
      const edge0 = ie + N * W;
      if (!node.chosen) {
        if (s < node.g - SPLIT.lane1M || s >= node.g) continue;
        const wide = s < node.sD ? extraLanes(node, s) * W : m * W + node.geo.wedgeT(s);
        return { lo: 0.32, hi: guardrailLat(N) + wide - 0.12 };
      }
      if (s < node.g || s > node.g + SPLIT.connA + 200) continue;
      if (node.chosen === 'continue' && node.edge === this.edgeAt(s)) {
        const w = node.geo.wedgeT(s);
        return { lo: 0.32, hi: Math.min(guardrailLat(N), edge0 + w / 2 - 0.35) - 0.12 };
      }
      if (node.chosen === 'branch') {
        const w = node.geo.wedgeB(s);
        return { lo: Math.max(0.32, ie - w / 2 + 0.35 + 0.12), hi: guardrailLat(m) - 0.12 };
      }
    }
    return null;
  }

  /** The crash cushion at the nose of a node still to choose: {s, lat, half} in the trunk frame. */
  cushion(node) {
    const edge0 = innerEdge() + node.edge.lanes * CONFIG.laneWidth;
    return { s: node.g, lat: edge0 + node.geo.wedgeT(node.g) / 2, half: 0.45 };
  }

  /** The edge you are on at s (for the class: limit, lanes, signs). */
  edgeAt(s) {
    if (this.sw && s >= this.sw.s) {
      for (const n of this.nodes) if (n.chosen === 'branch' && !n.rebased) return n.branch;
    }
    return this.edge;
  }
}

/**
 * F-30 step 3: where a car coming in over a split's join is, for s past the
 * landing B (road s of the trunk; its nose at fc): on the connector over the
 * trunk (lat and height from the connector), or past A out on the branch's own
 * oncoming carriageway. `latLocal` is the car's own (oncoming frame: lanes
 * −1, −2 outside lane 0 of an N-lane carriageway). {x, z, h, y, dlat}.
 */
export function joinPose(j, fc, latLocal, N, out = {}) {
  const W = CONFIG.laneWidth;
  // (across the centre of the added lanes: lane −1 is half a lane to the median side)
  const off = innerEdge() + N * W + (j.m * W) / 2 - latLocal;
  const c = j.c;
  if (fc <= j.sA) {
    const q = j.node.edge.road.sample(fc, {});
    const lat = c.latAt(fc) + off;
    out.x = q.x + q.nx * lat;
    out.z = q.z + q.nz * lat;
    out.h = q.h;
    out.y = c.yAt(fc);
    out.dlat = (c.latAt(fc + 2) - c.latAt(fc - 2)) / 4;
    return out;
  }
  const q = j.node.branch.road.sample(j.sAb + (fc - j.sA), {});
  const lat = -(innerEdge() + (j.m * W) / 2) + off;
  out.x = q.x + q.nx * lat;
  out.z = q.z + q.nz * lat;
  out.h = q.h;
  out.y = 0;
  out.dlat = 0;
  return out;
}

/** Width of the extra lanes on the right of the trunk at s, in lanes (0..m), before the nose. */
export function extraLanes(node, s) {
  const g = node.g;
  const m = node.branch.lanes;
  const T = SPLIT.taperM;
  if (s < g - SPLIT.lane1M || s >= g) return 0;
  const one = clamp((s - (g - SPLIT.lane1M)) / T, 0, 1);
  if (m <= 1) return one;
  let ex = one;
  // the second lane opens at lane2M; any further ones (a 3-lane branch) together with it
  const two = clamp((s - (g - SPLIT.lane2M)) / T, 0, 1);
  ex += (m - 1) * two;
  return ex;
}

// ------------------------------------------------------------------ geometry of one split
/**
 * Tables the scenery, the player and the tests read: how far the branch has
 * drawn away from the trunk (the wedge between lane 0's right edge and the
 * branch's left lane edge, in the trunk's frame, by trunk s, and the same seen
 * from the branch, by branch s), and the branch's oncoming connector over the
 * trunk (5.4) as lat(s) and y(s) in the trunk's frame.
 */
function splitGeometry(node) {
  const trunk = node.edge.road;
  const br = node.branch.road;
  const N = node.edge.lanes;
  const off = N * CONFIG.laneWidth;
  const ie = innerEdge();
  const STEP = 5;
  const s0 = node.sD;
  const s1 = node.g + 3600;
  const nT = Math.ceil((s1 - s0) / STEP) + 1;
  const wedgeT = new Float64Array(nT); // by trunk s
  const wedgeB = new Float64Array(nT); // by branch s
  const p = {};
  const q = {};
  for (let i = 0; i < nT; i++) {
    const s = s0 + i * STEP;
    // the branch median seen from the trunk at trunk s: walk the branch to the point abeam
    const b = br.sample(s, q);
    const pr = trunk.project(b.x, b.z, s, p);
    // correct to abeam of trunk s (one Newton step along the branch)
    const b2 = br.sample(s + (s - pr.s), q);
    const pr2 = trunk.project(b2.x, b2.z, s, p);
    wedgeT[i] = Math.max(0, pr2.lat - off);
    // the trunk seen from the branch at branch s: distance from branch median to trunk's lane 0 edge
    const t = trunk.sample(s, p);
    const bb = br.sample(s, q);
    // (lat, in the branch's frame, of the trunk's lane-0 edge: the gap to the branch's left lane edge is ie − that)
    const dl = (t.x + t.nx * (off + ie) - bb.x) * bb.nx + (t.z + t.nz * (off + ie) - bb.z) * bb.nz;
    wedgeB[i] = Math.max(0, ie - dl);
  }
  const at = (arr, s) => {
    const f = (s - s0) / STEP;
    if (f <= 0) return arr[0];
    if (f >= nT - 1) return arr[nT - 1] + (s - s1) * 0.12;
    const i = Math.floor(f);
    return arr[i] + (arr[i + 1] - arr[i]) * (f - i);
  };
  const geo = {
    wedgeT: (s) => (s < s0 ? 0 : at(wedgeT, s)),
    wedgeB: (s) => (s < s0 ? 0 : at(wedgeB, s)),
  };
  geo.conn = connector(node, trunk, br, off);
  return geo;
}

/**
 * The branch's oncoming carriageway, from where it leaves the branch's median
 * (A, branch s = g + connA) over both trunk carriageways to two added lanes on
 * the outside of the trunk's oncoming carriageway (B). In the trunk's frame:
 * lat(s) for s in [sB, sA] from a Hermite spline through four knots, and the
 * height y(s): the deck over the carriageways, slopes of 4% either side.
 */
function connector(node, trunk, br, off) {
  const m = node.branch.lanes;
  const W = CONFIG.laneWidth;
  const ie = innerEdge();
  const latOnc = -(ie + (m * W) / 2); // centre of the branch's oncoming lanes, branch frame
  const sAb = node.g + SPLIT.connA;
  const pa = br.sample(sAb, {});
  const ax = pa.x + pa.nx * latOnc, az = pa.z + pa.nz * latOnc;
  const pr = trunk.project(ax, az, sAb, {});
  const tA = trunk.sample(pr.s, {});
  // (heading grows to the LEFT; the branch turned right, so its lat grows with s: slope > 0)
  const slopeA = Math.tan(tA.h - pa.h);
  const sA = pr.s;
  const latA = pr.lat;
  const N = node.edge.lanes;
  const G = ie + N * W + CONFIG.hardShoulder + 0.5 + 0.7;
  const latB = -(ie + N * W + W * (m / 2)); // centre of the added lanes on the oncoming side
  const knots = [
    { s: sA, lat: latA, d: Math.max(0.05, Math.abs(slopeA)) },
    { s: sA - 470, lat: 0, d: 0.26 },
    { s: sA - 470 - 230, lat: -(G + 26), d: 0.02 },
    { s: sA - 470 - 230 - 330, lat: latB, d: 0 },
  ];
  const sB = knots[3].s;
  const latAt = (s) => {
    s = clamp(s, sB, sA);
    let k = 0;
    while (k < 2 && s < knots[k + 1].s) k++;
    const a = knots[k + 1], b = knots[k]; // a has the smaller s
    const h = b.s - a.s;
    const t = (s - a.s) / h;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a.lat + (t3 - 2 * t2 + t) * h * a.d + (-2 * t3 + 3 * t2) * b.lat + (t3 - t2) * h * b.d;
  };
  // height: the deck over |lat| < G + 6 on the crossing stretch, 4% slopes either side
  const STEP = 2;
  const n = Math.ceil((sA - sB) / STEP) + 1;
  const over = new Uint8Array(n);
  const sCross = knots[1].s;
  for (let i = 0; i < n; i++) {
    const s = sB + i * STEP;
    over[i] = Math.abs(latAt(s)) < G + 6 && s > knots[2].s - 40 ? 1 : 0;
  }
  // path distance to the nearest "over" sample, along the ribbon
  const y = new Float64Array(n);
  const pathLen = (i) => STEP * Math.hypot(1, (latAt(sB + (i + 1) * STEP) - latAt(sB + i * STEP)) / STEP);
  const dist = new Float64Array(n).fill(Infinity);
  for (let i = 0; i < n; i++) if (over[i]) dist[i] = 0;
  for (let i = 1; i < n; i++) dist[i] = Math.min(dist[i], dist[i - 1] + pathLen(i - 1));
  for (let i = n - 2; i >= 0; i--) dist[i] = Math.min(dist[i], dist[i + 1] + pathLen(i));
  const DECK = 6.05; // as junctions.js DECK_Y: 4.8 m under the slab
  for (let i = 0; i < n; i++) {
    // a smooth crest: full height near the band, then down at 4%
    const d = dist[i];
    y[i] = d <= 0 ? DECK : Math.max(0, DECK - 0.04 * Math.max(0, d - 20) - (Math.min(d, 20) ** 2) * 0.04 / 40);
  }
  const yAt = (s) => {
    if (s <= sB || s >= sA) return 0;
    const f = (s - sB) / STEP;
    const i = Math.min(n - 2, Math.floor(f));
    return y[i] + (y[i + 1] - y[i]) * (f - i);
  };
  return { sA, sB, sCross, latAt, yAt, half: (m * W) / 2 + 2.2, lanes: m, latA, slopeA, sAb };
}
