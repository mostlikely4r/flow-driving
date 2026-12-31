// F-48: what the tunnels look like: the two tubes (built as chunks of the road), the walls that
// close in before a portal, the river dyke with the ship on it, and the hill people live on.
// Where everything is comes from tunnel.js; what the light does is in tunnelView.js.
//
// The tubes are unlit materials with their light painted in per vertex, so a tube looks the same
// whatever the sky does: dark from outside at noon, bright from outside at night.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { hash01, mulberry32, clamp, smooth01 } from './util.js';
import { innerEdge, outerEdgeLine, pavementEdge, guardrailLat, nLanes } from './layout.js';
import { GeoBuilder, groundQuad } from './geo.js';
import { landH, FIELD_Y, FAR_Y } from './land.js';
import { TUNNEL, tunnelAt, tubeWall, railLatAt, toPortal, toDyke } from './tunnel.js';
import { markPaved } from './streaks.js';

const T = TUNNEL;
const LAMP_EVERY = 10, LAMP_LEN = 1.6;
const LAMPS = [2.7, 10.7]; // the present part's two rows, per direction
const canvasTex = (w, h, draw, repeat = true) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
};

// ------------------------------------------------------------------ materials
/** The tube's wall, 10 m of it by its height: panels to 3 m, bare concrete over them, and years of dirt. */
function panelTexture() {
  return canvasTex(1024, 512, (g, w, h) => {
    const r = mulberry32(61), Y = (y) => h - (y / T.ceil) * h;
    g.fillStyle = '#77736b';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#d8d4c6';
    g.fillRect(0, Y(3), w, h - Y(3));
    g.fillStyle = '#4e6f74'; // a band in the colour of its year
    g.fillRect(0, Y(3), w, Y(2.72) - Y(3));
    for (let i = 0; i < 5; i++) {
      const x = (i * w) / 5, dirt = r() * 0.06;
      g.fillStyle = `rgba(60,52,40,${dirt})`;
      g.fillRect(x, Y(3), w / 5, h);
      g.fillStyle = 'rgba(30,28,26,0.75)';
      g.fillRect(x - 1.5, Y(3), 3, h);
    }
    g.fillStyle = 'rgba(30,28,26,0.5)';
    g.fillRect(0, Y(1.5), w, 2);
    // soot high up, spray and salt low down
    const low = g.createLinearGradient(0, Y(1.1), 0, h);
    low.addColorStop(0, 'rgba(58,50,40,0)');
    low.addColorStop(1, 'rgba(58,50,40,0.62)');
    g.fillStyle = low;
    g.fillRect(0, Y(1.1), w, h);
    for (let i = 0; i < 46; i++) {
      const x = r() * w, y = Y(3 + r() * 2), l = (0.4 + r() * 2.2) * (h / T.ceil);
      const s = g.createLinearGradient(0, y, 0, y + l);
      s.addColorStop(0, `rgba(40,34,28,${0.1 + r() * 0.22})`);
      s.addColorStop(1, 'rgba(40,34,28,0)');
      g.fillStyle = s;
      g.fillRect(x, y, 2 + r() * 9, l);
    }
  });
}
/** The last part's rings: smooth pale concrete, a joint every 5 m, two cast segments up each side. */
function ringTexture() {
  return canvasTex(512, 512, (g, w, h) => {
    const r = mulberry32(62);
    g.fillStyle = '#d9d6cd';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(120,112,98,0.05)' : 'rgba(255,255,250,0.07)';
      const s = 20 + r() * 90;
      g.beginPath();
      g.ellipse(r() * w, r() * h, s, s * 0.6, r() * 3, 0, 7);
      g.fill();
    }
    for (const x of [0, w / 2]) {
      g.fillStyle = 'rgba(50,46,40,0.7)';
      g.fillRect(x, 0, 3, h);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.fillRect(x + 3, 0, 3, h);
    }
    g.fillStyle = 'rgba(50,46,40,0.35)';
    g.fillRect(0, h * 0.42, w, 2);
    for (const x of [30, 226, 286, 482]) for (const y of [0.36, 0.48, 0.8]) {
      g.fillStyle = 'rgba(60,55,48,0.45)';
      g.beginPath();
      g.arc(x, h * y, 5, 0, 7);
      g.fill();
    }
  });
}
const exitTexture = () => canvasTex(256, 384, (g, w, h) => {
  g.fillStyle = '#0a8a4c';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#eafff2';
  g.lineWidth = 8;
  g.strokeRect(16, 16, w - 32, h - 32);
  // someone running to a door
  g.fillStyle = '#eafff2';
  g.fillRect(150, 90, 62, 150);
  g.beginPath();
  g.arc(98, 104, 17, 0, 7);
  g.fill();
  g.lineCap = 'round';
  g.lineWidth = 17;
  for (const l of [[[92, 134], [82, 186]], [[82, 186], [112, 214], [104, 246]], [[82, 186], [58, 222], [34, 226]], [[90, 142], [122, 164]], [[88, 142], [56, 156], [46, 182]]]) {
    g.beginPath();
    l.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
    g.stroke();
  }
  g.font = 'bold 52px Arial';
  g.textAlign = 'center';
  g.fillText('112', w / 2, 330);
}, false);
const nameTexture = (text) => canvasTex(1024, 96, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#3b3a37';
  g.font = '600 66px Arial';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 4);
}, false);

/** Everything the tunnels are made of, into the scenery's material table (a bucket name is a material). */
export function tunnelMaterials(M) {
  const basic = (o) => new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, ...o });
  M.tubePanel = basic({ map: panelTexture() });
  M.tubeRing = basic({ map: ringTexture() });
  M.tubeRoad = basic({ map: M.asphalt.map });
  M.tubePlain = basic({}); // paint, kerbs, lamps, doors: the vertex colour is all there is
  M.tubeExit = basic({ map: exitTexture() });
  for (const m of [M.tubeRoad, M.tubePlain]) markPaved(m, false); // (dry inside: no lamps in the road)
  M.hillWall = new THREE.MeshStandardMaterial({ map: M.concrete.map, vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  M.hillPlain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  M.hillGlass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.65, envMapIntensity: 1.1, side: THREE.DoubleSide });
}
export const TUNNEL_RECEIVE = ['hillWall', 'hillPlain'];
export const TUNNEL_CAST = ['hillWall']; // (the greenery and the bicycles: too many triangles to draw twice)

