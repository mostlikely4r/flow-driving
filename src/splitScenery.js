// F-30: what a split adds to the streamed world. `scenery.js` asks three
// things: which roads to stream around you and how far (`splitRanges`), how a
// chunk of one road is changed by a split near it (`chunkSplit`: the lanes
// that open on the right, the gore, the separator the two roads' verges and
// fields stop at, the branch's left side before its oncoming carriageway
// joins, where trees may not stand), and the split's own pieces
// (`buildSplitPieces`: the lane lines and the hatched wedge, the crash
// cushion, the blue sign and the lane gantries, the branch's oncoming
// connector flying over the trunk, its added lanes on the far carriageway, the
// tree belt). Everything follows from the route's nodes, never from the
// choice, so a chunk never has to be rebuilt when you choose.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { mulberry32 } from './util.js';
import { innerEdge, outerEdgeLine, pavementEdge, guardrailLat } from './layout.js';
import { SPLIT, extraLanes } from './route.js';
import { inSplitZone } from './junctions.js';
import * as TX from './textures.js';

const W = () => CONFIG.laneWidth;
const INF = Infinity;

/**
 * The roads to stream, as [{id, edge, line, a, b, clipA, clipB}]: the route's
 * own road from 600 m behind to 2800 m ahead, plus the other road of every
 * split near you: the branch ahead from its gore, the road you didn't take up
 * to its cut. A road clipped at an end (clipA/clipB) gets no extra chunk there.
 */
export function splitRanges(route, lo, hi) {
  const out = [];
  let mainA = lo, mainB = hi, cA = false, cB = false;
  const add = (edge, a, b, clipA, clipB) => {
    const A = Math.max(a, lo), B = Math.min(b, hi);
    if (B > A) out.push({ id: edge.id, edge, line: edge.road, a: A, b: B, clipA: clipA && a > lo, clipB: clipB && b < hi });
  };
  for (const node of route.nodesNear(lo - SPLIT.cutM, hi)) {
    if (node.rebased) {
      if (route.edge === node.branch && node.g > mainA) {
        mainA = node.g;
        cA = true;
      }
      add(node.edge, -INF, node.cut, false, true);
    } else if (node.chosen === 'branch') {
      if (node.cut < mainB) {
        mainB = node.cut;
        cB = true;
      }
      add(node.branch, node.g, INF, true, false);
    } else if (node.chosen === 'continue') add(node.branch, node.g, node.cut, true, true);
    else add(node.branch, node.g, INF, true, false);
  }
  if (mainB > mainA) out.unshift({ id: route.edge.id, edge: route.edge, line: route.line, a: mainA, b: mainB, clipA: cA, clipB: cB });
  return out;
}

const DEF = { xr: 0, xl: 0, aR: INF, rR: INF, cR: INF, aL: -INF, rL: -INF, cL: -INF, onc: true, railL: true, railR: true };

/**
 * How a split changes one chunk [s0, s1] of `edge`, or null if none does.
 * `mods(s)` gives the per-row changes to the cross-section (DEF elsewhere):
 * xr/xl widen the right side / the other carriageway, aR/aL clip the asphalt,
 * rR the right rail, cR/cL the verges and fields (at the separator between the
 * two roads), onc false where the branch has no oncoming carriageway yet.
 */
export function chunkSplit(route, edge, s0, s1) {
  if (!route || !route.splits || !edge) return null;
  const roles = [];
  for (const node of route.nodesNear(s0 - 200, s1 + 200)) {
    if (node.edge === edge && s1 > node.g - SPLIT.signM - 200 && s0 < node.g + SPLIT.zoneAfter) roles.push({ node, trunk: true });
    if (node.branch === edge && s1 > node.g && s0 < node.g + SPLIT.zoneAfter) roles.push({ node, trunk: false });
  }
  if (!roles.length) return null;
  const ie = innerEdge();
  const w = W();
  const parts = roles.map(({ node, trunk }) => (trunk ? trunkRole(node, ie, w) : branchRole(node, ie, w)));
  const rowsFrom = Math.max(-INF, ...parts.map((p) => p.rowsFrom ?? -INF));
  return {
    rowsFrom,
    parts,
    mods(s) {
      for (const p of parts) {
        const m = p.mods(s);
        if (m) return m;
      }
      return DEF;
    },
    blocked(s, lat) {
      return parts.some((p) => p.blocked(s, lat));
    },
    noLamp(s) {
      return parts.some((p) => p.noLamp && p.noLamp(s));
    },
    zone: (s) => inSplitZone(s, s),
  };
}

