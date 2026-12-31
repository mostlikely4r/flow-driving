// F-48 Toekomstflitsen, slice 1b: the guideway as the books drew it. A squeeze
// over the middle of the road: a grey concrete deck on Y-pillars standing in
// the median barrier, over the median and both left lanes, with two red lanes
// on top (one per direction) and a lighter red charging strip down each. Low
// enough for cars and vans to pass under at a bridge, high enough for a lorry
// in between, and never in a lane a lorry may use. Convoys of docked cars ride
// it at 150 km/h; at some junctions the rear car leaves on a banked branch over
// the carriageway onto the crossing road, and another comes down the join.
//
// View only: nothing here is read by the sim (tools/worldtest.js checks the
// import graph), and every piece stands in for one the present world builds.
// Everything is a pure function of s, the junction and the clock (rule 6).
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { hash01, clamp, smooth01 } from './util.js';
import { innerEdge, guardrailLat, pavementEdge, nLanes } from './layout.js';
import {
  junction,
  junctionsNear,
  inSplitZone,
  junctionShut,
  overpassS,
  overpassSkew,
  nearestGantry,
  roadSegments,
  crossRoadY,
  BRIDGE_UNDER,
  DECK_Y,
} from './junctions.js';
import { hasTunnels, nearTunnel, trackLift, worldAt } from './tunnel.js';
import { junctionHasEstate } from './land.js';
import { VARIANTS } from './variants.js';

// ------------------------------------------------------------------ the cross-section
// lat from the median centre. The deck reaches 0.3 m short of the line between
// the left and the middle lane; on it, two 3.5 m lanes either side of a 0.2 m
// dividing strip, and a thin parapet with a guardrail on each edge.
export const LANE_C = 1.85; // centre of each new lane
const LANE_HALF = 1.75;
const CHARGE_HALF = 0.15; // the charging strip down the middle of a lane
const DIVIDER_HALF = 0.1;
const PARAPET_W = 0.25;
// a low solid kerb with the guardrail band on posts just above it: from the
// carriageway below, the convoy cars show over the edge from about 7 m on
const PARAPET_H = 0.35;
const RAIL_LO = 0.48; // guardrail band, above the deck top
const RAIL_HI = 0.66;
const PILLAR_EVERY = 35; // m
const DECK_LAMP_EVERY = 20; // m
export const HEADROOM = 1.8; // over the track at a bridge
export const LORRY_CLEAR = 4.3; // over any lane a lorry may use (4.0 m + 0.3)

const fut = () => CONFIG.future;
/** No guideway on a 2-lane road: lorries overtake in its left lane. */
export const trackOn = () => nLanes() >= 3;
/** Lateral reach of the deck either side of the median. */
export const deckHalf = () => innerEdge() + CONFIG.laneWidth - 0.3;
/** Length of one rise from low to high: a sag curve, then a crest curve. */
export const riseLen = () => 2 * Math.sqrt(fut().curveR * (fut().highUnder - fut().lowUnder));

// ------------------------------------------------------------------ the profile
/**
 * Every bridge over the motorway whose deck reaches into [a, b], with the half
 * length of its footprint over the track (a skewed viaduct covers more road).
 */
export function bridgesNear(a, b) {
  const out = [];
  for (const j of junctionsNear(a - 20, b + 20)) {
    if (j.sBridge > a - 20 && j.sBridge < b + 20) out.push({ s: j.sBridge, half: 6, kind: 'junction' });
  }
  for (let K = Math.floor((a - 20) / 1000) - 1; K <= Math.floor((b + 20) / 1000) + 1; K++) {
    const so = overpassS(K);
    if (so == null || so < a - 20 || so > b + 20) continue;
    const sk = Math.abs(overpassSkew(K));
    // the deck is 12 m wide plus its parapets, set at an angle to the road
    out.push({ s: so, half: 6.2 / Math.cos(sk) + deckHalf() * Math.tan(sk), kind: 'viaduct' });
  }
  return out;
}

/** Is s at a bridge deck (plus `extra` metres)? */
export function nearBridge(s, extra = 3) {
  for (const br of bridgesNear(s - 40, s + 40)) if (Math.abs(s - br.s) < br.half + extra) return true;
  return false;
}

/**
 * The stretches where the track runs low, as [from, to]: each bridge's
 * footprint plus a margin, merged where two are closer than two full rises
 * (the track then stays low between them). Only spans that can reach [a, b].
 */
