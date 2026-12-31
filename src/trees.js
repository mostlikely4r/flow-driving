// F-68: our own trees. Six kinds of plant, three shapes of each, built from a
// trunk with real branches and a crown of small leaf cards painted on our own
// canvas. The light on the leaves follows the crown's round shape, so a tree
// reads as one volume with a light and a dark side.
//
// Two versions of every shape:
//  - near (to about 85 m, main view only): the whole tree, at most 1,500 triangles;
//  - far (beyond it, and always in the mirrors): one flat picture that turns to
//    you, taken of that same tree from eight sides when the game starts, with
//    its normals, so the light on it is the near tree's light.
// Between 66 and 88 m the two are dithered into each other, each pixel showing
// exactly one of them.
//
// `TreeField` draws every plant of every chunk in one far mesh and at most one
// near mesh per shape, however many chunks there are. The N-road (F-31) can use it too.
import * as THREE from 'three';
import { mulberry32 } from './util.js';
import { LAYER_TRAFFIC, LAYER_TRAFFIC_MIRROR } from './vehicleInstances.js';

/** Leaf colour per kind (linear RGB), the one place a season would change. */
export const LEAF = {
  oak: [0.155, 0.225, 0.062],
  ash: [0.19, 0.27, 0.085],
  poplar: [0.17, 0.25, 0.085],
  willow: [0.25, 0.31, 0.15],
  bush: [0.13, 0.2, 0.06],
  reed: [0.31, 0.32, 0.14],
};
const BARK = { oak: [0.2, 0.17, 0.13], ash: [0.27, 0.25, 0.2], poplar: [0.31, 0.3, 0.25], willow: [0.21, 0.17, 0.12], bush: [0.16, 0.13, 0.09], reed: [0.3, 0.27, 0.15] };
export const KINDS = ['oak', 'ash', 'poplar', 'willow', 'bush', 'reed'];
export const SHAPES = 3;
const NEAR_IN = 66, NEAR_OUT = 88; // the band where near becomes far
// F-48: a plant this small (the bushes in the future's planters) is a picture from half as far: it is as small there as a tree at the band
const SMALL = 0.38;
const nearK = (scale) => `(${scale} < ${SMALL.toFixed(2)} ? 0.5 : 1.0)`;
const VIEWS = 8, TILE = 192, PAD = 14, COLS = 16;