// ------------------------------------------------------------------ the trunk's side
function trunkRole(node, ie, w) {
  const N = node.edge.lanes, m = node.branch.lanes;
  const edge0 = ie + N * w;
  const E = pavementEdge(N);
  const g = node.g, sD = node.sD;
  const geo = node.geo;
  const c = geo.conn;
  const B = c.sB;
  const oe = outerEdgeLine(N);
  // the far carriageway's added lanes: two from B, one dropped at B − 700, the other at B − 1200
  const T = SPLIT.taperM;
  const xlAdded = (s) => {
    if (s < B - 1200 - T || s > B) return 0;
    const one = Math.min(1, Math.max(0, (s - (B - 1200 - T)) / T));
    const two = Math.min(1, Math.max(0, (s - (B - 700 - T)) / T));
    return (one + (m - 1) * two) * w;
  };
  // past B the connector peels off: the far carriageway's asphalt follows its outer edge until it is clear
  let sSep = B;
  for (let s = B; s < c.sA; s += 2) {
    if (Math.abs(c.latAt(s)) - (m * w) / 2 - 1.0 > E + 0.5) {
      sSep = s;
      break;
    }
  }
  const xlConn = (s) => Math.max(0, Math.abs(c.latAt(s)) + (m * w) / 2 + 3.7 - E);
  const role = {
    node, trunk: true, N, m, edge0, E, sSep, xlAdded, oe,
    mid: (s) => edge0 + geo.wedgeT(s) / 2,
    mods(s) {
      const inR = s >= g - SPLIT.lane1M;
      const inL = s >= B - 1200 - T && s <= sSep + 40;
      if (!inR && !inL) return null;
      const r = { ...DEF };
      if (s >= g - SPLIT.lane1M && s < sD) r.xr = extraLanes(node, s) * w;
      else if (s >= sD && s < g) r.xr = m * w + geo.wedgeT(s);
      else if (s >= g) {
        const mid = edge0 + geo.wedgeT(s) / 2;
        r.aR = mid;
        r.rR = mid - 0.35;
        r.cR = mid;
      }
      if (s <= B) r.xl = xlAdded(s);
      else if (s <= sSep) r.xl = xlConn(s);
      if (s > B - 20 && s <= sSep + 40) r.railL = false;
      return r;
    },
    blocked(s, lat) {
      if (s >= g - 60 && lat > edge0 + geo.wedgeT(s) / 2 - 3) return true;
      if (s >= g - SPLIT.lane1M - 100 && s < g && lat > 0 && lat < E + (m * w + geo.wedgeT(s)) + 14) return true;
      if (s >= B - 1300 && s <= sSep + 60 && lat < 0 && -lat < E + Math.max(xlAdded(Math.min(s, B)), s > B ? xlConn(Math.min(s, sSep)) : 0) + 14) return true;
      if (s > B - 60 && s < c.sA + 60) {
        const sc = Math.min(Math.max(s, B), c.sA);
        if (Math.abs(lat - c.latAt(sc)) < c.half + 12 + 2 * c.yAt(sc)) return true;
      }
      // the gantries and the sign
      return false;
    },
  };
  return role;
}

