// F-89 E.3: what you see from the guideway, without any rendering: one thing per track edge, 400 to
// 1,200 m to the side and clear of every track. Its shapes are in guidewaySights.js.
import { mulberry32, hash01 } from './util.js';
import { joinPose } from './guideway.js';
import { hillOf } from './futureRoad.js';

export const SIGHT = {
  seen: 2400, // m from you: from here it stands there (the haze ends at 2,600)
  gone: 2600,
  near: 400,
  far: 1200,
  land: 225, // m either side of a track is its own meadow
};
// in this order from the gatehouse on, so the same thing never comes twice in a row
const KINDS = ['sails', 'turbines', 'terraces', 'airliner'];
/** How far each reaches from its middle, and how far to the side its middle may lie. */
export const SIZE = { sails: { r: 230, lo: 470, hi: 560 }, turbines: { r: 30, lo: 480, hi: 1050 }, terraces: { r: 175, lo: 430, hi: 760 } };
export const TURBINES = { n: 5, gap: 290 };

/** Every line near an edge that must stay clear: points every 40 m. */
function tracksBy(edge) {
  const out = [];
  const line = (ln, a, b) => {
    for (let s = a; s <= b; s += 40) {
      const q = ln.sample(s, {});
      out.push(q.x, q.z);
    }
  };
  line(edge.line, 0, edge.L);
  if (edge.join) for (let d = 0; d <= edge.join.L; d += 40) {
    const q = joinPose(edge, d);
    out.push(q.x, q.z);
  }
  if (edge.from) for (const arm of Object.values(edge.from.arms)) {
    if (arm === edge) continue;
    line(arm.line, 0, arm.L);
    const w = arm.wayOff; // (the N-road it leads to, made when you came onto the track before it)
    if (w) line(w.edge.line, 0, Math.min(w.edge.L, 2000));
  }
  return out;
}

/**
 * The sight of a track edge: { kind, s, lat (right of the track), x, z, h, seed, at: [[x, z], ...] },
 * with `at` the places it stands on; the airliner has only its `s`. Null on an off edge, or when no place is clear.
 */
export function sightOf(edge) {
  if (edge.kind !== 'track') return null;
  const kind = KINDS[(edge.k + (edge.arm === 'left' ? 2 : 0)) % KINDS.length];
  const seed = (edge.seed ^ 0x3e5d17) >>> 0;
  if (kind === 'airliner') return { kind, seed, s: Math.round(edge.L * (0.2 + 0.15 * hash01(seed, 3))), at: [] };
  const rng = mulberry32(seed), tracks = tracksBy(edge), { r, lo, hi } = SIZE[kind];
  const clear = (x, z) => {
    const d = Math.max(SIGHT.near, r + SIGHT.land);
    for (let i = 0; i < tracks.length; i += 2) if (Math.hypot(x - tracks[i], z - tracks[i + 1]) < d) return false;
    return true;
  };
  for (let n = 0; n < 60; n++) {
    const s = 1500 + rng() * (edge.L * 0.6 - 1500), lat = (rng() < 0.5 ? -1 : 1) * (lo + rng() * (hi - lo));
    const q = edge.line.sample(s, {}), x = q.x + q.nx * lat, z = q.z + q.nz * lat;
    const at = [];
    if (kind === 'turbines') { // a row, more or less along the track
      const a = q.h + (rng() - 0.5) * 0.5;
      for (let i = 0; i < TURBINES.n; i++) at.push([x + Math.sin(a) * (i - 2) * TURBINES.gap, z + Math.cos(a) * (i - 2) * TURBINES.gap]);
    } else at.push([x, z]);
    if (at.every(([a, b]) => clear(a, b))) return { kind, seed, s, lat, x, z, h: q.h, at };
  }
  return null;
}

/** The hill of a way off, in the world: { x, z }, or null when that N-road has none. */
export function hillPlace(w) {
  const h = w && w.kind === 'hill' ? hillOf(w.edge) : null;
  if (!h) return null;
  const q = w.edge.line.sample(h.c, {});
  return { x: q.x, z: q.z };
}
