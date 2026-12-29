// F-49: the railway as you see it: the ballast bed with its two tracks, the masts and
// wires, the woods it comes out of, and the train. Where all of it is comes from
// rail.js. A stretch is built whole (a handful of draws) when you are still 3 km off.
import * as THREE from 'three';
import { GeoBuilder, mat, groundQuad } from './geo.js';
import { mulberry32, hash01 } from './util.js';
import { FAR_Y } from './land.js';
import { RAIL, TRAIN, FREIGHT } from './rail.js';
import { radialTexture } from './textures.js';

const SHOW = 3000; // m along the road, before and after
const TOP = 5; // half the bed's flat top
const RAIL_TOP = 0.17; // over the ballast
const WIRE = 5.6; // the contact wire over the rails
const CUT = 30; // the train and the track go on this far into the wood

// ---------------------------------------------------------------- the coach's paint
const LEN = 24.4, H = 4.62, ROWS = 5; // a coach's length and height, the paintings in the atlas (3 coaches, 1 head, 1 locomotive)
const LOCO = 18.6; // the locomotive's length
const PX = 2048, RH = 256;
const YELLOW = '#e8b012', BLUE = '#14235a', GLASS = '#10151c';

/** What the windows, the paint and the lamplight behind the glass look like: { paint, lamp, rough }. */
function atlas() {
  const make = () => {
    const c = document.createElement('canvas');
    c.width = PX;
    c.height = RH * ROWS;
    return [c, c.getContext('2d')];
  };
  const [cp, p] = make(), [cl, l] = make(), [cr, r] = make();
  l.fillStyle = '#000';
  l.fillRect(0, 0, PX, RH * ROWS);
  r.fillStyle = 'rgb(0,120,0)'; // (green: roughness)
  r.fillRect(0, 0, PX, RH * ROWS);
  const rng = mulberry32(4907);
  const X = (m) => (m / LEN) * PX;
  for (let row = 0; row < 4; row++) {
    const y0 = row * RH, head = row === 3;
    const Y = (m) => y0 + RH - (m / H) * RH;
    const box = (g, a, b, lo, hi, col) => {
      g.fillStyle = col;
      g.fillRect(X(a), Y(hi), X(b) - X(a), Y(lo) - Y(hi));
    };
    box(p, 0, LEN, 0, H, YELLOW);
    box(p, 0, LEN, 0, 0.62, '#2b2d31'); // the skirt
    box(p, 0, LEN, 4.02, H, '#74787d'); // the roof
    const end = head ? 20.2 : LEN - 0.3;
    const decks = [[1.02, 1.86], [2.86, 3.66]]; // the two rows of windows
    for (const [lo, hi] of decks) box(p, 0.3, end, lo - 0.16, hi + 0.16, BLUE);
    // doors at a quarter and three quarters: two leaves, a window in each
    const doors = [4.3, head ? 16.4 : 18.7];
    /** One lit pane: warm, brighter under the ceiling lamps, with what stands before it. */
    const pane = (a, b, lo, hi, k, seats) => {
      box(p, a, b, lo, hi, GLASS);
      box(r, a, b, lo, hi, 'rgb(0,18,0)');
      const g = l.createLinearGradient(0, Y(hi), 0, Y(lo));
      const c = (m) => `rgb(${Math.round(255 * k * m)},${Math.round(205 * k * m)},${Math.round(138 * k * m)})`;
      g.addColorStop(0, c(1));
      g.addColorStop(0.55, c(0.8));
      g.addColorStop(1, c(0.55));
      l.fillStyle = g;
      l.fillRect(X(a), Y(hi), X(b) - X(a), Y(lo) - Y(hi));
      if (!seats) return;
      const shade = `rgb(${Math.round(70 * k)},${Math.round(48 * k)},${Math.round(34 * k)})`;
      for (const at of [0.18, 0.74]) { // the seats' backs
        const x = a + (b - a) * at;
        box(l, x, x + 0.16, lo, lo + 0.42, shade);
      }
      if (rng() < 0.42) { // someone at the window
        const x = a + (b - a) * (0.36 + 0.24 * rng()), tall = 0.4 + 0.1 * rng();
        l.fillStyle = shade;
        l.beginPath();
        l.ellipse(X(x), Y(lo + tall), X(0.115), (0.135 / H) * RH, 0, 0, 2 * Math.PI);
        l.fill();
        l.beginPath(); // (one path would join head and shoulders with a sliver)
        l.ellipse(X(x), Y(lo + 0.02), X(0.25), ((tall - 0.12) / H) * RH, 0, Math.PI, 2 * Math.PI);
        l.fill();
      }
    };
    for (const d of doors) {
      box(p, d - 0.85, d + 0.85, 0.62, 2.86, '#1b2c6e');
      box(p, d - 0.02, d + 0.02, 0.62, 2.86, '#0a0f24');
      for (const sx of [-0.44, 0.44]) pane(d + sx - 0.24, d + sx + 0.24, 1.25, 2.35, 0.95, false);
    }
    decks.forEach(([lo, hi], deck) => {
      for (let x = 0.75; x + 1.5 < end; x += 1.86) {
        if (deck === 0 && doors.some((d) => x < d + 1 && x + 1.5 > d - 1)) continue;
        // (a compartment here and there has its lamps low)
        const k = rng() < 0.08 ? 0.3 : 0.86 + 0.14 * rng();
        pane(x, x + 1.5, lo, hi, k, true);
      }
    });
    if (head) {
      // the windscreen runs round the nose, the lamps' housing under it
      box(p, 22.0, LEN, 2.05, 3.5, GLASS);
      box(r, 22.0, LEN, 2.05, 3.5, 'rgb(0,18,0)');
      box(p, 21.0, 21.7, 2.2, 3.1, GLASS); // the driver's side window
      box(p, 23.2, LEN, 0.62, 1.05, BLUE);
    }
  }
  { // the locomotive: a cab at each end, louvres between; lit by nothing but its lamps
    const y0 = 4 * RH, Y = (m) => y0 + RH - (m / H) * RH, mid = LEN / 2;
    const box = (g, a, b, lo, hi, col) => {
      g.fillStyle = col;
      g.fillRect(X(mid + a), Y(hi), X(b - a), Y(lo) - Y(hi));
    };
    box(p, -mid, mid, 0, H, '#6b2424');
    box(l, -mid, mid, 0.8, 3.85, 'rgb(36,13,13)'); // (the same faint sheen as its wagons)
    box(p, -mid, mid, 0, 0.8, '#26282b');
    box(p, -mid, mid, 3.85, H, '#5c6064');
    box(p, -mid, mid, 0.8, 1.02, '#b9bcbd');
    for (let x = -5.2; x < 5; x += 1.75) for (let k = 0; k < 7; k++) box(p, x, x + 1.3, 2.5 + k * 0.16, 2.58 + k * 0.16, '#3a1515');
    for (const sg of [-1, 1]) {
      const at = (a, b) => (sg > 0 ? [a, b] : [-b, -a]);
      box(p, ...at(8.1, 10), 2.3, 3.3, GLASS); // the windscreen, round the front
      box(p, ...at(6.9, 7.6), 2.3, 3.2, GLASS);
      for (const g of [[8.1, 10, 3.3], [6.9, 7.6, 3.2]]) {
        box(r, ...at(g[0], g[1]), 2.3, g[2], 'rgb(0,18,0)');
        box(l, ...at(g[0], g[1]), 2.3, g[2], '#000');
      }
    }
  }
  const tex = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  return { paint: tex(cp, true), lamp: tex(cl, true), rough: tex(cr, false) };
}

