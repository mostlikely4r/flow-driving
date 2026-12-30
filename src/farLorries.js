// F-48 slice 2B: the future's lorries, as mockups/F-48-future-freight.html draws them.
//
// Only what is different about them lives here: their shapes, their painting and their lamps. workBody.js merges,
// lights and shades them like today's, so a front is one draw and a trailer is one draw, on the same shader.
//
// Every place is x, metres from the lorry's nose, and y, metres up, as in the drawings. A front's z is `nose - x`;
// a trailer's origin is its king pin, 4.45 m behind the nose, so its z is `4.45 - x`.
//
// Colours: the cab, the trough and the beam have the cab's own paint; a container or a box the second paint (by number
// plate, vehicles.js). What is the same on every lorry (silver frames, the green and the blue container, the
// orange fin) is painted on the canvases.
import * as THREE from 'three';
import { HITCH, VARIANTS } from './variants.js';
import { BLUE } from './farCars.js';
import { L, P_BODY, P_DARK, P_PAINT, P_BODY2, P_TRIM, P_CHROME, P_PAINT2, P_RUBBER } from './workParts.js';

const PIN = VARIANTS.truck.frontLen / 2 - HITCH.truck.hitchZ; // the king pin, metres from the nose
const NOSE = { 'tractor:far': 3.05, 'tractor:low': 3.05, 'rigid:far': 5.1 };
const TOP = { 'tractor:far': 3.95, 'rigid:far': 3.85 }; // the cab's ridge
const BACK = { 'tractor:far': 2.6, 'rigid:far': 2.45 }; // the cab's back
const zOf = (kind) => { const o = NOSE[kind] ?? PIN; return (x) => o - x; };

// the containers: where the first begins, how long each is with its gap, how many; bottom, top and half width
const FIVE = { x: 3.25, len: 2.68, n: 5, y0: 1.25, y1: 4.0, w: 1.27 };
const LOADS = {
  'rigid:far': { x: 2.55, len: 2.5, n: 3, y0: 1.13, y1: 3.9, w: 1.25 },
  'trailer:far:five': FIVE,
  'trailer:far:four': { ...FIVE, n: 4 },
};
const GAP = 0.04;
const LEAN = 0.16; // of the beam's face: metres in per metre up
// the trough: from, to, the height of its shoulder; its axles and their wheels' radius
const TROUGH = {
  'rigid:far': { x0: 2.3, x1: 10.2, y: 1.0, axles: [7.02, 8.18], r: 0.5 },
  'trailer:far:five': { x0: 6.2, x1: 16.8, y: 1.1, axles: [12.9, 14.25, 15.6], r: 0.48 },
  'trailer:far:low': { x0: 4.75, x1: 16.8, y: 0.98, axles: [13.4, 14.6], r: 0.48 },
};
TROUGH['trailer:far:four'] = TROUGH['trailer:far:tank'] = TROUGH['trailer:far:five'];
const LOW = { axles: [2.1, 3.2], back: 4.25, box: 4.75, end: 16.66 };
const TANK = { y: 2.62, rx: 1.265, ry: 1.36, bands: [5.66, 8.26, 10.86, 13.46] };

export const FAR_LORRIES = [...Object.keys(NOSE), 'trailer:far:five', 'trailer:far:four', 'trailer:far:low', 'trailer:far:tank'];

/** The far trailer for a load of today's: one five-container lorry in four has its last place empty. */
export function farTrailer(trailerKind, plate) {
  if (trailerKind === 'box') return plate % 4 === 1 ? 'trailer:far:four' : 'trailer:far:five';
  return { curtain: 'trailer:far:low', reefer: 'trailer:far:tank' }[trailerKind] ?? null;
}

/** What workBody.js knows of a kind, on top of today's `K` of the same sort (see KINDS there). */
export function farLorryInfo(kind, K) {
  const z = zOf(kind), T = TROUGH[kind];
  if (kind === 'tractor:far') return { ...K, arch: [z(0.95), 99, 0.52, 0.58] };
  if (kind === 'tractor:low') return { ...K, proj: [-3.1, 6.2, 4.1, 1.35], arch: [...LOW.axles.map(z), 0.48, 0.54] };
  if (kind === 'rigid:far') return { ...K, arch: [z(1), z(T.axles[0]), T.r, T.r + 0.06], arch2: [z(T.axles[1]), 99, T.r, T.r + 0.06] };
  return { ...K, PX: 80, arch: [z(T.axles[0]), z(T.axles[1]), T.r, T.r + 0.06], arch2: [T.axles[2] ? z(T.axles[2]) : 99, 99, T.r, T.r + 0.06] };
}

