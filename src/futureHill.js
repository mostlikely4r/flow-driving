// F-48 nroad, build D: the hill you drive through, its walkway and its café. View only.
//
// Everything is built in the hill's own frame: x to the right of who drives in at the front (so x is
// metres from the road's middle), y up from the asphalt, z out of the front towards that driver; the
// back is the same turned half round. `bend` then lays it along the road, so the openings stay on the lanes.
//
// Two versions of the same plan: near, made in small steps so no frame feels it, and far (past FAR_M).
// Inside, nothing is lit by the sky: the light is painted in, as in the tunnel's tubes.
import * as THREE from 'three';
import { hash01, mulberry32, clamp, smooth01 } from './util.js';
import { HILL_RAIL, HILL_BODY, hillOf } from './futureRoad.js';
import { Pieces, bike, CONCRETE, GREENS, CLOTH, AWNING } from './tunnelScenery.js';
import { RED, CHARGE } from './futureScenery.js';

const FL = 3.3, COL = 6, SIDE = 10; // a floor, a home's width, homes either side of the middle
const DEEP = HILL_BODY.deep, STEP = 2.1; // half the hill's depth, and how far each floor steps back
const GATE = 3, GATE_Y = 2 * FL; // the homes either side that stand over the openings, and the height of the block under them
const CEIL = 5.2, IN = HILL_RAIL.inner - 0.12, OUT = HILL_RAIL.outer + 0.12; // the walls stand just behind the rails
const TOP = 45, TIP = 52.5; // the glass spine: its last floor, and its point
export const FAR_M = 500; // from here the simple version
const READY_M = 900; // ...and from here the other one is made
const GROUND = -0.37; // the field, under the asphalt
const WARM = [1.42, 1.32, 1.16]; // (the concrete's picture is a dark one, and a front is often in shade)
const Z = [0, 0], Z4 = [Z, Z, Z, Z];
const shade = (c, k) => c.map((v) => v * k);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Is a place too close for a tree or a farm of the land: `x`, `z` in the hill's frame, `r` its own size? */
export const hillTakes = (x, z, r = 3) => (Math.abs(x) < 70 + r && Math.abs(z) < DEEP + 12 + r) || (x > 14 - r && x < 64 + r && z > 0 && z < 128 + r) || (x > -46 - r && x < -14 + r && z > 84 - r && z < 136 + r);

/** Which way its front looks: towards who comes from the motorway, or by chance. +1: towards who drives with s. */
export const hillFace = (edge) => (edge.root ? (edge.root.end ? -1 : 1) : hash01(edge.seed, 612) < 0.5 ? 1 : -1);

/** The hill's extra materials, in the scenery's table. Both are kinds of shader the tunnel has already. */
export function futureHillMaterials(M) {
  M.hillLit = M.tubePlain.clone(); // rooms with a lamp on, by their vertex colour
  M.hillPane = new THREE.MeshStandardMaterial({ color: 0xd4e8ef, transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.35, envMapIntensity: 1.2, side: THREE.DoubleSide, depthWrite: false });
}
/** Lit rooms: calm by day, clear at dusk. */
export const futureHillNight = (M, mode) => M.hillLit && M.hillLit.color.setScalar({ day: 0.75, grey: 0.8, dusk: 1.5, night: 1.3 }[mode] ?? 1);

// ------------------------------------------------------------------ the plan
/** Who lives where: the same for the near and the far version. A side's homes are counted from its own left. */
function planOf(seed) {
  const r = mulberry32(seed), sides = [];
  const floors = [];
  for (let i = -SIDE; i < SIDE; i++) {
    const m = Math.abs(i + 0.5);
    floors.push(m < 1 ? 13 : clamp(Math.round(13.2 * (1 - (m / (SIDE + 0.8)) ** 1.8) + (r() - 0.5) * 1.8), 2, 13));
  }
  for (const side of [1, -1]) {
    const cols = [];
    for (let i = -SIDE; i < SIDE;) { // (one to three that step out and back together)
      const n = 1 + Math.floor(r() * 3), dz = (r() - 0.5) * 2.6, c = CONCRETE[Math.floor(r() * CONCRETE.length)];
      for (let k = 0; k < n && i < SIDE; k++, i++) {
        const gate = i >= -GATE && i < GATE, x = Math.abs((i + 0.5) * COL);
        cols.push({ i, gate, spine: i === -1 || i === 0, n: floors[(side > 0 ? i : -1 - i) + SIDE], base: DEEP - 8 * (x / 60) ** 2 + (gate ? 0 : dz - 1.3), c: mix(c, [0.8, 0.74, 0.63], 0.45).map((v, k) => v * WARM[k]), seed: Math.floor(r() * 1e9) });
      }
    }
    sides.push({ side, cols });
  }
  return { sides, seed };
}
/** The front of floor f of a home (its terrace is the roof of the one below). */
const zAt = (q, f) => Math.max(4.5, q.base - STEP * Math.max(0, f - (q.gate ? 1 : 0)));
const firstFloor = (q) => (q.gate ? 2 : 0);
/** One floor of a home, in numbers both versions share. */
function homeAt(q, f) {
  const r = mulberry32((q.seed + f * 7919) >>> 0);
  return { r, tone: 0.86 + 0.24 * r(), lit: r() < 0.2, glass: 0.05 + 0.07 * r(), green: r(), tree: f > 2 && r() < 0.13 };
}

// ------------------------------------------------------------------ a side's own frame
/** The pieces of one side: the back's are the front's turned half round. */
class Side {
  constructor(P, side) {
    this.P = P;
    this.k = side;
  }
  box(name, x0, x1, y0, y1, z0, z1, c, skip = '') {
    if (this.k > 0) this.P.box(name, x0, x1, y0, y1, z0, z1, c, skip);
    else this.P.box(name, -x1, -x0, y0, y1, -z1, -z0, c, skip.replace(/[fblr]/g, (m) => ({ f: 'b', b: 'f', l: 'r', r: 'l' })[m]));
  }
  quad(name, a, b, c, d, col, uv = Z4) {
    const t = (p) => (this.k > 0 ? p : [-p[0], p[1], -p[2]]);
    this.P.of(name).quad(t(a), t(b), t(c), t(d), ...uv, col);
  }
  blob(x, y, z, rx, ry, rz, c, r, fine) {
    this.P.blob(this.k * x, y, this.k * z, rx, ry, rz, c, r, fine);
  }
  bike(x, y, z, c) {
    bike(this.P, this.k * x, y, this.k * z, c);
  }
  person(x, y, z, turn, r, sits) {
    person(this.P, this.k * x, y, this.k * z, turn + (this.k > 0 ? 0 : Math.PI), r, sits);
  }
}
/** The far version is all of one material but for its glass and the way through. */
class FarPieces extends Pieces {
  of(name, colors) {
    return super.of(name === 'hillPlain' ? 'hillWall' : name, colors);
  }
}
const uvOf = (w, h) => [[0, 0], [w / 4, 0], [w / 4, h / 4], [0, h / 4]];

// ------------------------------------------------------------------ people
const SKIN = [[0.42, 0.25, 0.17], [0.3, 0.17, 0.1], [0.5, 0.33, 0.24], [0.17, 0.095, 0.06]];
const HAIR = [[0.05, 0.035, 0.025], [0.14, 0.08, 0.04], [0.3, 0.22, 0.12], [0.33, 0.32, 0.31]];
const LEGS = [[0.06, 0.075, 0.12], [0.1, 0.09, 0.08], [0.2, 0.17, 0.13], [0.05, 0.05, 0.055]];
/** A limb or a body: a tapering prism from a to b. */
const limb = (b, m, from, to, r0, r1, c, n = 5, flat = 1) => {
  const A = new THREE.Vector3(...from), d = new THREE.Vector3(...to).sub(A), len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  const g = new THREE.CylinderGeometry(r1, r0, len, n, 1, n < 7).translate(0, len / 2, 0).scale(1, 1, flat);
  b.addGeo(g, m.clone().multiply(new THREE.Matrix4().compose(A, q, new THREE.Vector3(1, 1, 1))), c);
};
const torso = (b, m, c) => {
  limb(b, m, [0, 0.84, 0], [0, 1.44, 0], 0.17, 0.2, c, 7, 0.62);
  for (const s of [1, -1]) limb(b, m, [s * 0.22, 1.4, 0], [s * 0.26, 0.86, 0.06], 0.055, 0.04, shade(c, 0.85), 4);
};
const head = (b, m, skin, hair, fine = 0) => {
  limb(b, m, [0, 1.42, 0], [0, 1.55, 0], 0.055, 0.055, skin, 5);
  b.addGeo(new THREE.IcosahedronGeometry(0.12, fine).scale(0.9, 1.15, 1), m.clone().multiply(new THREE.Matrix4().setPosition(0, 1.64, 0)), skin);
  b.addGeo(new THREE.IcosahedronGeometry(0.132, fine).scale(0.95, 1, 1), m.clone().multiply(new THREE.Matrix4().setPosition(0, 1.69, -0.025)), hair);
};
/** Someone who stands there (or sits, 0.45 m up), about 140 triangles. */
export function person(P, x, y, z, turn, r, sits = false) {
  const b = P.of('hillPlain'), pick = (l) => l[Math.floor(r() * l.length)], tall = 0.92 + 0.14 * r();
  const m = new THREE.Matrix4().makeRotationY(turn).scale(new THREE.Vector3(tall, tall, tall)).setPosition(x, y - (sits ? 0.4 : 0), z);
  const legs = pick(LEGS);
  for (const s of [1, -1]) {
    if (sits) {
      limb(b, m, [s * 0.1, 0.88, 0], [s * 0.12, 0.88, 0.42], 0.085, 0.07, legs);
      limb(b, m, [s * 0.12, 0.88, 0.42], [s * 0.12, 0.44, 0.44], 0.065, 0.05, legs);
    } else limb(b, m, [s * 0.09, 0.88, 0], [s * 0.12, 0, s * 0.05], 0.085, 0.05, legs);
  }
  torso(b, m, pick(CLOTH));
  head(b, m, pick(SKIN), pick(HAIR));
}

