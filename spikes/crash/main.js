// F-70 crash test, steps 2, 3 and 5: the picture, the sound and the buttons round Scene.step().
// The road, the light and the cars are the game's own; nothing here feeds back into the bodies.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CONFIG } from '../../src/config.js';
import { Road } from '../../src/road.js';
import { Environment } from '../../src/environment.js';
import { Scenery } from '../../src/scenery.js';
import { GlowSystem } from '../../src/fx.js';
import { StreakSystem } from '../../src/streaks.js';
import { TrafficView } from '../../src/trafficView.js';
import { createVehicleVisual, applyLook, setLayerRecursive } from '../../src/vehicles.js';
import { AudioEngine } from '../../src/audio.js';
import { VARIANTS } from '../../src/variants.js';
import { setMaxAnisotropy } from '../../src/textures.js';
import { mulberry32, clamp, wrapAngle } from '../../src/util.js';
import { innerEdge, laneLat } from '../../src/layout.js';
import { Scene, CASES, H, KMH, run } from './drivers.js';
import { Bent } from '../../src/crashDents.js';
import { CrashSound } from '../../src/crashSound.js';
import { makeSeat } from './seat.js';
import { Smoke, Bits, Marks, bumper, plate } from '../../src/crashDebris.js';

const S0 = -380; // where on the game's road the test starts: straight, no bridge, no junction
const OZ = S0 + 5000; // (the road's line starts at s = -5000)
const L = { world: 0, self: 1, seat: 2, mirror: 3 };
const $ = (id) => document.getElementById(id);
const canvas = $('c');
CONFIG.world = 'now';

// ---------------------------------------------------------------- the game's own world
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
setMaxAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
const world = new THREE.Scene();
const road = new Road(CONFIG.seed);
const env = new Environment(world, renderer);
const scenery = new Scenery(world, road, renderer);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(9600, 9600), new THREE.MeshStandardMaterial({ map: scenery.fieldsTex.clone(), roughness: 1, color: 0xc6ccb0 }));
ground.material.map.repeat.set(24, 24);
ground.material.map.needsUpdate = true;
ground.rotation.x = -Math.PI / 2;
ground.position.y = -1.7;
world.add(ground);
const glow = new GlowSystem(), selfGlow = new GlowSystem(64), streaks = new StreakSystem();
glow.mat.uniforms.uFade.value = 1 / 900;
setLayerRecursive(selfGlow.points, L.self);
world.add(glow.points, selfGlow.points, streaks.mesh);

