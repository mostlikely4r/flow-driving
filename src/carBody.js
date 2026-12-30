// F-67: our own better passenger cars. Ported from the look test (spikes/look/car.js).
//
// A car is one smooth body lofted from a few curves (TYPES), with its wheels, the
// mirror housings and a dark wheel well merged into the same geometry, so one car
// is one draw. Windows, seams, handles, grille and plates are painted on canvases
// (one set per body type) and projected onto the body from the side, the front and
// the back; the lamps are a mask per body type and light signature:
//   emi.r tail   emi.g indicator   emi.b head   emi.g+b running light (DRL)
//   emi.a 0.5    the dark lamp housing round a lens
// Left and right follow from the side of the car the pixel is on.
//
// Model space as everywhere in the game: +Z forward, +Y up, +X = LEFT side.
// The curves and the canvases are in the look test's frame (front towards -z,
// +x = right); the geometry is turned half a turn at the end, and the shader turns
// the position back before it projects, so the painting code stays the test's.
//
// F-48: the future's cars (farCars.js, body keys `far:...`) go through the same loft, painting
// tools, lamps and shader; only their curves, sheets and a few parts are their own.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { VARIANTS } from './variants.js';
import { mulberry32 } from './util.js';
import { FAR_CARS, isFar, farSpec } from './farCars.js';

/** The variants drawn with these bodies (the caravan's tow car is the estate). */
export const NEW_CAR_VARIANTS = new Set(['hatch', 'sedan', 'estate', 'suv', 'caravan']);
export const NEAR_M = 55; // a far body turns near under this distance...
export const FAR_M = 60; // ...and a near one far over this one (no flicker at the edge)

export const curve = (pts) => (z) => { // monotone-ish cubic through [z, y] points
  let i = 0;
  while (i < pts.length - 2 && z > pts[i + 1][0]) i++;
  const p = (k) => pts[Math.max(0, Math.min(pts.length - 1, k))], [z1, y1] = p(i), [z2, y2] = p(i + 1);
  const t = Math.max(0, Math.min(1, (z - z1) / (z2 - z1))), d = z2 - z1;
  const m = (a, b, c) => {
    const s = (b[1] - a[1]) / (b[0] - a[0] || 1), r = (c[1] - b[1]) / (c[0] - b[0] || 1);
    return s * r <= 0 ? 0 : (2 * s * r) / (s + r);
  };
  const m1 = i ? m(p(i - 1), p(i), p(i + 1)) : (y2 - y1) / d, m2 = i < pts.length - 2 ? m(p(i), p(i + 1), p(i + 2)) : (y2 - y1) / d;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y1 + (t3 - 2 * t2 + t) * d * m1 + (-2 * t3 + 3 * t2) * y2 + (t3 - t2) * d * m2;
};

// The look test's bodies (its saloon is the game's sedan). L and W are half sizes.
const TYPES = {
  hatch: { L: 2.1, W: 0.89, a: -0.92, c: 1.78, rw: [1.05, 1.36], top: [[-2.1, 0.7], [-1.85, 0.8], [-1.1, 0.95], [-0.95, 0.99], [-0.1, 1.4], [0.45, 1.47], [1.25, 1.43], [1.62, 1.36], [1.95, 1.03], [2.1, 0.96]], belt: [[-2.1, 0.66], [-1, 0.88], [1, 0.95], [2.1, 0.97]] },
  estate: { L: 2.35, W: 0.91, a: -1.05, c: 2.05, rw: [1.05, 1.36], top: [[-2.35, 0.68], [-2.1, 0.78], [-1.25, 0.94], [-1.08, 0.98], [-0.2, 1.39], [0.4, 1.46], [1.6, 1.43], [1.95, 1.37], [2.22, 1.04], [2.35, 0.96]], belt: [[-2.35, 0.64], [-1.1, 0.87], [1, 0.93], [2.35, 0.96]] },
  sedan: { L: 2.4, W: 0.91, a: -1.0, c: 1.42, rw: [1.08, 1.33], top: [[-2.4, 0.66], [-2.15, 0.76], [-1.25, 0.93], [-1.05, 0.97], [-0.15, 1.37], [0.35, 1.43], [0.85, 1.38], [1.62, 1.07], [2.2, 1.03], [2.4, 0.95]], belt: [[-2.4, 0.62], [-1.1, 0.87], [1, 0.94], [2.4, 0.95]] },
  suv: { L: 2.3, W: 0.95, a: -1.0, c: 1.95, rw: [1.24, 1.56], top: [[-2.3, 0.88], [-2.08, 0.99], [-1.2, 1.12], [-1.02, 1.16], [-0.2, 1.6], [0.4, 1.68], [1.4, 1.65], [1.85, 1.56], [2.15, 1.2], [2.3, 1.1]], belt: [[-2.3, 0.82], [-1, 1.04], [1, 1.11], [2.3, 1.12]] },
};
// Heights and wheel sizes kept from the first, boxy bodies (before F-67).
const SPECS = {
  hatch: { H: 1.47, wr: 0.31 },
  sedan: { H: 1.45, wr: 0.32 },
  estate: { H: 1.5, wr: 0.32 },
  suv: { H: 1.7, wr: 0.36 },
};
const BULGE = 0.075; // how far the front and the rear bulge past the end sections
const ROOF = 0.018; // the roof's crown above the top curve

/** The body type a variant uses: the caravan is towed by the estate. (A far body key is its own type.) */
export function bodyType(variant) {
  return variant === 'caravan' ? 'estate' : variant;
}

const fitCache = new Map();
/**
 * The look test's type fitted to the game's sizes: total length (bulges included)
 * and width from variants.js, the height of the old body, its wheel places.
 */
export function fitType(variant, low = false) {
  const key = variant + (low ? ':low' : '');
  if (fitCache.has(key)) return fitCache.get(key);
  if (isFar(variant)) {
    const T = fitFar(variant, low);
    fitCache.set(key, T);
    return T;
  }
  const type = bodyType(variant);
  const B = TYPES[type], S = SPECS[type];
  const len = variant === 'caravan' ? 4.7 : VARIANTS[variant].len;
  const width = VARIANTS[type].width;
  const L = len / 2 - BULGE;
  const kz = L / B.L, kx = width / 2 / B.W;
  const ky = (S.H - ROOF) / Math.max(...B.top.map((p) => p[1]));
  const T = {
    type,
    len,
    L,
    W: B.W * kx,
    a: B.a * kz,
    c: B.c * kz,
    rw: B.rw.map((y) => y * ky),
    top: B.top.map(([z, y]) => [z * kz, y * ky]),
    belt: B.belt.map(([z, y]) => [z * kz, y * ky]),
    low,
    // wheels: the old bodies' places (front 0.82 from the nose, rear 0.78 from the tail)
    wr: S.wr + (low ? 0.015 : 0),
    wf: -(len / 2 - 0.82), // spike frame: the front is at -z
    wb: len / 2 - 0.78,
    lowY: low ? 0.05 : 0,
    tow: variant === 'caravan',
  };
  T.archR = T.wr + (low ? 0.035 : 0.05);
  // the arch centre in the unlowered body frame: the body sits 5 cm lower on a lowered car
  T.archY = T.wr + T.lowY;
  T.topF = curve(T.top);
  T.beltF = curve(T.belt);
  fitCache.set(key, T);
  return T;
}

