// F-31 step 1: the N-road as you see it. Chunks of 200 m along each edge and one
// group per node, streamed around you like the motorway's (scenery.js), with its
// materials and its trees. The road, the ditches and the nodes are where
// nroad.js says they are: what is drawn is what is driven.
import * as THREE from 'three';
import { GeoBuilder, mat, groundQuad } from './geo.js';
import { innerEdge, pavementEdge } from './layout.js';
import { ARM_END, RING } from './junctionDrive.js';
import { junctionsNear } from './junctions.js';
import { NCLASS, NY, N_FIELD_Y, N_WATER_Y, N_FIELD_OUT, T_CORNER, covered, mouthAt, rootLine } from './nroad.js';
import { PARALLEL, armLimit, parallelOf } from './parallelRoad.js';
import { drawRing, armPoint, armAsphalt, teeth } from './ringScenery.js';
import { speedSignTexture } from './textures.js';
import { otherWorld } from './tunnel.js';
import { FAR_ROAD, PLANTER, SEEN, buildPlanter, diamond, plantIsland, roundKind, segText, segWidth, slabUV, BUSHES, bushAt, waterQuad } from './futureNroad.js';
import { hash01, mulberry32, wrapAngle } from './util.js';
import { LAYER_TRAFFIC } from './vehicleInstances.js';

export const NCHUNK = 200;
const NODE_R = 32; // the node draws its arms out to here, their roads go on
const VIEW = { ahead: 1700, behind: 700, arm: 620 };
const Z4 = [[0, 0], [0, 0], [0, 0], [0, 0]];
const SHADOW = new Set(['post', 'steel', 'building', 'kerb', 'turbine']); // (not nFlora: the bushes in the planters throw the shadow)

// ------------------------------------------------------------------ signs
const cache = new Map();
function canvasTex(w, h, draw, own = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.own = own;
  return t;
}
const cachedTex = (key, w, h, draw) => {
  if (!cache.has(key)) cache.set(key, canvasTex(w, h, draw));
  return cache.get(key);
};
const FONT = 'Arial, Helvetica, sans-serif';

/** A warning triangle with a symbol: 'ring', 'left' or 'right' (a bend). */
const warnTex = (kind) => cachedTex(`warn|${kind}`, 256, 232, (g, w, h) => {
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(w / 2, 16);
  g.lineTo(w - 14, h - 14);
  g.lineTo(14, h - 14);
  g.closePath();
  g.fillStyle = '#fff';
  g.fill();
  g.strokeStyle = '#c4161c';
  g.lineWidth = 26;
  g.stroke();
  g.strokeStyle = g.fillStyle = '#111';
  g.lineWidth = 13;
  if (kind === 'ring') {
    for (let k = 0; k < 3; k++) { // three arrows chasing anticlockwise
      const a = (k * TAU3) - 0.4;
      g.beginPath();
      g.arc(w / 2, 150, 32, a, a - 1.5, true);
      g.stroke();
      const e = a - 1.75, x = w / 2 + Math.cos(e) * 32, y = 150 + Math.sin(e) * 32;
      const tx = Math.sin(e), ty = -Math.cos(e), nx = Math.cos(e), ny = Math.sin(e);
      g.beginPath();
      g.moveTo(x + tx * 14, y + ty * 14);
      g.lineTo(x - tx * 8 + nx * 15, y - ty * 8 + ny * 15);
      g.lineTo(x - tx * 8 - nx * 15, y - ty * 8 - ny * 15);
      g.fill();
    }
  } else {
    const m = kind === 'left' ? -1 : 1;
    g.beginPath();
    g.moveTo(w / 2 - m * 18, 196);
    g.quadraticCurveTo(w / 2 - m * 18, 130, w / 2 + m * 22, 106);
    g.stroke();
    g.beginPath();
    g.moveTo(w / 2 + m * 46, 92);
    g.lineTo(w / 2 + m * 12, 88);
    g.lineTo(w / 2 + m * 28, 124);
    g.fill();
  }
});
const TAU3 = (Math.PI * 2) / 3;

const giveWayTex = () => cachedTex('giveway', 256, 232, (g, w, h) => {
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(16, 16);
  g.lineTo(w - 16, 16);
  g.lineTo(w / 2, h - 18);
  g.closePath();
  g.fillStyle = '#fff';
  g.fill();
  g.strokeStyle = '#c4161c';
  g.lineWidth = 28;
  g.stroke();
});

/** The round blue plate under it: go round this way. */
const ringPlateTex = () => cachedTex('ringplate', 192, 192, (g, w) => {
  g.beginPath();
  g.arc(w / 2, w / 2, 92, 0, 7);
  g.fillStyle = '#fff';
  g.fill();
  g.beginPath();
  g.arc(w / 2, w / 2, 84, 0, 7);
  g.fillStyle = '#0a4ea2';
  g.fill();
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineWidth = 15;
  for (let k = 0; k < 3; k++) {
    const a = k * TAU3;
    g.beginPath();
    g.arc(w / 2, w / 2, 48, a, a - 1.4, true);
    g.stroke();
    const e = a - 1.7, x = w / 2 + Math.cos(e) * 48, y = w / 2 + Math.sin(e) * 48;
    const tx = Math.sin(e), ty = -Math.cos(e), nx = Math.cos(e), ny = Math.sin(e);
    g.beginPath();
    g.moveTo(x + tx * 16, y + ty * 16);
    g.lineTo(x - tx * 8 + nx * 19, y - ty * 8 + ny * 19);
    g.lineTo(x - tx * 8 - nx * 19, y - ty * 8 - ny * 19);
    g.fill();
  }
});

