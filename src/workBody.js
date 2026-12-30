// F-67 slice 2: vans, lorries, their trailers and the caravan, in the passenger
// cars' style (carBody.js).
//
// A vehicle is a few lofted boxes with rounded edges (`roundedBox`), wheels, a dark
// chassis and the odd trim part, merged into one geometry with one material, so a
// kind is one draw. Windows, doors, grilles, hinges, straps and plates are painted on
// canvases (one set per kind) and projected onto the body from the side, the front
// and the back. The lamps are a mask on the same projection:
//   emi.r tail   emi.g indicator   emi.b head   emi.r+g marker   emi.r+b reflector
//   emi.a 0.5    the dark lamp housing round a lens
// Left and right indicators follow from the side of the vehicle the pixel is on.
//
// Trailers and boxes stay flat-sided, because the real ones are; the cabs and the van
// are rounded. Commercial paint is flatter than car paint (no clearcoat): a big glossy
// rear would mirror your own headlights straight back.
//
// Model space as everywhere in the game: +Z forward, +Y up, +X = LEFT side.
// A trailer's origin is its king pin (the caravan's: its hitch), as before.
import * as THREE from 'three';
import { HITCH } from './variants.js';
import { BLUE } from './farCars.js';
import { FAR_LORRIES, farTrailer, farLorryInfo, buildFarLorry, paintFarLorry, farLorryLamps, farLorryShadow, farLorrySide } from './farLorries.js';
import {
  L, P_BODY, P_WHEEL, P_DARK, P_PAINT, P_BODY2, P_TRIM, P_CHROME, P_PAINT2,
  P_THIGH_L, P_SHIN_L, P_THIGH_R, P_SHIN_R, P_SKIN, P_HEADLAMP, P_SHOE_L, P_SHOE_R, P_TAILLAMP, P_BEACON,
} from './workParts.js';
import { curve, canvas2d, plateAtlas, contactShadowGeometry, contactShadowMaterial, setWheelbase, WHEEL_VERT, WHEEL_NORMAL, WHEEL_BEGIN, WHEEL_FRAG } from './carBody.js';

/** The kinds drawn here: a van (plain or the bestelbus with its rack), the lorry's
 * tractor and its three trailers, the rigid lorry, and the caravan behind its car.
 * `van:far`: the future's container van; FAR_LORRIES: its lorries (F-48). */
export const WORK_KINDS = ['van', 'van:rack', 'van:camper', 'van:far', 'van:far:rack', 'van:far:camper', 'tractor', 'rigid', 'trailer:box', 'trailer:curtain', 'trailer:reefer', 'trailer:caravan', 'bike', 'farm', 'trailer:tipper', ...FAR_LORRIES];

/** The articulation (variants.js: the crash bodies use it too, without Three.js). */
export { HITCH };

/**
 * The two parts a vehicle is drawn as, which go together: { front, trailer }. `pick` is its vehicles.js pick, `far`
 * asks for the far land's. A front that is a car is null here, and so is a trailer it does not have; a trailer
 * without a far form keeps today's.
 */
export function kindsOf(variant, sig, pick, plate, far = false, camper = false) {
  const t = pick.trailerKind;
  return {
    front: frontKind(variant, sig, far, t, camper),
    trailer: t ? (far && farTrailer(t, plate)) || `trailer:${t}` : null,
  };
}

/** The kind for a vehicle's front body (cars are not drawn here). `far`: as it looks in the far land. */
export function frontKind(variant, sig, far = false, trailerKind = null, camper = false) {
  if (variant === 'van') return camper ? (far ? 'van:far:camper' : 'van:camper') : (far ? 'van:far' : 'van') + (sig === 'rack' ? ':rack' : '');
  if (variant === 'truck') return !far ? 'tractor' : trailerKind === 'curtain' ? 'tractor:low' : 'tractor:far';
  if (variant === 'rigid') return far ? 'rigid:far' : 'rigid';
  if (variant === 'bike') return 'bike';
  if (variant === 'tractor' || variant === 'tractorcart') return 'farm';
  return null;
}

// c: segments in a rounded long edge, e: in a rounded end, step: metres between
// sections; small parts (mirrors, the caravan's drawbar cover) take `small`, and are
// plain boxes far away.
const LOD = {
  near: { c: 3, e: 3, step: 0.35, wheel: 16, small: { c: 2, e: 1, step: 9 } },
  far: { c: 1, e: 1, step: 1.5, wheel: 8, small: null },
};