/** A future car: its curves are in metres from the nose already, and drawn at the game's size. */
function fitFar(body, low) {
  const S = farSpec(body), { len, width } = VARIANTS[body.slice(4)];
  const z = (pts, k = 1) => pts.map(([x, y]) => [x - len / 2, y * k]);
  const lowY = low ? 0.05 : 0;
  const T = {
    type: body, far: S, len, L: len / 2 - BULGE, W: width / 2, low, lowY, tow: false,
    a: S.a - len / 2, // where the bonnet ends (crashDents.js)
    top: z(S.top.map(([x, y]) => [x, y - ROOF])), belt: z(S.belt),
    wr: S.wr + (low ? 0.015 : 0), wf: -(len / 2 - 0.82), wb: len / 2 - 0.78,
  };
  T.archR = T.wr + (low ? 0.035 : 0.05);
  T.archY = T.wr + lowY;
  T.topF = curve(T.top);
  T.beltF = curve(T.belt);
  T.planF = curve(z(S.plan));
  return T;
}

// ---------------------------------------------------------------- geometry
/** Near: under 6,000 triangles a car; far: under 1,200 (checked by tools/carcheck.js). */
const LOD = {
  near: { N: 40, seg: 3, K: 8, wheel: 18, mirror: [10, 7] },
  far: { N: 14, seg: 1, K: 3, wheel: 10, mirror: [6, 4] },
};

/** How far the front (end -1) or the rear (1) bulges at height y: most in the middle of its face. */
function bulge(T, end, y) {
  const [y0, y1] = T.far ? (end < 0 ? T.far.nose : T.far.tail) : [0.15, 1.1];
  return BULGE * Math.sin(Math.PI * Math.min(1, Math.max(0, (y - y0) / (y1 - y0))));
}

function bodyGeo(T, N, nSeg, K) {
  const top = T.topF, belt0 = T.beltF, L = T.L, zs = [], pos = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    zs.push(-L * Math.cos(Math.PI * t) * 0.55 + (t * 2 - 1) * L * 0.45);
  }
  if (T.far) { // (a section where the profile turns, so a sharp tail stays sharp from afar too)
    for (const [z] of T.top) {
      if (Math.abs(z) > L - 0.03) continue;
      let k = 1;
      for (let i = 1; i < zs.length - 1; i++) if (Math.abs(zs[i] - z) < Math.abs(zs[k] - z)) k = i;
      if (Math.abs(zs[k] - z) < 0.05) zs[k] = z; else zs.push(z);
      zs.sort((a, b) => a - b);
    }
    N = zs.length - 1;
  }
  const sect = (z) => {
    const e = Math.max(0, 1 - (L - Math.abs(z)) / 0.3), r = 1 - Math.sqrt(Math.max(0, 1 - e * e)); // rounded ends
    const W = T.W * (T.far ? T.planF(z) : 1 - 0.035 * (z / L) ** 2) - r * 0.16, tp = top(z) - r * 0.04, b = Math.min(belt0(z), tp - 0.035);
    const g = Math.max(0, Math.min(1, (tp - b - 0.05) / 0.38)), y0 = (T.far ? T.far.y0 : 0.2) + r * 0.05;
    const wr = W * 0.9 + (T.W * 0.7 - W * 0.9) * g;
    const yw = T.far ? Math.min(y0 + 0.3, (y0 + b) / 2) : 0.5, yl = T.far ? y0 + (yw - y0) * 0.35 : y0 + 0.1; // (a low nose has less height to go round)
    const P = [[W * 0.9, y0], [W * 0.975, yl], [W, yw], [W * 0.99, yw + (b - yw) * 0.6], [W * 0.955, b], [wr, b + (tp - b) * 0.8], [wr * 0.84, tp - 0.012 * g - 0.004], [wr * 0.4, tp + 0.012], [0, tp + ROOF]];
    const out = [];
    const seg = (a, b2, n, c0, c3) => {
      for (let k = 0; k < n; k++) {
        const t = k / n;
        out.push([0, 1].map((d) => 0.5 * (2 * a[d] + (b2[d] - c0[d]) * t + (2 * c0[d] - 5 * a[d] + 4 * b2[d] - c3[d]) * t * t + (3 * a[d] - c0[d] - 3 * b2[d] + c3[d]) * t ** 3)));
      }
    };
    for (let i = 0; i < P.length - 1; i++) seg(P[i], P[i + 1], nSeg, i === 4 ? P[4] : P[Math.max(0, i - 1)], i === 3 ? P[4] : i + 2 < P.length ? P[i + 2] : [-P[7][0], P[7][1]]);
    out.push(P[P.length - 1]);
    return out.concat(out.slice(0, -1).reverse().map(([x, y]) => [-x, y]));
  };
  const S = zs.map(sect), M = S[0].length;
  const add = (x, y, z) => pos.push(x, y, z);
  const quad = (a, b, c, d, f) => (f ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d));
  S.forEach((s, i) => s.forEach(([x, y]) => add(x, y, zs[i])));
  for (let i = 0; i < N; i++) for (let j = 0; j < M - 1; j++) quad(i * M + j, i * M + j + 1, (i + 1) * M + j, (i + 1) * M + j + 1, true);
  for (const end of [0, 1]) { // front and rear faces, bulging a little
    const s = S[end ? N : 0], z = end ? L : -L, base = pos.length / 3, H = (M + 1) / 2;
    for (let k = 0; k <= K; k++) {
      const u = 1 - (2 * k) / K;
      for (let j = 0; j < H; j++) {
        const [x, y] = s[j];
        add(x * u, y, z + (end ? 1 : -1) * (1 - u * u) * bulge(T, end ? 1 : -1, y));
      }
    }
    for (let k = 0; k < K; k++) for (let j = 0; j < H - 1; j++) quad(base + k * H + j, base + k * H + j + 1, base + (k + 1) * H + j, base + (k + 1) * H + j + 1, !!end);
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g = mergeVertices(g, 1e-4);
  g.computeVertexNormals();
  return g;
}

/** Where the front (+1) or rear (-1) surface is, game frame, at a lamp's x and y. */
function endZ(T, end, x, y) {
  const u = Math.min(1, Math.abs(x) / (T.W - 0.16));
  let L = T.L;
  // (a lamp on a sloping bonnet or tail lies back from the end)
  if (T.far) while (L > 0.5 && T.topF(-end * L) < y) L -= 0.02;
  return end * (L + (1 - u * u) * bulge(T, -end, y));
}

// Parts of the merged geometry (the aPart attribute)
const PART_BODY = 0, PART_WHEEL = 1, PART_DARK = 2, PART_PAINT = 3, PART_TAIL = 4; // (4: a tail lamp of its own, F-48)

// ---------------------------------------------------------------- wheels that turn (F-36)
// A wheel stays in the merged geometry. `aWheel` tells its vertices where the axle is
// (x, z), the radius (0: not a wheel) and whether it steers; the roll state per vehicle
// is (metres rolled, steering angle with left positive, metres rolled per frame). The
// front wheels swivel in the vertex shader, and the rim painted on the cap turns in the
// fragment shader, so none of it costs a draw call.
export const WHEEL_VERT = `
attribute vec4 aWheel;
#ifdef WHEEL_INST
attribute vec3 aRoll;
#define ROLL aRoll
#else
uniform vec3 uRollI;
#define ROLL uRollI
uniform vec2 uLeanI;
#define WHEEL_LEAN
#endif
varying vec2 vRoll;
vec2 swivel(vec2 xz) { float c = cos(ROLL.y), s = sin(ROLL.y); return vec2(c * xz.x + s * xz.y, c * xz.y - s * xz.x); }`;
export const WHEEL_NORMAL = 'if (aWheel.w > .5 && aWheel.z > 0.) objectNormal.xz = swivel(objectNormal.xz);';
export const WHEEL_BEGIN = `
if (aWheel.w > .5 && aWheel.z > 0.) transformed.xz = aWheel.xy + swivel(transformed.xz - aWheel.xy);
#ifdef WHEEL_LEAN
if (aWheel.z > 0.) transformed.y += aWheel.y * uLeanI.x - aWheel.x * uLeanI.y; // (F-88: the body leans, the wheels stay down)
#endif
vRoll = aWheel.z > 0. ? vec2(mod(ROLL.x / aWheel.z, 6.2831853), ROLL.z / aWheel.z) : vec2(0.);`;
// How far a rim with n spokes is smeared to its average: past half a spoke per frame
// it would seem to stand still or run backwards.
export const WHEEL_FRAG = `
varying vec2 vRoll;
float spokeBlur(float n) { return smoothstep(.18, .45, n * vRoll.y / 6.2831853); }`;