// half a coach's cross-section: metres out from its middle, metres over the rail
const SECTION = [[1.18, 0.3], [1.4, 0.62], [1.42, 3.5], [1.3, 4.02], [0.85, 4.45], [0, 4.6]];

/** A body lofted through rings [{ z, w, top, low }] of that section; u follows z, v the height. */
function loft(rings, end, len = LEN, bogie = 8.6, gap = TRAIN.pitch - LEN) {
  const b = new GeoBuilder();
  const ring = (R) => {
    const pts = [];
    for (const sx of [1, -1]) {
      const half = SECTION.map(([x, y]) => [sx * x * R.w, R.low + ((y - 0.3) / 4.3) * (R.top - R.low), R.z]);
      pts.push(...(sx > 0 ? half : half.reverse().slice(1)));
    }
    return pts;
  };
  const uv = (q) => [(q[2] + LEN / 2) / LEN, q[1] / H];
  const L = rings.map(ring);
  for (let i = 1; i < L.length; i++) for (let j = 1; j < L[i].length; j++) {
    const [a, c, d, e] = [L[i - 1][j - 1], L[i][j - 1], L[i][j], L[i - 1][j]];
    b.quad(a, e, d, c, uv(a), uv(e), uv(d), uv(c));
  }
  const cap = (pts, front, nose) => {
    const o = [0, (pts[0][1] + pts[5][1]) / 2, pts[0][2]], dark = [0.5, 0.05];
    for (let j = 0; j < pts.length; j++) {
      const p = pts[j], q = pts[(j + 1) % pts.length];
      const t = nose ? [uv(o), uv(p), uv(q)] : [dark, dark, dark];
      if (front) b.tri(o, p, q, ...t);
      else b.tri(o, q, p, ...t);
    }
  };
  // (`end`: what has a windscreen: nothing, its front, or both)
  cap(L[0], false, end === 'both');
  cap(L[L.length - 1], true, !!end);
  // bogies, and the bellows to the next coach
  const boxAt = (w, h, d, y, z) => {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    const t = g.attributes.uv;
    for (let i = 0; i < t.count; i++) t.setXY(i, 0.5, 0.05);
    b.addGeo(g, mat(0, y, z, 0));
  };
  for (const z of [-bogie, bogie]) boxAt(2.3, 0.75, 3.4, 0.42, z);
  if (gap) boxAt(2.2, 3.4, gap + 0.1, 2.3, -len / 2 - gap / 2);
  const g = b.build();
  smoothAcross(g);
  return g;
}