// ---------------------------------------------------------------- geometry
const fn = (v) => (typeof v === 'function' ? v : () => v);
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** A closed ring round a rounded rectangle, counter-clockwise seen from the front. */
function ring(w, b, t, rt, rb, nc) {
  t = Math.max(t, b + 0.01);
  rt = Math.max(0.002, Math.min(rt, w * 0.95, (t - b) * 0.48));
  rb = Math.max(0.002, Math.min(rb, w * 0.95, (t - b) * 0.48));
  const pts = [[0, b]];
  const eps = Math.min(0.015, (t - b - rt - rb) * 0.2, (w - Math.max(rt, rb)) * 0.2);
  const arc = (cx, cy, r, a0, a1) => {
    for (let k = 0; k <= nc; k++) {
      const a = a0 + ((a1 - a0) * k) / nc;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  // a point just off each arc keeps the flat sides flat-shaded
  pts.push([w - rb - eps, b]);
  arc(w - rb, b + rb, rb, -Math.PI / 2, 0);
  pts.push([w, b + rb + eps], [w, t - rt - eps]);
  arc(w - rt, t - rt, rt, 0, Math.PI / 2);
  pts.push([w - rt - eps, t], [-(w - rt - eps), t]);
  arc(-(w - rt), t - rt, rt, Math.PI / 2, Math.PI);
  pts.push([-w, t - rt - eps], [-w, b + rb + eps]);
  arc(-(w - rb), b + rb, rb, Math.PI, Math.PI * 1.5);
  pts.push([-(w - rb - eps), b]);
  return pts;
}

/**
 * A box lofted along z with rounded long edges and rounded ends.
 *   z0, z1          its ends (z0 < z1)
 *   w, y0, y1       half width, bottom and top: numbers or functions of z
 *   rTop, rBot      the radii of the long edges
 *   e0, e1          the radius each end rounds over; k0, k1 how much of it the
 *                   [side, top, bottom] take (a caravan's nose rounds at the top)
 *   at              extra z stations (where a profile turns)
 *   deform(v)       moves a vertex [x, y, z] before the normals are taken
 * Returns { tube, cap0, cap1 } so the ends can be a different part.
 */
function roundedBox(o, d) {
  const W = fn(o.w), Y0 = fn(o.y0), Y1 = fn(o.y1);
  const e0 = o.e0 ?? 0, e1 = o.e1 ?? 0, k0 = o.k0 || [1, 1, 1], k1 = o.k1 || [1, 1, 1];
  let zs = [];
  for (let i = 0; i <= d.e; i++) zs.push(o.z0 + e0 * (1 - Math.cos(((i / d.e) * Math.PI) / 2)));
  const m0 = o.z0 + e0, m1 = o.z1 - e1;
  const n = Math.max(1, Math.ceil((m1 - m0) / d.step));
  for (let i = 1; i < n; i++) zs.push(m0 + ((m1 - m0) * i) / n);
  if (e0 > 0) zs.push(m0 + 0.02);
  if (e1 > 0) zs.push(m1 - 0.02);
  for (const z of o.at || []) if (z > m0 && z < m1) zs.push(z);
  for (let i = d.e; i >= 0; i--) zs.push(o.z1 - e1 * (1 - Math.cos(((i / d.e) * Math.PI) / 2)));
  zs.sort((a, b) => a - b);
  zs = zs.filter((z, i) => i === 0 || z - zs[i - 1] > 1e-4);
  const shrink = (z) => {
    const a = z - o.z0, b = o.z1 - z;
    if (a < e0) { const s = e0 - Math.sqrt(Math.max(0, e0 * e0 - (e0 - a) ** 2)); return [s * k0[0], s * k0[1], s * k0[2]]; }
    if (b < e1) { const s = e1 - Math.sqrt(Math.max(0, e1 * e1 - (e1 - b) ** 2)); return [s * k1[0], s * k1[1], s * k1[2]]; }
    return [0, 0, 0];
  };
  const rings = zs.map((z) => {
    const [sw, st, sb] = shrink(z);
    return ring(W(z) - sw, Y0(z) + sb, Y1(z) - st, o.rTop ?? 0.05, o.rBot ?? 0.03, d.c);
  });
  const M = rings[0].length;
  const tube = { pos: [], idx: [] };
  const ox = o.x ?? 0;
  rings.forEach((r, i) => r.forEach(([x, y]) => tube.pos.push(x + ox, y, zs[i])));
  for (let i = 0; i < zs.length - 1; i++) {
    for (let j = 0; j < M; j++) {
      const a = i * M + j, b = i * M + ((j + 1) % M), c = (i + 1) * M + j, dd = (i + 1) * M + ((j + 1) % M);
      tube.idx.push(a, b, c, b, dd, c);
    }
  }
  const cap = (r, z, front) => {
    const g = { pos: [], idx: [] };
    let cy = 0;
    for (const [, y] of r) cy += y / r.length;
    g.pos.push(ox, cy, z);
    for (const [x, y] of r) g.pos.push(x + ox, y, z);
    for (let j = 0; j < M; j++) {
      const a = 1 + j, b = 1 + ((j + 1) % M);
      if (front) g.idx.push(0, a, b); else g.idx.push(0, b, a);
    }
    return g;
  };
  const out = { tube, cap0: cap(rings[0], zs[0], false), cap1: cap(rings[rings.length - 1], zs[zs.length - 1], true) };
  const res = {};
  for (const [k, g] of Object.entries(out)) {
    if (o.deform) {
      const v = [0, 0, 0];
      for (let i = 0; i < g.pos.length; i += 3) {
        v[0] = g.pos[i]; v[1] = g.pos[i + 1]; v[2] = g.pos[i + 2];
        o.deform(v);
        g.pos[i] = v[0]; g.pos[i + 1] = v[1]; g.pos[i + 2] = v[2];
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
    geo.setIndex(g.idx);
    geo.computeVertexNormals();
    res[k] = geo;
  }
  return res;
}

class Acc {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.part = [];
    this.wuv = [];
    this.axle = [];
    this.idx = [];
  }
  /** `wheel`: it turns about this axle (F-36, see carBody.js); `disc`: its cap has the painted rim. */
  add(geo, part, wheel = null, disc = !!wheel) {
    if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const p = geo.attributes.position, n = geo.attributes.normal, base = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nrm.push(n.getX(i), n.getY(i), n.getZ(i));
      this.part.push(part);
      if (disc && Math.abs(n.getX(i)) > 0.9) this.wuv.push((p.getY(i) - wheel.y) / wheel.r, (p.getZ(i) - wheel.z) / wheel.r);
      else this.wuv.push(2, 2);
      if (wheel) this.axle.push(wheel.x, wheel.z, wheel.r, wheel.steers ? 1 : 0);
      else this.axle.push(0, 0, 0, 0);
    }
    const ix = geo.index;
    for (let i = 0; i < ix.count; i++) this.idx.push(base + ix.getX(i));
    return this;
  }
  rbox(o, d, part, capParts = null) {
    const g = roundedBox(o, d);
    this.add(g.tube, part);
    this.add(g.cap0, capParts ? capParts[0] : part);
    this.add(g.cap1, capParts ? capParts[1] : part);
    return this;
  }
  /** A small rounded part: a plain box far away. Numbers only (no profiles). */
  sbox(o, d, part) {
    if (d.small) return this.rbox(o, d.small, part);
    return this.box(part, 2 * o.w, o.y1 - o.y0, o.z1 - o.z0, o.x ?? 0, (o.y0 + o.y1) / 2, (o.z0 + o.z1) / 2);
  }
  box(part, w, h, dz, x, y, z) {
    const g = new THREE.BoxGeometry(w, h, dz);
    g.translate(x, y, z);
    return this.add(g, part);
  }
  wheel(d, x, y, z, r, w) {
    const g = new THREE.CylinderGeometry(r, r, w, d.wheel, 1);
    g.rotateZ(Math.PI / 2);
    g.translate(x, y, z);
    return this.add(g, P_WHEEL, { x, y, z, r, steers: z > 0 }); // (a trailer's are all behind its hitch)
  }
  /** A bar from a to b, w wide (sideways) and t thick. */
  bar(part, a, b, w, t = w, wheel = null) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const g = new THREE.BoxGeometry(w, t, Math.hypot(...d));
    g.lookAt(new THREE.Vector3(...d));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return this.add(g, part, wheel, false);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 1));
    g.setAttribute('aWUV', new THREE.Float32BufferAttribute(this.wuv, 2));
    g.setAttribute('aWheel', new THREE.Float32BufferAttribute(this.axle, 4));
    setWheelbase(g);
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// ---- the van: 5.9 x 2.0 m, roof at 2.5 m
const VAN = { f: 2.95, r: -2.95, w: 1.0 };
const vanTop = curve([[-2.9, 2.47], [0.4, 2.5], [1.45, 2.49], [1.65, 2.38], [2.33, 1.24], [2.7, 1.07], [2.95, 1.0]]);
function buildVan(A, d, rack) {
  const { f, r, w } = VAN;
  A.rbox({
    z0: r + 0.05, z1: f - 0.04, w: (z) => w - 0.05 * smooth(f - 1.6, f, z), y0: 0.3, y1: vanTop,
    rTop: 0.17, rBot: 0.06, e0: 0.05, e1: 0.14, k1: [1, 0.6, 0.4], at: [1.45, 1.65, 2.33, 2.7],
  }, d, P_BODY);
  A.box(P_DARK, 1.8, 0.55, 5.0, 0, 0.5, 0); // the wheel wells
  A.sbox({ z0: r, z1: r + 0.14, w: w - 0.02, y0: 0.26, y1: 0.44, rTop: 0.03, rBot: 0.03, e0: 0.03 }, d, P_TRIM); // rear bumper
  A.sbox({ z0: f - 0.2, z1: f, w: w - 0.04, y0: 0.24, y1: 0.45, rTop: 0.04, rBot: 0.03, e1: 0.06 }, d, P_TRIM); // front bumper
  for (const s of [1, -1]) {
    A.sbox({ z0: f - 1.12, z1: f - 1.0, w: 0.09, y0: 1.32, y1: 1.58, rTop: 0.03, rBot: 0.03, e0: 0.02, e1: 0.03, x: s * (w + 0.06) }, d, P_TRIM); // mirror
    A.wheel(d, s * (w - 0.15), 0.34, f - 0.85, 0.34, 0.24);
    A.wheel(d, s * (w - 0.15), 0.34, r + 1.15, 0.34, 0.24);
  }
  if (rack) buildRack(A, 5.9 - 1.7);
}
/** The bestelbus tells, readable from behind: a roof rack `rl` long, and a ladder past the back. */
function buildRack(A, rl) {
  const { r, w } = VAN;
  {
    const H = 2.5, rz = r + rl / 2 + 0.1;
    for (const s of [1, -1]) {
      A.box(P_TRIM, 0.06, 0.06, rl, s * (w - 0.1), H + 0.2, rz);
      for (let i = 0; i < 4; i++) A.box(P_TRIM, 0.05, 0.2, 0.05, s * (w - 0.1), H + 0.1, r + 0.2 + (i * (rl - 0.3)) / 3);
    }
    for (let i = 0; i < 4; i++) A.box(P_TRIM, 2 * w - 0.2, 0.05, 0.06, 0, H + 0.22, r + 0.2 + (i * (rl - 0.3)) / 3);
    const ll = rl + 0.1, lz = r - 0.3 + ll / 2;
    for (const lx of [0.42, 0.02]) A.box(P_CHROME, 0.05, 0.05, ll, lx, H + 0.29, lz);
    for (let i = 0; i < 10; i++) A.box(P_CHROME, 0.4, 0.03, 0.035, 0.22, H + 0.29, r - 0.2 + (i * (ll - 0.3)) / 9);
  }
}

// ---- F-48: the future's container van, at the van's size. Places are metres from the nose, as in
// mockups/F-48-future-cars.html: a low cab with a pointed nose, a ribbed fairing over it, and a box
// with its lower edge cut in, in a dark frame. The box takes the second paint.
const FAR_VAN = { box: 2.14, wheels: [0.95, 4.75], wr: 0.36 };
function buildFarVan(A, d, rack) {
  const q0 = d.small ? d : { ...d, step: 9 }; // (from afar the long pieces need no sections in between)
  const { f, r, w } = VAN, z = (x) => f - x, V = FAR_VAN;
  const along = (pts) => curve(pts.map(([x, y]) => [z(x), y]).reverse());
  const cab = along([[0, 0.72], [0.1, 0.84], [0.36, 0.97], [1.0, 1.66], [1.12, 1.71], [2.0, 1.78]]);
  A.rbox({
    z0: z(2.02), z1: f, w: (q) => 0.97 - 0.13 * smooth(f - 1.0, f, q), y0: (q) => 0.3 + 0.12 * smooth(f - 0.35, f, q), y1: cab,
    rTop: 0.1, rBot: 0.06, e1: 0.1, k1: [1, 0.5, 0.5], at: [0.1, 0.36, 1.0, 1.12].map(z),
    deform: (v) => { if (v[1] > 0.95) v[0] *= 1 - 0.2 * Math.min(1, (v[1] - 0.95) / 0.75); }, // the cab leans in
  }, q0, P_BODY);
  A.box(P_DARK, 1.5, 0.45, 1.5, 0, 0.55, z(1.2)); // inside the front arches
  // the frame: under the box, behind the cab, and the beam at the back that carries the lamps
  A.box(P_DARK, 1.86, 0.36, 3.7, 0, 0.52, z(3.95));
  A.box(P_DARK, 1.8, 1.5, 0.16, 0, 1.2, z(2.08));
  A.sbox({ z0: r, z1: r + 0.16, w: w - 0.04, y0: 0.33, y1: 0.67, rTop: 0.02, rBot: 0.02, e0: 0.02 }, d, P_TRIM);
  // the box: straight above, cut in below
  const b0 = z(5.86), b1 = z(V.box);
  A.rbox({ z0: b0, z1: b1, w, y0: 1.0, y1: 2.44, rTop: 0.02, rBot: 0.004, e0: d.small ? 0.02 : 0, e1: d.small ? 0.02 : 0 }, q0, P_BODY2, [P_BODY2, P_PAINT2]);
  A.rbox({
    z0: b0, z1: b1, w, y0: 0.66, y1: 1.02, rTop: 0.004, rBot: 0.004,
    deform: (v) => { const k = Math.max(0, 1 - (v[1] - 0.66) / 0.36); v[0] *= 1 - 0.14 * k; v[2] += (v[2] < (b0 + b1) / 2 ? 0.2 : -0.24) * k; },
  }, q0, P_BODY2, [P_BODY2, P_PAINT2]);
  A.sbox({ z0: r + 0.02, z1: b1 + 0.04, w: w - 0.002, y0: 2.4, y1: 2.5, rTop: 0.03, rBot: 0.02, e0: 0.02, e1: 0.02 }, d, P_CHROME); // the rail
  // the fairing, from the box down over the cab: ribbed, with raised edges
  const roof = along([[0.92, 1.62], [1.15, 1.8], [1.6, 1.99], [1.95, 2.33], [2.14, 2.46]]);
  const wide = (q) => 0.94 - 0.18 * smooth(z(2.1), z(0.95), q);
  const under = (q) => Math.min(cab(q) - 0.03, roof(q) - 0.04);
  const steps = (d.small ? [1.15, 1.35, 1.6, 1.78, 1.95] : [1.6]).map(z);
  A.rbox({ z0: z(2.14), z1: z(0.92), w: wide, y0: under, y1: roof, rTop: 0.02, rBot: 0.01, at: steps }, q0, P_CHROME);
  for (const s of [1, -1]) {
    if (d.small) A.rbox({
      z0: z(2.14), z1: z(0.96), w: 0.035, y0: under, y1: (q) => roof(q) + 0.06, rTop: 0.02, rBot: 0.01, at: steps,
      deform: (v) => { v[0] += s * (wide(v[2]) - 0.03); },
    }, d, P_CHROME);
    A.sbox({ z0: z(1.3), z1: z(1.18), w: 0.09, y0: 1.08, y1: 1.32, rTop: 0.03, rBot: 0.03, e0: 0.02, e1: 0.03, x: s * (w + 0.06) }, d, P_TRIM); // mirror
    V.wheels.forEach((x) => A.wheel(d, s * (w - 0.17), V.wr, z(x), V.wr, 0.24));
  }
  if (d.small) for (const x of [1.25, 1.45, 1.65, 1.8, 1.93, 2.05]) A.box(P_TRIM, 2 * wide(z(x)) - 0.16, 0.02, 0.03, 0, roof(z(x)) + 0.004, z(x));
  if (rack) buildRack(A, 3.55);
}

// ---- F-48 build C: the camper, today's and the far land's, at a van's 5.9 x 2.0 m. Places are
// metres from the nose, x, and up, y, as in mockups/F-48-future-freight.html.
const CAMPER = { today: [0.9, 4.55], far: [0.95, 4.65] };

/** The two bicycles across the back of a camper, axles at height y (one for both). */
function rackBikes(A, d, y) {
  const zr = VAN.r; // the back of the camper
  [0.12, 0.26].forEach((dz, i) => {
    const z = zr - dz, part = [P_PAINT2, P_CHROME][i];
    if (!d.small) { // far away: two flat wheels and a bar each
      for (const s of [1, -1]) A.box(P_DARK, 0.62, 0.62, 0.04, s * 0.52, y, z);
      A.box(part, 1.04, 0.06, 0.04, 0, y + 0.2, z);
      return;
    }
    const near = d.wheel > 10;
    for (const s of [1, -1]) {
      const g = new THREE.TorusGeometry(0.31, 0.022, near ? 5 : 3, near ? 22 : 10);
      g.translate(s * 0.52, y, z);
      A.add(g, P_DARK);
    }
    const Lw = [-0.52, y, z], Rw = [0.52, y, z], B = [-0.06, y - 0.02, z], T = [-0.14, y + 0.42, z], H = [0.36, y + 0.44, z];
    for (const [a, b] of [[Lw, T], [T, H], [H, B], [B, Lw], [[0.3, y + 0.62, z], Rw]]) A.bar(part, a, b, 0.04, 0.04);
    A.bar(part, [-0.18, y + 0.54, z], B, 0.04, 0.04);
    A.box(P_DARK, 0.26, 0.05, 0.09, -0.2, y + 0.56, z); // saddle
    A.box(P_DARK, 0.28, 0.05, 0.05, 0.22, y + 0.63, z); // handlebar
  });
  for (const dy of [-0.22, 0.22]) A.box(P_TRIM, 1.56, 0.05, 0.05, 0, y + dy, zr - 0.04); // the two bars of the rack
}

function buildCamper(A, d) {
  const { f, r, w } = VAN, z = (x) => f - x;
  const along = (pts) => curve(pts.map(([x, y]) => [z(x), y]).reverse());
  const cabTop = along([[0, 0.95], [0.7, 1.18], [1.2, 1.85], [2.2, 1.85]]);
  A.rbox({
    z0: z(2.2), z1: f, w: 0.95, y0: 0.32, y1: cabTop,
    rTop: 0.17, rBot: 0.06, e0: 0.05, e1: 0.14, k1: [1, 0.6, 0.4], at: [z(1.2), z(0.7), z(0.25), z(0.62)],
  }, d, P_BODY);
  A.rbox({ z0: z(5.9), z1: z(2.1), w, y0: 0.4, y1: 2.55, rTop: 0.1, rBot: 0.05, e0: 0.06, e1: 0.04, k0: [1, 1, 0.5] }, d, P_BODY); // the living box
  const bedBot = along([[0.82, 2.0], [1.15, 1.8], [2.15, 1.75]]), bedTop = along([[0.82, 2.2], [1.0, 2.42], [1.4, 2.55], [2.15, 2.55]]);
  A.rbox({ z0: z(2.15), z1: z(0.82), w, y0: bedBot, y1: bedTop, rTop: 0.08, rBot: 0.05, e1: 0.15, k1: [0.4, 1, 0.6], at: [z(1.4), z(1.15), z(1.0)] }, d, P_BODY); // the bed over the cab
  A.box(P_DARK, 1.8, 0.55, 5.0, 0, 0.5, 0); // the wheel wells
  A.sbox({ z0: r, z1: r + 0.14, w: w - 0.02, y0: 0.26, y1: 0.44, rTop: 0.03, rBot: 0.03, e0: 0.03 }, d, P_TRIM); // rear bumper
  A.sbox({ z0: f - 0.2, z1: f, w: w - 0.04, y0: 0.24, y1: 0.45, rTop: 0.04, rBot: 0.03, e1: 0.06 }, d, P_TRIM); // front bumper
  for (const s of [1, -1]) {
    A.sbox({ z0: f - 1.12, z1: f - 1.0, w: 0.09, y0: 1.32, y1: 1.58, rTop: 0.03, rBot: 0.03, e0: 0.02, e1: 0.03, x: s * (0.95 + 0.06) }, d, P_TRIM); // mirror
    for (const x of CAMPER.today) A.wheel(d, s * (w - 0.15), 0.34, z(x), 0.34, 0.24);
  }
  rackBikes(A, d, 1.42);
}

function buildFarCamper(A, d) {
  const { f, w } = VAN, z = (x) => f - x;
  const along = (pts) => curve(pts.map(([x, y]) => [z(x), y]).reverse());
  const top = along([[0, 0.68], [0.1, 0.78], [0.6, 1.12], [1.15, 1.62], [1.75, 2.1], [2.3, 2.36], [2.6, 2.42], [5.3, 2.42], [5.68, 2.05], [5.9, 1.3]]);
  A.rbox({
    z0: z(5.9), z1: f, w: (q) => w - 0.1 * smooth(f - 1.0, f, q), y0: 0.34, y1: top,
    rTop: 0.2, rBot: 0.06, e0: 0.05, e1: 0.08, k0: [1, 0.8, 0.6], k1: [0.6, 1, 1],
    deform: (v) => { if (v[1] > 1.05) v[0] *= 1 - 0.24 * Math.min(1, (v[1] - 1.05) / 1.37); }, // the sides lean in
    at: [0.1, 0.6, 1.15, 1.75, 2.3, 2.6, 5.3, 5.68].map(z),
  }, d, P_BODY);
  A.box(P_DARK, 1.6, 0.42, 4.6, 0, 0.52, 0.15); // inside both arches
  for (const s of [1, -1]) {
    A.bar(P_TRIM, [s * 0.55, 2.46, z(5.1)], [s * 0.55, 2.46, z(3.0)], 0.05, 0.06); // roof rails
    for (const x of CAMPER.far) A.wheel(d, s * (w - 0.17), 0.35, z(x), 0.35, 0.24);
  }
  for (const [a, b] of [[1.5, 4.1], [5.2, 5.9]]) A.box(P_TRIM, 2 * w + 0.004, 0.17, b - a, 0, 0.385, (z(a) + z(b)) / 2); // sills
  rackBikes(A, d, 1.66);
}

// ---- a lorry's cab, its front at fz (the tractor's and the rigid's)
function buildCab(A, d, fz, w) {
  const z0 = fz - 2.3;
  // the windscreen leans back, more towards the roof
  const lean = (v) => {
    if (v[1] > 2.2) v[2] -= 0.2 * ((v[1] - 2.2) / 1.65) ** 1.4 * smooth(z0 + 1.0, fz, v[2]);
  };
  A.rbox({ z0, z1: fz - 0.03, w: (z) => w - 0.03 * smooth(fz - 0.8, fz, z), y0: 0.7, y1: 3.85, rTop: 0.22, rBot: 0.04, e0: 0.05, e1: 0.14, k1: [1, 1, 0.3], deform: lean }, d, P_BODY);
  A.box(P_DARK, 2 * w - 0.2, 0.5, 2.1, 0, 0.95, z0 + 1.15); // inside the arches
  A.sbox({ z0: fz - 0.35, z1: fz, w: w - 0.01, y0: 0.5, y1: 0.78, rTop: 0.03, rBot: 0.03, e1: 0.05 }, d, P_TRIM); // bumper
  A.box(P_TRIM, 2 * w - 0.12, 0.07, 0.28, 0, 3.62, fz - 0.21); // sun visor
  for (const s of [1, -1]) {
    // mirror arms and the two mirrors
    A.box(P_TRIM, 0.26, 0.04, 0.04, s * (w + 0.11), 2.95, fz - 0.42);
    A.box(P_TRIM, 0.26, 0.04, 0.04, s * (w + 0.11), 2.3, fz - 0.42);
    A.sbox({ z0: fz - 0.52, z1: fz - 0.32, w: 0.06, y0: 2.4, y1: 2.9, rTop: 0.03, rBot: 0.03, e0: 0.02, e1: 0.04, x: s * (w + 0.25) }, d, P_TRIM);
    A.sbox({ z0: fz - 0.5, z1: fz - 0.34, w: 0.06, y0: 2.05, y1: 2.3, rTop: 0.03, rBot: 0.03, e0: 0.02, e1: 0.03, x: s * (w + 0.25) }, d, P_TRIM);
  }
}

function buildTractor(A, d) {
  const fz = 3.05, w = 1.24, z0 = fz - 2.3;
  buildCab(A, d, fz, w);
  // the roof fairing, over the trailer's front
  A.rbox({ z0: z0 + 0.15, z1: fz - 0.62, w: w - 0.07, y0: 3.8, y1: (z) => 4.5 - 0.42 * smooth(z0, fz - 0.62, z), rTop: 0.22, rBot: 0.02, e0: 0.04, e1: 0.3, k1: [0.25, 0.8, 0] }, d, P_PAINT);
  A.box(P_DARK, 1.0, 0.35, 5.6, 0, 0.85, -0.1); // chassis
  A.box(P_DARK, 0.9, 0.12, 1.2, 0, 1.15, -1.4); // fifth wheel
  for (const s of [1, -1]) {
    const tank = new THREE.CylinderGeometry(0.3, 0.3, 1.0, d.wheel > 10 ? 14 : 8, 1);
    tank.rotateX(Math.PI / 2);
    tank.translate(s * 0.95, 0.82, 0.2);
    A.add(tank, P_CHROME);
    A.wheel(d, s * 1.02, 0.52, 2.15, 0.52, 0.32);
    A.wheel(d, s * 0.98, 0.52, -1.45, 0.52, 0.5);
    A.box(P_TRIM, 0.56, 0.06, 1.3, s * 0.98, 1.08, -1.45); // mudguard
  }
}

function buildRigid(A, d) {
  const L = 10.2, fz = L / 2, rz = -L / 2;
  buildCab(A, d, fz, 1.225);
  const bf = fz - 2.45;
  // the box: flat-sided, its front not painted (it stands behind the cab)
  A.rbox({ z0: rz, z1: bf, w: 1.25, y0: 1.15, y1: 3.9, rTop: 0.05, rBot: 0.03, e0: 0.03, e1: 0.03 }, d, P_BODY2, [P_BODY2, P_PAINT2]);
  A.box(P_DARK, 1.0, 0.35, L - 1.0, 0, 0.85, 0);
  A.box(P_DARK, 2.3, 0.2, bf - rz - 0.2, 0, 1.06, (bf + rz) / 2);
  for (const s of [1, -1]) {
    A.wheel(d, s * 1.0, 0.5, fz - 1.0, 0.5, 0.32);
    A.wheel(d, s * 0.98, 0.5, rz + 2.6, 0.5, 0.5);
    A.box(P_TRIM, 0.04, 0.28, 4.6, s * 1.19, 0.84, 0.4); // side guard
    A.box(P_TRIM, 0.56, 0.06, 1.3, s * 0.98, 1.04, rz + 2.6); // mudguard
  }
  rearGear(A, d, rz);
}

/** The light bar and the underrun bar under a box's rear (the lamps are painted on the bar). */
function rearGear(A, d, rz) {
  A.sbox({ z0: rz, z1: rz + 0.1, w: 1.25, y0: 0.72, y1: 0.94, rTop: 0.02, rBot: 0.02, e0: 0.015 }, d, P_TRIM);
  A.box(P_TRIM, 2.3, 0.16, 0.12, 0, 0.56, rz + 0.12);
  for (const s of [1, -1]) A.box(P_DARK, 0.08, 0.36, 0.08, s * 0.7, 0.8, rz + 0.18);
}

const TRAILER = { z0: -12.35, z1: 1.2, w: 1.275, y0: 1.25, y1: 4.0 };
function buildTrailer(A, d, kind) {
  const { z0, z1, w, y0, y1 } = TRAILER;
  A.rbox({ z0, z1, w, y0, y1, rTop: kind === 'curtain' ? 0.07 : 0.05, rBot: 0.03, e0: 0.04, e1: 0.04 }, d, P_BODY2);
  if (kind === 'reefer') A.sbox({ z0: z1 - 0.02, z1: z1 + 0.42, w: 0.95, y0: 2.3, y1: 3.75, rTop: 0.1, rBot: 0.08, e1: 0.12 }, d, P_PAINT2); // the cooling unit
  A.box(P_DARK, 2.3, 0.3, z1 - z0 - 0.3, 0, y0 - 0.15, (z0 + z1) / 2);
  for (const s of [1, -1]) {
    A.box(P_DARK, 0.08, 0.8, 0.08, s * 0.9, 0.62, -1.0); // landing legs
    A.box(P_TRIM, 0.04, 0.28, 6.0, s * 1.2, 0.83, -4.6); // side guard
    for (const z of [-8.45, -9.8, -11.15]) A.wheel(d, s * 1.03, 0.48, z, 0.48, 0.46);
    A.box(P_TRIM, 0.52, 0.06, 4.2, s * 1.03, 1.02, -9.8);
  }
  rearGear(A, d, z0);
}

const CARAVAN = { z0: -7.15, z1: -1.25, w: 1.125 };
function buildCaravan(A, d) {
  const { z0, z1, w } = CARAVAN;
  A.rbox({ z0, z1, w, y0: 0.42, y1: 2.55, rTop: 0.16, rBot: 0.05, e0: 0.1, e1: 0.55, k0: [1, 1, 0.5], k1: [0.35, 1, 0.25] }, d, P_BODY2);
  A.box(P_DARK, 1.9, 0.48, 5.4, 0, 0.66, (z0 + z1) / 2); // inside the arch
  A.box(P_DARK, 0.12, 0.1, 1.35, 0, 0.45, -0.68); // drawbar
  A.box(P_DARK, 0.14, 0.14, 0.2, 0, 0.48, -0.06); // hitch head
  A.sbox({ z0: z1 - 0.25, z1: z1 + 0.18, w: 0.36, y0: 0.4, y1: 0.62, rTop: 0.08, rBot: 0.02, e1: 0.12 }, d, P_PAINT2); // drawbar cover
  for (const s of [1, -1]) A.wheel(d, s * (w - 0.12), 0.33, -4.3, 0.33, 0.2);
}

// ---- a cyclist, on an upright Dutch bicycle: 1.8 x 0.6 m
function buildBike(A, d) {
  const near = d.wheel > 10;
  for (const z of [0.55, -0.55]) {
    const g = new THREE.TorusGeometry(0.325, 0.022, near ? 5 : 3, near ? 22 : 10);
    g.rotateY(Math.PI / 2);
    g.translate(0, 0.347, z);
    const axle = { x: 0, z, r: 0.347, steers: false }; // tyre and spokes are real, so they turn as geometry
    A.add(g, P_DARK, axle, false);
    if (near) for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI) / 3, y = Math.sin(a) * 0.31, x = Math.cos(a) * 0.31;
      A.bar(P_CHROME, [0, 0.347 - y, z - x], [0, 0.347 + y, z + x], 0.006, 0.006, axle);
    }
  }
  const B = [0, 0.3, -0.05], S = [0, 0.86, -0.22], H = [0, 0.84, 0.36], R = [0, 0.347, -0.55], F = [0, 0.347, 0.55];
  for (const [a, b] of [[R, B], [R, S], [B, S], [B, [0, 0.7, 0.4]], [H, F], [S, R]]) A.bar(P_PAINT, a, b, 0.035);
  A.bar(P_PAINT, H, [0, 1.02, 0.31], 0.03);
  A.box(P_DARK, 0.05, 0.13, 0.5, -0.05, 0.33, -0.3); // the chain guard
  A.box(P_DARK, 0.16, 0.06, 0.26, 0, 0.92, -0.24); // saddle
  A.box(P_DARK, 0.12, 0.03, 0.36, 0, 0.74, -0.58); // carrier
  A.bar(P_CHROME, [-0.28, 1.04, 0.2], [0.28, 1.04, 0.2], 0.025);
  A.box(P_HEADLAMP, 0.07, 0.07, 0.05, 0, 0.8, 0.46);
  A.box(P_TAILLAMP, 0.08, 0.06, 0.03, 0, 0.66, -0.78);
  // the rider: straight up, arms to the handlebar
  const small = near ? { c: 2, e: 2, step: 0.2 } : { c: 1, e: 1, step: 9 };
  const lean = (v) => { v[2] += (v[1] - 0.95) * 0.2; };
  A.rbox({ z0: -0.34, z1: -0.1, w: (z) => 0.17, y0: 0.92, y1: 1.5, rTop: 0.09, rBot: 0.05, e0: 0.05, e1: 0.05, deform: lean }, small, P_PAINT2);
  const head = new THREE.SphereGeometry(0.105, near ? 10 : 6, near ? 8 : 5);
  head.scale(0.9, 1.15, 1);
  head.translate(0, 1.66, -0.06);
  A.add(head, P_SKIN);
  const hair = new THREE.SphereGeometry(0.115, near ? 10 : 6, near ? 5 : 3, 0, Math.PI * 2, 0, Math.PI * 0.55);
  hair.rotateX(-0.45);
  hair.translate(0, 1.675, -0.075);
  A.add(hair, P_DARK);
  for (const s of [1, -1]) {
    A.bar(P_PAINT2, [s * 0.19, 1.42, -0.12], [s * 0.25, 1.17, 0.0], 0.085);
    A.bar(P_PAINT2, [s * 0.25, 1.17, 0.0], [s * 0.26, 1.07, 0.2], 0.07);
    // the legs in their own measure: x aside, y 0..1 along the bone, z its thickness
    const leg = (part, w) => {
      const g = new THREE.BoxGeometry(w, 1, w);
      g.translate(0, 0.5, 0);
      A.add(g, part);
    };
    leg(s > 0 ? P_THIGH_L : P_THIGH_R, 0.13);
    leg(s > 0 ? P_SHIN_L : P_SHIN_R, 0.095);
    A.box(s > 0 ? P_SHOE_L : P_SHOE_R, 0.09, 0.07, 0.25, 0, -0.05, 0.05);
  }
}

