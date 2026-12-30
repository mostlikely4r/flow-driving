// F-67: the vehicle bodies against the sim's sizes and the triangle limits.
// Every passenger variant (and the caravan's tow car), plain and lowered: the
// body's length and width (front and rear bulge included, mirrors left out)
// must be the length and width in src/variants.js to within 2 cm; the near
// body (wheels and all) stays under 6,000 triangles, the far one under 1,200.
// Slice 2, the work bodies: a van's and a rigid's length and width, a tractor's
// front, and a lorry's and a caravan combination's length standing straight
// (front, hitch and trailer) against variants.js to within 2 cm; no body wider
// than its variant; each part under 6,000 triangles near and 1,200 far.
// F-48: the future's cars and container van are held to the same sizes, and every lamp that
// tells you something (brake, indicator) is at least as large as on the present body.
// Slice 2B: so are its lorries, straight and in one line with their trailers; and a vehicle in traffic, the
// same one in a crash and `kindsOf` always agree on its bodies, for every load and every number plate.
// Usage: npm run carcheck
import { carGeometry, bodyExtent, carEmitters, lampAreas, CAR_SIGS, NEW_CAR_VARIANTS } from '../src/carBody.js';
import { FAR_CARS } from '../src/farCars.js';
import * as THREE from 'three';
import { workGeometry, workExtent, workEmitters, workLampAreas, kindsOf, WORK_KINDS, HITCH } from '../src/workBody.js';
import { createVehicleVisual, lampSig, farPaint2, isCamper, pickVehicleLook } from '../src/vehicles.js';
import { mulberry32 } from '../src/util.js';
import { VehicleInstances } from '../src/vehicleInstances.js';
import { VARIANTS } from '../src/variants.js';

const TOL = 0.02, NEAR_MAX = 6000, FAR_MAX = 1200;
let bad = 0;
const row = (...a) => console.log(a.map((x, i) => String(x).padEnd(i ? 10 : 16)).join(''));
row('variant', 'low', 'length', 'want', 'width', 'want', 'height', 'near', 'far', 'emitters');
for (const body of [...NEW_CAR_VARIANTS, ...FAR_CARS]) {
  const v = body.replace('far:', '');
  for (const low of v === 'caravan' ? [false] : [false, true]) {
    const b = bodyExtent(body, low);
    const len = b.max.z - b.min.z, w = b.max.x - b.min.x;
    const wantL = v === 'caravan' ? 4.7 : VARIANTS[v].len, wantW = VARIANTS[v === 'caravan' ? 'estate' : v].width;
    const near = carGeometry(body, low, 'near').index.count / 3, far = carGeometry(body, low, 'far').index.count / 3;
    const ems = (v === 'caravan' ? ['std'] : CAR_SIGS).map((s) => carEmitters(body, low, s).length);
    const fails = [];
    if (Math.abs(len - wantL) > TOL) fails.push(`length ${len.toFixed(3)} vs ${wantL}`);
    if (Math.abs(w - wantW) > TOL) fails.push(`width ${w.toFixed(3)} vs ${wantW}`);
    if (near > NEAR_MAX) fails.push(`near ${near} > ${NEAR_MAX}`);
    if (far > FAR_MAX) fails.push(`far ${far} > ${FAR_MAX}`);
    if (Math.abs(b.max.z + b.min.z) > TOL) fails.push(`not centred: ${((b.max.z + b.min.z) / 2).toFixed(3)}`);
    if (body !== v) for (const s of CAR_SIGS) for (const [k, now, far] of lampAreas(v, body, s)) if (far < now - 1e-6) fails.push(`${s}: the ${k} lamp is ${far.toFixed(4)} m2, was ${now.toFixed(4)}`);
    row(body, low ? 'low' : '', len.toFixed(3), wantL, w.toFixed(3), wantW, b.max.y.toFixed(3), near, far, ems.join('/'));
    for (const f of fails) console.error(`  FAIL ${body}${low ? ' low' : ''}: ${f}`);
    bad += fails.length;
  }
}

