// A roundabout's own pieces (F-65, F-31): the ring with its lines, red setts and
// raised island, the arms opening out to it, shark's teeth, splitter islands and
// masts. One drawing for an aansluiting's rings and for the N-road's.
//
// Headings as in roundabout.js: (sin h, cos h) in (x, z), growing to the left.
import * as THREE from 'three';
import { RING, SPLITTER, flare } from './junctionDrive.js';
import { groundQuad, mat } from './geo.js';

const TAU = Math.PI * 2;

/** Points on an arm: `d` metres out from the centre, `t` to the left looking out. */
export const armPoint = (c, h) => {
  const ux = Math.sin(h), uz = Math.cos(h);
  return (d, t, y) => [c.x + ux * d + uz * t, y, c.z + uz * d - ux * t];
};

/** What the road is made of: a bucket, and where `t` m across and `d` m along lie on its picture. */
const ASPHALT = { name: 'asphaltX', uv: (t, d) => [t / 16 + 0.35, d / 16] };

/** A strip of asphalt (or of `road`) along an arm from d0 to d1, `half(d)` wide either side. */
export function armAsphalt(bucket, P, half, d0, d1, y, road = ASPHALT) {
  const b = bucket(road.name), uv = road.uv;
  const n = Math.max(1, Math.ceil((d1 - d0) / 1.5));
  for (let i = 0; i < n; i++) {
    const a = d0 + ((d1 - d0) * i) / n, e = d0 + ((d1 - d0) * (i + 1)) / n;
    const wa = half(a), we = half(e);
    groundQuad(b, P(a, -wa, y), P(a, wa, y), P(e, we, y), P(e, -we, y), [uv(-wa, a), uv(wa, a), uv(we, e), uv(-we, e)]);
  }
}

/** Shark's teeth over an entering lane, from t0 to t1, pointing at the driver. `band`: on a dark strip, where the road is pale. */
export function teeth(bucket, P, d, t0, t1, y, band = false) {
  const mk = bucket('marking');
  if (band) groundQuad(bucket('connAsphalt'), P(d - 0.3, t0 - 0.2, y - 0.006), P(d - 0.3, t1 + 0.2, y - 0.006), P(d + 1, t1 + 0.2, y - 0.006), P(d + 1, t0 - 0.2, y - 0.006));
  const n = Math.max(2, Math.round((t1 - t0) / 0.75));
  const w = (t1 - t0) / n;
  for (let i = 0; i < n; i++) {
    const a = t0 + w * (i + 0.12), b = t0 + w * (i + 0.88), m = (a + b) / 2;
    groundQuad(mk, P(d, a, y), P(d, b, y), P(d + 0.7, m, y), P(d + 0.7, m, y));
  }
}

/**
 * arms: [{ h, half, off, inn, island, to }]: `off` the lanes' offset, `inn` cars
 * come in by it (teeth), `island` a splitter, `to` how far out its asphalt is
 * drawn here (its road takes over there). `road` is another surface than asphalt (F-48: the future's slabs).
 */