// ---- a farm tractor, 4.4 x 2.2 m, and its tipping trailer
function buildFarm(A, d) {
  A.rbox({ z0: 0.35, z1: 2.05, w: (z) => 0.44 - 0.06 * smooth(1.2, 2.05, z), y0: 0.95, y1: (z) => 1.72 - 0.16 * smooth(0.6, 2.05, z), rTop: 0.12, rBot: 0.04, e0: 0.02, e1: 0.14 }, d, P_BODY); // bonnet
  A.rbox({ z0: -1.35, z1: 0.42, w: (z) => 0.78, y0: 1.2, y1: 2.68, rTop: 0.1, rBot: 0.05, e0: 0.06, e1: 0.06, deform: (v) => { if (v[1] > 1.7) v[0] *= 1 - 0.1 * ((v[1] - 1.7) / 1); } }, d, P_BODY); // cab
  A.sbox({ z0: -1.45, z1: 0.52, w: 0.8, y0: 2.66, y1: 2.82, rTop: 0.06, rBot: 0.03, e0: 0.05, e1: 0.05 }, d, P_PAINT); // roof
  A.box(P_DARK, 0.6, 0.5, 3.4, 0, 0.85, 0.15);
  A.box(P_TRIM, 0.7, 0.3, 0.3, 0, 0.9, 2.05); // front weight
  A.box(P_DARK, 0.3, 0.12, 0.5, 0, 0.6, -1.95); // hitch
  A.box(P_DARK, 0.09, 1.0, 0.09, -0.5, 2.05, 0.65); // exhaust
  A.box(P_BEACON, 0.14, 0.16, 0.14, 0.5, 2.9, -1.2);
  for (const s of [1, -1]) {
    A.wheel(d, s * 0.84, 0.83, -1.3, 0.83, 0.5);
    A.wheel(d, s * 0.82, 0.58, 1.35, 0.58, 0.38);
    A.rbox({ z0: -2.1, z1: -0.35, w: 0.25, y0: (z) => 1.72 - 0.75 * smooth(0.35, 0.95, Math.abs(z + 1.25)), y1: (z) => 1.8 - 0.75 * smooth(0.35, 0.95, Math.abs(z + 1.25)), rTop: 0.03, rBot: 0.02, x: s * 0.84 }, d, P_PAINT); // mudguard
    A.sbox({ z0: -2.2, z1: -2.1, w: 0.14, y0: 1.2, y1: 1.34, rTop: 0.02, rBot: 0.02, x: s * 0.84 }, d, P_TRIM); // rear lamp
    A.box(P_DARK, 0.2, 0.05, 0.3, s * 0.75, 0.75, -0.2); // step
  }
}