// ---------------------------------------------------------------- shapes
const lin = (pts) => (x) => {
  let i = 0;
  while (i < pts.length - 2 && x > pts[i + 1][0]) i++;
  const [a, ya] = pts[i], [b, yb] = pts[i + 1];
  return ya + (yb - ya) * Math.max(0, Math.min(1, (x - a) / (b - a)));
};
const flat = (d) => ({ ...d, step: 99 }); // (long straight pieces need no sections in between)

/** Lean a loft in: its half width at height y is `w(y)`, where it was built `w0` wide. */
const leanIn = (w, w0) => (v) => { v[0] *= w(v[1]) / w0; };

export function buildFarLorry(A, d, kind) {
  const z = zOf(kind);
  if (kind === 'tractor:low') return buildLowCab(A, d, z);
  if (NOSE[kind]) buildCab(A, d, z, BACK[kind], TOP[kind]);
  if (kind === 'tractor:far') return buildChassis(A, d, z);
  buildTrough(A, d, z, kind);
  if (kind === 'trailer:far:low') buildLowBox(A, d, z);
  else {
    if (kind !== 'rigid:far') A.box(P_DARK, 2.3, 0.16, 3.4, 0, 1.17, z(4.95)); // the frame ahead of the trough
    if (kind === 'trailer:far:tank') buildTank(A, d, z);
    else buildLoad(A, d, z, LOADS[kind]);
  }
  if (kind !== 'rigid:far') for (const s of [1, -1]) A.box(P_DARK, 0.08, 0.8, 0.08, s * 0.9, 0.62, z(6.6)); // landing legs
}

/** One slanted windscreen, a ridge on the roof up to the load, and the fin. */
function buildCab(A, d, z, back, top) {
  const roof = lin([[0, 1.1], [0.03, 1.2], [0.3, 1.75], [0.5, 2.13], [0.72, 2.5], [0.95, 2.83], [1.22, 3.08], [1.7, 3.2], [back - 0.12, top], [back, top]]);
  const under = lin([[0, 0.5], [0.08, 0.42], [1.6, 0.42]]);
  const wide = lin([[0.42, 1.2], [0.8, 1.25], [1.3, 1.2], [3.1, 0.95], [top, 0.7]]), x = (q) => z(0) - q;
  // (two pieces: the step behind the wheel is an end of its own, or the back's painting would fall on it)
  A.rbox({ z0: z(back), z1: z(1.6), w: 1.25, y0: 0.75, y1: (q) => roof(x(q)), rTop: 0.09, rBot: 0.05, at: [1.7, back - 0.12].map(z), deform: leanIn(wide, 1.25) }, flat(d), P_BODY, [P_PAINT, P_PAINT]);
  A.rbox({
    z0: z(1.6), z1: z(0), w: (q) => 1.25 - 0.07 * Math.max(0, 1 - x(q) / 0.3) ** 2, y0: (q) => under(x(q)), y1: (q) => roof(x(q)), rTop: 0.09, rBot: 0.05, e1: 0.07, k1: [1, 0.2, 0.4],
    at: (d.small ? [0.3, 0.5, 0.72, 0.95, 1.22] : [0.3, 0.72, 1.22]).map(z), deform: leanIn(wide, 1.25),
  }, flat(d), P_BODY, [P_PAINT, P_BODY]);
  A.box(P_DARK, 1.6, 0.6, 1.3, 0, 0.8, z(1)); // inside the arches
  // the fin: only what stands above the ridge is orange (paintCab)
  const f = finOf(roof, top);
  A.add(prism(f.map(([a, y]) => [z(a), y]), 0.05), P_BODY);
  const r = 0.52 - (top < 3.9 ? 0.02 : 0);
  for (const s of [1, -1]) {
    A.box(P_TRIM, 0.3, 0.04, 0.05, s * 1.24, 2.22, z(0.86));
    A.box(P_TRIM, 0.3, 0.04, 0.05, s * 1.26, 1.72, z(0.86));
    A.sbox({ z0: z(0.96), z1: z(0.78), w: 0.06, y0: 1.66, y1: 2.28, rTop: 0.03, rBot: 0.03, e0: 0.02, e1: 0.04, x: s * 1.42 }, d, P_TRIM); // mirror
    A.wheel(d, s * 1.0, r, z(top < 3.9 ? 1 : 0.95), r, 0.32);
  }
}
const finOf = (roof, top) => [[1.7, roof(1.7) - 0.03], [2.0, 3.72], [2.26, Math.min(3.8, top - 0.03)], [2.3, roof(2.3) - 0.06]];