// ---------------------------------------------------------------- the leaf canvas
// Eight pictures of 256 px: 0-1 broad leaves, 2-3 small leaves, 4 poplar, 5 willow, 6 reed, 7 bark.
const CELL = 256;
function leafTexture() {
  const c = document.createElement('canvas');
  c.width = CELL * 4;
  c.height = CELL * 2;
  const g = c.getContext('2d', { willReadFrequently: true });
  const rng = mulberry32(6814);
  const leaf = (x, y, len, wid, a, v) => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    const warm = (rng() - 0.5) * 26;
    g.fillStyle = `rgb(${Math.round(v + warm)},${Math.round(v + 4)},${Math.round(v * 0.9 - warm)})`;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(len * 0.45, -wid, len, 0);
    g.quadraticCurveTo(len * 0.45, wid, 0, 0);
    g.fill();
    g.restore();
  };
  const cell = (i, draw) => {
    g.save();
    g.beginPath();
    g.rect((i % 4) * CELL + 3, Math.floor(i / 4) * CELL + 3, CELL - 6, CELL - 6);
    g.clip();
    g.translate(((i % 4) + 0.5) * CELL, (Math.floor(i / 4) + 0.5) * CELL);
    draw();
    g.restore();
  };
  // a cluster: leaves in an uneven disc, the dark ones behind
  const cluster = (n, len, wid, R = 112) => {
    const blobs = [0, 1, 2, 3, 4].map(() => [(rng() - 0.5) * R * 0.9, (rng() - 0.5) * R * 0.9, R * (0.38 + rng() * 0.25)]);
    for (let k = 0; k < n; k++) {
      const b = blobs[k % 5];
      const a = rng() * 6.283, r = b[2] * Math.sqrt(rng());
      const t = k / n;
      leaf(b[0] + Math.cos(a) * r, b[1] + Math.sin(a) * r, len * (0.7 + rng() * 0.6), wid * (0.8 + rng() * 0.5), rng() * 6.283, 120 + 105 * t + (rng() - 0.5) * 36);
    }
  };
  cell(0, () => cluster(430, 20, 7.5));
  cell(1, () => cluster(400, 21, 8));
  cell(2, () => cluster(480, 17, 5));
  cell(3, () => cluster(460, 18, 5));
  cell(4, () => cluster(430, 16, 8));
  // willow: long shoots with narrow leaves, from the bottom up
  cell(5, () => {
    for (let k = 0; k < 13; k++) {
      const x0 = (rng() - 0.5) * 60, x1 = (k / 12 - 0.5) * 200, bend = (rng() - 0.5) * 40;
      for (let t = 0.04; t < 1; t += 0.035) {
        const x = x0 + (x1 - x0) * t + bend * t * (1 - t), y = 118 - 232 * t * (0.86 + 0.14 * Math.cos(k));
        const up = Math.atan2(-232, x1 - x0);
        leaf(x, y, 25, 4.6, up + (rng() < 0.5 ? 0.6 : -0.6), 140 + 85 * rng());
      }
    }
  });
  // reed: a clump of blades fanning out of a narrow foot, tallest in the middle,
  // green low down and straw at the tips, some with a plume
  cell(6, () => {
    for (let k = 0; k < 58; k++) {
      const x = (rng() + rng() - 1) * 62, out = x / 62;
      const H = (225 - 120 * out * out) * (0.55 + rng() * 0.45), lean = out * 62 + (rng() - 0.5) * 34;
      const v = 125 + rng() * 80;
      const gr = g.createLinearGradient(0, 122, 0, 122 - H);
      gr.addColorStop(0, `rgb(${v * 0.62},${v * 0.78},${v * 0.62})`);
      gr.addColorStop(0.55, `rgb(${v * 0.85},${v},${v * 0.8})`);
      gr.addColorStop(1, `rgb(${Math.min(255, v * 1.2)},${v * 1.08},${v})`);
      g.strokeStyle = gr;
      g.lineWidth = 2.4 + rng() * 2.4;
      g.beginPath();
      g.moveTo(x, 124);
      g.quadraticCurveTo(x + lean * 0.2, 122 - H * 0.6, x + lean, 122 - H);
      g.stroke();
      if (rng() < 0.28) leaf(x + lean * 0.93, 122 - H + 20, 32, 7, -1.57 + out * 0.4, v * 0.85);
    }
  });
  cell(7, () => {
    g.fillStyle = '#b4b0aa';
    g.fillRect(-128, -128, 256, 256);
    for (let k = 0; k < 900; k++) {
      const v = 90 + rng() * 140;
      g.fillStyle = `rgba(${v},${v},${v * 0.95},0.5)`;
      g.fillRect(-128 + rng() * 256, -128 + rng() * 256, 2 + rng() * 5, 10 + rng() * 38);
    }
  });
  // the empty pixels take a middling leaf grey, or every mip level would draw dark rims
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) d[i] = d[i + 1] = d[i + 2] = 165;
  const t = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), c.width, c.height, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
// (a DataTexture's first row is v = 0: the canvas's top. v runs down the picture.)
const cellUV = (i, u, v) => [((i % 4) + 0.015 + u * 0.97) / 4, (Math.floor(i / 4) + 0.015 + (1 - v) * 0.97) / 2];