export function lowSpans(a, b) {
  const L = riseLen();
  const m = fut().lowMarginM;
  const pad = 2 * L + 60;
  const raw = bridgesNear(a - pad, b + pad)
    .map((br) => [br.s - br.half - m, br.s + br.half + m])
    .sort((p, q) => p[0] - q[0]);
  const out = [];
  for (const r of raw) {
    const last = out[out.length - 1];
    if (last && r[0] - last[1] < 2 * L) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

/** The track's underside at s, given the low spans around it. */
export function underFrom(spans, s) {
  const { lowUnder: lo, highUnder: hi, curveR: R } = fut();
  const L = riseLen();
  let u = hi;
  for (const [a, b] of spans) {
    const d = s < a ? a - s : s > b ? s - b : 0;
    if (d >= L) continue;
    // a sag curve off the low part, then a crest curve onto the high one
    const y = d <= 0 ? lo : d < L / 2 ? lo + (d * d) / (2 * R) : hi - ((L - d) * (L - d)) / (2 * R);
    if (y < u) u = y;
  }
  return u + trackLift(s); // (F-48: up to its own mouth at a tunnel; 0 anywhere else)
}

/** Underside of the deck slab at s (m). */
export const trackUnder = (s) => underFrom(lowSpans(s, s), s);
/** The riding surface at s. */
export const trackTop = (s) => trackUnder(s) + fut().deckT;
/** dy/ds of the track at s. */
export function trackSlope(s, spans = lowSpans(s - 1, s + 1)) {
  return underFrom(spans, s + 0.5) - underFrom(spans, s - 0.5);
}

/**
 * The pillar in the median, as a lat/y outline. A column inside the barrier
 * that splits into a Y whose arms reach the middle of each new lane; where the
 * deck is low the arms would come below the 2.6 m the left lane keeps, so the
 * Y shortens into a column head inside the barrier's footprint (rule 4).
 */
export function pillarShape(under) {
  const lo = fut().lowUnder;
  if (under - lo < 0.45) return [[-0.3, 0], [0.3, 0], [0.3, under], [-0.3, under]];
  const ySplit = Math.max(lo, under - 1.4);
  const yArm = under - 0.3;
  return [[-0.25, 0], [0.25, 0], [0.25, ySplit], [LANE_C, yArm], [LANE_C, under], [-LANE_C, under], [-LANE_C, yArm], [-0.25, ySplit]];
}

/**
 * What the track puts in the air at a given underside height, as
 * [latMin, latMax, yMin], for the clearance check. The pillar is pillarShape().
 */
export function trackPieces(under) {
  const D = deckHalf();
  return [
    [-D, D, under], // the slab
    [-(D - 0.31), D - 0.31, under - 0.005], // lamps flush under the deck edges (5 mm proud)
    [-D, D, under + fut().deckT], // parapets, guardrails, convoys: all on top
  ];
}

// ------------------------------------------------------------------ materials
/**
 * The promised world's own materials, into the scenery's material table so the
 * existing bucket -> mesh assembly picks them up. Night and dusk: futureNight().
 */
export function futureMaterials(M, concreteMap) {
  const out = {};
  // the structure itself is the scenery's own concrete (barrier, bridges): one
  // draw call less per chunk, and the same grey as the bridges it squeezes under
  // the underside is only lit from below (a dark hemisphere), so it is paler to
  // keep the ceiling readable instead of a black mass at noon
  out.futDeckUnder = new THREE.MeshStandardMaterial({
    map: concreteMap,
    color: 0xf4f1ea,
    roughness: 1,
    side: THREE.DoubleSide,
    emissive: 0xffe9c8, // a fake bounce: a ceiling in sunlight is never black
    emissiveIntensity: 0,
  });
  // the riding surface carries its colours per vertex (red lanes, the lighter charging
  // strips), so the whole top is one draw call per chunk
  out.futDeckTop = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
  for (const [k, v] of Object.entries(out)) M[k] = v;
  return out;
}

/** Bucket names that receive and cast shadows (scenery.js asks). */
export const FUTURE_RECEIVE = ['futDeckUnder', 'futDeckTop'];
export const FUTURE_CAST = ['futDeckUnder', 'futDeckTop'];

/** Night, dusk and rain for the promised pieces (rule 5). */
export function futureNight(M, mode, promised) {
  const night = mode === 'night';
  const dusk = mode === 'dusk';
  // (the lamps under the deck edges are street-lamp heads and the parapet
  // reflectors guardrail reflectors: their buckets light up with the rest)
  if (!promised) {
    M.futDeckUnder.emissiveIntensity = 0;
    return;
  }
  M.futDeckUnder.emissiveIntensity = night ? 0.07 : dusk ? 0.13 : mode === 'grey' ? 0.22 : 0.3;
}

// ------------------------------------------------------------------ the track
const linear = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
export const RED = linear(0x9e3b2f);
export const CHARGE = linear(0xd9786a);

const flip = (pts, sg) => (sg > 0 ? pts : pts.map(([l, y]) => [-l, y]).reverse());

/** Cuts out of [a, b]: what is left, as [from, to] segments. */
function withoutCuts(a, b, cuts) {
  let segs = [[a, b]];
  for (const [ca, cb] of cuts) {
    const next = [];
    for (const [x, y] of segs) {
      if (cb <= x || ca >= y) {
        next.push([x, y]);
        continue;
      }
      if (ca > x) next.push([x, ca]);
      if (cb < y) next.push([cb, y]);
    }
    segs = next;
  }
  return segs.filter(([x, y]) => y - x > 0.5);
}

/**
 * Builds one chunk's track: slab, riding surfaces, charging strips, divider,
 * parapets with their guardrails, lamps under the edges and the Y-pillars, all
 * into the chunk's material buckets (merged: a handful of draw calls per chunk).
 * Returns the number of rows swept (0 where there is no track).
 */
export function buildTrack({ s0, s1, bucket, mat, road, ox, oz }) {
  if (!trackOn()) return 0;
  const T = fut().deckT;
  const D = deckHalf();
  const spans = lowSpans(s0, s1);
  const rows = [];
  for (let s = s0; s <= s1 + 1e-6; s += 4) {
    const p = road.sample(s, {});
    rows.push({ s, x: p.x - ox, z: p.z - oz, nx: p.nx, nz: p.nz, h: p.h, y: underFrom(spans, s) });
  }
  // sweep a [lat, height above the underside] profile along the rows
  const sweep = (b, prof, rr = rows, col = undefined) => {
    for (let r = 0; r < rr.length - 1; r++) {
      const A = rr[r], B = rr[r + 1];
      for (let k = 0; k < prof.length - 1; k++) {
        const [l0, d0] = prof[k], [l1, d1] = prof[k + 1];
        const P = (R, l, d) => [R.x + R.nx * l, R.y + d, R.z + R.nz * l];
        b.quad(P(A, l0, d0), P(A, l1, d1), P(B, l1, d1), P(B, l0, d0),
          [l0 / 2, A.s / 4], [l1 / 2, A.s / 4], [l1 / 2, B.s / 4], [l0 / 2, B.s / 4], col);
      }
    }
  };
  const top = bucket('futDeckTop', true);
  const rowsIn = (a, b) => rows.filter((r) => r.s >= a - 0.01 && r.s <= b + 0.01);

  sweep(bucket('futDeckUnder'), [[-D, 0], [D, 0]]);
  sweep(bucket('concrete'), [[-DIVIDER_HALF, T], [-DIVIDER_HALF, T + 0.12], [DIVIDER_HALF, T + 0.12], [DIVIDER_HALF, T]]);
  const lamps = bucket('lampHead');
  const amber = bucket('reflector');
  const posts = bucket('post');
  for (const sg of [1, -1]) {
    sweep(bucket('concrete'), flip([[D, 0], [D, T]], sg));
    sweep(top, flip([[0, T], [D - PARAPET_W, T]], sg), rows, RED);
    sweep(top, flip([[LANE_C - CHARGE_HALF, T + 0.012], [LANE_C + CHARGE_HALF, T + 0.012]], sg), rows, CHARGE);
    // the parapet and its guardrail, except where a branch leaves over the edge
    const cuts = parapetCuts(road, s0, s1, sg);
    for (const [a, b] of withoutCuts(s0, s1, cuts)) {
      const rr = rowsIn(a, b);
      if (rr.length < 2) continue;
      sweep(bucket('concrete'), flip([[D - PARAPET_W, T], [D - PARAPET_W, T + PARAPET_H], [D, T + PARAPET_H], [D, T]], sg), rr);
      sweep(bucket('steel'), flip([[D - 0.14, T + RAIL_LO], [D - 0.14, T + RAIL_HI]], sg), rr);
      for (const R of rr) {
        if (Math.round(R.s) % 4 !== 0 || R.s >= s1) continue;
        const l = sg * (D - 0.14);
        posts.addGeo(new THREE.BoxGeometry(0.06, RAIL_HI - PARAPET_H, 0.08),
          mat(R.x + R.nx * l, R.y + T + (PARAPET_H + RAIL_HI) / 2, R.z + R.nz * l, R.h));
        if (Math.round(R.s) % DECK_LAMP_EVERY === 0) {
          const la = sg * (D - PARAPET_W - 0.02);
          amber.addGeo(new THREE.BoxGeometry(0.03, 0.12, 0.09), mat(R.x + R.nx * la, R.y + T + 0.32, R.z + R.nz * la, R.h));
        }
      }
    }
    // lamps flush under the deck edge: the low passage at a bridge reads as lit
    for (const R of rows) {
      if (Math.round(R.s) % DECK_LAMP_EVERY !== 0 || R.s >= s1) continue;
      const l = sg * (D - 0.45);
      lamps.addGeo(new THREE.BoxGeometry(0.28, 0.04, 0.28), mat(R.x + R.nx * l, R.y + 0.015, R.z + R.nz * l, R.h));
    }
  }
  // the Y-pillars, standing in the median barrier
  const conc = bucket('concrete');
  for (let s = Math.ceil(s0 / PILLAR_EVERY) * PILLAR_EVERY; s < s1; s += PILLAR_EVERY) {
    const p = road.sample(s, {});
    const shape = new THREE.Shape(pillarShape(underFrom(spans, s)).map(([l, y]) => new THREE.Vector2(l, y)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: false }).translate(0, 0, -0.25);
    conc.addGeo(geo, mat(p.x - ox, 0, p.z - oz, p.h));
  }
  return rows.length;
}

/**
 * A street lamp in the promised world: the median is the track's, so the post
 * stands on the parapet instead, with the arm and the lamp head where the
 * median lamp had them (the light pools stay put).
 */
export function parapetLamp(posts, heads, mat, p, x, z, s) {
  const D = deckHalf() - 0.12;
  const yb = trackTop(s) + PARAPET_H;
  for (const sg of [1, -1]) {
    const l = sg * D;
    posts.addGeo(new THREE.CylinderGeometry(0.1, 0.13, 12 - yb, 8), mat(x + p.nx * l, (12 + yb) / 2, z + p.nz * l, p.h));
    const c = sg * ((D + 2.75) / 2);
    posts.addGeo(new THREE.BoxGeometry(D - 2.7, 0.1, 0.1), mat(x + p.nx * c, 12, z + p.nz * c, p.h));
    const ll = sg * 2.9;
    heads.addGeo(new THREE.BoxGeometry(0.35, 0.12, 0.7), mat(x + p.nx * ll, 11.92, z + p.nz * ll, p.h));
  }
}

// ------------------------------------------------------------------ road surfaces
/**
 * The highest road surface at (s, lat), or -Infinity where there is none:
 * the motorway's pavement, the exit lane and the strip, and the ramp and exit
 * roads with their shoulders. The crossing road is left out: the branches land
 * on it. Used to keep the branches 4.3 m over every road they cross.
 */
export function roadSurfaceY(s, lat) {
  const l = Math.abs(lat);
  const sg = lat >= 0 ? 1 : -1;
  let y = l <= pavementEdge() ? 0 : -Infinity;
  for (const j of junctionsNear(s, s)) {
    const mir = (x) => (sg > 0 ? x : 2 * j.sBridge - x);
    for (const [a, b] of [[j.exitStart, j.exitGore], [j.s0 - 60, j.s1 + 80]]) {
      const lo = Math.min(mir(a), mir(b)), hi = Math.max(mir(a), mir(b));
      if (s >= lo && s <= hi && l <= j.stripOuter + 0.5) y = Math.max(y, 0);
    }
    for (const seg of roadSegments(j, sg)) {
      let sA = seg.sA, sB = seg.sB;
      if (seg.at(sA).y > 5) sA -= 15;
      if (seg.at(sB).y > 5) sB += 15;
      if (s < sA || s > sB) continue;
      const q = seg.at(clamp(s, seg.sA, seg.sB));
      const hw = CONFIG.laneWidth / 2 + 1.25 * clamp(q.y / DECK_Y, 0, 1);
      if (Math.abs(l - Math.abs(q.lat)) <= hw + 0.8) y = Math.max(y, q.y); // + the rail beside it
    }
  }
  return y;
}

// ------------------------------------------------------------------ splits and joins
// In a direction's own frame: u along its travel from the bridge (negative
// before it), l to its right from the median. Your carriageway: u = s - sBridge,
// l = lat. The other: u = sBridge - s, l = -lat. The two frames are the same
// junction turned half round, so one design serves both directions.
const S_LEN = 170; // the sideways S over the carriageway
const TURN_ARC = 40; // the banked turn onto the plateau, along its arc
const U_LANE = 1.75; // the crossing road's lane on the branch's side
const L_END = 150; // where a car on the crossing road is out of sight
const SPLIT_UB = [-300, -760]; // where the split's S may end (it then climbs)
const JOIN_UB = [380, 760]; // where the join's S may start (the ramp road is under it before)
const V150 = 150 / 3.6, V80 = 80 / 3.6, V40 = 40 / 3.6;
const BRAKE = 2; // m/s² slowing for the turn, and speeding up after it
const BANK_MAX = (35 * Math.PI) / 180; // in the slow turn
const BANK_FAST = (8 * Math.PI) / 180; // on the fast S
const GANTRY_KEEP = 14; // m between a gantry and any part of a branch inside its legs
export const BRANCH_HALF = LANE_HALF + PARAPET_W;
const branchLat = () => guardrailLat() + 5.5; // the straight run, beyond the noise walls

const smoother = (t) => {
  t = clamp(t, 0, 1);
  return t * t * t * (t * (6 * t - 15) + 10);
};

/** The turn's own shape (heading 0 -> 90 degrees, eased), integrated once. */
let turnShape = null;
function turnPts() {
  if (turnShape) return turnShape;
  const pts = [[0, 0]];
  let u = 0, l = 0;
  const step = 0.25;
  const n = Math.round(TURN_ARC / step);
  for (let i = 0; i < n; i++) {
    const th = (Math.PI / 2) * smooth01((i + 0.5) / n);
    u += Math.cos(th) * step;
    l += Math.sin(th) * step;
    if ((i + 1) % 4 === 0 || i === n - 1) pts.push([u, l]);
  }
  turnShape = pts;
  return pts;
}

/** Is a branch's S window over the carriageway clear of gantries and on a high flat track? */
function sWindowOK(j, sg, uA, uB) {
  const hi = fut().highUnder;
  const sa = j.sBridge + sg * uA, sb = j.sBridge + sg * uB;
  const lo = Math.min(sa, sb), hiS = Math.max(sa, sb);
  for (let s = lo - 5; s <= hiS + 5; s += 5) if (nearestGantry(s) < GANTRY_KEEP) return false;
  const spans = lowSpans(lo, hiS);
  for (let s = lo; s <= hiS; s += 10) if (Math.abs(underFrom(spans, s) - hi) > 1e-6) return false;
  return true;
}

const selCache = new Map();
/**
 * The branches of junction j for direction sg, or null: about one junction in
 * three (always one with a distribution centre), on 3+ lanes, where both S
 * windows fit between the gantries. Cheap: the geometry comes later, on demand.
 */
export function branchPlan(j, sg) {
  if (!trackOn()) return null;
  const key = `${j.b}:${sg}:${CONFIG.lanes}`;
  if (selCache.has(key)) return selCache.get(key);
  let plan = null;
  // about one junction in three, most of them ones with a distribution centre
  // (four in five junctions have one, so all of those would make it common);
  // and the first junction of free play, so it shows within a minute
  const pick = hash01(j.b, 177);
  if (j.b === 0 || pick < (junctionHasEstate(j) ? 0.42 : 0.15)) {
    let ubS = null, ubJ = null;
    for (let ub = SPLIT_UB[0]; ub >= SPLIT_UB[1] && ubS == null; ub -= 10) if (sWindowOK(j, sg, ub - S_LEN, ub)) ubS = ub;
    for (let ub = JOIN_UB[0]; ub <= JOIN_UB[1] && ubJ == null; ub += 10) if (sWindowOK(j, sg, ub, ub + S_LEN)) ubJ = ub;
    if (ubS != null && ubJ != null) {
      plan = {
        j,
        sg,
        ubS,
        ubJ,
        sSplit: j.sBridge + sg * (ubS - S_LEN), // where a car leaves the track
        sMerge: j.sBridge + sg * (ubJ + S_LEN), // where one comes back onto it
        _split: null,
        _join: null,
      };
    }
  }
  selCache.set(key, plan);
  if (selCache.size > 512) selCache.delete(selCache.keys().next().value);
  return plan;
}

/**
 * The split's path in the direction frame, in travel order, from the track to
 * the end of its run along the crossing road. `uS0`, `uS1`: the S over the
 * carriageway; `sOf(u)` maps a frame u to s for the track's height.
 */
function splitShape(uS0, uS1, trackY) {
  const Lc = branchLat();
  const yHigh = fut().highUnder + fut().deckT + 0.015;
  const yPlat = DECK_Y + 0.08; // the crossing road on the plateau, plus a hair
  const R = fut().curveR;
  const dh = yPlat - yHigh;
  const climb = 2 * Math.sqrt(R * dh);
  const tp = turnPts();
  const [tdu, tdl] = tp[tp.length - 1];
  const uTurn = -U_LANE - tdu;
  const pts = [];
  for (let u = uS0; u < uS1; u += 1) {
    pts.push({ u, l: LANE_C + (Lc - LANE_C) * smoother((u - uS0) / S_LEN), y: trackY(u) + 0.015, deck: true });
  }
  for (let u = uS1; u < uTurn; u += 1) {
    const d = u - uS1;
    const y = yHigh + (d < climb / 2 ? (d * d) / (2 * R) : d < climb ? dh - ((climb - d) * (climb - d)) / (2 * R) : dh);
    pts.push({ u, l: Lc, y, deck: true });
  }
  for (const [du, dl] of tp) pts.push({ u: uTurn + du, l: Lc + dl, y: yPlat, deck: true, turn: true });
  const le = Lc + tdl;
  for (let l = Math.ceil(le + 1); l <= L_END; l += 1) pts.push({ u: -U_LANE, l, y: crossRoadY(l) + 0.02, deck: false });
  return { pts, climbEnd: uS1 + climb, uTurn };
}

/** Split speeds along the path: 150 off the track, 80 by the end of the S, 40 in the turn. */
function splitSpeed(sigma, sigS, sigT) {
  if (sigma <= sigS) return Math.sqrt(V150 * V150 + ((V80 * V80 - V150 * V150) * sigma) / sigS);
  const dBrake = (V80 * V80 - V40 * V40) / (2 * BRAKE);
  if (sigma <= sigT - dBrake) return V80;
  if (sigma <= sigT) return Math.sqrt(Math.max(V40 * V40, V80 * V80 - 2 * BRAKE * (sigma - (sigT - dBrake))));
  return V40;
}

/**
 * The full path of one branch: samples about a metre apart with their place in
 * the frame and in the world, heading, bank, speed and time from the start.
 */
function branchPath(plan, kind, road) {
  const { j, sg } = plan;
  // always shaped as a split (before the bridge, outward); the join is that
  // shape turned round: mirrored past the bridge and run backwards, with the
  // same speeds at the same places
  const uS1 = kind === 'split' ? plan.ubS : -plan.ubJ;
  const uS0 = uS1 - S_LEN;
  const sOf = (u) => j.sBridge + sg * (kind === 'split' ? u : -u);
  const shape = splitShape(uS0, uS1, (u) => trackTop(sOf(u)));
  const arc = (list) => {
    let sigma = 0;
    for (let i = 0; i < list.length; i++) {
      if (i > 0) sigma += Math.hypot(list[i].u - list[i - 1].u, list[i].l - list[i - 1].l);
      list[i].sigma = sigma;
    }
  };
  arc(shape.pts);
  const sigS = shape.pts.find((p) => p.u >= uS1 - 1e-6).sigma;
  const sigT = shape.pts.find((p) => p.turn).sigma;
  for (const p of shape.pts) p.v = splitSpeed(p.sigma, sigS, sigT);
  const pts = kind === 'split' ? shape.pts : shape.pts.map((p) => ({ ...p, u: -p.u })).reverse();
  arc(pts);
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    pts[i].psi = Math.atan2(b.l - a.l, b.u - a.u); // in the frame, positive = to the right
  }
  // curvature (smoothed) -> bank: the cars and the deck lean into the curves
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 3)], b = pts[Math.min(n - 1, i + 3)];
    let dpsi = b.psi - a.psi;
    if (dpsi > Math.PI) dpsi -= 2 * Math.PI;
    if (dpsi < -Math.PI) dpsi += 2 * Math.PI;
    const k = dpsi / Math.max(1e-6, b.sigma - a.sigma);
    // the slow turn onto the plateau leans fully (the Hot Wheels moment); the
    // fast S over the carriageway leans like a railway, the guide rail does the rest
    const full = Math.atan((pts[i].v * pts[i].v * k) / 9.81);
    const slow = clamp((V80 - pts[i].v) / (V80 - V40), 0, 1);
    const lim = BANK_FAST + (BANK_MAX - BANK_FAST) * slow;
    pts[i].bank = pts[i].deck ? clamp(full * (0.35 + 0.65 * slow), -lim, lim) : 0;
  }
  // time along the path
  let t = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0) t += (pts[i].sigma - pts[i - 1].sigma) / ((pts[i].v + pts[i - 1].v) / 2);
    pts[i].t = t;
  }
  // into the world
  for (const p of pts) {
    p.s = j.sBridge + sg * p.u;
    p.lat = sg * p.l;
    const q = road.sample(p.s, {});
    p.x = q.x + q.nx * p.lat;
    p.z = q.z + q.nz * p.lat;
  }
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    pts[i].yaw = Math.atan2(b.x - a.x, b.z - a.z);
  }
  return { kind, pts, duration: t, sStart: pts[0].s, sEnd: pts[n - 1].s };
}

