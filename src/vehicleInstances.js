// Instanced traffic (F-54): every vehicle in the world is drawn from a handful of
// InstancedMeshes instead of a dozen Meshes per car.
//
// F-67: every body is one geometry with one material (paint, glass, lamps and
// wheels in one): a passenger car from carBody.js, a van, a lorry's cab, a trailer
// or a caravan from workBody.js. A batch is one such body, keyed by everything that
// changes its geometry or its painting (variant, lowered, light signature, tint, or
// the work kind), and comes as a near body (under 60 m, with a 5 m hysteresis) and
// a far one; the mirrors always take the far one. A lorry or a caravan is two
// parts, front and trailer, each in a batch of its own.
//
// What differs per vehicle is instance data: the paint colour (instanceColor), the
// tail, left and right indicator and the number plate (aLamp), and on the work
// bodies the second paint (aPaint2: a trailer's, a rigid's box, a van's stripe), and
// how far the wheels have rolled and steer (aRoll, F-36). A
// vehicle's visual is then a pose plus a slot in its batches, so nothing that reads
// `veh.vis.front.position` (lane map, audio, glow) has to change. A soft contact
// shadow under every part is one more instanced draw.
//
// Counts are compacted every frame: TrafficView poses the cars it wants drawn and
// writes them in order, so a car out of range is simply not written.
//
// F-48: a vehicle has two front bodies, today's and the far land's, and a lorry two trailers; `wear`
// picks what it is written with. It stays the same vehicle: pose, paint, lamps and wheels.
//
// Every batch has two sets. The main set holds every car in the 1700/1100 m range
// and sits on LAYER_TRAFFIC. The mirror set holds only the cars near enough to
// show up in a mirror, and sits on LAYER_TRAFFIC_MIRROR, which only the mirror
// cameras look at: a batch with no near car costs no draw call at all, and the
// mirror passes stop drawing the whole motorway. (Measured 2026-11: the three
// mirror passes were 793 of 1302 draw calls at density 25.)
import * as THREE from 'three';
import { pickVehicleLook, isCar, isCamper, lampSig, wheelState, farPaint2 } from './vehicles.js';
import { farBody } from './farCars.js';
import { carGeometry, carMaterial, carEmitters, contactShadowGeometry, contactShadowMaterial, shadowScale, NEAR_M, FAR_M } from './carBody.js';
import { kindsOf, workGeometry, workMaterial, workEmitters, workShadow, HITCH } from './workBody.js';

// Layers: the main-view instances and the mirror-only ones are on layers of their
// own, and each camera looks at exactly one of them (plus the world on layer 0),
// so neither pass draws the other's cars twice.
export const LAYER_TRAFFIC = 4;
export const LAYER_TRAFFIC_MIRROR = 3;
// How far behind us a mirror can still show a car. The rear mirror reaches
// furthest (250 m); the side mirrors 150 m. One shared set covers the widest, and
// a little ahead, because a car alongside still shows in a side mirror.
const MIRROR_BEHIND = 260;
const MIRROR_AHEAD = 20;
const START_CAPACITY = 64; // doubled on demand; a busy batch at density 25 is ~30

const MAIN = 0, MIRROR = 1;
const SHADOW_M = 150; // contact shadows fade out by here (the shader fades them from 110 m)
const _m4 = new THREE.Matrix4();
const _s4 = new THREE.Matrix4();

/**
 * A geometry for one instanced mesh: it shares the cached geometry's vertex data
 * (same attribute objects, so the same GPU buffers) and only adds what is per
 * instance, so the build geometry stays untouched for the player and the cast rig.
 */
function shellFor(geometry, work, capacity) {
  const g = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(geometry.attributes)) g.setAttribute(name, attr);
  if (geometry.index) g.setIndex(geometry.index);
  for (const [name, size] of work ? [['aLamp', 4], ['aRoll', 3], ['aPaint2', 3]] : [['aLamp', 4], ['aRoll', 3]]) {
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
    attr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(name, attr);
  }
  return g;
}