// ------------------------------------------------------------------ the homes
function homes(P, side, q, neighbour) {
  const S = new Side(P, side), x0 = q.i * COL, x1 = x0 + COL;
  const plant = (r, k = 1) => shade(GREENS[Math.floor(r() * GREENS.length)], k * (0.95 + 0.55 * r()));
  for (let f = firstFloor(q); f < q.n; f++) {
    const y = f * FL, z = zAt(q, f), { r, tone, lit, glass, tree } = homeAt(q, f), c = shade(q.c, tone);
    const pick = (l) => l[Math.floor(r() * l.length)];
    S.box('hillWall', x0, x1, y - (f ? 0 : 0.6), y + FL, 0, z, c, 'bd');
    if (q.spine) continue;
    // the front: a wide window with its bars, and in one of five a lamp on behind it
    const nx = x0 + 0.45, w = COL - 0.9, y0 = y + 0.3, y1 = y + 2.65;
    if (lit) {
      const warm = [0.95 + 0.25 * r(), 0.62 + 0.14 * r(), 0.3 + 0.1 * r()], split = nx + w * (0.25 + 0.5 * r());
      for (const [a, b, k] of [[nx, split, 0.75], [split, nx + w, 1]]) S.quad('hillLit', [a, y0, z + 0.05], [b, y0, z + 0.05], [b, y1, z + 0.05], [a, y1, z + 0.05], shade(warm, k * 0.8));
      const cw = 0.8 + r() * 1.1, cl = mix(pick(CLOTH), [0.8, 0.6, 0.36], 0.55); // (its curtain, with the light through it)
      for (const a of r() < 0.5 ? [nx] : [nx, nx + w - cw]) S.box('hillLit', a, a + cw, y0, y1, z + 0.06, z + 0.08, shade(cl, 0.62), 'budlr');
    } else {
      S.box('hillGlass', nx, nx + w, y0, y1, z, z + 0.05, [glass, glass * 1.25, glass * 1.45], 'bdlr');
      if (r() < 0.45) {
        const a = nx + r() * (w - 1.5);
        S.box('hillPlain', a, a + 1.4, y0, y1, z + 0.05, z + 0.07, shade(pick(CLOTH), 0.6), 'budlr');
      }
    }
    const bars = 2 + Math.floor(r() * 3);
    for (let k = 0; k <= bars; k++) S.box('hillPlain', nx + (w * k) / bars - 0.05, nx + (w * k) / bars + 0.05, y0 - 0.05, y1 + 0.05, z + 0.05, z + 0.13, [0.34, 0.25, 0.16], 'bud');
    // a wall between the homes, a slab over the window
    S.box('hillWall', x0 - 0.15, x0 + 0.15, y, y + FL + 0.65, z, z + 0.8 + r() * 0.8, shade(c, 0.92), 'b');
    S.box('hillWall', x0, x1, y + FL - 0.35, y + FL, z, z + 0.8, shade(c, 1.08), 'b');
    // the terrace: a planter along its edge, green over it and down
    const edge = f > firstFloor(q) || q.gate ? (f > firstFloor(q) ? zAt(q, f - 1) : DEEP) : null;
    if (edge != null) {
      S.box('hillWall', x0, x1, y, y + 0.75, edge - 0.6, edge + 0.12, shade(c, 1.02), 'd');
      for (let k = 0; k < 4; k++) if (r() < 0.82) {
        const s = 0.5 + r() * 0.5;
        S.blob(x0 + 0.8 + k * 1.5 + (r() - 0.5), y + 0.78 + s * 0.2, edge - 0.2, 1.05 * s + 0.3, 0.62 * s, 0.5 * s + 0.12, plant(r), r, f < 3 && r() < 0.5);
      }
      for (let k = 0; k < 2; k++) if (r() < 0.62) {
        const len = 0.45 + r() * 1.0;
        S.blob(x0 + 1 + r() * 4.4, y + 0.7 - len * 0.45, edge + 0.17, 0.6 + r() * 0.8, len, 0.2, plant(r, 0.95), r);
      }
      const use = r(), spot = x0 + 1.3 + r() * 3.4, mid = (z + edge) / 2;
      if (!tree && use < 0.2) { // washing
        const n = 4 + Math.floor(r() * 4);
        for (let k = 0; k < n; k++) {
          const a = x0 + 0.7 + (k * (COL - 1.4)) / n, h = 0.55 + r() * 0.65;
          S.box('hillPlain', a, a + 0.4 + r() * 0.35, y + 1.95 - h, y + 1.95, edge - 0.75, edge - 0.72, pick(CLOTH), 'udlr');
        }
        S.box('hillPlain', x0 + 0.4, x1 - 0.4, y + 1.94, y + 1.97, edge - 0.75, edge - 0.72, [0.3, 0.3, 0.3], 'lr');
      } else if (!tree && use < 0.3) S.bike(spot, y, mid, pick(CLOTH));
      else if (use < 0.42) S.person(spot, y, edge - 1, (r() - 0.5) * 1.6, r);
    }
    if (r() < 0.3) { // an awning
      const c2 = pick(AWNING), a = nx + 0.1, e = nx + w - 0.1 - (r() < 0.4 ? 1.9 : 0), o = 1.3 + r() * 0.4;
      for (let k = 0; k < 6; k++) {
        const u = a + ((e - a) * k) / 6, v = a + ((e - a) * (k + 1)) / 6, cc = k % 2 ? c2 : [0.78, 0.75, 0.68];
        S.quad('hillPlain', [u, y + 2.05, z + o], [v, y + 2.05, z + o], [v, y + 2.8, z + 0.1], [u, y + 2.8, z + 0.1], cc);
        S.quad('hillPlain', [u, y + 1.86, z + o], [v, y + 1.86, z + o], [v, y + 2.05, z + o], [u, y + 2.05, z + o], cc);
      }
    }
    // where its neighbour is lower: a small window in the side, and something that climbs
    for (const [s, n] of [[-1, neighbour(q.i - 1)], [1, neighbour(q.i + 1)]]) {
      if (f < n || z < 7) continue;
      const x = s < 0 ? x0 : x1, low = f === n;
      for (let zz = 1 + r() * 0.8; zz < z - 3; zz += 4.1) {
        if (r() < 0.15) continue;
        const wide = 1.9 + r() * 1.1, on = r() < 0.16;
        const [a, b] = [Math.min(x, x + s * 0.06), Math.max(x, x + s * 0.06)];
        S.box(on ? 'hillLit' : 'hillGlass', a, b, y + (low ? 0.3 : 0.95), y + 2.6, zz, zz + wide, on ? [0.8, 0.55, 0.3] : [0.07, 0.09, 0.105], (s > 0 ? 'l' : 'r') + 'fbud');
        if (low) continue;
        S.box('hillWall', Math.min(x, x + s * 0.55), Math.max(x, x + s * 0.55), y + 0.35, y + 0.85, zz - 0.3, zz + wide + 0.3, shade(c, 1.05), s > 0 ? 'l' : 'r');
        for (const k of [0.2, 0.8]) S.blob(x + s * 0.45, y + 0.85, zz + wide * k, 0.45, 0.4 + r() * 0.35, 0.95, plant(r), r);
      }
      if (low) for (let zz = 1.5; zz < Math.min(z, zAt(q, Math.max(0, f - 1))) - 1; zz += 2.6) if (r() < 0.75) S.blob(x + s * (COL - 0.4), y + 0.2, zz, 0.6, 0.5 + r() * 0.35, 1.3, plant(r), r);
    }
    if (f === q.n - 1) { // the roof: grass, bushes and a tree
      const yR = y + FL;
      S.box('hillPlain', x0, x1, yR, yR + 0.2, 0, z - 0.4, plant(r, 1.25), 'bd');
      S.box('hillWall', x0, x1, yR, yR + 0.7, z - 0.5, z + 0.1, shade(c, 1), 'd');
      for (let k = 0; k < 3; k++) S.blob(x0 + 1 + k * 2, yR + 0.8, z - 0.3, 1.1, 0.55, 0.55, plant(r), r);
    }
  }
}

