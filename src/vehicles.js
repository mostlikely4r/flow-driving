// Vehicle looks and solo visuals (F-67). The bodies themselves are built elsewhere:
// passenger cars (and the caravan's tow car) in carBody.js; vans, lorries, their
// trailers and the caravan in workBody.js. Traffic is drawn instanced
// (vehicleInstances.js); this file holds the paint and trailer picks every vehicle
// draws, and the solo visual (ordinary meshes) for the player's car and the cast
// viewer, whose lamps are driven through `vis.mats`.
// Model space: +Z forward, +Y up, +X = LEFT side of the vehicle.
import * as THREE from 'three';
import { VARIANTS } from './variants.js';
import { pickWeighted } from './util.js';
import { NEW_CAR_VARIANTS, makeSoloCar, carEmitters } from './carBody.js';
import { farBody } from './farCars.js';
import { kindsOf, makeSoloWork, workEmitters, HITCH } from './workBody.js';

/** Passenger cars (and the caravan's tow car) have a car body; the rest a work body. */
export function isCar(variant) {
  return NEW_CAR_VARIANTS.has(variant);
}

/** The lamp signature a variant really builds with: a car's own, the van's rack, else std. */
export function lampSig(variant, sig) {
  if (isCar(variant) && variant !== 'caravan') return sig || 'std';
  return variant === 'van' && sig === 'rack' ? 'rack' : 'std';
}

const CAR_COLORS = [
  [0x8d9296, 16], // silver
  [0x5b5f63, 13], // grey
  [0x1a1b1d, 17], // black
  [0xe9eaea, 18], // white
  [0x1d2b4d, 9], // dark blue
  [0x2e5aa8, 5], // blue
  [0x8e1c1c, 6], // red
  [0x274030, 2], // dark green
  [0x7a6a55, 3], // beige/brown
  [0xb84f1a, 1.5], // orange
  [0x3f6f7a, 2], // petrol
  [0xc9b98f, 1.5], // champagne
];
const TRUCK_CAB = [[0xf2f2f2, 30], [0xa51c1c, 10], [0x1f3d7a, 10], [0x1a1a1a, 8], [0x8a9096, 8], [0x2f6b3a, 3], [0xe0a020, 8]];
const TRAILER = [[0xeeeeee, 35], [0x9aa0a6, 12], [0x1f4f9a, 8], [0x8f1f1f, 6], [0x2f6b3a, 5], [0xe8b020, 4], [0x333538, 6], [0xd06a1a, 3]];
const CARAVAN = [[0xf2efe6, 6], [0xe8e4d8, 3], [0xdcd8cc, 2]];
const VAN_STRIPE = [[0x1f5fbf, 3], [0xe0661a, 2], [0x2f8a3c, 2], [0xb3202a, 2], [0x1a1b1d, 1]];
// (F-31, the parallel road's) jackets, tractors and what they pull
const JACKET = [[0x24364f, 5], [0x1c1d20, 5], [0x8c2f28, 2], [0x3f5a3c, 3], [0xc7a13a, 2], [0xb8bcbf, 2], [0x6a4a6e, 1]];
const TRACTOR = [[0x2a6b2c, 5], [0xa3211c, 3], [0x1d4f96, 3], [0x4d5a31, 1]];
const TIPPER = [[0x7a2a1c, 3], [0x2f5a33, 3], [0x8a8c86, 2]];
const TRUCK_TRAILERS = [['box', 4], ['curtain', 4], ['reefer', 2]];

// F-48: the containers and boxes of the future's vans and lorries, by number plate (no draw from anyone's rng)
const FAR_BOX = [0x2f6f9f, 0xd4d2c8, 0xb0843a, 0x5b7a58, 0x8e3f36, 0x87929a, 0xa9a6cf, 0xd4d2c8];
const FAR_TANK = 0xdde2e5;
/** F-48 build C: one ordinary van in eight (id ≡ 3 mod 8) is the holiday camper; a van with a look never is. */
export const isCamper = (variant, look, id) => variant === 'van' && !look && ((id % 8) + 8) % 8 === 3;

/** The second paint in the far land: a van's firm's colour if it has one, a container's, or the milk tank's. */
export function farPaint2(variant, sig, pick, plate, camper = false) {
  if (camper) return pick.paint2;
  if (variant === 'truck' && pick.trailerKind === 'reefer') return FAR_TANK;
  if (variant === 'truck' || variant === 'rigid') return FAR_BOX[plate % FAR_BOX.length];
  return variant === 'van' && sig !== 'rack' ? FAR_BOX[plate % FAR_BOX.length] : pick.paint2 ?? pick.color;
}

/**
 * Paint and trailer picks for one vehicle: the body colour, the second paint
 * (trailer body, rigid box, van stripe, caravan), the trailer kind and whether
 * the paint is flat instead of clearcoated. The rng draws are in the order they
 * always were, so a scene keeps the colours it had.
 */