/** Behind the cab of an articulated lorry: the frame, the fifth wheel and the driven axle. */
function buildChassis(A, d, z) {
  A.box(P_DARK, 1.0, 0.3, 3.9, 0, 0.85, z(4.1));
  A.box(P_DARK, 0.9, 0.12, 1.2, 0, 1.1, z(4.45));
  for (const s of [1, -1]) {
    A.sbox({ z0: z(3.75), z1: z(2.7), w: 0.28, y0: 0.56, y1: 1.04, rTop: 0.06, rBot: 0.06, x: s * 0.94 }, d, P_PAINT); // a tank in the cab's colour
    A.wheel(d, s * 0.98, 0.52, z(4.5), 0.52, 0.5);
    A.box(P_TRIM, 0.56, 0.05, 1.2, s * 0.98, 1.08, z(4.5)); // mudguard
  }
}

/** The trough the load stands in, and the beam at its end that carries the lamps: all in the cab's colour. */
function buildTrough(A, d, z, kind) {
  const { x0, x1, y, axles, r } = TROUGH[kind], x = (q) => z(0) - q;
  const lip = y + 0.12;
  const over = lin([[x0, y], [x0 + 0.3, lip], [x1, lip]]);
  A.rbox({ z0: z(x1 - 0.55), z1: z(x0), w: 1.25, y0: 0.78, y1: (q) => over(x(q)), rTop: 0.02, rBot: 0.03, at: [z(x0 + 0.3)] }, flat(d), P_BODY, [P_PAINT, P_PAINT]);
  // (its face leans in towards the top: a flat one would throw your own headlights straight back, over the lamps)
  const end = z(x1);
  A.rbox({ z0: end, z1: z(x1 - 0.55), w: 1.25, y0: 0.62, y1: lip, rTop: 0.02, rBot: 0.03, e0: 0.02, deform: (v) => { if (v[2] < end + 0.1) v[2] += LEAN * (v[1] - 0.62); } }, flat(d), P_BODY, [P_BODY, P_PAINT]);
  const a = axles[0], b = axles[axles.length - 1];
  A.box(P_DARK, 1.4, 0.55, b - a + 1.3, 0, 0.76, z((a + b) / 2)); // inside the arches, and over the wheels
  A.box(P_DARK, 2.42, 0.03, b - a + 1.3, 0, lip - 0.03, z((a + b) / 2));
  for (const s of [1, -1]) {
    A.box(P_PAINT, 0.12, 0.3, 0.13, s * 1.185, lip + 0.12, z(x1 - 0.165)); // the beam's ends come up beside the load
    for (const q of axles) A.wheel(d, s * 1.0, r, z(q), r, 0.44);
  }
}

/** Square containers, each on its own, with a dark line between them. */
function buildLoad(A, d, z, { x, len, n, y0, y1, w }) {
  const end = x + n * len - GAP;
  if (d.small) {
    A.box(P_DARK, 2 * w - 0.12, y1 - y0 - 0.12, end - x - 0.1, 0, (y0 + y1) / 2, z((x + end) / 2));
    for (let i = 0; i < n; i++) {
      const a = x + i * len, b = a + len - GAP;
      A.rbox({ z0: z(b), z1: z(a), w, y0, y1: y1 - 0.01, rTop: 0.025, rBot: 0.02 }, flat(d), P_BODY2, [i === n - 1 ? P_BODY2 : P_DARK, i ? P_DARK : z(0) > 5 ? P_PAINT2 : P_BODY2]); // (a rigid's front view is its cab's)
      A.box(P_CHROME, 2 * w - 0.05, 0.03, b - a - 0.02, 0, y1 - 0.015, z((a + b) / 2)); // its silver lid
    }
  } else {
    A.rbox({ z0: z(end), z1: z(x), w, y0, y1: y1 - 0.01, rTop: 0.02, rBot: 0.02 }, flat(d), P_BODY2, [P_BODY2, z(0) > 5 ? P_PAINT2 : P_BODY2]);
    A.box(P_CHROME, 2 * w - 0.05, 0.03, end - x - 0.02, 0, y1 - 0.015, z((x + end) / 2));
  }
  if (n !== 4) return;
  // the empty place: the trough's floor between two low sides, with the locks a container drops onto
  const T = TROUGH['trailer:far:four'], a = end + 0.1, b = T.x1 - 0.14, y = T.y + 0.12;
  A.box(P_DARK, 2.3, 0.03, b - a, 0, y + 0.005, z((a + b) / 2));
  for (const s of [1, -1]) {
    A.box(P_PAINT, 0.07, 0.13, b - end, s * 1.21, y + 0.06, z((end + b) / 2));
    for (const q of [a + 0.15, b - 0.15]) A.box(P_TRIM, 0.16, 0.06, 0.16, s * 1.05, y + 0.05, z(q));
  }
  for (const q of [0.25, 0.5, 0.75]) A.box(P_TRIM, 2.3, 0.05, 0.1, 0, y + 0.03, z(a + (b - a) * q));
}