const TIPPER = { z0: -6.6, z1: -1.0, w: 1.2 };
function buildTipper(A, d) {
  const { z0, z1, w } = TIPPER;
  A.rbox({ z0: z0 + 0.02, z1, w, y0: 1.05, y1: 2.3, rTop: 0.03, rBot: 0.05, e0: 0.03, e1: 0.03 }, d, P_BODY2);
  A.box(P_DARK, 2 * w - 0.2, 0.05, z1 - z0 - 0.25, 0, 2.29, (z0 + z1) / 2); // the open top
  A.box(P_DARK, 0.9, 0.25, z1 - z0 - 0.2, 0, 0.92, (z0 + z1) / 2);
  A.bar(P_DARK, [0, 0.85, z1], [0, 0.6, 0.05], 0.14);
  A.sbox({ z0, z1: z0 + 0.08, w: w - 0.02, y0: 0.72, y1: 0.94, rTop: 0.02, rBot: 0.02 }, d, P_TRIM);
  for (const s of [1, -1]) for (const z of [-4.1, -5.2]) A.wheel(d, s * 0.9, 0.5, z, 0.5, 0.42);
}

const isFarLorry = (kind) => FAR_LORRIES.includes(kind);

const geoCache = new Map();
/** The merged geometry of one kind, near or far. */
export function workGeometry(kind, lod) {
  const key = `${kind}:${lod}`;
  if (geoCache.has(key)) return geoCache.get(key);
  const A = new Acc(), d = LOD[lod];
  if (kind === 'van:camper') buildCamper(A, d);
  else if (kind === 'van:far:camper') buildFarCamper(A, d);
  else if (isFarLorry(kind)) buildFarLorry(A, d, kind);
  else if (kind === 'van' || kind === 'van:rack') buildVan(A, d, kind === 'van:rack');
  else if (kind.startsWith('van:far')) buildFarVan(A, d, kind === 'van:far:rack');
  else if (kind === 'tractor') buildTractor(A, d);
  else if (kind === 'rigid') buildRigid(A, d);
  else if (kind === 'trailer:caravan') buildCaravan(A, d);
  else if (kind === 'bike') buildBike(A, d);
  else if (kind === 'farm') buildFarm(A, d);
  else if (kind === 'trailer:tipper') buildTipper(A, d);
  else buildTrailer(A, d, kind.slice(8));
  const g = A.build();
  geoCache.set(key, g);
  return g;
}

/**
 * For tools/carcheck.js: `body` is the painted body alone (its width), `ends` the
 * body with its bumpers and light bars (its length; no mirrors, rack or ladder).
 */
export function workExtent(kind) {
  const g = workGeometry(kind, 'near');
  const p = g.attributes.position, part = g.attributes.aPart;
  const body = new THREE.Box3(), ends = new THREE.Box3(), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const k = part.getX(i);
    v.fromBufferAttribute(p, i);
    if (k === P_BODY || k === P_BODY2) body.expandByPoint(v);
    if (k === P_BODY || k === P_BODY2 || (k === P_TRIM && Math.abs(v.x) < 0.9 && v.y < 1.0)) ends.expandByPoint(v);
  }
  return { body, ends };
}

// ---------------------------------------------------------------- the kinds
// proj: the projection (side from zMin over SL metres, SH high; front and rear HW
// either side of the centre line), PX pixels a metre along the side.
// arch: the wheel arches cut out of the body [z1, z2, centre y, radius]; arch2: a third and a fourth.
const KINDS = {
  van: { proj: [-3.0, 6.0, 2.7, 1.1], PX: 110, arch: [VAN.f - 0.85, VAN.r + 1.15, 0.34, 0.41], rim: [0.32, 0.33, 0.35], front: 2.95, rear: -2.95 },
  tractor: { proj: [-3.1, 6.2, 4.0, 1.35], PX: 100, arch: [2.15, -1.45, 0.52, 0.58], rim: [0.6, 0.61, 0.63], front: 3.05, rear: 0.75 },
  rigid: { proj: [-5.2, 10.4, 4.0, 1.35], PX: 72, arch: [4.1, -2.5, 0.5, 0.56], rim: [0.6, 0.61, 0.63], front: 5.1, rear: -5.1 },
  trailer: { proj: [-12.5, 13.9, 4.1, 1.35], PX: 60, arch: [99, 99, 0, 0], rim: [0.6, 0.61, 0.63], front: 1.2, rear: -12.35 },
  caravan: { proj: [-7.3, 7.4, 2.7, 1.2], PX: 100, arch: [-4.3, 99, 0.33, 0.38], rim: [0.45, 0.46, 0.48], front: -1.25, rear: -7.15 },
};
KINDS['van:far'] = KINDS['van:far:rack'] = { ...KINDS.van, arch: [VAN.f - FAR_VAN.wheels[0], VAN.f - FAR_VAN.wheels[1], FAR_VAN.wr, 0.43], rim: [0.42, 0.45, 0.47] };
KINDS['van:camper'] = { ...KINDS.van, arch: [VAN.f - CAMPER.today[0], VAN.f - CAMPER.today[1], 0.34, 0.41] };
KINDS['van:far:camper'] = { ...KINDS.van, arch: [VAN.f - CAMPER.far[0], VAN.f - CAMPER.far[1], 0.35, 0.42] };
KINDS.bike = { proj: [-1, 2, 2, 0.4], PX: 32, arch: [99, 99, 0, 0], rim: [0.5, 0.5, 0.5], front: 0.46, rear: -0.78 };
KINDS.farm = { proj: [-2.3, 4.6, 3.0, 1.1], PX: 90, arch: [99, 99, 0, 0], rim: [0.62, 0.5, 0.06], front: 2.05, rear: -2.2 };
KINDS['trailer:tipper'] = { proj: [-6.7, 6.8, 2.6, 1.25], PX: 60, arch: [99, 99, 0, 0], rim: [0.5, 0.42, 0.08], front: -1.0, rear: -6.6 };
for (const k of FAR_LORRIES) KINDS[k] = farLorryInfo(k, KINDS[k.split(':')[0]]);
const kindInfo = (kind) => KINDS[kind] || KINDS[kind.startsWith('van') ? 'van' : kind === 'trailer:caravan' ? 'caravan' : kind.startsWith('trailer') ? 'trailer' : kind];

/** The contact shadow under one part: [width, length, centre z]. */
export function workShadow(kind) {
  if (isFarLorry(kind)) return farLorryShadow(kind);
  if (kind.startsWith('van')) return [2.5, 6.3, 0];
  if (kind === 'tractor') return [3.0, 6.4, 0];
  if (kind === 'rigid') return [3.0, 10.6, 0];
  if (kind === 'trailer:caravan') return [2.8, 6.4, (CARAVAN.z0 + CARAVAN.z1) / 2];
  if (kind === 'bike') return [0.7, 1.9, 0];
  if (kind === 'farm') return [2.6, 4.5, 0];
  if (kind === 'trailer:tipper') return [2.8, 6.0, (TIPPER.z0 + TIPPER.z1) / 2];
  return [3.1, 14.2, (TRAILER.z0 + TRAILER.z1) / 2];
}