// ------------------------------------------------------------------ the tube
/** One direction's cross-section from the median's wall over the ceiling to the outer wall: [[lat, y], ...]. */
function profile(ring, W) {
  if (!ring) return [[T.inner, 0], [T.inner, 0.9], [T.inner, 1.8], [T.inner, 3], [T.inner, 4.5], [1.1, T.ceil], [2.7, T.ceil], [4.7, T.ceil], [6.7, T.ceil], [8.7, T.ceil], [10.7, T.ceil], [W - 0.65, T.ceil], [W, 4.5], [W, 3], [W, 1.8], [W, 0.9], [W, 0]];
  const out = [[T.inner, 0], [T.inner, 1.1], [T.inner, 2.2]];
  const c = (T.inner + W) / 2, a = c - T.inner;
  for (let i = 0; i <= 14; i++) {
    const f = Math.PI * (1 - i / 14), q = 2 / 3.2; // a flat, round-shouldered arch
    out.push([c + a * Math.sign(Math.cos(f)) * Math.abs(Math.cos(f)) ** q, 2.9 + (T.ceil - 2.9) * Math.sin(f) ** q]);
  }
  out.push([W, 2.2], [W, 1.1], [W, 0]);
  return out;
}

/** The light at (s, lat, y) on a surface with this normal (across, up), as a colour multiplier. */
function lampLight(s, lat, y, nl, ny, W, ring) {
  // the present part: lamps in two rows, a pool under each
  let p = 0.055;
  const k0 = Math.round(s / LAMP_EVERY);
  for (let k = k0 - 2; k <= k0 + 2; k++) for (const l of LAMPS) {
    const ds = k * LAMP_EVERY - s, dl = l - lat, dy = 4.95 - y;
    const r2 = ds * ds + dl * dl + dy * dy + 0.6, r = Math.sqrt(r2);
    const face = Math.max(0.1, (dl * nl + dy * ny) / r), down = 0.12 + 0.88 * Math.max(0, dy / r);
    p += (9.5 * face * down) / r2 / 2;
  }
  // the rings: two even lines of light on the shoulders, no pools
  let q = 0.1;
  for (const l of [T.inner + 1.5, W - 1.5]) {
    const dl = l - lat, dy = 4.75 - y, r2 = dl * dl + dy * dy + 0.8, r = Math.sqrt(r2);
    q += (1.5 * Math.max(0.16, (dl * nl + dy * ny) / r)) / r;
  }
  const v = p + (q - p) * ring;
  return [v * (1 - 0.02 * ring), v * (0.94 + 0.04 * ring), v * (0.8 + 0.2 * ring)];
}

