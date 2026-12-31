// F-68 step 7: the far landmarks' shapes: a village with a church tower, a row of
// greenhouses, a pumping station by a dyke. Simple solids in the chunk's own buckets,
// seen from 400 m and more, with a few lights. Where they stand is landmarks.js's.
// And F-48's old places in the far land: the church between two terraces, the canal's gables.
import * as THREE from 'three';
import { mulberry32 } from './util.js';
import { FAR_Y } from './land.js';

const VIOLET = [0.5, 0.12, 0.85], YELLOW = [1, 0.6, 0.17];
const BRICK = [[0.34, 0.15, 0.1], [0.4, 0.2, 0.13], [0.3, 0.16, 0.12], [0.5, 0.47, 0.42]];
const ROOF = [[0.1, 0.1, 0.11], [0.34, 0.12, 0.06], [0.28, 0.11, 0.07]];

export function landmarkMaterials(M) {
  // (a lamp far out is smaller than a pixel: a point of a fixed size does not flicker)
  M.farLight = new THREE.PointsMaterial({ size: 2.4, sizeAttenuation: false, vertexColors: true });
  M.farLight.visible = false;
  const glass = { color: 0xc6d4d4, roughness: 0.3, metalness: 0.1, emissiveMap: paneTexture() };
  M.houseViolet = new THREE.MeshStandardMaterial({ ...glass, emissive: new THREE.Color(...VIOLET), emissiveIntensity: 0 });
  M.houseYellow = new THREE.MeshStandardMaterial({ ...glass, emissive: new THREE.Color(...YELLOW), emissiveIntensity: 0 });
  // the light over the greenhouses: added to the sky, so in the haze it goes out instead of turning grey
  const halo = (color) => {
    const m = new THREE.SpriteMaterial({ map: haloTexture(), color: new THREE.Color(...color), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', `#ifdef USE_FOG
        gl_FragColor.rgb *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
        #endif`);
    };
    m.visible = false;
    return m;
  };
  M.haloViolet = halo(VIOLET);
  M.haloYellow = halo(YELLOW);
}

/** The lamps seen through the glass: every bay its own brightness, dimmer towards the ground. */
function paneTexture() {
  const W = 64, H = 8, px = new Uint8Array(W * H * 4), rng = mulberry32(68);
  for (let i = 0; i < W; i++) {
    const bay = 0.25 + 0.75 * rng() * rng();
    for (let j = 0; j < H; j++) {
      const v = 255 * bay * (0.35 + (0.65 * j) / (H - 1));
      px.set([v, v, v, 255], (j * W + i) * 4);
    }
  }
  const t = new THREE.DataTexture(px, W, H, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

let haloTex = null;
/** A low dome of light, brightest at its foot. */
function haloTexture() {
  if (haloTex) return haloTex;
  const N = 64, px = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N * 2 - 1, y = (j + 0.5) / N; // (row 0 is the foot)
    const r = Math.min(1, Math.hypot(x, y));
    const v = Math.pow(1 - r, 2.2) * 255;
    px.set([v, v, v, 255], (j * N + i) * 4);
  }
  haloTex = new THREE.DataTexture(px, N, N, THREE.RGBAFormat);
  haloTex.magFilter = haloTex.minFilter = THREE.LinearFilter;
  haloTex.needsUpdate = true;
  return haloTex;
}

export function landmarkNight(M, mode) {
  const night = mode === 'night', dusk = mode === 'dusk';
  M.farLight.visible = night || dusk;
  M.farLight.color.setScalar(night ? 1 : 0.6);
  for (const m of [M.houseViolet, M.houseYellow]) m.emissiveIntensity = night ? 0.34 : dusk ? 0.2 : 0;
  for (const m of [M.haloViolet, M.haloYellow]) {
    m.visible = night;
    m.opacity = 0.065;
  }
}

/** Build landmark m (from landmarksNear) into the chunk whose buckets and group these are. */
export function buildLandmark(m, { road, ox, oz, bucket, mat, group, M }) {
  const rng = mulberry32(m.look);
  const p = road.sample(m.s, {});
  const cx = p.x + p.nx * m.lat - ox, cz = p.z + p.nz * m.lat - oz;
  const yaw = p.h + (rng() - 0.5) * 0.7;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  /** From the landmark's own frame (u across, v along) to the chunk's. */
  const at = (u, v) => [cx + u * c + v * s, cz - u * s + v * c];
  const b = bucket('building', true);
  const box = (u, v, w, h, d, col, { y = 0, turn = 0, to = b } = {}) => {
    const [x, z] = at(u, v);
    to.addGeo(new THREE.BoxGeometry(w, h, d), mat(x, FAR_Y + y + h / 2, z, yaw + turn), col);
  };
  /** A gable roof w wide and d long, its ridge along d. */
  const gable = (u, v, w, h, d, y, col, { turn = 0, to = b } = {}) => {
    const [x, z] = at(u, v);
    const W = w / 2, D = d / 2;
    const g = new THREE.BufferGeometry();
    const q = [[-W, 0, -D], [W, 0, -D], [0, h, -D], [-W, 0, D], [W, 0, D], [0, h, D]];
    const f = [0, 2, 1, 3, 4, 5, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 4];
    g.setAttribute('position', new THREE.Float32BufferAttribute(f.flatMap((i) => q[i]), 3));
    g.computeVertexNormals();
    to.addGeo(g, mat(x, FAR_Y + y, z, yaw + turn), col);
  };
  const lights = { p: [], c: [] };
  const light = (u, v, y, col, k = 1) => {
    const [x, z] = at(u, v);
    lights.p.push(x, FAR_Y + y, z);
    lights.c.push(col[0] * k, col[1] * k, col[2] * k);
  };
  const WARM = [1, 0.62, 0.3], LAMP = [1, 0.5, 0.16];
  const pick = (a) => a[Math.floor(rng() * a.length)];

  if (m.kind === 'village') {
    // the church in the middle: a nave, a square tower and its spire
    const H = 24 + rng() * 9, spire = 14 + rng() * 10, stone = [0.33, 0.19, 0.14];
    box(0, 0, 13, 9, 30, stone);
    gable(0, 0, 14, 9, 30.6, 9, ROOF[0]);
    box(0, 18.5, 8, H, 8, stone);
    const [tx, tz] = at(0, 18.5);
    b.addGeo(new THREE.ConeGeometry(5.9, spire, 4).rotateY(Math.PI / 4), mat(tx, FAR_Y + H + spire / 2, tz, yaw), ROOF[0]);
    // houses along two streets, closest round the church
    for (const street of [-1, 1]) for (let v = -135; v <= 135; v += 13 + rng() * 6) {
      if (rng() < 0.12 + Math.abs(v) / 400) continue;
      const u = street * (24 + rng() * 9), turn = (rng() < 0.65 ? 0 : Math.PI / 2) + (rng() - 0.5) * 0.25;
      const w = 7.5 + rng() * 2, d = 9 + rng() * 6, h = 3 + rng() * 2.6;
      box(u, v, w, h, d, pick(BRICK), { turn });
      gable(u, v, w + 0.7, 3.4 + rng() * 1.6, d + 0.5, h, pick(ROOF), { turn });
      if (rng() < 0.55) light(u + (rng() < 0.6 ? 1 : -1) * 8, v, 2.4, WARM, 0.5 + rng() * 0.7);
    }
    for (let v = -110; v <= 110; v += 44) light(0, v + rng() * 8, 9, LAMP, 1.4); // (above the roofs, or you would not see one)
    return finish([]);
  }

  // F-48: what stayed old. `facing`: the way to the road, along u (which points to the left)
  const facing = m.sg;
  const GREEN = [[0.1, 0.17, 0.05], [0.15, 0.22, 0.07], [0.08, 0.14, 0.045]];
  const bush = (u, v, y, rx, ry) => {
    const [x, z] = at(u, v);
    b.addGeo(new THREE.IcosahedronGeometry(1, 0), new THREE.Matrix4().makeScale(rx, ry, rx).setPosition(x, FAR_Y + y, z), pick(GREEN));
  };
  /** Homes in terraces, `floors` high and `wide` along the road, stepping back from it and in at both ends. */
  const terrace = (u, v, wide, floors) => {
    const FL = 3.3, SET = 3.4, deep = floors * SET + 14, glass = bucket('hillPlain', true);
    for (let f = 0; f < floors; f++) {
      const w = wide - f * 4.6 - rng() * 3, d = deep - f * SET, k = 0.86 + rng() * 0.2, front = u + facing * (deep / 2 - f * SET);
      box(front - (facing * d) / 2, v, d, FL, w, [0.5 * k, 0.46 * k, 0.38 * k], { y: f * FL });
      box(front + facing * 0.05, v, 0.3, 2.4, w - 2, [0.07, 0.095, 0.11], { y: f * FL + 0.45, to: glass });
      for (let q = -w / 2 + 3; q < w / 2; q += 7.5) box(front + facing * 0.15, v + q, 0.5, FL, 0.45, [0.6 * k, 0.56 * k, 0.5 * k], { y: f * FL });
      for (let q = -w / 2 + 1; q < w / 2 - 1; q += 2.6 + rng() * 4) bush(front - facing * 0.4, v + q, (f + 1) * FL + 0.2, 1.3 + rng(), 0.8 + rng() * 0.9);
      for (const e of [-1, 1]) for (let q = 2; q < d - 4; q += 5 + rng() * 6) if (rng() < 0.7) bush(front - facing * q, v + e * (w / 2 - 0.3), (f + 1) * FL + 0.2, 1.5 + rng(), 0.9 + rng()); // (and round the ends)
    }
  };

  if (m.kind === 'terraces') { // F-89 E.3: a group of them in the meadows, seen from the guideway
    terrace(0, -92, 86, 7);
    terrace(facing * 34, 4, 96, 10);
    terrace(facing * 8, 104, 78, 6);
    for (let v = -140; v <= 146; v += 9 + rng() * 9) bush(facing * (72 + rng() * 26), v, 2.6, 2.4 + rng() * 1.8, 2.6 + rng() * 2);
    return finish([]);
  }

  if (m.kind === 'church') {
    // the old village church, its tower taller than what was built round it
    const stone = [0.36, 0.2, 0.14], pale = [0.62, 0.57, 0.48], H = 37, LEAD = [0.13, 0.15, 0.16];
    box(0, 0, 15, 11, 34, stone);
    gable(0, 0, 16, 10, 34.6, 11, ROOF[0]);
    for (const e of [-1, 1]) for (let v = -13; v <= 13; v += 6.5) box(e * 7.6, v, 0.3, 6, 1.7, [0.08, 0.09, 0.11], { y: 2.6 });
    box(0, 22, 10, H, 10, stone);
    for (const y of [13, 25, H - 0.6]) box(0, 22, 10.8, 0.8, 10.8, pale, { y });
    for (const [u, v, w, d] of [[5.05, 22, 0.2, 2.6], [-5.05, 22, 0.2, 2.6], [0, 27.05, 2.6, 0.2], [0, 16.95, 2.6, 0.2]]) {
      box(u, v, w, 7, d, [0.05, 0.05, 0.06], { y: 27 }); // the bells' louvres, and a clock over them
      box(u * 1.01, v + (v - 22) * 0.01, w, 2.8, d * 1.08, [0.85, 0.72, 0.3], { y: 34.1 - 0.35 });
    }
    // an open lantern and a slim spire, as on half the towers here
    const [tx, tz] = at(0, 22), up = (geo, y, c) => b.addGeo(geo, mat(tx, FAR_Y + y, tz, yaw), c);
    up(new THREE.CylinderGeometry(3, 6.6, 5, 8), H + 2.5, LEAD);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      box(Math.sin(a) * 2.4, 22 + Math.cos(a) * 2.4, 0.5, 5, 0.5, pale, { y: H + 5 });
    }
    up(new THREE.CylinderGeometry(1.5, 3.2, 2.2, 8), H + 11, LEAD);
    up(new THREE.ConeGeometry(1.5, 13, 8), H + 18.5, LEAD);
    up(new THREE.SphereGeometry(0.7, 8, 6), H + 25.4, [0.85, 0.65, 0.2]);
    // a few houses and their trees at its foot, and the two terraces that left it standing
    for (let v = -34; v <= 40; v += 11 + rng() * 3) {
      const h = 3.4 + rng() * 2, w = 8 + rng() * 2;
      box(facing * 22, v, w, h, 9, pick(BRICK));
      gable(facing * 22, v, w + 0.7, 4.4, 9.5, h, pick(ROOF));
      bush(facing * 31, v + 5, 3.5, 3 + rng() * 1.5, 4 + rng() * 2);
    }
    terrace(-facing * 6, -98, 98, 10);
    terrace(-facing * 2, 104, 92, 8);
    return finish([]);
  }

  if (m.kind === 'gables') {
    // a canal's houses, each its own width, colour and gable, shoulder to shoulder over the water
    const HOUSE = [[0.36, 0.14, 0.09], [0.26, 0.11, 0.08], [0.45, 0.22, 0.13], [0.2, 0.17, 0.15], [0.66, 0.6, 0.48], [0.5, 0.17, 0.1], [0.16, 0.2, 0.17]];
    const TRIM = [0.82, 0.79, 0.7], PANE = [0.07, 0.08, 0.1];
    let v = -88, last = null;
    while (v < 84) {
      const w = 6.4 + rng() * 2.6, h = 13.5 + rng() * 5.5, mid = v + w / 2, face = facing * 7;
      let col = pick(HOUSE);
      if (col === last) col = HOUSE[(HOUSE.indexOf(col) + 1) % HOUSE.length];
      last = col;
      box(0, mid, 14, h, w - 0.06, col);
      const steep = w * 0.62;
      gable(-facing * 0.4, mid, w - 0.2, steep, 13.2, h, pick(ROOF), { turn: Math.PI / 2 });
      // the gable stands before its roof
      const front = (y, ww, hh, c = col) => box(face - facing * 0.3, mid, 0.7, hh, ww, c, { y: h + y });
      const kind = rng();
      if (kind < 0.36) { // steps
        const n = 4, sh = (steep + 1.2) / n;
        for (let i = 0; i < n; i++) {
          front(i * sh, w * (1 - i / (n + 0.4)), sh);
          front((i + 1) * sh - 0.12, w * (1 - i / (n + 0.4)) + 0.15, 0.3, TRIM);
        }
      } else if (kind < 0.72) { // a neck with its shoulders and a little pediment
        front(0, w * 0.96, 0.9);
        front(0.9, w * 0.68, 1.1, TRIM);
        front(0.9, w * 0.5, steep + 0.4);
        gable(face - facing * 0.3, mid, w * 0.58, 1.3, 0.8, h + steep + 1.3, TRIM, { turn: Math.PI / 2 });
      } else { // a straight cornice
        front(0, w * 0.98, 1.6);
        front(1.5, w + 0.2, 0.6, TRIM);
      }
      // its windows, tall below and smaller above, and the hoist beam
      const rows = Math.floor((h - 1) / 3.3), cols = w > 7.6 ? 3 : 2;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const q = mid + ((c + 0.5) / cols - 0.5) * (w - 0.9), hh = 2.3 - r * 0.2;
        box(face + facing * 0.03, q, 0.12, hh + 0.35, 1.5, TRIM, { y: 0.9 + r * 3.3 });
        box(face + facing * 0.08, q, 0.12, hh, 1.15, PANE, { y: 1.05 + r * 3.3 });
      }
      box(face + facing * 0.6, mid, 1.4, 0.25, 0.25, [0.12, 0.1, 0.08], { y: h + steep * 0.55 });
      v += w;
    }
    // the quay, the canal and a hump bridge, elms along it and boats at the wall
    const quay = [0.42, 0.33, 0.28], from = facing * 7;
    box(from + facing * 4, 0, 8, 1.1, 196, quay);
    box(from + facing * 29, 0, 3, 1.1, 196, quay);
    const [wx, wz] = at(from + facing * 17.8, 0);
    bucket('water').addGeo(new THREE.BoxGeometry(19.6, 0.5, 196), mat(wx, FAR_Y + 0.3, wz, yaw), null);
    for (let i = 0; i < 9; i++) {
      const t = (i + 0.5) / 9 - 0.5, y = 2.9 * (1 - 4 * t * t);
      box(from + facing * (17.8 + t * 22), 30, 22 / 9 + 0.05, 1, 6.5, [0.4, 0.2, 0.14], { y: y + 0.5 });
      for (const e of [-3.2, 3.2]) box(from + facing * (17.8 + t * 22), 30 + e, 22 / 9 + 0.05, 1, 0.3, TRIM, { y: y + 1.5 });
    }
    for (let q = -90; q <= 90; q += 15 + rng() * 5) {
      if (Math.abs(q - 30) < 8) continue;
      box(from + facing * 6.6, q, 0.5, 5, 0.5, [0.2, 0.16, 0.12], { y: 1 });
      bush(from + facing * 6.6, q, 7.6, 2.3 + rng(), 3 + rng());
    }
    for (const q of [-70, -44, -12, 58]) {
      box(from + facing * 10.6, q, 3.2, 1.2, 15, pick([[0.08, 0.1, 0.12], [0.3, 0.07, 0.05], [0.08, 0.2, 0.14]]), { y: 0.5 });
      box(from + facing * 10.6, q - 1, 2.4, 1.3, 8, [0.75, 0.7, 0.58], { y: 1.7 });
    }
    // newer homes begin where the old ones stop
    terrace(-facing * 8, -132, 66, 5);
    terrace(-facing * 8, 130, 66, 6);
    return finish([]);
  }

  if (m.kind === 'greenhouses') {
    const violet = rng() < 0.5, name = violet ? 'houseViolet' : 'houseYellow';
    const to = bucket(name);
    const n = 3 + Math.floor(rng() * 3), L = 74, D = 60 + rng() * 40;
    for (let i = 0; i < n; i++) {
      const v = (i - (n - 1) / 2) * (L + 9);
      box(0, v, D, 5, L, null, { to });
      for (let k = 0; k < 8; k++) gable(0, v - L / 2 + (k + 0.5) * (L / 8), L / 8, 1.5, D, 5, null, { to, turn: Math.PI / 2 });
    }
    // the boiler house, its chimney and the water tank
    const e = (n / 2) * (L + 9) + 12;
    box(-D / 2 + 10, e, 14, 7, 12, [0.5, 0.52, 0.52]);
    box(-D / 2 + 4, e, 1.2, 17, 1.2, [0.55, 0.56, 0.56]);
    const [wx, wz] = at(D / 2 - 10, e + 2);
    b.addGeo(new THREE.CylinderGeometry(8, 8, 5, 18), mat(wx, FAR_Y + 2.5, wz, 0), [0.42, 0.46, 0.44]);
    light(-D / 2 + 10, e - 7, 6, [0.85, 0.92, 1], 0.8);
    const halo = new THREE.Sprite(M[violet ? 'haloViolet' : 'haloYellow']);
    halo.center.set(0.5, 0);
    halo.position.set(cx, FAR_Y, cz);
    halo.scale.set(n * L * 1.9, 75, 1);
    halo.renderOrder = 3;
    return finish([halo]);
  }

  // a pumping station: a tall brick engine house and its chimney, at a dyke with water behind it
  const brick = pick(BRICK.slice(0, 3)), half = 230;
  box(0, 0, 11, 9, 20, brick, { y: 1 });
  gable(0, 0, 12, 5, 20.6, 10, ROOF[0]);
  box(1, 15, 8, 5.5, 10, brick, { y: 1 });
  gable(1, 15, 8.8, 3, 10.4, 6.5, ROOF[1]);
  const [hx, hz] = at(3.5, -14);
  b.addGeo(new THREE.CylinderGeometry(0.9, 1.5, 27, 10), mat(hx, FAR_Y + 13.5, hz, 0), brick);
  light(-6.5, 3, 5, WARM, 0.8);
  light(-6.5, 16, 4, LAMP, 0.7);
  const dyke = bucket('land', true), G = [0.86, 0.94, 0.78];
  const row = (v, k) => [[8, 0], [19, 3.4 * k], [23, 3.4 * k], [34, 0]].map(([u, y]) => {
    const [x, z] = at(u, v);
    return [x, FAR_Y - 0.05 + y, z];
  });
  const uv = (q) => [(q[0] + ox) / 7, -(q[2] + oz) / 7];
  const V = [-half, -half + 40, half - 40, half], K = [0, 1, 1, 0];
  for (let i = 0; i < 3; i++) {
    const A = row(V[i], K[i]), B = row(V[i + 1], K[i + 1]);
    for (let j = 0; j < 3; j++) dyke.quad(A[j], B[j], B[j + 1], A[j + 1], uv(A[j]), uv(B[j]), uv(B[j + 1]), uv(A[j + 1]), G);
  }
  return finish([]);

  function finish(more) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(lights.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(lights.c, 3));
    group.add(new THREE.Points(g, M.farLight), ...more);
  }
}