// ---------------------------------------------------------------- lamps
// (what a lamp is: `L` in workParts.js)
function cabFrontLamps(fz, w) {
  return [
    L('head', 'front', w - 0.32, 1.02, 0.44, 0.17, [[w - 0.32, 1.02, 1.1]]),
    L('ind', 'front', w - 0.07, 1.02, 0.1, 0.15, [[w - 0.07, 1.02, 0.9]]),
    L('marker', 'front', w - 0.3, 3.68, 0.1, 0.05, [[w - 0.3, 3.68, 0.6, fz - 0.15]]),
    L('ind', 'side', fz - 0.3, 1.45, 0.1, 0.05, [], { sideEm: 0.5 }),
  ];
}
function boxRearLamps(top) {
  return [
    L('tail', 'rear', 0.95, 0.83, 0.32, 0.14, [[0.95, 0.83, 1.1]]),
    L('ind', 'rear', 1.15, 0.83, 0.14, 0.14, [[1.15, 0.83, 1.0]]),
    L('marker', 'rear', 1.12, top - 0.1, 0.08, 0.05, [[1.12, top - 0.1, 0.6]]),
  ];
}
function sideMarkers(zA, zB, step, y) {
  const out = [];
  for (let z = zA; z > zB; z -= step) out.push(L('marker', 'side', z, y, 0.1, 0.05, [], { sideEm: 0.6 }));
  return out;
}
/** For tools/carcheck.js: m2 of a kind's tail lamps and indicators, by the side they are seen from. */
export function workLampAreas(kind) {
  const out = {};
  for (const l of lampsOf(kind)) if (l.k === 'tail' || l.k === 'ind') out[`${l.view} ${l.k}`] = (out[`${l.view} ${l.k}`] || 0) + l.w * l.h * (l.mid ? 1 : 2);
  return out;
}
function lampsOf(kind) {
  if (isFarLorry(kind)) return farLorryLamps(kind);
  if (kind === 'van:camper') {
    return [
      L('head', 'front', 0.68, 0.85, 0.36, 0.18, [[0.68, 0.85, 1]]),
      L('ind', 'front', 0.905, 0.85, 0.09, 0.18, [[0.905, 0.85, 0.8]]),
      L('tail', 'rear', 0.86, 0.72, 0.22, 0.24, [[0.86, 0.72, 1]]),
      L('ind', 'rear', 0.65, 0.72, 0.18, 0.24, [[0.65, 0.72, 0.8]]),
      L('ind', 'side', 2.25, 0.98, 0.08, 0.035, [], { sideEm: 0.5 }),
    ];
  }
  if (kind === 'van:far:camper') {
    return [
      L('head', 'front', 0.56, 0.77, 0.44, 0.18, [[0.56, 0.77, 1]]),
      L('ind', 'front', 0.87, 0.77, 0.18, 0.18, [[0.87, 0.77, 0.8]]),
      L('tail', 'rear', 0.815, 1.11, 0.31, 0.32, [[0.815, 1.11, 1]]),
      L('ind', 'rear', 0.58, 1.11, 0.16, 0.32, [[0.58, 1.11, 0.8]]),
      L('ind', 'side', VAN.f - 1.65, 0.8, 0.08, 0.035, [], { sideEm: 0.5 }),
    ];
  }
  if (kind.startsWith('van:far')) {
    return [
      L('head', 'front', 0.5, 0.6, 0.44, 0.145, [[0.5, 0.6, 1]]),
      L('ind', 'front', 0.79, 0.6, 0.12, 0.145, [[0.79, 0.6, 0.8]]),
      L('tail', 'rear', 0.75, 0.5, 0.36, 0.24, [[0.66, 0.5, 0.8], [0.83, 0.5, 0.8]]),
      L('ind', 'rear', 0.48, 0.5, 0.15, 0.24, [[0.48, 0.5, 0.85]]),
      L('ind', 'side', VAN.f - 1.65, 0.8, 0.08, 0.035, [], { sideEm: 0.5 }),
    ];
  }
  if (kind.startsWith('van')) {
    return [
      L('head', 'front', 0.68, 0.92, 0.42, 0.15, [[0.68, 0.92, 1]]),
      L('ind', 'front', 0.94, 0.92, 0.08, 0.13, [[0.94, 0.92, 0.8]]),
      L('tail', 'rear', 0.9, 1.15, 0.12, 0.4, [[0.9, 1.18, 1]]),
      L('ind', 'rear', 0.9, 0.83, 0.12, 0.13, [[0.9, 0.83, 0.8]]),
      L('ind', 'side', 2.25, 0.98, 0.08, 0.035, [], { sideEm: 0.5 }),
    ];
  }
  if (kind === 'tractor') return cabFrontLamps(3.05, 1.24);
  if (kind === 'rigid') return [...cabFrontLamps(5.1, 1.225), ...boxRearLamps(3.9), ...sideMarkers(2.3, -5.0, 2.2, 1.24)];
  if (kind === 'trailer:caravan') {
    return [
      L('tail', 'rear', 0.9, 0.63, 0.26, 0.14, [[0.9, 0.63, 1]]),
      L('ind', 'rear', 1.03, 0.63, 0.1, 0.12, [[1.03, 0.63, 0.8]]),
    ];
  }
  if (kind === 'bike') return []; // (its two lamps are parts of their own: see workEmitters)
  if (kind === 'farm') {
    return [
      L('head', 'front', 0.2, 1.3, 0.16, 0.12, [[0.2, 1.3, 0.9]]),
      L('tail', 'rear', 0.84, 1.27, 0.2, 0.1, [[0.84, 1.27, 0.9]]),
    ];
  }
  if (kind === 'trailer:tipper') return [L('tail', 'rear', 0.95, 0.83, 0.3, 0.13, [[0.95, 0.83, 1]])];
  return [...boxRearLamps(4.0), ...sideMarkers(0.2, -12.2, 2.3, 1.31)];
}

const SIDE_W = { van: VAN.w, tractor: 1.24, rigid: 1.25, 'trailer:caravan': CARAVAN.w };
const emCache = new Map();
/** The glow emitters of one kind, on its painted lamps. */
export function workEmitters(kind) {
  if (emCache.has(kind)) return emCache.get(kind);
  const K = kindInfo(kind), em = [];
  const hw = isFarLorry(kind) ? farLorrySide(kind) : SIDE_W[kind] ?? (kind.startsWith('van') ? VAN.w : TRAILER.w);
  for (const l of lampsOf(kind)) {
    if (l.view === 'side') {
      if (l.sideEm) for (const s of [1, -1]) {
        const k = l.k === 'ind' ? (s > 0 ? 'indL' : 'indR') : l.k;
        em.push({ kind: k, pos: new THREE.Vector3(s * (hw + 0.03), l.y, l.x), dir: new THREE.Vector3(s, 0, 0), size: l.sideEm });
      }
      continue;
    }
    const end = l.view === 'front' ? 1 : -1, face = l.view === 'front' ? K.front : K.rear;
    for (const [x, y, size, z] of l.em) {
      for (const s of l.mid ? [0] : [1, -1]) {
        const k = l.k === 'ind' ? (s > 0 ? 'indL' : 'indR') : l.k;
        em.push({ kind: k, pos: new THREE.Vector3(l.mid ? x : s * x, y, (z ?? face) + end * 0.06), dir: new THREE.Vector3(0, 0, end), size });
      }
    }
  }
  const own = (k, x, y, z, dz, size) => em.push({ kind: k, pos: new THREE.Vector3(x, y, z), dir: new THREE.Vector3(0, 0, dz), size });
  if (kind === 'bike') {
    own('head', 0, 0.8, 0.52, 1, 0.45);
    own('tail', 0, 0.66, -0.82, -1, 0.5);
  } else if (kind === 'farm') for (const dz of [1, -1]) own('indL', 0.5, 2.9, -1.2, dz, 0.9); // the beacon (its lamp flashes as an indicator would)
  emCache.set(kind, em);
  return em;
}

// ---------------------------------------------------------------- painting
/** One kind's canvases and the projection that maps metres onto them. */
class Sheet {
  constructor(kind) {
    const K = kindInfo(kind);
    const [zMin, SL, SH, HW] = K.proj;
    Object.assign(this, { zMin, SL, SH, HW });
    this.w = Math.round(SL * K.PX);
    this.h = Math.round(2 * SH * K.PX);
    this.col = canvas2d(this.w, this.h);
    this.mat = canvas2d(this.w >> 1, this.h >> 1);
    this.emi = canvas2d(this.w >> 1, this.h >> 1);
    for (const c of [this.mat, this.emi]) c.setTransform(0.5, 0, 0, 0.5, 0, 0);
    this.mat.fillStyle = 'rgb(115,0,0)'; // the paint's roughness, 0.45
    this.mat.fillRect(0, 0, this.w, this.h);
    this.emi.fillStyle = '#000';
    this.emi.fillRect(0, 0, this.w, this.h);
    this.plates = { rear: new THREE.Vector4(-2, -2, -2, -2), front: new THREE.Vector4(-2, -2, -2, -2) };
  }
  X(view, a) {
    if (view === 'side') return ((a - this.zMin) / this.SL) * this.w;
    if (view === 'front') return (0.5 + (a + this.HW) / (4 * this.HW)) * this.w;
    return ((-a + this.HW) / (4 * this.HW)) * this.w;
  }
  Y(view, y) {
    return view === 'side' ? this.h / 2 - (y / (2 * this.SH)) * this.h : this.h - (y / (2 * this.SH)) * this.h;
  }
  /** A rounded rectangle path from (a0, y0) to (a1, y1) in metres, radius rad metres. */
  rr(g, view, a0, y0, a1, y1, rad = 0) {
    const xa = this.X(view, a0), xb = this.X(view, a1), ya = this.Y(view, y0), yb = this.Y(view, y1);
    const x = Math.min(xa, xb), y = Math.min(ya, yb), w = Math.abs(xb - xa), h = Math.abs(yb - ya);
    const px = Math.abs(this.X(view, 1) - this.X(view, 0));
    g.beginPath();
    g.roundRect(x, y, w, h, Math.min(rad * px, w / 2, h / 2));
  }
  poly(g, view, pts) {
    g.beginPath();
    pts.forEach(([a, y], i) => (i ? g.lineTo(this.X(view, a), this.Y(view, y)) : g.moveTo(this.X(view, a), this.Y(view, y))));
    g.closePath();
  }
  /** Fill a shape: `color` on the paint (null: the paint stays), and its roughness, glass and second-paint flags. */
  fill(shape, color, rough, { glass = false, p2 = false } = {}) {
    if (color) {
      this.col.fillStyle = color;
      shape(this.col);
      this.col.fill();
    }
    this.mat.fillStyle = `rgb(${Math.round(rough * 255)},${p2 ? 255 : 0},${glass ? 255 : 0})`;
    shape(this.mat);
    this.mat.fill();
  }
  R(view, a0, y0, a1, y1, rad = 0) { return (g) => this.rr(g, view, a0, y0, a1, y1, rad); }
  P(view, pts) { return (g) => this.poly(g, view, pts); }
  /** Both sides of the centre line, or once across it. */
  pair(view, x0, y0, x1, y1, color, rough, rad = 0, o = {}) {
    this.fill(this.R(view, x0, y0, x1, y1, rad), color, rough, o);
    this.fill(this.R(view, -x0, y0, -x1, y1, rad), color, rough, o);
  }
  line(view, pts, color, width) {
    const g = this.col;
    g.strokeStyle = color;
    g.lineWidth = width * Math.abs(this.X(view, 1) - this.X(view, 0));
    g.beginPath();
    pts.forEach(([a, y], i) => (i ? g.lineTo(this.X(view, a), this.Y(view, y)) : g.moveTo(this.X(view, a), this.Y(view, y))));
    g.stroke();
  }
  /** Mark a plate rectangle: the shader fills it from the plate atlas. */
  plate(view, y0) {
    this.fill(this.R(view, -0.27, y0 - 0.01, 0.27, y0 + 0.125, 0.02), '#1a1a18', 0.4);
    this.fill(this.R(view, -0.26, y0, 0.26, y0 + 0.115, 0.015), '#e0ab12', 0.45);
    const xa = this.X(view, -0.26), xb = this.X(view, 0.26), ya = this.Y(view, y0), yb = this.Y(view, y0 + 0.115);
    this.plates[view].set(Math.min(xa, xb) / this.w, 1 - ya / this.h, Math.max(xa, xb) / this.w, 1 - yb / this.h);
  }
  lamps(list) {
    const e = this.emi;
    const CODE = { tail: '#ff0000', ind: '#00ff00', head: '#0000ff', marker: '#ffff00' };
    for (const pass of [0, 1]) { // housings first, then the lenses
      for (const l of list) {
        const xs = l.view === 'side' || l.mid ? [l.x] : [l.x, -l.x];
        for (const x of xs) {
          const grow = l.view === 'side' ? 0.01 : 0.02;
          const shape = (gr) => this.rr(e, l.view, x - l.w / 2 - gr, l.y - l.h / 2 - gr, x + l.w / 2 + gr, l.y + l.h / 2 + gr, Math.min(l.w, l.h) * 0.3 + gr);
          if (pass === 0) {
            e.save();
            shape(grow);
            e.clip();
            e.globalCompositeOperation = 'copy';
            e.fillStyle = 'rgba(0,0,0,0.5)';
            e.fillRect(0, 0, this.w, this.h);
            e.restore();
            e.globalCompositeOperation = 'source-over';
          } else {
            shape(0);
            e.fillStyle = CODE[l.k];
            e.fill();
          }
        }
      }
    }
  }
  /** A reflective strip: its colour on the paint, and the reflector code in the mask. */
  reflect(shape, color) {
    this.fill(shape, color, 0.35);
    this.emi.fillStyle = '#ff00ff';
    shape(this.emi);
    this.emi.fill();
  }
}

const GLASS = '#121a1e', FRAME = '#0b0e10', DARKP = '#141617';