/** One 200 m chunk of both tubes. `local(s, lat, y)` is the scenery's. */
export function buildTube({ s0, s1, bucket, local, n }) {
  const tn = tunnelAt((s0 + s1) / 2), W = tubeWall(outerEdgeLine(n)), ie = innerEdge(), oe = outerEdgeLine(n);
  const ringAt = (s) => smooth01((T.ringM + 6 - Math.abs(tn.hill - s)) / 12);
  const isRing = (s) => Math.abs(tn.hill - s) < T.ringM;
  const plain = bucket('tubePlain', true), road = bucket('tubeRoad', true), exit = bucket('tubeExit', true);
  const E = pavementEdge(CONFIG.lanes);
  const STEP = 2.5;
  const quad = (b, P, uv, col) => {
    const at = (i) => {
      b.p.push(...P[i]);
      b.n.push(0, 1, 0);
      b.u.push(...uv[i]);
      b.c.push(...col[i]);
    };
    for (const i of [0, 1, 2, 0, 2, 3]) at(i);
  };
  const Z = [[0, 0], [0, 0], [0, 0], [0, 0]];
  const flat = (P, c) => quad(plain, P, Z, [c, c, c, c]);
  const up = (s, lat, k = 1) => lampLight(s, Math.abs(lat), 0, 0, 1, W, ringAt(s)).map((v) => v * k);
  for (const sg of [1, -1]) {
    const across = [T.inner, 1.2, 2.6, 4.2, 5.8, 7.4, 9, 10.6, 12, W];
    for (let s = s0; s < s1 - 1e-6; s += STEP) {
      const ring = isRing(s + STEP / 2), prof = profile(ring, W), e = s + STEP;
      const b = bucket(ring ? 'tubeRing' : 'tubePanel', true);
      for (let i = 1; i < prof.length; i++) {
        const [l0, y0] = prof[i - 1], [l1, y1] = prof[i];
        const L = Math.hypot(l1 - l0, y1 - y0), nl = (y1 - y0) / L, ny = -(l1 - l0) / L; // inwards
        const c = (x, l, y) => lampLight(x, l, y, nl, ny, W, ringAt(x));
        const v = (l, y) => (y >= T.ceil - 0.01 ? 0.9 + 0.08 * Math.sin(l) : y / T.ceil);
        quad(b, [local(s, sg * l0, y0), local(s, sg * l1, y1), local(e, sg * l1, y1), local(e, sg * l0, y0)],
          [[s / 10, v(l0, y0)], [s / 10, v(l1, y1)], [e / 10, v(l1, y1)], [e / 10, v(l0, y0)]], [c(s, l0, y0), c(s, l1, y1), c(e, l1, y1), c(e, l0, y0)]);
      }
      for (let i = 1; i < across.length; i++) {
        const l0 = across[i - 1], l1 = across[i], u = (l) => (sg * l + E) / (2 * E);
        quad(road, [local(s, sg * l0), local(s, sg * l1), local(e, sg * l1), local(e, sg * l0)],
          [[u(l0), s / 16], [u(l1), s / 16], [u(l1), e / 16], [u(l0), e / 16]], [up(s, l0, 1.5), up(s, l1, 1.5), up(e, l1, 1.5), up(e, l0, 1.5)]);
      }
      // the kerbs, and the edge lines beside them
      for (const [l, k, y] of [[T.inner + 0.3, -0.3, 0.16], [W - 0.42, 0.42, 0.16]]) {
        const c = up(s, l, 0.55), d = up(s, l, 0.3);
        flat([local(s, sg * l, y), local(s, sg * (l + k), y), local(e, sg * (l + k), y), local(e, sg * l, y)], c);
        flat([local(s, sg * l, 0), local(s, sg * l, y), local(e, sg * l, y), local(e, sg * l, 0)], d);
      }
      for (const [l, w] of [[ie + 0.08, 0.15], [oe - 0.1, 0.2]]) flat([local(s, sg * (l - w / 2), 0.012), local(s, sg * (l + w / 2), 0.012), local(e, sg * (l + w / 2), 0.012), local(e, sg * (l - w / 2), 0.012)], up(s, l, 0.95));
      // the light itself
      const cy = T.ceil - 0.06;
      if (ring) for (const [l, y] of [[T.inner + 1.25, 4.86], [W - 1.25, 4.86]]) flat([local(s, sg * (l - 0.11), y), local(s, sg * (l + 0.11), y), local(e, sg * (l + 0.11), y), local(e, sg * (l - 0.11), y)], [1.9, 1.9, 1.85]);
      else if (Math.abs(s / LAMP_EVERY - Math.round(s / LAMP_EVERY)) < 0.01) for (const l of LAMPS) {
        const a = s - LAMP_LEN / 2, z = s + LAMP_LEN / 2;
        flat([local(a - 0.1, sg * (l - 0.26), cy + 0.03), local(a - 0.1, sg * (l + 0.26), cy + 0.03), local(z + 0.1, sg * (l + 0.26), cy + 0.03), local(z + 0.1, sg * (l - 0.26), cy + 0.03)], [0.12, 0.12, 0.12]);
        flat([local(a, sg * (l - 0.17), cy), local(a, sg * (l + 0.17), cy), local(z, sg * (l + 0.17), cy), local(z, sg * (l - 0.17), cy)], [2.1, 1.95, 1.6]);
      }
    }
    for (let k = 1; k < n; k++) for (let d = Math.ceil(s0 / 12) * 12; d < s1; d += 12) {
      const l = ie + k * CONFIG.laneWidth, e = Math.min(d + 3, s1);
      flat([local(d, sg * (l - 0.075), 0.012), local(d, sg * (l + 0.075), 0.012), local(e, sg * (l + 0.075), 0.012), local(e, sg * (l - 0.075), 0.012)], up(d + 1.5, l, 0.95));
    }
    // an emergency exit every 100 m: a green door with its sign and its own light
    for (let s = Math.ceil((s0 + 50) / 100) * 100 - 50; s < s1; s += 100) {
      const l = W - 0.03, box = (a, b, y0, y1, c, off = 0) => flat([local(a, sg * (l - off), y0), local(b, sg * (l - off), y0), local(b, sg * (l - off), y1), local(a, sg * (l - off), y1)], c);
      box(s - 2.1, s + 2.1, 0.16, 3.05, [0.02, 0.3, 0.13]);
      box(s - 0.62, s + 0.62, 0.16, 2.35, [0.05, 0.5, 0.24], 0.03);
      box(s - 0.62, s + 0.62, 2.45, 2.62, [1.4, 1.8, 1.5], 0.04);
      const P = [local(s - sg * 1.5 * -1, sg * (l - 0.05), 1.1), local(s + sg * 0.75, sg * (l - 0.05), 1.1), local(s + sg * 0.75, sg * (l - 0.05), 2.2), local(s + sg * 1.5, sg * (l - 0.05), 2.2)];
      quad(exit, P, [[0, 0], [1, 0], [1, 1], [0, 1]], Array(4).fill([0.9, 0.9, 0.9]));
      // and its sign square to the traffic, seen from far
      const x = l - 0.45, sq = [local(s, sg * (x - 0.36), 2.95), local(s, sg * (x + 0.36), 2.95), local(s, sg * (x + 0.36), 4.02), local(s, sg * (x - 0.36), 4.02)];
      quad(exit, sq, sg > 0 ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [1, 0], [1, 1], [0, 1]], Array(4).fill([1.2, 1.2, 1.2]));
    }
  }
}

// ------------------------------------------------------------------ the way in
/**
 * The last 190 m before a portal, on both sides: the walls that follow the guardrail in, and the
 * ground behind them (over the ditch, which ends here).
 */
export function buildApproach({ s0, s1, bucket, local, n, salt }) {
  const G = guardrailLat(n), oe = outerEdgeLine(n), E = pavementEdge(n);
  const REACH = 190;
  if (Math.min(toPortal(s0), toPortal(s1 - 0.01)) >= REACH) return;
  const conc = bucket('concrete'), land = bucket('land', true);
  const GREEN = [0.95, 0.88, 0.76], BED = [0.8, 0.95, 0.62];
  for (const sg of [1, -1]) {
    let prev = null;
    for (let s = s0; s <= s1 + 1e-6; s += 5) {
      const u = toPortal(clamp(s, s0 + 1e-3, s1 - 1e-3));
      if (u > REACH) {
        prev = null;
        continue;
      }
      const river = toDyke(clamp(s, s0 + 1e-3, s1 - 1e-3)) < Infinity;
      const t = smooth01((REACH - u) / REACH);
      const wl = railLatAt(s, G, oe) + 0.45 + 0.25 * (1 - t);
      const h = river ? -0.5 + 0.8 * Math.min(1, (REACH - u) / 40) + 9.3 * Math.pow(clamp((160 - u) / 160, 0, 1), 1.25) : -0.5 + 1.5 * Math.min(1, (REACH - u) / 40);
      const dOut = river ? 28 : 16.5;
      const yOut = Math.max(landH(s, sg, dOut, salt), river ? -1 : FIELD_Y) - 0.02;
      const R = { s, wl, h, dOut: E + dOut, yOut };
      if (prev) {
        const A = prev, B = R, P = (q, l, y) => local(q.s, sg * l, y);
        const uv = (q, y) => [q.s / 4, y / 4];
        conc.quad(P(A, A.wl, -0.1), P(B, B.wl, -0.1), P(B, B.wl, B.h), P(A, A.wl, A.h), uv(A, 0), uv(B, 0), uv(B, B.h), uv(A, A.h));
        groundQuad(conc, P(A, A.wl - 0.08, A.h), P(A, A.wl + 0.4, A.h), P(B, B.wl + 0.4, B.h), P(B, B.wl - 0.08, B.h), [[0, 0], [0.1, 0], [0.1, 1], [0, 1]]);
        // the ground behind it, up (or down) to the land
        for (const [a, b] of [[0, 0.34], [0.34, 0.68], [0.68, 1]]) {
          const at = (q, f) => {
            const l = q.wl + 0.4 + (q.dOut - q.wl - 0.4) * f, e = smooth01(f) * 0.5 + f * 0.5;
            return P(q, l, q.h - 0.12 + (q.yOut - q.h + 0.12) * e);
          };
          const q = [at(A, a), at(A, b), at(B, b), at(B, a)];
          const c = river ? GREEN : BED;
          if (sg > 0) land.quad(q[0], q[1], q[2], q[3], [0, 0], [1, 0], [1, 1], [0, 1], c);
          else land.quad(q[0], q[3], q[2], q[1], [0, 0], [0, 1], [1, 1], [1, 0], c);
        }
      }
      prev = R;
    }
  }
}

