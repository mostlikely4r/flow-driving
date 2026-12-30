// F-68: the land beside the motorway, without any rendering: where the road runs
// through a green corridor and where the polder is open, how high the ground is,
// and where the field ditches lie. The scenery draws it and the player's car
// drives on it, both from `landH`, so what you see is what you drive on.
//
// Everything follows from the seed, s and the road's hash salt. d is metres past
// the asphalt's edge; sg is the side (+1 yours, −1 the other carriageway's).
import { CONFIG } from './config.js';
import { hash01, clamp, smooth01 } from './util.js';
import { pavementEdge, vergeY, nLanes } from './layout.js';
import { junction, junctionAtEstateBlock, overpassS, inSplitZone } from './junctions.js';
import { TUNNEL, hasTunnels, dykeRow } from './tunnel.js';

export const TAPER = 200; // a bank grows out of the field over this
export const FIELD_Y = vergeY(1e9); // the flat polder beside the road (−0.27)
export const FAR_Y = -1.7; // the far plane under everything
export const LAND_OUT = 330; // from here on the ground is the far plane
const DROP = [300, LAND_OUT]; // the field sinks to the far plane here
const FOOT = 17, CREST = 33, BACK = 90; // the bank: foot, crest, back at field level
const VERGE_OUT = 16; // to here the verge is the old one, untouched

const seedKey = (salt) => ((CONFIG.seed | 0) * 31 + salt * 977) | 0;
const h = (n, k, salt = 0) => hash01((Math.imul(n | 0, 7919) + seedKey(salt)) | 0, 500 + k);

/** Smooth 1-D noise in [0, 1], one value per `len` metres. */
export function noise1(s, len, k, salt = 0) {
  const x = s / len, i = Math.floor(x);
  const a = h(i, k, salt), b = h(i + 1, k, salt);
  return a + (b - a) * smooth01(x - i);
}

// ---------------------------------------------------------------- distribution centres
// (F-40, moved here from scenery.js so the land can keep off them.) Every 5 km
// block may hold one estate of 1-3 boxes on one side, all on one building line.
export const ESTATE_BLOCK = 5000;
const ESTATE_SHARE = 0.8;
const estates = new Map();
export function estateOf(b) {
  const E = pavementEdge();
  const key = `${b}:${E}${hasTunnels() ? ':t' : ''}`;
  if (estates.has(key)) return estates.get(key);
  let est = null;
  if (hash01(b, 41) < ESTATE_SHARE) {
    // an estate at a junction sits on the on-ramp side, behind the ramp road,
    // and gets a service road back to the crossing road (F-20 slice 2, F-40)
    const j = junctionAtEstateBlock(b);
    const sg = j ? 1 : hash01(b, 42) < 0.65 ? 1 : -1; // mostly on your own side of the road
    const d0 = j ? E + 150 + hash01(b, 43) * 50 : E + 100 + hash01(b, 43) * 60; // near (dock) face
    const dRoom = Math.min(140, E + 275 - d0); // keep the box on the fields
    const n = 1 + Math.floor(hash01(b, 44) * 3);
    const boxes = [];
    let s = j ? j.rampTop + 150 + hash01(b, 45) * 250 : b * ESTATE_BLOCK + 600 + hash01(b, 45) * 2600;
    const sA = s - 55; // car park before the first box
    for (let i = 0; i < n; i++) {
      const L = 150 + hash01(b, 50 + i) * 200;
      const D = Math.min(L, 70 + hash01(b, 60 + i) * (dRoom - 70));
      const H = 12 + hash01(b, 70 + i) * 3;
      const look = Math.floor(hash01(b, 80 + i) * 1e6);
      boxes.push({ i, sC: s + L / 2, L, D, H, look });
      s += L + 45;
    }
    est = { b, sg, d0, sA, sB: s - 45 + 15, dMax: d0 + Math.max(...boxes.map((x) => x.D)), boxes, j };
    // F-48: none on the way to the tunnels, in the far land or behind the dykes
    if (hasTunnels() && est.sB > TUNNEL.clearA + 300 && est.sA < TUNNEL.clearB) est = null;
  }
  estates.set(key, est);
  if (estates.size > 256) estates.delete(estates.keys().next().value);
  return est;
}

/** Is there a distribution centre beside junction j's on-ramp? The estate itself says so (none in the tunnel's clear stretch). */
export function junctionHasEstate(j) {
  const est = estateOf(Math.floor(j.sBridge / ESTATE_BLOCK));
  return !!est && !!est.j && est.j.b === j.b;
}

/** Estates whose grounds reach into [sa, sb]. */
export function estatesNear(sa, sb) {
  const out = [];
  for (let b = Math.floor(sa / ESTATE_BLOCK); b <= Math.floor(sb / ESTATE_BLOCK); b++) {
    const e = estateOf(b);
    if (e && e.sB > sa && e.sA < sb) out.push(e);
  }
  return out;
}