/** The trees on its terraces and roofs, and round its foot and the water: [x, y, z, kind, scale]. */
function treesOf(plan) {
  const out = [], r = mulberry32(plan.seed + 41);
  for (const { side, cols } of plan.sides) {
    for (const q of cols) {
      if (q.spine) continue;
      const x = q.i * COL;
      for (let f = firstFloor(q) + 1; f < q.n; f++) if (homeAt(q, f).tree) out.push([side * (x + 1.3 + r() * 3.4), f * FL, side * ((zAt(q, f) + zAt(q, f - 1)) / 2), 'oak', 0.2 + r() * 0.13]);
      if (r() < 0.62) out.push([side * (x + 1.5 + r() * 3), q.n * FL + 0.1, side * Math.max(1, zAt(q, q.n - 1) - 2 - r() * 3), 'oak', 0.38 + r() * 0.3]);
    }
    for (const [x, z, k] of [[-65, 6, 0.95], [-71, 20, 0.8], [-63, 34, 0.6], [66, 12, 0.85], [72, 26, 0.7], [-40, 41, 0.55], [-27, 40, 0.5], [-52, 44, 0.7]]) out.push([side * (x + (r() - 0.5) * 3), GROUND, side * (z + (r() - 0.5) * 3), 'oak', k * (0.9 + 0.25 * r())]);
  }
  for (const [x, z] of [[-21, -38], [-30, -42], [-41, -43], [-52, -46]]) out.push([x, GROUND, z, 'oak', 0.45 + r() * 0.3]);
  for (const [x, z, kind, k] of [[63, 70, 'oak', 0.8], [64, 88, 'oak', 0.65], [60, 108, 'oak', 0.85], [49, 125, 'oak', 0.6], [60, 54, 'bush', 1.1], [28, 128, 'bush', 1], [20, 123, 'bush', 0.8], [16.6, 100, 'bush', 0.5], [63, 98, 'bush', 1.2]]) out.push([x, GROUND, z, kind, k]);
  return out;
}

/** The same homes from afar: a wall, a dark band of glass, a line of green. */
function homesFar(P, side, q, neighbour) {
  const S = new Side(P, side), x0 = q.i * COL, x1 = x0 + COL;
  for (let f = firstFloor(q); f < q.n; f++) {
    const y = f * FL, z = zAt(q, f), { tone, lit, glass, green } = homeAt(q, f), c = shade(q.c, tone);
    const skip = 'bd' + (f < neighbour(q.i - 1) ? 'l' : '') + (f < neighbour(q.i + 1) ? 'r' : '') + (f < q.n - 1 ? 'u' : '');
    S.box('hillWall', x0, x1, y - (f ? 0 : 0.6), y + FL, 0, z, c, skip);
    if (q.spine) continue;
    S.quad('hillGlass', [x0 + 0.45, y + 0.9, z + 0.25], [x1 - 0.45, y + 0.9, z + 0.25], [x1 - 0.45, y + 2.65, z + 0.25], [x0 + 0.45, y + 2.65, z + 0.25], lit ? [0.62, 0.42, 0.2] : [glass * 1.1, glass * 1.25, glass * 1.3]);
    const edge = f > firstFloor(q) ? zAt(q, f - 1) : q.gate ? DEEP : null, g = mix(shade(GREENS[Math.floor(green * GREENS.length)], 2), c, 0.12);
    if (edge != null) {
      S.quad('hillWall', [x0, y - 0.25, edge + 0.3], [x1, y - 0.25, edge + 0.3], [x1, y + 1.15, edge + 0.1], [x0, y + 1.15, edge + 0.1], g);
      S.quad('hillWall', [x0, y + 1.15, edge + 0.1], [x1, y + 1.15, edge + 0.1], [x1, y + 0.1, z], [x0, y + 0.1, z], g);
    }
    if (f === q.n - 1) S.quad('hillWall', [x0, y + FL - 0.3, z + 0.3], [x1, y + FL - 0.3, z + 0.3], [x1, y + FL + 1.1, z], [x0, y + FL + 1.1, z], g);
  }
}

// ------------------------------------------------------------------ the glass spine
const spineW = (y) => 5 - (2.4 * y) / TOP;
const spineZ = (y) => (y <= GATE_Y ? DEEP + 1.2 : DEEP + 1.2 - ((y - GATE_Y) * (DEEP - 7.5)) / (TOP - GATE_Y));
function spine(P, near, seed) {
  const r = mulberry32(seed + 5);
  const BAND = [0.8, 0.77, 0.7], pale = () => { const k = 0.8 + 0.5 * r(); return [0.34 * k, 0.45 * k, 0.48 * k]; };
  const rows = near ? 27 : 9, across = near ? 4 : 1;
  for (const side of [1, -1]) {
    const S = new Side(P, side);
    for (let i = 0; i < rows; i++) {
      const a = (TOP * i) / rows - (i ? 0 : 0.6), b = (TOP * (i + 1)) / rows;
      const at = (y, t) => [t * spineW(Math.max(0, y)), y, spineZ(y)];
      for (let k = 0; k < across; k++) {
        const t0 = (2 * k) / across - 1, t1 = (2 * (k + 1)) / across - 1;
        S.quad('hillGlass', at(a, t0), at(a, t1), at(b, t1), at(b, t0), near && r() < 0.1 ? [0.55, 0.43, 0.26] : pale());
      }
      for (const t of [-1, 1]) { // its sides, back into the homes
        const p = at(a, t), q = at(b, t), back = Math.min(p[2], 4.5);
        S.quad('hillGlass', p, q, [q[0], q[1], b >= TOP - 3 ? 0 : q[2] - back], [p[0], p[1], b >= TOP - 3 ? 0 : p[2] - back], pale());
      }
      if (!near) continue;
      const w = spineW(b), z = spineZ(b);
      S.box('hillPlain', -w - 0.06, w + 0.06, b - 0.09, b + 0.09, z - 0.12, z + 0.1, BAND, 'b');
      for (let k = 0; k <= across; k++) { // the bars up it
        const t = (2 * k) / across - 1, d = 0.06, p = at(a, t), q = at(b, t);
        S.quad('hillPlain', [p[0] - d, p[1], p[2] + 0.06], [p[0] + d, p[1], p[2] + 0.06], [q[0] + d, q[1], q[2] + 0.06], [q[0] - d, q[1], q[2] + 0.06], BAND);
      }
    }
    // the point: a hipped roof of glass over both
    const w = spineW(TOP) + 0.7, z = spineZ(TOP) + 0.5, tip = 2.2;
    S.quad('hillGlass', [-w, TOP, z], [w, TOP, z], [0, TIP, tip], [0, TIP, tip], pale());
    S.quad('hillGlass', [w, TOP, z], [w, TOP, -z], [0, TIP, -tip], [0, TIP, tip], pale());
    S.box('hillPlain', -w - 0.1, w + 0.1, TOP - 0.2, TOP + 0.1, 0, z + 0.1, BAND, 'b');
    if (near) for (const s of [-1, 1]) S.quad('hillPlain', [s * w - 0.1, TOP, z + 0.04], [s * w + 0.1, TOP, z + 0.04], [0.08, TIP + 0.05, tip + 0.04], [-0.08, TIP + 0.05, tip + 0.04], BAND);
  }
}

// ------------------------------------------------------------------ the way through
export const LAMP_L = [8.35, 12.55], LAMP_EVERY = 6, LAMP_Y = CEIL - 0.05;
/** A lamp's z's: every 6 m from the middle, half a step off it. */
const lampZ = (k) => (k + 0.5) * LAMP_EVERY;
/** The painted light at a place inside, on a surface that looks (nl across, ny up): lamps, and the day at both ends. */
function lightIn(lat, y, z, nl, ny) {
  let p = 0.085;
  const k0 = Math.floor(z / LAMP_EVERY);
  for (let k = k0 - 2; k <= k0 + 2; k++) {
    if (Math.abs(lampZ(k)) > DEEP - 2) continue;
    for (const l of LAMP_L) {
      const dz = lampZ(k) - z, dl = l - lat, dy = LAMP_Y - y, r2 = dz * dz + dl * dl + dy * dy + 0.7, r = Math.sqrt(r2);
      p += (7 * Math.max(0.12, (dl * nl + dy * ny) / r) * (0.15 + 0.85 * Math.max(0, dy / r))) / r2 / 1.9;
    }
  }
  const d = (ny > 0.5 ? 0.6 : 0.3) * Math.exp(-Math.max(0, DEEP - Math.abs(z)) / 4.5);
  return [p * 1.04 + d * 0.95, p * 0.95 + d * 0.97, p * 0.8 + d];
}
const PALE = [0.5, 0.46, 0.39], STONE = [0.62, 0.58, 0.51], WHITE = [0.85, 0.85, 0.82];
// across one road, from the middle's wall to the outer one: [from, colour]
const ROAD = [[IN, PALE], [7.55, RED], [8.75, CHARGE], [9.05, RED], [10.25, PALE], [10.65, RED], [11.85, CHARGE], [12.15, RED], [13.35, PALE], [OUT, null]];
const NICHES = [[-22, -10], [8, 20]], NICHE = 1.75; // where the outer wall stands back for bicycles, and how far