// ------------------------------------------------------------------ the branch's side
function branchRole(node, ie, w) {
  const geo = node.geo;
  const g = node.g;
  const sAb = g + SPLIT.connA;
  const mid = (s) => ie - geo.wedgeB(s) / 2;
  const railB = (s) => Math.max(0.4, mid(s) + 0.35);
  return {
    node, trunk: false, rowsFrom: g, mid, railB, sAb,
    mods(s) {
      if (s < g || s > g + SPLIT.zoneAfter + 200) return null;
      const r = { ...DEF };
      const md = mid(s);
      r.cL = md;
      if (s < sAb) {
        r.onc = false;
        r.railL = false;
        r.aL = Math.max(md, railB(s) - 0.6);
      }
      return r;
    },
    blocked(s, lat) {
      if (lat < mid(s) + 3) return true;
      if (s < sAb + 60 && lat < 0) return true;
      return false;
    },
    noLamp: (s) => s < sAb,
  };
}

// ------------------------------------------------------------------ the pieces
/**
 * Build what a split puts in chunk [s0, s1]. `ctx` is the chunk builder's:
 * { s0, s1, road, bucket, mat, local, rows, sweep, ox, oz, group, ch, sign, addTree, M, n }.
 */
export function buildSplitPieces(SP, ctx) {
  for (const p of SP.parts) {
    if (p.trunk) trunkPieces(p, ctx);
    else branchPieces(p, ctx);
  }
}

