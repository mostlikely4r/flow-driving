// F-89 build E: the shapes along the guideway: the gatehouse, the pillars, the portal at a node, the
// planted verge, and what stands in the fields to look at. All concrete, blue glass and green: things
// an engineer of 1990 would have drawn. Where the sights stand is rideSights.js's.
import * as THREE from 'three';
import { GeoBuilder, mat, groundQuad } from './geo.js';
import { mulberry32, hash01 } from './util.js';
import { FAR_Y } from './land.js';
import { N_FIELD_Y } from './nroad.js';
import { Pieces } from './tunnelScenery.js';
import { person, hull } from './futureHill.js';
import { LEAVES, FLOWERS } from './futureNroad.js';
import { buildLandmark } from './landmarkScenery.js';
import { TURBINES } from './rideSights.js';

const Z = [0, 0], Z4 = [Z, Z, Z, Z];
const shade = (c, k) => c.map((v) => v * k);

/** The track's own concrete, with a colour per piece for its weathering; and the lake's water, lifted off the far plane. */
export function guidewayMaterials(M) {
  M.gwConcrete = new THREE.MeshStandardMaterial({ map: M.nConcreteX.map, roughness: 0.93, vertexColors: true, side: THREE.DoubleSide });
  M.sightWater = M.nWater.clone();
  Object.assign(M.sightWater, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -40 });
}