export function drawRing(bucket, c, arms, { masts = 4, road = ASPHALT } = {}) {
  const N = 48, y0 = c.y;
  const at = (r, a, y) => [c.x + Math.sin(a) * r, y, c.z + Math.cos(a) * r];
  const mk = bucket('marking'), kerb = bucket('kerb'), sett = bucket('sett'), grass = bucket('grass');
  const annulus = (r0, r1, y, b, skip = null, uv = 16) => {
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * TAU, a1 = ((i + 1) / N) * TAU;
      if (skip && skip((a0 + a1) / 2)) continue;
      const q = [[r0, a0], [r1, a0], [r1, a1], [r0, a1]];
      groundQuad(b, ...q.map(([r, a]) => at(r, a, y)), q.map(([r, a]) => [(Math.cos(a) * r) / uv, (Math.sin(a) * r) / uv]));
    }
  };
  if (road === ASPHALT) annulus(RING.rIsland, RING.rOuter, y0, bucket('asphaltX'));
  else {
    // (slabs go round with the ring: their joints point at its middle)
    const L = 90;
    for (let i = 0; i < N; i++) {
      const q = [[RING.rIsland, i], [RING.rOuter, i], [RING.rOuter, i + 1], [RING.rIsland, i + 1]];
      groundQuad(bucket(road.name), ...q.map(([r, k]) => at(r, (k / N) * TAU, y0)), q.map(([r, k]) => road.uv(r, (k / N) * L)));
    }
  }
  annulus(RING.rIsland, RING.rIsland + 0.15, y0 + 0.012, mk);
  // (the outer line stops where an arm opens onto the ring)
  const open = (a) => arms.some((m) => Math.abs(Math.atan2(Math.sin(a - m.h), Math.cos(a - m.h))) < Math.asin(Math.min(0.95, (flare(m.half, m.off, RING.rOuter) + 0.3) / RING.rOuter)));
  annulus(RING.rOuter - 0.15, RING.rOuter, y0 + 0.012, mk, open);
  annulus(RING.rApron, RING.rIsland, y0 + 0.03, sett);
  for (let i = 0; i < N; i++) { // the island itself, raised behind its kerb
    const a0 = (i / N) * TAU, a1 = ((i + 1) / N) * TAU;
    const A = at(RING.rApron, a0, y0 + 0.12), B = at(RING.rApron, a1, y0 + 0.12), C = [c.x, y0 + 0.12, c.z];
    groundQuad(grass, C, A, B, C);
    kerb.quad([B[0], y0 + 0.03, B[2]], [A[0], y0 + 0.03, A[2]], A, B, [0, 0], [1, 0], [1, 1], [0, 1]);
  }
  for (const m of arms) {
    const P = armPoint(c, m.h);
    const half = (d) => flare(m.half, m.off, d);
    armAsphalt(bucket, P, half, RING.rOuter - 0.6, m.to ?? 25, y0 - 0.004, road);
    // give-way teeth on the entering lane: the left half, looking out
    if (m.inn) teeth(bucket, P, RING.rOuter + 0.45, m.off ? 0.9 : -half(18.5) + 0.7, half(18.5) - 0.7, y0 + 0.014, road !== ASPHALT);
    if (m.island) {
      const S = SPLITTER, yT = y0 + S.y;
      const q = [P(S.d0, -S.w0, yT), P(S.d0, S.w0, yT), P(S.d1, S.w1, yT), P(S.d1, -S.w1, yT)];
      groundQuad(sett, ...q);
      for (let i = 0; i < 4; i++) {
        const A = q[i], B = q[(i + 1) % 4];
        kerb.quad([A[0], y0, A[2]], [B[0], y0, B[2]], B, A, [0, 0], [1, 0], [1, 1], [0, 1]);
        kerb.quad([B[0], y0, B[2]], [A[0], y0, A[2]], A, B, [0, 0], [1, 0], [1, 1], [0, 1]);
      }
    }
  }
  // masts over the ring, in the widest gaps between the arms
  const hs = arms.map((m) => ((m.h % TAU) + TAU) % TAU).sort((a, b) => a - b);
  const gaps = hs.map((h, i) => ({ h, w: ((hs[(i + 1) % hs.length] - h + TAU) % TAU) || TAU })).sort((a, b) => b.w - a.w);
  for (const g of gaps.slice(0, masts)) {
    const a = g.h + g.w / 2;
    const b = at(RING.rOuter + 3, a, y0), l = at(RING.rOuter + 1.1, a, y0), arm = at(RING.rOuter + 2, a, y0);
    bucket('post').addGeo(new THREE.CylinderGeometry(0.09, 0.12, 7.4, 6), mat(b[0], y0 + 3.7, b[2], 0));
    bucket('steel').addGeo(new THREE.BoxGeometry(0.12, 0.12, 2.0), mat(arm[0], y0 + 7.35, arm[2], a));
    bucket('lampHead').addGeo(new THREE.BoxGeometry(0.3, 0.16, 0.55), mat(l[0], y0 + 7.2, l[2], a));
    const q = at(RING.rOuter - 2, a, y0 + 0.03), R = 13;
    bucket('pool').quad([q[0] - R, q[1], q[2] + R], [q[0] + R, q[1], q[2] + R], [q[0] + R, q[1], q[2] - R], [q[0] - R, q[1], q[2] - R], [0, 0], [1, 0], [1, 1], [0, 1]);
  }
}