// ------------------------------------------------------------------ helpers for the big pieces
/** Buckets in a portal's own frame: x along the dyke or the hill, y up, z out of the tunnel. */
export class Pieces {
  constructor() {
    this.B = {};
  }
  of(name, colors = true) {
    return (this.B[name] ||= new GeoBuilder(colors));
  }
  /** A box from corner to corner, in one colour; `skip` leaves faces out: any of 'fbudlr'. */
  box(name, x0, x1, y0, y1, z0, z1, c, skip = '') {
    const b = this.of(name), k = 0.25;
    const f = (s, p, q, r, t, ua, ub) => skip.includes(s) || b.quad(p, q, r, t, [0, 0], [ua * k, 0], [ua * k, ub * k], [0, ub * k], c);
    const X = x1 - x0, Y = y1 - y0, D = z1 - z0;
    f('f', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], X, Y);
    f('b', [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], X, Y);
    f('u', [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], X, D);
    f('d', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], X, D);
    f('r', [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], D, Y);
    f('l', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], D, Y);
  }
  /** A lumpy green ball: a bush, or what hangs over an edge when it is stretched. */
  blob(x, y, z, rx, ry, rz, c, r, fine = false) {
    const g = new THREE.IcosahedronGeometry(1, fine ? 1 : 0);
    const p = g.attributes.position, seed = r() * 90;
    for (let i = 0; i < p.count; i++) {
      const a = Math.round(p.getX(i) * 50), b = Math.round(p.getY(i) * 50), d = Math.round(p.getZ(i) * 50);
      const k = 0.78 + 0.44 * hash01(a * 31 + b * 7 + d, 700 + Math.floor(seed));
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    this.of('hillPlain').addGeo(g, new THREE.Matrix4().makeScale(rx, ry, rz).setPosition(x, y, z), c);
  }
  build(group, M) {
    for (const [name, b] of Object.entries(this.B)) {
      if (b.empty) continue;
      const mesh = new THREE.Mesh(b.build(), M[name]);
      mesh.castShadow = TUNNEL_CAST.includes(name);
      mesh.receiveShadow = [...TUNNEL_RECEIVE, 'concrete', 'land'].includes(name);
      group.add(mesh);
    }
  }
}

/** The wall a portal stands in, from -half to half, with the two tubes' mouths and what else is cut out of it. */
function frontWall(P, name, half, top, ring, c, holes = []) {
  const W = tubeWall(outerEdgeLine(nLanes()));
  const sh = new THREE.Shape([[-half, -1.6], [half, -1.6], [half, top], [-half, top]].map(([x, y]) => new THREE.Vector2(x, y)));
  const cut = (pts) => sh.holes.push(new THREE.Path(pts.map(([x, y]) => new THREE.Vector2(x, y))));
  for (const sg of [1, -1]) cut(profile(ring, W).map(([l, y]) => [sg * l, y - (y === 0 ? 0.02 : 0)]));
  for (const h of holes) cut(h);
  const g = new THREE.ShapeGeometry(sh), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 6, uv.getY(i) / 6);
  P.of(name, name !== 'concrete').addGeo(g, new THREE.Matrix4(), c);
}