// ------------------------------------------------------------------ the track's parts
/** A round pillar `h` high that widens into what it carries: `rx` across and `rz` along at its top. */
export function pillarGeo(h, rx = 1.5, rz = 0.62, r = 0.4) {
  const flare = Math.min(1.35, h * 0.72), N = 14, rows = [[0, r + 0.07, r + 0.07], [h - flare, r, r]];
  for (let i = 1; i <= 5; i++) {
    const t = i / 5, k = 1 - Math.cos((t * Math.PI) / 2); // (slow at first, then out)
    rows.push([h - flare + flare * t, r + (rx - r) * k, r + (rz - r) * k]);
  }
  const p = [], uv = [], ix = [];
  rows.forEach(([y, a, b], j) => {
    for (let i = 0; i <= N; i++) {
      const w = (i / N) * Math.PI * 2;
      p.push(Math.cos(w) * a, y, Math.sin(w) * b);
      uv.push(0.3 + 0.25 * (i / N), 0.08 + y * 0.06); // (between the picture's joints)
      if (j && i < N) {
        const k = j * (N + 1) + i, l = k - N - 1;
        ix.push(l, k, l + 1, l + 1, k, k + 1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

/** The low portal at a node: two round legs and a beam with bevelled ends; the board hangs from it. */
export function buildPortal(b, x, z, h, top) {
  const at = (lat) => [x - Math.cos(h) * lat, z + Math.sin(h) * lat];
  const under = top + 3.3, H = under - N_FIELD_Y;
  for (const sg of [1, -1]) {
    const [px, pz] = at(sg * 3.35);
    b.addGeo(pillarGeo(H, 0.56, 0.42, 0.27), mat(px, N_FIELD_Y, pz, h), [0.95, 0.93, 0.88]);
  }
  const beam = new THREE.Shape([[-3.95, 0], [3.95, 0], [4.15, 0.22], [3.8, 0.62], [-3.8, 0.62], [-4.15, 0.22]].map(([u, v]) => new THREE.Vector2(u, v)));
  const g = new THREE.ExtrudeGeometry(beam, { depth: 0.6, bevelEnabled: false }).translate(0, 0, -0.3), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.3 + uv.getX(i) * 0.03, 0.2 + uv.getY(i) * 0.1);
  b.addGeo(g, mat(x, under, z, h), [1, 0.98, 0.92]);
}

/**
 * The planted verge of a stretch: a low bed either side, bushes on it and flowers in clumps. `at(s)` is the
 * track there ({ x, z, nx, nz }, in the chunk), `free(x, z)` whether something may grow there.
 */
export function buildVerge(part, seed, s0, s1, at, free) {
  const b = part.bucket('nFlora', true), fb = part.bucket('nBloom', true), y0 = N_FIELD_Y - 0.25, STEP = 8;
  for (const sg of [1, -1]) {
    const P = (q, l, y) => [q.x + q.nx * sg * l, y, q.z + q.nz * sg * l];
    // (every section from its own number, so two chunks meet without a step)
    const sec = (i) => {
      const q = at(Math.min(s1, Math.max(s0, i * STEP))), k = (n) => hash01(seed + i * 13 + (sg > 0 ? 0 : 7), 430 + n), [x, , z] = P(q, 7.5, 0);
      return { q, p: [[5.2 + k(0) * 0.7, y0], [6.4 + k(1) * 0.5, y0 + 0.4 + k(2) * 0.2], [8.6 + k(3) * 0.5, y0 + 0.42 + k(4) * 0.2], [10 + k(5) * 0.8, y0]], ok: free(x, z) };
    };
    const i0 = Math.floor(s0 / STEP), i1 = Math.ceil(s1 / STEP);
    let A = sec(i0);
    for (let i = i0; i < i1; i++) {
      const B = sec(i + 1), r = mulberry32((seed ^ Math.imul(i * 2 + (sg > 0 ? 0 : 1) + 11, 0x5bd1e995)) >>> 0);
      if (A.ok && B.ok) {
        const on = (t, l, y) => P({ x: A.q.x + (B.q.x - A.q.x) * t, z: A.q.z + (B.q.z - A.q.z) * t, nx: A.q.nx, nz: A.q.nz }, l, y);
        for (let k = 0; k < 3; k++) groundQuad(b, P(A.q, ...A.p[k]), P(A.q, ...A.p[k + 1]), P(B.q, ...B.p[k + 1]), P(B.q, ...B.p[k]), Z4, shade(LEAVES[1], 0.88 + 0.12 * r()));
        // (one plant in clumps for some 90 m, then another)
        const pair = FLOWERS[Math.floor(hash01(seed + Math.floor(i / 11), 441) * FLOWERS.length)];
        if (r() < 0.75) for (let c = 0; c < 2; c++) {
          const t0 = r(), l0 = 6 + r() * 3;
          for (let n = 0; n < 18; n++) {
            const t = Math.min(1, Math.max(0, t0 + (r() - 0.5) * 0.35)), l = l0 + (r() - 0.5) * 1.5, y = y0 + 0.5 + r() * 0.28, a = r() * 6.28, w = 0.045 + r() * 0.04;
            const [x, , z] = on(t, l, 0), ux = Math.cos(a) * w, uz = Math.sin(a) * w;
            fb.quad([x - ux, y - w * 0.5, z - uz], [x + uz, y, z - ux], [x + ux, y + w * 0.5, z + uz], [x - uz, y, z + ux], ...Z4, pair[r() < 0.75 ? 0 : 1]);
          }
        }
        if (r() < 0.62) {
          const [x, , z] = on(r(), 6 + r() * 3.4, 0);
          part.trees.push({ x: x + part.ox, y: y0 + 0.1, z: z + part.oz, kind: 'bush', scale: 0.4 + r() * 0.35, shade: 0.9 + r() * 0.2, rot: r() * 6.28 });
        }
      }
      A = B;
    }
  }
}

// ------------------------------------------------------------------ the gatehouse
const PALE = [1.12, 1.06, 0.95], STONE = [0.92, 0.87, 0.77], FRAME = [0.86, 0.86, 0.82], DARK = [0.06, 0.07, 0.08];
const BLUES = [[0.1, 0.3, 0.46], [0.13, 0.36, 0.53], [0.17, 0.42, 0.6], [0.11, 0.33, 0.5]];
const LEN = 12;
/**
 * The gatehouse, after the user's photo: two portals under pointed roofs of blue glass, a control room
 * between the roofs with somebody in it, a gallery and stairs down to the grass, a barrier that stands
 * open. In its own frame: z out along the track from `z0`, its N-road side; x to the left of that.
 */
export function gatehousePieces(z0, seed) {
  const P = new Pieces(), r = mulberry32(seed), F = z0, B = z0 + LEN;
  const quad = (name, a, b, c, d, col) => P.of(name).quad(a, b, c, d, ...Z4, col);
  const tri = (name, a, b, c, col) => P.of(name).tri(a, b, c, Z, Z, Z, col);
  /** A thin bar from a to b, `w` wide: two quads crosswise. */
  const bar = (a, b, w, col) => {
    const dx = b[0] - a[0], dz = b[2] - a[2], flat = Math.hypot(dx, dz) || 1, nx = (-dz / flat) * w, nz = (dx / flat) * w;
    if (Math.hypot(dx, dz) > 0.01) {
      quad('hillPlain', [a[0] - nx, a[1], a[2] - nz], [a[0] + nx, a[1], a[2] + nz], [b[0] + nx, b[1], b[2] + nz], [b[0] - nx, b[1], b[2] - nz], col);
      quad('hillPlain', [a[0], a[1] - w, a[2]], [a[0], a[1] + w, a[2]], [b[0], b[1] + w, b[2]], [b[0], b[1] - w, b[2]], col);
    } else P.box('hillPlain', a[0] - w, a[0] + w, a[1], b[1], a[2] - w, a[2] + w, col);
  };

  // the walls, thicker at the foot of both mouths, and the slab over them
  for (const sg of [1, -1]) {
    const [a, b] = sg > 0 ? [3.65, 4.0] : [-4.0, -3.65];
    P.box('hillWall', a, b, -0.6, 3.17, F, B, STONE, 'ud');
    for (const [z, d] of [[F - 0.5, 1.3], [B - 0.8, 1.3]]) { // (buttresses that lean in)
      const x0 = sg * 3.66, x1 = sg * 4.75, x2 = sg * 4.1;
      for (const [q, w] of [[z, 1], [z + d, -1]]) quad('hillWall', ...(w * sg > 0 ? [[x1, -0.6, q], [x0, -0.6, q], [x0, 3.15, q], [x2, 3.15, q]] : [[x0, -0.6, q], [x1, -0.6, q], [x2, 3.15, q], [x0, 3.15, q]]), PALE);
      quad('hillWall', [x1, -0.6, z], [x1, -0.6, z + d], [x2, 3.15, z + d], [x2, 3.15, z], PALE);
      quad('hillWall', [x0, -0.6, z], [x0, -0.6, z + d], [x0, 3.15, z + d], [x0, 3.15, z], STONE);
    }
    // a line of light along the ceiling of each passage, and its plain dark skirting
    P.box('hillLit', sg * 1.95 - 0.16, sg * 1.95 + 0.16, 3.115, 3.16, F + 0.8, B - 0.8, [1, 0.93, 0.78], 'u');
    P.box('hillLit', sg > 0 ? 0.25 : -3.65, sg > 0 ? 3.65 : -0.25, 3.13, 3.155, F - 0.85, B + 0.65, [0.3, 0.285, 0.25], 'ufblr'); // (the ceiling, in the light of its lamps)
    P.box('hillPlain', sg > 0 ? 3.62 : -3.66, sg > 0 ? 3.66 : -3.62, 0.1, 0.75, F, B, [0.2, 0.3, 0.38], 'ud');
  }
  P.box('hillWall', -0.25, 0.25, -0.6, 3.15, F - 0.5, B + 0.5, STONE, 'ud');
  P.box('hillWall', -4.35, 4.35, 3.16, 3.5, F - 0.9, B + 0.7, PALE);
  P.box('hillPlain', -4.37, 4.37, 3.2, 3.36, F - 0.93, F - 0.89, [0.1, 0.28, 0.45], 'b'); // (a blue band along its front)
  P.box('hillPlain', -4.37, 4.37, 3.2, 3.36, B + 0.69, B + 0.73, [0.1, 0.28, 0.45], 'f');
  // the lamp over the way in: it is open
  for (const [x, z, on] of [[-1.95, F - 0.96, 1], [1.95, B + 0.76, 1]]) {
    P.box('hillPlain', x - 0.24, x + 0.24, 3.42, 3.86, z - 0.05, z + 0.05, DARK);
    P.box('hillLit', x - 0.12, x + 0.12, 3.52, 3.76, z - 0.07, z + 0.07, on ? [0.25, 0.85, 0.42] : DARK, 'udlr');
  }

  // the roofs: steep blue glass over each portal, highest at the front
  // (their fronts lean back a little: upright or forward they would mirror the grass)
  const G0 = F - 0.6, G1 = F + 8.6, n = 6;
  for (const sg of [1, -1]) {
    const xi = sg * 1.42, xo = sg * 4.2, xr = sg * 2.75, yb = 3.5, yr = 6.9, tip = [xr, yr + 0.45, F + 0.55], end = [xr, yr - 0.5, G1 - 0.6];
    const ridge = (k) => tip.map((v, i) => v + (end[i] - v) * k), eave = (x, k) => [x, yb, G0 + (G1 - G0) * k];
    for (const x of [xi, xo]) for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n, e0 = eave(x, a), e1 = eave(x, b), r0 = ridge(a), r1 = ridge(b);
      const m0 = e0.map((v, k) => v + (r0[k] - v) * 0.5), m1 = e1.map((v, k) => v + (r1[k] - v) * 0.5);
      quad('hillGlass', e0, e1, m1, m0, BLUES[Math.floor(r() * 4)]);
      quad('hillGlass', m0, m1, r1, r0, BLUES[Math.floor(r() * 4)]);
      bar(e0, r0, 0.045, FRAME);
      if (i === n - 1) bar(e1, r1, 0.045, FRAME);
      bar(m0, m1, 0.03, FRAME);
      bar(r0, r1, 0.07, FRAME);
    }
    for (const [z, t] of [[G0, tip], [G1, end]]) { // the gables, in two panes
      const c = [xr, yb, z], a = [xi, yb, z], b = [xo, yb, z];
      tri('hillGlass', a, c, t, BLUES[2]);
      tri('hillGlass', c, b, t, BLUES[1]);
      bar(c, t, 0.05, FRAME);
      bar([a[0], yb + 0.05, z], [b[0], yb + 0.05, z], 0.05, FRAME);
    }
  }

  // the control room, high between them, looking down the road
  const C0 = F - 0.75, C1 = F + 3.6, w = 1.32, y0 = 3.5, y1 = 6.25, sill = 4.3, lintel = 5.8, warm = [1.05, 0.82, 0.52];
  P.box('hillWall', -w, w, y0, sill, C0, C0 + 0.12, PALE);
  P.box('hillWall', -w, w, lintel, y1, C0, C0 + 0.12, PALE);
  for (const x of [-w, w - 0.12]) {
    P.box('hillWall', x, x + 0.12, y0, y1, C0 + 0.12, C1, STONE);
    P.box('hillWall', x, x + 0.12, sill, lintel, C0, C0 + 0.12, PALE);
  }
  P.box('hillWall', -w, w, y0, y1, C1 - 0.12, C1, STONE);
  P.box('hillWall', -w - 0.3, w + 0.3, y1, y1 + 0.2, C0 - 0.5, C1 + 0.3, PALE);
  P.box('hillLit', -w + 0.13, w - 0.13, y0 + 0.02, y1 - 0.02, F + 1.62, F + 1.66, shade(warm, 0.62)); // (its back wall, with the light on it)
  P.box('hillLit', -w + 0.13, w - 0.13, y1 - 0.06, y1 - 0.02, C0 + 0.13, F + 1.62, shade(warm, 0.9), 'u');
  P.box('hillPlain', -0.95, 0.2, 4.7, 5.5, F + 1.55, F + 1.6, [0.1, 0.16, 0.2]); // a board on the wall, and the desk
  for (let i = 0; i < 6; i++) P.box('hillLit', -0.85 + (i % 3) * 0.35, -0.66 + (i % 3) * 0.35, i < 3 ? 5.2 : 4.88, i < 3 ? 5.3 : 4.98, F + 1.52, F + 1.55, i % 4 ? [0.75, 0.62, 0.3] : [0.3, 0.75, 0.45]);
  P.box('hillPlain', -1.1, 1.1, 4.24, 4.31, C0 + 0.14, C0 + 0.6, [0.42, 0.28, 0.17]);
  person(P, 0.42, 3.55, F + 0.55, Math.PI + 0.25, r);
  P.box('hillPane', -w + 0.12, w - 0.12, sill, lintel, C0 + 0.05, C0 + 0.07, [1, 1, 1], 'udlrb');
  bar([0, sill, C0 + 0.03], [0, lintel, C0 + 0.03], 0.025, FRAME);
  P.box('hillLit', -0.7, 0.7, sill + 0.1, lintel, C1, C1 + 0.03, shade(warm, 0.55), 'udlrb'); // (its back window)
  P.box('hillPlain', -0.02, 0.02, y1 + 0.2, y1 + 2.4, C1 - 0.6, C1 - 0.56, FRAME); // an aerial

  // the gallery behind the roofs, and the stairs down to the grass on the side you drive in
  const rail = (a, b) => {
    for (const h of [0.55, 1.05]) bar([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], 0.025, [0.1, 0.28, 0.45]);
    const m = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.4));
    for (let i = 0; i <= m; i++) {
      const p = a.map((v, k) => v + ((b[k] - v) * i) / m);
      bar(p, [p[0], p[1] + 1.05, p[2]], 0.02, [0.1, 0.28, 0.45]);
    }
  };
  const land = [-5.75, -4.35], L0 = F + 9.4, L1 = B + 0.5, steps = 19, foot = F + 4.1, yf = N_FIELD_Y - 0.05;
  P.box('hillWall', land[0], land[1], 3.3, 3.5, L0, L1, PALE);
  P.of('hillWall').addGeo(new THREE.CylinderGeometry(0.17, 0.2, 3.9, 10), mat(-5.05, 1.35, (L0 + L1) / 2, 0), STONE);
  rail([4.25, 3.5, L1 + 0.1], [land[0] + 0.05, 3.5, L1 - 0.05]);
  rail([4.25, 3.5, F + 9.1], [4.25, 3.5, L1 + 0.1]);
  rail([land[0] + 0.05, 3.5, L1 - 0.05], [land[0] + 0.05, 3.5, L0]);
  for (let i = 0; i < steps; i++) {
    const y = 3.5 - ((3.5 - yf) * (i + 1)) / (steps + 1), z = L0 - ((L0 - foot) * i) / steps;
    P.box('hillWall', land[0] + 0.12, land[1] - 0.12, y - 0.1, y, z - (L0 - foot) / steps - 0.04, z, shade(PALE, i % 2 ? 0.95 : 1));
  }
  for (const x of [land[0] + 0.06, land[1] - 0.06]) {
    quad('hillWall', [x, 3.18, L0], [x, 3.5, L0], [x, yf + 0.3, foot - 0.1], [x, yf - 0.1, foot - 0.1], STONE);
    rail([x, 3.5, L0], [x, yf + 0.25, foot]);
  }

  // the barrier, open: its arm stands up beside the way in, on the N-road's side
  const bz = F - 3.2, bx = -4.7;
  P.box('hillPlain', bx - 0.24, bx + 0.24, -0.5, 1.1, bz - 0.24, bz + 0.24, [0.1, 0.28, 0.45]);
  P.box('hillPlain', bx - 0.28, bx + 0.28, 1.1, 1.17, bz - 0.28, bz + 0.28, PALE);
  for (let i = 0; i < 8; i++) {
    const p = (k) => [bx - 0.05 * k, 0.95 + 0.52 * k], [xa, ya] = p(i), [xb, yb] = p(i + 1), c = i % 2 ? [0.62, 0.1, 0.05] : [0.88, 0.87, 0.84];
    for (const z of [bz - 0.05, bz + 0.05]) quad('hillPlain', [xa - 0.07, ya, z], [xa + 0.07, ya, z], [xb + 0.07, yb, z], [xb - 0.07, yb, z], c);
    for (const d of [-0.07, 0.07]) quad('hillPlain', [xa + d, ya, bz - 0.05], [xa + d, ya, bz + 0.05], [xb + d, yb, bz + 0.05], [xb + d, yb, bz - 0.05], shade(c, 0.85));
  }

  // green along its walls
  for (const sg of [1, -1]) for (let z = F + 0.6; z < B - 0.6; z += 1.1 + r() * 0.6) {
    if (sg < 0 && z > foot - 0.9) break;
    P.blob(sg * (5.1 + r() * 0.8), N_FIELD_Y + 0.35, z, 0.6 + r() * 0.35, 0.5 + r() * 0.5, 0.65, shade(LEAVES[Math.floor(r() * LEAVES.length)], 0.9 + r() * 0.4), r);
  }
  return P;
}

// ------------------------------------------------------------------ what stands in the fields
const LAKE = { a: 215, b: 150, y: -0.75 };
const BOATS = 9;
let boatGeo = null;
/** A yacht under sail, seen from far: 13 m high at size 1 (they are the big flat-bottomed kind, 21 to 28 m). */
function yacht() {
  if (boatGeo) return boatGeo.clone();
  const P = new Pieces(), b = P.of('hillPlain'), W = [0.95, 0.93, 0.86];
  hull(P, 10, 3, 1, [0.9, 0.9, 0.86], 0.06);
  P.box('hillPlain', -0.8, 0.8, 0.95, 1.6, -1, 2.2, [0.55, 0.36, 0.2]);
  P.box('hillPlain', -0.07, 0.07, 1.2, 14, 1.15, 1.29, [0.6, 0.55, 0.48]);
  // the sails stand out a little to one side
  const main = [[0, 13.6, 1.1], [0, 2.4, 1.1], [1.1, 2.4, -3.9]], belly = [0.9, 5.6, -0.7], jib = [[0, 12, 1.4], [0, 1.6, 5.3], [0.9, 2, 1.2]];
  b.tri(main[0], main[1], belly, Z, Z, Z, W);
  b.tri(main[1], main[2], belly, Z, Z, Z, W);
  b.tri(main[2], main[0], belly, Z, Z, Z, W);
  b.tri(...jib, Z, Z, Z, shade(W, 0.93));
  boatGeo = b.build();
  return boatGeo.clone();
}

/** A sight's shapes, in `part` (its middle is the part's origin): part.sail(t) moves its boats, part.rotors names its turbines. */
export function buildSight(part, sc, sight, edge) {
  const { kind, seed } = sight, rng = mulberry32(seed ^ 0x77);
  if (kind === 'terraces') {
    buildLandmark({ kind: 'terraces', look: seed, s: sight.s, lat: sight.lat, sg: Math.sign(sight.lat) }, { road: edge.line, ox: part.ox, oz: part.oz, bucket: part.bucket, mat, group: part.group, M: sc.M });
  } else if (kind === 'turbines') {
    for (const [x, z] of sight.at.slice(0, TURBINES.n)) sc.turbine([x - part.ox, FAR_Y, z - part.oz], part.bucket, part.group, part.key);
  } else if (kind === 'sails') {
    // a lake behind a low bank, a little higher than the fields, as they are here
    const water = part.bucket('sightWater'), land = part.bucket('land', true), N = 40, c = Math.cos(sight.h), s = Math.sin(sight.h);
    const at = (u, v, y) => [u * c + v * s, y, -u * s + v * c]; // (v along the track, u across)
    const ph = rng() * 6.28, rim = (i, more) => {
      const a = (i / N) * Math.PI * 2, k = 1 + 0.07 * Math.sin(3 * a + ph) + 0.05 * Math.sin(5 * a + 2 * ph);
      return [Math.cos(a) * (LAKE.b * k + more), Math.sin(a) * (LAKE.a * k + more)];
    };
    for (let i = 0; i < N; i++) {
      const p = (k, more, y) => at(...rim(k, more), y);
      groundQuad(water, at(0, 0, LAKE.y), p(i, 0, LAKE.y), p(i + 1, 0, LAKE.y), at(0, 0, LAKE.y));
      for (const [m0, h0, m1, h1, k] of [[-0.5, LAKE.y - 0.1, 2, LAKE.y + 0.35, 0.9], [2, LAKE.y + 0.35, 5, LAKE.y + 0.35, 1], [5, LAKE.y + 0.35, 14, FAR_Y - 0.1, 0.92]]) groundQuad(land, p(i, m0, h0), p(i, m1, h1), p(i + 1, m1, h1), p(i + 1, m0, h0), Z4, [k, k, 0.86 * k]);
      if (rng() < 0.55) { // trees round it, most on the far shore
        const [u, v] = rim(i + rng(), 17 + rng() * 16), [x, , z] = at(u, v, 0);
        if (u * Math.sign(sight.lat) < 40 || rng() < 0.25) part.trees.push({ x: x + part.ox, y: FAR_Y, z: z + part.oz, kind: rng() < 0.5 ? 'ash' : 'oak', scale: 0.8 + rng() * 0.4, shade: 1, rot: rng() * 6.28 });
      }
    }
    const m = new THREE.InstancedMesh(yacht(), sc.M.hillPlain, BOATS), way = rng() < 0.5 ? 1 : -1, off = rng() * 6.28, one = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), pos = new THREE.Vector3(), scale = new THREE.Vector3();
    const own = Array.from({ length: BOATS }, (_, i) => ({ k: 0.3 + (0.5 * ((i * 0.618) % 1)), a: off + i * 2.4, v: 1.4 + rng() * 0.8, size: 1.65 + rng() * 0.5 }));
    const tint = [[1, 1, 1], [1, 1, 1], [0.95, 0.62, 0.36], [1, 0.97, 0.88], [0.66, 0.8, 0.95]];
    for (let i = 0; i < BOATS; i++) m.setColorAt(i, new THREE.Color().setRGB(...tint[i % tint.length]));
    part.sail = (t) => {
      own.forEach((o, i) => {
        const a = o.a + (way * t * o.v) / (o.k * 180), u = Math.cos(a) * LAKE.b * o.k, v = Math.sin(a) * LAKE.a * o.k;
        const du = -Math.sin(a) * LAKE.b * way, dv = Math.cos(a) * LAKE.a * way, [x, y, z] = at(u, v, LAKE.y - 0.05), [hx, , hz] = at(du, dv, 0);
        e.set(0.02 * Math.sin(t * 0.7 + i), Math.atan2(hx, hz), -0.12 + 0.03 * Math.sin(t * 0.5 + 2 * i));
        m.setMatrixAt(i, one.compose(pos.set(x, y, z), q.setFromEuler(e), scale.setScalar(o.size)));
      });
      m.instanceMatrix.needsUpdate = true;
    };
    part.sail(sc.time || 0);
    m.computeBoundingSphere();
    m.boundingSphere.radius += 120; // (they sail on)
    part.group.add(m);
    part.instanced = m;
  }
}