function inside(P, near, seed) {
  const r = mulberry32(seed + 11), step = near ? 2 : 10, pick = (l) => l[Math.floor(r() * l.length)];
  // the wall's outline: up the middle's side, over, and down the outer side
  const prof = near ? [[IN, -0.05], [IN, 1.3], [IN, 2.7], [IN, 4.75], [IN + 0.45, CEIL], [8.35, CEIL], [OUT - 4.3, CEIL], [12.55, CEIL], [OUT - 0.45, CEIL], [OUT, 4.75], [OUT, 2.7], [OUT, 1.3], [OUT, -0.05]]
    : [[IN, -0.05], [IN, CEIL], [OUT, CEIL], [OUT, -0.05]];
  for (const side of [1, -1]) {
    const S = new Side(P, side);
    const q = (p, base, nl, ny) => {
      const b = P.of('tubePlain'), t = (v) => (side > 0 ? v : [-v[0], v[1], -v[2]]);
      const at = (i) => {
        b.p.push(...t(p[i]));
        b.n.push(0, 1, 0);
        b.u.push(0, 0);
        b.c.push(...lightIn(p[i][0], p[i][1], p[i][2], nl, ny).map((v, k) => v * base[k]));
      };
      for (const i of [0, 1, 2, 0, 2, 3]) at(i);
    };
    const flat = (l0, l1, z0, z1, y, base) => q([[l0, y, z0], [l1, y, z0], [l1, y, z1], [l0, y, z1]], base, 0, 1);
    const upright = (l, z0, z1, y0, y1, base, nl) => q([[l, y0, z0], [l, y0, z1], [l, y1, z1], [l, y1, z0]], base, nl, 0);
    for (let z = -DEEP; z < DEEP - 0.01; z += step) {
      for (let i = 0; i + 1 < ROAD.length; i++) flat(ROAD[i][0], ROAD[i + 1][0], z, z + step, 0, ROAD[i][1]);
      for (let i = 1; i < prof.length; i++) {
        const [l0, y0] = prof[i - 1], [l1, y1] = prof[i], L = Math.hypot(l1 - l0, y1 - y0);
        if (near && l0 === OUT && l1 === OUT && y0 <= 2.7 && NICHES.some(([a, b]) => z >= a - 0.01 && z + step <= b + 0.01)) continue;
        const band = near && y0 > 1.29 && y1 > 1.29 && y0 < 2.71 && y1 < 2.71; // a band of a warmer stone at eye height
        q([[l0, y0, z], [l1, y1, z], [l1, y1, z + step], [l0, y0, z + step]], band ? [0.66, 0.44, 0.27] : STONE, (y1 - y0) / L, -(l1 - l0) / L);
      }
      if (!near) continue;
      for (const [l, nl] of [[HILL_RAIL.inner - 0.01, 1], [HILL_RAIL.outer + 0.01, -1]]) upright(l, z, z + step, 0.45, 0.76, [0.62, 0.64, 0.66], nl);
      for (const l of [HILL_RAIL.inner - 0.06, HILL_RAIL.outer + 0.06]) S.box('tubePlain', l - 0.04, l + 0.04, 0, 0.8, z + 0.95, z + 1.05, [0.13, 0.13, 0.13], 'ud');
    }
    // the broken line, and the arrow to the zip in the left lane (as outside)
    for (let z = -DEEP + 1.5; z < DEEP - 3; z += 6) flat(10.39, 10.51, z, z + 3, 0.016, WHITE);
    if (near) {
      const a = 0.6, cs = Math.cos(a), sn = Math.sin(a), at = (u, v) => [8.9 + u * sn + v * cs, 0.022, -20 - (u * cs - v * sn)];
      q([at(-1.5, -0.09), at(-1.5, 0.09), at(0.5, 0.09), at(0.5, -0.09)], WHITE, 0, 1);
      q([at(0.4, -0.36), at(0.4, 0.36), at(1.8, 0.01), at(1.8, -0.01)], WHITE, 0, 1);
    }
    // the lamps themselves
    for (let k = -5; k < 5; k++) if (Math.abs(lampZ(k)) < DEEP - 2) for (const l of LAMP_L) {
      const z = lampZ(k), y = CEIL - 0.04;
      S.quad('tubePlain', [l - 0.16, y, z - 1], [l + 0.16, y, z - 1], [l + 0.16, y, z + 1], [l - 0.16, y, z + 1], [2.3, 2.1, 1.75]);
      if (near) S.box('tubePlain', l - 0.22, l + 0.22, y + 0.01, y + 0.03, z - 1.06, z + 1.06, [0.1, 0.1, 0.1], 'u');
    }
    if (!near) continue;
    // the wall stands back: bicycles behind the rail
    for (const [a, b] of NICHES) {
      const w = OUT + NICHE, H = 2.7;
      for (let z = a; z < b - 0.1; z += 2) {
        upright(w, z, z + 2, 0, H, [0.66, 0.44, 0.27], -1);
        flat(OUT, w, z, z + 2, 0, STONE);
        q([[OUT, H, z], [w, H, z], [w, H, z + 2], [OUT, H, z + 2]], STONE, 0, -1);
        S.quad('tubePlain', [w - 0.5, H - 0.02, z + 0.4], [w - 0.35, H - 0.02, z + 0.4], [w - 0.35, H - 0.02, z + 1.6], [w - 0.5, H - 0.02, z + 1.6], [1.8, 1.5, 1.05]);
      }
      for (const z of [a, b]) q([[OUT, 0, z], [w, 0, z], [w, H, z], [OUT, H, z]], STONE, 0, 0.3);
      for (let z = a + 1.6; z < b - 1.2; z += 2.1) if (r() < 0.8) S.bike(OUT + 0.95 + (r() - 0.5) * 0.3, 0, z, pick(CLOTH));
    }
    // side doors, a lamp over each; and the spine's hall behind glass
    const door = (l, z, nl, c) => {
      const x = l + nl * 0.03;
      upright(x, z - 0.62, z + 0.62, 0.05, 2.35, [0.2, 0.18, 0.16], nl);
      upright(x + nl * 0.02, z - 0.52, z + 0.52, 0.05, 2.25, c, nl);
      S.quad('tubePlain', [x + nl * 0.03, 1.35, z - 0.2], [x + nl * 0.03, 1.35, z + 0.2], [x + nl * 0.03, 2.0, z + 0.2], [x + nl * 0.03, 2.0, z - 0.2], [1.1, 0.8, 0.45]);
      S.quad('tubePlain', [x + nl * 0.02, 2.5, z - 0.35], [x + nl * 0.02, 2.5, z + 0.35], [x + nl * 0.02, 2.62, z + 0.35], [x + nl * 0.02, 2.62, z - 0.35], [2, 1.7, 1.2]);
    };
    for (const z of [-25, 0, 25]) door(OUT, z, -1, [0.75, 0.36, 0.14]);
    for (const z of [-19, 19]) door(IN, z, 1, [0.2, 0.38, 0.32]);
    for (let z = -8; z < 8; z += 2) {
      const k = 0.8 + 0.3 * r();
      S.quad('tubePlain', [IN + 0.02, 0.5, z + 0.06], [IN + 0.02, 0.5, z + 1.94], [IN + 0.02, 3.1, z + 1.94], [IN + 0.02, 3.1, z + 0.06], [0.95 * k, 0.7 * k, 0.42 * k]);
      if (r() < 0.45) { // someone in there, against the light
        const m = z + 0.5 + r(), h = 0.94 + 0.12 * r(), D = shade([0.24, 0.17, 0.12], 0.6 + 0.8 * r()), x = IN + 0.04, turn = 0.65 + 0.35 * r();
        const part = (dz, w0, w1, y0, y1) => S.quad('tubePlain', [x, 0.5 + y0 * h, m + dz - w0 * turn], [x, 0.5 + y0 * h, m + dz + w0 * turn], [x, 0.5 + y1 * h, m + dz * 0.6 + w1 * turn], [x, 0.5 + y1 * h, m + dz * 0.6 - w1 * turn], D);
        for (const k of [-1, 1]) part(k * 0.09, 0.05, 0.085, 0, 0.86);
        for (const v of [[0.17, 0.15, 0.8, 1.1], [0.15, 0.22, 1.1, 1.38], [0.22, 0.07, 1.38, 1.46], [0.05, 0.05, 1.44, 1.52], [0.07, 0.11, 1.5, 1.58], [0.11, 0.1, 1.58, 1.7], [0.1, 0.045, 1.7, 1.77]]) part(0, ...v);
        for (const k of [-1, 1]) part(k * 0.25, 0.04, 0.05, 0.8, 1.38);
      }
    }
  }
}