// ------------------------------------------------------------------ the dyke
const SHEEP = [0.86, 0.83, 0.75];
/** The river dyke square across the road, its portal, and the sheep on it. `road` gives the slope's true height. */
export function buildDyke(M, { s, out }) {
  const P = new Pieces(), g = new THREE.Group();
  const top = FIELD_Y + T.dykeH;
  frontWall(P, 'concrete', 46, top + 0.75, false);
  const conc = (x0, x1, y0, y1, z0, z1) => P.box('hillWall', x0, x1, y0, y1, z0, z1, [0.86, 0.85, 0.82]);
  conc(-46.2, 46.2, top + 0.55, top + 0.95, -0.5, 0.3); // the parapet's cap
  conc(-14.2, 14.2, T.ceil + 0.25, T.ceil + 1.1, 0, 0.45); // the beam over the mouths
  for (const x of [-13.5, 0, 13.5]) conc(x - (x ? 0.5 : 0.3), x + (x ? 0.5 : 0.3), 0, T.ceil + 0.25, -0.02, 0.35);
  const railing = [0.35, 0.38, 0.4];
  for (const y of [1.45, 1.95]) P.box('hillPlain', -46, 46, top + y, top + y + 0.05, -0.2, -0.15, railing);
  for (let x = -46; x <= 46; x += 2) P.box('hillPlain', x - 0.03, x + 0.03, top + 0.95, top + 2, -0.2, -0.14, railing, 'd');
  // the dyke itself: the crest, and its front beyond the land that the chunks draw
  const land = P.of('land'), tone = (k) => [0.92 * k, 0.84 * k, 0.7 * k];
  const E = pavementEdge();
  const xs = [0, 46, 120, 200, 300];
  for (let x = 420; x <= 2700; x += 120) xs.push(x);
  for (const sg of [1, -1]) for (let i = 1; i < xs.length; i++) {
    const a = xs[i - 1], b = xs[i], q = (z0, y0, z1, y1, k) => {
      const v = [[sg * a, y0, z0], [sg * b, y0, z0], [sg * b, y1, z1], [sg * a, y1, z1]];
      if (sg > 0) land.quad(...v, [0, 0], [1, 0], [1, 1], [0, 1], tone(k));
      else land.quad(v[1], v[0], v[3], v[2], [0, 0], [1, 0], [1, 1], [0, 1], tone(k));
    };
    q(i === 1 ? -0.4 : 0.02, top - 0.03, -14, top + 0.1, 1.02);
    if (a >= 300) {
      let last = null;
      for (let u = 46; u >= 0; u -= 5.75) {
        const y = FAR_Y + (top - FAR_Y) * smooth01(clamp((44 - u) / 36, 0, 1));
        if (last) q(last[0], last[1], u, y, 0.95);
        last = [u, y];
      }
    }
  }
  const name = new THREE.Mesh(new THREE.PlaneGeometry(15, 1.4), new THREE.MeshStandardMaterial({ map: nameTexture('AQUADUCT  MOERKAMP'), transparent: true, roughness: 0.9 }));
  name.position.set(0, T.ceil + 2.4, 0.03);
  g.add(name);
  // with the promised world at home (F9) its guideway goes in here, over the road: then a mouth, and no name
  const Q = new Pieces(), mouth = new THREE.Group();
  Q.box('tubePlain', -5.5, 5.5, 5.62, 9.1, -0.02, 0.05, [0.012, 0.013, 0.015], 'blrud');
  for (const x of [-5.7, 5.7]) Q.box('hillWall', x - 0.25, x + 0.25, 5.5, 9.3, 0, 0.5, [0.86, 0.85, 0.82]);
  Q.box('hillWall', -5.95, 5.95, 9.1, 9.5, 0, 0.5, [0.86, 0.85, 0.82]);
  Q.build(mouth, M);
  g.add(mouth);
  g.userData.guideway = (on) => {
    mouth.visible = on;
    name.visible = !on;
  };
  const r = mulberry32(Math.round(s) + 5);
  for (let i = 0; i < 26; i++) {
    const sg = r() < 0.5 ? -1 : 1, x = sg * (56 + r() * 150), z = 6 + r() * 26, y = landH(s + out * z, sg * out * -1, Math.abs(x) - E);
    P.blob(x, y + 0.62, z, 0.62, 0.42, 0.4, SHEEP, r);
    P.box('hillPlain', x + 0.5, x + 0.86, y + 0.55, y + 0.85, z - 0.13, z + 0.13, [0.12, 0.11, 0.1]);
    for (const [dx, dz] of [[-0.35, -0.15], [-0.35, 0.15], [0.3, -0.15], [0.3, 0.15]]) P.box('hillPlain', x + dx - 0.04, x + dx + 0.04, y - 0.05, y + 0.4, z + dz - 0.04, z + dz + 0.04, [0.15, 0.14, 0.13], 'ud');
  }
  P.build(g, M);
  return g;
}

/** A river barge, 80 m of it, bow towards +x, its water line at y 0: loaded, so only the hull's top shows over a dyke. */
export function buildShip(M) {
  const P = new Pieces(), g = new THREE.Group(), b = P.of('hillPlain');
  const HULL = [0.045, 0.06, 0.1], RED = [0.33, 0.05, 0.03], WHITE = [0.82, 0.82, 0.78], GREY = [0.3, 0.32, 0.33];
  const half = (x) => 5.2 * Math.min(1, Math.pow(clamp((42 - x) / 13, 0, 1), 0.55), 0.8 + 0.2 * clamp((x + 42) / 5, 0, 1));
  const deck = (x) => 2.5 + 1.5 * Math.pow(clamp((x - 26) / 16, 0, 1), 1.8) + 0.5 * clamp((-32 - x) / 6, 0, 1);
  for (let x = -42; x < 42; x += 3) {
    const a = x, z = Math.min(42, x + 3);
    for (const sg of [1, -1]) {
      const q = (y0, y1, c) => b.quad([a, y0(a), sg * half(a)], [z, y0(z), sg * half(z)], [z, y1(z), sg * half(z)], [a, y1(a), sg * half(a)], [0, 0], [0, 0], [0, 0], [0, 0], c);
      q(() => -0.6, () => 0.5, RED);
      q(() => 0.5, (v) => deck(v) - 0.25, HULL);
      q((v) => deck(v) - 0.25, (v) => deck(v) + 0.15, WHITE);
    }
    b.quad([a, deck(a), half(a)], [z, deck(z), half(z)], [z, deck(z), -half(z)], [a, deck(a), -half(a)], [0, 0], [0, 0], [0, 0], [0, 0], GREY);
  }
  b.quad([-42, -0.6, -half(-42)], [-42, -0.6, half(-42)], [-42, 3, half(-42)], [-42, 3, -half(-42)], [0, 0], [0, 0], [0, 0], [0, 0], HULL);
  P.box('hillPlain', -24, 27, 2.4, 3.9, -4.3, 4.3, [0.2, 0.23, 0.24]); // the hold's coaming and hatches
  for (let x = -24; x < 27; x += 5.1) P.box('hillPlain', x + 0.1, x + 5, 3.9, 4.25, -4.4, 4.4, [0.46, 0.5, 0.5]);
  P.box('hillPlain', -39, -27, 3, 5.3, -4.2, 4.2, WHITE); // the family's rooms
  for (let x = -38; x < -28; x += 2.2) for (const z of [4.22, -4.26]) P.box('hillGlass', x, x + 1.3, 3.9, 4.8, z, z + 0.04, [0.08, 0.1, 0.12]);
  P.box('hillPlain', -34.5, -29.5, 5.3, 8, -2.7, 2.7, WHITE); // and the wheelhouse over them
  P.box('hillGlass', -34.6, -29.4, 6.4, 7.6, -2.8, 2.8, [0.08, 0.1, 0.12]);
  P.box('hillPlain', -35, -29, 8, 8.25, -3.1, 3.1, [0.5, 0.12, 0.08]);
  P.box('hillPlain', -39.6, -35.4, 5.35, 6.7, -0.9, 0.9, [0.45, 0.08, 0.06]); // their car
  P.box('hillGlass', -38.8, -36.3, 6.3, 6.95, -0.8, 0.8, [0.08, 0.1, 0.12]);
  P.box('hillPlain', -32.1, -31.95, 8.2, 10.6, -0.07, 0.07, WHITE);
  P.box('hillPlain', 37, 37.15, 4, 7, -0.07, 0.07, WHITE);
  for (const [y, c] of [[5.6, [0.62, 0.05, 0.05]], [5.25, [0.85, 0.85, 0.85]], [4.9, [0.05, 0.12, 0.42]]]) P.box('hillPlain', -43.9, -42.3, y, y + 0.35, -0.03, 0.03, c);
  P.box('hillPlain', -42.35, -42.25, 3, 6.1, -0.05, 0.05, WHITE);
  // and their washing
  for (let i = 0; i < 6; i++) P.box('hillPlain', -26.4 + i * 1.1, -25.6 + i * 1.1, 4.7, 5.6, 2.5, 2.54, [[0.8, 0.8, 0.8], [0.2, 0.35, 0.6], [0.75, 0.3, 0.2], [0.85, 0.75, 0.4]][i % 4]);
  P.build(g, M);
  g.traverse((o) => (o.castShadow = false));
  return g;
}