/** Keep the distance between the steered axle and the (middle of the) others on the geometry. */
export function setWheelbase(g) {
  const a = g.attributes.aWheel;
  const front = new Set(), rear = new Set();
  for (let i = 0; i < a.count; i++) if (a.getZ(i) > 0) (a.getW(i) > 0.5 ? front : rear).add(a.getY(i));
  const mean = (s) => [...s].reduce((x, y) => x + y, 0) / s.size;
  g.userData.wheelbase = front.size && rear.size ? mean(front) - mean(rear) : 2.8;
}

/** Append a three.js geometry as one part; `wheel` gives each cap vertex its disc coordinate and every vertex its axle. */
function appendPart(acc, geo, part, wheel = null) {
  const p = geo.attributes.position, n = geo.attributes.normal, base = acc.pos.length / 3;
  for (let i = 0; i < p.count; i++) {
    acc.pos.push(p.getX(i), p.getY(i), p.getZ(i));
    acc.nrm.push(n.getX(i), n.getY(i), n.getZ(i));
    acc.part.push(part);
    if (wheel && Math.abs(n.getX(i)) > 0.9) acc.wuv.push((p.getY(i) - wheel.y) / wheel.r, (p.getZ(i) - wheel.z) / wheel.r);
    else acc.wuv.push(2, 2);
    if (wheel) acc.wheel.push(wheel.x, wheel.z, wheel.r, wheel.steers ? 1 : 0);
    else acc.wheel.push(0, 0, 0, 0);
  }
  const ix = geo.index;
  for (let i = 0; i < ix.count; i++) acc.idx.push(base + ix.getX(i));
}

const geoCache = new Map();
/** The merged car geometry for one variant, lowered or not, near or far. */
export function carGeometry(variant, low, lod) {
  const key = `${variant}:${low ? 'L' : ''}:${lod}`;
  if (geoCache.has(key)) return geoCache.get(key);
  const T = fitType(variant, low), D = LOD[lod];
  const acc = { pos: [], nrm: [], part: [], wuv: [], wheel: [], idx: [] };
  const body = bodyGeo(T, D.N, D.seg, D.K);
  body.translate(0, -T.lowY, 0);
  appendPart(acc, body, PART_BODY);
  // a dark block inside, seen through the wheel arches
  const well = T.far ? new THREE.BoxGeometry(T.W * 1.62, 0.4, T.L * 2 - 1.1) : new THREE.BoxGeometry(T.W * 1.62, 0.5, T.L * 1.86);
  well.translate(0, (T.far ? T.far.y0 + 0.22 : 0.47) - T.lowY, 0);
  appendPart(acc, well, PART_DARK);
  if (T.tow) {
    const bar = new THREE.BoxGeometry(0.08, 0.08, 0.5);
    bar.translate(0, 0.41 - T.lowY, T.L + 0.25); // spike frame: the rear is +z
    appendPart(acc, bar, PART_DARK);
  }
  for (const z of [T.wf, T.wb]) {
    for (const s of [-1, 1]) {
      const w = new THREE.CylinderGeometry(T.wr, T.wr, 0.22, D.wheel, 1), x = T.far ? T.W * T.planF(z) - T.far.inset : T.W - 0.13;
      w.rotateZ(Math.PI / 2);
      w.translate(s * x, T.wr, z);
      appendPart(acc, w, PART_WHEEL, { x: s * x, y: T.wr, z, r: T.wr, steers: z === T.wf });
    }
  }
  // mirror housings, just ahead of the side glass: the player's mirror cameras sit inside them
  for (const s of [-1, 1]) {
    const m = new THREE.SphereGeometry(0.1, D.mirror[0], D.mirror[1]);
    m.scale(1.15, 0.72, 0.6);
    const z = T.far ? T.far.mirror[0] - T.len / 2 : T.a - 0.08, y = (T.far ? T.far.mirror[1] : T.beltF(z) + 0.12) - T.lowY;
    m.translate(s * (T.W + 0.07), y, z);
    appendPart(acc, m, PART_PAINT);
    if (T.far) { // (on a stalk: the glass leans in under it)
      const x0 = T.far.mirror[2], x1 = T.W + 0.03, stalk = new THREE.BoxGeometry(x1 - x0, 0.025, 0.05);
      stalk.translate((s * (x0 + x1)) / 2, y - 0.035, z);
      appendPart(acc, stalk, PART_DARK);
    }
  }
  if (T.far && T.far.extras) T.far.extras((g, kind) => {
    g.translate(0, -T.lowY, -T.len / 2);
    appendPart(acc, g, kind === 'lamp' ? PART_TAIL : PART_PAINT);
  }, lod === 'near');
  // turn it into the game's frame: half a turn about y (x and z change sign)
  for (let i = 0; i < acc.pos.length; i += 3) {
    acc.pos[i] = -acc.pos[i];
    acc.pos[i + 2] = -acc.pos[i + 2];
    acc.nrm[i] = -acc.nrm[i];
    acc.nrm[i + 2] = -acc.nrm[i + 2];
  }
  for (let i = 0; i < acc.wheel.length; i += 4) {
    acc.wheel[i] = -acc.wheel[i];
    acc.wheel[i + 1] = -acc.wheel[i + 1];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(acc.nrm, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(acc.part, 1));
  g.setAttribute('aWUV', new THREE.Float32BufferAttribute(acc.wuv, 2));
  g.setAttribute('aWheel', new THREE.Float32BufferAttribute(acc.wheel, 4));
  setWheelbase(g);
  g.setIndex(acc.idx);
  g.computeBoundingSphere();
  g.computeBoundingBox();
  geoCache.set(key, g);
  return g;
}

/** The body's own extent (no mirrors, wheels or well), game frame: for tools/carcheck.js. */
export function bodyExtent(variant, low = false) {
  const g = carGeometry(variant, low, 'near');
  const p = g.attributes.position, part = g.attributes.aPart;
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) if (part.getX(i) === PART_BODY) box.expandByPoint(v.fromBufferAttribute(p, i));
  return box;
}