function paintVan(S, rack) {
  const { f, r } = VAN;
  // ---- side: the cab door's window following the windscreen, the doors, the sill
  S.fill(S.P('side', [[f - 2.08, 1.38], [f - 0.8, 1.38], [f - 1.36, 2.28], [f - 2.08, 2.28]]), FRAME, 0.35);
  S.fill(S.P('side', [[f - 2.02, 1.43], [f - 0.9, 1.43], [f - 1.39, 2.22], [f - 2.02, 2.22]]), GLASS, 0.04, { glass: true });
  S.fill(S.R('side', r + 0.05, 0.3, f - 0.15, 0.42), DARKP, 0.75);
  for (const z of [f - 0.78, f - 2.12, f - 2.22, r + 0.62]) S.line('side', [[z, 0.44], [z, z > f - 1 ? 1.2 : 2.3]], 'rgba(0,0,0,.7)', 0.012);
  S.line('side', [[f - 2.22, 2.08], [r + 0.62, 2.08]], 'rgba(0,0,0,.55)', 0.02); // the sliding door's rail
  S.fill(S.R('side', f - 1.98, 1.28, f - 1.82, 1.31, 0.01), '#22282b', 0.3);
  S.fill(S.R('side', f - 2.45, 1.28, f - 2.29, 1.31, 0.01), '#22282b', 0.3);
  if (rack) S.fill(S.R('side', r + 0.1, 1.12, f - 1.9, 1.38), null, 0.45, { p2: true }); // the company stripe
  // ---- front: the windscreen, grille, badge, the plate over the bumper
  S.fill(S.P('front', [[-0.92, 1.2], [0.92, 1.2], [0.84, 2.37], [-0.84, 2.37]]), FRAME, 0.3);
  S.fill(S.P('front', [[-0.86, 1.26], [0.86, 1.26], [0.79, 2.31], [-0.79, 2.31]]), '#131c20', 0.04, { glass: true });
  for (const s of [1, -1]) S.line('front', [[s * 0.05, 1.29], [s * 0.62, 1.4]], '#050607', 0.02); // wipers
  S.fill(S.R('front', -0.5, 0.62, 0.5, 0.86, 0.05), '#0b0d0e', 0.4);
  for (let y = 0.67; y < 0.84; y += 0.055) S.line('front', [[-0.46, y], [0.46, y]], '#262a2d', 0.012);
  S.fill(S.R('front', -0.07, 0.71, 0.07, 0.77, 0.03), '#a9b0b3', 0.15);
  S.fill(S.R('front', -0.96, 0.3, 0.96, 0.44), DARKP, 0.6);
  S.plate('front', 0.48);
  // ---- rear: two door windows, the seam, a handle
  for (const s of [1, -1]) {
    S.fill(S.R('rear', s * 0.05, 1.58, s * 0.76, 2.16, 0.04), FRAME, 0.3);
    S.fill(S.R('rear', s * 0.09, 1.62, s * 0.72, 2.12, 0.03), '#0f171b', 0.04, { glass: true });
  }
  S.line('rear', [[0, 0.46], [0, 2.38]], 'rgba(0,0,0,.75)', 0.012);
  S.line('rear', [[-0.97, 0.46], [0.97, 0.46]], 'rgba(0,0,0,.5)', 0.012);
  S.fill(S.R('rear', 0.06, 1.3, 0.2, 1.34, 0.01), '#22282b', 0.3);
  if (rack) S.fill(S.R('rear', -0.97, 1.36, 0.97, 1.56), null, 0.45, { p2: true });
  S.plate('rear', 0.5);
}

function paintFarVan(S) {
  const z = (x) => VAN.f - x, pts = (list) => list.map(([x, y]) => [z(x), y]);
  const pane = (view, list, edge) => {
    S.fill(S.P(view, edge), FRAME, 0.35);
    S.fill(S.P(view, list), '#2a4654', 0.04, { glass: true });
  };
  // ---- side: a quarter window under the windscreen's slope, the door's and one behind it
  pane('side', pts([[0.98, 1.03], [1.23, 1.54], [1.37, 1.54], [1.37, 1.06]]), pts([[0.93, 1.0], [1.21, 1.57], [1.4, 1.57], [1.4, 1.03]]));
  pane('side', pts([[1.53, 1.08], [1.53, 1.54], [1.85, 1.54], [1.85, 1.1]]), pts([[1.5, 1.05], [1.5, 1.57], [1.88, 1.57], [1.88, 1.07]]));
  S.line('side', pts([[1.45, 1.66], [1.45, 0.98], [1.38, 0.42]]), 'rgba(0,0,0,.7)', 0.012);
  S.line('side', pts([[0.1, 0.84], [0.9, 0.91], [2.0, 0.95]]), 'rgba(0,0,0,.45)', 0.014);
  S.fill(S.R('side', z(1.8), 0.99, z(1.64), 1.02, 0.01), '#22282b', 0.3);
  // the box: quiet panels, and the fold where its edge is cut in
  for (let x = 3.05; x < 5.6; x += 0.92) S.line('side', pts([[x, 1.02], [x, 2.4]]), 'rgba(0,0,0,.16)', 0.012);
  S.line('side', pts([[2.14, 1.01], [5.86, 1.01]]), 'rgba(0,0,0,.4)', 0.014);
  // ---- front: one wide windscreen, a slim bar in the middle
  pane('front', [[-0.8, 1.02], [0.8, 1.02], [0.68, 1.58], [-0.68, 1.58]], [[-0.85, 0.98], [0.85, 0.98], [0.72, 1.62], [-0.72, 1.62]]);
  S.fill(S.R('front', -0.03, 1.0, 0.03, 1.6), '#b9c2c6', 0.3);
  S.fill(S.R('front', -0.96, 0.3, 0.96, 0.36), DARKP, 0.6);
  S.plate('front', 0.38);
  // ---- rear: two doors and their handles; the lamps and the plate are on the beam under them
  S.line('rear', [[0, 0.68], [0, 2.4]], 'rgba(0,0,0,.75)', 0.014);
  S.line('rear', [[-1, 1.01], [1, 1.01]], 'rgba(0,0,0,.4)', 0.014);
  for (const s of [1, -1]) S.fill(S.R('rear', s * 0.08, 1.3, s * 0.12, 1.7, 0.02), '#c9cfd1', 0.3);
  S.plate('rear', 0.44);
}

const OCHRE = '#c98a24';
/** A stroke `w` metres wide between two points of a projected view (as in farLorries.js). */
function camperStroke(S, view, [a, b], [c, e], w, color, rough = 0.45, o = {}) {
  const l = Math.hypot(c - a, e - b), nx = ((e - b) / l) * (w / 2), ny = (-(c - a) / l) * (w / 2);
  S.fill(S.P(view, [[a + nx, b + ny], [c + nx, e + ny], [c - nx, e - ny], [a - nx, b - ny]]), color, rough, o);
}
/** Blue glass, lighter towards the top (BLUE, farCars.js), in a dark edge. */
function camperGlass(S, view, pts, y0, y1, edge = 0.04) {
  const g = S.col.createLinearGradient(0, S.Y(view, y1), 0, S.Y(view, y0));
  BLUE.forEach((c, i) => g.addColorStop(i / 2, c));
  pts.forEach((p, i) => camperStroke(S, view, p, pts[(i + 1) % pts.length], edge, FRAME, 0.3));
  S.fill(S.P(view, pts), g, 0.05, { glass: true });
}

function paintCamper(S) {
  const { f } = VAN, z = (x) => f - x, at = (list) => list.map(([x, y]) => [z(x), y]);
  // ---- side: the living box's windows, the door, the stripes (the second paint is the broad one)
  S.fill(S.R('side', z(5.9), 1.055, z(2.1), 1.145), null, 0.45, { p2: true });
  S.fill(S.R('side', z(5.9), 0.935, z(2.1), 0.985), OCHRE, 0.45);
  const win = (x0, y0, x1, y1) => {
    S.fill(S.R('side', z(x1) - 0.05, y0 - 0.05, z(x0) + 0.05, y1 + 0.05, 0.06), FRAME, 0.3);
    S.fill(S.R('side', z(x1), y0, z(x0), y1, 0.05), GLASS, 0.04, { glass: true });
  };
  win(1.35, 2.0, 1.95, 2.3);
  win(2.45, 1.4, 3.5, 2.05);
  win(4.65, 1.4, 5.35, 2.05);
  win(3.87, 1.6, 4.23, 2.05);
  S.line('side', at([[3.75, 0.45], [3.75, 2.25], [4.35, 2.25], [4.35, 0.45]]), 'rgba(0,0,0,.7)', 0.014); // the door
  S.line('side', at([[2.0, 0.4], [2.0, 1.85]]), 'rgba(0,0,0,.7)', 0.012); // cab door seam
  S.fill(S.R('side', z(4.2), 1.28, z(4.02), 1.32, 0.01), '#22282b', 0.3); // handle
  // the cab's side window, following the windscreen
  S.fill(S.P('side', at([[0.8, 1.22], [1.22, 1.8], [1.95, 1.8], [1.95, 1.22]])), FRAME, 0.3);
  S.fill(S.P('side', at([[0.86, 1.26], [1.26, 1.75], [1.89, 1.75], [1.89, 1.26]])), GLASS, 0.04, { glass: true });
  S.line('side', at([[1.22, 1.22], [1.22, 1.8]]), FRAME, 0.02);
  // ---- front: the windscreen, the grille, the plate
  S.fill(S.P('front', [[-0.88, 1.16], [0.88, 1.16], [0.77, 1.84], [-0.77, 1.84]]), FRAME, 0.3);
  S.fill(S.P('front', [[-0.82, 1.2], [0.82, 1.2], [0.71, 1.78], [-0.71, 1.78]]), GLASS, 0.04, { glass: true });
  for (const s of [1, -1]) S.line('front', [[s * 0.08, 1.24], [s * 0.5, 1.36]], '#050607', 0.02); // wipers
  S.fill(S.R('front', -0.42, 0.72, 0.42, 0.95, 0.04), '#0d0f10', 0.45);
  for (let y = 0.76; y < 0.93; y += 0.05) S.line('front', [[-0.38, y], [0.38, y]], '#262a2d', 0.012);
  S.fill(S.R('front', -0.96, 0.26, 0.96, 0.45), DARKP, 0.6);
  S.plate('front', 0.42);
  // ---- rear: the window, the seams, the stripes round the back
  S.fill(S.R('rear', -1, 1.055, 1, 1.145), null, 0.45, { p2: true });
  S.fill(S.R('rear', -1, 0.935, 1, 0.985), OCHRE, 0.45);
  S.fill(S.R('rear', -0.67, 1.48, 0.67, 2.15, 0.06), FRAME, 0.3);
  S.fill(S.R('rear', -0.6, 1.55, 0.6, 2.1, 0.05), GLASS, 0.04, { glass: true });
  S.fill(S.R('rear', -0.96, 0.26, 0.96, 0.44), DARKP, 0.6);
  S.plate('rear', 0.62);
}

function paintFarCamper(S) {
  const { f, w } = VAN, z = (x) => f - x, at = (list) => list.map(([x, y]) => [z(x), y]);
  // ---- the lower half takes the second paint: side, front and rear below y 1.05
  S.fill(S.R('side', z(5.9), 0.2, f, 1.05), null, 0.45, { p2: true });
  S.fill(S.R('front', -w, 0.2, w, 1.05), null, 0.45, { p2: true });
  S.fill(S.R('rear', -w, 0.2, w, 1.05), null, 0.45, { p2: true });
  // ---- side: the windscreen along the roofline, the ring behind it, the two big windows
  camperGlass(S, 'side', at([[0.62, 1.1], [1.15, 1.62], [1.75, 2.1], [2.12, 2.26], [1.9, 1.1]]), 1.1, 2.3, 0.04);
  S.fill(S.P('side', at([[2.02, 1.05], [2.26, 2.36], [2.58, 2.42], [2.4, 1.05]])), null, 0.45, { p2: true });
  camperGlass(S, 'side', at([[2.62, 1.25], [2.68, 2.0], [3.75, 2.0], [3.75, 1.25]]), 1.2, 2.05, 0.04);
  camperGlass(S, 'side', at([[4.75, 1.2], [4.75, 2.1], [5.4, 2.1], [5.6, 1.75], [5.72, 1.2]]), 1.15, 2.15, 0.04);
  // the door and the seams
  const seam = 'rgba(0,0,0,.55)';
  S.line('side', at([[3.9, 0.5], [3.9, 2.2], [4.55, 2.2], [4.55, 0.5]]), seam, 0.014);
  S.line('side', at([[1.98, 0.5], [1.98, 1.05]]), seam, 0.014);
  S.line('side', at([[1.98, 1.05], [3.9, 1.05]]), 'rgba(0,0,0,.3)', 0.012);
  S.line('side', at([[4.55, 1.05], [5.85, 1.05]]), 'rgba(0,0,0,.3)', 0.012);
  camperGlass(S, 'side', at([[4.05, 1.5], [4.05, 2.0], [4.4, 2.0], [4.4, 1.5]]), 1.45, 2.05, 0.035);
  S.fill(S.R('side', z(4.02), 1.25, z(3.94), 1.29, 0.01), '#22282b', 0.3); // door handle
  // ---- front: one wide windscreen, a slim line, the plate
  const ws = [[-0.9, 1.12], [-0.62, 2.2], [0, 2.26], [0.62, 2.2], [0.9, 1.12], [0, 1.02]];
  camperGlass(S, 'front', ws, 1.0, 2.28, 0.06);
  for (const s of [1, -1]) S.line('front', [[s * 0.08, 1.12], [s * 0.45, 2.05]], '#050607', 0.022); // wipers
  S.fill(S.R('front', -0.96, 0.26, 0.96, 0.44), DARKP, 0.6);
  S.plate('front', 0.44);
  // ---- rear: the big window, the seam, the plate
  S.fill(S.R('rear', -0.9, 1.3, 0.9, 2.22, 0.08), FRAME, 0.3);
  const rg = S.col.createLinearGradient(0, S.Y('rear', 2.16), 0, S.Y('rear', 1.36));
  BLUE.forEach((c, i) => rg.addColorStop(i / 2, c));
  S.fill(S.R('rear', -0.84, 1.36, 0.84, 2.16, 0.06), rg, 0.05, { glass: true });
  S.line('rear', [[0, 1.05], [0, 2.3]], 'rgba(0,0,0,.4)', 0.014);
  S.fill(S.R('rear', -0.96, 0.26, 0.96, 0.44), DARKP, 0.6);
  S.plate('rear', 0.6);
}