// ------------------------------------------------------------------ the hill
const FL = 3.3, SET = 5, COL = 7.5, HALF = 20; // a floor, its terrace, a home's width; homes either side
export const CONCRETE = [[0.72, 0.68, 0.6], [0.66, 0.63, 0.57], [0.76, 0.7, 0.6], [0.6, 0.58, 0.53], [0.7, 0.62, 0.53]];
export const GREENS = [[0.1, 0.17, 0.045], [0.15, 0.22, 0.06], [0.07, 0.13, 0.04], [0.2, 0.24, 0.07], [0.12, 0.2, 0.08]];
export const CLOTH = [[0.75, 0.74, 0.7], [0.7, 0.2, 0.12], [0.12, 0.28, 0.5], [0.8, 0.6, 0.2], [0.35, 0.5, 0.35], [0.8, 0.45, 0.4], [0.2, 0.2, 0.24]];
export const AWNING = [[0.75, 0.36, 0.14], [0.72, 0.6, 0.35], [0.2, 0.38, 0.32], [0.6, 0.16, 0.12], [0.78, 0.74, 0.66]];

/**
 * The hill people live on, in its portal's frame: homes in rough terraces up to about 70 m, a glass
 * spine up the middle, the guideway's own mouth over the road's, water at its foot.
 * Returns { group, trees: [{ x, y, z, kind, scale }] } with the trees in the same frame.
 */