// ---------------------------------------------------------------- lamps
// Per light signature: the lenses at the front and the back. x is measured out from
// the centre line (each lamp is drawn on both sides, `mid` ones once across the
// middle), y from the lamp line (hy at the front, ty at the back). `em` are the glow
// emitters (trafficView.glowPart), [x, y, size] in the same terms. The shapes, and
// where the glows sit, are the first bodies' lamps per signature:
//   std    rectangular lamps (older / ordinary car)
//   modern slimmer lamps, cool white, split tail glow
//   bar    slim LED headlamps with a running-light strip, full-width rear light bar (leasebak)
//   angel  small round projectors with ring running lights, smoked tails (patser)
//   round  big round warm lamps, pairs of small round tails (pensioner)
//   eco    small twin projectors, L-shaped tails (grijze sok)
//   tall   squarer lamps, tall vertical tails up the rear pillars (family)
//   ev     one thin light line across the nose and one across the tail (EV smoothie)
function lampSpec(sig, W, far = null) {
  // (F-48: an ordinary future car has its own type's lamps; every other signature keeps its shape)
  if (far && (sig === 'std' || sig === 'modern')) return far.lamps((k, x, y, w, h, em) => ({ k, sh: 'rect', x, y, w, h, em }));
  const hx = W - 0.23, tx = W - 0.2; // W is the half width here
  const F = [], R = [];
  const r = (list, k, x, y, w, h, em = [], o = {}) => list.push({ k, sh: 'rect', x, y, w, h, em, ...o });
  const d = (list, k, x, y, rad, em = [], o = {}) => list.push({ k, sh: 'disc', x, y, w: rad * 2, h: rad * 2, em, ...o });
  // ---- front
  if (sig === 'round') d(F, 'head', hx, 0.01, 0.085, [[hx, 0.01, 1.15]]);
  else if (sig === 'angel') {
    d(F, 'head', hx, 0, 0.055, [[hx, 0, 0.85]]);
    const ring = [];
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; ring.push([hx + Math.cos(a) * 0.085, Math.sin(a) * 0.085, 0.32]); }
    F.push({ k: 'drl', sh: 'ring', x: hx, y: 0, w: 0.2, h: 0.2, rad: 0.085, t: 0.022, em: ring });
  } else if (sig === 'bar') {
    r(F, 'head', hx, -0.01, 0.34, 0.06, [[hx, -0.01, 0.9]]);
    r(F, 'drl', hx - 0.01, 0.045, 0.36, 0.024, [-1.5, -0.5, 0.5, 1.5].map((k) => [hx - 0.01 + k * 0.085, 0.045, 0.42]));
  } else if (sig === 'tall') r(F, 'head', hx, 0, 0.32, 0.13, [[hx, 0, 1]]);
  else if (sig === 'ev') r(F, 'head', hx, -0.07, 0.14, 0.05, [[hx, -0.07, 0.8]]);
  else if (sig === 'eco') for (const k of [-1, 1]) r(F, 'head', hx + k * 0.08, 0, 0.1, 0.07, [[hx + k * 0.08, 0, 0.7]]);
  else if (sig === 'modern') r(F, 'head', hx, 0, 0.38, 0.075, [[hx, 0, 1]]);
  else r(F, 'head', hx, 0, 0.36, 0.1, [[hx, 0, 1]]);
  if (sig === 'ev') {
    const half = W - 0.12, em = [];
    for (let i = 0; i < 8; i++) em.push([-half + ((i + 0.5) / 8) * half * 2, 0.03, 0.36]);
    r(F, 'drl', 0, 0.03, half * 2, 0.026, em, { mid: true });
  }
  // the front indicator under the outer end of the headlamp
  const hl = F.find((l) => l.k === 'head');
  const fx = hx + 0.1, fy = hl.y - hl.h / 2 - 0.035;
  r(F, 'ind', fx, fy, 0.1, 0.035, [[fx, fy, 0.8]]);
  // ---- rear
  if (sig === 'round') for (const k of [-1, 1]) d(R, 'tail', tx + k * 0.08, 0, 0.055, [[tx + k * 0.08, 0, 0.6]]);
  else if (sig === 'bar') {
    r(R, 'tail', tx, 0.02, 0.3, 0.07, [[tx, 0.02, 0.8]]);
    const half = W - 0.36, em = [];
    for (let i = 0; i < 6; i++) em.push([-half + ((i + 0.5) / 6) * half * 2, 0.035, 0.42]);
    r(R, 'tail', 0, 0.035, half * 2, 0.03, em, { mid: true });
  } else if (sig === 'tall') {
    // upright strips at the corners, up towards the roof; inside the rounded tail (W - 0.16)
    const ox = W - 0.215;
    r(R, 'tail', ox, 0.14, 0.09, 0.5, [-0.06, 0.12, 0.3].map((k) => [ox, k, 0.5]));
  }
  else if (sig === 'ev') {
    const half = W - 0.12, em = [];
    for (let i = 0; i < 8; i++) em.push([-half + ((i + 0.5) / 8) * half * 2, 0.02, 0.42]);
    r(R, 'tail', 0, 0.02, half * 2, 0.04, em, { mid: true });
  } else if (sig === 'eco') {
    const ox = tx + 0.12;
    r(R, 'tail', ox, -0.03, 0.045, 0.22, [0.06, -0.03, -0.12].map((k) => [ox, k, 0.42]));
    r(R, 'tail', ox - 0.12, -0.12, 0.24, 0.045, [0.09, 0.18].map((k) => [ox - k, -0.12, 0.42]));
  } else if (sig === 'modern') r(R, 'tail', tx, 0.02, 0.4, 0.08, [[tx - 0.08, 0.02, 0.75], [tx + 0.1, 0.02, 0.75]]);
  else r(R, 'tail', tx, 0, 0.38, 0.13, [[tx, 0, 1]]);
  // the rear indicator under the tail lamp (inside the L on the eco)
  const ri = sig === 'eco' ? [tx + 0.02, 0.04] : [tx, -0.1];
  r(R, 'ind', ri[0], ri[1], 0.12, 0.055, [[ri[0], ri[1], 0.8]]);
  return { F, R };
}
/** For tools/carcheck.js: [which, m2 on body a, m2 on body b] of the tail lamps and the indicators, front and rear, with one signature. */
export function lampAreas(a, b, sig) {
  const sum = (body, end, k) => { const T = fitType(body); return lampSpec(sig, T.W, T.far)[end].filter((l) => l.k === k).reduce((n, l) => n + l.w * l.h * (l.sh === 'rect' ? 1 : Math.PI / 4) * (l.mid ? 1 : 2), 0); };
  return [['R', 'tail'], ['R', 'ind'], ['F', 'ind']].map(([e, k]) => [`${e === 'F' ? 'front' : 'rear'} ${k}`, sum(a, e, k), sum(b, e, k)]);
}
// which signatures carry their lamps round the corner onto the flank
const WRAP_TAIL = new Set(['std', 'modern', 'bar', 'tall']);
const WRAP_HEAD = new Set(['std', 'modern', 'bar', 'tall']);

/** The lamp line heights for a type (spike frame curves; front at -L). */
function lampLines(T) {
  if (T.far) return { hy: T.far.hy - T.lowY, ty: T.far.ty - T.lowY, hyU: T.far.hy, tyU: T.far.ty };
  const ty = Math.min(T.beltF(T.L), T.topF(T.L)) - 0.05 - 0.04; // tail lamp line
  const hy = T.top[0][1] - 0.115; // headlamp line
  return { hy: hy - T.lowY, ty: ty - T.lowY, hyU: hy, tyU: ty };
}

/** The side repeater on the front wing: metres behind the nose, and up. */
const repeater = (T) => (T.far ? T.far.rep : [1.05, 0.78]);

const emitterCache = new Map();
/** The glow emitters for one car, game frame, on the new surface. */
export function carEmitters(variant, low, sig) {
  const key = `${variant}:${low ? 'L' : ''}:${sig}`;
  if (emitterCache.has(key)) return emitterCache.get(key);
  const T = fitType(variant, low), { hy, ty } = lampLines(T), { F, R } = lampSpec(sig, T.W, T.far);
  const em = [];
  const push = (kind, x, y, end, size) => {
    const z = endZ(T, end, x, y + T.lowY) + end * 0.05;
    em.push({ kind, pos: new THREE.Vector3(x, y, z), dir: new THREE.Vector3(0, 0, end), size });
  };
  for (const [list, end, y0] of [[F, 1, hy], [R, -1, ty]]) {
    for (const l of list) {
      for (const [ex, ey, size] of l.em) {
        if (l.mid) { push(l.k, ex, y0 + ey, end, size); continue; }
        for (const sx of [1, -1]) {
          const kind = l.k === 'ind' ? (sx > 0 ? 'indL' : 'indR') : l.k;
          push(kind, sx * ex, y0 + ey, end, size);
        }
      }
    }
  }
  // side repeaters
  for (const sx of [1, -1]) {
    const [rx, ry] = repeater(T);
    em.push({ kind: sx > 0 ? 'indL' : 'indR', pos: new THREE.Vector3(sx * (T.W + 0.03), ry - T.lowY, T.len / 2 - rx), dir: new THREE.Vector3(sx, 0, 0), size: 0.5 });
  }
  if (T.far && T.far.strip) {
    const { x, y, back } = T.far.strip;
    for (let i = 0; i < 6; i++) em.push({ kind: 'tail', pos: new THREE.Vector3(-x + ((i + 0.5) / 3) * x, y - T.lowY, T.len / 2 - back - 0.05), dir: new THREE.Vector3(0, 0, -1), size: 0.42 });
  }
  emitterCache.set(key, em);
  return em;
}