/** F-48: the future's figures are segments, on boards whose ends come to a point. Same place, same size. */
const farAdviceTex = (kmh) => cachedTex(`advice|${kmh}|far`, 192, 192, (g, w) => {
  diamond(g, w, w, 30);
  g.fillStyle = '#fff';
  g.fill();
  diamond(g, w, w, 30, 9);
  g.fillStyle = '#0a4ea2';
  g.fill();
  g.fillStyle = '#fff';
  segText(g, String(kmh), (w - segWidth(g, String(kmh), 84)) / 2, w / 2, 84);
});
/** Its limit: the same white disc with the same red rim, and figures as high as today's. */
const farLimitTex = (limit) => cachedTex(`limit|${limit}|far`, 256, 384, (g) => {
  g.fillStyle = '#d61f26';
  g.beginPath();
  g.arc(128, 128, 124, 0, 7);
  g.fill();
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(128, 128, 94, 0, 7);
  g.fill();
  g.fillStyle = '#111';
  segText(g, String(limit), 128 - segWidth(g, String(limit), 102) / 2, 128, 102, 0.15);
});
const farHectoTex = (num, km) => canvasTex(128, 160, (g, w, h) => {
  diamond(g, w, h, 14);
  g.fillStyle = '#fff';
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = '#f5c400';
  g.fillRect(0, 0, w, 74);
  g.restore();
  g.fillStyle = '#111';
  for (const [t, y] of [[num, 42], [km, 114]]) {
    let size = 34;
    while (segWidth(g, t, size) > 100) size--;
    segText(g, t, (w - segWidth(g, t, size)) / 2, y, size);
  }
}, true);

const adviceTex = (kmh) => cachedTex(`advice|${kmh}`, 192, 192, (g, w) => {
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, w);
  g.fillStyle = '#0a4ea2';
  g.fillRect(8, 8, w - 16, w - 16);
  g.fillStyle = '#fff';
  g.font = `bold 104px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(kmh), w / 2, w / 2 + 6);
});

const chevronTex = (sg) => cachedTex(`chevron|${sg}`, 192, 192, (g, w) => {
  g.fillStyle = '#c4161c';
  g.fillRect(0, 0, w, w);
  g.strokeStyle = '#fff';
  g.lineWidth = 40;
  g.beginPath();
  g.moveTo(w / 2 - sg * 32, 8);
  g.lineTo(w / 2 + sg * 36, w / 2);
  g.lineTo(w / 2 - sg * 32, w - 8);
  g.stroke();
});

function plate(g, x, y, num, size, far = false) {
  if (!num) return 0;
  g.font = `bold ${size}px ${FONT}`;
  const w = g.measureText(num).width + size * 0.5;
  const motorway = num[0] === 'A';
  g.fillStyle = motorway ? '#c4161c' : '#f5c400';
  g.fillRect(x, y - size * 0.62, w, size * 1.24);
  g.fillStyle = motorway ? '#fff' : '#111';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  if (far) segText(g, num, x + (w - segWidth(g, num, size * 0.72)) / 2, y, size * 0.72);
  else g.fillText(num, x + size * 0.25, y + size * 0.05);
  return w;
}

/** The blue board before a roundabout or a T: its shape and where each arm goes. */
function directionTex(entries, ring, far = false) {
  return canvasTex(1024, 768, (g, W, H) => {
    g.fillStyle = '#0a3d8f';
    g.strokeStyle = '#fff';
    g.lineWidth = 12;
    if (far) {
      diamond(g, W, H, 74);
      g.fill();
      diamond(g, W, H, 74, 14);
      g.stroke();
    } else {
      g.fillRect(0, 0, W, H);
      g.strokeRect(14, 14, W - 28, H - 28);
    }
    const cx = W / 2, cy = 420, R = 74;
    g.lineWidth = 30;
    g.lineCap = 'butt';
    const line = (x0, y0, x1, y1) => {
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    };
    line(cx, H - 60, cx, cy + (ring ? R : 0));
    if (ring) {
      g.beginPath();
      g.arc(cx, cy, R, 0, 7);
      g.stroke();
    }
    for (const e of entries) {
      // (headings grow to the left, the board's x to the right)
      const ux = -Math.sin(e.rel), uy = -Math.cos(e.rel);
      const a = ring ? R : 0, b = Math.abs(ux) > 0.6 ? 170 : 190;
      line(cx + ux * a, cy + uy * a, cx + ux * b, cy + uy * b);
      g.fillStyle = '#fff';
      g.beginPath();
      g.moveTo(cx + ux * (b + 44), cy + uy * (b + 44));
      g.lineTo(cx + ux * b - uy * 40, cy + uy * b + ux * 40);
      g.lineTo(cx + ux * b + uy * 40, cy + uy * b - ux * 40);
      g.fill();
      let size = 80;
      g.font = `bold ${size}px ${FONT}`;
      const side = ux < -0.6 ? -1 : ux > 0.6 ? 1 : 0;
      const room = side ? 345 : 700;
      while (g.measureText(e.place).width > room && size > 34) g.font = `bold ${--size}px ${FONT}`;
      const edge = far ? 54 : 40; // (in from a pointed end)
      const x = side < 0 ? edge : side > 0 ? W - edge : cx, y = side ? cy - 96 : 132;
      g.textAlign = side < 0 ? 'left' : side > 0 ? 'right' : 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#fff';
      g.fillText(e.place, x, y);
      if (e.num) {
        g.font = `bold 64px ${FONT}`;
        const w = g.measureText(e.num).width + 32;
        const px = side < 0 ? edge : side > 0 ? W - edge - w : cx - w / 2;
        plate(g, px, side ? cy + 86 : 58, e.num, 64, far);
      }
    }
  }, true);
}

const hectoTex = (num, km) => canvasTex(128, 160, (g, w, h) => {
  g.fillStyle = num ? '#fff' : '#0a6b3a';
  g.fillRect(0, 0, w, h);
  if (num) {
    g.fillStyle = '#f5c400';
    g.fillRect(6, 6, w - 12, 66);
  }
  g.fillStyle = '#111';
  g.font = `bold 44px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (num) g.fillText(num, w / 2, 41);
  g.fillText(km, w / 2, 116);
}, true);