function trunkPieces(P, ctx) {
  const { s0, s1, road, bucket, mat, local, ox, oz } = ctx;
  const node = P.node;
  const { g, sD } = node;
  const geo = node.geo;
  const w = W();
  const { edge0, N, m } = P;
  const mk = bucket('marking');
  const Y = 0;
  // a line from sa to sb at lat(s), width wd, in 5 m pieces (dash: drawn length per period)
  const line = (latFn, wd, sa, sb, dash = 0, period = 12) => {
    const a = Math.max(sa, s0), b = Math.min(sb, s1);
    if (!(b > a)) return;
    if (dash) {
      let d = Math.ceil(a / period) * period;
      for (; d < b; d += period) {
        const e = Math.min(d + dash, b);
        const l0 = latFn(d), l1 = latFn(e);
        mk.quad(local(d, l0 - wd / 2, Y), local(d, l0 + wd / 2, Y), local(e, l1 + wd / 2, Y), local(e, l1 - wd / 2, Y), [0, 0], [0, 0], [0, 0], [0, 0]);
      }
      return;
    }
    for (let s = a; s < b; s += 5) {
      const e = Math.min(s + 5, b);
      const l0 = latFn(s), l1 = latFn(e);
      mk.quad(local(s, l0 - wd / 2, Y), local(s, l0 + wd / 2, Y), local(e, l1 + wd / 2, Y), local(e, l1 - wd / 2, Y), [0, 0], [0, 0], [0, 0], [0, 0]);
    }
  };
  const wedge = (s) => (s < sD ? 0 : geo.wedgeT(s));
  const T = SPLIT.taperM;
  // lane 0 | lane −1: dashed until the solid line, then solid to the nose (the trunk's edge line goes on from there)
  line(() => edge0, 0.15, g - SPLIT.lane1M + T, g - SPLIT.solidM, 3, 12);
  line(() => edge0, 0.15, g - SPLIT.solidM, g);
  // the branch lanes' left edge (the wedge's other side) and their lane lines
  line((s) => edge0 + wedge(s), 0.15, sD, g);
  for (let k = 1; k < m; k++) line((s) => edge0 + wedge(s) + k * w, 0.15, g - SPLIT.lane2M + T, g, 3, 12);
  // the hatched wedge: diagonal stripes across it
  for (let s = Math.ceil(Math.max(s0, sD + 60) / 8) * 8; s < Math.min(s1, g - 2); s += 8) {
    const a = edge0 + 0.1, b = edge0 + wedge(s) - 0.1;
    if (b - a < 0.4) continue;
    const e = s + Math.min(5, (b - a) * 2);
    mk.quad(local(s, a, Y), local(s, a + 0.25, Y), local(e, b, Y), local(e, b - 0.25, Y), [0, 0], [0, 0], [0, 0], [0, 0]);
  }
  // the far carriageway's added lanes (from the connector) and their lane drops
  const B = geo.conn.sB, c = geo.conn;
  line(() => -P.oe, 0.15, B - 1200, B, 3, 12);
  if (m > 1) line(() => -(P.oe + w), 0.15, B - 700, B, 3, 12);
  // where the connector peels off: the far carriageway's own edge line, and the connector's centre line
  line(() => -(P.oe - 0.1), 0.2, B, P.sSep + 30);
  if (m > 1) line((s) => c.latAt(s), 0.15, B, P.sSep, 3, 12);

  // the crash cushion at the nose
  if (g >= s0 && g < s1) {
    const cl = edge0 + geo.wedgeT(g) / 2;
    const p = road.sample(g + 2.5, {});
    const x = p.x - ox + p.nx * cl, z = p.z - oz + p.nz * cl;
    bucket('cushion').addGeo(new THREE.BoxGeometry(0.9, 0.95, 5), mat(x, 0.48, z, p.h));
    bucket('dark').addGeo(new THREE.BoxGeometry(0.92, 0.25, 0.08), mat(x - p.tx * 2.5, 0.6, z - p.tz * 2.5, p.h));
  }

  // the blue sign 2 km out, beside the road
  const G = guardrailLat(N);
  const posts = bucket('post');
  const sSign = g - SPLIT.signM;
  if (sSign >= s0 && sSign < s1) {
    const p = road.sample(sSign, {});
    const lat = G + 3.2;
    const x = p.x - ox + p.nx * lat, z = p.z - oz + p.nz * lat;
    const bw = 4.2, bh = 2.6, yMid = 3.4;
    for (const off of [-1, 1]) posts.addGeo(new THREE.CylinderGeometry(0.07, 0.07, yMid + bh / 2, 6), mat(x + p.tx * off * (bw / 2 - 0.4), (yMid + bh / 2) / 2, z + p.tz * off * (bw / 2 - 0.4), 0));
    ctx.sign(TX.knooppuntSignTexture(node.name, node.edge.route, node.branch.route), bw, bh, x - p.tx * 0.06, yMid, z - p.tz * 0.06, p.h + Math.PI);
  }
  // the lane gantries over all lanes: straight on over the trunk's, bearing off over the branch's
  for (const sG of [g - SPLIT.gantry1M, g - SPLIT.gantry2M]) {
    if (!(sG >= s0 && sG < s1)) continue;
    const p = road.sample(sG, {});
    const ex = extraLanes(node, sG);
    const exN = Math.max(1, Math.round(ex));
    const right = G + ex * w + 0.6;
    const x0 = p.x - ox, z0 = p.z - oz;
    const gb = bucket('gantry');
    const H = 7.2;
    for (const lat of [0, right]) gb.addGeo(new THREE.BoxGeometry(0.4, H + 0.6, 0.4), mat(x0 + p.nx * lat, (H + 0.6) / 2, z0 + p.nz * lat, p.h));
    gb.addGeo(new THREE.BoxGeometry(right + 0.6, 0.8, 0.8), mat(x0 + p.nx * (right / 2), H, z0 + p.nz * (right / 2), p.h));
    const board = (latC, wd, tex) => {
      const x = x0 + p.nx * latC, z = z0 + p.nz * latC;
      bucket('signBack').addGeo(new THREE.BoxGeometry(wd, 3.0, 0.15), mat(x, H - 0.3, z, p.h));
      ctx.sign(tex, wd, 3.0, x - p.tx * 0.12, H - 0.3, z - p.tz * 0.12, p.h + Math.PI);
    };
    board(ie() + (N * w) / 2, N * w - 0.3, TX.laneSignTexture(node.edge.route, node.contPlace, N, false));
    board(edge0 + (ex * w) / 2, exN * w - 0.3, TX.laneSignTexture(node.branch.route, node.branchPlace, exN, true));
  }

  connectorPieces(P, ctx);
  treeBelt(P, ctx);
}

const ie = innerEdge;

