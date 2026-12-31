// F-48 nroad, build B: what the future's N-road is made of: pale concrete, planters with
// water behind them, planted islands and its own boards. `nroadScenery.js` says where it all
// stands, on the same road and the same places as today's; this file only knows how it looks.
import * as THREE from 'three';
import { groundQuad } from './geo.js';
import { mulberry32, hash01 } from './util.js';
import { markPaved } from './streaks.js';

/** A planter: how wide and high, and one every `every` m with a gap between two. */
export const PLANTER = { w: 1.2, h: 0.45, len: 12, every: 15, wall: 0.12 };
export const FAR_WATER_Y = -0.42; // it stands nearly to the brim, so you see it past the planters

// ------------------------------------------------------------------ materials
const SPAN = 8, TILE = 10; // m of road across and along one picture
/** Where a point of the future's road lies on its picture: `t` m from the middle, `d` m along. */
export const slabUV = (t, d) => [t / SPAN + 0.5, d / TILE];

/** Pale concrete with a joint every 5 m; `lanes`: worn where the wheels go and darker along the lines. */
function slabTexture(lanes) {
  const w = 512, h = 640, c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d'), r = mulberry32(lanes ? 771 : 772);
  const img = g.createImageData(w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = (r() - 0.5) * 18;
    d[i] = 176 + v;
    d[i + 1] = 163 + v;
    d[i + 2] = 139 + v;
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < 90; i++) { // (cast in patches, never quite one colour; whole at the seams)
    const x = r() * w, y = r() * h, s = 18 + r() * 60;
    g.fillStyle = r() < 0.5 ? 'rgba(92,86,74,0.05)' : 'rgba(255,250,236,0.05)';
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      g.beginPath();
      g.ellipse(x + dx, y + dy, s, s * 0.6, 0, 0, 7);
      g.fill();
    }
  }
  const X = (l) => (l / SPAN + 0.5) * w, band = (l, half, a) => {
    const q = g.createLinearGradient(X(l - half), 0, X(l + half), 0);
    q.addColorStop(0, 'rgba(58,54,48,0)');
    q.addColorStop(0.35, `rgba(58,54,48,${a})`);
    q.addColorStop(0.65, `rgba(58,54,48,${a})`);
    q.addColorStop(1, 'rgba(58,54,48,0)');
    g.fillStyle = q;
    g.fillRect(X(l - half), 0, X(l + half) - X(l - half), h);
  };
  if (lanes) for (const sg of [1, -1]) {
    for (const l of [1.17, 2.73]) band(sg * l, 0.42, 0.13);
    // (white on pale concrete: the lines lie in a darker border, so you read them from afar)
    for (const l of [0.35, 3.44]) band(sg * l, 0.18, 0.5);
  }
  for (const y of [0, h / 2]) {
    g.fillStyle = 'rgba(48,44,38,0.72)';
    g.fillRect(0, y, w, 3);
    g.fillStyle = 'rgba(255,252,240,0.2)';
    g.fillRect(0, y + 3, w, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Into the scenery's material table (a bucket name is a material). Each is a kind of shader that is there already. */
export function futureNroadMaterials(M) {
  // (M.concrete is also the barriers' and the bridges', which no lamp's streak may show on; the tube's is unlit)
  M.nConcrete = new THREE.MeshStandardMaterial({ map: slabTexture(true), roughness: 0.93 });
  M.nConcreteX = new THREE.MeshStandardMaterial({ map: slabTexture(false), roughness: 0.93 });
  for (const m of [M.nConcrete, M.nConcreteX]) markPaved(m);
  M.nWater = new THREE.MeshStandardMaterial({ color: 0x4f7686, roughness: 0.1, metalness: 0.45, envMapIntensity: 0.9 });
  M.nFlora = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  M.nBloom = M.nFlora; // (a mesh of its own: see NroadScenery.finish)
}
/** From how far you can still make them out (m): the planters (there about a pixel high), and the flowers in them. */
export const SEEN = { nFlora: 340, nBloom: 120 };
/** The ring's and the arms' surface, for ringScenery.js: the plain picture, by metres. */
export const FAR_ROAD = { name: 'nConcreteX', uv: slabUV };

// ------------------------------------------------------------------ what grows
const Z = [0, 0];
const lin = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
const STONE = [0xf0cdae, 0xe6c4a2, 0xf3d6ba].map(lin);
export const LEAVES = [0x4f6b33, 0x5a783a, 0x455f2f, 0x64813f].map(lin);
export const FLOWERS = [[0xe0562f, 0xf0a63a], [0xf4f0e2, 0xf2c94c], [0xb0578f, 0xe7b7d2], [0xd23c3c, 0xf4f0e2], [0x6f6bb8, 0xf4f0e2]].map((p) => p.map(lin));
const shade = (c, k) => c.map((v) => v * k);
const quad = (b, p, col) => b.quad(p[0], p[1], p[2], p[3], Z, Z, Z, Z, col);

/** A low bed of green in `b`: `n` sections, `at(i, across -1..1, up)` a point of section i. Flowers in clumps on it, in `fb`. */
function bed(b, fb, n, at, height, r, flowers, size = 0.07, lift = 0.1) {
  const secs = [];
  for (let i = 0; i <= n; i++) {
    const h = i === 0 || i === n ? 0.05 : height * (0.55 + r() * 0.75);
    secs.push([[-1, 0], [-0.45, h * (0.75 + r() * 0.35)], [0.4, h], [1, 0]]);
  }
  const top = (i, x) => {
    const p = secs[i];
    for (let k = 1; k < p.length; k++) if (x <= p[k][0]) return p[k - 1][1] + ((p[k][1] - p[k - 1][1]) * (x - p[k - 1][0])) / (p[k][0] - p[k - 1][0]);
    return 0;
  };
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const A = secs[i], B = secs[i + 1];
    quad(b, [at(i, ...A[k]), at(i, ...A[k + 1]), at(i + 1, ...B[k + 1]), at(i + 1, ...B[k])], shade(LEAVES[Math.floor(r() * LEAVES.length)], 0.75 + r() * 0.35));
  }
  const pair = FLOWERS[Math.floor(r() * FLOWERS.length)];
  for (let f = 0, mid = 0, x0 = 0; f < flowers; f++) {
    if (f % 11 === 0) { // (a clump of one colour, some of another in it)
      mid = 0.6 + r() * (n - 1.2);
      x0 = (r() - 0.5) * 0.9;
    }
    const i = Math.min(n - 0.05, Math.max(0.05, mid + (r() - 0.5) * 0.6)), x = Math.min(0.85, Math.max(-0.85, x0 + (r() - 0.5) * 0.7));
    const y = Math.max(top(Math.floor(i), x), top(Math.ceil(i), x)) + 0.03 + r() * lift;
    // a flower: a small face turned up and a little aside
    const p = at(i, x, y), a = r() * 6.283, s = size * (0.7 + r() * 0.5), ux = Math.cos(a) * s, uz = Math.sin(a) * s;
    quad(fb, [[p[0] - ux, p[1] - s * 0.45, p[2] - uz], [p[0] + uz, p[1], p[2] - ux], [p[0] + ux, p[1] + s * 0.45, p[2] + uz], [p[0] - uz, p[1], p[2] + ux]], pair[r() < 0.7 ? 0 : 1]);
  }
}

/**
 * One planter: a concrete trough from s along the road, on the side `sg`, its near wall at `lat`.
 * `at(s, lat, up)` is a point beside the road, `up` metres above the asphalt; its flowers go in `fb`.
 */
export function buildPlanter(b, fb, at, s, lat, sg, seed) {
  const r = mulberry32(seed), { w, h, len, wall } = PLANTER, n = 2, foot = -0.4;
  const col = STONE[Math.floor(r() * STONE.length)];
  const P = (k, l, y) => at(s + (len * k) / n, sg * (lat + l), y);
  const faces = [[[0, foot], [0, h], 0.86], [[0, h], [wall, h], 1], [[w - wall, h], [w, h], 1], [[w, h], [w, foot], 0.86]];
  for (let k = 0; k < n; k++) for (const [p, q, c] of faces) quad(b, [P(k, ...p), P(k, ...q), P(k + 1, ...q), P(k + 1, ...p)], shade(col, c));
  for (const k of [0, n]) quad(b, [P(k, 0, foot), P(k, w, foot), P(k, w, h), P(k, 0, h)], shade(col, 0.9));
  const m = 3, in0 = wall, in1 = w - wall;
  bed(b, fb, m, (i, x, y) => at(s + 0.15 + ((len - 0.3) * i) / m, sg * (lat + (in0 + in1) / 2 + (x * (in1 - in0)) / 2), h - 0.1 + y), 0.16, r, 32, 0.05, 0.07);
}

/** The bed round a roundabout's island, inside its kerb: low, so you look over it. */
export function plantIsland(b, fb, c, seed, r0 = 7.6, r1 = 9.8) {
  const r = mulberry32(seed ^ 0x2f91), parts = 6;
  for (let k = 0; k < parts; k++) {
    const a0 = ((k + 0.06) / parts) * Math.PI * 2, a1 = ((k + 0.94) / parts) * Math.PI * 2;
    bed(b, fb, 9, (i, x, y) => {
      const a = a0 + ((a1 - a0) * i) / 9, q = (r0 + r1) / 2 + (x * (r1 - r0)) / 2;
      return [c.x + Math.sin(a) * q, c.y + 0.12 + y, c.z + Math.cos(a) * q];
    }, 0.3, r, 99, 0.07, 0.1);
  }
}

/** Water beside the road between two rows (`at(R, lat, y)`), from bank to bank. */
export const waterQuad = (b, at, A, B, l0, l1) => groundQuad(b, at(A, l0, FAR_WATER_Y), at(A, l1, FAR_WATER_Y), at(B, l1, FAR_WATER_Y), at(B, l0, FAR_WATER_Y));

/** Trees in the future have round crowns, and nothing is pollarded. */
export const roundKind = (kind) => (kind === 'bush' ? kind : 'oak');
/** The small bushes that fill a planter: how many, and [scale, turn] of the k-th. */
export const BUSHES = 5;
export const bushAt = (seed, k) => [0.24 + 0.12 * hash01(seed + k * 17, 91), 6.28 * hash01(seed + k * 31, 92)];

// ------------------------------------------------------------------ its boards
// seven bars a digit: a b c d e f g
const BARS = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f];
const isFigure = (ch) => (ch >= '0' && ch <= '9') || ch === ',';
const FONT = 'Arial, Helvetica, sans-serif';
/** How wide `text` is with its figures as segments, `h` high; letters stay letters. */
export function segWidth(g, text, h) {
  let w = 0;
  g.font = `bold ${h * 1.36}px ${FONT}`; // (a capital is 0.73 of its font: as high as the figures)
  for (const ch of text) w += ch === ',' ? h * 0.24 : isFigure(ch) ? h * 0.76 : g.measureText(ch).width + h * 0.06;
  return w - h * 0.14;
}
/** The same, drawn in the fill colour: its left at x, its middle at y. */
export function segText(g, text, x, y, h, thick = 0.17) {
  const w = h * 0.56, t = h * thick, y0 = y - h / 2;
  g.font = `bold ${h * 1.36}px ${FONT}`;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  for (const ch of text) {
    if (ch === ',') {
      g.fillRect(x + h * 0.02, y0 + h - t, t, t * 1.7);
      x += h * 0.24;
    } else if (isFigure(ch)) {
      const m = BARS[+ch], q = t * 0.14; // (a hair between two bars)
      const across = (yy) => { // a bar lying down, its ends cut to a point
        g.beginPath();
        g.moveTo(x + t / 2 + q, yy);
        g.lineTo(x + t + q, yy - t / 2);
        g.lineTo(x + w - t - q, yy - t / 2);
        g.lineTo(x + w - t / 2 - q, yy);
        g.lineTo(x + w - t - q, yy + t / 2);
        g.lineTo(x + t + q, yy + t / 2);
        g.fill();
      };
      const up = (xx, a, b) => {
        g.beginPath();
        g.moveTo(xx, a + q);
        g.lineTo(xx + t / 2, a + t / 2 + q);
        g.lineTo(xx + t / 2, b - t / 2 - q);
        g.lineTo(xx, b - q);
        g.lineTo(xx - t / 2, b - t / 2 - q);
        g.lineTo(xx - t / 2, a + t / 2 + q);
        g.fill();
      };
      const l = x + t / 2, rr = x + w - t / 2, a = y0 + t / 2, mid = y0 + h / 2, z = y0 + h - t / 2;
      if (m & 1) across(a);
      if (m & 2) up(rr, a, mid);
      if (m & 4) up(rr, mid, z);
      if (m & 8) across(z);
      if (m & 16) up(l, mid, z);
      if (m & 32) up(l, a, mid);
      if (m & 64) across(mid);
      x += h * 0.76;
    } else {
      g.fillText(ch, x, y0 + h);
      x += g.measureText(ch).width + h * 0.06;
    }
  }
}
/** A board whose ends come to a point: the path of it, `m` px inside the canvas. */
export function diamond(g, w, h, tip, m = 0) {
  g.beginPath();
  g.moveTo(m, h / 2);
  g.lineTo(tip + m * 0.4, m);
  g.lineTo(w - tip - m * 0.4, m);
  g.lineTo(w - m, h / 2);
  g.lineTo(w - tip - m * 0.4, h - m);
  g.lineTo(tip + m * 0.4, h - m);
  g.closePath();
}