// ------------------------------------------------------------------ the field
/** How far an arm's land reaches on one side before the next arm's begins (`side` +1: right of s growing). */
export const fieldLimit = (edge, s, side) => armLimit(edge, s, side, N_FIELD_OUT);

/** No farms or clumps in the motorway's own land, where an N-road comes out at one (this side only drives there). */
const fieldFar = (e) => (e.root && e.root.end ? 330 : 0);

const TONES = [[0.98, 1, 0.94], [0.88, 0.95, 0.8], [1.06, 1.04, 0.9], [0.8, 0.9, 0.74], [1.0, 0.94, 0.72]];

export class NroadScenery {
  constructor(scene, scenery) {
    this.scene = scene;
    this.sc = scenery;
    this.parts = new Map(); // key -> { group, ownMats, signMats, key }
    this.mode = null;
    this.world = scenery.world;
    this.stale = new Set(); // F-48: what the world switch still has to build again
  }

  /** F-48: does this edge or node look like the future's? The far land's are the other world than yours at home. */
  future(at) {
    return (at.far ? otherWorld(this.world) : this.world) === 'promised';
  }

  /**
   * The junctions' N-roads keep the motorway's own turbines, landmarks, farms and trees off them:
   * is a road within `r` of `w`, a place beside the motorway at `s`? The land is built before the
   * junction's roads are, so a road that is not there yet is worked out from its seed.
   */
  static keepClear(net) {
    const lines = new Map(); // way, junction, side -> its middle every 20 m
    const pointsOf = (j, sg) => {
      const e = (net.roots.get(j.b) || {})[sg], key = `${net.way.salt}:${j.b}:${sg}:${e ? e.id : ''}`;
      let pts = lines.get(key);
      if (!pts) {
        if (!e && j.sBridge < net.road.sStart) return []; // (the motorway there is gone already)
        const { line, L } = e || rootLine(net.road, net.seed + net.way.salt, j, sg), back = !!e && !!e.root.end;
        pts = [];
        for (let d = 40; d < Math.min(2900, L); d += 20) {
          const p = line.sample(back ? L - d : d, _t);
          pts.push(p.x, p.z);
        }
        lines.set(key, pts);
      }
      return pts;
    };
    return (w, r, s) => {
      for (const j of junctionsNear(s - 3000, s + 3000)) for (const sg of [1, -1]) {
        const pts = pointsOf(j, sg);
        for (let i = 0; i < pts.length; i += 2) if (Math.abs(pts[i] - w.x) < r && Math.abs(pts[i + 1] - w.z) < r) return true;
      }
      return false;
    };
  }

  /** key -> how to build it, for everything that should stand around you. */
  wanted(net, p, jts) {
    const out = new Map();
    const edge = (e, a, b) => {
      // (a motorway junction draws its own arm, out to where its bank ends)
      const cut = (end) => (e.rootAt(end) ? ARM_END + 1 - e.root.lat : NODE_R);
      const from = cut(0), to = e.L - cut(1);
      const lo = Math.max(from, a), hi = Math.min(to, b);
      for (let i = Math.floor(lo / NCHUNK); i * NCHUNK < hi; i++) {
        const s0 = Math.max(from, i * NCHUNK), s1 = Math.min(to, (i + 1) * NCHUNK);
        if (s1 - s0 > 0.5) out.set(`n${e.id}:${i}`, { e, i, s0, s1, d: net.at === e ? Math.abs((s0 + s1) / 2 - p.s) : 700 });
      }
    };
    const arms = (n) => {
      out.set(`N${n.parent.id}`, { n, d: 300 });
      for (const a of n.arms) edge(a.edge, a.end ? a.edge.L - VIEW.arm : 0, a.end ? a.edge.L : VIEW.arm);
    };
    const E = net.at;
    if (E) {
      const [back, fwd] = p.dir > 0 ? [VIEW.behind, VIEW.ahead] : [VIEW.ahead, VIEW.behind];
      edge(E, p.s - back, p.s + fwd);
      if (p.s + fwd > E.L && !E.rootAt(1)) arms(E.b);
      if (p.s - back < 0 && !E.rootAt(0)) arms(E.a);
    }
    for (const jt of jts.values()) for (const e of Object.values(net.rootsOf(jt.j))) edge(e, e.root.end ? e.L - VIEW.arm - 200 : 0, e.root.end ? e.L : VIEW.arm + 200);
    return out;
  }

  update(net, p, jts, budget = 1) {
    const want = this.wanted(net, p, jts);
    for (const [k, part] of this.parts) if (!want.has(k)) this.drop(k, part);
    const build = (k, w) => {
      if (this.parts.has(k)) this.drop(k, this.parts.get(k));
      this.parts.set(k, w.n ? this.buildNode(k, w.n) : this.buildChunk(k, w));
    };
    if (this.world !== this.sc.world) {
      // F-48: the world was switched: what is near you now, behind the flash, the rest at the usual pace (as Scenery does)
      this.world = this.sc.world;
      for (const k of this.parts.keys()) this.stale.add(k);
      if (net.at) for (const [k, w] of want) if (this.stale.has(k) && w.d < 900) build(k, w);
    }
    const todo = [...want].filter(([k]) => !this.parts.has(k) || this.stale.has(k)).sort((a, b) => a[1].d - b[1].d);
    for (const [k, w] of todo.slice(0, budget)) build(k, w);
    for (const part of this.parts.values()) for (const [mesh, far] of part.small) {
      const { center: c, radius } = mesh.geometry.boundingSphere;
      mesh.visible = Math.hypot(part.ox + c.x - p.x, part.oz + c.z - p.z) - radius < far;
    }
    if (this.mode !== this.sc.mode) {
      this.mode = this.sc.mode;
      for (const part of this.parts.values()) this.light(part);
    }
  }