/** The driver sits low, under the front of the first box, which leans back in one line with the windscreen. */
function buildLowCab(A, d, z) {
  const q0 = flat(d), x = (q) => z(0) - q;
  const roof = lin([[0, 0.9], [0.1, 1.02], [0.85, 1.86], [1.12, 2.12], [1.6, 2.12]]), under = lin([[0, 0.48], [0.08, 0.4], [1.2, 0.4], [1.55, 0.78], [1.6, 0.78]]);
  const wide = lin([[0.4, 1.2], [0.7, 1.27], [1.1, 1.27], [2.14, 1.12]]);
  A.rbox({
    z0: z(1.6), z1: z(0), w: (q) => 1.27 - 0.07 * Math.max(0, 1 - x(q) / 0.3) ** 2, y0: (q) => under(x(q)), y1: (q) => roof(x(q)), rTop: 0.06, rBot: 0.05, e1: 0.07, k1: [1, 0.2, 0.4],
    at: [0.1, 0.85, 1.12, 1.2, 1.55].map(z), deform: leanIn(wide, 1.27),
  }, q0, P_BODY, [P_PAINT, P_BODY]);
  // the skirt under the box, with both axles
  A.rbox({ z0: z(LOW.back), z1: z(1.5), w: 1.265, y0: 0.78, y1: 1.11, rTop: 0.01, rBot: 0.03 }, q0, P_BODY, [P_PAINT, P_PAINT]);
  A.box(P_DARK, 1.4, 0.55, 2.5, 0, 0.76, z(2.7));
  A.box(P_DARK, 2.42, 0.03, 2.3, 0, 1.075, z(2.75));
  // the box: a wedge over the driver, then down to the skirt
  const front = lin([[1.12, 2.14], [2.05, 3.87], [2.25, 3.985], [LOW.back, 3.985]]), broad = lin([[1.12, 1.13], [1.6, 1.2], [2.25, 1.27], [LOW.back, 1.27]]);
  const box = { w: (q) => broad(x(q)), y1: (q) => front(x(q)), rTop: 0.12, rBot: 0.01 };
  A.rbox({ ...box, z0: z(1.6), z1: z(1.12), y0: 2.1 }, q0, P_BODY2);
  A.rbox({ ...box, z0: z(LOW.back), z1: z(1.6), y0: 1.1, at: [2.05, 2.25].map(z) }, q0, P_BODY2, [P_PAINT2, P_PAINT2]);
  for (const s of [1, -1]) {
    A.box(P_TRIM, 0.22, 0.04, 0.05, s * 1.27, 1.62, z(0.8));
    A.sbox({ z0: z(0.88), z1: z(0.72), w: 0.06, y0: 1.2, y1: 1.7, rTop: 0.03, rBot: 0.03, e0: 0.02, e1: 0.04, x: s * 1.42 }, d, P_TRIM); // mirror
    for (const q of LOW.axles) A.wheel(d, s * 1.03, 0.48, z(q), 0.48, 0.4);
  }
}

/** The long box behind it, and the bellows between the two. */
function buildLowBox(A, d, z) {
  A.rbox({ z0: z(LOW.end), z1: z(LOW.box), w: 1.27, y0: 1.09, y1: 4.0, rTop: 0.12, rBot: 0.01, e0: 0.04, e1: 0.12, k0: [1, 1, 0], k1: [1, 1, 0] }, flat(d), P_BODY2);
  // round about the king pin, so it can turn without a gap; pleated where it is ever seen, at the sides
  const pos = [], idx = [], ring = [], near = !!d.small, R = 1.21, y0 = 0.95, y1 = 3.9;
  for (const s of [1, -1]) {
    const n = near ? 24 : 4, reach = near ? 1.15 : 1.0; // radians to either side
    for (let i = 0; i <= n; i++) { const a = reach * ((2 * i) / n - 1); ring.push([s * Math.cos(a), s * Math.sin(a), near && i % 2 ? R - 0.07 : R]); }
  }
  // (its own corners for every pleat, so each is flat and catches the light by itself)
  ring.forEach(([c, s, r], i) => {
    const [c2, s2, r2] = ring[(i + 1) % ring.length], n = pos.length / 3;
    // (round the circle from +x to +z: seen from outside, that is to the left)
    pos.push(c * r, y0, s * r, c * r, y1, s * r, c2 * r2, y1, s2 * r2, c2 * r2, y0, s2 * r2, 0, y1, 0);
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3, n + 1, n + 4, n + 2);
  });
  A.add(geo(pos, idx), P_RUBBER);
}