// ---------------------------------------------------------------- painting
const PX = 200, EPX = 128, SW = 5.2, SH = 1.9; // side view 5.2 x 1.9 m; rear and front 2.2 m wide below it
const HW = 1.1;

export function canvas2d(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d');
}

/** The body painting of one type: col (rgb, a = not paint) and mat (r roughness, b glass). */
function paintBody(T) {
  const w = Math.round(SW * PX), h = Math.round(SH * PX);
  const col = canvas2d(w, h * 2), mat = canvas2d(w, h * 2);
  mat.fillStyle = '#4d0000';
  mat.fillRect(0, 0, w, h * 2);
  const top = T.topF, belt = T.beltF, lowY = 0; // painted in the unlowered frame
  const both = (f, c, rough, glass = 0) => {
    col.fillStyle = c;
    f(col);
    col.fill();
    mat.fillStyle = `rgb(${Math.round(rough * 255)},0,${glass ? 255 : 0})`;
    f(mat);
    mat.fill();
  };
  const poly = (ps) => (g) => { g.beginPath(); ps.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); };
  const box = (x, y, bw, bh, r) => (g) => { g.beginPath(); g.roundRect(x, y, bw, bh, r); };
  const sx = (z) => (z + SW / 2) * PX, sy = (y) => h - (y + lowY) * PX;
  if (T.far) {
    T.far.paint(farKit(T, col, mat, w, h));
    return { col, mat };
  }
  // ---- side
  const win = (z0, z1) => {
    const a = [], b = [];
    for (let i = 0; i <= 40; i++) {
      const z = z0 + ((z1 - z0) * i) / 40, B = Math.min(belt(z), top(z) - 0.035), up = B + (top(z) - B) * 0.79, lo = B + 0.03;
      if (up - lo > 0.015) { a.push([sx(z), sy(up)]); b.unshift([sx(z), sy(lo)]); }
    }
    return a.concat(b);
  };
  both(poly(win(T.a, T.c)), '#0b0e10', 0.35);
  const mid = T.a + (T.c - T.a) * 0.53;
  both(poly(win(T.a + 0.09, mid - 0.04)), '#10181c', 0.04, 1);
  both(poly(win(mid + 0.04, T.c - 0.1)), '#10181c', 0.04, 1);
  both(box(sx(-T.L), sy(0.31), 2 * T.L * PX, 0.14 * PX, 2), '#121415', 0.75); // sill
  col.strokeStyle = 'rgba(0,0,0,.75)';
  col.lineWidth = 2;
  for (const z of [T.a + 0.1, mid, Math.min(T.c - 0.15, 1.28)]) { // door shut lines
    col.beginPath();
    col.moveTo(sx(z), sy(belt(z)));
    col.quadraticCurveTo(sx(z + 0.03), sy(0.6), sx(z), sy(0.33));
    col.stroke();
  }
  for (const z of [mid - 0.16, Math.min(T.c - 0.3, 1.12)]) both(box(sx(z - 0.09), sy(belt(z) - 0.1), 0.17 * PX, 6, 3), '#22282b', 0.3); // handles
  // ---- rear (left half of the lower row) and front (right half)
  const { hyU: hy, tyU: ty } = lampLines(T);
  const RX = (x) => (x + HW) * PX, FX = (x) => (x + HW) * PX + w / 2, ry = (y) => 2 * h - y * PX;
  const [r0, r1] = T.rw;
  for (const [X, y0, y1, k] of [[RX, r0, r1, 0], [FX, T.top[2][1] + 0.07, T.rw[1] + 0.02, 1]]) {
    both(poly([[X(-0.71), ry(y0)], [X(-0.56), ry(y1)], [X(0.56), ry(y1)], [X(0.71), ry(y0)]]), '#0a0d0f', 0.3);
    both(poly([[X(-0.67), ry(y0 + 0.02)], [X(-0.54), ry(y1 - 0.02)], [X(0.54), ry(y1 - 0.02)], [X(0.67), ry(y0 + 0.02)]]), k ? '#131c20' : '#0f171b', 0.04, 1);
  }
  col.strokeStyle = 'rgba(0,0,0,.6)';
  col.lineWidth = 2;
  col.strokeRect(RX(-0.63), ry(ty + 0.17), 1.26 * PX, 0.46 * PX); // tailgate shut line
  both(box(RX(-1), ry(0.4), 2 * PX, 0.3 * PX, 3), '#141617', 0.7); // rear bumper
  both(box(RX(-0.36), ry(0.31), 0.72 * PX, 0.05 * PX, 3), '#4a4f52', 0.25);
  for (const s of [-1, 1]) both(box(RX(s * 0.72 - 0.1), ry(0.35), 0.2 * PX, 0.05 * PX, 3), '#2a0807', 0.15); // reflectors
  both(box(RX(-0.5), ry(ty + 0.07), 1.0 * PX, 0.012 * PX, 1), '#9aa3a6', 0.15); // chrome strip
  both(box(RX(-0.27), ry(PLATE.rear(ty) + 0.005), 0.54 * PX, 0.125 * PX, 4), '#1a1a18', 0.4); // plate recess
  both(box(FX(-0.58), ry(hy + 0.045), 1.16 * PX, 0.1 * PX, 5), '#0b0d0e', 0.4); // grille
  both(box(FX(-0.7), ry(0.42), 1.4 * PX, 0.17 * PX, 8), '#0d0f10', 0.6); // lower intake
  both(box(FX(-0.46), ry(hy - 0.06), 0.92 * PX, 0.012 * PX, 1), '#9aa3a6', 0.15); // chrome bar
  // the plates themselves come from the atlas (the shader fills these rectangles)
  both(box(RX(-0.26), ry(PLATE.rear(ty)), 0.52 * PX, 0.115 * PX, 4), '#e0ab12', 0.45);
  both(box(FX(-0.26), ry(PLATE.front(hy)), 0.52 * PX, 0.115 * PX, 4), '#e0ab12', 0.45);
  return { col, mat };
}
// plate tops: rear under the tail lamps, front under the grille (unlowered frame)
const PLATE = { rear: (ty) => ty - 0.085, front: (hy) => hy - 0.105 };

/**
 * What farCars.js paints with, in metres: x from the nose (across the car in the front and rear
 * views) and y up. Shapes are lists of points; `soft` draws a smooth line through them.
 */