/** The split or join path of a plan, built on first use. */
export function branchOf(plan, kind, road) {
  const k = kind === 'split' ? '_split' : '_join';
  if (!plan[k]) plan[k] = branchPath(plan, kind, road);
  return plan[k];
}

/**
 * A point of a branch's cross-section (right offset o, height d above the
 * riding surface at the centre line), leaned by `bank` about the lower bottom
 * corner, so nothing ever comes below the unleaned underside.
 */
export function leanPoint(o, d, bank) {
  if (!bank) return [o, d];
  const T = fut().deckT;
  const px = Math.sign(bank) * BRANCH_HALF, py = -T;
  const c = Math.cos(bank), sn = Math.sin(bank);
  const x = o - px, y = d - py;
  return [px + x * c + y * sn, py - x * sn + y * c];
}

/** Where on the main deck's parapet (in s) a branch of this plan crosses it. */
function parapetCut(plan, kind, road) {
  const D = deckHalf();
  const pts = branchOf(plan, kind, road).pts;
  let a = null, b = null;
  for (const p of pts) {
    if (!p.deck) continue;
    const over = p.l + BRANCH_HALF >= D - PARAPET_W - 0.1 && p.l - BRANCH_HALF <= D + 0.1;
    if (over) {
      if (a == null || p.s < a) a = p.s;
      if (b == null || p.s > b) b = p.s;
    }
  }
  return a == null ? null : [a - 2, b + 2];
}