/** The block the openings are in, under the homes: its fronts, its roof, and what hangs over the edge. */
function gate(P, near, seed) {
  const r = mulberry32(seed + 3), H = GATE * COL, C = [0.8 * WARM[0], 0.75 * WARM[1], 0.65 * WARM[2]];
  for (const side of [1, -1]) {
    const S = new Side(P, side);
    const top = GATE_Y, z = DEEP;
    // (one opening on either side of the spine, their upper corners cut off)
    for (const s of [1, -1]) {
      const p = (l, y) => [s * l, y, z], wall = (...v) => S.quad('hillWall', ...v, C, uvOf(8, 6));
      wall(p(0, -0.6), p(IN, -0.6), p(IN, top), p(0, top));
      wall(p(OUT, -0.6), p(H + 0.1, -0.6), p(H + 0.1, top), p(OUT, top));
      wall(p(IN, CEIL), p(OUT, CEIL), p(OUT, top), p(IN, top));
      wall(p(IN, 4.75), p(IN + 0.45, CEIL), p(IN + 0.45, CEIL), p(IN, CEIL));
      wall(p(OUT, 4.75), p(OUT, CEIL), p(OUT, CEIL), p(OUT - 0.45, CEIL));
      S.quad('hillWall', [s * (H + 0.1), -0.6, 0], [s * (H + 0.1), -0.6, z], [s * (H + 0.1), top + 0.7, z], [s * (H + 0.1), top + 0.7, 0], shade(C, 0.95), uvOf(z, 7));
      if (near) S.box('hillWall', Math.min(s * (IN - 0.5), s * (OUT + 0.5)), Math.max(s * (IN - 0.5), s * (OUT + 0.5)), CEIL + 0.12, CEIL + 0.5, z, z + 0.35, shade(C, 1.08), 'b'); // the beam over the opening
    }
    S.quad('hillWall', [-H, top + 0.02, 0], [H, top + 0.02, 0], [H, top + 0.02, z], [-H, top + 0.02, z], shade(C, 0.9), uvOf(36, 30));
    for (const s of [1, -1]) S.box('hillWall', s > 0 ? 4.9 : -H - 0.1, s > 0 ? H + 0.1 : -4.9, top, top + 0.8, z - 0.4, z + 0.3, shade(C, 1.05), 'd');
    if (!near) continue;
    for (let x = -H + 0.8; x < H - 0.5; x += 1.15) {
      if (Math.abs(x) < 5.6 || r() < 0.12) continue;
      const len = 0.35 + r() * 0.75; // (short enough to keep off the opening)
      S.blob(x + r() * 0.5, top + 0.78 - len * 0.3, z + 0.32, 0.75 + r() * 0.5, len, 0.32, shade(GREENS[Math.floor(r() * GREENS.length)], 1 + 0.6 * r()), r, true);
    }
  }
}

/** The barrier at the right of a way in. It stands open, always. */
function barrier(P, side) {
  const S = new Side(P, side), z = DEEP + 3;
  S.box('hillPlain', 14.85, 15.45, -0.4, 1.25, z - 0.3, z + 0.3, [0.62, 0.1, 0.05]);
  S.box('hillPlain', 14.8, 15.5, 1.25, 1.33, z - 0.35, z + 0.35, [0.85, 0.83, 0.78]);
  const a = [15.2, 1.0], b = [18.4, 8.6], n = 9, dx = (b[0] - a[0]) / n, dy = (b[1] - a[1]) / n, L = Math.hypot(dx, dy), ux = (-dy / L) * 0.09, uy = (dx / L) * 0.09;
  for (let i = 0; i < n; i++) {
    const x0 = a[0] + dx * i, y0 = a[1] + dy * i, x1 = x0 + dx, y1 = y0 + dy, c = i % 2 ? [0.62, 0.1, 0.05] : [0.88, 0.87, 0.84];
    for (const d of [0.05, -0.05]) S.quad('hillPlain', [x0 - ux, y0 - uy, z + d], [x0 + ux, y0 + uy, z + d], [x1 + ux, y1 + uy, z + d], [x1 - ux, y1 - uy, z + d], c);
    for (const d of [1, -1]) S.quad('hillPlain', [x0 + d * ux, y0 + d * uy, z - 0.05], [x0 + d * ux, y0 + d * uy, z + 0.05], [x1 + d * ux, y1 + d * uy, z + 0.05], [x1 + d * ux, y1 + d * uy, z - 0.05], shade(c, 0.9));
  }
}