function farKit(T, col, mat, w, h) {
  const X = (view, a) => (view === 'side' ? a - T.len / 2 + SW / 2 : view === 'rear' ? a + HW : a + HW + SW / 2) * PX;
  const Y = (view, y) => (view === 'side' ? h : 2 * h) - y * PX;
  const soften = (p, closed) => {
    const out = [], n = p.length, at = (i) => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < 8; k++) {
      const t = k / 8, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      out.push([0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3)));
    }
    if (!closed) out.push(p[n - 1]);
    return out;
  };
  const trace = (g, view, pts, closed, soft) => {
    g.beginPath();
    (soft ? soften(pts, closed) : pts).forEach(([a, y], i) => (i ? g.lineTo(X(view, a), Y(view, y)) : g.moveTo(X(view, a), Y(view, y))));
    if (closed) g.closePath();
  };
  // (a view keeps to its own part of the sheet)
  const within = (view, f) => {
    for (const g of [col, mat]) {
      g.save();
      g.beginPath();
      if (view === 'side') g.rect(0, 0, w, h); else g.rect(view === 'rear' ? 0 : w / 2, h, 2 * HW * PX, h);
      g.clip();
      g.lineJoin = 'round';
      f(g);
      g.restore();
    }
  };
  const flat = (rough, glass) => `rgb(${Math.round(rough * 255)},0,${glass ? 255 : 0})`;
  const P = {
    W: T.W,
    fill(view, pts, color, rough, soft = false, glass = false) {
      within(view, (g) => {
        g.fillStyle = g === col ? color : flat(rough, glass);
        trace(g, view, pts, true, soft);
        g.fill();
      });
    },
    /** Tinted glass, lighter towards the top (y0 to y1). */
    glass(view, pts, [hi, mid, lo], y0, y1, soft = false) {
      const c = col.createLinearGradient(0, Y(view, y1), 0, Y(view, y0));
      c.addColorStop(0, hi);
      c.addColorStop(0.5, mid);
      c.addColorStop(1, lo);
      P.fill(view, pts, c, 0.05, soft, true);
    },
    outline(view, pts, color, width, soft = false) {
      within(view, (g) => {
        g.strokeStyle = g === col ? color : flat(0.35, false);
        g.lineWidth = 2 * width * PX;
        trace(g, view, pts, true, soft);
        g.stroke();
      });
    },
    line(view, pts, color, width, soft = false) {
      within(view, (g) => {
        if (g === mat) return;
        g.strokeStyle = color;
        g.lineWidth = width * PX;
        trace(g, view, pts, false, soft);
        g.stroke();
      });
    },
    ring(x, y, rad, color, width) {
      within('side', (g) => {
        if (g === mat) return;
        g.strokeStyle = color;
        g.lineWidth = width * PX;
        g.beginPath();
        g.arc(X('side', x), Y('side', y), rad * PX, Math.PI * 0.98, Math.PI * 2.02);
        g.stroke();
      });
    },
  };
  return P;
}

/** The plate rectangles in projected texture space, for the shader. */
function plateRects(T) {
  const { hyU: hy, tyU: ty } = lampLines(T), [rear, front] = T.far ? T.far.plates : [PLATE.rear(ty), PLATE.front(hy)];
  const rect = (x0, x1, yTop) => new THREE.Vector4(x0, (yTop - 0.115) / (2 * SH), x1, yTop / (2 * SH));
  return {
    rear: rect((-0.26 + HW) / SW, (0.26 + HW) / SW, rear),
    front: rect(0.5 + (-0.26 + HW) / SW, 0.5 + (0.26 + HW) / SW, front),
  };
}

/** The lamp mask of one type and signature (see the top of this file). */
function paintLamps(T, sig) {
  const w = Math.round(SW * PX), h = Math.round(SH * PX), k = EPX / PX;
  const e = canvas2d(Math.round(w * k), Math.round(h * 2 * k));
  e.fillStyle = '#000';
  e.fillRect(0, 0, e.canvas.width, e.canvas.height);
  e.setTransform(k, 0, 0, k, 0, 0);
  const { hyU: hy, tyU: ty } = lampLines(T), { F, R } = lampSpec(sig, T.W, T.far);
  const RX = (x) => (x + HW) * PX, FX = (x) => (x + HW) * PX + w / 2, ry = (y) => 2 * h - y * PX;
  const sx = (z) => (z + SW / 2) * PX, sy = (y) => h - y * PX;
  const CODE = { tail: '#ff0000', ind: '#00ff00', head: '#0000ff', drl: '#00ffff' };
  const shape = (X, l, cx, cy, grow) => {
    e.beginPath();
    if (l.sh === 'rect') e.roundRect(X(cx - l.w / 2 - grow), ry(cy + l.h / 2 + grow), (l.w + 2 * grow) * PX, (l.h + 2 * grow) * PX, Math.min(l.w, l.h) * PX * 0.3 + grow * PX);
    else {
      const rad = (l.sh === 'ring' ? l.rad + l.t / 2 : l.w / 2) + grow;
      e.ellipse((X(cx) + X(cx)) / 2, ry(cy), rad * PX, rad * PX, 0, 0, Math.PI * 2);
    }
  };
  const draw = (list, X, y0) => {
    for (const pass of [0, 1]) { // housings first, then the lenses
      for (const l of list) {
        const xs = l.mid ? [0] : [l.x, -l.x];
        for (const x of xs) {
          const cx = l.mid ? l.x : x;
          if (pass === 0) {
            e.globalCompositeOperation = 'copy';
            e.save();
            shape(X, l, cx, y0 + l.y, l.mid ? 0.008 : 0.02);
            e.clip();
            e.fillStyle = 'rgba(0,0,0,0.5)';
            e.fillRect(0, 0, w, h * 2);
            e.restore();
            e.globalCompositeOperation = 'source-over';
            continue;
          }
          e.fillStyle = CODE[l.k];
          if (l.sh === 'ring') {
            shape(X, { ...l, sh: 'disc', w: (l.rad + l.t / 2) * 2 }, cx, y0 + l.y, 0);
            e.fill();
            e.fillStyle = 'rgba(0,0,0,0.5)';
            e.globalCompositeOperation = 'copy';
            e.save();
            shape(X, { ...l, sh: 'disc', w: (l.rad - l.t / 2) * 2 }, cx, y0 + l.y, 0);
            e.clip();
            e.fillRect(0, 0, w, h * 2);
            e.restore();
            e.globalCompositeOperation = 'source-over';
          } else {
            shape(X, l, cx, y0 + l.y, 0);
            e.fill();
          }
        }
      }
    }
  };
  // ring inner holes come before the head lens in the ring: draw rings, then the rest again
  draw(R, RX, ty);
  draw(F, FX, hy);
  if (sig === 'angel') draw(F.filter((l) => l.k === 'head'), FX, hy);
  // round the corners onto the flank (spike frame: the rear is at +z)
  const tail = R.find((l) => l.k === 'tail' && !l.mid);
  if (WRAP_TAIL.has(sig) && tail) {
    const tall = sig === 'tall';
    const y0 = ty + tail.y;
    e.fillStyle = 'rgba(0,0,0,0.5)';
    e.fillRect(sx(T.L - (tall ? 0.14 : 0.26)), sy(y0 + tail.h / 2 + 0.02), 0.6 * PX, (tail.h + 0.04) * PX);
    e.fillStyle = CODE.tail;
    e.beginPath();
    e.roundRect(sx(T.L - (tall ? 0.12 : 0.24)), sy(y0 + tail.h / 2), 0.6 * PX, tail.h * PX, 6);
    e.fill();
  }
  const head = F.find((l) => l.k === 'head');
  if (WRAP_HEAD.has(sig) && head) {
    const y0 = hy + head.y;
    e.fillStyle = 'rgba(0,0,0,0.5)';
    e.fillRect(sx(-T.L - 0.3), sy(y0 + head.h / 2 + 0.02), 0.52 * PX, (head.h + 0.04) * PX);
    e.fillStyle = CODE.head;
    e.beginPath();
    e.roundRect(sx(-T.L - 0.3), sy(y0 + head.h / 2), 0.48 * PX, head.h * PX, 6);
    e.fill();
  }
  // side repeater on the front wing
  const [rx, ry1] = repeater(T), rz = rx - T.len / 2;
  e.fillStyle = CODE.ind;
  e.beginPath();
  e.roundRect(sx(rz - 0.04), sy(ry1 + 0.015), 0.08 * PX, 0.03 * PX, 3);
  e.fill();
  return e;
}

