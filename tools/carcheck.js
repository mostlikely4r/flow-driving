// F-67: the new car bodies against the sim's sizes and the triangle limits.
// Every passenger variant (and the caravan's tow car), plain and lowered: the
// body's length and width (front and rear bulge included, mirrors left out)
// must be the length and width in src/variants.js to within 2 cm; the near
// body (wheels and all) stays under 6,000 triangles, the far one under 1,200.
// Usage: npm run carcheck
import { carGeometry, bodyExtent, carEmitters, CAR_SIGS, NEW_CAR_VARIANTS } from '../src/carBody.js';
import { VARIANTS } from '../src/variants.js';

const TOL = 0.02, NEAR_MAX = 6000, FAR_MAX = 1200;
let bad = 0;
const row = (...a) => console.log(a.map((x) => String(x).padEnd(10)).join(''));
row('variant', 'low', 'length', 'want', 'width', 'want', 'height', 'near', 'far', 'emitters');
for (const v of NEW_CAR_VARIANTS) {
  for (const low of v === 'caravan' ? [false] : [false, true]) {
    const b = bodyExtent(v, low);
    const len = b.max.z - b.min.z, w = b.max.x - b.min.x;
    const wantL = v === 'caravan' ? 4.7 : VARIANTS[v].len, wantW = VARIANTS[v === 'caravan' ? 'estate' : v].width;
    const near = carGeometry(v, low, 'near').index.count / 3, far = carGeometry(v, low, 'far').index.count / 3;
    const ems = (v === 'caravan' ? ['std'] : CAR_SIGS).map((s) => carEmitters(v, low, s).length);
    const fails = [];
    if (Math.abs(len - wantL) > TOL) fails.push(`length ${len.toFixed(3)} vs ${wantL}`);
    if (Math.abs(w - wantW) > TOL) fails.push(`width ${w.toFixed(3)} vs ${wantW}`);
    if (near > NEAR_MAX) fails.push(`near ${near} > ${NEAR_MAX}`);
    if (far > FAR_MAX) fails.push(`far ${far} > ${FAR_MAX}`);
    if (Math.abs(b.max.z + b.min.z) > TOL) fails.push(`not centred: ${((b.max.z + b.min.z) / 2).toFixed(3)}`);
    row(v, low ? 'low' : '', len.toFixed(3), wantL, w.toFixed(3), wantW, b.max.y.toFixed(3), near, far, ems.join('/'));
    for (const f of fails) console.error(`  FAIL ${v}${low ? ' low' : ''}: ${f}`);
    bad += fails.length;
  }
}
console.log(bad ? `\n${bad} failure(s).` : '\nAll bodies fit their sim sizes and triangle limits.');
process.exit(bad ? 1 : 0);