// ------------------------------------------------------------------ the walkway
const WALK = new THREE.CatmullRomCurve3([[0, 27], [0, 44], [-0.4, 60], [-2.2, 75], [-9.5, 90], [-18.4, 103], [-28.5, 113], [-38, 119]].map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
const WALK_L = WALK.getLength(), WALK_W = 1.6;
/** A point of the walkway, `d` m from the spine: its middle, its floor, and across it. */
function walkAt(d) {
  const u = clamp(d / WALK_L, 0, 1), p = WALK.getPointAt(u), t = WALK.getTangentAt(u);
  return { x: p.x, z: p.z, y: 7.0 - 1.05 * u, nx: t.z, nz: -t.x, turn: Math.atan2(t.x, t.z) }; // (its underside is 0.45 lower: 5.5 m clear all the way)
}
function walkway(P, near, seed) {
  const r = mulberry32(seed + 17), n = near ? 32 : 9, S = [0.78, 0.73, 0.63], FRAME = [0.72, 0.72, 0.68];
  const quad = (name, a, b, c, d, col) => P.of(name).quad(a, b, c, d, ...Z4, col);
  let A = null;
  for (let i = 0; i <= n; i++) {
    const w = walkAt((WALK_L * i) / n), p = (l, y) => [w.x + w.nx * l, w.y + y, w.z + w.nz * l], W = WALK_W;
    const arch = [[-W, 0], [-W, 1.9], [-W * 0.72, 2.6], [0, 2.95], [W * 0.72, 2.6], [W, 1.9], [W, 0]];
    if (A) {
      for (const [l0, y0, l1, y1, k] of [[-W - 0.12, 0.02, W + 0.12, 0.02, 1], [-W - 0.12, -0.45, W + 0.12, -0.45, 0.7], [-W - 0.12, -0.45, -W - 0.12, 0.14, 1], [W + 0.12, -0.45, W + 0.12, 0.14, 1]]) quad('hillWall', A(l0, y0), A(l1, y1), p(l1, y1), p(l0, y0), shade(S, k));
      for (let k = 1; k < arch.length; k++) {
        if (!near && (k === 2 || k === 5)) continue;
        quad(near ? 'hillPane' : 'hillGlass', A(...arch[k - 1]), A(...arch[k]), p(...arch[k]), p(...arch[k - 1]), near ? [1, 1, 1] : [0.36, 0.45, 0.48]);
      }
      if (near) for (const s of [1, -1]) for (const [y, h] of [[1.0, 0.05], [1.88, 0.07]]) quad('hillPlain', A(s * (W - 0.02), y), A(s * (W - 0.02), y + h), p(s * (W - 0.02), y + h), p(s * (W - 0.02), y), FRAME);
    }
    if (near) for (let k = 1; k < arch.length; k++) { // a hoop
      const [l0, y0] = arch[k - 1], [l1, y1] = arch[k], d = 0.05, e = (l, y, s) => { const v = p(l * 1.01, y * 1.005); return [v[0] - w.nz * s, v[1], v[2] + w.nx * s]; };
      quad('hillPlain', e(l0, y0, -d), e(l0, y0, d), e(l1, y1, d), e(l1, y1, -d), FRAME);
    }
    A = p;
  }
  // the trestles: two legs that lean together, never on a lane
  for (const d of [14, 29.5, 45]) trestle(P, walkAt(d), near ? 1 : 0.8);
  for (const x of [-18.6, -30]) {
    let d = 60;
    while (d < WALK_L && walkAt(d).x > x) d += 0.25;
    trestle(P, walkAt(d), 1);
  }
  // the far end: a tower of glass with the stairs and the lift, down to a path
  const e = walkAt(WALK_L), cx = e.x - 2.6, cz = e.z + 1.5;
  P.box('hillWall', cx - 2.4, cx + 2.4, GROUND, 10, cz - 2.4, cz + 2.4, [1, 0.9, 0.74], 'du');
  P.box('hillGlass', cx - 1.3, cx + 1.3, GROUND + 0.1, 9.6, cz - 2.46, cz + 2.46, [0.3, 0.4, 0.44], 'dulr');
  P.box('hillGlass', cx - 2.46, cx + 2.46, GROUND + 0.1, 9.6, cz - 1.3, cz + 1.3, [0.3, 0.4, 0.44], 'dufb');
  P.box('hillWall', cx - 2.6, cx + 2.6, 10, 10.4, cz - 2.6, cz + 2.6, S, 'd');
  if (near) {
    for (const y of [2.8, 5.9, 9]) P.box('hillPlain', cx - 2.45, cx + 2.45, y, y + 0.16, cz - 2.45, cz + 2.45, FRAME, 'ud');
    P.box('hillWall', cx - 2.2, cx + 1.4, GROUND, GROUND + 0.12, cz + 2.4, cz + 13, shade(S, 0.95), 'd');
    for (let i = 0; i < 5; i++) P.blob(cx - 2 + i, 10.6, cz + (r() - 0.5) * 3, 0.9, 0.5, 0.9, shade(GREENS[i % GREENS.length], 1.3), r);
    // people who stand and look down at the road
    for (const [d, s] of [[34, -1], [35.1, -1], [66, 1], [67, 1], [73, -1], [88, 1]]) {
      const w = walkAt(d), l = s * (WALK_W - 0.4);
      person(P, w.x + w.nx * l, w.y + 0.02, w.z + w.nz * l, w.turn + (s > 0 ? Math.PI / 2 : -Math.PI / 2) + (r() - 0.5), r);
    }
  }
}
function trestle(P, w, k) {
  const c = [0.5, 0.45, 0.37], b = P.of('hillWall');
  for (const s of [1, -1]) {
    const foot = [w.x + s * 1.45, GROUND - 0.1, w.z], top = [w.x + s * 0.12, w.y - 0.42, w.z], t = 0.17 * k;
    const ring = (p) => [[p[0] - t, p[1], p[2] - t], [p[0] + t, p[1], p[2] - t], [p[0] + t, p[1], p[2] + t], [p[0] - t, p[1], p[2] + t]];
    const A = ring(foot), B = ring(top);
    for (let i = 0; i < 4; i++) b.quad(A[i], A[(i + 1) % 4], B[(i + 1) % 4], B[i], ...Z4, c);
  }
}

// ------------------------------------------------------------------ the café on the water
const POND_Y = GROUND + 0.1, DECK = 0.35;
const SHORE = [[17.4, 37], [17.4, 92], [18.4, 108], [22, 119], [31, 125], [43, 124], [53, 115], [58, 101], [60, 84], [58, 66], [54, 50], [47, 41], [38, 37]];
function water(P, near) {
  const c = [37, 80], b = P.of('hillGlass'), rim = P.of('hillWall');
  SHORE.forEach((p, i) => {
    const q = SHORE[(i + 1) % SHORE.length], w = (v) => [v[0], POND_Y, v[1]];
    b.tri(w(c), w(p), w(q), Z, Z, Z, [0.075, 0.16, 0.2]);
    if (!near) return;
    const out = (v, d) => { const l = Math.hypot(v[0] - c[0], v[1] - c[1]); return [v[0] + ((v[0] - c[0]) / l) * d, v[1] + ((v[1] - c[1]) / l) * d]; };
    const y = POND_Y + 0.14, P0 = out(p, 0.5), Q0 = out(q, 0.5), at = (v, h) => [v[0], h, v[1]], stone = [0.7, 0.66, 0.57];
    rim.quad(at(p, y), at(P0, y), at(Q0, y), at(q, y), ...Z4, stone);
    rim.quad(at(p, POND_Y - 0.1), at(p, y), at(q, y), at(q, POND_Y - 0.1), ...Z4, shade(stone, 0.8));
    rim.quad(at(P0, GROUND - 0.1), at(P0, y), at(Q0, y), at(Q0, GROUND - 0.1), ...Z4, shade(stone, 0.8));
  });
}
const CAFE = { x0: 19.5, x1: 36, z0: 43, z1: 78 };
const PARASOL = [[0.72, 0.29, 0.09], [0.72, 0.5, 0.15], [0.16, 0.36, 0.3], [0.8, 0.76, 0.66]];
function parasol(P, x, z, y, c, n = 8) {
  const b = P.of('hillPlain'), R = 1.55;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832, e = ((i + 1) / n) * 6.2832, p = [x + Math.sin(a) * R, y + 2.2, z + Math.cos(a) * R], q = [x + Math.sin(e) * R, y + 2.2, z + Math.cos(e) * R], cc = i % 2 ? c : mix(c, [0.85, 0.82, 0.74], 0.35);
    b.tri([x, y + 2.8, z], p, q, Z, Z, Z, cc);
    b.quad(p, q, [q[0], q[1] - 0.2, q[2]], [p[0], p[1] - 0.2, p[2]], ...Z4, cc);
  }
  P.box('hillPlain', x - 0.03, x + 0.03, y, y + 2.75, z - 0.03, z + 0.03, [0.55, 0.42, 0.28], 'ud');
}
function cafe(P, near, seed) {
  const r = mulberry32(seed + 23), { x0, x1, z0, z1 } = CAFE, WOOD = [0.5, 0.36, 0.22], pick = (l) => l[Math.floor(r() * l.length)];
  P.box('hillWall', x0, x1, GROUND - 0.3, DECK, z0, z1, [0.8, 0.72, 0.58], 'd');
  P.box('hillWall', 22.6, 26.4, GROUND - 0.3, DECK, 31.6, z0, [0.74, 0.66, 0.53], 'd'); // (the way to it, from the path)
  // the house: glass under a roof with grass on it
  const h = { x0: 27, x1: 35.4, z0: 43.6, z1: 52 }, H = DECK + 3;
  P.box('hillGlass', h.x0, h.x1, DECK, H, h.z0, h.z1, [0.16, 0.2, 0.2], 'ud');
  P.box('hillWall', h.x0 - 1.4, h.x1 + 0.5, H, H + 0.3, h.z0 - 0.5, h.z1 + 1.8, [0.8, 0.75, 0.66]);
  P.box('hillPlain', h.x0 - 1.1, h.x1 + 0.2, H + 0.3, H + 0.45, h.z0 - 0.2, h.z1 + 1.5, [0.22, 0.31, 0.1], 'd');
  const spots = [];
  for (let z = 56; z < z1 - 1.5; z += 4.4) for (const x of [22, 26.4, 31, 34.4 - 0.4]) spots.push([x + (r() - 0.5) * 0.7, z + (r() - 0.5) * 0.9]);
  spots.push([22, 46], [22.4, 50.6]);
  for (const [x, z] of spots) {
    const c = pick(PARASOL), open = r() < 0.72;
    if (open) parasol(P, x, z, DECK, c, near ? 8 : 4);
    if (!near) continue;
    const top = DECK + 0.74;
    P.box('hillPlain', x - 0.55, x + 0.55, top - 0.05, top, z - 0.55, z + 0.55, WOOD);
    P.box('hillPlain', x - 0.05, x + 0.05, DECK, top, z - 0.05, z + 0.05, [0.12, 0.12, 0.12], 'ud');
    for (let k = 0; k < 4; k++) {
      if (r() < 0.2) continue;
      const a = k * 1.5708 + 0.785 * (r() < 0.5 ? 0 : 1), cx = x + Math.sin(a) * 1.0, cz = z + Math.cos(a) * 1.0, col = shade(c, 0.8);
      P.box('hillPlain', cx - 0.21, cx + 0.21, DECK + 0.42, DECK + 0.47, cz - 0.21, cz + 0.21, col);
      const bx = Math.sin(a) * 0.2, bz = Math.cos(a) * 0.2;
      P.box('hillPlain', cx + bx - 0.2 * Math.abs(Math.cos(a)) - 0.02, cx + bx + 0.2 * Math.abs(Math.cos(a)) + 0.02, DECK, DECK + 0.88, cz + bz - 0.2 * Math.abs(Math.sin(a)) - 0.02, cz + bz + 0.2 * Math.abs(Math.sin(a)) + 0.02, col, 'ud');
      if (r() < 0.6) person(P, cx, DECK, cz, a + Math.PI, r, true);
    }
    if (r() < 0.7) P.box('hillPlain', x - 0.05, x + 0.05, top, top + 0.16, z - 0.05, z + 0.05, [0.85, 0.85, 0.8], 'd');
  }
  if (!near) return;
  // bars and light in the house, a counter with someone behind it
  for (let k = 0; k <= 4; k++) for (const z of [h.z1, h.z0]) P.box('hillPlain', h.x0 + ((h.x1 - h.x0) * k) / 4 - 0.06, h.x0 + ((h.x1 - h.x0) * k) / 4 + 0.06, DECK, H, z - 0.08, z + 0.08, WOOD, 'ud');
  for (let k = 1; k < 4; k++) for (const x of [h.x0, h.x1]) P.box('hillPlain', x - 0.08, x + 0.08, DECK, H, h.z0 + ((h.z1 - h.z0) * k) / 4 - 0.06, h.z0 + ((h.z1 - h.z0) * k) / 4 + 0.06, WOOD, 'ud');
  for (const [a, b] of [[28.2, 30.8], [31.6, 34.4]]) P.of('hillLit').quad([a, DECK + 0.95, h.z1 + 0.03], [b, DECK + 0.95, h.z1 + 0.03], [b, H - 0.35, h.z1 + 0.03], [a, H - 0.35, h.z1 + 0.03], ...Z4, [1, 0.72, 0.4]);
  P.of('hillLit').quad([h.x0 - 0.03, DECK + 0.95, 45], [h.x0 - 0.03, DECK + 0.95, 50.6], [h.x0 - 0.03, H - 0.35, 50.6], [h.x0 - 0.03, H - 0.35, 45], ...Z4, [0.95, 0.68, 0.38]);
  for (let x = h.x0 - 0.6; x < h.x1; x += 1.3) P.blob(x, H + 0.55, h.z1 + 1.4 + r() * 0.3, 0.8, 0.35, 0.45, shade(pick(GREENS), 1.3), r);
  person(P, 26, DECK, 53.4, 0.5, r);
  for (const [x, z, t] of [[24.4, 54, 2], [25.1, 54.5, -1.3], [28.8, 66.5, 0.2], [20.6, 76.6, 0.3]]) person(P, x, DECK, z, t, r);
  // a rail along the water, boxes with green towards the road
  for (const [ax, az, bx, bz] of [[x1, z0, x1, z1], [x0, z1, x1, z1]]) {
    const n = Math.round(Math.hypot(bx - ax, bz - az) / 2);
    for (let k = 0; k <= n; k++) P.box('hillPlain', ax + ((bx - ax) * k) / n - 0.04, ax + ((bx - ax) * k) / n + 0.04, DECK, DECK + 1, az + ((bz - az) * k) / n - 0.04, az + ((bz - az) * k) / n + 0.04, [0.8, 0.78, 0.72], 'd');
    for (const y of [0.5, 0.95]) P.box('hillPlain', ax - 0.03, bx + 0.03, DECK + y, DECK + y + 0.05, az - 0.03, bz + 0.03, [0.8, 0.78, 0.72], 'd');
  }
  for (let z = z0 + 0.4; z < z1 - 3; z += 4.2) {
    P.box('hillWall', x0 - 0.1, x0 + 0.6, DECK, DECK + 0.5, z, z + 3.2, [0.78, 0.7, 0.58], 'd');
    for (let k = 0; k < 3; k++) P.blob(x0 + 0.25, DECK + 0.62, z + 0.6 + k, 0.4, 0.3 + r() * 0.15, 0.6, shade(pick(GREENS), 1.35), r);
  }
}