// ---------------------------------------------------------------- growing a shape
class Grower {
  constructor(seed) {
    this.rng = mulberry32(seed);
    this.p = [];
    this.n = [];
    this.u = [];
    this.c = [];
    this.i = [];
  }
  vert(p, n, uv, c) {
    this.p.push(...p);
    this.n.push(...n);
    this.u.push(...uv);
    this.c.push(...c);
    return this.p.length / 3 - 1;
  }
  /** A tapered branch from a to b. */
  limb(a, b, r0, r1, sides, col) {
    const A = new THREE.Vector3(...a), ax = new THREE.Vector3(...b).sub(A).normalize();
    const e1 = new THREE.Vector3(Math.abs(ax.y) > 0.9 ? 1 : 0, Math.abs(ax.y) > 0.9 ? 0 : 1, 0).cross(ax).normalize();
    const e2 = new THREE.Vector3().crossVectors(ax, e1);
    const ring = (o, r, v) => {
      const out = [];
      for (let k = 0; k <= sides; k++) {
        const t = (k / sides) * Math.PI * 2;
        const n = e1.clone().multiplyScalar(Math.cos(t)).addScaledVector(e2, Math.sin(t));
        out.push(this.vert([o[0] + n.x * r, o[1] + n.y * r, o[2] + n.z * r], [n.x, n.y, n.z], cellUV(7, k / sides, v), col));
      }
      return out;
    };
    const R0 = ring(a, r0, 0), R1 = ring(b, r1, 1);
    for (let k = 0; k < sides; k++) this.i.push(R0[k], R0[k + 1], R1[k + 1], R0[k], R1[k + 1], R1[k]);
  }
  /** One card of leaves at `o`, facing about `out`; its corners are lit as part of the round crown at `mid`. */
  card(o, out, size, cellNo, col, mid, { roll = this.rng() * 6.283, tilt = 0.9, tall = 1, up = 0.25 } = {}) {
    const r = this.rng;
    const f = new THREE.Vector3(out[0] + (r() - 0.5) * tilt * 2, out[1] + (r() - 0.5) * tilt * 2, out[2] + (r() - 0.5) * tilt * 2).normalize();
    const e1 = new THREE.Vector3(0, 1, 0).cross(f);
    if (e1.lengthSq() < 1e-4) e1.set(1, 0, 0);
    e1.normalize();
    const e2 = new THREE.Vector3().crossVectors(f, e1);
    const c = Math.cos(roll), s = Math.sin(roll), H = size / 2;
    const x = e1.clone().multiplyScalar(c).addScaledVector(e2, s).multiplyScalar(H);
    const y = e2.clone().multiplyScalar(c).addScaledVector(e1, -s).multiplyScalar(H * tall);
    const id = [];
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const q = [o[0] + x.x * a + y.x * b, o[1] + x.y * a + y.y * b, o[2] + x.z * a + y.z * b];
      const n = new THREE.Vector3(q[0] - mid[0], (q[1] - mid[1]) * 0.8, q[2] - mid[2]).normalize();
      n.x = n.x * 0.7 + out[0] * 0.3;
      n.y = n.y * 0.7 + out[1] * 0.3 + up;
      n.z = n.z * 0.7 + out[2] * 0.3;
      n.normalize();
      id.push(this.vert(q, [n.x, n.y, n.z], cellUV(cellNo, (a + 1) / 2, (b + 1) / 2), col));
    }
    this.i.push(id[0], id[1], id[2], id[0], id[2], id[3]);
  }
  /** Leaves over a set of lobes [x, y, z, r]; darker inside and below, as leaves in shade are. */
  foliage(lobes, cards, size, cells, leaf, { flat = 0.85 } = {}) {
    const r = this.rng;
    const mid = [0, 0, 0];
    let W = 0, y0 = Infinity, y1 = -Infinity;
    for (const l of lobes) {
      W += l[3];
      for (let k = 0; k < 3; k++) mid[k] += l[k] * l[3];
      y0 = Math.min(y0, l[1] - l[3]);
      y1 = Math.max(y1, l[1] + l[3]);
    }
    for (let k = 0; k < 3; k++) mid[k] /= W;
    let far = 0;
    for (const l of lobes) far = Math.max(far, Math.hypot(l[0] - mid[0], (l[1] - mid[1]) * 0.7, l[2] - mid[2]) + l[3]);
    const area = lobes.reduce((a, l) => a + l[3] * l[3], 0);
    for (const l of lobes) {
      const nC = Math.max(4, Math.round((cards * l[3] * l[3]) / area));
      for (let k = 0; k < nC; k++) {
        // even over the lobe, a little inside its skin
        const y = 1 - (2 * (k + 0.5)) / nC, a = k * 2.39996 + l[0] * 7;
        const q = Math.sqrt(1 - y * y);
        const out = [Math.cos(a) * q, y, Math.sin(a) * q];
        const rr = l[3] * (0.72 + r() * 0.3);
        const o = [l[0] + out[0] * rr, l[1] + out[1] * rr * flat, l[2] + out[2] * rr];
        const deep = Math.min(1, Math.hypot(o[0] - mid[0], (o[1] - mid[1]) * 0.7, o[2] - mid[2]) / far);
        const high = (o[1] - y0) / (y1 - y0);
        const ao = (0.34 + 0.66 * Math.pow(deep, 1.3)) * (0.62 + 0.42 * high) * (0.88 + r() * 0.24) * (0.82 + 0.18 * Math.max(0, out[1] + 0.4));
        this.card(o, out, size * (0.8 + r() * 0.45), cells[Math.floor(r() * cells.length)], leaf.map((v) => v * ao * 1.75), mid);
      }
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    return g;
  }
}