/** Branch plans whose pieces may reach [a, b] for side sg (or both). */
export function plansNear(a, b, sides = [1, -1]) {
  const out = [];
  for (const j of junctionsNear(a - 900, b + 900)) {
    if (j.sBridge < a - 900 || j.sBridge > b + 900) continue;
    for (const sg of sides) {
      const plan = branchPlan(j, sg);
      if (plan) out.push(plan);
    }
  }
  return out;
}

const cutCache = new Map();
function parapetCuts(road, s0, s1, sg) {
  const out = [];
  for (const plan of plansNear(s0, s1, [sg])) {
    for (const kind of ['split', 'join']) {
      const key = `${plan.j.b}:${sg}:${kind}`;
      if (!cutCache.has(key)) cutCache.set(key, parapetCut(plan, kind, road));
      const c = cutCache.get(key);
      if (c && c[1] > s0 && c[0] < s1) out.push(c);
    }
  }
  if (cutCache.size > 256) cutCache.delete(cutCache.keys().next().value);
  return out;
}

/**
 * Builds the pieces of j's branches that fall in [c0, c1): banked deck,
 * riding surface, charging strip, parapets and rails, and columns where the
 * branch stands over the verge. Into the chunk's buckets, promised world only.
 */
export function buildBranches(j, c0, c1, { bucket, mat, road, ox, oz }) {
  if (!trackOn()) return;
  const T = fut().deckT;
  const D = deckHalf();
  const G = guardrailLat();
  for (const sg of [1, -1]) {
    const plan = branchPlan(j, sg);
    if (!plan) continue;
    for (const kind of ['split', 'join']) {
      const br = branchOf(plan, kind, road);
      const pts = br.pts;
      const lo = Math.min(br.sStart, br.sEnd) - 30, hi = Math.max(br.sStart, br.sEnd) + 30;
      if (hi < c0 || lo > c1) continue;
      const W = (p, o, d) => {
        const [x, y] = leanPoint(o, d, p.bank);
        const rx = -Math.cos(p.yaw), rz = Math.sin(p.yaw);
        return [p.x - ox + rx * x, p.y + y, p.z - oz + rz * x];
      };
      const strip = (b, A, B, prof, col = undefined) => {
        for (let k = 0; k < prof.length - 1; k++) {
          const [o0, d0] = prof[k], [o1, d1] = prof[k + 1];
          b.quad(W(A, o0, d0), W(A, o1, d1), W(B, o1, d1), W(B, o0, d0),
            [o0 / 2, A.sigma / 4], [o1 / 2, A.sigma / 4], [o1 / 2, B.sigma / 4], [o0 / 2, B.sigma / 4], col);
        }
      };
      const top = bucket('futDeckTop', true);
      const H = BRANCH_HALF;
      for (let i = 0; i < pts.length - 1; i++) {
        const A = pts[i], B = pts[i + 1];
        if (!A.deck || !B.deck) continue;
        if (A.s < c0 || A.s >= c1) continue;
        const outR = A.l + H > D; // the right half is off the main deck
        const outL = A.l - H > D; // the whole branch is
        strip(top, A, B, [[-LANE_HALF, 0], [LANE_HALF, 0]], RED);
        strip(top, A, B, [[-CHARGE_HALF, 0.012], [CHARGE_HALF, 0.012]], CHARGE);
        if (outR) {
          strip(bucket('futDeckUnder'), A, B, [[outL ? -H : D - A.l, -T], [H, -T]]);
          strip(bucket('concrete'), A, B, [[H, -T], [H, 0]]);
        }
        if (outL) strip(bucket('concrete'), A, B, [[-H, 0], [-H, -T]]);
        // parapets: the right one once it is past the main deck's, the left once clear
        if (A.l + LANE_HALF >= D - PARAPET_W) {
          strip(bucket('concrete'), A, B, [[LANE_HALF, 0], [LANE_HALF, PARAPET_H], [H, PARAPET_H], [H, 0]]);
          strip(bucket('steel'), A, B, [[H - 0.14, RAIL_LO], [H - 0.14, RAIL_HI]]);
        }
        if (outL) {
          strip(bucket('concrete'), A, B, [[-H, 0], [-H, PARAPET_H], [-LANE_HALF, PARAPET_H], [-LANE_HALF, 0]]);
          strip(bucket('steel'), A, B, [[-H + 0.14, RAIL_HI], [-H + 0.14, RAIL_LO]]);
        }
        // columns where it stands over the verge (never on a road, never on the plateau)
        if (i % 25 === 0 && Math.abs(A.lat) > G + 2 && Math.abs(A.u) > 9 && roadSurfaceY(A.s, A.lat) === -Infinity) {
          const top = A.y - T - 0.05;
          const bot = -1.3;
          bucket('concrete').addGeo(new THREE.BoxGeometry(0.7, top - bot, 0.7), mat(A.x - ox, (top + bot) / 2, A.z - oz, A.yaw));
        }
        if (i % 20 === 0 && outL) {
          for (const o of [-(LANE_HALF + 0.02), LANE_HALF + 0.02]) {
            const [x, y, z] = W(A, o, 0.32);
            bucket('reflector').addGeo(new THREE.BoxGeometry(0.03, 0.12, 0.09), mat(x, y, z, A.yaw));
          }
        }
      }
    }
  }
}

