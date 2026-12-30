// F-68: what grows beside the road, without any rendering: the belts on the banks
// of an enclosed stretch, the willows, poplar rows and reeds of the open polder,
// and the low tree lines far out that the haze mostly swallows. `scenery.js` asks
// per chunk and hands the list to `trees.js`; `npm run landtest` asks the same.
import { CONFIG } from './config.js';
import { mulberry32 } from './util.js';
import { pavementEdge } from './layout.js';
import { inJunction, inSplitZone, overpassS } from './junctions.js';
import { nearTunnel, toPortal, toDyke, tunnelAt } from './tunnel.js';
import { landmarksNear, relicsNear, onLandmark } from './landmarks.js';
import { landRow, rowH, noise1, estatesNear, ditchS, parcelHash, FAR_Y } from './land.js';

export const PLANT_CHUNK = 200;
const FIRST_ROW = 18.6; // no trunk closer to the asphalt than this

/** Is (s, lat) on an estate's grounds, widened by margin? */
export function onEstate(s, lat, margin = 0) {
  for (const e of estatesNear(s - margin, s + margin)) {
    if (Math.sign(lat) !== e.sg) continue;
    const d = Math.abs(lat);
    if (s > e.sA - margin && s < e.sB + margin && d > e.d0 - 47 - margin && d < e.dMax + 12 + margin) return true;
  }
  return false;
}

/** F-48: ground the tunnels keep free: the tubes, the dykes with their approach, and the hills' feet. */
export function tunnelKeeps(s, d, kind = null) {
  if (tunnelAt(s)) return true;
  const u = toPortal(s);
  if (u === Infinity) return false;
  if (toDyke(s) < Infinity) return u < 60 || (d < 145 && u < (kind === 'reed' ? 600 : 240));
  return u < 110 && d < 190;
}

/**
 * The plants of [s0, s1]: [{ s, lat, y, kind, scale, rot, shade }].
 * `road` gives the bend; `blocked(s, lat)` says where a split keeps its ground.
 */