  light(part) {
    for (const m of part.signMats) m.emissiveIntensity = this.sc.night ? m.userData.nightE : 0;
  }

  drop(key, part) {
    this.parts.delete(key);
    this.stale.delete(key);
    this.sc.trees.remove(key);
    this.scene.remove(part.group);
    part.group.traverse((o) => o.geometry && o.geometry.dispose());
    for (const m of part.ownMats) {
      if (m.map && m.map.own) m.map.dispose();
      m.dispose();
    }
  }

  begin(key, ox, oz) {
    const group = new THREE.Group();
    group.position.set(ox, 0, oz);
    const B = {};
    return { key, group, ownMats: [], signMats: [], B, ox, oz, trees: [], signs: [], small: [], bucket: (n, colors = false) => (B[n] ||= new GeoBuilder(colors)) };
  }

  finish(part) {
    for (const [name, b] of Object.entries(part.B)) {
      if (b.empty) continue;
      const mesh = new THREE.Mesh(b.build(), this.sc.M[name]);
      mesh.receiveShadow = !['pool', 'lampHead', 'reflector', 'ditch', 'nWater', 'windowLit'].includes(name);
      mesh.castShadow = SHADOW.has(name);
      if (name === 'pool') mesh.renderOrder = 4;
      if (SEEN[name]) {
        // (F-48: small things: only as far as you can see them, and the flowers not in the mirrors)
        mesh.geometry.computeBoundingSphere();
        part.small.push([mesh, SEEN[name]]);
        if (name === 'nBloom') mesh.layers.set(LAYER_TRAFFIC);
      }
      part.group.add(mesh);
    }
    this.sc.trees.set(part.key, part.trees);
    this.light(part);
    this.scene.add(part.group);
    delete part.B;
    return part;
  }

  /**
   * A sign beside a road for drivers going `dir` along the edge: `lat` metres to
   * their right. `yMid` is the board's middle above the ground.
   */
  sign(part, e, s, dir, lat, tex, w, h, yMid, { posts = 1, post = true } = {}) {
    const q = e.line.sample(s, {});
    const hd = q.h + (dir < 0 ? Math.PI : 0);
    const x = q.x - part.ox + q.nx * dir * lat, z = q.z - part.oz + q.nz * dir * lat;
    // (F-48: behind the far land's planters is water: a board there is as high as on the bank, its posts go down into it)
    const bank = e.C.ditch[0], deep = lat > bank ? 1 : 0;
    const g = e.groundY(s, Math.min(lat, bank)), rx = -Math.cos(hd), rz = Math.sin(hd);
    part.signs.push([s, dir]);
    if (post) for (let k = 0; k < posts; k++) {
      const off = posts === 1 ? 0 : (k ? 1 : -1) * (w / 2 - 0.35);
      const top = yMid + h / 2 - 0.05;
      part.bucket('post').addGeo(new THREE.CylinderGeometry(0.045, 0.045, top + 0.3 + deep, 6), mat(x + rx * off, g + (top - 0.3 - deep) / 2, z + rz * off, 0));
    }
    const m = this.sc.signMesh(part.group, part, tex, w, h, x - Math.sin(hd) * 0.07, g + yMid, z - Math.cos(hd) * 0.07, hd + Math.PI, 0.3);
    m.material.alphaTest = 0.5; // (triangles and round plates)
    return m;
  }