// ------------------------------------------------------------------ convoys
const GAP = 1.0; // m between docked cars
const CYCLE_N = 12; // convoys per schedule cycle, per direction
const GAP_MIN_S = 12; // s between convoys ...
const GAP_SPREAD_S = 20; // ... 12 to 32 s
const BODIES = ['hatch', 'sedan', 'estate', 'suv'];
const PALETTE = [0xf1f0ea, 0xa9c8e6, 0xd2a24c, 0xf1f0ea, 0xbfd6ea]; // white, pale blue, ochre
const TAIL_SHARE = 1 / 3;
export const CONVOY_SPEED = V150;
export const DOCK_GAP = GAP;

function schedule(side) {
  const salt = side > 0 ? 301 : 302;
  const list = [];
  let c = 0;
  for (let i = 0; i < CYCLE_N; i++) {
    const n = 1 + Math.floor(hash01(i, salt + 3) * 4); // 1 to 4 docked cars, plus a rear car now and then
    const cars = [];
    for (let k = 0; k <= n; k++) {
      const variant = BODIES[Math.floor(hash01(i * 8 + k, salt + 5) * BODIES.length)];
      cars.push({ variant, len: VARIANTS[variant].len, color: PALETTE[Math.floor(hash01(i * 8 + k, salt + 7) * PALETTE.length)] });
    }
    const off = [0];
    for (let k = 1; k <= n; k++) off.push(off[k - 1] + cars[k - 1].len / 2 + GAP + cars[k].len / 2);
    list.push({ i, c, n, cars, off });
    c += (GAP_MIN_S + hash01(i, salt) * GAP_SPREAD_S) * V150;
  }
  return { list, cycle: c };
}
const SCHED = { 1: null, '-1': null };
const sched = (side) => (SCHED[side] ||= schedule(side));