export function pickVehicleLook(variant, rng, opts = {}) {
  // always draw the body colour, even when a look overrides it: that keeps the
  // rng stream per vehicle exactly what it was before the look was applied
  const rolled = pickWeighted(rng, variant === 'truck' || variant === 'rigid' ? TRUCK_CAB : CAR_COLORS);
  const farm = variant === 'tractor' || variant === 'tractorcart';
  const color = opts.color ?? (farm ? pickWeighted(rng, TRACTOR) : opts.camper ? 0xecebe4 : rolled);
  const flatPaint = variant === 'truck' || variant === 'rigid' || variant === 'van';
  let paint2 = null;
  let trailerKind = null;
  if (variant === 'truck') {
    trailerKind = pickWeighted(rng, TRUCK_TRAILERS);
    paint2 = pickWeighted(rng, TRAILER);
  } else if (variant === 'rigid') {
    paint2 = pickWeighted(rng, TRAILER);
  } else if (variant === 'van') {
    // company stripe (only on the bestelbus)
    paint2 = pickWeighted(rng, VAN_STRIPE);
  } else if (variant === 'caravan') {
    trailerKind = 'caravan';
    paint2 = pickWeighted(rng, CARAVAN);
  } else if (variant === 'bike') paint2 = pickWeighted(rng, JACKET);
  else if (farm) {
    paint2 = variant === 'tractorcart' ? pickWeighted(rng, TIPPER) : 0xd8d8d2;
    if (variant === 'tractorcart') trailerKind = 'tipper';
  }
  return { color, paint2, trailerKind, flatPaint };
}

// The lamp states of a solo visual: never drawn, only read by its material.
function lampState() {
  return new THREE.MeshStandardMaterial({ emissiveIntensity: 0 });
}

/** The state of a vehicle's wheels (F-36), kept by TrafficView.pose; `roll` is what the shader reads (carBody.js). */
export function wheelState(geometry) {
  return { roll: new THREE.Vector3(), base: geometry.userData.wheelbase, x: 0, z: 0, yaw: 0, init: false };
}

/**
 * Build a solo vehicle visual: ordinary meshes, a root group with the front body
 * (and the trailer), and `mats` whose emissiveIntensity drives the lamps.
 * `opts.far`: the body it has in the far land (F-48), if it has one.
 */
export function createVehicleVisual(variant, rng, opts = {}) {
  const mats = { head: lampState(), tail: lampState(), indL: lampState(), indR: lampState(), marker: lampState(), drl: lampState() };
  // (`pick`: what an instanced one already drew, so that it stays the same car: F-70)
  const v = opts.pick || pickVehicleLook(variant, rng, opts);
  const plate = opts.plate ?? 0;
  const roll = new THREE.Vector3(), lean = new THREE.Vector2(); // (lean: how far the body pitches and rolls over its wheels)
  const root = new THREE.Group();
  const car = isCar(variant), far = !!opts.far, camper = !!opts.camper;
  const kinds = kindsOf(variant, lampSig(variant, opts.lights), v, plate, far, camper);
  const paint2 = far ? farPaint2(variant, lampSig(variant, opts.lights), v, plate, camper) : v.paint2 ?? v.color;
  let made, emFront;
  if (car) {
    const low = !!opts.low && variant !== 'caravan';
    const sig = lampSig(variant, opts.lights);
    const body = (far && farBody(variant)) || variant;
    made = makeSoloCar(body, low, sig, { color: v.color, lamps: mats, plate, roll, lean });
    emFront = carEmitters(body, low, sig);
  } else {
    made = makeSoloWork(kinds.front, { color: v.color, paint2, lamps: mats, plate, roll });
    emFront = workEmitters(kinds.front);
  }
  const front = made.group;
  front.rotation.order = 'YXZ';
  root.add(front);
  let trailer = null, emTrailer = [], hitch = { hitchZ: 0, axleDist: 0 };
  if (kinds.trailer) {
    trailer = makeSoloWork(kinds.trailer, { color: v.color, paint2, lamps: mats, plate, roll }).group;
    trailer.rotation.order = 'YXZ';
    root.add(trailer);
    emTrailer = workEmitters(kinds.trailer);
    hitch = HITCH[variant] || HITCH.truck;
  }
  return {
    variant,
    kinds, // the work bodies it is made of (null: a car, or no trailer)
    root,
    front,
    trailer,
    mats,
    emFront,
    emTrailer,
    hitchZ: hitch.hitchZ,
    axleDist: hitch.axleDist,
    meta: VARIANTS[variant],
    axle: new THREE.Vector3(),
    axleInit: false,
    wheels: { ...wheelState(made.body.geometry), roll, lean },
    blink: 0,
    look: null,
    isCar: car,
    frontMat: made.material,
  };
}

/** Repaint a (possibly pooled) solo visual for a look from archetypes.js. */
export function applyLook(vis, look) {
  vis.look = look;
  if (!look) return;
  vis.frontMat.color.setHex(look.color);
  if (vis.isCar) vis.frontMat.userData.car.uTint.value = look.tint ? 1 : 0;
}

export function setLayerRecursive(obj, layer) {
  obj.traverse((o) => o.layers.set(layer));
}