export function plantsFor(s0, s1, { road, blocked = null, salt = 0, n = undefined, rails = null }) {
  const E = pavementEdge(n);
  const out = [];
  const smp = {};
  const marks = [...landmarksNear(s0 - 400, s1 + 700, { road, salt, n, rails }), ...relicsNear(s0 - 400, s1 + 700, { road, salt, n })];
  const tracks = rails ? rails.near(s0 - 1500, s1 + 1500, salt) : []; // (F-49)
  for (const sg of [1, -1]) {
    const rng = mulberry32((Math.round(s0) * 7919 + (CONFIG.seed | 0) * 131 + salt * 104729 + (sg > 0 ? 17 : 91)) >>> 0);
    const put = (s, d, kind, scale, shade = 1) => {
      const lat = sg * (E + d);
      if (s < s0 || s >= s1) return;
      if (inJunction(s, lat, kind === 'reed' ? 6 : 25) || onEstate(s, lat, 6)) return;
      if (blocked && blocked(s, lat)) return;
      if (tunnelKeeps(s, d, kind)) return;
      if (marks.length && onLandmark(marks, s, sg, d)) return; // (a landmark's grounds, and the view of a low one)
      if (tracks.length && sg < 0) {
        const w = road.toWorld(s, lat, {});
        if (tracks.some((st) => st.within(w.x, w.z, kind === 'reed' ? 9 : 25))) return;
      }
      const y = d > 340 ? FAR_Y : rowH(landRow(s, sg, salt), d);
      out.push({ s, lat, y, kind, scale, rot: rng() * Math.PI * 2, shade });
    };
    const viaductNear = (s, m) => {
      for (const K of [Math.floor(s / 1000) - 1, Math.floor(s / 1000), Math.floor(s / 1000) + 1]) {
        const o = overpassS(K);
        if (o != null && Math.abs(s - o) < m) return true;
      }
      return false;
    };

    // ---- the belt on the bank: bushes in front, trees behind, dark between the trunks
    for (let s = s0; s < s1; s += 2.5) {
      const enc = landRow(s, sg, salt).enc;
      if (enc <= 0.05) continue;
      const grow = 0.45 + 0.55 * enc; // young stuff first where the belt begins
      // inside a bend the belt stands back, so it hides no car or sign that shows today
      const k = road.sample(s, smp).k || 0;
      const back = sg * k < 0 ? Math.max(FIRST_ROW, 52800 * Math.abs(k) - 4) : FIRST_ROW;
      const front = back + 2.2 * noise1(s, 37, 60 + sg);
      const thick = noise1(s, 46, 62 + sg, salt); // uneven: glades and thickets
      const p = enc * (thick < 0.2 ? 0.25 : 1);
      const j = () => (rng() - 0.5) * 2.2;
      const tree = () => (rng() < 0.45 + 0.4 * (noise1(s, 210, 64 + sg, salt) - 0.5) ? 'ash' : 'oak');
      if (rng() < 0.62 * p) put(s + j(), front + rng() * 3.2, 'bush', (0.65 + rng() * 0.75) * grow);
      if (rng() < 0.36 * p) put(s + j(), front + 4.5 + rng() * 4, tree(), (0.68 + rng() * 0.34) * grow);
      if (rng() < 0.36 * p) put(s + j(), front + 11 + rng() * 5, tree(), (0.85 + rng() * 0.35) * grow);
      if (rng() < 0.32 * p) put(s + j(), front + 19 + rng() * 7, rng() < 0.12 ? 'poplar' : tree(), (0.9 + rng() * 0.35) * grow);
      if (rng() < 0.85 * enc) put(s + j(), front + 10 + rng() * 14, 'bush', (1.25 + rng() * 0.7) * grow, 0.62);
    }

    // ---- the open polder: along the field ditches, square to the road
    for (let q = Math.floor(s0 / 90) - 2; q * 90 < s1 + 60; q++) {
      const sD = ditchS(q, sg, salt);
      if (sD < s0 - 12 || sD > s1 + 12) continue;
      if (landRow(sD, sg, salt).enc > 0.02 || viaductNear(sD, 40)) continue;
      const use = parcelHash(q, sg, 1, salt), z = parcelHash(q, sg, 2, salt);
      if (use < 0.24) { // pollard willows by the water
        for (let d = 24 + z * 22; d < 90 + z * 90; d += 9 + rng() * 2) if (rng() < 0.9) put(sD + 2.6 + (rng() - 0.5), d, 'willow', 0.85 + rng() * 0.35);
      } else if (use < 0.33) { // poplars along a farm road
        for (let d = 34 + z * 25; d < 285; d += 8) if (rng() < 0.96) put(sD + 5 + (rng() - 0.5) * 0.7, d + (rng() - 0.5), 'poplar', 0.85 + rng() * 0.25);
      }
      if (parcelHash(q, sg, 3, salt) < 0.6) for (let d = 17; d < 70; d += 1.4) if (rng() < 0.35) put(sD + (rng() < 0.5 ? -0.9 : 0.9), d, 'reed', 0.6 + rng() * 0.4);
    }

    // ---- reeds along the road's own ditch, in patches
    for (let s = s0; s < s1; s += 1.3) {
      const w = noise1(s, 34, 66 + sg, salt);
      if (w < 0.48) continue;
      if (rng() < 0.6) put(s, 12.1 + rng() * 0.7, 'reed', 0.65 + w * 0.5);
      if (w > 0.72 && rng() < 0.4) put(s, 7.2 + rng() * 0.5, 'reed', 0.5 + w * 0.35);
    }

    // ---- far tree lines: low, broken, 400-1,500 m out
    if (inSplitZone(s0, s1) && (sg > 0 || salt) && !nearTunnel(s0, s1)) continue; // (the other road runs there)
    for (let c = Math.floor((s0 - 900) / 700); c * 700 < s1; c++) for (const w of [0, 1]) {
      if (parcelHash(c, sg, 10 + w, salt) > 0.72) continue;
      const a = c * 700 + parcelHash(c, sg, 12 + w, salt) * 500, len = 260 + 600 * parcelHash(c, sg, 14 + w, salt);
      const d0 = (w ? 850 : 400) + parcelHash(c, sg, 16 + w, salt) * (w ? 600 : 400), tilt = (parcelHash(c, sg, 18 + w, salt) - 0.5) * 0.5;
      const pop = parcelHash(c, sg, 20 + w, salt) < 0.3;
      for (let s = Math.ceil(Math.max(a, s0) / 9) * 9; s < Math.min(a + len, s1); s += 9) {
        if (rng() < 0.12) continue;
        put(s + rng() * 4, Math.max(380, d0 + (s - a) * tilt + rng() * 14), pop ? 'poplar' : rng() < 0.5 ? 'oak' : 'ash', 0.85 + rng() * 0.45);
      }
    }
  }
  return out;
}