export function buildHill(M, seed) {
  const P = new Pieces(), group = new THREE.Group(), trees = [];
  const r = mulberry32(seed), pick = (l) => l[Math.floor(r() * l.length)];
  const shade = (c, k) => c.map((v) => v * k);
  // homes in groups of one to three that step out and back, and up and down, together
  const cols = [];
  for (let i = -HALF; i < HALF;) {
    const n = 1 + Math.floor(r() * 3), dz = (r() - 0.5) * 5, df = Math.round((r() - 0.5) * 4.6), c = pick(CONCRETE);
    for (let k = 0; k < n && i < HALF; k++, i++) cols.push({ i, dz, df, c });
  }
  const mid = (i) => (i + 0.5) * COL;
  const base = (x) => -3 + 30 * (x / 150) ** 2;
  const floors = ({ i, df }) => Math.max(2, Math.round(21.5 * (1 - (Math.abs(mid(i)) / 168) ** 2.3)) + df);
  const zAt = (q, f) => base(mid(q.i)) + (Math.abs(mid(q.i)) > 22 ? q.dz : 0) - f * SET - (f > 8 ? (f - 8) * 0.7 : 0);
  const BACK = -150;
  const portal = (i) => i >= -3 && i < 3; // these stand over the mouths
  const spine = (i) => i === -1 || i === 0;

  for (const q of cols) {
    const F = floors(q), x0 = q.i * COL, x1 = x0 + COL;
    for (let f = portal(q.i) ? 3 : 0; f < F; f++) {
      const y = f * FL - 0.3, z = zAt(q, f), c = shade(q.c, 0.82 + 0.3 * r()), roof = zAt(q, f + 1);
      P.box('hillWall', x0, x1, y, y + FL, BACK, z, c, f + 1 < F ? 'bd' : 'bd');
      if (spine(q.i)) continue;
      const nx = x0 + 0.5, w = COL - 1;
      // the front: a wide window, sometimes a door open beside it
      const gl = 0.05 + 0.07 * r();
      P.box('hillGlass', nx, nx + w, y + 0.35, y + 2.75, z, z + 0.06, [gl, gl * 1.15, gl * 1.3], 'bdlr');
      const bars = 2 + Math.floor(r() * 3);
      for (let k = 0; k <= bars; k++) P.box('hillPlain', nx + (w * k) / bars - 0.05, nx + (w * k) / bars + 0.05, y + 0.3, y + 2.8, z + 0.05, z + 0.12, [0.32, 0.24, 0.16], 'bud');
      if (r() < 0.5) P.box('hillPlain', nx + r() * (w - 1.6), nx + 1.4 + r() * (w - 1.6), y + 0.4, y + 2.7, z + 0.03, z + 0.07, shade(pick(CLOTH), 0.7), 'bdlr'); // a curtain
      // fins between the homes, a slab over the window
      P.box('hillWall', x0 - 0.17, x0 + 0.17, y, y + FL + 0.75, z, z + 1.1 + r() * 1.2, shade(c, 0.92), 'b');
      P.box('hillWall', x0, x1, y + FL - 0.32, y + FL, z, z + 0.9, shade(c, 1.03), 'b');
      // the terrace in front (the roof of the home below) and its planter along the edge
      if (f > 0) {
        const edge = zAt(q, f - 1), yT = y;
        P.box('hillWall', x0, x1, yT, yT + 0.85, edge - 0.75, edge + 0.12, shade(c, 0.95), 'd');
        for (let k = 0; k < 3; k++) if (r() < 0.72) {
          const bx = x0 + 1.2 + k * 2.5 + (r() - 0.5), s = 0.55 + r() * 0.55;
          P.blob(bx, yT + 0.95 + s * 0.25, edge - 0.3, 1.25 * s + 0.35, 0.65 * s, 0.6 * s + 0.1, shade(pick(GREENS), 0.8 + 0.5 * r()), r, f < 3);
        }
        if (r() < 0.5) { // it hangs over
          const bx = x0 + 1 + r() * 5, len = 0.7 + r() * 1.5;
          P.blob(bx, yT + 0.75 - len * 0.45, edge + 0.2, 0.7 + r() * 0.9, len, 0.24, shade(pick(GREENS), 0.8 + 0.4 * r()), r);
        }
        const deep = edge - z;
        const spot = x0 + 1.4 + r() * 4.6, zz = z + 1.4 + r() * Math.max(0.2, deep - 2.8);
        const use = r();
        if (use < 0.3) trees.push({ x: spot, y: yT, z: zz, kind: pick(['ash', 'oak', 'willow', 'bush']), scale: 0.26 + r() * 0.24 });
        else if (use < 0.46) { // washing
          const n = 4 + Math.floor(r() * 4), lz = z + deep * 0.55;
          for (let k = 0; k < n; k++) {
            const a = x0 + 0.8 + (k * (COL - 1.6)) / n, hgt = 0.6 + r() * 0.7;
            P.box('hillPlain', a, a + 0.45 + r() * 0.4, yT + 1.95 - hgt, yT + 1.95, lz, lz + 0.03, pick(CLOTH), 'udlr');
          }
          P.box('hillPlain', x0 + 0.5, x1 - 0.5, yT + 1.94, yT + 1.97, lz, lz + 0.03, [0.3, 0.3, 0.3], 'lr');
        } else if (use < 0.56) bike(P, spot, yT, z + deep * 0.5, pick(CLOTH));
        else if (use < 0.72) { // a table and two chairs
          P.box('hillPlain', spot - 0.6, spot + 0.6, yT + 0.68, yT + 0.75, zz - 0.4, zz + 0.4, [0.4, 0.27, 0.16]);
          for (const k of [-1, 1]) P.box('hillPlain', spot + k * 1 - 0.22, spot + k * 1 + 0.22, yT, yT + 0.85, zz - 0.22, zz + 0.22, pick(CLOTH));
        }
      }
      if (r() < 0.3) { // an awning
        const c2 = pick(AWNING), a = nx + 0.2, e = nx + w - 0.2 - (r() < 0.4 ? 2.4 : 0), o = 1.6 + r() * 0.8, b = P.of('hillPlain');
        for (let k = 0; k < 6; k++) {
          const u = a + ((e - a) * k) / 6, v = a + ((e - a) * (k + 1)) / 6, cc = k % 2 ? c2 : [0.78, 0.75, 0.68];
          b.quad([u, y + 2.1, z + o], [v, y + 2.1, z + o], [v, y + 2.85, z + 0.1], [u, y + 2.85, z + 0.1], [0, 0], [0, 0], [0, 0], [0, 0], cc);
          b.quad([u, y + 1.9, z + o], [v, y + 1.9, z + o], [v, y + 2.1, z + o], [u, y + 2.1, z + o], [0, 0], [0, 0], [0, 0], [0, 0], cc);
        }
      }
      if (f === F - 1) { // the roof on top: grass, trees, a water tank or a hut
        const yR = y + FL;
        P.box('hillPlain', x0, x1, yR, yR + 0.25, z - 26, z - 0.6, shade(pick(GREENS), 1.4), 'd');
        P.box('hillWall', x0, x1, yR, yR + 0.8, z - 0.6, z + 0.1, shade(c, 0.95), 'd');
        for (let k = 0; k < 3; k++) trees.push({ x: x0 + r() * COL, y: yR + 0.2, z: z - 2 - r() * 10, kind: pick(['ash', 'oak', 'bush', 'poplar']), scale: 0.4 + r() * 0.35 });
        if (r() < 0.25) P.box('hillWall', x0 + 2, x0 + 5, yR, yR + 2.6, z - 9, z - 5, shade(c, 0.85), 'd');
      }
      void roof;
    }
  }

  // ---- the glass spine up the middle, over its own steps of homes
  {
    const q = cols.find((c) => c.i === 0), F = Math.max(floors(q), floors(cols.find((c) => c.i === -1)));
    const w = COL - 0.6, up = 2.4;
    const at = (f, x) => [x, f * FL - 0.3 + up, Math.max(zAt(q, f), zAt(cols.find((c) => c.i === -1), f)) + 0.6];
    for (let f = 3; f < F + 1; f++) {
      const c = [0.16 + 0.1 * r(), 0.24 + 0.1 * r(), 0.27 + 0.1 * r()];
      for (let k = 0; k < 6; k++) {
        const a = -w + (k * w) / 3, b = a + w / 3 - 0.14, n = f + 0.94;
        P.of('hillGlass').quad(at(f, a), at(f, b), at(n, b), at(n, a), [0, 0], [0, 0], [0, 0], [0, 0], r() < 0.12 ? [0.5, 0.42, 0.28] : c);
      }
      const A = at(f, 0);
      P.box('hillWall', -w - 0.4, w + 0.4, A[1] - 0.16, A[1] + 0.1, A[2] - 0.3, A[2] + 0.12, [0.74, 0.72, 0.68]);
    }
    for (const x of [-w - 0.25, w + 0.25]) for (let f = 3; f < F + 1; f++) {
      const A = at(f, x), B = at(f + 1, x), b = P.of('hillWall'), c = [0.7, 0.67, 0.6];
      b.quad([x - 0.3, A[1] + 0.25, A[2]], [x + 0.3, A[1] + 0.25, A[2]], [x + 0.3, B[1] + 0.25, B[2]], [x - 0.3, B[1] + 0.25, B[2]], [0, 0], [0.2, 0], [0.2, 1], [0, 1], c);
      for (const k of [-0.3, 0.3]) b.quad([x + k, A[1] - up - 1, A[2]], [x + k, A[1] + 0.25, A[2]], [x + k, B[1] + 0.25, B[2]], [x + k, B[1] - up - 1, B[2]], [0, 0], [0, 1], [1, 1], [1, 0], c);
    }
  }

  // ---- the portal: the two tubes, and the guideway's mouth over them
  const half = COL * 3, top = 3 * FL - 0.3;
  const mouth = [[-5.5, 5.62], [5.5, 5.62], [5.5, 8.4], [4.8, 9.1], [-4.8, 9.1], [-5.5, 8.4]];
  frontWall(P, 'hillWall', half, top + 0.55, true, [0.78, 0.75, 0.69], [mouth]);
  const DARK = [0.012, 0.013, 0.015];
  P.box('tubePlain', -5.5, 5.5, 5.62, 9.1, -14, -0.02, DARK, 'f');
  P.box('hillWall', -4.55, 4.55, 5.7, 6.1, -13.9, 0.2, [0.6, 0.58, 0.54]);
  for (const x of [-half, half]) P.box('hillWall', x - 0.45, x + 0.45, -1, top + 1.2, -14, 1, [0.72, 0.68, 0.62], 'd');
  P.box('hillWall', -half, half, top - 0.1, top + 0.55, -14, 0, [0.7, 0.67, 0.6], 'd');
  P.box('hillWall', -half, half, top + 0.55, top + 0.95, -0.7, 0.35, [0.78, 0.75, 0.7]);
  for (let x = -half + 1; x < half - 1; x += 1.7) if (r() < 0.85) {
    const len = 0.5 + r() * (Math.abs(x) < 6 ? 0.35 : 2.2);
    P.blob(x + r(), top + 0.8 - len * 0.35, 0.35, 0.9 + r() * 0.7, len, 0.35, shade(pick(GREENS), 0.8 + 0.5 * r()), r, true);
    if (r() < 0.6) P.blob(x + r(), top + 1.1, -1 - r() * 5, 1.1, 0.7, 1, shade(pick(GREENS), 0.9 + 0.4 * r()), r);
  }

  // ---- its foot: a quay, water, and a path with bicycles
  for (const sg of [1, -1]) {
    let prev = null;
    for (let x = 40; x <= 158; x += 6) {
      const z = base(x) + 4.2, R = [sg * x, z, z + 34 + 6 * Math.sin(x * 0.05)];
      if (prev) {
        const v = (a, k, y) => [a[0], y, a[k]];
        const w = P.of('water', false), g2 = P.of('hillWall'), Q = (b, A, B, C, D, c) => (sg > 0 ? b.quad(D, C, B, A, [0, 0], [1, 0], [1, 1], [0, 1], c) : b.quad(A, B, C, D, [0, 0], [1, 0], [1, 1], [0, 1], c));
        Q(w, v(prev, 1, -0.16), v(R, 1, -0.16), v(R, 2, -0.16), v(prev, 2, -0.16));
        const wide = (a, k, d, y) => [a[0], y, a[k] + d];
        Q(g2, wide(prev, 1, -4.4, 0.05), wide(R, 1, -4.4, 0.05), wide(R, 1, 0, 0.05), wide(prev, 1, 0, 0.05), [0.74, 0.7, 0.62]);
        Q(g2, wide(prev, 2, 0, -0.02), wide(R, 2, 0, -0.02), wide(R, 2, 0.6, -0.02), wide(prev, 2, 0.6, -0.02), [0.7, 0.68, 0.62]);
      }
      if (r() < 0.45) bike(P, sg * x, 0.05, z - 2.4 + r(), pick(CLOTH));
      if (r() < 0.5) trees.push({ x: sg * (x + 2), y: -0.3, z: z + 38 + r() * 8, kind: pick(['willow', 'reed', 'bush', 'willow']), scale: 0.6 + r() * 0.4 });
      prev = R;
    }
    for (const x of [40, 158]) P.box('hillWall', sg * x - 0.4, sg * x + 0.4, -0.5, 0, base(x) + 4, base(x) + 40, [0.7, 0.68, 0.62]);
  }
  P.build(group, M);
  return { group, trees };
}