/** 16 made-up Dutch plates in a 4x4 atlas (yellow, the blue band, sidecode-style text). */
let plateTex = null;
export function plateAtlas() {
  if (plateTex) return plateTex;
  const g = canvas2d(1024, 256), rng = mulberry32(6716);
  const L = () => 'BDFGHJKLNPRSTVXZ'[Math.floor(rng() * 16)], D = () => Math.floor(rng() * 10);
  for (let i = 0; i < 16; i++) {
    const cx = i % 4, cy = Math.floor(i / 4), x = cx * 256, y = (3 - cy) * 64;
    g.fillStyle = '#e0ab12';
    g.fillRect(x, y, 256, 64);
    g.fillStyle = '#1c3f9a';
    g.fillRect(x + 3, y + 4, 22, 56);
    g.fillStyle = '#14140f';
    g.font = '700 44px Arial';
    g.textAlign = 'center';
    const forms = [() => `${L()}${L()}-${D()}${D()}${D()}-${L()}`, () => `${D()}-${L()}${L()}${L()}-${D()}${D()}`, () => `${L()}-${D()}${D()}${D()}-${L()}${L()}`];
    g.fillText(forms[i % 3](), x + 140, y + 48);
  }
  plateTex = new THREE.CanvasTexture(g.canvas);
  plateTex.colorSpace = THREE.SRGBColorSpace;
  plateTex.anisotropy = 4;
  return plateTex;
}

const texCache = new Map();
function texOf(ctx, srgb) {
  const t = new THREE.CanvasTexture(ctx.canvas);
  t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
/** The textures of one type and signature, painted once. */
function carTextures(variant, sig) {
  const T = fitType(variant);
  const bk = `b:${variant}`;
  if (!texCache.has(bk)) {
    const { col, mat } = paintBody(T);
    texCache.set(bk, { col: texOf(col, true), mat: texOf(mat, false), plates: plateRects(T) });
  }
  const lk = `l:${variant}:${sig}`;
  if (!texCache.has(lk)) texCache.set(lk, texOf(paintLamps(T, sig), false));
  return { ...texCache.get(bk), emi: texCache.get(lk) };
}

/** Paint every body and lamp mask now, so nothing is painted while driving. */
export function paintAllCars(sigs) {
  const out = [];
  for (const variant of [...NEW_CAR_VARIANTS, ...FAR_CARS]) for (const sig of variant === 'caravan' ? ['std'] : sigs) {
    const t = carTextures(variant, sig);
    out.push(t.col, t.mat, t.emi);
  }
  out.push(plateAtlas());
  return [...new Set(out)];
}

// ---------------------------------------------------------------- material
const HEAD_COLOR = { std: 0xfff4e0, modern: 0xf2f7ff, bar: 0xf2f7ff, angel: 0xe0eaff, round: 0xffd894, eco: 0xf4f6ff, tall: 0xfff4e0, ev: 0xf0f6ff };

const GLSL = `
uniform sampler2D tCol, tEmi, tMat, tPlate;
uniform float uHead, uDrl, uTint, uSmoked, uLowRim;
uniform vec4 uArch, uPlateR, uPlateF;
uniform vec3 uCut; uniform vec2 uArchY; uniform float uDisc; // (F-48: which way a face is painted from, how high an arch is open, a smooth front disc)
uniform vec3 uTailC, uIndC, uHeadC, uDrlC;
varying vec3 vP, vN; varying float vPart, vSide; varying vec2 vWUV; varying vec4 vLamp;
vec4 cC; vec4 cE; vec3 cM; float cR; float cLens; vec4 cLamp;
bool inRect(vec2 uv, vec4 r) { return uv.x > r.x && uv.x < r.z && uv.y > r.y && uv.y < r.w; }
void project() {
  vec3 n = normalize(vN), a = abs(n); vec2 uv = vec2(-1.);
  // (how fast the place on the sheet changes follows from the place on the body, not from uv: where the
  // painting goes over from the side to the front, uv jumps, and the blurriest mip would draw a dotted line)
  vec3 dx = dFdx(vP), dy = dFdy(vP);
  bool flank = true;
  if (a.x > .62 && !(a.z > .6)) uv = vec2((vP.z + ${(SW / 2).toFixed(2)}) / ${SW.toFixed(2)}, .5 + vP.y / ${SH.toFixed(2)} * .5);
  else if (n.z > uCut.y) { flank = false; uv = vec2((vP.x + ${HW.toFixed(2)}) / ${SW.toFixed(2)}, vP.y / ${SH.toFixed(2)} * .5); }
  else if (n.z < -uCut.x) { flank = false; uv = vec2(.5 + (-vP.x + ${HW.toFixed(2)}) / ${SW.toFixed(2)}, vP.y / ${SH.toFixed(2)} * .5); }
  else if (uCut.z > .5) uv = vec2((vP.z + ${(SW / 2).toFixed(2)}) / ${SW.toFixed(2)}, .5 + vP.y / ${SH.toFixed(2)} * .5);
  cE = vec4(0., 0., 0., 1.); cM = vec3(.3, 0., 0.); cC = vec4(0.); cR = .3;
  if (uv.x < 0.) return;
  const vec2 k = vec2(1. / ${SW.toFixed(2)}, .5 / ${SH.toFixed(2)});
  vec2 gx = (flank ? dx.zy : dx.xy) * k, gy = (flank ? dy.zy : dy.xy) * k;
  cC = textureGrad(tCol, uv, gx, gy); cE = textureGrad(tEmi, uv, gx, gy); cM = textureGrad(tMat, uv, gx, gy).rgb; cR = cM.r;
  bool rp = inRect(uv, uPlateR), fp = inRect(uv, uPlateF);
  if (rp || fp) {
    vec4 r = rp ? uPlateR : uPlateF; vec2 l = (uv - r.xy) / (r.zw - r.xy);
    float cell = floor(vLamp.w + .5); vec2 c = vec2(mod(cell, 4.), floor(cell / 4.));
    cC = vec4(texture2D(tPlate, (c + clamp(l, .02, .98)) / 4.).rgb, 1.); cR = .45;
  }
}`;

/**
 * The car material: paint, glass and lamps in one. `inst`: the lamp state is the
 * per-instance aLamp attribute (tail, indL, indR, plate) and the wheels' the aRoll
 * attribute; otherwise `lamps` (an object with tail/indL/indR/head/drl materials)
 * and `roll` (a Vector3) give them, read every frame.
 */
export function carMaterial(variant, low, sig, { tint = false, color = 0xffffff, inst = true, lamps = null, plate = 0, roll = new THREE.Vector3(), lean = new THREE.Vector2() } = {}) {
  const T = fitType(variant, low);
  const tx = carTextures(variant, sig);
  const v4 = new THREE.Vector4();
  const u = {
    tCol: { value: tx.col },
    tEmi: { value: tx.emi },
    tMat: { value: tx.mat },
    tPlate: { value: plateAtlas() },
    uHead: { value: 0.8 },
    uDrl: { value: 0 },
    uTint: { value: tint ? 1 : 0 },
    uSmoked: { value: sig === 'angel' ? 1 : 0 },
    uLowRim: { value: low ? 1 : 0 },
    uLow: { value: T.lowY },
    uArch: { value: new THREE.Vector4(T.wf, T.wb, T.archY, T.archR) },
    uCut: { value: new THREE.Vector3(...(T.far ? T.far.cut : [0.28, 0.2, 0])) },
    uArchY: { value: new THREE.Vector2(...(T.far ? T.far.arch : [9, 9])) },
    uDisc: { value: (T.far && T.far.disc) || 0 },
    uPlateR: { value: tx.plates.rear },
    uPlateF: { value: tx.plates.front },
    uTailC: { value: new THREE.Color(0xff1a0a) },
    uIndC: { value: new THREE.Color(0xff8a10) },
    uHeadC: { value: new THREE.Color(HEAD_COLOR[sig] ?? HEAD_COLOR.std) },
    uDrlC: { value: new THREE.Color(0xeaf2ff) },
    uLampI: { value: v4 },
    uRollI: { value: roll },
    uLeanI: { value: lean },
  };
  if (lamps) {
    // a solo car (the player's, the cast viewer's): its lamp materials say how bright
    Object.defineProperty(u.uLampI, 'value', { get: () => v4.set(lamps.tail.emissiveIntensity, lamps.indL.emissiveIntensity, lamps.indR.emissiveIntensity, plate) });
    Object.defineProperty(u.uHead, 'value', { get: () => lamps.head.emissiveIntensity });
    Object.defineProperty(u.uDrl, 'value', { get: () => lamps.drl.emissiveIntensity });
  }
  const m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.4, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.35 });
  if (inst) m.defines.CAR_INST = m.defines.WHEEL_INST = '';
  m.userData.car = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aPart; attribute vec2 aWUV;