/** The branch's oncoming carriageway from A, over both trunk carriageways, down to B (5.4). */
function connectorPieces(P, ctx) {
  const { s0, s1, road, bucket, mat, local, ox, oz } = ctx;
  const c = P.node.geo.conn;
  const a = Math.max(s0, P.sSep), b = Math.min(s1, c.sA);
  if (!(b > a)) return;
  const half = c.half;
  const m = c.lanes;
  const w = W();
  const lanesHalf = (m * w) / 2;
  const asph = bucket('connAsphalt');
  const conc = bucket('concrete');
  const mk = bucket('marking');
  const steel = bucket('steel');
  const posts = bucket('post');
  const G = guardrailLat(P.N);
  const STEP = 4;
  const at = (s, dl, yAdd = 0) => {
    const lat = c.latAt(s) + dl;
    return local(s, lat, c.yAt(s) + yAdd);
  };
  for (let s = a; s < b - 1e-6; s += STEP) {
    const e = Math.min(s + STEP, b);
    const y0 = c.yAt(s), y1 = c.yAt(e);
    // the surface (a touch above the ground where it lies on it)
    const lift = (y) => (y < 0.05 ? 0.03 : 0);
    asph.quad(at(s, -half, lift(y0)), at(s, half, lift(y0)), at(e, half, lift(y1)), at(e, -half, lift(y1)), [0, s / 16], [1, s / 16], [1, e / 16], [0, e / 16]);
    // edge lines and the lane line
    for (const dl of [-(lanesHalf + 0.1), lanesHalf + 0.1]) {
      mk.quad(at(s, dl - 0.1, lift(y0) + 0.01), at(s, dl + 0.1, lift(y0) + 0.01), at(e, dl + 0.1, lift(y1) + 0.01), at(e, dl - 0.1, lift(y1) + 0.01), [0, 0], [0, 0], [0, 0], [0, 0]);
    }
    if (m > 1 && Math.floor(s / 12) !== Math.floor((s + 3) / 12)) {
      mk.quad(at(s, -0.07, lift(y0) + 0.01), at(s, 0.07, lift(y0) + 0.01), at(e, 0.07, lift(y1) + 0.01), at(e, -0.07, lift(y1) + 0.01), [0, 0], [0, 0], [0, 0], [0, 0]);
    }
    // deck slab sides and underside where it is up in the air; an embankment of grass where it is low
    if (y0 > 0.6 || y1 > 0.6) {
      const t = 1.25;
      for (const side of [-1, 1]) {
        const dl = side * half;
        conc.quad(at(s, dl, 0), at(e, dl, 0), at(e, dl, -t), at(s, dl, -t), [0, 0], [1, 0], [1, 1], [0, 1]);
      }
      conc.quad(at(s, -half, -t), at(e, -half, -t), at(e, half, -t), at(s, half, -t), [0, 0], [1, 0], [1, 1], [0, 1]);
      // parapets
      for (const side of [-1, 1]) {
        const dl = side * (half - 0.2);
        conc.quad(at(s, dl, 0), at(e, dl, 0), at(e, dl, 0.9), at(s, dl, 0.9), [0, 0], [1, 0], [1, 1], [0, 1]);
      }
    } else {
      // guardrails on the ground stretch
      for (const side of [-1, 1]) {
        const dl = side * (half - 0.3);
        steel.quad(at(s, dl, 0.45), at(e, dl, 0.45), at(e, dl, 0.76), at(s, dl, 0.76), [0, 0], [1, 0], [1, 1], [0, 1]);
      }
      for (let k = Math.ceil(s / 4) * 4; k < e; k += 4) {
        for (const side of [-1, 1]) {
          const q = at(k, side * (half - 0.22));
          posts.addGeo(new THREE.BoxGeometry(0.1, 0.8, 0.12), mat(q[0], 0.38 + c.yAt(k), q[2], road.sample(k).h));
        }
      }
    }
  }
  // pillars: every 30 m under the deck, never in a carriageway or on the hard shoulders
  const pil = bucket('concrete');
  for (let s = Math.ceil(a / 30) * 30; s < b; s += 30) {
    const y = c.yAt(s);
    if (y < 1.5) continue;
    const lat = c.latAt(s);
    if (Math.abs(lat) < G + 1.2) continue;
    const q = local(s, lat, 0);
    pil.addGeo(new THREE.CylinderGeometry(0.6, 0.7, y - 1.25, 10), mat(q[0], (y - 1.25) / 2, q[2], 0));
  }
  // and one in the median where the deck crosses it, inside the barrier's line
  const sc = c.sCross;
  if (sc >= a && sc < b && sc >= s0 && sc < s1) {
    const q = local(sc, 0, 0);
    const y = c.yAt(sc);
    pil.addGeo(new THREE.CylinderGeometry(0.33, 0.33, y - 1.25, 10), mat(q[0], (y - 1.25) / 2, q[2], 0));
  }
}