const camera = new THREE.PerspectiveCamera(CONFIG.fov, 16 / 9, 0.06, 6000);
world.add(camera);
env.sun.shadow.camera.layers.enable(L.self);
const composer = new EffectComposer(renderer);
composer.renderTarget1.stencilBuffer = composer.renderTarget2.stencilBuffer = true;
composer.addPass(new RenderPass(world, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(800, 450), 0.3, 0, 0.88);
for (const m of bloom.separableBlurMaterials) { const c = m.uniforms.gaussianCoefficients.value, s = c.length / 2.4; for (let i = 0; i < c.length; i++) c[i] = Math.exp((-0.5 * i * i) / (s * s)); }
bloom.compositeMaterial.uniforms.bloomFactors.value = [1.0, 0.8, 0.6, 0.4, 0.25];
composer.addPass(bloom);
composer.addPass(new OutputPass());

const smoke = new Smoke(), bits = new Bits(world), marks = new Marks(), seat = makeSeat(L);
world.add(smoke.mesh, marks.mesh);
const audio = new AudioEngine();
let boom = null;

// ---------------------------------------------------------------- the rail that bends
const RAIL_X = -16.25, R0 = OZ - 100, R1 = OZ + 700, CELL = 0.5;
const railBend = (() => {
  const PROFILE = [[0, 0.45], [-0.08, 0.51], [-0.03, 0.6], [-0.08, 0.69], [0, 0.76]]; // (src/scenery.js)
  const n = Math.round((R1 - R0) / CELL), pos = new Float32Array((n + 1) * 15), uv = new Float32Array((n + 1) * 10), idx = [];
  const flat = (i, k) => RAIL_X - PROFILE[k][0];
  for (let i = 0; i <= n; i++) for (let k = 0; k < 5; k++) {
    pos.set([flat(i, k), PROFILE[k][1], R0 + i * CELL], (i * 5 + k) * 3);
    uv.set([(R0 + i * CELL) / 4, PROFILE[k][1]], (i * 5 + k) * 2);
    if (i < n && k < 4) { const a = i * 5 + k; idx.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = scenery.M.steel.clone();
  mat.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(g, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  world.add(mesh);
  const done = new WeakSet(), posts = [];
  let was = 0;
  return {
    /** The game's own rail makes way for this one where both would be. */
    clear() {
      for (const ch of scenery.chunks.values()) {
        if (done.has(ch.group)) continue;
        done.add(ch.group);
        const gz = ch.group.position.z, gx = ch.group.position.x;
        for (const m of ch.group.children) {
          const P = m.geometry?.attributes.position;
          if (m.material === scenery.M.steel) {
            const ix = m.geometry.index ? m.geometry.index.array : Array.from({ length: P.count }, (_, k) => k), keep = [];
            for (let t = 0; t < ix.length; t += 3) {
              const mine = [0, 1, 2].every((k) => { const v = ix[t + k], z = P.getZ(v) + gz, y = P.getY(v); return Math.abs(P.getX(v) + gx - RAIL_X) < 0.12 && y > 0.4 && y < 0.8 && z > R0 - 0.01 && z < R1 + 0.01; });
              if (!mine) keep.push(ix[t], ix[t + 1], ix[t + 2]);
            }
            m.geometry.setIndex(keep);
          } else if (m.material === scenery.M.post) {
            const list = [];
            for (let v = 0; v < P.count; v++) { const x = P.getX(v) + gx, z = P.getZ(v) + gz; if (Math.abs(x - RAIL_X) < 0.25 && z > R0 && z < R1) list.push([v, P.getX(v), P.getY(v), Math.round(z / 4) * 4]); }
            if (list.length) posts.push({ P, list });
          }
        }
      }
    },
    update(wall) {
      if (wall.bent === was) return;
      was = wall.bent;
      for (let i = 0; i <= n; i++) {
        const d = wall.giveAt(R0 + i * CELL - OZ);
        for (let k = 0; k < 5; k++) { pos[(i * 5 + k) * 3] = flat(i, k) - d; pos[(i * 5 + k) * 3 + 1] = PROFILE[k][1] - d * 0.12 * (1 + k * 0.15); }
      }
      g.attributes.position.needsUpdate = true;
      g.computeVertexNormals();
      for (const { P, list } of posts) {
        for (const [v, x, y, z] of list) P.setX(v, x - wall.giveAt(z - OZ) * clamp(y / 0.6, 0, 1.2));
        P.needsUpdate = true;
      }
    },
  };
})();

// ---------------------------------------------------------------- the scene on show
const VIEWS = [['seat', 'Seat'], ['behind', 'Behind'], ['verge', 'Verge']];
let id = 1, wet = false, view = 'seat', round = 0, scene = null, cars = [], me = null, struck = null;
let time = 0, rem = 0, live = false, seen = 0, wreckT = null, dropped = null, steam = 0, relay = false, lastBlink = false, verge = null, chaseYaw = 0;
const look = { yaw: 0, pitch: 0, on: false };
const head = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
const _v = new THREE.Vector3(), eye = new THREE.Vector3(), fwd = new THREE.Vector3();

function visual(car) {
  const rng = mulberry32(car.no * 31 + 7), vis = createVehicleVisual(car.variant, rng, { color: car.look.color, lights: car.look.lights, plate: car.no % 8 });
  if (car.look.color != null) applyLook(vis, { color: car.look.color, lights: car.look.lights });
  return vis;
}
const away = []; // the other carriageway: driving by, both sides of the barrier have their own day
for (let i = 0; i < 9; i++) {
  const variant = ['estate', 'hatch', 'truck', 'suv', 'sedan', 'van', 'hatch', 'estate', 'suv'][i];
  const vis = visual({ no: 40 + i, variant, look: { color: [0xd8dadb, 0x34506e, 0x2e5a3a, 0x202224, 0x7a1f1c, 0xe4e4e2, 0x8d9296, 0x1b1c1f, 0x55606a][i], lights: 'std' } });
  const lane = variant === 'truck' ? 0 : i % 3;
  away.push({ vis, lat: -laneLat(lane), v: variant === 'truck' ? 24 : 27 + lane * 1.5, z: OZ - 200 + i * 118 });
  world.add(vis.root);
}

function drop(vis) {
  world.remove(vis.root);
  vis.root.traverse((o) => { if (o.material && o.material === vis.frontMat) o.material.dispose(); });
}
/** Set up a case, from its start. */
function start() {
  for (const c of cars) { if (c.bent) { c.bent.geo.dispose(); c.bent.bonnet.geometry.dispose(); } drop(c.vis); }
  scene = new Scene(id, { wet, round });
  cars = scene.cars.map((car) => ({ car, vis: visual(car), pitch: 0, roll: 0, vp: 0, vr: 0 }));
  for (const c of cars) {
    world.add(c.vis.root);
    c.w = VARIANTS[c.car.variant].width;
    if ((c.car.role === 'me' || c.car.role === 'struck') && c.vis.isCar) c.bent = new Bent(c.vis, c.car.body, c.car.variant);
  }
  me = cars.find((c) => c.car === scene.me);
  struck = cars.find((c) => c.car === scene.struck);
  setLayerRecursive(me.vis.root, L.self);
  me.vis.front.add(seat.group);
  for (const m of Object.values(seat.mirrors)) me.vis.front.add(m.cam);
  me.bent.bonnet.layers.set(L.seat);
  seat.screen.visible = false;
  Object.assign(head, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
  smoke.clear(); bits.clear(); marks.clear();
  time = rem = seen = steam = 0;
  wreckT = dropped = null;
  relay = lastBlink = false;
  look.yaw = look.pitch = 0;
  chaseYaw = 0;
  $('again').classList.remove('on');
  // the verge: where the thing will come to rest is known, it always goes the same way
  verge = null;
  if (id !== 9) {
    let hit = null, end = null;
    run(id, { wet, round, secs: 14, each(s) { if (s.crashAt != null) { hit ??= s.me.body.z; end = s.me.body.z; if (s.me.body.speed < 0.3 || s.t > s.crashAt + 5) return false; } return true; } });
    verge = { x: -20.2, y: 2.3, z: id === 8 ? hit + 9 : id > 3 ? hit + 24 : hit + (end - hit) * 0.55 };
  }
  env.setMode('day', 'now', wet);
  env.setRain(wet);
  scenery.setNight('day');
  scenery.setWet(wet ? 1 : 0);
  bloom.strength = env.bloomStrength;
  smoke.u.uLight.value = wet ? 0.55 : 0.95;
  scenery.update(S0, 999);
  railBend.clear();
  railBend.update({ bent: -1, giveAt: () => 0 });
  $('note').textContent = `${CASES[id - 1].name}: ${CASES[id - 1].note}.${id === 9 ? ' Arrow keys or WASD.' : ''} Drag to look round · C view · R again`;
  for (const [sel, on] of [['cases', id], ['views', view], ['more', wet ? 'wet' : 'dry']]) for (const b of $(sel).children) b.setAttribute('aria-pressed', String(b.dataset.v === String(on)));
  canvas.dataset.case = id;
}

/** After every step of 1/240 s: springs, so the hit itself is in them and not one frame of it. */
function springs() {
  for (const c of cars) {
    const b = c.car.body, heavy = c.vis.meta.type === 'truck' ? 0.35 : 1;
    const aF = clamp(b.ax * b.s + b.az * b.c, -16, 16), aL = clamp(b.ax * b.c - b.az * b.s, -14, 14);
    c.vp += ((-aF * 0.0045 * heavy - c.pitch) * 88 - c.vp * 8) * H;
    c.pitch += c.vp * H;
    c.vr += ((aL * 0.0075 * heavy - c.roll) * 80 - c.vr * 7) * H;
    c.roll += c.vr * H;
  }
  // your head: thrown once, the belt and the neck bring it back
  const b = me.car.body, aF = b.ax * b.s + b.az * b.c, aL = b.ax * b.c - b.az * b.s, k = 330, d = 24;
  head.vx += (-aL - head.x * k - head.vx * d) * H; head.x += head.vx * H;
  head.vz += (-aF - head.z * k - head.vz * d) * H; head.z += head.vz * H;
}

function pose(c, f) {
  const { car, vis } = c, b = car.body;
  vis.front.position.set(b.x + b.vx * f, 0, b.z + b.vz * f + OZ);
  vis.front.rotation.set(c.pitch, b.yaw + b.w * f, c.roll);
  if (vis.trailer) {
    const t = car.bodies[1], [hx, hz] = t.at(0, -car.trailerMid);
    vis.trailer.position.set(hx + t.vx * f, 0, hz + t.vz * f + OZ);
    vis.trailer.rotation.set(0, t.yaw + t.w * f, 0);
  }
}

/** What each hit throws up and sounds like. */
function react() {
  for (; seen < scene.events.length; seen++) {
    const e = scene.events[seen];
    if (e.kind === 'end') wreckT = scene.t;
    if (e.kind !== 'hit') continue;
    const near = e.mine ? 1 : 0.4, z = e.z + OZ, other = e.wall ? null : e.b;
    boom?.hit(e.dv, { near, wall: !!e.wall });
    if (e.dv < 1.2) continue;
    const k = clamp(e.dv / 8, 0, 1), r = bits.rng;
    const vx = other ? (e.a.vx + other.vx) / 2 : e.a.vx * 0.7, vz = other ? (e.a.vz + other.vz) / 2 : e.a.vz * 0.75;
    const glancing = Math.abs(e.nx) > 0.8;
    bits.burst(e.x, z, vx, vz, Math.round(6 + 62 * k * (glancing ? 0.5 : 1)), (e.a.car || me.car).look.color, false);
    if (other) bits.burst(e.x, z, vx, vz, Math.round(28 * k), other.car.look.color, true);
    for (let i = 0; i < 5 + 20 * k; i++) smoke.puff(e.x + (r() - 0.5) * 1.6, 0.25 + r() * 0.7, z + (r() - 0.5) * 0.9, { vx: vx * (0.5 + 0.35 * r()) + (r() - 0.5) * 4, vz: vz * (0.5 + 0.35 * r()) + (r() - 0.5) * 3, vy: 0.4 + r() * 1.4, life: 0.7 + r() * 0.9, s0: 0.25, s1: 1.3 + r() * 1.3, a: (0.1 + 0.2 * k) * (wet ? 0.6 : 1), c: r() < 0.4 ? [0.34, 0.32, 0.3] : [0.52, 0.5, 0.47], drag: 2.2 });
  }
}

function parts(dt) {
  const r = smoke.rng, mu = wet ? 0.4 : 0.55;
  for (const c of cars) {
    const b = c.car.body;
    if (c.bent?.update()) {
      // a bumper that came off lies on the road, the plate a little further on
      for (const [end, k] of [[1, 'x'], [-1, 'y']]) {
        if (!c.bent.bare[k] || c[`off${k}`]) continue;
        c[`off${k}`] = true;
        const [x, z] = b.at(end * 0.25, end * (b.hl - 0.1)), out = end * 1.6;
        bits.part(bumper(c.w, c.car.look.color), x, 0.45, z + OZ, b.yaw + (end < 0 ? Math.PI : 0), b.vx * 0.86 + (r() - 0.5) * 3 + b.s * out, b.vz * 0.86 + b.c * out, 0.005, 1.4);
        if (end < 0) continue; // (the plate at the back sits on the tailgate, not on the bumper)
        const [px, pz] = b.at(-0.5, b.hl);
        bits.part(plate('H-274-RX'), px, 0.5, pz + OZ, b.yaw, b.vx * 0.93 - 1.5, b.vz * 0.93 + b.c * out, 0.015);
      }
    }
    // tyres: marks, smoke when dry, spray when wet
    for (const q of c.car.bodies) if (q.speed > 0.4 || q.w) q.wheels.forEach((w, i) => {
      if (w.slip < 0.5) { marks.wheel(`${c.car.no}:${q === b ? 0 : 1}:${i}`, 0, 0, 0); return; }
      const [x, z] = q.at(w.a, w.b), k = clamp(w.slip / 9, 0, 1);
      marks.wheel(`${c.car.no}:${q === b ? 0 : 1}:${i}`, x, z + OZ, w.on === 'grass' ? 0 : (wet ? 0.13 : 0.62) * (0.4 + 0.6 * k));
      if (r() < dt * (wet ? 34 : 26) * k) smoke.puff(x, 0.12, z + OZ, wet
        ? { vx: q.vx * 0.55, vz: q.vz * 0.55, vy: 1.1, life: 0.9, s0: 0.4, s1: 2, a: 0.17, c: [0.72, 0.75, 0.77], drag: 1.8 }
        : { vx: q.vx * 0.22, vz: q.vz * 0.22, vy: 0.5, life: 1.5 + r(), s0: 0.3, s1: 2.1 + r(), a: 0.15 * k, c: [0.7, 0.7, 0.71], drag: 1.6, rise: 0.3 });
    });
  }
  // steam from a bonnet that folded: a puff first, then thinner and thinner
  if (wreckT != null) for (const c of cars) {
    if (!c.bent || c.car.state !== 'wreck' || !(c.bent.front > 0.14)) continue;
    const since = scene.t - wreckT;
    if (since < 0.4 || since > 45 || r() > dt * 15 * Math.exp(-since / 16)) continue;
    const b = c.car.body, [x, z] = b.at((r() - 0.5) * 0.9, b.hl - 0.35 - r() * 0.7);
    smoke.puff(x, 0.95, z + OZ, { vx: b.vx * 0.8 + (r() - 0.5) * 0.4, vz: b.vz * 0.8 + (r() - 0.5) * 0.4, vy: 1.1, life: 1.7 + r() * 1.4, s0: 0.18, s1: 1.3 + r() * 0.8, a: 0.17, c: [0.86, 0.87, 0.88], drag: 1.1, rise: 0.8 });
  }
  smoke.update(dt, eye);
  const own = me.car.body;
  bits.update(dt, mu, (x, y, z) => {
    const dx = x - own.x, dz = z - OZ - own.z, a = dx * own.c - dz * own.s, f = dx * own.s + dz * own.c;
    return y > 0.25 && y < 1.48 && Math.abs(a) < 0.95 && f < 1.3 && f > -2.4;
  });
  marks.flush();
  railBend.update(scene.rail);
}

function lamps() {
  glow.begin(eye);
  selfGlow.begin(eye);
  camera.getWorldDirection(fwd);
  streaks.begin(eye, fwd, 0, { wet: wet ? 1 : 0, mode: 'day', dt: 1 / 60, v: me.car.body.along });
  glow.sink = selfGlow.sink = wet ? streaks : null;
  const dipped = wet;
  for (const c of cars) {
    const { car, vis } = c, m = vis.mats, on = (time + car.no * 0.13) % 0.72 < 0.38;
    const indL = on && (car.hazard || car.ind < 0), indR = on && (car.hazard || car.ind > 0);
    if (c === me) relay = on && (car.hazard || car.ind !== 0);
    m.head.emissiveIntensity = dipped ? 3 : 0.8;
    m.tail.emissiveIntensity = (dipped ? 0.6 : 0) + (car.brake ? 4 : 0);
    m.indL.emissiveIntensity = indL ? 6 : 0;
    m.indR.emissiveIntensity = indR ? 6 : 0;
    m.drl.emissiveIntensity = 0;
    const st = { night: false, brake: car.brake, indL, indR, head: true, lights: car.look.lights || 'std' }, g = c === me ? selfGlow : glow;
    // (what the metal did to a lamp, it did to its glow)
    const em = c.bent ? vis.emFront.filter((e) => !c.bent.dead(e.pos)) : vis.emFront;
    TrafficView.glowPart(g, vis.front, em, eye, st);
    if (vis.trailer) TrafficView.glowPart(g, vis.trailer, vis.emTrailer, eye, st);
    if (wet) for (const b of car.bodies) if (c !== me || view !== 'seat') streaks.block(b.x, b.z + OZ, b.yaw, b.hl * 2, b.hw * 2);
  }
  for (const a of away) TrafficView.glowPart(glow, a.vis.front, a.vis.emFront, eye, { night: false, head: true, lights: 'std' });
  glow.end();
  selfGlow.end();
  if (wet) { streaks.setRoad(road.sample(S0 + me.car.body.z), innerEdge(), CONFIG.laneWidth, 3); streaks.end(); }
}

function placeCamera(dt) {
  const b = me.car.body, p = me.vis.front.position;
  const parent = view === 'seat' ? me.vis.front : world;
  if (camera.parent !== parent) parent.add(camera);
  if (view === 'seat') {
    const soft = (x, most) => most * Math.tanh(x / most), z = soft(head.z, 0.2), x = soft(head.x, 0.14);
    camera.position.set(0.37 + x + Math.sin(look.yaw) * 0.08, 1.22 - z * z * 0.9 - Math.abs(x) * 0.12, -0.17 + z);
    camera.rotation.set(look.pitch - 0.035 - Math.max(0, z) * 0.9, Math.PI + look.yaw, x * 0.55, 'YXZ');
    camera.fov = CONFIG.fov; camera.near = 0.06;
  } else if (view === 'behind') {
    // it follows where the car goes rather than where it points, so you see it turn
    const to = b.speed > 3 && !scene.ended ? Math.atan2(b.vx, b.vz) : chaseYaw;
    chaseYaw += wrapAngle(to - chaseYaw) * Math.min(1, dt * 3);
    const yaw = chaseYaw + look.yaw, x = clamp(p.x - Math.sin(yaw) * 8.2, -15.4, -1.2);
    camera.position.set(x, 2.7 - look.pitch * 4, p.z - Math.cos(yaw) * 8.2);
    camera.lookAt(p.x, 0.75, p.z + 2);
    camera.fov = 58; camera.near = 0.2;
  } else {
    const v = verge || { x: -20.2, y: 2.3, z: Math.floor(b.z / 130) * 130 + 95 };
    camera.position.set(v.x, v.y, v.z + OZ);
    const d = Math.hypot(p.x - v.x, p.z - v.z - OZ);
    camera.lookAt(p.x, 0.7, p.z);
    camera.rotateY(look.yaw);
    camera.fov = clamp(1150 / Math.max(d, 1), 15, 56); camera.near = 0.2;
  }
  camera.layers.set(L.world);
  camera.layers.enable(view === 'seat' ? L.seat : L.self);
  camera.updateProjectionMatrix();
  camera.updateWorldMatrix(true, false);
  camera.getWorldPosition(eye);
}

/** Time goes on by dt: the same fixed steps whatever the screen does. */
function advance(dt) {
  time += dt;
  rem += dt;
  while (rem >= H) { rem -= H; scene.step(); springs(); }
  react();
  for (const c of cars) pose(c, rem);
  for (const a of away) {
    a.z -= a.v * dt;
    if (a.z < me.car.body.z + OZ - 320) a.z += 1060;
    TrafficView.pose(a.vis, -a.lat, a.z, Math.PI, 0);
  }
  if (!look.on) { const k = Math.min(1, dt * 1.2); if (!scene.ended) { look.yaw -= look.yaw * k; look.pitch -= look.pitch * k; } }
  placeCamera(dt);
  parts(dt);
  // glass, dash, wheel, wipers
  if (me.bent.crack.x && !seat.screen.visible) seat.screen.visible = true;
  seat.wheel.rotation.z = -me.car.body.steer * 9;
  seat.wipers.update(wreckT != null && scene.t > wreckT + 0.6 ? 0 : dt, wet);
  lamps();
  const amber = time % 0.72 < 0.38;
  seat.dash(Math.round(Math.abs(me.car.body.along) / KMH), amber && (me.car.hazard || me.car.ind < 0), amber && (me.car.hazard || me.car.ind > 0), wreckT != null);
  scenery.animate(dt);
  env.update(me.vis.front.position, time, S0 + me.car.body.z);
  ground.position.set(Math.round(me.vis.front.position.x / 400) * 400, -1.7, Math.round(me.vis.front.position.z / 400) * 400);
  if (scene.ended && scene.restAt != null && scene.t > scene.restAt + 20) $('again').classList.add('on');
  // (the free drive has a road of its own length)
  if (id === 9 && me.car.body.z > 2200) again();
}

function hear(dt) {
  if (!audio.ctx) return;
  const c = me.car, b = c.body, inside = view === 'seat', now = audio.ctx.currentTime;
  const near = [];
  for (const o of [...cars.filter((q) => q !== me).map((q) => ({ veh: q, x: q.car.body.x, z: q.car.body.z + OZ, vx: q.car.body.vx, vz: q.car.body.vz, on: q.car.engine, type: q.vis.meta.type })), ...away.map((a) => ({ veh: a, x: -a.lat, z: a.z, vx: 0, vz: -a.v, on: true, type: a.vis.meta.type }))]) {
    const x = o.x - eye.x, z = o.z - eye.z, d2 = x * x + z * z;
    if (d2 < 150 * 150 && o.on) near.push({ veh: o.veh, x, z, d2, v: Math.hypot(o.vx, o.vz), type: o.type, rvx: o.vx - (view === 'verge' ? 0 : b.vx), rvz: o.vz - (view === 'verge' ? 0 : b.vz) });
  }
  near.sort((a, q) => a.d2 - q.d2);
  near.length = Math.min(near.length, 6);
  const v = Math.abs(b.along), rpm = Math.max(820, v < 7 ? 820 + v * 170 : 1150 + v * 38);
  audio.update(dt, { rpm, throttle: c.throttle, speed: view === 'verge' ? 0 : b.speed, interior: inside, scrape: false }, { fx: fwd.x, fz: fwd.z }, near);
  if (!c.engine) audio.engGain.gain.setTargetAtTime(0, now, 0.07); // it stalls
  let slide = 0, rub = 0;
  for (const q of cars) { const close = clamp(1 - Math.hypot(q.car.body.x - eye.x, q.car.body.z + OZ - eye.z) / 70, 0, 1); for (const w of q.car.body.wheels) if (w.on === 'road') slide = Math.max(slide, w.slip * close * (q === me ? 1 : 0.55)); }
  for (const h of scene.world.touching) if (h.f > 400) rub = Math.max(rub, Math.abs(h.slide));
  boom.update({ slide, rub, wet, near: inside ? 0.8 : 1 });
  if (inside && relay !== lastBlink) audio.tick(relay);
  lastBlink = relay;
}

function draw() {
  scenery.trees.update(eye, fwd);
  renderer.shadowMap.needsUpdate = false;
  streaks.mesh.visible = false;
  if (view === 'seat') {
    me.vis.root.updateMatrixWorld(true);
    for (const m of Object.values(seat.mirrors)) { renderer.setRenderTarget(m.rt); renderer.render(world, m.cam); }
    renderer.setRenderTarget(null);
  }
  renderer.shadowMap.needsUpdate = true;
  streaks.setFog(world.fog.near, world.fog.far);
  streaks.mesh.visible = wet;
  composer.render();
  streaks.mesh.visible = false;
}

// ---------------------------------------------------------------- buttons, keys, loop
const again = () => { round++; start(); };
const pick = { cases: (v) => { id = Number(v); round = 0; start(); }, views: (v) => { view = v; look.yaw = look.pitch = 0; for (const b of $('views').children) b.setAttribute('aria-pressed', String(b.dataset.v === v)); }, more: (v) => { if (v === 'again') again(); else { wet = v === 'wet'; start(); } } };
const buttons = (where, list) => { for (const [v, text] of list) { const b = document.createElement('button'); b.textContent = text; b.dataset.v = v; b.onclick = () => { pick[where](v); b.blur(); }; $(where).append(b); } };
buttons('cases', CASES.map((c) => [String(c.id), `${c.id} ${c.name}`]));
buttons('views', VIEWS);
buttons('more', [['dry', 'Dry'], ['wet', 'Wet'], ['again', 'Again']]);
$('again').onclick = again;
const held = new Set(), DRIVE = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'd' };
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || !live) return;
  if (DRIVE[e.code]) { held.add(DRIVE[e.code]); e.preventDefault(); }
  if (e.repeat) return;
  if (e.code === 'KeyR') again();
  else if (e.code === 'KeyC') pick.views(VIEWS[(VIEWS.findIndex((v) => v[0] === view) + 1) % 3][0]);
  else if (/^Digit[1-9]$/.test(e.code)) pick.cases(e.code[5]);
  else if (scene.restAt != null && scene.t > scene.restAt + 1.5) {
    if ($('again').classList.contains('on') && e.code === 'Enter') again();
    else $('again').classList.add('on');
  }
});
addEventListener('keyup', (e) => held.delete(DRIVE[e.code]));
addEventListener('blur', () => held.clear());
canvas.addEventListener('pointerdown', (e) => { look.on = true; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointerup', () => { look.on = false; });
canvas.addEventListener('pointercancel', () => { look.on = false; });
canvas.addEventListener('pointermove', (e) => { if (!look.on) return; look.yaw = clamp(look.yaw - e.movementX * 0.004, -2.9, 2.9); look.pitch = clamp(look.pitch - e.movementY * 0.003, -0.6, 0.5); });

function size() {
  const w = $('stage').clientWidth, h = $('stage').clientHeight, pr = Math.min(devicePixelRatio, CONFIG.pixelRatio);
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  composer.setPixelRatio(pr); composer.setSize(w, h);
  camera.aspect = w / h;
}
addEventListener('resize', size);

let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (!live) { last = now; return; }
  const dt = clamp((now - last) / 1000, 0, 0.1);
  last = now;
  scene.keys = { steer: (held.has('l') ? 1 : 0) - (held.has('r') ? 1 : 0), throttle: held.has('u') ? 1 : 0, brake: held.has('d') ? 1 : 0 };
  if (dt > 0) advance(dt);
  hear(dt);
  draw();
}

$('over').onclick = () => {
  if (!canvas.dataset.ready) return;
  audio.init();
  audio.resume();
  if (audio.ctx && !boom) boom = new CrashSound(audio.ctx, audio.master);
  $('over').classList.add('gone');
  start();
  live = true;
};
/** For live.js. */
window.__state = () => ({ id, t: +scene.t.toFixed(1), kmh: Math.round(me.car.body.along / KMH), x: +me.car.body.x.toFixed(1), z: Math.round(me.car.body.z), state: me.car.state, ended: scene.ended, sound: audio.ctx?.state });
/** For shots.js: play a case up to `t` seconds and draw that moment. `t` may be 'hit+1' or 'rest'. */
window.__shot = (o) => {
  $('over').style.display = 'none';
  live = false;
  if (o.fresh || !scene || o.id !== id || o.wet !== wet) { id = o.id; wet = !!o.wet; round = 0; view = o.view; start(); }
  view = o.view;
  look.yaw = o.yaw || 0;
  if (id === 9) scene.keys = { steer: 0, throttle: scene.ended ? 0 : 1, brake: 0 }; // (nobody at the keys: foot down)
  const done = () => (o.after != null ? scene.crashAt != null && scene.t >= scene.crashAt + o.after : o.rest != null ? (scene.restAt != null && scene.t >= scene.restAt + o.rest) || scene.t > 26 : scene.t >= o.t);
  for (let i = 0; i < 60 * 60 && !done(); i++) advance(1 / 60);
  look.yaw = o.yaw || 0;
  advance(1e-6);
  draw();
  return { t: scene.t, crashAt: scene.crashAt, ended: scene.ended, dv: me.car.body.worst / KMH, front: me.bent.front, back: me.bent.back, crack: me.bent.crack.toArray(), out: me.bent.out.toArray(), calls: renderer.info.render.calls };
};

setTimeout(() => {
  size();
  // one crash behind the start screen, wet and dry: every material has been drawn once, so the first real
  // hit does not wait for the graphics card
  for (const w of [true, false]) {
    wet = w;
    start();
    for (const until of [0, 0.1, 0.6, 1.2]) {
      while (until && !(scene.crashAt != null && scene.t > scene.crashAt + until)) advance(1 / 60);
      if (!until) advance(1 / 60);
      for (const [v] of VIEWS) { view = v; advance(1e-6); draw(); }
    }
  }
  view = 'seat';
  start();
  advance(1 / 60);
  draw();
  canvas.dataset.ready = '1';
  $('go').textContent = 'Click to start';
  requestAnimationFrame(frame);
}, 30);