#ifdef CAR_INST
attribute vec4 aLamp;
#endif
uniform vec4 uLampI; uniform float uLow;
varying vec3 vP, vN; varying float vPart, vSide; varying vec2 vWUV; varying vec4 vLamp;` + WHEEL_VERT)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + WHEEL_NORMAL)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${WHEEL_BEGIN}
vPart = aPart; vWUV = aWUV; vSide = position.x;
vP = vec3(-position.x, position.y + (aPart > .5 && aPart < 1.5 ? 0. : uLow), -position.z);
vN = vec3(-normal.x, normal.y, -normal.z);
#ifdef CAR_INST
vLamp = aLamp;
#else
vLamp = uLampI;
#endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>' + WHEEL_FRAG + GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
cC = vec4(0.); cE = vec4(0., 0., 0., 1.); cM = vec3(.3, 0., 0.); cR = .3; cLens = 0.; cLamp = vec4(0.);
if (vPart > .5 && vPart < 1.5) { // wheel: tyre, and an alloy on the cap
  float d = length(vWUV); vec3 c = vec3(.012); cR = .85;
  float rim = uLowRim > .5 ? .76 : .66;
  if (d < rim) {
    float an = atan(vWUV.x, vWUV.y) - vRoll.x, sp = mix(smoothstep(.55, .8, cos(an * 5.)), .265 + .1 * cos(atan(vWUV.x, vWUV.y) * 5. - vRoll.x), spokeBlur(5.)); // (F-88: a sheen going round slowly in the blur)
    vec3 alloy = uLowRim > .5 ? vec3(.03, .032, .035) : vec3(.42, .45, .47);
    c = mix(vec3(.02), alloy, max(sp * step(.24, d), step(d, .2)));
    c = mix(c, alloy * 1.15, smoothstep(rim - .06, rim - .02, d));
    cR = .35;
  }
  cC = vec4(c, 1.);
  if (uDisc > .5 && vP.z < 0. && d < .8) { cC = d < .74 ? vec4(0.) : vec4(.02, .02, .02, 1.); cR = .3; }
} else if (vPart > 3.5) { cC = vec4(.3, .012, .01, 1.); cR = .1; cLamp = vec4(1., 0., 0., 0.); }
else if (vPart > 1.5 && vPart < 2.5) { cC = vec4(.006, .007, .008, 1.); cR = .9; }
else if (vPart < .5) {
  if (abs(vP.x) > .45 && ((vP.y < uArchY.x && distance(vP.zy, vec2(uArch.x, uArch.z)) < uArch.w) || (vP.y < uArchY.y && distance(vP.zy, vec2(uArch.y, uArch.z)) < uArch.w))) discard;
  project();
  // the dark housing round a lamp, then the lens itself
  float hous = clamp((1. - cE.a) * 2., 0., 1.);
  cC = mix(cC, vec4(.018, .019, .021, 1.), hous); cR = mix(cR, .12, hous);
  float drl = min(cE.g, cE.b), tail = cE.r, ind = max(cE.g - drl, 0.), head = max(cE.b - drl, 0.);
  cLamp = vec4(tail, ind, head, drl);
  cLens = clamp(tail + ind + head + drl, 0., 1.);
  if (cLens > .01) {
    vec3 tailL = uSmoked > .5 ? vec3(.03, .002, .003) : vec3(.3, .012, .01);
    vec3 lens = (tailL * tail + vec3(.4, .14, .01) * ind + vec3(.55, .6, .63) * head + vec3(.65, .68, .7) * drl) / max(cLens, .001);
    cC = mix(cC, vec4(lens, 1.), smoothstep(.02, .35, cLens)); cR = mix(cR, .07, cLens);
  }
  // tinted glass on the patser
  cC.rgb = mix(cC.rgb, vec3(.0035, .0035, .004), cM.b * uTint);
  cR = mix(cR, .03, cM.b * uTint);
}
diffuseColor.rgb = mix(diffuseColor.rgb, cC.rgb, cC.a);
if (vPart < .5 || vPart > 2.5) diffuseColor.rgb *= smoothstep(.1, .42, vP.y) * .55 + .45;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, cR, cC.a);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * (1. - cC.a);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += uTailC * cLamp.x * vLamp.x + uIndC * cLamp.y * (vSide > 0. ? vLamp.y : vLamp.z) + uHeadC * cLamp.z * uHead + uDrlC * cLamp.w * uDrl;`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
material.clearcoat *= mix(1., step(cR, .32), cC.a);`);
  };
  m.customProgramCacheKey = () => (inst ? 'flowcar-inst' : 'flowcar');
  return m;
}

// ---------------------------------------------------------------- contact shadow
let shadowMat = null;
/** A soft dark patch under a car; fades out by 150 m. Instanced or not. */
export function contactShadowMaterial() {
  if (shadowMat) return shadowMat;
  const g = canvas2d(128, 128);
  g.filter = 'blur(10px)';
  g.fillStyle = '#000';
  g.fillRect(26, 18, 76, 92);
  const t = new THREE.CanvasTexture(g.canvas);
  shadowMat = new THREE.ShaderMaterial({
    uniforms: { tS: { value: t } },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: `varying vec2 vUv; varying float vFade;
      void main() {
        vUv = uv;
        vec4 p = vec4(position, 1.);
        #ifdef USE_INSTANCING
        p = instanceMatrix * p;
        #endif
        vec4 w = modelMatrix * p;
        vFade = 1. - smoothstep(110., 150., distance(w.xyz, cameraPosition));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform sampler2D tS; varying vec2 vUv; varying float vFade;
      void main() { gl_FragColor = vec4(0., 0., 0., texture2D(tS, vUv).a * .82 * vFade); }`,
  });
  return shadowMat;
}
let shadowGeo = null;
export function contactShadowGeometry() {
  if (!shadowGeo) {
    shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    shadowGeo.translate(0, 0.025, 0);
  }
  return shadowGeo;
}
/** The patch's scale for one variant: a little wider and longer than the car. */
export function shadowScale(variant) {
  const T = fitType(variant);
  return [T.W * 2.5, T.len * 1.12];
}

// ---------------------------------------------------------------- a solo car
/**
 * One car as ordinary meshes (the player's, the cast viewer's): the near body, its
 * own material (lamps read from `lamps`) and a contact shadow.
 */
export function makeSoloCar(variant, low, sig, { color, tint = false, lamps, plate = 0, roll, lean }) {
  const g = new THREE.Group();
  const mat = carMaterial(variant, low, sig, { color, tint, inst: false, lamps, plate, roll, lean });
  const body = new THREE.Mesh(carGeometry(variant, low, 'near'), mat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const sh = new THREE.Mesh(contactShadowGeometry(), contactShadowMaterial());
  const [sw, sl] = shadowScale(variant);
  sh.scale.set(sw, 1, sl);
  sh.renderOrder = 2;
  g.add(sh);
  return { group: g, material: mat, body };
}

/** Signatures a passenger car can carry (archetypes.js). */
export const CAR_SIGS = ['std', 'modern', 'bar', 'angel', 'round', 'eco', 'tall', 'ev'];