/** The boats, each a piece of its own that moves on the water: [x, z, turn, how much it rolls]. */
const BOATS = [[40.4, 66, 0.12, 0.035], [38, 81.5, 1.35, 0.05]];
export function hull(P, L, W, H, c, inner) {
  const b = P.of('hillPlain'), n = 9, half = (t) => (W / 2) * Math.min(1, 1.35 * Math.pow(1 - t, 0.62)) * (0.72 + 0.28 * Math.min(1, t * 4)), y = (t) => H + 0.28 * H * t * t;
  for (let i = 0; i < n; i++) {
    const a = i / n, e = (i + 1) / n, za = (a - 0.45) * L, ze = (e - 0.45) * L;
    for (const s of [1, -1]) {
      const p = (t, z, k, h) => [s * half(t) * k, h, z];
      b.quad(p(a, za, 0.6, -0.12), p(e, ze, 0.6, -0.12), p(e, ze, 1, y(e)), p(a, za, 1, y(a)), ...Z4, c);
      b.quad(p(a, za, 1.03, y(a) - 0.1), p(e, ze, 1.03, y(e) - 0.1), p(e, ze, 1.03, y(e)), p(a, za, 1.03, y(a)), ...Z4, shade(c, 1.5));
    }
    b.quad([-half(a), y(a) - inner, za], [half(a), y(a) - inner, za], [half(e), y(e) - inner, ze], [-half(e), y(e) - inner, ze], ...Z4, [0.5, 0.36, 0.2]);
  }
  P.box('hillPlain', -half(0), half(0), -0.12, H, -0.45 * L - 0.02, -0.45 * L + 0.04, c);
}
function sailingBoat() {
  const P = new Pieces(), W = [0.82, 0.8, 0.74], b = P.of('hillPlain');
  hull(P, 8.2, 2.5, 0.85, [0.72, 0.5, 0.1], 0.06);
  P.box('hillPlain', -0.75, 0.75, 0.8, 1.35, -0.6, 2, W, 'd');
  for (const s of [1, -1]) P.box('hillPlain', s * 0.76 - 0.01, s * 0.76 + 0.01, 1, 1.22, -0.2, 1.6, [0.06, 0.09, 0.11], 'ud');
  P.box('hillPlain', -0.06, 0.06, 1.2, 10, 0.94, 1.06, W, 'd');
  P.box('hillPlain', -0.04, 0.04, 2.1, 2.2, -2.7, 1, [0.6, 0.45, 0.28]); // the boom, the sail tied along it under its cover
  for (let i = 0; i < 5; i++) b.addGeo(new THREE.CylinderGeometry(0.2 - i * 0.012, 0.21 - i * 0.012, 0.72, 6).rotateX(Math.PI / 2), new THREE.Matrix4().setPosition(0, 2.36, 0.45 - i * 0.7), i % 2 ? [0.12, 0.26, 0.42] : [0.14, 0.29, 0.46]);
  for (const [x, z] of [[0, 4.4], [0, -3.6], [1.15, 0.8], [-1.15, 0.8]]) { // the stays
    const f = [x, 0.95, z], t = [0, 9.7, 1], d = 0.018;
    b.quad([f[0] - d, f[1], f[2] - d], [f[0] + d, f[1], f[2] + d], [t[0] + d, t[1], t[2] + d], [t[0] - d, t[1], t[2] - d], ...Z4, [0.3, 0.3, 0.3]);
  }
  P.box('hillPlain', -0.01, 0.01, 9.75, 10.15, 0.35, 0.95, [0.7, 0.14, 0.08]);
  return P;
}
function rowingBoat() {
  const P = new Pieces(), WOOD = [0.5, 0.33, 0.17];
  hull(P, 3.7, 1.35, 0.42, [0.09, 0.27, 0.25], 0.3);
  for (const z of [-0.95, 0.1, 0.95]) P.box('hillPlain', -0.56, 0.56, 0.3, 0.35, z - 0.13, z + 0.13, WOOD);
  for (const x of [-0.22, 0.24]) P.box('hillPlain', x - 0.025, x + 0.025, 0.37, 0.41, -1.3, 1.35, [0.7, 0.55, 0.35]);
  return P;
}

/** The ground round it: a path along its foot, bushes and bicycles against the homes. */
function foot(P, near, seed, plan) {
  const r = mulberry32(seed + 31), pick = (l) => l[Math.floor(r() * l.length)];
  for (const { side, cols } of plan.sides) {
    const S = new Side(P, side);
    for (const q of cols) {
      if (q.gate) continue;
      const x0 = q.i * COL, x1 = x0 + COL, z = q.base, edge = (x) => DEEP - 8 * (x / 60) ** 2 + 3.4, y = GROUND + 0.1;
      S.quad('hillWall', [x0, y, edge(x0) - 8], [x1, y, edge(x1) - 8], [x1, y, edge(x1)], [x0, y, edge(x0)], [0.9, 0.82, 0.68], uvOf(COL, 8));
      S.quad('hillWall', [x0, y - 0.2, edge(x0)], [x1, y - 0.2, edge(x1)], [x1, y, edge(x1)], [x0, y, edge(x0)], [0.8, 0.73, 0.6]);
      if (!near) continue;
      for (let k = 0; k < 2; k++) if (r() < 0.6) S.blob(x0 + 1.4 + k * 3 + r(), GROUND + 0.5, z + 0.7, 1 + r() * 0.5, 0.65, 0.6, shade(pick(GREENS), 1.1 + 0.4 * r()), r);
      if (r() < 0.35) S.bike(x0 + 2 + r() * 2, GROUND + 0.1, z + 1.8, pick(CLOTH));
      if (r() < 0.22) S.person(x0 + 1 + r() * 4, GROUND + 0.1, z + 2.6, r() * 6.28, r);
    }
  }
}

// ------------------------------------------------------------------ building it
/** Every step of a version, small ones first in line: call them in order. */
function steps(P, plan, near) {
  const { seed } = plan, out = [];
  for (const { side, cols } of plan.sides) {
    const n = (i) => { const q = cols[i + SIDE]; return q ? q.n : 0; };
    for (const q of cols) out.push(() => (near ? homes(P, side, q, n) : homesFar(P, side, q, n)));
  }
  out.push(() => spine(P, near, seed), () => gate(P, near, seed), () => inside(P, near, seed), () => walkway(P, near, seed), () => water(P, near), () => cafe(P, near, seed), () => foot(P, near, seed, plan));
  if (near) out.push(() => [1, -1].forEach((k) => barrier(P, k)));
  return out;
}

/** The whole near version's buckets in the hill's own frame, for the checks (tools/hilltest.js). */
export function hillPieces(seed, near = true) {
  const P = near ? new Pieces() : new FarPieces();
  for (const s of steps(P, planOf(seed), near)) s();
  return P.B;
}

// who strolls: along the walkway, over the café's floor, along the hill's foot
const STROLL = [
  { on: 'walk', a: 8, b: 78, l: 0.5, v: 1.15, at: 20 }, { on: 'walk', a: 20, b: 98, l: -0.45, v: 1.3, at: 55 }, { on: 'walk', a: 12, b: 60, l: 0.1, v: 0.95, at: 30 },
  { on: [23.9, 45], to: [24.4, 76], v: 1.1, at: 6 }, { on: [21, 31.2], to: [55, 25.5], v: 1.2, at: 10 }, { on: [-22, 31.1], to: [-54, 25.6], v: 1.25, at: 3 }, { on: [-50, 27.2], to: [-20, 32], v: 1, at: 12 }, { on: [57, 25.8], to: [22, 31.9], v: 1.05, at: 24 },
];