  // ---------------------------------------------------------------- 200 m of road
  buildChunk(key, { e, i, s0, s1 }) {
    const o = e.line.sample(s0, {});
    const part = this.begin(key, o.x, o.z);
    const { bucket, ox, oz } = part;
    const C = e.C, big = e.cls === 'N-80', future = this.future(e);
    const signLat = (d) => Math.min(C.strip + d, C.ditch[0] - 0.25); // (never in the far land's water)
    const rng = mulberry32((e.seed ^ Math.imul(i + 3, 0x5bd1e995)) >>> 0);
    const rows = [];
    for (let s = s0; ; s = Math.min(s1, s + 5)) {
      const q = e.line.sample(s, {});
      rows.push({ s, q, y: e.roadY(s), k: e.ditchK(s), lim: { 1: fieldLimit(e, s, 1), [-1]: fieldLimit(e, s, -1) } });
      if (s >= s1) break;
    }
    const at = (R, l, y) => [R.q.x - ox + R.q.nx * l, y, R.q.z - oz + R.q.nz * l];
    const E = pavementEdge(), L0 = innerEdge() + 0.5;
    const mk = bucket('marking'), land = bucket('land', true);
    const asph = bucket(!future ? 'asphalt' : big ? 'nConcrete' : 'nConcreteX'), block = future ? null : bucket('grassBlock');
    const strip = (b, A, B, l0, l1, dy) => groundQuad(b, at(A, l0, A.y + dy), at(A, l1, A.y + dy), at(B, l1, B.y + dy), at(B, l0, B.y + dy), Z4);
    const green = big ? bucket('nGreen') : null;
    const uvG = (p) => [(p[0] + ox) / 7, -(p[2] + oz) / 7];
    // (in from the motorway's own land, which falls away 320 m out)
    const fieldFrom = e.root ? 316 - e.root.lat : -Infinity;
    const lay = -(e.id % 5) * 0.012; // (two edges' fields never lie in one plane)
    for (let r = 0; r + 1 < rows.length; r++) {
      const A = rows[r], B = rows[r + 1];
      const u = (l) => (L0 + l + C.half + E) / (2 * E);
      if (future) groundQuad(asph, at(A, -C.strip, A.y), at(A, C.strip, A.y), at(B, C.strip, B.y), at(B, -C.strip, B.y), [slabUV(-C.strip, A.s), slabUV(C.strip, A.s), slabUV(C.strip, B.s), slabUV(-C.strip, B.s)]);
      else groundQuad(asph, at(A, -C.half, A.y), at(A, C.half, A.y), at(B, C.half, B.y), at(B, -C.half, B.y),
        [[u(-C.half), A.s / 16], [u(C.half), A.s / 16], [u(C.half), B.s / 16], [u(-C.half), B.s / 16]]);
      if (big) {
        for (const l of [-0.35, 0.35]) strip(mk, A, B, l - 0.05, l + 0.05, 0.012);
        strip(green, A, B, -0.3, 0.3, 0.006);
      }
      for (const sg of [1, -1]) {
        if (block) strip(block, A, B, sg * C.half, sg * C.strip, -0.008);
        const ls = [C.strip, ...C.ditch];
        const tone = TONES[Math.floor(hash01(e.id * 31 + Math.floor(A.s / 130), sg > 0 ? 71 : 72) * TONES.length)];
        const put = (l0, l1, y, col) => {
          const a = (R, l) => at(R, sg * Math.min(l, Math.max(C.strip, R.lim[sg])), y(R, l));
          const q = [a(A, l0), a(A, l1), a(B, l1), a(B, l0)];
          const n = sg > 0 ? [0, 1, 2, 3] : [1, 0, 3, 2];
          const v = n.map((k) => q[k]);
          // (right of the road seen along s: a, b, c, d wound so it faces up)
          const up = (v[1][2] - v[0][2]) * (v[2][0] - v[0][0]) - (v[1][0] - v[0][0]) * (v[2][2] - v[0][2]) >= 0;
          const w = up ? v : [v[1], v[0], v[3], v[2]];
          land.quad(w[0], w[1], w[2], w[3], ...w.map(uvG), col);
        };
        const gy = (R, l) => e.groundY(R.s, l);
        for (let j = 0; j + 1 < ls.length; j++) put(ls[j], ls[j + 1], gy, [0.95, 1, 0.88]);
        if (Math.min(e.rootD(A.s), e.rootD(B.s)) >= fieldFrom) {
          put(C.ditch[3], N_FIELD_OUT, () => N_FIELD_Y + lay, tone);
          put(N_FIELD_OUT, N_FIELD_OUT + 18, (R, l) => (l > N_FIELD_OUT ? -1.75 : N_FIELD_Y + lay), tone);
        }
        if (future) {
          // (it ends where the bed comes up through it)
          if (Math.max(A.k, B.k) > 0 && Math.min(A.lim[sg], B.lim[sg]) > C.ditch[3]) waterQuad(bucket('nWater'), at, A, B, sg * (C.ditch[0] + 0.05), sg * (C.ditch[3] - 0.02));
        } else if (A.k > 0.75 && B.k > 0.75 && Math.min(A.lim[sg], B.lim[sg]) > C.ditch[3]) {
          const w0 = sg * (C.ditch[1] - 0.35), w1 = sg * (C.ditch[2] + 0.35);
          groundQuad(bucket('ditch'), at(A, w0, N_WATER_Y), at(A, w1, N_WATER_Y), at(B, w1, N_WATER_Y), at(B, w0, N_WATER_Y), Z4);
        }
      }
    }
    // dashes: the edge lines of an N-80, the middle of a small road
    const dash = (l, w, len, period) => {
      for (let s = Math.ceil(s0 / period) * period; s < s1; s += period) {
        const a = { s, q: e.line.sample(s, {}), y: e.roadY(s) }, t = Math.min(s1, s + len);
        strip(mk, a, { s: t, q: e.line.sample(t, {}), y: e.roadY(t) }, l - w / 2, l + w / 2, 0.012);
      }
    };
    if (big) for (const sg of [1, -1]) dash(sg * 3.44, 0.12, 3, 6);
    else dash(0, 0.1, 3, 12);

    // reflector posts every 50 m, hectometre posts with the road's number
    // (F-48: the future's stand in every fourth gap between two planters)
    const white = bucket('turbine'), refl = bucket('reflector'), every = future ? 4 * PLANTER.every : 50;
    for (let s = Math.ceil(s0 / every) * every; s < s1; s += every) {
      const q = e.line.sample(s, {});
      for (const sg of [1, -1]) {
        const l = sg * (e.far && big ? NCLASS[e.cls].strip + 0.55 : C.strip + 0.55), g = e.groundY(s, l);
        const x = q.x - ox + q.nx * l, z = q.z - oz + q.nz * l;
        white.addGeo(new THREE.BoxGeometry(0.11, 1.0, 0.06), mat(x, g + 0.45, z, q.h));
        refl.addGeo(new THREE.BoxGeometry(0.07, 0.14, 0.08), mat(x, g + 0.78, z, q.h));
      }
    }
    if (big) {
      const s = i * NCHUNK + 100;
      if (s > s0 && s < s1) {
        const km = ((((e.seed >>> 3) % 300) * 100 + s) / 1000).toFixed(1).replace('.', ',');
        for (const dir of [1, -1]) this.sign(part, e, s + dir * 6, dir, signLat(1), (future ? farHectoTex : hectoTex)(e.num, km), 0.36, 0.45, 0.95);
      }
    }
    // a sharp bend: the warning, its advisory speed and the red-and-white chevrons
    const has = (s) => s >= s0 && s < s1;
    for (const b of e.bends) {
      for (const dir of [1, -1]) {
        const s = dir > 0 ? b.s0 - 130 : b.s1 + 130;
        if (!has(s)) continue;
        const left = b.sign * dir > 0;
        this.sign(part, e, s, dir, signLat(1.4), warnTex(left ? 'left' : 'right'), 0.95, 0.86, 2.4);
        this.sign(part, e, s, dir, signLat(1.4), (future ? farAdviceTex : adviceTex)(b.kmh), 0.6, 0.6, 1.6, { post: false });
      }
      for (let s = b.s0 + 60, k = 0; s < b.s1 - 40; s += 45, k++) {
        if (!has(s)) continue;
        // on the outside: a curve to the left (sign > 0) has it on the right
        const dir = b.sign > 0 ? 1 : -1; // (the drivers who have the outside on their right)
        const x = signLat(1.1);
        this.sign(part, e, s, dir, x, chevronTex(-1), 0.7, 0.7, 1.0);
        this.sign(part, e, s, -dir, -x, chevronTex(1), 0.7, 0.7, 1.0, { post: false });
      }
    }
    // the limit, once you are on this road
    for (const [s, dir, node] of [[70, 1, e.a], [e.L - 70, -1, e.b]]) {
      if (has(s) && node.type !== 'aansluiting') this.sign(part, e, s, dir, signLat(1.3), future ? farLimitTex(C.limit) : speedSignTexture(C.limit, ''), 0.75, 1.12, 2.2);
    }
    // before a node: the triangle at 150 m, the blue board at 300 m
    for (const end of [0, 1]) {
      const node = end ? e.b : e.a, dir = end ? 1 : -1;
      const ring = node.type !== 'tjunction';
      const me = node.arms.find((a) => a.edge === e && a.end === end);
      if (!ring && me.role !== 'from') continue; // (the main road runs on past a T)
      // (at a motorway junction they stand before its bank)
      const [dw, db] = e.rootAt(end) ? [270, 330] : [150, 300];
      const w = end ? e.L - dw : dw, b = end ? e.L - db : db;
      if (has(w)) this.sign(part, e, w, dir, signLat(1.4), ring ? warnTex('ring') : giveWayTex(), 0.95, 0.86, 2.3);
      if (has(b)) this.sign(part, e, b, dir, NCLASS[e.cls].ditch[0] - 1.1, directionTex(this.entries(node, me, e), ring, future), 3.2, 2.4, 2.5, { posts: 2 });
    }
    const side = parallelOf(e);
    if (side) this.parallel(part, side, s0, s1, e.L, lay);
    this.plant(part, e, i, s0, s1, rng);
    if (future) this.planters(part, e, s0, s1);
    return this.finish(part);
  }