function paintCab(S, fz, w) {
  // ---- side: the door with its window, the steps under it, a grab handle
  const lean = (y) => 0.2 * ((y - 2.2) / 1.65) ** 1.4;
  S.fill(S.P('side', [[fz - 1.32, 2.45], [fz - 0.32, 2.45], [fz - 0.3 - lean(3.25), 3.25], [fz - 1.32, 3.25]]), FRAME, 0.3);
  S.fill(S.P('side', [[fz - 1.27, 2.5], [fz - 0.37, 2.5], [fz - 0.35 - lean(3.2), 3.2], [fz - 1.27, 3.2]]), GLASS, 0.04, { glass: true });
  S.line('side', [[fz - 1.38, 0.95], [fz - 1.38, 3.35], [fz - 0.25 - lean(3.35), 3.35]], 'rgba(0,0,0,.6)', 0.012);
  S.line('side', [[fz - 0.22, 0.95], [fz - 0.22, 2.2]], 'rgba(0,0,0,.6)', 0.012);
  S.fill(S.R('side', fz - 0.95, 0.72, fz - 0.45, 0.9, 0.02), '#0d0f10', 0.7);
  S.fill(S.R('side', fz - 0.95, 1.05, fz - 0.45, 1.2, 0.02), '#0d0f10', 0.7);
  S.fill(S.R('side', fz - 2.3, 0.7, fz - 1.0, 0.9), DARKP, 0.7);
  S.fill(S.R('side', fz - 1.2, 2.1, fz - 1.12, 2.4, 0.02), '#22282b', 0.3);
  // ---- front: the windscreen, the big grille with its slats, the badge bar
  S.fill(S.R('front', -w + 0.12, 2.38, w - 0.12, 3.5, 0.06), FRAME, 0.3);
  S.fill(S.R('front', -w + 0.16, 2.44, w - 0.16, 3.44, 0.05), '#131c20', 0.04, { glass: true });
  for (const s of [1, -1]) S.line('front', [[s * 0.1, 2.48], [s * 0.85, 2.6]], '#050607', 0.025);
  S.fill(S.R('front', -0.8, 1.28, 0.8, 2.26, 0.05), '#0b0d0e', 0.45);
  for (let y = 1.36; y < 2.22; y += 0.095) S.fill(S.R('front', -0.74, y, 0.74, y + 0.035, 0.01), '#2a2e31', 0.35);
  S.fill(S.R('front', -0.55, 2.29, 0.55, 2.34, 0.02), '#a9b0b3', 0.15);
  S.fill(S.R('front', -w, 0.7, w, 0.95), DARKP, 0.6);
  S.plate('front', 0.8);
}

/** A box's rear: two doors, their hinges and locking bars, the contour strips. */
function paintBoxRear(S, y0, y1, w) {
  S.line('rear', [[0, y0 + 0.02], [0, y1 - 0.02]], 'rgba(0,0,0,.8)', 0.015);
  S.fill(S.R('rear', -w, y1 - 0.12, w, y1), '#2a2d30', 0.5); // header
  S.fill(S.R('rear', -w, y0, w, y0 + 0.1), '#2a2d30', 0.5); // sill
  for (const s of [1, -1]) {
    for (let k = 0; k < 4; k++) {
      const y = y0 + 0.35 + (k * (y1 - y0 - 0.7)) / 3;
      S.fill(S.R('rear', s * (w - 0.02), y - 0.06, s * (w - 0.24), y + 0.06, 0.01), '#3a3e41', 0.4); // hinges
    }
    for (const x of [0.32, 0.72]) {
      S.fill(S.R('rear', s * (x - 0.025), y0 + 0.12, s * (x + 0.025), y1 - 0.14, 0.01), '#7d8588', 0.3); // locking bars
      S.fill(S.R('rear', s * (x - 0.06), y0 + 1.05, s * (x + 0.06), y0 + 1.11, 0.01), '#50585b', 0.3);
    }
    S.reflect(S.R('rear', s * (w - 0.08), y0 + 0.14, s * (w - 0.03), y1 - 0.18), '#d8402a');
  }
  S.reflect(S.R('rear', -w + 0.08, y0 + 0.12, w - 0.08, y0 + 0.17), '#d8402a');
  S.plate('rear', 0.77);
}

function paintRigid(S) {
  paintCab(S, 5.1, 1.225);
  const rz = -5.1, bf = 2.65;
  S.fill(S.R('side', rz, 3.82, bf, 3.9), '#2a2d30', 0.5);
  S.fill(S.R('side', rz, 1.15, bf, 1.27), '#2a2d30', 0.5);
  for (let z = rz + 1.2; z < bf - 0.3; z += 1.2) S.line('side', [[z, 1.27], [z, 3.82]], 'rgba(0,0,0,.18)', 0.012);
  for (let z = rz + 0.3; z < bf - 0.4; z += 0.9) S.reflect(S.R('side', z, 1.3, z + 0.5, 1.35), '#e8c84a');
  paintBoxRear(S, 1.15, 3.9, 1.25);
}

function paintTrailer(S, kind) {
  const { z0, z1, y0, y1 } = TRAILER;
  S.fill(S.R('side', z0, y1 - 0.09, z1, y1), '#2a2d30', 0.5); // top rail
  S.fill(S.R('side', z0, y0, z1, y0 + 0.1), '#2a2d30', 0.5); // bottom rail
  if (kind === 'curtain') {
    // the curtain: rough fabric, soft folds, the straps with their buckles
    S.fill(S.R('side', z0 + 0.05, y0 + 0.1, z1 - 0.05, y1 - 0.09), null, 0.8);
    for (let z = z1 - 0.6; z > z0 + 0.2; z -= 1.15) {
      S.fill(S.R('side', z - 0.32, y0 + 0.1, z - 0.18, y1 - 0.09), 'rgba(0,0,0,.08)', 0.8);
      S.fill(S.R('side', z - 0.03, y0 + 0.1, z + 0.03, y1 - 0.09), '#2a2c2e', 0.7);
      S.fill(S.R('side', z - 0.05, y0 + 0.12, z + 0.05, y0 + 0.3, 0.01), '#5e6366', 0.35);
    }
  } else {
    for (let z = z1 - 1.2; z > z0 + 0.3; z -= 1.2) S.line('side', [[z, y0 + 0.1], [z, y1 - 0.09]], 'rgba(0,0,0,.16)', 0.012);
    if (kind === 'reefer') S.fill(S.R('side', z0 + 0.05, y0 + 0.1, z1 - 0.05, y1 - 0.09), null, 0.3); // smooth panels
  }
  for (let z = z0 + 0.3; z < z1 - 0.4; z += 0.9) S.reflect(S.R('side', z, y0 + 0.12, z + 0.5, y0 + 0.17), '#e8c84a');
  paintBoxRear(S, y0, y1, TRAILER.w);
  if (kind === 'reefer') S.fill(S.R('front', -0.85, 2.45, 0.85, 3.6, 0.06), null, 0.45);
}

function paintCaravan(S) {
  const { z0, z1, w } = CARAVAN;
  S.fill(S.R('side', z0, 1.12, z1 - 0.35, 1.27), '#6a4630', 0.6); // the stripe
  S.fill(S.R('side', z0, 1.31, z1 - 0.4, 1.34), '#6a4630', 0.6);
  S.fill(S.R('side', z0, 0.42, z1, 0.5), DARKP, 0.7);
  for (const [a, b, y0, y1] of [[-3.3, -2.0, 1.5, 1.98], [-4.6, -4.0, 1.6, 1.95], [-6.6, -5.6, 1.5, 1.98]]) {
    S.fill(S.R('side', a - 0.05, y0 - 0.05, b + 0.05, y1 + 0.05, 0.08), '#8c9094', 0.4);
    S.fill(S.R('side', a, y0, b, y1, 0.06), '#1a1c1e', 0.08, { glass: true });
  }
  S.fill(S.R('front', -0.75, 1.42, 0.75, 1.98, 0.12), '#8c9094', 0.4);
  S.fill(S.R('front', -0.7, 1.46, 0.7, 1.94, 0.1), '#1a1c1e', 0.08, { glass: true });
  S.line('front', [[-0.6, 0.6], [0.6, 0.6], [0.6, 1.1], [-0.6, 1.1], [-0.6, 0.6]], 'rgba(0,0,0,.35)', 0.012); // gas locker
  S.fill(S.R('rear', -0.62, 1.6, 0.62, 2.12, 0.1), '#8c9094', 0.4);
  S.fill(S.R('rear', -0.58, 1.64, 0.58, 2.08, 0.08), '#1a1c1e', 0.08, { glass: true });
  S.fill(S.R('rear', -w, 0.42, w, 0.5), DARKP, 0.7);
  S.plate('rear', 0.5);
}

function paintFarm(S) {
  // the cab is mostly glass, in dark posts; the bonnet has its grille and a stripe
  for (const [a, b] of [[-1.28, -0.5], [-0.42, 0.34]]) S.fill(S.R('side', a, 1.5, b, 2.58, 0.05), GLASS, 0.05, { glass: true });
  S.line('side', [[-0.46, 1.22], [-0.46, 2.64]], '#0d0f10', 0.06);
  S.fill(S.R('side', 0.5, 1.4, 1.95, 1.47), '#e9e6da', 0.4);
  for (let z = 0.75; z < 1.75; z += 0.12) S.fill(S.R('side', z, 1.08, z + 0.06, 1.32), '#0d0f10', 0.7);
  S.fill(S.R('front', -0.62, 1.78, 0.62, 2.58, 0.05), GLASS, 0.05, { glass: true });
  S.fill(S.R('front', -0.33, 1.0, 0.33, 1.48, 0.05), '#0b0d0e', 0.6);
  S.fill(S.R('rear', -0.6, 1.5, 0.6, 2.58, 0.05), GLASS, 0.05, { glass: true });
}