/**
 * The last branch junction whose split point s is past, in side's travel (the
 * bridges come in block order, so walking the blocks back finds it first).
 */
function branchJunctionBefore(s, side, limit = 60) {
  const B = ((CONFIG.junctionEveryKm[0] + CONFIG.junctionEveryKm[1]) / 2) * 1000;
  const b0 = Math.floor(s / B);
  let best = null, at = 0;
  for (let n = -1; n <= limit; n++) {
    const jn = junction(b0 - side * n);
    if (junctionShut(jn)) continue; // (F-30: a split zone has no junction, so no branch; F-48: the far land's one is open)
    const plan = branchPlan(jn, side);
    if (plan && side * (s - plan.sSplit) >= 0 && (!best || side * (plan.sSplit - best.sSplit) > 0)) {
      best = plan;
      at = n;
    }
    if (best && n >= at + 2) break;
  }
  return best;
}

// F-30: the scenery drops the track for every 200 m chunk that touches a split
// zone (scenery.js); the convoys stop where the track does.
const zoneChunk = (s) => {
  const a = Math.floor(s / 200) * 200;
  return inSplitZone(a, a + 200) && !nearTunnel(a, a + 200); // (F-48: the tunnels' clear stretch has its track)
};

const tailOf = (e, k, plan, side) => hash01(e.i * 1009 + (k | 0) * 7919 + 3, plan.j.b * 2 + (side > 0 ? 0 : 1) + 500) < TAIL_SHARE;