/** One hill in the world: far from the start, near when you come close. */
export class FutureHill {
  constructor(M, edge) {
    this.M = M;
    const c = hillOf(edge).c, face = (this.face = hillFace(edge)), q = edge.line.sample(c, {});
    this.group = new THREE.Group();
    this.group.position.set(q.x, edge.roadY(c), q.z);
    this.group.rotation.y = q.h + (face > 0 ? Math.PI : 0);
    this.group.updateMatrixWorld(true);
    // where the road's own line runs, every metre of z, in this frame
    const ax = [q.nx * face, q.nz * face], az = [Math.sin(this.group.rotation.y), Math.cos(this.group.rotation.y)];
    this.line = [];
    for (let z = -REACH; z <= REACH; z++) {
      const p = edge.line.sample(c - face * z, {}), dx = p.x - q.x, dz = p.z - q.z, nx = p.nx * face, nz = p.nz * face;
      this.line.push([dx * ax[0] + dz * ax[1], dx * az[0] + dz * az[1], nx * ax[0] + nz * ax[1], nx * az[0] + nz * az[1]]);
    }
    this.plan = planOf(edge.seed >>> 0);
    this.far = new THREE.Group();
    this.near = null;
    this.group.add(this.far);
    const P = new FarPieces();
    for (const s of steps(P, this.plan, false)) s();
    for (const m of this.meshes(P)) this.far.add(m);
    this.placeTrees();
  }

  /** From the hill's frame to where the road really runs: [x, z]. */
  bend(x, z) {
    const u = clamp(z + REACH, 0, 2 * REACH - 0.001), i = Math.floor(u), f = u - i, a = this.line[i], b = this.line[i + 1], k = (j) => a[j] + (b[j] - a[j]) * f;
    return [k(0) + k(2) * x, k(1) + k(3) * x];
  }

  /** A bucket's mesh, laid along the road. */
  mesh(name, b) {
    for (let i = 0; i < b.p.length; i += 3) [b.p[i], b.p[i + 2]] = this.bend(b.p[i], b.p[i + 2]);
    const mesh = new THREE.Mesh(b.build(), this.M[name]);
    mesh.castShadow = name === 'hillWall';
    mesh.receiveShadow = name === 'hillWall' || name === 'hillPlain';
    if (name === 'hillPane') mesh.renderOrder = 3;
    return mesh;
  }
  meshes(P) {
    return Object.entries(P.B).filter(([, b]) => !b.empty).map(([name, b]) => this.mesh(name, b));
  }

  /** Its trees, in the world: the same for both versions. */
  placeTrees() {
    const v = new THREE.Vector3();
    this.trees = treesOf(this.plan).map(([x, y, z, kind, scale], k) => {
      const [bx, bz] = this.bend(x, z);
      v.set(bx, y, bz).applyMatrix4(this.group.matrixWorld);
      return { x: v.x, y: v.y, z: v.z, kind, scale, rot: (k * 2.399) % 6.28, shade: 1.15 };
    });
  }

  /** The near version, one small step at a time: true when it is all there. */
  *make() {
    const P = new Pieces(), near = new THREE.Group();
    for (const s of steps(P, this.plan, true)) {
      s();
      yield;
    }
    near.visible = false;
    this.group.add(near);
    this.near = near;
    for (const [name, b] of Object.entries(P.B)) {
      if (b.empty) continue;
      near.add(this.mesh(name, b));
      yield;
    }
    this.boats = [sailingBoat(), rowingBoat()].map((B, i) => {
      const m = new THREE.Mesh(B.of('hillPlain').build(), this.M.hillPlain), [x, z] = this.bend(BOATS[i][0], BOATS[i][1]);
      m.position.set(x, POND_Y, z);
      m.rotation.order = 'YXZ';
      m.rotation.y = BOATS[i][2];
      m.receiveShadow = true;
      near.add(m);
      return m;
    });
    this.walkers(near);
    yield;
    // each mesh goes to the graphics card in a frame of its own, drawn as nothing
    near.visible = true;
    const all = near.children.slice();
    for (const m of all) {
      m.visible = false;
      if (!m.isInstancedMesh) m.geometry.setDrawRange(0, 0);
    }
    for (const m of all) {
      m.visible = true;
      m.frustumCulled = false;
      yield;
      m.frustumCulled = true;
      if (!m.isInstancedMesh) m.geometry.setDrawRange(0, Infinity);
      m.visible = false;
    }
    for (const m of all) m.visible = true;
    near.visible = false;
  }

  /** Who walks: bodies, heads and legs, each drawn at once. */
  walkers(near) {
    const N = STROLL.length, I = new THREE.Matrix4(), white = [1, 1, 1], geo = (f) => {
      const P = new Pieces();
      f(P.of('hillPlain'));
      return P.of('hillPlain').build();
    };
    const make = (g, n) => {
      const m = new THREE.InstancedMesh(g, this.M.hillPlain, n);
      m.receiveShadow = true;
      near.add(m);
      return m;
    };
    this.bodies = make(geo((b) => torso(b, I, white)), N);
    this.heads = make(geo((b) => head(b, I, SKIN[0], HAIR[1], 1)), N);
    this.legs = make(geo((b) => limb(b, I, [0, 0, 0], [0, -0.88, 0], 0.085, 0.05, LEGS[0])), 2 * N);
    for (let i = 0; i < N; i++) this.bodies.setColorAt(i, new THREE.Color().setRGB(...CLOTH[(i * 3 + 1) % CLOTH.length]));
    this.walk(0);
    for (const m of [this.bodies, this.heads, this.legs]) {
      m.computeBoundingSphere();
      m.boundingSphere.radius += 45; // (they walk on)
    }
  }

  walk(t) {
    STROLL.forEach((w, i) => {
      const len = w.on === 'walk' ? w.b - w.a : Math.hypot(w.to[0] - w.on[0], w.to[1] - w.on[1]);
      const u = (w.at + t * w.v) % (2 * len), back = u > len, d = back ? 2 * len - u : u;
      let x, y, z, turn;
      if (w.on === 'walk') {
        const p = walkAt(w.a + d);
        [x, y, z, turn] = [p.x + p.nx * w.l, p.y + 0.02, p.z + p.nz * w.l, p.turn];
      } else {
        const f = d / len;
        [x, z] = [w.on[0] + (w.to[0] - w.on[0]) * f, w.on[1] + (w.to[1] - w.on[1]) * f];
        turn = Math.atan2(w.to[0] - w.on[0], w.to[1] - w.on[1]);
        y = x > CAFE.x0 && x < CAFE.x1 && z > CAFE.z0 && z < CAFE.z1 ? DECK : GROUND + 0.1;
      }
      [x, z] = this.bend(x, z);
      const a = (u / 0.72) * Math.PI, yaw = turn + (back ? Math.PI : 0); // (a step of 0.72 m)
      _m.makeRotationY(yaw).setPosition(x, y + 0.02 * Math.abs(Math.cos(a)), z);
      this.bodies.setMatrixAt(i, _m);
      this.heads.setMatrixAt(i, _m);
      for (const s of [1, -1]) {
        _l.makeRotationX(0.42 * Math.sin(a) * s).setPosition(s * 0.09, 0.88, 0);
        this.legs.setMatrixAt(2 * i + (s > 0 ? 0 : 1), _l.premultiply(_m));
      }
    });
    for (const m of [this.bodies, this.heads, this.legs]) m.instanceMatrix.needsUpdate = true;
  }

  /** Each frame: `x`, `z` your place, `t` the clock; `now` makes all of it at once. */
  update(x, z, t, now = false) {
    const d = Math.hypot(x - this.group.position.x, z - this.group.position.z);
    if (d < READY_M && !this.done) {
      this.making ||= this.make();
      // (put down beside it, there is no time for small steps)
      do this.done = this.making.next().done; while (!this.done && (now || d < FAR_M * 0.8));
    }
    const near = !!this.done && d < FAR_M + (this.shown ? 25 : 0);
    if (this.done) this.near.visible = near;
    this.far.visible = !near;
    this.shown = near;
    if (!near || d > 330) return;
    this.walk(t);
    this.boats.forEach((b, i) => {
      const k = BOATS[i][3], w = t * (0.9 + 0.35 * i);
      b.position.y = POND_Y + 0.03 * Math.sin(w * 1.1);
      b.rotation.z = k * Math.sin(w);
      b.rotation.x = 0.35 * k * Math.sin(w * 0.7 + 1);
    });
  }

  dispose() {
    for (const m of [this.bodies, this.heads, this.legs]) if (m) m.dispose();
  }
}
const REACH = 150;
const _m = new THREE.Matrix4(), _l = new THREE.Matrix4();