/** A bicycle on its stand, about 90 triangles, along x. */
export function bike(P, x, y, z, c) {
  const b = P.of('hillPlain'), D = [0.05, 0.05, 0.055];
  for (const dx of [-0.53, 0.53]) b.addGeo(new THREE.TorusGeometry(0.33, 0.025, 3, 10), new THREE.Matrix4().setPosition(x + dx, y + 0.35, z), D);
  const bar = (x0, y0, x1, y1, w = 0.035) => {
    const l = Math.hypot(x1 - x0, y1 - y0), m = new THREE.Matrix4().makeRotationZ(Math.atan2(y1 - y0, x1 - x0)).setPosition(x + (x0 + x1) / 2, y + (y0 + y1) / 2, z);
    b.addGeo(new THREE.BoxGeometry(l, w, w), m, c);
  };
  bar(-0.53, 0.35, -0.2, 0.8);
  bar(-0.53, 0.35, -0.08, 0.33);
  bar(-0.08, 0.33, -0.24, 0.92);
  bar(-0.08, 0.33, 0.4, 0.82);
  bar(-0.2, 0.75, 0.38, 0.85);
  bar(0.53, 0.35, 0.36, 1.02);
  P.box('hillPlain', x - 0.36, x - 0.1, y + 0.92, y + 0.98, z - 0.07, z + 0.07, D);
  P.box('hillPlain', x + 0.28, x + 0.36, y + 1.02, y + 1.06, z - 0.28, z + 0.28, D);
}