  /** F-48: the future's planters between the road and the water, every 15 m; none where the ditch gives out before a node. */
  planters(part, e, s0, s1) {
    const { bucket, ox, oz, trees } = part, lat = e.C.strip, { every, len, w, h } = PLANTER;
    const at = (s, l, up) => {
      const q = e.line.sample(s, _p);
      return [q.x - ox + q.nx * l, e.roadY(s) + up, q.z - oz + q.nz * l];
    };
    for (let k = Math.ceil((s0 - (every - len) / 2) / every); ; k++) {
      const s = k * every + (every - len) / 2;
      if (s >= s1) break;
      if (Math.min(e.ditchK(s), e.ditchK(s + len)) < 0.6) continue;
      for (const sg of [1, -1]) {
        if (Math.min(fieldLimit(e, s, sg), fieldLimit(e, s + len, sg)) < lat + w) continue;
        const seed = (e.seed ^ Math.imul(k * 2 + (sg > 0 ? 1 : 0) + 5, 0x9e3779b1)) >>> 0;
        buildPlanter(bucket('nFlora', true), bucket('nBloom', true), at, s, lat, sg, seed);
        for (let i = 0; i < BUSHES; i++) {
          const x = s + 0.7 + (i * (len - 1.4)) / (BUSHES - 1), [size, rot] = bushAt(seed % 9973, i);
          // (cut low where a sign stands behind it)
          const low = part.signs.some(([q, dir]) => dir === sg && Math.abs(q - x) < 14);
          const p = at(x, sg * (lat + w / 2 + (hash01(seed % 9973, i) - 0.5) * 0.3), h - 0.12);
          trees.push({ x: p[0] + ox, y: p[1], z: p[2] + oz, kind: 'bush', scale: low ? 0.17 : size, shade: 1.5, rot });
        }
      }
    }
  }