/** A car's pose on a branch at time tau since it entered the branch. */
function onBranch(br, tau) {
  const pts = br.pts;
  if (tau < 0 || tau > br.duration) return null;
  let lo = 0, hi = pts.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (pts[m].t <= tau) lo = m;
    else hi = m;
  }
  const A = pts[lo], B = pts[hi];
  const f = B.t > A.t ? (tau - A.t) / (B.t - A.t) : 0;
  const L = (a, b) => a + (b - a) * f;
  let dyaw = B.yaw - A.yaw;
  if (dyaw > Math.PI) dyaw -= 2 * Math.PI;
  if (dyaw < -Math.PI) dyaw += 2 * Math.PI;
  const bank = L(A.bank, B.bank);
  const yaw = A.yaw + dyaw * f;
  const [ox, oy] = leanPoint(0, 0, bank);
  const rx = -Math.cos(yaw), rz = Math.sin(yaw);
  const ds = Math.max(1e-6, B.sigma - A.sigma);
  return {
    x: L(A.x, B.x) + rx * ox,
    y: L(A.y, B.y) + oy,
    z: L(A.z, B.z) + rz * ox,
    yaw,
    pitch: -Math.atan((B.y - A.y) / ds),
    roll: bank,
    s: L(A.s, B.s),
    v: L(A.v, B.v),
  };
}