const GROW = {
  // broad: a short trunk, a wide crown in clear masses
  oak(G) {
    const r = G.rng, bark = BARK.oak;
    const H = 3 + r() * 0.5, lean = [(r() - 0.5) * 0.5, H, (r() - 0.5) * 0.5];
    G.limb([0, -0.4, 0], lean, 0.4, 0.28, 7, bark);
    const lobes = [[lean[0], 8.6 + r() * 0.5, lean[2], 2.1]];
    const nL = 9;
    for (let k = 0; k < nL; k++) {
      const a = k * 2.4 + r() * 0.6, ring = k < 5 ? 1 : 0.6;
      const R = 3.1 * ring * (0.8 + r() * 0.4);
      const l = [Math.cos(a) * R, (k < 5 ? 5 : 7.2) + r() * 1.3, Math.sin(a) * R, 1.55 + r() * 0.6];
      lobes.push(l);
      const m = [lean[0] + (l[0] - lean[0]) * 0.45, H + (l[1] - H) * 0.6, lean[2] + (l[2] - lean[2]) * 0.45];
      const h0 = 0.74 + 0.26 * ((k * 0.37) % 1);
      G.limb([lean[0] * h0, H * h0, lean[2] * h0], m, 0.15, 0.09, 4, bark);
      G.limb(m, [l[0] * 0.95, l[1], l[2] * 0.95], 0.1, 0.03, 3, bark);
    }
    G.limb(lean, [lean[0], 8, lean[2]], 0.24, 0.05, 5, bark);
    G.foliage(lobes, 560, 1.32, [0, 1], LEAF.oak);
  },
  // slim: the trunk runs on up into a loose, narrow crown
  ash(G) {
    const r = G.rng, bark = BARK.ash;
    const top = [(r() - 0.5) * 0.8, 9.4, (r() - 0.5) * 0.8];
    G.limb([0, -0.4, 0], [top[0] * 0.4, 4, top[2] * 0.4], 0.24, 0.17, 6, bark);
    G.limb([top[0] * 0.4, 4, top[2] * 0.4], top, 0.17, 0.04, 5, bark);
    const lobes = [[top[0], 9.7, top[2], 1.15]];
    for (let k = 0; k < 10; k++) {
      const a = k * 2.4 + r(), y = 3.7 + k * 0.56 + r() * 0.5, R = (1.75 - Math.abs(y - 5.8) * 0.2) * (0.75 + r() * 0.5);
      const l = [Math.cos(a) * R, y, Math.sin(a) * R, 1.0 + r() * 0.42];
      lobes.push(l);
      G.limb([top[0] * 0.5, y - 1.1, top[2] * 0.5], [l[0], l[1], l[2]], 0.08, 0.025, 3, bark);
    }
    G.foliage(lobes, 520, 1.05, [2, 3], LEAF.ash);
  },
  poplar(G) {
    const r = G.rng, bark = BARK.poplar;
    G.limb([0, -0.4, 0], [0, 7, 0], 0.27, 0.18, 6, bark);
    G.limb([0, 7, 0], [(r() - 0.5) * 0.4, 16.4, 0], 0.18, 0.03, 4, bark);
    const lobes = [];
    for (let k = 0; k < 15; k++) {
      const t = k / 14, y = 2.6 + t * 13.2, a = k * 2.4 + r();
      const w = 0.35 + 1.0 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.86));
      const l = [Math.cos(a) * w * 0.55, y, Math.sin(a) * w * 0.55, 0.62 + w * 0.5];
      lobes.push(l);
      if (k % 2) G.limb([0, y - 1.8, 0], l.slice(0, 3), 0.06, 0.02, 3, bark);
    }
    G.foliage(lobes, 610, 1.08, [4, 2], LEAF.poplar, { flat: 1.25 });
  },
  // a pollard: a thick short trunk, a knob, and a head of straight shoots
  willow(G) {
    const r = G.rng, bark = BARK.willow, leaf = LEAF.willow;
    const H = 2 + r() * 0.3, tx = (r() - 0.5) * 0.35;
    G.limb([0, -0.4, 0], [tx, H, 0], 0.36, 0.33, 8, bark);
    G.limb([tx, H - 0.25, 0], [tx, H + 0.3, 0], 0.4, 0.42, 8, bark);
    G.limb([tx, H + 0.3, 0], [tx, H + 0.55, 0], 0.42, 0.12, 8, bark);
    const mid = [tx, H + 1.2, 0];
    for (let k = 0; k < 150; k++) {
      const a = k * 2.39996, e = 0.08 + 1.12 * Math.pow((k + 0.5) / 150, 0.8);
      const dir = [Math.cos(a) * Math.sin(e), Math.cos(e), Math.sin(a) * Math.sin(e)];
      const L = 1.0 + r() * 0.75;
      if (k % 7 === 0) G.limb([tx, H + 0.2, 0], [tx + dir[0] * L * 1.5, H + 0.2 + dir[1] * L * 1.5, dir[2] * L * 1.5], 0.04, 0.012, 3, bark);
      // the card stands along its shoot: foot in the knob, leaves outward
      const o = [tx + dir[0] * L, H + 0.25 + dir[1] * L, dir[2] * L];
      const side = new THREE.Vector3(...dir).cross(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5)).normalize();
      const face = [side.x, side.y, side.z];
      const y = new THREE.Vector3(...dir);
      const f = side, e1 = new THREE.Vector3(0, 1, 0).cross(f).normalize(), e2 = new THREE.Vector3().crossVectors(f, e1);
      const roll = Math.atan2(-y.dot(e1), y.dot(e2));
      const ao = (0.5 + 0.5 * Math.min(1, L - 0.6)) * (0.7 + 0.35 * dir[1]) * (0.88 + r() * 0.24);
      G.card(o, face, 1.25, 5, leaf.map((v) => v * ao * 1.6), mid, { roll, tilt: 0, tall: 1.5 });
    }
  },
  bush(G) {
    const r = G.rng;
    const lobes = [];
    for (let k = 0; k < 6; k++) {
      const a = k * 2.4 + r(), R = k ? 0.75 + r() * 0.45 : 0;
      const l = [Math.cos(a) * R, 0.75 + r() * 0.75 + (k ? 0 : 0.5), Math.sin(a) * R, 0.62 + r() * 0.3];
      lobes.push(l);
      G.limb([l[0] * 0.2, -0.3, l[2] * 0.2], [l[0], l[1], l[2]], 0.04, 0.015, 3, BARK.bush);
    }
    G.foliage(lobes, 190, 0.82, [2, 3, 0], LEAF.bush);
  },
  reed(G) {
    const r = G.rng;
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4, R = 0.75 * Math.sqrt(r());
      const o = [Math.cos(a) * R, 0.72 + r() * 0.12, Math.sin(a) * R];
      G.card(o, [Math.cos(a * 1.7), 0.05, Math.sin(a * 1.7)], 1.25, 6, LEAF.reed.map((v) => v * (0.8 + r() * 0.45)), [0, 0, 0], { roll: (r() - 0.5) * 0.2, tilt: 0.15, tall: 0.95 + r() * 0.4, up: 0.6 });
    }
  },
};