/** Normals shared by the corners that meet at less than about 50 degrees. */
function smoothAcross(g) {
  const P = g.attributes.position, N = g.attributes.normal, by = new Map();
  const key = (i) => `${P.getX(i).toFixed(2)},${P.getY(i).toFixed(2)},${P.getZ(i).toFixed(2)}`;
  for (let i = 0; i < P.count; i++) {
    const k = key(i);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push([i, N.getX(i), N.getY(i), N.getZ(i)]);
  }
  for (const l of by.values()) for (const [i, x, y, z] of l) {
    let a = 0, b = 0, c = 0;
    for (const [, p, q, r] of l) if (x * p + y * q + z * r > 0.64) { a += p; b += q; c += r; }
    const d = Math.hypot(a, b, c) || 1;
    N.setXYZ(i, a / d, b / d, c / d);
  }
}

const plain = (z) => ({ z, w: 1, top: 4.6, low: 0.3 });
const coachGeometry = () => loft([plain(-LEN / 2), plain(LEN / 2)], null);
/** The end with the cab, its nose at +z. */
const headGeometry = () => loft([
  plain(-LEN / 2), plain(LEN / 2 - 3.4),
  { z: LEN / 2 - 2.3, w: 0.985, top: 4.42, low: 0.3 },
  { z: LEN / 2 - 1.4, w: 0.95, top: 3.95, low: 0.32 },
  { z: LEN / 2 - 0.65, w: 0.87, top: 3.2, low: 0.36 },
  { z: LEN / 2 - 0.2, w: 0.76, top: 2.45, low: 0.42 },
  { z: LEN / 2, w: 0.6, top: 1.95, low: 0.5 },
], 'front');
const locoGeometry = () => {
  const half = [
    { z: LOCO / 2 - 1.6, w: 1, top: 4.25, low: 0.3 },
    { z: LOCO / 2 - 0.8, w: 0.97, top: 4.05, low: 0.32 },
    { z: LOCO / 2 - 0.25, w: 0.93, top: 2.7, low: 0.36 },
    { z: LOCO / 2, w: 0.88, top: 2.1, low: 0.45 },
  ];
  return loft([...half.map((r) => ({ ...r, z: -r.z })).reverse(), ...half], 'both', LOCO, 5.2, 0);
};