console.log('');
row('kind', '', 'from z', 'to z', 'width', 'want', 'height', 'near', 'far', 'emitters');
// today's body of each far one: its lamps are never smaller
const TODAY = { 'van:far': 'van', 'van:far:rack': 'van:rack', 'van:far:camper': 'van:camper', 'tractor:far': 'tractor', 'tractor:low': 'tractor', 'rigid:far': 'rigid', 'trailer:far:five': 'trailer:box', 'trailer:far:four': 'trailer:box', 'trailer:far:low': 'trailer:curtain', 'trailer:far:tank': 'trailer:reefer' };
const WIDTH = { van: 'van', 'van:rack': 'van', 'van:camper': 'van', 'van:far': 'van', 'van:far:rack': 'van', 'van:far:camper': 'van', tractor: 'truck', rigid: 'rigid', 'rigid:far': 'rigid', 'trailer:caravan': 'caravan', bike: 'bike', farm: 'tractor', 'trailer:tipper': 'tractorcart' };
for (const k of WORK_KINDS) {
  const { body, ends } = workExtent(k);
  if (k === 'bike') { // (all small parts, and legs the shader places: its whole box)
    const p = workGeometry(k, 'near').attributes, box = ends;
    for (let i = 0; i < p.position.count; i++) if (p.aPart.getX(i) < 8) body.expandByPoint(box.min.clone().fromBufferAttribute(p.position, i));
    box.copy(body);
  }
  const w = body.max.x - body.min.x, wantW = VARIANTS[WIDTH[k] || 'truck'].width;
  const near = workGeometry(k, 'near').index.count / 3, far = workGeometry(k, 'far').index.count / 3;
  const fails = [];
  if (w > wantW + TOL) fails.push(`width ${w.toFixed(3)} > ${wantW}`);
  if (near > NEAR_MAX) fails.push(`near ${near} > ${NEAR_MAX}`);
  if (far > FAR_MAX) fails.push(`far ${far} > ${FAR_MAX}`);
  // lengths: what the sim knows of each
  const len = ends.max.z - ends.min.z;
  if (k.startsWith('van') && Math.abs(len - VARIANTS.van.len) > TOL) fails.push(`length ${len.toFixed(3)} vs ${VARIANTS.van.len}`);
  if (k.startsWith('rigid') && Math.abs(len - VARIANTS.rigid.len) > TOL) fails.push(`length ${len.toFixed(3)} vs ${VARIANTS.rigid.len}`);
  if (k.startsWith('tractor') && Math.abs(ends.max.z - VARIANTS.truck.frontLen / 2) > TOL) fails.push(`front ${ends.max.z.toFixed(3)} vs ${VARIANTS.truck.frontLen / 2}`);
  if (k.startsWith('trailer:')) {
    const of = { 'trailer:caravan': 'caravan', 'trailer:tipper': 'tractorcart' }[k] || 'truck';
    const v = VARIANTS[of];
    const straight = v.frontLen / 2 - HITCH[of].hitchZ - ends.min.z;
    if (Math.abs(straight - v.len) > TOL) fails.push(`combination ${straight.toFixed(3)} vs ${v.len}`);
  }
  if (k.includes(':far') || k.endsWith(':low')) {
    if (!TODAY[k]) fails.push('no body of today to hold its lamps to');
    else {
      const was = workLampAreas(TODAY[k]), is = workLampAreas(k);
      for (const [l, m2] of Object.entries(was)) if (!((is[l] || 0) >= m2 - 1e-6)) fails.push(`the ${l} lamp is ${(is[l] || 0).toFixed(4)} m2, was ${m2.toFixed(4)}`);
    }
  }
  row(k, '', ends.min.z.toFixed(3), ends.max.z.toFixed(3), w.toFixed(3), wantW, body.max.y.toFixed(3), near, far, workEmitters(k).length);
  for (const f of fails) console.error(`  FAIL ${k}: ${f}`);
  bad += fails.length;
}