/** The near geometry of every kind and shape, with its half width and height. */
export function growShapes() {
  const out = [];
  KINDS.forEach((kind, k) => {
    for (let v = 0; v < SHAPES; v++) {
      const G = new Grower(1000 + k * 77 + v * 13);
      GROW[kind](G);
      const geo = G.build();
      let w = 0, top = 0;
      for (let i = 0; i < G.p.length; i += 3) {
        w = Math.max(w, Math.hypot(G.p[i], G.p[i + 2]));
        top = Math.max(top, G.p[i + 1]);
      }
      out.push({ kind, v, geo, w, top, tris: G.i.length / 3 });
    }
  });
  return out;
}

// ---------------------------------------------------------------- the pictures for far away
const BAKE_V = 'varying vec2 vU; varying vec3 vN, vC; void main(){ vU=uv; vC=color; vN=mat3(viewMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); }';
const BAKE_F = `uniform sampler2D uMap; uniform float uPass; varying vec2 vU; varying vec3 vN, vC;
void main(){
  vec4 t = texture2D(uMap, vU);
  if (t.a < 0.5) discard;
  gl_FragColor = uPass < 0.5 ? vec4(sqrt(clamp(t.rgb * vC, 0.0, 1.0)), 1.0) : vec4(normalize(vN) * 0.5 + 0.5, 1.0);
}`;
/** Photograph every shape from eight sides: { color (square-rooted), normal, rows }. */
function bakePictures(renderer, shapes, map) {
  const rows = Math.ceil((shapes.length * VIEWS) / COLS);
  const mk = () => {
    const rt = new THREE.WebGLRenderTarget(COLS * TILE, rows * TILE, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    rt.texture.anisotropy = 4;
    return rt;
  };
  const color = mk(), normal = mk();
  const mat = new THREE.ShaderMaterial({ vertexShader: BAKE_V, fragmentShader: BAKE_F, vertexColors: true, side: THREE.DoubleSide, uniforms: { uMap: { value: map }, uPass: { value: 0 } } });
  const scene = new THREE.Scene();
  const mesh = new THREE.Mesh(shapes[0].geo, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  const prev = { rt: renderer.getRenderTarget(), auto: renderer.autoClear, col: renderer.getClearColor(new THREE.Color()), a: renderer.getClearAlpha(), sh: renderer.shadowMap.needsUpdate };
  renderer.shadowMap.needsUpdate = false;
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 0); // the empty part weighs nothing: the shader divides by alpha
  const f = TILE / (TILE - 2 * PAD); // the picture stays clear of its neighbours
  for (const [pass, rt] of [[0, color], [1, normal]]) {
    mat.uniforms.uPass.value = pass;
    rt.scissorTest = true;
    shapes.forEach((sh, i) => {
      mesh.geometry = sh.geo;
      for (let v = 0; v < VIEWS; v++) {
        const n = i * VIEWS + v, x = (n % COLS) * TILE, y = Math.floor(n / COLS) * TILE;
        rt.viewport.set(x, y, TILE, TILE);
        rt.scissor.set(x, y, TILE, TILE);
        renderer.setRenderTarget(rt);
        renderer.clear();
        const a = (v / VIEWS) * Math.PI * 2, H = sh.top / 2;
        cam.left = -sh.w * f;
        cam.right = sh.w * f;
        cam.top = H * f;
        cam.bottom = -H * f;
        cam.position.set(Math.sin(a) * 40, H, Math.cos(a) * 40);
        cam.lookAt(0, H, 0);
        cam.updateProjectionMatrix();
        renderer.render(scene, cam);
      }
    });
  }
  renderer.setRenderTarget(prev.rt);
  renderer.autoClear = prev.auto;
  renderer.setClearColor(prev.col, prev.a);
  renderer.shadowMap.needsUpdate = prev.sh;
  mat.dispose();
  return { color, normal, rows };
}

// ---------------------------------------------------------------- materials
const DITHER = 'float dith(){ return fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); }';
// leaves keep their share of the picture as it shrinks: alpha is lifted with the mip level
const LIFT = 'float lift(vec2 uv, vec2 px){ vec2 a = dFdx(uv * px), b = dFdy(uv * px); return 1.0 + 0.28 * max(0.0, 0.5 * log2(max(dot(a, a), dot(b, b)))); }';

function nearMaterial(map) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.9, alphaTest: 0.5, side: THREE.DoubleSide, envMapIntensity: 0.8 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vFar;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 b = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vFar = smoothstep(${NEAR_IN.toFixed(1)}, ${NEAR_OUT.toFixed(1)}, distance(b.xz, cameraPosition.xz) / ${nearK('length(instanceMatrix[0].xyz)')}); }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vFar;\n${DITHER}\n${LIFT}`)
      .replace('#include <map_fragment>', `if (dith() < vFar) discard;
        #include <map_fragment>
        diffuseColor.a *= lift(vMapUv, vec2(${CELL * 4}.0, ${CELL * 2}.0));
        // (a leaf card seen on edge is a streak: it gives way to the ones behind it; bark stays)
        { vec3 fn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
          if (vMapUv.x < 0.75 || vMapUv.y < 0.5) diffuseColor.a *= smoothstep(0.04, 0.3, abs(dot(fn, normalize(vViewPosition)))); }`)
      // a leaf card is lit as part of the crown, whichever side of it you see
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;');
  };
  return m;
}

/** `out`: [from, to] m where it goes, for the woods, which end somewhere (farWoods.js). */
function farMaterial(pics, shapes, mirror, out = null) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, alphaTest: 0.5, envMapIntensity: 0.8 });
  const dims = shapes.map((s) => new THREE.Vector2(s.w, s.top));
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uCol: { value: pics.color.texture }, uNor: { value: pics.normal.texture }, uDim: { value: dims } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aAt; attribute vec4 aHow; attribute vec3 aTint; // place; scale, turn, shape, height factor
        uniform vec2 uDim[${shapes.length}];
        varying vec2 vQ; varying vec3 vR, vF, vTint; varying float vView, vShape, vFar;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `
        vec3 root = (modelMatrix * vec4(aAt, 1.0)).xyz;
        vec2 to = cameraPosition.xz - root.xz;
        float dist = max(length(to), 0.01);
        vF = vec3(to.x, 0.0, to.y) / dist;
        vR = vec3(vF.z, 0.0, -vF.x);
        vShape = aHow.z;
        vec2 dim = uDim[int(aHow.z + 0.5)] * aHow.x * ${(TILE / (TILE - 2 * PAD)).toFixed(5)};
        vQ = position.xy; // -1..1, 0..1
        vTint = aTint;
        vView = (atan(vF.x, vF.z) - aHow.y) * ${(VIEWS / (2 * Math.PI)).toFixed(6)};
        vFar = ${mirror ? '1.0' : `smoothstep(${NEAR_IN.toFixed(1)}, ${NEAR_OUT.toFixed(1)}, dist / ${nearK('aHow.x')})`}${out ? ` * (1.0 - smoothstep(${out[0].toFixed(1)}, ${out[1].toFixed(1)}, dist))` : ''};
        vec3 transformed = aAt + vR * position.x * dim.x + vec3(0.0, (position.y - ${(PAD / TILE).toFixed(5)}) * dim.y * aHow.w, 0.0);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uCol, uNor;
        varying vec2 vQ; varying vec3 vR, vF, vTint; varying float vView, vShape, vFar;
        ${DITHER}\n${LIFT}`)
      .replace('#include <map_fragment>', `
        float dn = dith();
        if (dn >= vFar) discard;
        // close to the line between two of the eight pictures: some pixels of each
        float view = mod(floor(vView + 0.5 + (fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.16), ${VIEWS}.0);
        float tile = floor(vShape + 0.5) * ${VIEWS}.0 + view;
        vec2 cell = vec2(mod(tile, ${COLS}.0), floor(tile / ${COLS}.0));
        vec2 inCell = vec2(vQ.x * 0.5 + 0.5, vQ.y);
        vec2 grid = vec2(${COLS}.0, ${pics.rows}.0);
        if (min(min(inCell.x, 1.0 - inCell.x), min(inCell.y, 1.0 - inCell.y)) < 0.035) discard;
        // (no smaller mip than 12 pixels a picture: beyond that the neighbours bleed in)
        vec2 gx = dFdx(inCell), gy = dFdy(inCell);
        float big = max(length(gx), length(gy)), cut = min(1.0, 0.083 / max(big, 1e-6));
        gx *= cut / grid; gy *= cut / grid;
        vec2 uvT = (cell + inCell) / grid;
        vec4 px = textureGrad(uCol, uvT, gx, gy);
        vec2 size = grid * ${TILE}.0;
        float lod = max(0.0, 0.5 * log2(max(dot(gx * size, gx * size), dot(gy * size, gy * size))));
        vec3 al = px.rgb / max(px.a, 0.02);
        diffuseColor = vec4(al * al * vTint, px.a * (1.0 + 0.28 * lod));
        vec4 nq = textureGrad(uNor, uvT, gx, gy);
        vec3 nT = nq.xyz / max(nq.a, 0.02) * 2.0 - 1.0;`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(vR * nT.x + vec3(0.0, nT.y, 0.0) + vF * nT.z, 0.0)).xyz); vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;');
  };
  m.customProgramCacheKey = () => `f68far${mirror ? 'm' : ''}${out ? 'w' : ''}`;
  return m;
}

/** Its own shape, height and a small shift of colour, all from its turn. */
export function dress(p) {
  if (p.shape !== undefined) return p;
  const a = (p.rot * 137.31) % 1, b = (p.rot * 71.17) % 1, c = (p.rot * 311.7) % 1;
  p.shape = KINDS.indexOf(p.kind) * SHAPES + Math.floor(a * SHAPES);
  p.tall = 0.9 + 0.22 * b;
  const g = (0.84 + 0.3 * c) * (p.shade ?? 1);
  p.tint = [g * (0.93 + 0.2 * a), g, g * (0.86 + 0.2 * b)];
  return p;
}

// ---------------------------------------------------------------- the field
const _c = new THREE.Color();
export class TreeField {
  constructor(scene, renderer) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.sets = new Map(); // chunk key -> plants in world coordinates
    this.hidden = new Set(); // F-48: chunk keys out of sight past a tunnel's portal
    this.dirty = false;
    this.lift = null; // F-48: (x, z) -> how far the far land's hills stand above the flat there
    this.list = [];
    this.woods = null; // F-48, the high land: { x, z, lists }: plants whose pictures farWoods.js draws, and where its world lies
    this.map = leafTexture();
    this.shapes = growShapes();
    this.pics = bakePictures(renderer, this.shapes, this.map);
    const quad = new THREE.BufferGeometry();
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    quad.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    this.farGeo = new THREE.InstancedBufferGeometry();
    this.farGeo.index = quad.index;
    this.farGeo.attributes.position = quad.attributes.position;
    this.farGeo.attributes.normal = quad.attributes.normal;
    this.room = 0;
    this.grow(6000);
    this.far = [false, true].map((mirror) => {
      const mesh = new THREE.Mesh(this.farGeo, farMaterial(this.pics, this.shapes, mirror));
      mesh.frustumCulled = false;
      mesh.layers.set(mirror ? LAYER_TRAFFIC_MIRROR : LAYER_TRAFFIC);
      this.group.add(mesh);
      return mesh;
    });
    const nm = nearMaterial(this.map);
    this.near = this.shapes.map((sh) => {
      const im = new THREE.InstancedMesh(sh.geo, nm, 160);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.setColorAt(0, _c.setRGB(1, 1, 1));
      im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      im.count = 0;
      im.frustumCulled = false;
      im.castShadow = sh.kind !== 'reed';
      im.receiveShadow = false;
      im.layers.set(LAYER_TRAFFIC);
      this.group.add(im);
      return im;
    });
  }

  grow(n) {
    this.room = n;
    for (const [name, size] of [['aAt', 3], ['aHow', 4], ['aTint', 3]]) {
      this.farGeo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage));
    }
  }

  /** The plants of one chunk: [{ x, y, z, kind, scale, rot, shade }], in the world. */
  set(key, plants) {
    this.sets.set(key, plants);
    this.dirty = true;
  }
  remove(key) {
    this.hidden.delete(key);
    if (this.sets.delete(key)) this.dirty = true;
  }

  /** F-48: a chunk's plants are there but not drawn (the land past a portal). */
  hide(key, on) {
    if (on === this.hidden.has(key)) return;
    if (on) this.hidden.add(key);
    else this.hidden.delete(key);
    if (this.sets.has(key)) this.dirty = true;
  }

  /** The land moved: does a tree stand off it by now? */
  relift() {
    if (!this.dirty && this.list.some((p) => !p.own && Math.abs((this.lift ? this.lift(p.x, p.z) : 0) - p.up) > 0.15)) this.dirty = true;
  }

  rebuild(cam) {
    this.dirty = false;
    // the meshes stand near you, so positions stay small numbers 50 km down the road
    const ox = Math.round(cam.x / 500) * 500, oz = Math.round(cam.z / 500) * 500;
    this.group.position.set(ox, 0, oz);
    this.group.updateMatrixWorld(true);
    let n = 0;
    const shown = [...this.sets].filter(([k]) => !this.hidden.has(k)).map(([, s]) => s);
    for (const s of shown) n += s.length;
    if (n > this.room) this.grow(Math.ceil(n * 1.25));
    const at = this.farGeo.attributes.aAt, how = this.farGeo.attributes.aHow, tint = this.farGeo.attributes.aTint;
    this.list.length = 0;
    let i = 0;
    for (const s of shown) for (const p of s) {
      dress(p);
      p.up = this.lift && !p.own ? this.lift(p.x, p.z) : 0; // (`own`: its height is the land's already)
      at.setXYZ(i, p.x - ox, p.y + p.up, p.z - oz);
      how.setXYZW(i, p.scale, p.rot, p.shape, p.tall);
      tint.setXYZ(i, ...p.tint);
      this.list.push(p);
      i++;
    }
    at.needsUpdate = how.needsUpdate = tint.needsUpdate = true;
    this.farGeo.instanceCount = i;
  }

  /** Each frame: the near trees round the camera (a world position and the way it looks). */
  update(cam, dir) {
    if (this.dirty) this.rebuild(cam);
    const ox = this.group.position.x, oz = this.group.position.z;
    const n = this.near.map(() => 0);
    const R2 = NEAR_OUT * NEAR_OUT;
    const one = (p, sx, sz) => {
      const dx = p.x + sx - cam.x, dz = p.z + sz - cam.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > (p.scale < SMALL ? R2 / 4 : R2)) return;
      // behind you only what can still throw a shadow into view
      if (d2 > 30 * 30 && dx * dir.x + dz * dir.z < 0.25 * Math.sqrt(d2)) return;
      const im = this.near[p.shape], i = n[p.shape];
      if (i >= im.instanceMatrix.count) return;
      const m = im.instanceMatrix.array, o = i * 16, c = Math.cos(p.rot) * p.scale, s = Math.sin(p.rot) * p.scale;
      m[o] = c; m[o + 1] = 0; m[o + 2] = -s; m[o + 3] = 0;
      m[o + 4] = 0; m[o + 5] = p.scale * p.tall; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = s; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0;
      m[o + 12] = p.x + sx - ox; m[o + 13] = p.y + p.up; m[o + 14] = p.z + sz - oz; m[o + 15] = 1;
      im.instanceColor.array.set(p.tint, i * 3);
      n[p.shape]++;
    };
    for (const p of this.list) one(p, 0, 0);
    if (this.woods) for (const l of this.woods.lists) for (const p of l) one(p, this.woods.x, this.woods.z);
    this.near.forEach((im, k) => {
      im.count = n[k];
      im.visible = n[k] > 0;
      if (n[k]) im.instanceMatrix.needsUpdate = im.instanceColor.needsUpdate = true;
    });
  }

  /** The far pictures' two materials (yours, the mirrors') for plants that end at out[1] m. */
  woodMaterials(out) {
    return [false, true].map((mirror) => farMaterial(this.pics, this.shapes, mirror, out));
  }

  /** For the tools: plants, near trees, triangles of the biggest near shape. */
  stats() {
    return { plants: this.list.length, near: this.near.reduce((a, m) => a + m.count, 0), maxTris: Math.max(...this.shapes.map((s) => s.tris)) };
  }
}