/** A wagon's frame and wheels, in the dark grey that the load's colour hardly tints. */
function wagonFrame(b) {
  const DARK = [0.06, 0.06, 0.065];
  const box = (w, h, d, y, z) => b.addGeo(new THREE.BoxGeometry(w, h, d), mat(0, y, z, 0), DARK);
  box(2.5, 0.28, FREIGHT.pitch - 1.1, 1.02, 0);
  for (const z of [-WAGON_BOGIE, WAGON_BOGIE]) box(2.2, 0.8, 2.7, 0.44, z);
  for (const x of [-0.85, 0.85]) b.addGeo(new THREE.BoxGeometry(0.16, 0.16, 1.2), mat(x, 1.02, -FREIGHT.pitch / 2, 0), DARK);
}
const WAGON_BOGIE = 5;
/** A container, its sides in ribs. */
function boxWagonGeometry() {
  const b = new GeoBuilder(true), Z = [0, 0], W = 1.22, lo = 1.18, hi = 3.95, L = 6.85, n = 44;
  wagonFrame(b);
  for (let i = 0; i < n; i++) {
    const z0 = -L + (2 * L * i) / n, z1 = z0 + (2 * L) / n, c = i % 2 ? 1 : 0.72, C = [c, c, c];
    b.quad([W, lo, z1], [W, lo, z0], [W, hi, z0], [W, hi, z1], Z, Z, Z, Z, C);
    b.quad([-W, lo, z0], [-W, lo, z1], [-W, hi, z1], [-W, hi, z0], Z, Z, Z, Z, C);
  }
  b.quad([W, hi, L], [W, hi, -L], [-W, hi, -L], [-W, hi, L], Z, Z, Z, Z, [0.8, 0.8, 0.8]);
  b.quad([-W, lo, L], [W, lo, L], [W, hi, L], [-W, hi, L], Z, Z, Z, Z, [0.85, 0.85, 0.85]);
  b.quad([W, lo, -L], [-W, lo, -L], [-W, hi, -L], [W, hi, -L], Z, Z, Z, Z, [0.85, 0.85, 0.85]);
  return b.build();
}
function tankWagonGeometry() {
  const b = new GeoBuilder(true);
  wagonFrame(b);
  const lie = new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 2.62, 0);
  b.addGeo(new THREE.CylinderGeometry(1.42, 1.42, 12.6, 20, 1, true), lie, [1, 1, 1]);
  for (const sg of [-1, 1]) {
    const end = new THREE.SphereGeometry(1.42, 20, 5, 0, 2 * Math.PI, 0, Math.PI / 2);
    b.addGeo(end, new THREE.Matrix4().makeRotationX((sg * Math.PI) / 2).scale(new THREE.Vector3(1, 0.35, 1)).setPosition(0, 2.62, sg * 6.3), [0.9, 0.9, 0.9]);
  }
  b.addGeo(new THREE.CylinderGeometry(0.4, 0.4, 0.35, 12), mat(0, 4.1, 0, 0), [0.6, 0.6, 0.6]);
  b.addGeo(new THREE.BoxGeometry(0.5, 0.05, 11), mat(0, 4.12, 0, 0), [0.35, 0.35, 0.35]);
  return b.build();
}
const BOXES = [0x7a3327, 0x2d4a66, 0x55585c, 0x8a5a24, 0x34553f, 0x8d8a80, 0x5b2f3c].map((c) => new THREE.Color(c));
const TANKS = [0x8f9396, 0x6f7376, 0xa7a49a].map((c) => new THREE.Color(c));

/** What a train is made of, from its front: { mesh, at (m behind the nose), bogie, turn, col }. */
function makeUp(kind) {
  if (kind !== 'freight') {
    return Array.from({ length: TRAIN.coaches }, (_, i) => {
      const last = i === TRAIN.coaches - 1;
      return { mesh: i && !last ? 'coach' : 'head', at: TRAIN.pitch * (i + 0.5), bogie: 8.6, turn: last, half: LEN / 2 };
    });
  }
  const out = [{ mesh: 'loco', at: FREIGHT.loco / 2, bogie: 5.2, half: LOCO / 2 }];
  for (let i = 0; i < FREIGHT.wagons; i++) {
    const tank = hash01(i >> 2, 341) < 0.4; // (they come in groups)
    const all = tank ? TANKS : BOXES;
    out.push({ mesh: tank ? 'tank' : 'box', at: FREIGHT.loco + FREIGHT.pitch * (i + 0.5), bogie: WAGON_BOGIE, turn: i === FREIGHT.wagons - 1, half: FREIGHT.pitch / 2 - 0.4, col: all[Math.floor(hash01(i, 342) * all.length)] });
  }
  return out;
}
const MADE = { intercity: makeUp('intercity'), freight: makeUp('freight') };
const MOST = 4; // trains at once: two stretches, a track each way