// F-48: one vehicle, one set of bodies. What traffic wears (vehicleInstances.js) and what crashes (vehicles.js) is
// asked of the drawn things themselves, in a page without a screen.
const blank = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'canvas' ? { width: 1, height: 1 } : blank), set: () => true, apply: () => blank });
globalThis.document ??= { createElement: () => ({ getContext: () => blank }) };
const inst = new VehicleInstances(new THREE.Scene());
const kindOf = (part) => part.near.key.replace(/^nw:/, '');
let pairs = 0;
const seen = new Set();
for (const variant of Object.keys(VARIANTS)) for (const lights of variant === 'van' ? ['std', 'rack'] : ['std']) for (const load of variant === 'truck' ? ['box', 'curtain', 'reefer'] : [null]) for (let plate = 0; plate < 16; plate++) {
  // (the draw that gives this load: the pick itself comes from pickVehicleLook)
  let n = 0;
  const at = { box: 0.1, curtain: 0.6, reefer: 0.95 }[load] ?? 0.5, rng = () => (n++ === 1 ? at : 0.5);
  const veh = { variant, id: plate }, vis = inst.add(veh, lights === 'rack' ? { color: 0xffffff, lights } : null, rng);
  if (load && vis.pick.trailerKind !== load) { console.error(`  FAIL ${variant}: asked for ${load}, got ${vis.pick.trailerKind}`); bad++; }
  const camper = !!vis.camper;
  for (const far of [false, true, false]) {
    inst.wear(vis, far);
    const want = kindsOf(variant, lampSig(variant, lights), vis.pick, vis.plate, far, camper);
    const solo = createVehicleVisual(variant, () => 0.5, { pick: vis.pick, plate: vis.plate, lights, far, camper });
    const drawn = { front: vis.parts[0].near.key.startsWith('nc:') ? null : kindOf(vis.parts[0]), trailer: vis.parts[1] ? kindOf(vis.parts[1]) : null };
    for (const p of ['front', 'trailer']) {
      if (drawn[p] !== want[p] || solo.kinds[p] !== want[p]) { console.error(`  FAIL ${variant} plate ${plate}${far ? ' far' : ''}: ${p} ${drawn[p]} in traffic, ${solo.kinds[p]} in a crash, wants ${want[p]}`); bad++; }
      if (want[p]) seen.add(want[p]);
    }
    if (vis.emTrailer.length !== solo.emTrailer.length || vis.emFront.length !== solo.emFront.length) { console.error(`  FAIL ${variant} plate ${plate}: other glows in a crash`); bad++; }
    // the second paint too, or a crash would change the colour of the load
    if (want.front) {
      const c = new THREE.Color(far ? farPaint2(variant, lampSig(variant, lights), vis.pick, vis.plate, camper) : vis.pick.paint2 ?? vis.pick.color).getHex();
      const s = solo.frontMat.userData.work.uPaint2.value.getHex();
      if (vis.colors.paint2.getHex() !== c || s !== c) { console.error(`  FAIL ${variant} plate ${plate}${far ? ' far' : ''}: second paint ${vis.colors.paint2.getHexString()} in traffic, ${s.toString(16)} in a crash`); bad++; }
    }
    pairs++;
  }
}
// F-48 build C: the camper in both worlds. One ordinary van in eight; no other van changes its draw or its colour;
// the same one comes out; its lamps are at least the van's, and the bicycles hang clear of them.
{
  const fails = [];
  let n = 0;
  for (let id = 0; id < 800; id++) if (isCamper('van', null, id)) n++;
  if (n !== 100) fails.push(`isCamper('van', null, id) is true ${n} times over 0-799, wants 100`);
  for (const id of [3, 11, -5]) if (!isCamper('van', null, id)) fails.push(`id ${id} is no camper`);
  if (isCamper('van', { lights: 'std' }, 3) || isCamper('van', { color: 0xffffff }, 11)) fails.push('a van with a look became a camper');
  for (const v of Object.keys(VARIANTS)) if (v !== 'van' && isCamper(v, null, 3)) fails.push(`${v} became a camper`);
  const draws = (camper) => {
    const rng = mulberry32(1234), p = pickVehicleLook('van', rng, camper ? { camper: true } : {});
    return { p, next: rng() };
  };
  const a = draws(false), b = draws(true);
  if (a.next !== b.next) fails.push(`the rng is ${b.next} after a camper draw, ${a.next} without`);
  if (b.p.color !== 0xecebe4) fails.push(`the camper's colour is ${b.p.color.toString(16)}, wants ecebe4`);
  if (b.p.paint2 !== a.p.paint2) fails.push('the camper drew another stripe colour');
  for (const id of [3, 11]) {
    const pick = draws(true).p;
    for (const far of [false, true]) {
      const k = kindsOf('van', 'std', pick, id % 16, far, true).front, want = far ? 'van:far:camper' : 'van:camper';
      if (k !== want) fails.push(`camper id ${id}${far ? ' far' : ''} is ${k}, wants ${want}`);
    }
    if (farPaint2('van', 'std', pick, id % 16, true) !== pick.paint2) fails.push(`camper id ${id} changes its second paint in the far land`);
  }
  const vL = workLampAreas('van');
  for (const k of ['van:camper', 'van:far:camper']) {
    const is = workLampAreas(k);
    for (const [l, m2] of Object.entries(vL)) {
      if (!l.endsWith(' tail') && !l.endsWith(' ind')) continue;
      if (!((is[l] || 0) >= m2 - 1e-6)) fails.push(`${k}: the ${l} lamp is ${(is[l] || 0).toFixed(4)} m2, the van's is ${m2.toFixed(4)}`);
    }
    const floor = k === 'van:camper' ? 1.0 : 1.3;
    for (const lod of ['near', 'far']) {
      const p = workGeometry(k, lod).attributes.position;
      for (let i = 0; i < p.count; i++) if (p.getZ(i) < -2.97 && p.getY(i) < floor) { fails.push(`${k} ${lod}: a bicycle vertex at y ${p.getY(i).toFixed(3)}, below ${floor}`); break; }
    }
  }
  for (const f of fails) console.error(`  FAIL camper: ${f}`);
  bad += fails.length;
}
for (const k of WORK_KINDS) if (!seen.has(k)) { console.error(`  FAIL ${k}: no vehicle ever wears it`); bad++; }
console.log(`\n${pairs} vehicles wear the same bodies in traffic and in a crash.`);
console.log(bad ? `\n${bad} failure(s).` : '\nAll bodies fit their sim sizes and triangle limits.');
process.exit(bad ? 1 : 0);