// ---------------------------------------------------------------- open and enclosed
const blockM = () => ((CONFIG.junctionEveryKm[0] + CONFIG.junctionEveryKm[1]) / 2) * 1000;
/** A junction's works, either side of its bridge: ramps, strips, countdown markers. */
export const junctionHalf = () => Math.max(520 + 330, 15 + CONFIG.rampRoadM + CONFIG.rampStripM + 115);
const MIN_RUN = 1200, MAX_RUN = 3200; // with both tapers in

/**
 * What is planned between junction b − 1 and junction b, from the seed alone: the free
 * land [a, z], the enclosed stretch's [from, to] or null, and `only`, the one side it is
 * on (0: both). It knows nothing of estates and split zones, which `gapOf` takes off it.
 */
function planOf(b, salt) {
  const half = junctionHalf();
  const a = junction(b - 1).sBridge + half, z = junction(b).sBridge - half;
  const len = z - a;
  if (len < MIN_RUN) return { a, z, run: null, only: 0 };
  let want = clamp(len * (0.74 + 0.26 * h(b, 1, salt)), MIN_RUN, Math.min(len, MAX_RUN));
  let from = a + (len - want) * h(b, 2, salt);
  // (block 0's junction is at 2,500: free play starts in the open and drives
  // into its first corridor within the first minute)
  if (b === 0 && z > 1500) {
    from = 260 + 90 * h(b, 2, salt);
    want = z - from;
  }
  const r = h(b, 3, salt); // a third of them on one side only (an estate makes some more)
  return { a, z, run: [from, from + want], only: r < 0.17 ? 1 : r < 0.34 ? -1 : 0 };
}

// F-49: beside a railway the land lies open (rail.js sets this in the browser; the sim's
// tools have none): (a, z, sg, salt) -> [[from, to], ...] in route metres.
let clearTest = null;
export function setLandClear(fn) {
  clearTest = fn || null;
}

const gaps = new Map();
/**
 * The land between junction b − 1 and junction b: { a, z, run: {1, -1}, dyke: {1, -1} }.
 * `run[sg]` is the enclosed stretch on that side, [from, to] with its tapers
 * inside, or null; `dyke[sg]` a low dyke far out in an open side, or null.
 */
function gapOf(b, salt) {
  const { a, z, run, only } = planOf(b, salt);
  const cuts = { 1: clearTest ? clearTest(a, z, 1, salt) : [], [-1]: clearTest ? clearTest(a, z, -1, salt) : [] };
  const key = `${b}:${salt}:${CONFIG.seed}:${a}:${z}:${nLanes()}:${cuts[1].concat(cuts[-1])}`;
  if (gaps.has(key)) return gaps.get(key);
  const g = { a, z, run: { 1: null, [-1]: null }, dyke: { 1: null, [-1]: null } };
  // the free part on each side: an estate takes its own side
  const free = (sg) => {
    let parts = [[a, z]];
    const taken = estatesNear(a - 400, z + 400).filter((e) => e.sg === sg).map((e) => [e.sA - 30, e.sB + 30]);
    for (const [ea, ez] of taken.concat(cuts[sg])) {
      parts = parts.flatMap(([x, y]) => (ez <= x || ea >= y ? [[x, y]] : [[x, ea], [ez, y]])).filter(([x, y]) => y > x);
    }
    return parts.sort((p, q) => q[1] - q[0] - (p[1] - p[0]))[0] || [a, a];
  };
  if (run) {
    for (const sg of [1, -1]) {
      if (only && sg !== only) continue;
      const [fa, fz] = free(sg);
      const x = Math.max(run[0], fa), y = Math.min(run[1], fz);
      if (y - x >= MIN_RUN) g.run[sg] = [x, y];
    }
  }
  for (const sg of [1, -1]) {
    if (g.run[sg] || !(h(b, sg > 0 ? 4 : 5, salt) < 0.6)) continue;
    const [fa, fz] = free(sg);
    if (fz - fa > 700) g.dyke[sg] = [fa, fz];
  }
  gaps.set(key, g);
  if (gaps.size > 256) gaps.delete(gaps.keys().next().value);
  return g;
}

function gapAt(s, salt) {
  const b0 = Math.floor(s / blockM());
  for (let b = b0 + 2; b >= b0 - 1; b--) {
    const g = gapOf(b, salt);
    if (s >= g.a && s <= g.z) return g;
  }
  return null;
}

const window01 = (s, run) => smooth01((s - run[0]) / TAPER) * smooth01((run[1] - s) / TAPER);

/** 0..1: how enclosed one side is at s (0 open polder, 1 a full bank with its belt). */
export function enclosedAt(s, sg, salt = 0) {
  const g = gapAt(s, salt);
  const run = g && g.run[sg];
  if (!run || s <= run[0] || s >= run[1] || inSplitZone(run[0], run[1])) return 0;
  // a viaduct brings its own embankment: the bank gives way to it
  let t = window01(s, run);
  for (const K of [Math.floor(s / 1000) - 1, Math.floor(s / 1000), Math.floor(s / 1000) + 1]) {
    const o = overpassS(K);
    if (o != null) t *= smooth01((Math.abs(s - o) - 32) / 70);
  }
  return t;
}