/**
 * Every convoy car whose place is in [sMin, sMax] at time t, as poses. A pure
 * function of the clock: a convoy's lead is at side * V * t plus its schedule
 * place, the cars behind it are docked GAP apart. The rear slot is filled only
 * between a branch junction's join and the next one's split: the car comes down
 * the join into it, and leaves on the next split.
 */
export function convoyCars(road, t, sMin, sMax) {
  const out = [];
  if (!trackOn()) return out;
  const spans = lowSpans(sMin - 50, sMax + 50);
  const D = LANE_C;
  const main = (s, side, car, id) => {
    if (s < sMin || s > sMax) return;
    if (zoneChunk(s)) return; // (F-30: the track stops for a split zone, and so do its convoys)
    const p = road.sample(s, {});
    const lat = side * D;
    const slope = side * (underFrom(spans, s + 0.5) - underFrom(spans, s - 0.5));
    out.push({
      id,
      variant: car.variant,
      color: car.color,
      side,
      s,
      lat,
      x: p.x + p.nx * lat,
      y: underFrom(spans, s) + fut().deckT,
      z: p.z + p.nz * lat,
      yaw: p.h + (side > 0 ? 0 : Math.PI),
      pitch: -Math.atan(slope),
      roll: 0,
      v: V150,
      branch: null,
    });
  };
  const branchCar = (pose, side, car, id, kind) => {
    if (!pose || pose.s < sMin - 300 || pose.s > sMax + 300) return;
    out.push({ id, variant: car.variant, color: car.color, side, lat: null, ...pose, branch: kind });
  };
  for (const side of [1, -1]) {
    const { list, cycle } = sched(side);
    const base = side * V150 * t;
    for (const e of list) {
      const span = e.off[e.n] + 400;
      const kLo = Math.floor((sMin - span - base - e.c) / cycle);
      const kHi = Math.ceil((sMax + span - base - e.c) / cycle);
      for (let k = kLo; k <= kHi; k++) {
        const lead = base + e.c + k * cycle;
        for (let q = 0; q < e.n; q++) main(lead - side * e.off[q], side, e.cars[q], `${side}:${e.i}:${k}:${q}`);
        // the rear slot
        const x = lead - side * e.off[e.n];
        if (x < sMin - 1500 || x > sMax + 1500) continue;
        const car = e.cars[e.n];
        const id = `${side}:${e.i}:${k}:${e.n}`;
        const J1 = branchJunctionBefore(x, side);
        if (!J1) continue;
        // a car that came down the previous join leaves on J1's split
        const J0 = branchJunctionBefore(J1.sSplit - side * 1, side);
        if (J0 && tailOf(e, k, J0, side)) {
          const tau = (side * (x - J1.sSplit)) / V150;
          const br = branchOf(J1, 'split', road);
          if (tau <= br.duration) branchCar(onBranch(br, tau), side, car, `${id}:s${J1.j.b}`, 'split');
        }
        // and one that comes down J1's join, docks and rides on to the next split
        if (tailOf(e, k, J1, side)) {
          const d = side * (x - J1.sMerge);
          if (d >= 0) main(x, side, car, `${id}:d${J1.j.b}`);
          else {
            const br = branchOf(J1, 'join', road);
            branchCar(onBranch(br, br.duration - (-d) / V150), side, car, `${id}:d${J1.j.b}`, 'join');
          }
        }
      }
    }
  }
  return out;
}

/**
 * Draws the convoys into the traffic's own instanced batches (F-54), so a
 * convoy car costs no draw call of its own. Night lamps go through the
 * TrafficView glow, as for every other car.
 */
export class Convoys {
  constructor(road) {
    this.road = road;
    this.world = 'now';
    this.shows = null; // F-48: (s) => can it be seen from here (tunnelView.js)
    this.vis = new Map(); // variant -> a pose-only visual, written once per car
    this.st = { night: false, brake: false, indL: false, indR: false, head: true, lights: 'std' };
  }

  /** Your own world, at home: the convoys ride wherever the place's world is the promised one. */
  setWorld(w) {
    this.world = w;
  }

  visFor(view, variant) {
    if (!this.vis.has(variant)) {
      const dummy = { variant };
      const vis = view.inst.add(dummy, { color: 0xffffff, low: false, tint: false, lights: 'std' }, () => 0.5);
      view.inst.wear(vis, true); // (the guideway is the promised world's, and so are its cars)
      this.vis.set(variant, vis);
    }
    return this.vis.get(variant);
  }

  /** Called by TrafficView.update between its batch begin and end. */
  draw(view, t, sPlayer, night, cam, poseFn, glowFn, mirrorFn) {
    if (!view.inst || (this.world !== 'promised' && !hasTunnels())) return;
    const cars = convoyCars(this.road, t, sPlayer - 600, sPlayer + 1600).filter((c) => worldAt(c.s, this.world) === 'promised' && (!this.shows || this.shows(c.s)));
    this.drawn = cars.length; // for a check or a profile
    this.st.night = night;
    for (const c of cars) {
      const vis = this.visFor(view, c.variant);
      vis.colors.paint.setHex(c.color);
      poseFn(vis, c.x, c.z, c.yaw, c.pitch, c.roll, c.y);
      vis.wheels.roll.set(((c.side * c.s) % 4096 + 4096) % 4096, 0, V150 / 60); // (one visual for every car: its own place says how far it rolled)
      view.inst.write(vis, night, false, false, false, mirrorFn(c.s - sPlayer));
      if (Math.abs(c.s - sPlayer) < 1500) glowFn(view.glow, vis.front, vis.emFront, cam, this.st, 1, c.y);
    }
  }
}
