// F-68 step 7: the far landmarks, without any rendering: which one stands where.
// One thing every 4-6 km, 400-1,200 m out over open land: a village with a church
// tower, a row of greenhouses, or a pumping station by a dyke. `scenery.js` builds
// each with the chunk that holds its s, `planting.js` keeps the trees clear of it.
//
// The places form a chain from the start of the road, one per road salt, so a place
// is the same whenever you come by. They are always further apart than the scenery
// reaches (600 m behind to 2,800 m ahead), so there are never two in view.
import { CONFIG } from './config.js';
import { hash01 } from './util.js';
import { pavementEdge, nLanes } from './layout.js';
import { inSplitZone } from './junctions.js';
import { openBetween, estatesNear } from './land.js';
import { TUNNEL, hasTunnels } from './tunnel.js';

export const LANDMARK_GAP = [4000, 6000];
const FIRST = [1500, 3500];
const VIEW = [1000, 200]; // open land on its side from this far before it to this far past it
const CLEAR = 350; // no road comes closer than this
const KINDS = {
  village: { d: [700, 1200], r: 190 },
  greenhouses: { d: [420, 700], r: 210 },
  pumphouse: { d: [400, 600], r: 60 },
};

const chains = new Map();
function chainTo(sEnd, salt) {
  const key = [CONFIG.seed, salt, nLanes(), CONFIG.junctionEveryKm].join(':');
  if (!chains.has(key)) {
    if (chains.size > 16) chains.delete(chains.keys().next().value);
    chains.set(key, []);
  }
  const list = chains.get(key);
  while (!list.length || list[list.length - 1].s < sEnd) list.push(nextAfter(list[list.length - 1], list.length, salt));
  return list;
}

const sees = (s, sg, salt) => openBetween(s - VIEW[0], s + VIEW[1], sg, salt);
/** A distribution centre stands in the way on this side. */
const behindEstate = (s, sg) => estatesNear(s - VIEW[0], s + VIEW[1]).some((e) => e.sg === sg);

function nextAfter(prev, i, salt) {
  const h = (k) => hash01((i * 7919 + (CONFIG.seed | 0) * 31 + salt * 977) | 0, 720 + k);
  const [lo, hi] = prev ? LANDMARK_GAP.map((g) => prev.s + g) : FIRST;
  const first = h(0) < 0.5 ? 1 : -1;
  // from a place of its own in the window onwards, round to its start; if all of it is closed, the first place after it
  const n = (hi - lo) / 100, k0 = Math.floor(h(1) * n);
  let s = null, sides = null;
  for (let k = 0; k < 400 && s == null; k++) {
    const x = lo + 100 * (k < n ? (k0 + k) % n : k);
    const open = [first, -first].filter((side) => sees(x, side, salt));
    if (open.length) [s, sides] = [x, open];
  }
  if (s == null) return { s: hi, none: true };
  // never the same kind twice running
  const kinds = Object.keys(KINDS).filter((k) => !prev || k !== prev.kind);
  const kind = kinds[Math.floor(h(2) * kinds.length)];
  const K = KINDS[kind];
  return { s, sides, kind, r: K.r, d: K.d[0] + h(3) * (K.d[1] - K.d[0]), look: Math.floor(h(4) * 1e6) };
}

/**
 * The landmarks with s in [sa, sb): [{ s, sg, d, lat, r, kind, look }]. d is metres past
 * the asphalt, r the radius of its grounds. None in a split zone (the other road runs
 * there), nor where the road itself bends round to it, nor on a railway (`rails`, F-49). (Estates are looked at here, not in
 * the chain: they depend on the split zones, so only what is near may be asked.)
 */
export function landmarksNear(sa, sb, { road, salt = 0, n = nLanes(), rails = null }) {
  const out = [];
  for (const m of chainTo(sb, salt)) {
    if (m.none || m.s < sa || m.s >= sb) continue;
    if (inSplitZone(m.s - m.r, m.s + m.r)) continue;
    const sg = m.sides.find((side) => !behindEstate(m.s, side));
    if (!sg) continue;
    const lat = sg * (pavementEdge(n) + m.d);
    const p = road.sample(m.s, {});
    const x = p.x + p.nx * lat, z = p.z + p.nz * lat;
    let near = false;
    for (let s = m.s - 2400; s <= m.s + 2400 && !near; s += 60) {
      const q = road.sample(s);
      near = Math.hypot(q.x - x, q.z - z) < CLEAR;
    }
    if (!near && rails && rails.within(x, z, m.r + 30, m.s, salt)) near = true; // (F-49: a railway runs there)
    if (!near) out.push({ s: m.s, sg, d: m.d, lat, r: m.r, kind: m.kind, look: m.look });
  }
  return out;
}

/**
 * F-48 slice 4: what stayed old in the far land: a church between two terraces on the left, tall enough to
 * show past the guideway, and the gables of a canal city on the right. Same shape as `landmarksNear`. They
 * stand further apart than you can see, so never both at once. The first open place of each window has it.
 */
const RELICS = [
  { kind: 'church', sg: -1, from: 8400, to: 8700, d: [560, 760], r: 170 },
  { kind: 'gables', sg: 1, from: 12000, to: 12300, d: [410, 520], r: 150 },
];
export function relicsNear(sa, sb, { road, salt = 0, n = nLanes() }) {
  const out = [];
  if (salt || !hasTunnels() || sb <= TUNNEL.b || sa >= TUNNEL.c) return out;
  RELICS.forEach((R, i) => {
    for (let s = R.from; s <= R.to; s += 50) for (let d = R.d[0]; d <= R.d[1]; d += 50) {
      const lat = R.sg * (pavementEdge(n) + d), p = road.sample(s, {});
      const x = p.x + p.nx * lat, z = p.z + p.nz * lat;
      let near = false;
      for (let q = s - 2400; q <= s + 2400 && !near; q += 60) {
        const o = road.sample(q);
        near = Math.hypot(o.x - x, o.z - z) < CLEAR;
      }
      if (near) continue;
      if (s >= sa && s < sb) out.push({ s, sg: R.sg, d, lat, r: R.r, kind: R.kind, look: ((CONFIG.seed | 0) * 31 + i * 7919) >>> 0 });
      return;
    }
  });
  return out;
}

/** Does a tree at (s, d) on side sg stand on a landmark's grounds, or in front of a low one? */
export function onLandmark(list, s, sg, d) {
  for (const m of list) {
    if (m.sg !== sg) continue;
    if (Math.hypot(s - m.s, d - m.d) < m.r) return true;
    // (greenhouses, a pumping station and the old gables are lower than a tree line: keep the view open)
    if (m.kind !== 'village' && m.kind !== 'church' && d > 340 && d < m.d && s > m.s - 700 && s < m.s + m.r) return true;
  }
  return false;
}