  /** The parallel road's piece in this chunk (its corners and drives with the chunk they start in), and the yards at its ends. */
  parallel(part, side, s0, s1, L, lay) {
    const { bucket, ox, oz } = part;
    const { pts, sg, lat } = side, e = side.edge;
    const y = N_FIELD_Y + 0.05, E = pavementEdge(), W = PARALLEL.half;
    const future = this.future(e), asph = bucket(future ? 'nConcreteX' : 'asphalt'), block = bucket('grassBlock');
    const has = (s) => { const t = Math.min(side.s1, Math.max(side.s0, s)); return t >= s0 && t < s1; };
    const at = (p, r, dy) => [p.x - ox - Math.cos(p.h) * r, y + dy, p.z - oz + Math.sin(p.h) * r];
    for (let i = 0; i + 1 < pts.length; i++) {
      const A = pts[i], B = pts[i + 1];
      if (!has((A.s + B.s) / 2)) continue;
      const put = (b, l0, l1, dy, uv) => groundQuad(b, at(A, l0, dy), at(A, l1, dy), at(B, l1, dy), at(B, l0, dy), uv);
      const u = (l) => 0.5 + l / (2 * E);
      if (future) put(asph, -W, W, 0, [slabUV(-W, A.q), slabUV(W, A.q), slabUV(W, B.q), slabUV(-W, B.q)]);
      else put(asph, -W, W, 0, [[u(-W), A.q / 16], [u(W), A.q / 16], [u(W), B.q / 16], [u(-W), B.q / 16]]);
      for (const k of [1, -1]) put(block, k * W, k * (W + 0.5), -0.02, Z4);
    }
    for (const [s, back] of [[side.s0 - PARALLEL.turn, -1], [side.s1 + PARALLEL.turn, 1]]) {
      if (!has(s)) continue;
      // the yard the road comes out of: a farm just past its end, and trees round it
      const rng = mulberry32((e.seed ^ (back > 0 ? 0x7a3d : 0x19c5)) >>> 0), tip = lat + PARALLEL.turn + PARALLEL.drive;
      const add = (as, l, kind, scale, shade = 1) => {
        if (Math.abs(l) > fieldLimit(e, as, sg) - 3) return;
        const q = e.line.sample(as, {});
        part.trees.push({ x: q.x + q.nx * l, z: q.z + q.nz * l, y: e.groundY(as, l) - 0.03, kind, scale, shade, rot: rng() * 6.28 });
      };
      this.sc.farm(s, sg * (tip + 14), rng, null, bucket, () => {}, e.line, ox, oz);
      for (let k = 0; k < 5; k++) for (const w of [1, -1]) {
        add(s + w * (3.4 + rng()), sg * (tip - 26 + k * 6), 'bush', 0.9 + rng() * 0.4);
        if (k % 2) add(s + w * (5.5 + rng() * 2), sg * (tip - 24 + k * 6), 'ash', 0.6 + rng() * 0.3);
      }
    }
  }

  entries(node, me, e) {
    if (node.type === 'aansluiting') {
      const j = e.root.j, sg = e.root.sg;
      // from the N-road the on-ramp of this side is on the right, the bridge is straight on
      return [
        { rel: -Math.PI / 2, num: j.route, place: j.place[sg > 0 ? 0 : 1] },
        { rel: 0, num: null, place: 'Over de A-weg'.replace('A-weg', j.route) },
      ];
    }
    return node.arms.filter((a) => a !== me).map((a) => ({ rel: wrapAngle(a.h - me.h - Math.PI), ...node.armSign(a) }));
  }

  /** Rows of trees (always where a road is cut off out of sight), hedges, far clumps and farms. */
  plant(part, e, i, s0, s1, rng) {
    const { trees } = part;
    const C = e.C, future = this.future(e);
    const add = (s, lat, kind, scale, shade = 1) => {
      if (future) {
        if (kind === 'reed') return;
        if (kind === 'ash') scale *= 0.8; // (an oak where a slim tree stood)
        kind = roundKind(kind);
      }
      if (s < 0 || s > e.L || Math.abs(lat) > Math.min(fieldLimit(e, s, Math.sign(lat)), N_FIELD_OUT) - 3) return;
      const q = e.line.sample(s, {});
      trees.push({ x: q.x + q.nx * lat, z: q.z + q.nz * lat, y: e.groundY(s, lat) - 0.03, kind, scale, shade, rot: rng() * 6.28 });
    };
    const side = parallelOf(e);
    for (const sg of [1, -1]) {
      // (its trees stand behind the parallel road)
      const beside = (s) => !!side && side.sg === sg && s > side.s0 - PARALLEL.turn - 6 && s < side.s1 + PARALLEL.turn + 6;
      const past = side ? side.lat + PARALLEL.half + 0.4 : 0;
      const r = hash01(e.id * 53 + i, sg > 0 ? 81 : 82);
      const kind = hash01(e.id, 83) < 0.45 ? 'poplar' : hash01(e.id, 84) < 0.5 ? 'oak' : 'ash';
      const row = r < 0.32;
      for (let s = Math.ceil(s0 / 8) * 8; s < s1; s += 8) {
        const out = beside(s) ? past : C.ditch[3];
        if (side && side.sg === sg && (Math.abs(s - side.s0 + PARALLEL.turn) < 5 || Math.abs(s - side.s1 - PARALLEL.turn) < 5)) continue; // (its corner)
        if (covered(e, s) && future) {
          // (broad crowns close the row three in four, with a bush under the gap; the planters' green stands before it)
          if ((s / 8) % 4 !== 3) add(s + rng() * 1.5, sg * (out + 2.4), 'oak', 0.95 + rng() * 0.25);
          if ((s / 8) % 2 === 1) add(s + 4 + rng() * 2, sg * (out + 4.5 + rng() * 2), 'bush', 1.3 + rng() * 0.4, 0.92);
        } else if (covered(e, s)) {
          add(s + rng() * 1.5, sg * (out + 2.2), 'poplar', 0.95 + rng() * 0.3);
          add(s + 3 + rng() * 2, sg * (out + 5.5 + rng() * 2), rng() < 0.5 ? 'ash' : 'bush', 0.8 + rng() * 0.4, 0.92);
          add(s + 5, sg * (out + 1.4 + rng()), 'bush', 0.9 + rng() * 0.4);
        } else if (row && (s / 8) % 2 === 0) add(s, sg * (out + 2.4), kind, 0.8 + rng() * 0.25);
        else if (r > 0.8 && rng() < 0.5) add(s + rng() * 5, sg * (C.ditch[3] + 0.6), 'reed', 0.7 + rng() * 0.5);
      }
      const mid = (s0 + s1) / 2;
      if (mid < 200 || mid > e.L - 200 || e.rootD(mid) < fieldFar(e)) continue;
      if (hash01(e.id * 59 + i, sg > 0 ? 85 : 86) < 0.16) {
        const lat = sg * (52 + rng() * 45);
        this.sc.farm(mid, lat, rng, null, part.bucket, (s, l, k, sc) => add(s, l, k, sc), e.line, part.ox, part.oz);
      } else if (rng() < 0.6) {
        const lat = sg * (80 + rng() * 95), n = 4 + Math.floor(rng() * 9);
        for (let k = 0; k < n; k++) add(s0 + 20 + k * 9 + rng() * 5, lat + (rng() - 0.5) * 9, rng() < 0.6 ? 'oak' : 'ash', 0.75 + rng() * 0.45, 0.93);
      }
    }
  }

