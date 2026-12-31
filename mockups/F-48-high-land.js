// F-48, a sketch and not the game: ride the three roads of F-48-high-land-plan.js, in the far land's own light.
// npm run dev, then /mockups/F-48-high-land.html (?ride=guideway&light=dusk). Drag to look round, wheel for your speed.
import '../src/cloudShade.js';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { Environment } from '../src/environment.js';
import { TreeField } from '../src/trees.js';
import { makeSoloCar } from '../src/carBody.js';
import { grassTexture } from '../src/textures.js';
import { mulberry32, hash01, clamp } from '../src/util.js';
import { LAYER_TRAFFIC } from '../src/vehicleInstances.js';
import { SIZE, SHOWN, makeWorld, grades } from './F-48-high-land-plan.js';

CONFIG.seed = SHOWN.seed;
const Q = new URLSearchParams(location.search), $ = (s) => document.querySelector(s);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1, 0.3, 16000);
camera.layers.enableAll();
const env = new Environment(scene, renderer);
const W = makeWorld(SHOWN.seed, SHOWN.ends);
for (const r of W.roads) r.grade = grades(r);

// ---- the land: 10 m cells in the middle, 80 m to the horizon
const grass = grassTexture();
grass.wrapS = grass.wrapT = THREE.RepeatWrapping;
grass.anisotropy = 8;
const land = new THREE.MeshStandardMaterial({ roughness: 1, map: grass });
land.onBeforeCompile = (sh) => {
  sh.vertexShader = 'varying vec3 vAt; varying vec3 vUp;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vAt = position; vUp = normal; vMapUv = position.xz / 7.;');
  sh.fragmentShader = `varying vec3 vAt; varying vec3 vUp;
float hh(vec2 p) { return fract(sin(dot(mod(p, 512.), vec2(12.9898, 78.233))) * 43758.5453); }
` + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
    float far = smoothstep(60., 500., length(vViewPosition)), lum = mix(dot(diffuseColor.rgb, vec3(.3, .6, .1)) * 5.2, 1., far);
    float steep = 1. - vUp.y;
    vec2 at = vAt.xz, w = at + 22. * vec2(sin(at.y / 143.), sin(at.x / 171.));
    float row = floor(w.y / 150.);
    vec2 p = vec2(w.x + 230. * hh(vec2(row, 7.)), w.y) / vec2(230., 150.), g = (fract(p) - .5) * vec2(230., 150.);
    float px = max(.5, length(fwidth(at)) * .7), k = hh(floor(p) + 3.);
    vec2 edge = vec2(115., 75.) - abs(g);
    float hedge = 1. - smoothstep(2.4, 2.4 + px, min(edge.x, edge.y));
    hedge *= min(1., 5. / px) * step(.25, hh(floor(p) + (edge.x < edge.y ? sign(g.x) * .5 : 0.)));
    vec3 meadow = vec3(.115, .235, .062) * (.82 + .4 * k), crop = mix(vec3(.33, .31, .10), vec3(.17, .27, .07), step(.5, hh(floor(p) + 9.)));
    vec3 c = mix(meadow, crop, step(.80, k) * (1. - smoothstep(.006, .016, steep)));
    c = mix(c, vec3(.03, .075, .025), hedge * .8);
    c *= 1. + .12 * smoothstep(90., 170., vAt.y);
    diffuseColor.rgb = c * lum;`);
};
function ground(size, cell, h, y0, hole = 0) {
  const n = Math.round(size / cell), pos = new Float32Array((n + 1) ** 2 * 3), idx = [];
  for (let j = 0, q = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = i * cell - size / 2, z = j * cell - size / 2; pos[q++] = x; pos[q++] = h(x, z) + y0; pos[q++] = z; }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (Math.max(Math.abs((i + 0.5) * cell - size / 2), Math.abs((j + 0.5) * cell - size / 2)) < hole) continue;
    const a = i + j * (n + 1), b = a + 1, c = a + n + 1;
    idx.push(a, c, b, b, c, c + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((n + 1) ** 2 * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, land);
  m.receiveShadow = true;
  scene.add(m);
}
ground(SIZE, 10, W.cut, 0);
ground(24000, 80, W.land, -3, SIZE / 2 - 80);

// ---- the roads
// (a smooth curve through the 10 m points)
const bend = (r, i, f, k) => { const p = (q) => { const e = clamp(i + q, 0, r.pts.length - 1); return k < 2 ? r.pts[e][k] : r.y[e]; }, a = p(-1), b = p(0), c = p(1), d = p(2); return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); };
const frame = (r, i) => { const a = r.pts[Math.max(0, i - 1)], b = r.pts[Math.min(r.pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return { tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l }; };
/** A strip along the road between two sideways places (and heights over the deck), for the pieces `on` says yes to. */
function strip(r, from, to, color, { on = () => true, rough = 0.85, dash = 0, cast = false } = {}) {
  const pos = [], idx = [], step = dash ? 0.3 : r.name === 'n-road' ? 0.25 : 0.5;
  const point = (s, [lat, up]) => { const i = Math.min(r.pts.length - 2, Math.floor(s)), f = s - i, A = frame(r, i), B = frame(r, i + 1), tx = A.tx + (B.tx - A.tx) * f, tz = A.tz + (B.tz - A.tz) * f; pos.push(bend(r, i, f, 0) - tz * lat, bend(r, i, f, 2) + up, bend(r, i, f, 1) + tx * lat); };
  for (let s = 0; s < r.pts.length - 2; s += dash || step) {
    if (!on(Math.floor(s))) continue;
    const q = pos.length / 3;
    for (const e of [s, s + step]) { point(e, from); point(e, to); }
    idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: rough, side: THREE.DoubleSide }));
  m.receiveShadow = true;
  m.castShadow = cast;
  scene.add(m);
}
const [M, D, L] = W.roads, RED = 0x8d2a2c, PALE = 0xb98583, STONE = 0xa9a596, open = (r) => (i) => r.kind[i] !== 'tunnel';
const deck = (r, half, thick) => { // the sides and underside of what stands on pillars
  const on = (i) => r.kind[i] === 'bridge' || r.kind[i + 1] === 'bridge';
  for (const s of [1, -1]) strip(r, [s * half, 0.02], [s * half, -thick], STONE, { on, cast: true });
  strip(r, [-half, -thick], [half, -thick], STONE, { on, cast: true });
  const at = [];
  r.pts.forEach((p, i) => { if (i % 6 === 0 && r.kind[i] === 'bridge' && r.y[i] - W.cut(...r.pts[i]) > thick) at.push(i); });
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: STONE, roughness: 0.9 }), at.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  at.forEach((i, k) => { const f = frame(r, i), y0 = W.cut(...r.pts[i]) - 2, y1 = r.y[i] - thick; q.setFromAxisAngle(up, Math.atan2(f.tx, f.tz)); im.setMatrixAt(k, m.compose(new THREE.Vector3(r.pts[i][0], (y0 + y1) / 2, r.pts[i][1]), q, new THREE.Vector3(half * 0.8, Math.max(0.1, y1 - y0), 1.6))); });
  im.castShadow = im.receiveShadow = true;
  im.frustumCulled = false;
  scene.add(im);
};
// the N-road: red lanes with a pale line each, as it is now in the far land
strip(L, [-5, 0], [5, 0], STONE);
for (const s of [1, -1]) {
  strip(L, [s * 0.35, 0.04], [s * 4.3, 0.04], RED);
  strip(L, [s * 2.05, 0.07], [s * 2.55, 0.07], PALE);
}
deck(L, 5, 1.2);
// the guideway: one lane between low walls
strip(D, [-1.75, 0.02], [1.75, 0.02], RED);
strip(D, [-0.2, 0.05], [0.2, 0.05], PALE);
for (const s of [1, -1]) {
  strip(D, [s * 1.75, 0.02], [s * 2.1, 0.75], STONE, { cast: true });
  strip(D, [s * 2.1, 0.75], [s * 2.6, 0.75], STONE);
  strip(D, [s * 2.6, 0.75], [s * 2.6, -1.4], STONE, { cast: true });
}
deck(D, 2.6, 1.4);
// the motorway: two sides of three lanes, red between them
strip(M, [-16.5, 0], [16.5, 0], 0x2f3338);
strip(M, [-2.2, 0.05], [2.2, 0.05], RED);
for (const s of [1, -1]) {
  for (const l of [3.1, 13.7]) strip(M, [s * l, 0.05], [s * (l + 0.2), 0.05], 0xe8e8e4);
  for (const l of [6.65, 10.15]) strip(M, [s * l, 0.05], [s * (l + 0.18), 0.05], 0xe8e8e4, { dash: 1.2 });
  strip(M, [s * 16.4, 0], [s * 16.4, 0.8], 0x9aa4a8, { on: open(M) });
}
deck(M, 16.5, 1.8);
// tunnels: a grey tube, lit from itself, with a face of stone where the hill begins
for (const [r, half, high] of [[M, 17.5, 7.5], [D, 4.2, 5.5]]) {
  const on = (i) => r.kind[i] === 'tunnel' && r.kind[i + 1] === 'tunnel', N = 10, arc = Array.from({ length: N + 1 }, (_, k) => [-half * Math.cos((k / N) * Math.PI), Math.max(-0.2, high * Math.sin((k / N) * Math.PI) ** 0.6)]);
  for (let k = 0; k < N; k++) strip(r, arc[k], arc[k + 1], 0xb9b5a6, { on });
  r.kind.forEach((q, i) => {
    const in1 = q === 'tunnel' && r.kind[i - 1] !== 'tunnel', out = q !== 'tunnel' && r.kind[i - 1] === 'tunnel';
    if (!i || !(in1 || out)) return;
    const s = new THREE.Shape([[-half * 1.7, -3], [half * 1.7, -3], [half * 1.35, high * 2], [-half * 1.35, high * 2]].map(([a, b]) => new THREE.Vector2(a, b)));
    s.holes.push(new THREE.Path(arc.map(([a, b]) => new THREE.Vector2(a, b))));
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 14, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: STONE, roughness: 0.95 })), k = out ? i - 1 : i, f = frame(r, k);
    m.position.set(r.pts[k][0] - (in1 ? f.tx * 12 : 2 * f.tx), r.y[k], r.pts[k][1] - (in1 ? f.tz * 12 : 2 * f.tz));
    m.rotation.y = Math.atan2(f.tx, f.tz);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  });
}

// ---- woods where it is steep, trees beside the N-road
const trees = new TreeField(scene, renderer), plants = [], rng = mulberry32(5);
const S = 30, SN = SIZE / S + 3, steepAt = new Float32Array(SN * SN); // (worked out once: it is asked half a million times)
for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) { const x = i * S - SIZE / 2, z = j * S - SIZE / 2, h = W.land(x, z); steepAt[i + j * SN] = Math.hypot(W.land(x + 12, z) - h, W.land(x, z + 12) - h) / 12; }
const slope = (x, z) => steepAt[clamp(Math.round((x + SIZE / 2) / S), 0, SN - 1) + SN * clamp(Math.round((z + SIZE / 2) / S), 0, SN - 1)];
const taken = new Set();
for (const r of W.roads) for (const [x, z] of r.pts) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (Math.hypot(i, j) * 15 < r.half + 14) taken.add(`${Math.round(x / 15) + i}:${Math.round(z / 15) + j}`);
for (let z = -SIZE / 2 + 20; z < SIZE / 2; z += 13) for (let x = -SIZE / 2 + 20; x < SIZE / 2; x += 13) {
  const a = Math.floor(x / 330), b = Math.floor(z / 330), wood = hash01(a + 97 * b, 4);
  if (wood > 0.68) continue;
  const px = x + rng() * 9, pz = z + rng() * 9, g = slope(px, pz);
  if (g < 0.12 + wood * 0.14 || taken.has(`${Math.round(px / 15)}:${Math.round(pz / 15)}`)) continue;
  plants.push({ x: px, y: W.cut(px, pz) - 0.2, z: pz, kind: rng() < 0.6 ? 'oak' : 'ash', scale: 0.75 + rng() * 0.5, rot: rng() * 6.28, shade: 0.8 + rng() * 0.15 });
}
L.pts.forEach(([x, z], i) => {
  if (i % 3 || hash01(Math.floor(i / 40), 8) > 0.5 || L.kind[i] !== 'road') return;
  const f = frame(L, i), s = hash01(Math.floor(i / 40), 9) > 0.5 ? 1 : -1, px = x - f.tz * 10 * s, pz = z + f.tx * 10 * s;
  if (!W.beside(px, pz, 3)) plants.push({ x: px, y: W.cut(px, pz) - 0.1, z: pz, kind: 'ash', scale: 0.8, rot: rng() * 6, shade: 1 });
});
for (let i = 0; i < 9000; i++) { // (single trees and clumps along the fields)
  const x = (rng() - 0.5) * SIZE * 0.98, z = (rng() - 0.5) * SIZE * 0.98;
  if (W.beside(x, z, 14) || hash01(Math.floor(x / 210) + 131 * Math.floor(z / 210), 12) > 0.5) continue;
  plants.push({ x, y: W.cut(x, z) - 0.2, z, kind: rng() < 0.4 ? 'bush' : rng() < 0.5 ? 'oak' : 'ash', scale: 0.7 + rng() * 0.5, rot: rng() * 6.28, shade: 0.9 });
}
// villages in the valleys and farms on the slopes, for the scale of it
const homes = [];
for (let i = 0; i < 90; i++) {
  const x0 = (rng() - 0.5) * SIZE * 0.95, z0 = (rng() - 0.5) * SIZE * 0.95, low = W.land(x0, z0) < 22;
  for (let k = 0; k < (low ? 26 : 2); k++) {
    const x = x0 + (rng() - 0.5) * (low ? 260 : 40), z = z0 + (rng() - 0.5) * (low ? 200 : 40);
    if (!W.beside(x, z, 22) && slope(x, z) < 0.14) homes.push({ x, z, y: W.cut(x, z), w: 7 + rng() * 4, l: 10 + rng() * 8, h: 3 + rng() * 2, a: Math.floor(rng() * 4) * 0.785 });
  }
}
const roof = new THREE.CylinderGeometry(0.0001, 0.7071, 1, 4).rotateY(Math.PI / 4), wall = new THREE.BoxGeometry(1, 1, 1);
for (const [geo, colors, up] of [[wall, [0xe9e2d2, 0xb5714f, 0xd9cdb4], (q) => [q.y + q.h / 2 - 1, q.h + 2]], [roof, [0x9a4a34, 0x4a4b50, 0x8a4030], (q) => [q.y + q.h + 1.7, 3.4]]]) {
  const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), homes.length), m = new THREE.Matrix4(), r = new THREE.Quaternion(), v = new THREE.Vector3(0, 1, 0);
  homes.forEach((q, i) => { const [y, h] = up(q); im.setMatrixAt(i, m.compose(new THREE.Vector3(q.x, y, q.z), r.setFromAxisAngle(v, q.a), new THREE.Vector3(q.w, h, q.l))); im.setColorAt(i, new THREE.Color(colors[i % 3])); });
  im.castShadow = im.receiveShadow = true;
  im.frustumCulled = false;
  scene.add(im);
}
trees.set('all', plants);

// ---- cars
const cars = [], paint = [0x23344d, 0xb8c4c8, 0x9c3a2e, 0x2f5d50, 0xd8d2c0];
const put = (r, i0, lat, dir, v) => {
  const c = makeSoloCar('far:estate', false, 'std', { color: paint[cars.length % 5], roll: new THREE.Vector3(), lean: new THREE.Vector2() }).group;
  c.traverse((o) => (o.castShadow = true));
  scene.add(c);
  cars.push({ c, r, s: i0, lat, dir, v });
};
for (let i = 40; i < L.pts.length; i += 47) put(L, i, 2.3, 1, 22), put(L, i + 21, -2.3, -1, 22);
for (let i = 30; i < D.pts.length; i += 90) put(D, i, 0, 1, 55);
for (let i = 5; i < M.pts.length; i += 14) put(M, i, [4.9, 8.4, 11.9][i % 3], 1, 36), put(M, i + 6, -[4.9, 8.4, 11.9][(i + 1) % 3], -1, 36);
const place = (r, s, lat = 0) => { const i = clamp(Math.floor(s), 0, r.pts.length - 2), f = clamp(s - i, 0, 1), A = frame(r, i), B = frame(r, i + 1), tx = A.tx + (B.tx - A.tx) * f, tz = A.tz + (B.tz - A.tz) * f; return { x: bend(r, i, f, 0) - tz * lat, y: bend(r, i, f, 2), z: bend(r, i, f, 1) + tx * lat, yaw: Math.atan2(tx, tz), grade: r.grade[i] }; };

// ---- the ride
const RIDES = { 'n-road': { r: L, v: 80, lat: 2.3 }, guideway: { r: D, v: 200, lat: 0 }, motorway: { r: M, v: 130, lat: 8.4 } };
let ride, s = 0, v = 80, look = [0, 0], free = null, held = false, light = Q.get('light') || 'day', t0 = 100;
const pick = (name, at) => { ride = RIDES[name]; s = at ?? 60; v = ride.v; look = [0, 0]; document.querySelectorAll('[data-ride]').forEach((b) => b.classList.toggle('on', b.dataset.ride === name)); };
const setLight = (m) => {
  light = m;
  env.setHeading(place(ride.r, s).yaw);
  env.setMode(m, 'promised', false);
  scene.fog.near = 600;
  scene.fog.far = m === 'dusk' ? 9000 : 14000; // (from a top you look out much further than from the plain)
  $('#light').textContent = m === 'day' ? 'Dusk' : 'Day';
};
const mine = makeSoloCar('far:estate', false, 'std', { color: 0x23344d, roll: new THREE.Vector3(), lean: new THREE.Vector2() }).group;
mine.traverse((o) => (o.castShadow = true));
scene.add(mine);
pick(Q.get('ride') || 'n-road', Q.has('at') ? +Q.get('at') / 10 : undefined);
setLight(light);
document.querySelectorAll('[data-ride]').forEach((b) => (b.onclick = () => pick(b.dataset.ride)));
$('#light').onclick = () => setLight(light === 'day' ? 'dusk' : 'day');
addEventListener('wheel', (e) => (v = clamp(v - e.deltaY / 20, 0, 250)));
addEventListener('pointermove', (e) => { if (e.buttons) look = [look[0] - e.movementX / 300, clamp(look[1] - e.movementY / 400, -0.8, 0.8)]; });
const size = () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', size);
size();
let last = performance.now();
const dir = new THREE.Vector3();
function step(dt) {
  t0 += dt;
  s += (v / 3.6 / 10) * dt;
  if (s > ride.r.pts.length - 8) s = 6;
  for (const c of cars) {
    c.s += (c.dir * c.v * dt) / 10;
    const n = c.r.pts.length;
    if (c.s < 0) c.s += n - 2;
    if (c.s > n - 2) c.s -= n - 2;
    const p = place(c.r, c.s, c.lat);
    c.c.visible = !(c.r === ride.r && c.dir > 0 && Math.abs(c.lat - ride.lat) < 1 && Math.abs(c.s - s) < 2.5);
    c.c.position.set(p.x, p.y + 0.06, p.z);
    c.c.rotation.set(-Math.atan(p.grade) * c.dir, p.yaw + (c.dir < 0 ? Math.PI : 0), 0, 'YXZ');
  }
  const p = place(ride.r, s, ride.lat), back = place(ride.r, s - 0.75, ride.lat), ahead = place(ride.r, s + 2, ride.lat);
  mine.position.set(p.x, p.y + 0.06, p.z);
  mine.rotation.set(-Math.atan(p.grade), p.yaw, 0, 'YXZ');
  if (free) {
    camera.position.set(...free.at);
    camera.lookAt(...free.to);
  } else {
    camera.position.set(back.x, back.y + 2.9, back.z);
    camera.rotation.set(Math.atan2(ahead.y - back.y - 1.2, 28) + look[1], Math.atan2(ahead.x - back.x, ahead.z - back.z) + Math.PI + look[0], 0, 'YXZ');
  }
  camera.updateMatrixWorld();
  env.update(free ? camera.position : p, t0);
  // (the sun's shadow stands at the car's own height here)
  env.sun.position.y += p.y;
  env.sun.target.position.y = p.y;
  env.farSky.group.position.y = camera.position.y - 60;
  trees.update(camera.position, camera.getWorldDirection(dir));
  $('#say').textContent = `${Math.round(v)} km/h · ${Math.round(p.y)} m up · ${(p.grade * 100).toFixed(0)}%`;
}
function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!held) { step(dt); renderer.render(scene, camera); }
  requestAnimationFrame(tick);
}
$('#say').textContent = 'one moment, the sky is being made (about 20 s the first time)';
renderer.compileAsync(scene, camera).then(() => { window.ready = true; last = performance.now(); requestAnimationFrame(tick); });
window.sketch = { W, pick: (n, at) => pick(n, at), hold: (on) => (held = on), light: setLight, look: (a, b) => (look = [a, b]), view: (at, to) => (free = at && { at, to }), draw: () => { const was = v; v = 0; step(0.0001); v = was; renderer.render(scene, camera); }, plants: plants.length };