/** A belt of trees on the separator between the two roads, from g + 900. */
function treeBelt(P, ctx) {
  const { s0, s1, addTreeRaw } = ctx;
  const node = P.node;
  const a = Math.max(s0, node.g + SPLIT.beltM), b = Math.min(s1, node.g + SPLIT.zoneAfter);
  if (!(b > a)) return;
  const rng = mulberry32(Math.floor(a) * 31 + node.id);
  const c = node.geo.conn;
  for (let s = Math.ceil(a / 6) * 6; s < b; s += 6) {
    const mid = P.mid(s);
    // 30 m deep, but never closer than 12 m to either road's asphalt
    const half = Math.min(15, (mid - P.E) - 12);
    if (half < 3) continue;
    for (let l = -half; l <= half; l += 4.5) {
      const lat = mid + l + (rng() - 0.5) * 2.5;
      const ss = s + (rng() - 0.5) * 4;
      if (ss > c.sB - 60 && ss < c.sA + 60) {
        const sc = Math.min(Math.max(ss, c.sB), c.sA);
        if (Math.abs(lat - c.latAt(sc)) < c.half + 12 + 2 * c.yAt(sc)) continue;
      }
      const kind = rng();
      addTreeRaw(ss, lat, kind < 0.35 ? 'poplar' : kind < 0.7 ? 'oak' : 'ash', 0.85 + rng() * 0.35);
      // F-68: bushes between the trunks, so the other road does not show under the crowns
      if (rng() < 0.6) addTreeRaw(ss + 2.5, lat + 1.5, 'bush', 1.2 + rng() * 0.6, null, 0.7);
    }
  }
}

function branchPieces(P, ctx) {
  const { s0, s1, road, bucket, mat, ox, oz, rows, sweep } = ctx;
  const node = P.node;
  // the left rail before the oncoming carriageway joins: from the cushion out to the median line
  const rr = rows.filter((r) => r.s < P.sAb + 5);
  if (rr.length > 1) {
    const prof = [[0, 0.45], [0.08, 0.51], [0.03, 0.6], [0.08, 0.69], [0, 0.76]].map(([l, y]) => [(R) => P.railB(R.s) + l, y]);
    sweep(bucket('steel'), prof, (R, l, y) => [R.s / 4, y], rr);
    const posts = bucket('post');
    for (let s = Math.ceil(Math.max(s0, node.g + 2) / 4) * 4; s < Math.min(s1, P.sAb); s += 4) {
      const p = road.sample(s);
      const lat = P.railB(s) - 0.08;
      posts.addGeo(new THREE.BoxGeometry(0.1, 0.8, 0.12), mat(p.x - ox + p.nx * lat, 0.38, p.z - oz + p.nz * lat, p.h));
    }
  }
  // a plain 100 soon after the split, on the right
  const sLim = node.g + 350;
  if (node.branch.plain && sLim >= s0 && sLim < s1) {
    const p = road.sample(sLim, {});
    const lat = guardrailLat(node.branch.lanes) + 1.4;
    const x = p.x - ox + p.nx * lat, z = p.z - oz + p.nz * lat;
    bucket('post').addGeo(new THREE.CylinderGeometry(0.04, 0.04, 3.2, 6), mat(x, 1.5, z, 0));
    ctx.sign(TX.speedSignTexture(100, ''), 0.9, 1.35, x - p.tx * 0.05, 2.75, z - p.tz * 0.05, p.h + Math.PI);
  }
}
