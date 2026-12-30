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
// Usage: npm run carcheck
import { carGeometry, bodyExtent, carEmitters, lampAreas, CAR_SIGS, NEW_CAR_VARIANTS } from '../src/carBody.js';
import { FAR_CARS } from '../src/farCars.js';
import { workGeometry, workExtent, workEmitters, WORK_KINDS, HITCH } from '../src/workBody.js';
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
const WIDTH = { van: 'van', 'van:rack': 'van', 'van:far': 'van', 'van:far:rack': 'van', tractor: 'truck', rigid: 'rigid', 'trailer:caravan': 'caravan', bike: 'bike', farm: 'tractor', 'trailer:tipper': 'tractorcart' };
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
  if (k === 'rigid' && Math.abs(len - VARIANTS.rigid.len) > TOL) fails.push(`length ${len.toFixed(3)} vs ${VARIANTS.rigid.len}`);
  if (k === 'tractor' && Math.abs(ends.max.z - VARIANTS.truck.frontLen / 2) > TOL) fails.push(`front ${ends.max.z.toFixed(3)} vs ${VARIANTS.truck.frontLen / 2}`);
  if (k.startsWith('trailer:')) {
    const of = { 'trailer:caravan': 'caravan', 'trailer:tipper': 'tractorcart' }[k] || 'truck';
    const v = VARIANTS[of];
    const straight = v.frontLen / 2 - HITCH[of].hitchZ - ends.min.z;
    if (Math.abs(straight - v.len) > TOL) fails.push(`combination ${straight.toFixed(3)} vs ${v.len}`);
  }
  row(k, '', ends.min.z.toFixed(3), ends.max.z.toFixed(3), w.toFixed(3), wantW, body.max.y.toFixed(3), near, far, workEmitters(k).length);
  for (const f of fails) console.error(`  FAIL ${k}: ${f}`);
  bad += fails.length;
}
console.log(bad ? `\n${bad} failure(s).` : '\nAll bodies fit their sim sizes and triangle limits.');
process.exit(bad ? 1 : 0);
