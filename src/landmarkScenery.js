// F-68 step 7: the far landmarks' shapes: a village with a church tower, a row of
// greenhouses, a pumping station by a dyke. Simple solids in the chunk's own buckets,
// seen from 400 m and more, with a few lights. Where they stand is landmarks.js's.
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