/** The milk tank: round, smooth and pale, with four silver bands. */
function buildTank(A, d, z) {
  const near = !!d.small, n = near ? 28 : 12;
  const ends = near ? [[0, 0], [0.02, 0.45], [0.08, 0.7], [0.2, 0.87], [0.34, 0.96], [0.5, 1]] : [[0, 0], [0.05, 0.6], [0.2, 0.87], [0.5, 1]];
  const st = [...ends.map(([x, k]) => [3.22 + x, k]), ...ends.map(([x, k]) => [16.65 - x * 1.1, k]).reverse()];
  A.add(lathe(st, n, z), P_BODY2);
  if (near) for (const x of TANK.bands) A.add(lathe([[x - 0.06, 1], [x - 0.06, 1.008], [x + 0.06, 1.008], [x + 0.06, 1]], n, z), P_CHROME);
  A.box(P_TRIM, 0.5, 0.05, 9.2, 0, 4.0, z(9.8)); // the walkway
  for (const x of [5, 8, 11, 14.5]) A.box(P_DARK, 1.7, 0.4, 0.3, 0, 1.36, z(x)); // the saddles
}
/** An oval body through stations [x, share of the full radius]. */
function lathe(st, n, z) {
  const pos = [], idx = [];
  st.forEach(([x, k], i) => {
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2;
      pos.push(Math.cos(a) * TANK.rx * k, TANK.y + Math.sin(a) * TANK.ry * k, z(x));
      if (i) { const p = (i - 1) * n + j, q = (i - 1) * n + ((j + 1) % n); idx.push(p, p + n, q, q, p + n, q + n); }
    }
  });
  return geo(pos, idx);
}
/** An outline in the side view ([z, y], any way round), 2 w thick, on the middle line. */
function prism(pts, w) {
  const v = pts.map(([z, y]) => new THREE.Vector2(z, y)), pos = [], idx = [];
  const p = THREE.ShapeUtils.area(v) > 0 ? pts : [...pts].reverse(); // (counter-clockwise with z to the right: that is seen from -x)
  const quad = (...c) => { const n = pos.length / 3; for (const q of c) pos.push(...q); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  const at = (i, x) => [x, p[i % 4][1], p[i % 4][0]];
  quad(at(0, -w), at(1, -w), at(2, -w), at(3, -w));
  quad(at(3, w), at(2, w), at(1, w), at(0, w));
  for (let i = 0; i < 4; i++) quad(at(i, -w), at(i, w), at(i + 1, w), at(i + 1, -w));
  return geo(pos, idx);
}
function geo(pos, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- painting (`S`: a Sheet of workBody.js)
const SILVER = '#cdd4d6', FRAME = '#0b0e10', SEAM = 'rgba(0,0,0,.6)', FOLD = 'rgba(0,0,0,.3)', GREEN = '#6f9165', BLUEBOX = '#4f86ab', FIN = '#d9581f';
const RED = '#d8402a', YELLOW = '#e8c84a';
const mirrored = (half) => [...half, ...half.slice().reverse().map(([x, y]) => [-x, y])];

export function paintFarLorry(S, kind) {
  const z = zOf(kind), at = (pts) => pts.map(([x, y]) => [z(x), y]);
  const load = LOADS[kind];
  if (kind === 'tractor:low') paintLowCab(S, at);
  else if (NOSE[kind]) paintCab(S, at, z, TOP[kind], BACK[kind]);
  if (load) {
    const { x, len, n, y0, y1, w } = load;
    for (let i = 0; i < n; i++) container(S, 'side', z(x + i * len + len - GAP), y0, z(x + i * len), y1, [null, GREEN, null, BLUEBOX, null][i]);
    if (n > 3) container(S, 'front', -w, y0, w, y1, null);
    container(S, 'rear', -w, y0, w, y1, n === 4 ? BLUEBOX : null);
    for (const s of [1, -1]) S.reflect(S.R('rear', s * (w - 0.08), y0 + 0.14, s * (w - 0.025), y1 - 0.22), RED);
  } else if (kind === 'trailer:far:low') paintLowBox(S, z);
  else if (kind === 'trailer:far:tank') paintTank(S, z);
  const T = TROUGH[kind];
  if (!T) return;
  // the trough and its beam: a fold, the strips that shine back, the plate
  S.line('side', at([[T.x0 + 0.2, T.y - 0.12], [T.x1 - 0.3, T.y - 0.12]]), FOLD, 0.014);
  for (const x of stripsOf(T)) S.reflect(S.R('side', z(x + 0.5), T.y + 0.035, z(x), T.y + 0.085), YELLOW);
  S.reflect(S.R('rear', -1.17, 1.085, 1.17, 1.135), RED);
  S.line('rear', [[-1.25, 0.7], [-0.32, 0.7]], FOLD, 0.01);
  S.line('rear', [[0.32, 0.7], [1.25, 0.7]], FOLD, 0.01);
  for (const s of [1, -1]) S.fill(S.R('rear', s * 0.46, 0.7, s * 1.225, 1.075, 0.05), '#15171a', 0.5); // (dark behind the lamps: a red lorry's would drown in its paint)
  S.plate('rear', 0.65);
}
const stripsOf = (T) => { const out = []; for (let x = T.x0 + 0.5; x < T.x1 - 0.7; x += 0.9) out.push(x); return out; };

/** A stroke between two points, `w` metres wide in either direction (a canvas line is as wide as its sheet is stretched). */
function stroke(S, view, [a, b], [c, e], w, color, rough = 0.45, o = {}) {
  const l = Math.hypot(c - a, e - b), nx = ((e - b) / l) * (w / 2), ny = (-(c - a) / l) * (w / 2);
  S.fill(S.P(view, [[a + nx, b + ny], [c + nx, e + ny], [c - nx, e - ny], [a - nx, b - ny]]), color, rough, o);
}
const disc = (x, y, r) => Array.from({ length: 24 }, (_, i) => [x + r * Math.cos((i / 12) * Math.PI), y + r * Math.sin((i / 12) * Math.PI)]);

/** One face of a container: a silver frame, a pressed cross with a light and a dark edge, a round boss. `color` null: the second paint. */
function container(S, view, a0, y0, a1, y1, color) {
  const e = 0.1, mx = (a0 + a1) / 2, my = (y0 + y1) / 2, [x0, x1] = [Math.min(a0, a1), Math.max(a0, a1)];
  if (color) S.fill(S.R(view, x0, y0, x1, y1), color, 0.45);
  for (const [cx, cy] of [[x0 + e, y0 + e], [x1 - e, y0 + e], [x0 + e, y1 - e], [x1 - e, y1 - e]]) {
    stroke(S, view, [cx, cy], [mx, my], 0.15, 'rgba(0,0,0,.09)');
    stroke(S, view, [cx, cy + 0.075], [mx, my + 0.075], 0.035, 'rgba(255,255,255,.5)');
    stroke(S, view, [cx, cy - 0.075], [mx, my - 0.075], 0.035, 'rgba(0,0,0,.38)');
  }
  S.fill(S.P(view, disc(mx, my, 0.2)), 'rgba(0,0,0,.45)', 0.45);
  S.fill(S.P(view, disc(mx, my + 0.012, 0.175)), SILVER, 0.4);
  S.fill(S.P(view, disc(mx, my, 0.09)), 'rgba(0,0,0,.16)', 0.4);
  for (const r of [[x0, y0, x1, y0 + e], [x0, y1 - e, x1, y1], [x0, y0, x0 + e, y1], [x1 - e, y0, x1, y1]]) S.fill(S.R(view, ...r), SILVER, 0.35);
  for (const [p, q] of [[[x0 + e, y0 + e], [x1 - e, y0 + e]], [[x0 + e, y1 - e], [x1 - e, y1 - e]], [[x0 + e, y0 + e], [x0 + e, y1 - e]], [[x1 - e, y0 + e], [x1 - e, y1 - e]]]) stroke(S, view, p, q, 0.02, 'rgba(0,0,0,.5)');
}

/** Blue glass, lighter towards the top, in a dark edge. */
function glass(S, view, pts, y0, y1, edge = 0.05) {
  const g = S.col.createLinearGradient(0, S.Y(view, y1), 0, S.Y(view, y0));
  BLUE.forEach((c, i) => g.addColorStop(i / 2, c));
  pts.forEach((p, i) => stroke(S, view, p, pts[(i + 1) % pts.length], edge, FRAME, 0.3));
  S.fill(S.P(view, pts), g, 0.05, { glass: true });
}

function paintCab(S, at, z, top, back) {
  // ---- side: the windscreen comes round the corner; the window behind it, the door, the edge of the ridge
  glass(S, 'side', at([[-0.1, 1.24], [-0.1, 1.77], [0.7, 2.6], [1.2, 3.03], [1.36, 3.02], [0.74, 1.5], [0.6, 1.26]]), 1.2, 3.05);
  glass(S, 'side', at([[0.88, 1.52], [1.43, 2.84], [2.1, 2.84], [2.1, 1.52]]), 1.4, 2.95);
  stroke(S, 'side', ...at([[1.45, 1.5], [1.72, 2.86]]), 0.045, FRAME, 0.35);
  S.line('side', at([[0.78, 1.34], [2.2, 1.34], [2.2, 3.0]]), SEAM, 0.014);
  S.line('side', at([[0.78, 1.34], [0.78, 1.14]]), SEAM, 0.014);
  S.line('side', at([[1.3, 3.1], [back, 3.1]]), FOLD, 0.014);
  S.line('side', at([[0.02, 1.1], [back, 1.1]]), FOLD, 0.014);
  S.fill(S.R('side', z(2.1), 1.38, z(1.94), 1.42, 0.01), '#22282b', 0.3);
  // ---- the fin: everything above the ridge
  const ridge = lin([[1.7, 3.2], [back - 0.12, top]]), f = finOf(ridge, top);
  S.fill(S.P('side', at([[1.72, ridge(1.72) + 0.012], [1.97, 3.76], [2.28, Math.min(3.84, top)], [2.32, ridge(2.32) + 0.012]])), FIN, 0.45);
  S.fill(S.P('front', [[-0.075, f[0][1] + 0.05], [-0.055, 3.74], [0.055, 3.74], [0.075, f[0][1] + 0.05]]), FIN, 0.45);
  // ---- front
  glass(S, 'front', mirrored([[0, 1.23], [1.1, 1.31], [0.85, 3.0], [0, 3.04]]).reverse(), 1.22, 3.04, 0.07);
  for (const s of [1, -1]) stroke(S, 'front', [s * 0.1, 1.3], [s * 0.8, 1.44], 0.025, '#050607');
  S.line('front', [[-1.22, 1.1], [1.22, 1.1]], FOLD, 0.014);
  S.fill(S.R('front', -1.25, 0.4, 1.25, 0.47), '#141617', 0.6);
  S.plate('front', 0.52);
}

function paintLowCab(S, at) {
  // ---- side: windscreen and door glass; the box's silver line and its panel
  glass(S, 'side', at([[-0.05, 1.05], [0.05, 1.14], [0.8, 1.88], [1.06, 1.82], [0.5, 1.05]]), 1.0, 1.84, 0.04);
  glass(S, 'side', at([[0.62, 1.06], [1.16, 1.8], [1.5, 1.8], [1.5, 1.06]]), 1.0, 1.84, 0.04);
  S.line('side', at([[0.55, 0.98], [1.56, 0.98], [1.56, 1.95]]), SEAM, 0.012);
  stroke(S, 'side', ...at([[1.66, 1.12], [1.66, 2.02]]), 0.08, SILVER, 0.35);
  stroke(S, 'side', ...at([[1.65, 1.98], [2.52, 4.0]]), 0.08, SILVER, 0.35);
  panel(S, 'side', at([[2.45, 1.5], [2.5, 1.45], [4.0, 1.45], [4.05, 1.5], [4.05, 3.55], [4.0, 3.6], [2.7, 3.6], [2.64, 3.55]]));
  // ---- front: the lower, wide windscreen, the brow, and the paler face of the box above it
  glass(S, 'front', mirrored([[0, 1.08], [1.15, 1.1], [1.02, 1.82], [0, 1.85]]).reverse(), 1.05, 1.86, 0.05);
  for (const s of [1, -1]) stroke(S, 'front', [s * 0.1, 1.13], [s * 0.75, 1.22], 0.025, '#050607');
  S.fill(S.P('front', [[-1.06, 2.2], [1.06, 2.2], [0.97, 3.86], [-0.97, 3.86]]), 'rgba(255,255,255,.3)', 0.45);
  S.line('front', [[-1.05, 2.75], [1.05, 2.75]], FOLD, 0.014);
  S.fill(S.R('front', -1.27, 0.38, 1.27, 0.45), '#141617', 0.6);
  S.plate('front', 0.48);
}
/** A pressed panel in the box's own colour, a shade darker. */
function panel(S, view, pts) {
  S.fill(S.P(view, pts), 'rgba(18,12,48,.24)', 0.42);
  pts.forEach((p, i) => stroke(S, view, p, pts[(i + 1) % pts.length], 0.022, 'rgba(0,0,0,.45)'));
}

function paintLowBox(S, z) {
  const oct = (a, b, y0, y1, c = 0.14) => [[a, y0 + c], [a + c, y0], [b - c, y0], [b, y0 + c], [b, y1 - c], [b - c, y1], [a + c, y1], [a, y1 - c]];
  for (const x of [5.0, 8.85, 12.7]) panel(S, 'side', oct(z(x + 3.55), z(x), 1.45, 3.6));
  panel(S, 'rear', oct(-0.92, 0.92, 1.45, 3.6));
  S.line('rear', [[0, 1.45], [0, 3.6]], 'rgba(0,0,0,.75)', 0.018);
  for (const s of [1, -1]) {
    S.fill(S.R('rear', s * 0.08, 2.1, s * 0.13, 2.7, 0.02), SILVER, 0.3);
    S.reflect(S.R('rear', s * 1.17, 1.3, s * 1.225, 3.7), RED);
  }
}

function paintTank(S, z) {
  S.fill(S.R('side', z(15.6), 2.45, z(4.2), 2.68), BLUEBOX, 0.45);
  for (const x of TANK.bands) S.fill(S.R('side', z(x + 0.06), 1.2, z(x - 0.06), 4.0), '#aab2b6', 0.35);
  // the end: a seam, the manhole
  const ring = (r, w, c) => { const p = Array.from({ length: 41 }, (_, i) => [r * 0.93 * Math.cos((i / 20) * Math.PI), TANK.y + r * Math.sin((i / 20) * Math.PI)]); for (let i = 0; i < 40; i++) stroke(S, 'rear', p[i], p[i + 1], w, c); };
  ring(1.0, 0.03, 'rgba(0,0,0,.4)');
  S.fill(S.P('rear', disc(0, TANK.y, 0.27)), '#8c9599', 0.4);
  S.fill(S.P('rear', disc(0, TANK.y, 0.23)), SILVER, 0.35);
  for (const s of [1, -1]) for (const [a, b] of [[0.35, 0.75], [-0.75, -0.35]]) {
    // the outline shines back in two arcs a side: nothing else on the road is round
    const p = [0, 0.33, 0.67, 1].map((t) => a + (b - a) * t).map((q) => [s * 1.1 * Math.cos(q), TANK.y + 1.18 * Math.sin(q)]);
    const q = p.map(([x, y]) => [x * 0.955, TANK.y + (y - TANK.y) * 0.955]).reverse();
    S.reflect(S.P('rear', [...p, ...q]), RED);
  }
}

// ---------------------------------------------------------------- lamps
export function farLorryLamps(kind) {
  const z = zOf(kind), out = [], T = TROUGH[kind];
  if (kind === 'tractor:low') {
    out.push(
      L('head', 'front', 0.715, 0.76, 0.53, 0.2, [[0.715, 0.76, 1.1]]), L('ind', 'front', 1.1, 0.76, 0.24, 0.2, [[1.1, 0.76, 0.9]]),
      L('head', 'side', z(0.2), 0.76, 0.4, 0.2, []), L('ind', 'side', z(0.5), 0.76, 0.15, 0.2, [], { sideEm: 0.5 }),
      L('marker', 'front', 0.9, 3.72, 0.1, 0.05, [[0.9, 3.72, 0.6, z(1.96)]]),
    );
  } else if (NOSE[kind]) {
    out.push(
      L('head', 'front', 0.675, 0.835, 0.55, 0.23, [[0.675, 0.835, 1.1]]), L('ind', 'front', 1.075, 0.835, 0.25, 0.23, [[1.075, 0.835, 0.9]]),
      L('head', 'side', z(0.2), 0.835, 0.38, 0.23, []), L('ind', 'side', z(0.46), 0.835, 0.12, 0.23, [], { sideEm: 0.5 }),
      L('marker', 'front', 0.55, 3.32, 0.1, 0.05, [[0.55, 3.32, 0.6, z(1.78)]]),
    );
  }
  if (!T) return out;
  out.push(L('tail', 'rear', 0.96, 0.89, 0.45, 0.3, [[0.86, 0.89, 0.95], [1.06, 0.89, 0.95]]), L('ind', 'rear', 0.61, 0.89, 0.22, 0.3, [[0.61, 0.89, 1.0]]));
  // high up at the back, on the load's own corners
  const load = LOADS[kind], end = load ? z(load.x + load.n * load.len - GAP) : z(LOW.end);
  if (kind === 'trailer:far:tank') out.push(L('marker', 'rear', 0.7, 3.4, 0.1, 0.06, [[0.7, 3.4, 0.6, z(16.6)]]));
  else out.push(L('marker', 'rear', 1.12, (load ? load.y1 : 4.0) - (load ? 0.05 : 0.16), 0.1, 0.05, [[1.12, 3.85, 0.6, end]]));
  // along the side: on the trough, and on the load's lower edge ahead of it
  if (load && load.n > 3) out.push(L('marker', 'side', z(4.3), load.y0 + 0.05, 0.1, 0.05, [], { sideEm: 0.6 }));
  const gaps = stripsOf(T);
  for (let i = 0; i < gaps.length; i += 2) out.push(L('marker', 'side', z(gaps[i] - 0.2), T.y + 0.06, 0.1, 0.05, [], { sideEm: 0.6 }));
  return out;
}

/** The contact shadow under one part: [width, length, centre z]. */
export function farLorryShadow(kind) {
  const z = zOf(kind);
  if (kind === 'tractor:far') return [3.0, 6.4, 0];
  if (kind === 'tractor:low') return [3.1, 4.6, z(2.15)];
  if (kind === 'rigid:far') return [3.0, 10.6, 0];
  const x0 = kind === 'trailer:far:low' ? 4.4 : 3.25;
  return [3.1, 16.8 - x0 + 0.6, z((x0 + 16.8) / 2)];
}
/** Half the width of the side its lamps are on. */
export const farLorrySide = (kind) => (kind.endsWith('low') ? 1.265 : 1.25);