function paintTipper(S) {
  const { z0, z1, w } = TIPPER;
  for (let z = z0 + 0.1; z < z1; z += 0.9) S.fill(S.R('side', z, 1.06, z + 0.08, 2.28), 'rgba(0,0,0,.28)', 0.6);
  S.fill(S.R('side', z0, 1.62, z1, 1.68), 'rgba(0,0,0,.25)', 0.6);
  S.fill(S.R('side', z0, 2.22, z1, 2.3), 'rgba(255,255,255,.12)', 0.5);
  S.fill(S.R('rear', -w, 1.62, w, 1.68), 'rgba(0,0,0,.3)', 0.6);
  for (const s of [1, -1]) S.reflect(S.P('rear', [[s * 0.75, 1.12], [s * 1.05, 1.12], [s * 0.9, 1.38]]), '#d8402a');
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
/** The textures of one kind, painted once. */
function workTextures(kind) {
  if (texCache.has(kind)) return texCache.get(kind);
  const S = new Sheet(kind);
  if (kind === 'van:camper') paintCamper(S);
  else if (kind === 'van:far:camper') paintFarCamper(S);
  else if (isFarLorry(kind)) paintFarLorry(S, kind);
  else if (kind.startsWith('van:far')) paintFarVan(S);
  else if (kind.startsWith('van')) paintVan(S, kind === 'van:rack');
  else if (kind === 'tractor') paintCab(S, 3.05, 1.24);
  else if (kind === 'rigid') paintRigid(S);
  else if (kind === 'trailer:caravan') paintCaravan(S);
  else if (kind === 'farm') paintFarm(S);
  else if (kind === 'trailer:tipper') paintTipper(S);
  else if (kind !== 'bike') paintTrailer(S, kind.slice(8));
  S.lamps(lampsOf(kind));
  const t = { col: texOf(S.col, true), mat: texOf(S.mat, false), emi: texOf(S.emi, false), plates: S.plates };
  texCache.set(kind, t);
  return t;
}

/** Paint every kind now, so nothing is painted while driving. */
export function paintAllWork() {
  const out = [];
  for (const k of WORK_KINDS) {
    const t = workTextures(k);
    out.push(t.col, t.mat, t.emi);
  }
  out.push(plateAtlas());
  return out;
}

// ---------------------------------------------------------------- material
const GLSL = `
uniform sampler2D tCol, tEmi, tMat, tPlate;
uniform vec4 uProj, uArch, uArch2, uPlateR, uPlateF;
uniform vec3 uRim, uTailC, uIndC, uHeadC, uMarkC;
uniform float uHead, uMarker, uReflect;
varying vec3 vP, vN, vPaint2; varying float vPart, vSide; varying vec2 vWUV; varying vec4 vLamp;
vec4 cC; vec4 cE; vec3 cM; bool cPlate; float wRough, wMetal;
bool inRect(vec2 uv, vec4 r) { return uv.x > r.x && uv.x < r.z && uv.y > r.y && uv.y < r.w; }
void project() {
  vec3 n = normalize(vN), a = abs(n); vec2 uv = vec2(-1.);
  // (as in carBody.js: how fast the place on the sheet changes follows from the place on the body, not from uv: where the
  // painting goes over from the side to the front, uv jumps, and the blurriest mip would draw a dotted line)
  vec3 dx = dFdx(vP), dy = dFdy(vP);
  bool flank = a.x > .62 && a.z < .6;
  if (flank) uv = vec2((vP.z - uProj.x) / uProj.y, .5 + vP.y / uProj.z * .5);
  else if (n.z > .2) uv = vec2(.5 + (vP.x + uProj.w) / (4. * uProj.w), vP.y / uProj.z * .5);
  else if (n.z < -.28) uv = vec2((-vP.x + uProj.w) / (4. * uProj.w), vP.y / uProj.z * .5);
  cC = vec4(0.); cE = vec4(0., 0., 0., 1.); cM = vec3(.45, 0., 0.); cPlate = false;
  if (uv.x < 0. || uv.y > 1. || uv.y < 0.) return;
  vec2 k = vec2(flank ? 1. / uProj.y : .25 / uProj.w, .5 / uProj.z);
  vec2 gx = (flank ? dx.zy : dx.xy) * k, gy = (flank ? dy.zy : dy.xy) * k;
  cC = textureGrad(tCol, uv, gx, gy); cE = textureGrad(tEmi, uv, gx, gy); cM = textureGrad(tMat, uv, gx, gy).rgb;
  bool rp = inRect(uv, uPlateR), fp = inRect(uv, uPlateF);
  if (rp || fp) {
    vec4 r = rp ? uPlateR : uPlateF; vec2 l = (uv - r.xy) / (r.zw - r.xy);
    float cell = floor(vLamp.w + .5); vec2 c = vec2(mod(cell, 4.), floor(cell / 4.));
    cC = vec4(texture2D(tPlate, (c + clamp(l, .02, .98)) / 4.).rgb, 1.); cM.r = .45; cPlate = true;
  }
}`;

/**
 * The material of one kind: paint, second paint, glass, trim and lamps in one.
 * `inst`: the lamp state (tail, indL, indR, plate) and the second paint are the
 * per-instance aLamp and aPaint2 attributes (and the wheels' aRoll, F-36); otherwise `lamps` (an object with
 * tail/indL/indR/head/marker materials, read every frame) and `paint2` give them.
 */
export function workMaterial(kind, { color = 0xffffff, inst = true, lamps = null, paint2 = 0xffffff, plate = 0, roll = new THREE.Vector3() } = {}) {
  const K = kindInfo(kind), tx = workTextures(kind);
  const v4 = new THREE.Vector4();
  const u = {
    tCol: { value: tx.col },
    tEmi: { value: tx.emi },
    tMat: { value: tx.mat },
    tPlate: { value: plateAtlas() },
    uProj: { value: new THREE.Vector4(...K.proj) },
    uArch: { value: new THREE.Vector4(...K.arch) },
    uArch2: { value: new THREE.Vector4(...(K.arch2 || [99, 99, 0, 0])) },
    uPlateR: { value: tx.plates.rear },
    uPlateF: { value: tx.plates.front },
    uRim: { value: new THREE.Vector3(...K.rim) },
    uTailC: { value: new THREE.Color(0xff1a0a) },
    uIndC: { value: new THREE.Color(0xff8a10) },
    uHeadC: { value: new THREE.Color(0xfff4e0) },
    uMarkC: { value: new THREE.Color(0xff8a10) },
    uHead: { value: 0.8 },
    uMarker: { value: 0 },
    uReflect: { value: 0 },
    uLampI: { value: v4 },
    uRollI: { value: roll },
    uPaint2: { value: new THREE.Color(paint2) },
  };
  if (lamps) {
    // a solo vehicle (the cast viewer's): its lamp materials say how bright
    Object.defineProperty(u.uLampI, 'value', { get: () => v4.set(lamps.tail.emissiveIntensity, lamps.indL.emissiveIntensity, lamps.indR.emissiveIntensity, plate) });
    Object.defineProperty(u.uHead, 'value', { get: () => lamps.head.emissiveIntensity });
    Object.defineProperty(u.uMarker, 'value', { get: () => lamps.marker.emissiveIntensity });
    Object.defineProperty(u.uReflect, 'value', { get: () => (lamps.marker.emissiveIntensity > 0 ? 0.25 : 0) });
  }
  const m = new THREE.MeshStandardMaterial({ color, metalness: 0.05, roughness: 0.45, envMapIntensity: 1.0 });
  if (inst) m.defines.WORK_INST = m.defines.WHEEL_INST = '';
  if (kind === 'bike') m.defines.WORK_BIKE = '';
  m.userData.work = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aPart; attribute vec2 aWUV;
#ifdef WORK_INST
attribute vec4 aLamp; attribute vec3 aPaint2;
#else
uniform vec4 uLampI; uniform vec3 uPaint2;
#endif
varying vec3 vP, vN, vPaint2; varying float vPart, vSide; varying vec2 vWUV; varying vec4 vLamp;
${WHEEL_VERT}
#ifdef WORK_BIKE
// The rider's legs: from the hip over the knee to the pedal, at the crank's angle
// (the instance's lamp state carries it where a car has its number plate).
void leg(float crank, inout vec3 p, inout vec3 n) {
  float right = (aPart > 9.5 && aPart < 11.5) || aPart > 14.5 ? 1. : 0.;
  float sx = 1. - 2. * right, a = crank + right * PI;
  vec2 hip = vec2(-.2, .97), foot = vec2(-.05 - sin(a) * .17, .39 - cos(a) * .17); // (z, y)
  p.x += sx * .1;
  if (aPart > 13.5) { p.zy += foot; return; }
  vec2 d = foot - hip; float L = length(d); vec2 u = d / L;
  float h = sqrt(max(0., .43 * .43 - L * L * .25));
  vec2 knee = (hip + foot) * .5 + vec2(-u.y, u.x) * h;
  bool thigh = aPart < 8.5 || (aPart > 9.5 && aPart < 10.5);
  vec2 A = thigh ? hip : knee, B = thigh ? knee : foot;
  vec2 e = normalize(B - A), s = vec2(-e.y, e.x);
  p.zy = A + (B - A) * p.y + s * p.z;
  n.zy = e * n.y + s * n.z;
}
#endif`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
${WHEEL_NORMAL}
#ifdef WORK_BIKE
vec3 bikeP = position;
if (aWheel.z > 0.) { // the wheel as geometry: its top goes forward
  float a = ROLL.x / aWheel.z, c = cos(a), s = sin(a); vec2 o = vec2(aWheel.z, aWheel.y); // (y, z)
  mat2 turn = mat2(c, s, -s, c);
  bikeP.yz = o + turn * (bikeP.yz - o);
  objectNormal.yz = turn * objectNormal.yz;
}
if ((aPart > 7.5 && aPart < 11.5) || (aPart > 13.5 && aPart < 15.5)) {
#ifdef WORK_INST
  leg(aLamp.w, bikeP, objectNormal);
#else
  leg(uLampI.w, bikeP, objectNormal);
#endif
}
#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef WORK_BIKE
transformed = bikeP;
#endif
${WHEEL_BEGIN}
vPart = aPart; vWUV = aWUV; vSide = position.x; vP = position; vN = normal;
#ifdef WORK_INST
vLamp = aLamp; vPaint2 = aPaint2;
#else
vLamp = uLampI; vPaint2 = uPaint2;
#endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>' + WHEEL_FRAG + GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 base = diffuseColor.rgb, col = base; wRough = .45; wMetal = .05;
vec4 lamp = vec4(0.); float beacon = 0.; float mk = 0., rf = 0.; vec3 refC = vec3(0.);
if (vPart > .5 && vPart < 1.5) { // wheel: the tyre, and a steel rim on the cap
  float d = length(vWUV); col = vec3(.014); wRough = .85; wMetal = 0.;
  if (d < .62) {
    float an = atan(vWUV.x, vWUV.y) + vRoll.x; // (+: these bodies are built facing +z, a car's facing -z)
    col = uRim; wRough = .38; wMetal = .4;
    if (d > .4 && d < .5) col = mix(uRim, vec3(.02), mix(smoothstep(.3, .7, cos(an * 8.)), .333 + .1 * cos(atan(vWUV.x, vWUV.y) * 8. + vRoll.x), spokeBlur(8.)));
    if (d > .55) col = uRim * .7;
    if (d < .24) col = uRim * .55;
  }
} else if (vPart > 1.5 && vPart < 2.5) { col = vec3(.006, .007, .008); wRough = .9; wMetal = 0.; }
else if (vPart > 5.5 && vPart < 6.5) { col = vec3(.62, .64, .66); wRough = .25; wMetal = 1.; }
else if (vPart > 2.5 && vPart < 3.5) { col = base; }
else if (vPart > 7.5) {
  if (vPart < 11.5) { col = vec3(.022, .028, .05); wRough = .85; } // trousers
  else if (vPart < 12.5) { col = vec3(.5, .3, .21); wRough = .6; }
  else if (vPart < 13.5) { col = vec3(.5); lamp.z = 1.; }
  else if (vPart < 15.5) { col = vec3(.02); wRough = .7; }
  else if (vPart < 16.5) { col = vec3(.25, .01, .01); lamp.x = 1.; }
  else if (vPart < 17.5) { col = vec3(.5, .18, .01); wRough = .15; beacon = max(vLamp.y, vLamp.z); }
  else { col = vec3(.04, .041, .046); wRough = .7; }
}
else if (vPart > 6.5) { col = vPaint2; }
else {
  if (abs(vP.x) > .45 && (distance(vP.zy, vec2(uArch.x, uArch.z)) < uArch.w || distance(vP.zy, vec2(uArch.y, uArch.z)) < uArch.w
    || distance(vP.zy, vec2(uArch2.x, uArch2.z)) < uArch2.w || distance(vP.zy, vec2(uArch2.y, uArch2.z)) < uArch2.w)) discard;
  project();
  if (vPart > 4.5) { // trim: dark plastic, carrying only the plate and the lamps painted on it
    col = cPlate ? cC.rgb : vec3(.03, .032, .035); wRough = cPlate ? .45 : .6; wMetal = 0.;
  } else {
    vec3 p = vPart > 3.5 ? vPaint2 : base;
    col = mix(mix(p, vPaint2, cM.g), cC.rgb, cC.a);
    wRough = cM.r; wMetal = .05 * (1. - cC.a) * (1. - cM.b);
  }
  // the dark housing round a lamp, then the lens itself
  float hous = clamp((1. - cE.a) * 2., 0., 1.);
  col = mix(col, vec3(.018, .019, .021), hous); wRough = mix(wRough, .12, hous);
  mk = min(cE.r, cE.g); rf = min(cE.r, cE.b); refC = cC.rgb; // a reflector shines in its own colour
  lamp = vec4(max(cE.r - mk - rf, 0.), max(cE.g - mk, 0.), max(cE.b - rf, 0.), mk);
  float lens = clamp(lamp.x + lamp.y + lamp.z + lamp.w, 0., 1.);
  if (lens > .01) {
    vec3 lc = (vec3(.3, .012, .01) * lamp.x + vec3(.4, .14, .01) * (lamp.y + lamp.w) + vec3(.55, .6, .63) * lamp.z) / max(lens, .001);
    col = mix(col, lc, smoothstep(.02, .35, lens)); wRough = mix(wRough, .07, lens);
  }
}
diffuseColor.rgb = col;
if (vP.y < .45 && (vPart < .5 || (vPart > 2.5 && vPart < 4.5) || vPart > 6.5)) diffuseColor.rgb *= smoothstep(.1, .42, vP.y) * .55 + .45;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = wRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = wMetal;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += uTailC * lamp.x * vLamp.x + uIndC * lamp.y * (vSide > 0. ? vLamp.y : vLamp.z) + uIndC * beacon + uHeadC * lamp.z * uHead + uMarkC * lamp.w * uMarker + refC * rf * uReflect * 2.5;`);
  };
  m.customProgramCacheKey = () => (inst ? 'flowwork-inst' : 'flowwork') + (kind === 'bike' ? '-bike' : '');
  return m;
}

// ---------------------------------------------------------------- a solo vehicle
/** One kind as ordinary meshes (the cast viewer's): the near body, its own material and a contact shadow. */
export function makeSoloWork(kind, { color, paint2, lamps, plate = 0, roll }) {
  const g = new THREE.Group();
  const mat = workMaterial(kind, { color, paint2, inst: false, lamps, plate, roll });
  const body = new THREE.Mesh(workGeometry(kind, 'near'), mat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const sh = new THREE.Mesh(contactShadowGeometry(), contactShadowMaterial());
  const [sw, sl, sz] = workShadow(kind);
  sh.scale.set(sw, 1, sl);
  sh.position.z = sz;
  sh.renderOrder = 2;
  g.add(sh);
  return { group: g, material: mat, body };
}