// ---------------------------------------------------------------- the ballast
/** Across: both tracks and the shoulders (u, 10 m); along: 4.8 m of it (v), eight sleepers. */
function ballastTexture() {
  const W = 512, HH = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = HH;
  const g = c.getContext('2d');
  const rng = mulberry32(77);
  const img = g.createImageData(W, HH);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = rng(), v = 104 + (n - 0.5) * 84;
    img.data.set([v * 1.03, v * 0.97, v * 0.89, 255], i);
  }
  g.putImageData(img, 0, 0);
  const X = (m) => ((m + TOP) / (2 * TOP)) * W;
  for (const t of [-RAIL.half, RAIL.half]) {
    for (let k = 0; k < 8; k++) {
      const s = 150 + rng() * 16;
      g.fillStyle = `rgb(${s},${s - 3},${s - 10})`;
      g.fillRect(X(t - 1.27), k * 32 + 9, X(t + 1.27) - X(t - 1.27), 13);
    }
    // rust along the rails
    g.fillStyle = 'rgba(96,58,34,0.5)';
    for (const x of [-0.75, 0.75]) g.fillRect(X(t + x) - 9, 0, 18, HH);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// ----------------------------------------------------------------
export class RailView {
  constructor(scene, scenery, rails, traffic) {
    this.scene = scene;
    this.sc = scenery;
    this.rails = rails;
    this.traffic = traffic;
    this.parts = new Map(); // stretch id -> { st, group }
    this.mode = null;
    this.makeMaterials();
    this.makeTrain();
  }

  makeMaterials() {
    const A = atlas();
    this.M = {
      ballast: new THREE.MeshStandardMaterial({ map: ballastTexture(), roughness: 1 }),
      metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.5 }),
      wire: new THREE.LineBasicMaterial({ color: 0x1d2023, transparent: true, opacity: 0.6 }),
      coach: new THREE.MeshStandardMaterial({
        map: A.paint, emissiveMap: A.lamp, emissive: 0xffffff, emissiveIntensity: 0,
        roughnessMap: A.rough, roughness: 1, metalness: 0.1,
      }),
      wagon: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.15 }),
      // the windows' light on the ballast and the grass
      wash: new THREE.MeshBasicMaterial({
        map: radialTexture(), color: 0xffb868, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
      }),
    };
    // (black in the haze, or the added light would paint the fog on the ground)
    this.M.wash.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', `#ifdef USE_FOG
        gl_FragColor.rgb *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
        #endif`);
    };
    // at night a load shows faintly in its own colour, or a goods train beside you is just black on black
    this.sheen = { value: 0 };
    this.M.wagon.onBeforeCompile = (sh) => {
      sh.uniforms.uSheen = this.sheen;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSheen;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += (diffuseColor.rgb + 0.07 * min(1.0, 12.0 * diffuseColor.g)) * uSheen * (0.55 + 0.45 * dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));');
    };
    // each coach takes its own row of the atlas
    this.M.coach.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aRow;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          { vec2 q = vec2(uv.x, (uv.y + ${ROWS - 1}.0 - aRow) / ${ROWS}.0); vMapUv = q; vEmissiveMapUv = q; vRoughnessMapUv = q; }`);
    };
  }

  makeTrain() {
    const n = TRAIN.coaches;
    const inst = (geo, material, count) => {
      const m = new THREE.InstancedMesh(geo, material, count);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false; // (bounds are set by hand below)
      m.count = 0;
      this.scene.add(m);
      return m;
    };
    const row = (geo, rows) => geo.setAttribute('aRow', new THREE.InstancedBufferAttribute(new Float32Array(rows), 1));
    const coach = coachGeometry(), head = headGeometry(), loco = locoGeometry();
    row(coach, Array.from({ length: MOST * n }, (_, i) => (i * 2 + (i >> 2)) % 3));
    row(head, Array(MOST * 2).fill(3));
    row(loco, Array(MOST).fill(4));
    this.cars = {
      coach: inst(coach, this.M.coach, MOST * n),
      head: inst(head, this.M.coach, MOST * 2),
      loco: inst(loco, this.M.coach, MOST),
      box: inst(boxWagonGeometry(), this.M.wagon, MOST * FREIGHT.wagons),
      tank: inst(tankWagonGeometry(), this.M.wagon, MOST * FREIGHT.wagons),
    };
    for (const m of Object.values(this.cars)) m.castShadow = true;
    // (the colours' buffers exist before the first frame, or the shader is made without them)
    for (const m of [this.cars.box, this.cars.tank]) for (let i = 0; i < MOST * FREIGHT.wagons; i++) m.setColorAt(i, BOXES[0]);
    // beside a coach: from the bed's top down its shoulder and out over the grass, each side
    const w = new GeoBuilder(), L = 17;
    for (const sg of [1, -1]) {
      const P = [[1.6, 0.03], [TOP - RAIL.half * sg, 0.03], [TOP + 1.1 - RAIL.half * sg, 0.05 - RAIL.bed], [17, 0.05 - RAIL.bed]]; // (the ballast's toe is under the grass)
      for (let i = 1; i < P.length; i++) {
        const [a, ya] = P[i - 1], [b, yb] = P[i];
        const u = (x) => 0.5 + (0.5 * (x - 1.6)) / 15.4;
        // (+x of a coach is the track's left)
        groundQuad(w, [-sg * a, ya, -L], [-sg * b, yb, -L], [-sg * b, yb, L], [-sg * a, ya, L], [[u(a), 0], [u(b), 0], [u(b), 1], [u(a), 1]]);
      }
    }
    this.wash = inst(w.build(), this.M.wash, MOST * n);
    this.wash.renderOrder = 4;
  }

  /** Lamps and windows follow the hour and the rain. */
  setMode(mode, rain) {
    const key = `${mode}:${rain}`;
    if (key === this.mode) return;
    this.mode = key;
    const night = mode === 'night', dusk = mode === 'dusk';
    this.M.coach.emissiveIntensity = night ? 1.15 : dusk ? 1.25 : rain ? 0.75 : 0.05;
    this.M.wash.opacity = night ? 0.2 : dusk ? 0.07 : 0;
    this.wash.visible = night || dusk;
    this.sheen.value = night ? 0.1 : 0;
    this.lamp = night ? 1 : dusk ? 0.8 : 0.45;
  }

  /** One frame. `p`: { x, z, s, fx, fz, salt } of your car; the train's lamps go into `glow`. */
  update(p, glow, mode, rain) {
    this.setMode(mode, rain);
    const want = this.rails.near(p.s - SHOW, p.s + SHOW, p.salt);
    for (const [id, part] of this.parts) if (!want.includes(part.st)) this.drop(id, part);
    for (const st of want) if (!this.parts.has(st.id)) this.parts.set(st.id, this.build(st));
    this.placeTrains(p, glow);
  }

  drop(id, part) {
    this.parts.delete(id);
    this.sc.trees.remove(`rail:${id}`);
    this.scene.remove(part.group);
    part.group.traverse((o) => o.geometry && o.geometry.dispose());
  }

  // ---------------------------------------------------------------- a stretch
  build(st) {
    const group = new THREE.Group();
    const o = st.at(st.L / 2);
    const ox = o.x, oz = o.z;
    group.position.set(ox, 0, oz);
    const bed = new GeoBuilder(), metal = new GeoBuilder(true), ditch = new GeoBuilder();
    const wires = [];
    const a = -CUT, b = st.L + CUT, n = Math.round((b - a) / 10);
    const rows = [];
    for (let i = 0; i <= n; i++) rows.push({ u: a + ((b - a) * i) / n, p: st.at(a + ((b - a) * i) / n) });
    /** `off` metres towards the road, `y` over the bed's top. */
    const P = (r, off, y) => [r.p.x - Math.cos(r.p.h) * off - ox, r.p.y + y, r.p.z + Math.sin(r.p.h) * off - oz];
    const across = [[-TOP - 2.6, -1.5], [-TOP, 0], [TOP, 0], [TOP + 2.6, -1.5]];
    const U = (off) => (off + TOP) / (2 * TOP);
    const RUST = [0.2, 0.12, 0.08], SHINE = [0.62, 0.63, 0.65];
    const g2 = RAIL.gauge / 2;
    for (let i = 1; i < rows.length; i++) {
      const A = rows[i - 1], B = rows[i], v0 = A.u / 4.8, v1 = B.u / 4.8;
      for (let j = 1; j < across.length; j++) {
        const [l0, y0] = across[j - 1], [l1, y1] = across[j];
        // (the shoulders are ballast without sleepers: the strip at the texture's edge)
        const u0 = j === 1 ? 0.02 : j === 3 ? 0.98 : U(l0), u1 = j === 1 ? 0.08 : j === 3 ? 0.92 : U(l1);
        groundQuad(bed, P(A, l0, y0), P(A, l1, y1), P(B, l1, y1), P(B, l0, y0), [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
      }
      for (const t of [-RAIL.half, RAIL.half]) for (const r of [-g2, g2]) {
        const x = t + r, h = RAIL_TOP;
        const Z = [0, 0];
        metal.quad(P(A, x - 0.036, h), P(A, x + 0.036, h), P(B, x + 0.036, h), P(B, x - 0.036, h), Z, Z, Z, Z, SHINE);
        metal.quad(P(A, x + 0.036, h), P(A, x + 0.06, 0), P(B, x + 0.06, 0), P(B, x + 0.036, h), Z, Z, Z, Z, RUST);
        metal.quad(P(A, x - 0.06, 0), P(A, x - 0.036, h), P(B, x - 0.036, h), P(B, x - 0.06, 0), Z, Z, Z, Z, RUST);
      }
      // the ditch on the field side, as wide as the polder's own
      if (A.p.lat > -300) groundQuad(ditch, P(A, -TOP - 7.2, -0.585), P(A, -TOP - 5, -0.585), P(B, -TOP - 5, -0.585), P(B, -TOP - 7.2, -0.585));
    }
    // a mast on the outside of each track, its arm over it, and the wire
    const GREY = [0.3, 0.32, 0.32];
    const arm = TOP - 0.4 - RAIL.half;
    for (let u = 0; u <= st.L; u += RAIL.mastM) {
      const p = st.at(u);
      const box = (w, h, d, off, y) => metal.addGeo(new THREE.BoxGeometry(w, h, d), mat(p.x - Math.cos(p.h) * off - ox, p.y + y, p.z + Math.sin(p.h) * off - oz, p.h), GREY);
      for (const sg of [1, -1]) {
        box(0.2, 8.2, 0.2, sg * (TOP - 0.4), 3.4);
        box(arm + 0.5, 0.09, 0.09, sg * (TOP - 0.4 - arm / 2 - 0.1), WIRE + 1.25);
        box(0.05, 1.1, 0.05, sg * RAIL.half, WIRE + 0.7);
      }
      const q = st.at(Math.min(st.L, u + RAIL.mastM));
      for (const off of [-RAIL.half, RAIL.half]) wires.push(...P({ p }, off, WIRE + RAIL_TOP), ...P({ p: q }, off, WIRE + RAIL_TOP));
    }
    const add = (geo, m, cast, receive) => {
      const mesh = new THREE.Mesh(geo.build(), m);
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      group.add(mesh);
    };
    add(bed, this.M.ballast, false, true);
    add(metal, this.M.metal, true, true);
    if (!ditch.empty) add(ditch, this.sc.M.ditch, false, false);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
    group.add(new THREE.LineSegments(lg, this.M.wire));
    this.scene.add(group);
    this.sc.trees.set(`rail:${st.id}`, this.woods(st));
    return { st, group };
  }

  /** The two woods: dense, with an opening the width of the bed that closes behind the train. */
  woods(st) {
    const out = [];
    const rng = mulberry32((Math.round(st.s0) * 31 + 5) >>> 0);
    for (const far of [0, 1]) {
      for (let d = 2; d < RAIL.wood - 10; d += 6.5) {
        const wide = 62 * Math.min(1, 0.45 + d / 50);
        for (let l = -wide; l <= wide; l += 8.5) {
          const off = l + (rng() - 0.5) * 6, x = d + (rng() - 0.5) * 5;
          if (Math.abs(off) < (x < CUT + 12 ? TOP + 3.5 : -1)) continue;
          const p = st.at(far ? st.L + x : -x, off);
          const edge = d < 9 || Math.abs(l) > wide - 9;
          const kind = edge && rng() < 0.55 ? 'bush' : rng() < 0.12 ? 'poplar' : rng() < 0.5 ? 'oak' : 'ash';
          out.push({ x: p.x, z: p.z, y: FAR_Y - 0.03, kind, scale: (kind === 'bush' ? 1.5 : 1) + rng() * 0.45, rot: rng() * 6.28, shade: kind === 'bush' ? 0.75 : 1 });
        }
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- the train
  placeTrains(p, glow) {
    let w = 0, trains = 0;
    const q = {}, r = {}, n = { coach: 0, head: 0, loco: 0, box: 0, tank: 0 };
    this.shown = null;
    for (const { st, u, dir, kind } of this.traffic.seen()) {
      if (!this.parts.has(st.id) || trains++ >= MOST) continue;
      const off = dir * RAIL.half; // the right-hand track, as the train goes
      const made = MADE[kind], nose = (kind === 'freight' ? FREIGHT : TRAIN).len / 2;
      for (let i = 0; i < made.length; i++) {
        const car = made[i], mid = u + dir * (nose - car.at);
        if (mid < -CUT || mid > st.L + CUT) continue; // (in the wood)
        // it stands on its bogies: from one to the other
        st.at(mid - car.bogie, off, q);
        st.at(mid + car.bogie, off, r);
        const last = i === made.length - 1, first = i === 0;
        const yaw = Math.atan2(r.x - q.x, r.z - q.z) + ((dir > 0) === !!car.turn ? Math.PI : 0);
        const x = (q.x + r.x) / 2, y = (q.y + r.y) / 2 + RAIL_TOP, z = (q.z + r.z) / 2;
        const m = mat(x, y, z, yaw);
        const mesh = this.cars[car.mesh], at = n[car.mesh]++;
        mesh.setMatrixAt(at, m);
        if (car.col) mesh.setColorAt(at, car.col);
        // (the light's own +x is the track's left whichever way the train goes)
        if (kind !== 'freight' && y > RAIL.bed - 0.27 - 0.05) this.wash.setMatrixAt(w++, mat(x, y - RAIL_TOP, z, Math.atan2(r.x - q.x, r.z - q.z)));
        if (first || last) this.lamps(glow, p, x, y, z, yaw, first, car.half);
        if (first) this.shown = { x, z, u, dir, kind, id: st.id };
      }
    }
    for (const [m, k] of [...Object.entries(this.cars).map(([key, m]) => [m, n[key]]), [this.wash, w]]) {
      m.count = k;
      m.visible = k > 0 && (m !== this.wash || this.M.wash.opacity > 0);
      if (!k) continue;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  /** Two white lamps and one above in front, two red ones behind. */
  lamps(glow, p, x, y, z, yaw, front, half) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw); // out of the nose
    const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
    const face = (dx * fx + dz * fz) / Math.max(1, d); // seen from ahead of it
    if (face < 0.02) return;
    // the mirrors end at 650 m: behind you the lamps come up before that, not at once
    const behind = -(dx * p.fx + dz * p.fz) < 0;
    const k = this.lamp * Math.min(1, face * 5) * (behind ? Math.min(1, Math.max(0, (640 - d) / 50)) : 1);
    if (k <= 0) return;
    const at = (side, up, back, col, size) => glow.add(x + fx * (half - back) - fz * side, y + up, z + fz * (half - back) + fx * side, col[0] * k, col[1] * k, col[2] * k, size);
    if (front) {
      for (const side of [-0.72, 0.72]) at(side, 1.35, 0.05, [2.6, 2.4, 2], 1.5);
      at(0, 3.62, 0.8, [2, 1.85, 1.6], 1.1);
    } else for (const side of [-0.72, 0.72]) at(side, 1.35, 0.05, [2.4, 0.12, 0.06], 1);
  }
}