  // ---------------------------------------------------------------- a node
  buildNode(key, n) {
    const part = this.begin(key, n.x, n.z);
    const { bucket } = part;
    const c = { x: 0, y: NY, z: 0 };
    const grass = bucket('grass'), mk = bucket('marking');
    // the ground under it, falling to the field between the arms
    const N = 48;
    const at = (r, a, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
      const uv = (p) => [(p[0] + n.x) / 7, -(p[2] + n.z) / 7];
      const q = [at(0, 0, NY - 0.12), at(34, a0, NY - 0.12), at(34, a1, NY - 0.12), at(0, 0, NY - 0.12)];
      groundQuad(grass, ...q, q.map(uv));
      const r = [at(34, a0, NY - 0.12), at(46, a0, N_FIELD_Y - 0.06), at(46, a1, N_FIELD_Y - 0.06), at(34, a1, NY - 0.12)];
      groundQuad(grass, ...r, r.map(uv));
    }
    const ring = n.type === 'roundabout', future = this.future(n);
    if (ring) {
      drawRing(bucket, c, n.arms.map((a) => ({ h: a.h, half: a.edge.C.half, off: a.edge.C.off, inn: true, island: true, to: NODE_R })), future ? { road: FAR_ROAD } : {});
      if (future) plantIsland(bucket('nFlora', true), bucket('nBloom', true), c, n.seed);
    }
    for (const a of n.arms) {
      const P = armPoint(c, a.h), C = a.edge.C, big = a.edge.cls === 'N-80';
      const minorT = !ring && a.role === 'from';
      if (!ring) armAsphalt(bucket, P, (d) => mouthAt(n, a, d), minorT ? 3 : 0, NODE_R, minorT ? NY - 0.004 : NY, future ? FAR_ROAD : undefined);
      const from = ring ? 32 : minorT ? 8.6 : 0;
      const q = (d0, d1, t0, t1, b = mk, y = NY + 0.012) => groundQuad(b, P(d0, t0, y), P(d0, t1, y), P(d1, t1, y), P(d1, t0, y), Z4);
      if (big && !ring) {
        // (open to turning cars across the mouth of the small road)
        for (const t of [-0.35, 0.35]) q(9, NODE_R, t - 0.05, t + 0.05);
        q(9, NODE_R, -0.3, 0.3, bucket('nGreen'), NY + 0.006);
        for (let d = 0.5; d < 9; d += 2) q(d, d + 1, -0.05, 0.05);
      } else if (minorT) for (let d = from + 2; d < NODE_R - 3; d += 6) q(d, d + 3, -0.05, 0.05);
      if (minorT) teeth(bucket, P, 7, 0.25, mouthAt(n, a, 7.2) - 0.8 - (T_CORNER > 0 ? 1.2 : 0), NY + 0.014, future);
      for (const sg of [1, -1]) {
        // the edge lines, along the flare
        if (big) for (let d = ring ? 26 : 12; d < NODE_R - 1; d += 6) q(d, d + 3, sg * 3.44 - 0.06, sg * 3.44 + 0.06);
      }
      // give way: the sign on the right of the line, and on the island
      if (ring || minorT) {
        const hd = a.h + Math.PI;
        const spots = ring ? [[RING.rOuter + 2.2, C.half + 2.4], [RING.rOuter + 3, 0]] : [[9, C.half + 5]];
        for (const [d, t] of spots) {
          const p = P(d, t, NY);
          bucket('post').addGeo(new THREE.CylinderGeometry(0.045, 0.045, 2.7, 6), mat(p[0], NY + 1.3, p[2], 0));
          const put = (tex, w, h, y) => {
            this.sc.signMesh(part.group, part, tex, w, h, p[0] - Math.sin(hd) * 0.07, NY + y, p[2] - Math.cos(hd) * 0.07, hd + Math.PI, 0.3).material.alphaTest = 0.5;
          };
          put(giveWayTex(), 0.85, 0.77, 2.3);
          if (ring) put(ringPlateTex(), 0.6, 0.6, 1.55);
        }
      }
    }
    if (ring) {
      // the middle of the island: a low hedge and a few trees, so you look round it, not across
      const rng = mulberry32(n.seed ^ 0x51ed);
      const k = rng() < 0.5 && !future ? 'ash' : 'oak';
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * 6.283, r = 4.5 + rng() * 2.5;
        part.trees.push({ x: n.x + Math.sin(a) * r, z: n.z + Math.cos(a) * r, y: NY + 0.1, kind: 'bush', scale: 0.5 + rng() * 0.25, shade: 1, rot: rng() * 6.28 });
      }
      for (let i = 0; i < 2; i++) part.trees.push({ x: n.x + rng() * 3 - 1.5, z: n.z + i * 4 - 2, y: NY + 0.1, kind: k, scale: 0.6 + rng() * 0.2, shade: 1, rot: rng() * 6.28 });
    }
    return this.finish(part);
  }
}
const _t = {}, _p = {};