function makeMesh(shell, material, capacity, layer) {
  const mesh = new THREE.InstancedMesh(shell, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  mesh.visible = false;
  mesh.layers.set(layer);
  // the instances move every frame and cover kilometres: one batch cannot be
  // culled as a whole, and a stale bounding sphere would cull it wrongly
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export class VehicleInstances {
  constructor(scene) {
    this.scene = scene;
    this.batches = new Map();
    this.meshes = 0;
    this.cam = new THREE.Vector3();
    this.mats = new Map();
    this.shadow = null; // made on the first vehicle
  }

  // ---------------------------------------------------------------- vehicle visuals
  /** A pose-only visual for one vehicle, plus its batches. Returns the visual. */
  add(veh, look, rng) {
    const variant = veh.variant;
    const camper = isCamper(variant, look, veh.id ?? 0);
    const pick = pickVehicleLook(variant, rng, camper ? { camper: true } : look ? { color: look.color } : {});
    const front = new THREE.Object3D();
    front.rotation.order = 'YXZ';
    const vis = {
      variant,
      look,
      pick,
      camper, // F-48 build C: the white camper, in both worlds
      instanced: true,
      root: new THREE.Object3D(), // only the visible flag: nothing is in the scene graph
      front,
      trailer: null,
      emFront: null,
      emTrailer: [],
      hitchZ: 0,
      axleDist: 0,
      axle: new THREE.Vector3(),
      axleInit: false,
      wheels: null,
      colors: {
        paint: new THREE.Color(pick.color),
        paint2: new THREE.Color(pick.paint2 ?? pick.color),
      },
      plate: ((veh.id ?? 0) % 16 + 16) % 16, // from the vehicle id, never the shared rng
      nearBody: false,
      parts: [],
      far: false, // which body it wears...
      bodies: null, // ...of these: { now, far }, each { part, em, base, paint2 }
      trailerBodies: null, // and its trailer: { now, far }, each { part, em } (far null: it keeps today's)
    };
    const sigWork = lampSig(variant, look?.lights);
    const now = kindsOf(variant, sigWork, pick, vis.plate, false, camper), then = kindsOf(variant, sigWork, pick, vis.plate, true, camper);
    if (isCar(variant)) {
      const low = !!look?.low && variant !== 'caravan';
      const tint = !!look?.tint;
      const sig = variant === 'caravan' ? 'std' : look?.lights || 'std';
      vis.wheels = wheelState(carGeometry(variant, low, 'near'));
      const far = farBody(variant);
      vis.bodies = { now: this.carBody(variant, front, low, sig, tint), far: far && this.carBody(far, front, low, sig, tint) };
    } else {
      vis.wheels = wheelState(workGeometry(now.front, 'near'));
      const work = (k, paint2) => ({ part: this.workPart(k, front), em: workEmitters(k), base: workGeometry(k, 'near').userData.wheelbase, paint2 });
      vis.bodies = { now: work(now.front, vis.colors.paint2), far: then.front === now.front ? null : work(then.front, new THREE.Color(farPaint2(variant, sigWork, pick, vis.plate, camper))) };
    }
    vis.emFront = vis.bodies.now.em;
    vis.parts.push(vis.bodies.now.part);
    if (now.trailer) {
      const h = HITCH[variant] || HITCH.truck;
      vis.trailer = new THREE.Object3D();
      vis.trailer.rotation.order = 'YXZ';
      vis.hitchZ = h.hitchZ;
      vis.axleDist = h.axleDist;
      const hung = (k) => ({ part: this.workPart(k, vis.trailer), em: workEmitters(k) });
      vis.trailerBodies = { now: hung(now.trailer), far: then.trailer === now.trailer ? null : hung(then.trailer) };
      vis.emTrailer = vis.trailerBodies.now.em;
      vis.parts.push(vis.trailerBodies.now.part);
    }
    if (!this.shadow) this.makeShadow();
    veh.vis = vis;
    return vis;
  }

  carBody(body, obj, low, sig, tint) {
    const key = `c:${body}:${low ? 'L' : ''}:${sig}:${tint ? 'T' : ''}`;
    if (!this.mats.has(key)) this.mats.set(key, carMaterial(body, low, sig, { tint }));
    const near = carGeometry(body, low, 'near'), [w, l] = shadowScale(body);
    return { part: this.part(key, obj, near, carGeometry(body, low, 'far'), this.mats.get(key), false, [w, l, 0]), em: carEmitters(body, low, sig), base: near.userData.wheelbase, paint2: null };
  }

  /** F-48: today's body or the far land's, front and trailer in one go (a part without one keeps what it has). */
  wear(vis, far) {
    const b = vis.bodies, t = vis.trailerBodies;
    if ((!b.far && !t?.far) || vis.far === far) return;
    vis.far = far;
    if (b.far) {
      const { part, em, base, paint2 } = far ? b.far : b.now;
      vis.parts[0] = part;
      vis.emFront = em;
      vis.wheels.base = base;
      if (paint2) vis.colors.paint2 = paint2;
    }
    if (t?.far) {
      const { part, em } = far ? t.far : t.now;
      vis.parts[1] = part;
      vis.emTrailer = em;
    }
  }

  workPart(kind, obj) {
    const key = `w:${kind}`;
    if (!this.mats.has(key)) this.mats.set(key, workMaterial(kind));
    return this.part(key, obj, workGeometry(kind, 'near'), workGeometry(kind, 'far'), this.mats.get(key), true, workShadow(kind));
  }

  part(key, obj, nearGeo, farGeo, material, work, shadow) {
    return {
      obj,
      near: this.batch(`n${key}`, nearGeo, material, work, true),
      far: this.batch(`f${key}`, farGeo, material, work, false),
      shadow,
    };
  }

  /** One instanced mesh for every contact shadow, drawn by the main view and the mirrors. */
  makeShadow() {
    const mesh = new THREE.InstancedMesh(contactShadowGeometry(), contactShadowMaterial(), START_CAPACITY);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    mesh.layers.set(LAYER_TRAFFIC);
    mesh.layers.enable(LAYER_TRAFFIC_MIRROR);
    this.scene.add(mesh);
    this.meshes++;
    this.shadow = { mesh, count: 0, capacity: START_CAPACITY };
  }

  remove(veh) {
    // nothing to release: a visual is a pose and a batch slot it no longer fills
    veh.vis = null;
  }

  /** The meshes your own eye sees (F-48: the tunnel's white goes behind them). */
  mainMeshes() {
    return [...this.batches.values()].map((b) => b.sets[MAIN].mesh);
  }

  // ---------------------------------------------------------------- batches
  /** One batch per key, created on first use. A near body never shows in a mirror: no mirror set. */
  batch(key, geometry, material, work, mainOnly) {
    const existing = this.batches.get(key);
    if (existing) return existing;
    const b = { key, material, work, night: null, capacity: START_CAPACITY, sets: [{ mesh: null, count: 0 }, { mesh: null, count: 0 }] };
    for (let s = MAIN; s <= (mainOnly ? MAIN : MIRROR); s++) {
      // one shell per mesh: the instance attributes live on the geometry, and each set writes its own
      const mesh = makeMesh(shellFor(geometry, work, b.capacity), material, b.capacity, s === MAIN ? LAYER_TRAFFIC : LAYER_TRAFFIC_MIRROR);
      b.sets[s].mesh = mesh;
      this.scene.add(mesh);
      this.meshes++;
    }
    this.batches.set(key, b);
    return b;
  }

  /**
   * Double a batch's instance buffers, keeping what this frame wrote. The meshes
   * themselves stay (only their instance attributes grow), so nothing in the
   * renderer has to be rebuilt.
   */
  grow(b) {
    const cap = b.capacity * 2;
    for (const set of b.sets) {
      const mesh = set.mesh;
      if (!mesh) continue;
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16);
      attr.setUsage(THREE.DynamicDrawUsage);
      attr.array.set(mesh.instanceMatrix.array);
      mesh.instanceMatrix = attr;
      if (mesh.instanceColor) {
        const c = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
        c.setUsage(THREE.DynamicDrawUsage);
        c.array.set(mesh.instanceColor.array);
        mesh.instanceColor = c;
      }
      for (const name of ['aLamp', 'aRoll', 'aPaint2']) {
        const old = mesh.geometry.getAttribute(name);
        if (!old) continue;
        const g = new THREE.InstancedBufferAttribute(new Float32Array(cap * old.itemSize), old.itemSize);
        g.setUsage(THREE.DynamicDrawUsage);
        g.array.set(old.array);
        mesh.geometry.setAttribute(name, g);
      }
    }
    b.capacity = cap;
  }

  // ---------------------------------------------------------------- per frame
  /** Reset the frame; the one-per-batch lamp states are set when the time changes. `cam`: where the view is (near and far bodies). */
  begin(night, cam = null) {
    if (cam) this.cam.set(cam.x, cam.y ?? 0, cam.z);
    if (this.shadow) this.shadow.count = 0;
    for (const b of this.batches.values()) {
      b.sets[MAIN].count = 0;
      b.sets[MIRROR].count = 0;
      if (b.night === night) continue;
      b.night = night;
      // head, running and marker lights, and the reflectors, are the same for every vehicle in a batch
      if (b.work) {
        const u = b.material.userData.work;
        u.uHead.value = night ? 1.3 : 0.8;
        u.uMarker.value = night ? 2.5 : 0;
        u.uReflect.value = night ? 0.25 : 0;
      } else {
        const u = b.material.userData.car;
        u.uHead.value = night ? 1.3 : 0.8;
        u.uDrl.value = night ? 2.2 : 5;
      }
    }
  }

  /** Write one posed vehicle into its batches. `near`: it is close enough for a mirror. */
  write(vis, night, brake, indL, indR, near) {
    const tail = (night ? 0.5 : 0) + (brake ? (night ? 1.5 : 4) : 0);
    const lamp = { tail, indL: indL ? 6 : 0, indR: indR ? 6 : 0, plate: vis.plate ?? 0, roll: vis.wheels.roll };
    const p = vis.front.position;
    const d = Math.hypot(p.x - this.cam.x, p.z - this.cam.z);
    vis.nearBody = vis.nearBody ? d < FAR_M : d < NEAR_M;
    for (const part of vis.parts) {
      // the main view takes the near or the far body; a mirror always the far one
      if (vis.nearBody) {
        this.place(part.near, part.obj, vis.colors, lamp, false);
        if (near) this.place(part.far, part.obj, vis.colors, lamp, true, MIRROR);
      } else this.place(part.far, part.obj, vis.colors, lamp, near);
      if (d < SHADOW_M) this.placeShadow(part);
    }
  }

  /** Write into the main set, and the mirror set too when `near`; `from` MIRROR writes only the mirror set. */
  place(b, obj, colors, lamp, near, from = MAIN) {
    const sets = near ? 2 : 1;
    if (b.sets[MAIN].count + 1 > b.capacity || (near && b.sets[MIRROR].count + 1 > b.capacity)) this.grow(b);
    obj.updateMatrix();
    const m4 = obj.matrix;
    for (let s = from; s < sets; s++) {
      const set = b.sets[s];
      const i = set.count++;
      const mesh = set.mesh;
      mesh.setMatrixAt(i, m4);
      if (!mesh.instanceColor) {
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(b.capacity * 3).fill(1), 3);
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      }
      const c = colors.paint, a = mesh.instanceColor.array;
      a[i * 3] = c.r;
      a[i * 3 + 1] = c.g;
      a[i * 3 + 2] = c.b;
      const l = mesh.geometry.getAttribute('aLamp').array;
      l[i * 4] = lamp.tail;
      l[i * 4 + 1] = lamp.indL;
      l[i * 4 + 2] = lamp.indR;
      l[i * 4 + 3] = lamp.plate;
      lamp.roll.toArray(mesh.geometry.getAttribute('aRoll').array, i * 3);
      if (b.work) {
        const c2 = colors.paint2, a2 = mesh.geometry.getAttribute('aPaint2').array;
        a2[i * 3] = c2.r;
        a2[i * 3 + 1] = c2.g;
        a2[i * 3 + 2] = c2.b;
      }
    }
  }

  /** The contact shadow follows the part's pose (height and pitch on ramps and flyovers). */
  placeShadow(part) {
    const sh = this.shadow;
    if (sh.count + 1 > sh.capacity) {
      const cap = sh.capacity * 2;
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16);
      attr.setUsage(THREE.DynamicDrawUsage);
      attr.array.set(sh.mesh.instanceMatrix.array);
      sh.mesh.instanceMatrix = attr;
      sh.capacity = cap;
    }
    const [w, l, z] = part.shadow;
    _s4.makeScale(w, 1, l).setPosition(0, 0, z);
    _m4.multiplyMatrices(part.obj.matrix, _s4);
    sh.mesh.setMatrixAt(sh.count++, _m4);
  }

  /** Upload what this frame wrote and hide the batches nothing used. */
  end() {
    if (this.shadow) {
      const sh = this.shadow;
      sh.mesh.count = sh.count;
      sh.mesh.visible = sh.count > 0;
      if (sh.count) markRange(sh.mesh.instanceMatrix, sh.count);
    }
    for (const b of this.batches.values()) {
      for (const set of b.sets) {
        const mesh = set.mesh;
        if (!mesh) continue;
        const n = set.count;
        mesh.count = n;
        mesh.visible = n > 0;
        if (!n) continue;
        markRange(mesh.instanceMatrix, n);
        if (mesh.instanceColor) markRange(mesh.instanceColor, n);
        markRange(mesh.geometry.getAttribute('aLamp'), n);
        markRange(mesh.geometry.getAttribute('aRoll'), n);
        if (b.work) markRange(mesh.geometry.getAttribute('aPaint2'), n);
      }
    }
  }

  /** How many instanced meshes (draw calls) the world costs, for a check or a report. */
  stats() {
    let used = 0, instances = 0;
    for (const b of this.batches.values()) {
      for (const set of b.sets) {
        if (!set.count) continue;
        used++;
        instances += set.count;
      }
    }
    return { batches: this.batches.size, meshes: this.meshes, usedMeshes: used, instances };
  }
}

/** Where the mirror set starts caring about a car: behind up to MIRROR_BEHIND, and a bit ahead. */
export function inMirrorRange(ds) {
  return ds > -MIRROR_BEHIND && ds < MIRROR_AHEAD;
}

/** Upload only the instances this frame wrote, not the whole capacity. */
function markRange(attr, count) {
  const size = attr.itemSize * count;
  if (attr.addUpdateRange) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, size);
  }
  attr.needsUpdate = true;
}