/**
 * Is one side free of any planned bank all the way from sa to sb? From the plan alone,
 * so the answer never depends on what has been asked before, nor makes the route
 * place its splits earlier (landmarks.js builds a chain on it).
 */
export function openBetween(sa, sb, sg, salt = 0) {
  for (let b = Math.floor(sa / blockM()) - 1; b <= Math.floor(sb / blockM()) + 2; b++) {
    const { run, only } = planOf(b, salt);
    if (run && (!only || only === sg) && run[1] > sa && run[0] < sb) return false;
  }
  return true;
}

/** The stretch at s: 'open' or 'enclosed', and how far each side has closed (0–1). */
export function stretchAt(s, salt = 0) {
  const right = enclosedAt(s, 1, salt), left = enclosedAt(s, -1, salt);
  const t = Math.max(right, left);
  return { kind: t > 0.5 ? 'enclosed' : 'open', t, left, right };
}

// ---------------------------------------------------------------- the ground
/** Everything about one side's cross-section at s; hand it to `rowH` for heights. */
export function landRow(s, sg, salt = 0) {
  const enc = enclosedAt(s, sg, salt);
  const k = sg > 0 ? 0 : 20;
  const row = { enc, top: 0, crest: CREST, dyke: 0, dykeD: 200, river: salt ? null : dykeRow(s) };
  if (enc > 0) {
    // rolls along the road in two uneven waves
    row.top = 2.4 + 0.45 * noise1(s, 173, 10 + k, salt) + 0.3 * noise1(s, 61, 11 + k, salt);
    row.crest = CREST + 1.6 * (noise1(s, 131, 12 + k, salt) - 0.3);
  } else {
    const g = gapAt(s, salt);
    const d = g && g.dyke[sg];
    if (d && s > d[0] && s < d[1] && !inSplitZone(d[0], d[1])) {
      row.dyke = window01(s, d);
      row.dykeD = 160 + 75 * noise1(s, 900, 13 + k, salt);
    }
  }
  return row;
}

/** 0 → 1 with rounded ends and an even slope between (steepest 1.18). */
function rise(t) {
  const r = 0.15;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < r) return (t * t) / (2 * r * (1 - r));
  if (t > 1 - r) return 1 - ((1 - t) * (1 - t)) / (2 * r * (1 - r));
  return (t - r / 2) / (1 - r);
}

/** F-48: the land that rises beside the road to the river dyke, and the dyke itself across it. */
function riverH(r, d) {
  const up = rise((d - VERGE_OUT) / r.wide);
  const back = 1 - smooth01((d - 62) / 80); // the bank is a ridge; the dyke runs on for ever
  return FIELD_Y + Math.max(r.bank * back, r.face) * up;
}

/** Ground height d metres past the asphalt in this cross-section. */
export function rowH(row, d) {
  if (d <= VERGE_OUT) return vergeY(d);
  let y = FIELD_Y;
  if (row.enc > 0 && d < BACK) {
    const up = d < row.crest ? rise((d - FOOT) / (row.crest - FOOT)) : 1 - smooth01((d - row.crest) / (BACK - row.crest));
    y += row.enc * (row.top - FIELD_Y) * up;
  } else if (row.dyke > 0) {
    const t = Math.abs(d - row.dykeD) / 12;
    if (t < 1) y += row.dyke * 1.9 * (1 - smooth01(t));
  }
  if (d > DROP[0]) y += (FAR_Y - FIELD_Y) * smooth01((d - DROP[0]) / (DROP[1] - DROP[0]));
  if (row.river) y = Math.max(y, riverH(row.river, d)); // F-48: the way down to the tunnel
  return y;
}

/** Ground height d metres past the asphalt on side sg at s. */
export function landH(s, sg, d, salt = 0) {
  return d <= VERGE_OUT ? vergeY(d) : rowH(landRow(s, sg, salt), d);
}

/** Ground height at (s, lat), measured from the road you are on (n lanes). */
export function landY(s, lat, salt = 0, n = nLanes()) {
  return landH(s, lat < 0 ? -1 : 1, Math.abs(lat) - pavementEdge(n), salt);
}

// ---------------------------------------------------------------- the open polder's parcels
/** Field ditch k, square to the road, on a multiple of 5 m; they lie 60–120 m apart. */
export const ditchS = (k, sg, salt = 0) => Math.round((k * 90 + (h(k, sg > 0 ? 30 : 31, salt) - 0.5) * 30) / 5) * 5;
/** The parcel at s: between ditch k and ditch k + 1. */
export function parcelAt(s, sg, salt = 0) {
  let k = Math.floor(s / 90) - 1;
  while (ditchS(k + 1, sg, salt) <= s) k++;
  return k;
}
/** 0..1, a parcel's or a ditch's own number for `use`. */
export const parcelHash = (k, sg, use, salt = 0) => h(k * 2 + (sg > 0 ? 1 : 0), 40 + use, salt);
