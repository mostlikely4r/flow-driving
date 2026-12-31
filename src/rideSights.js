// F-89 E.3: what you see from the guideway, without any rendering: a lake with sails, a row of turbines, a terraced
// building, each at its place on the far land's map (put there by tools/lib/guideSights.js), and an airliner that
// comes over. Its shapes are in guidewaySights.js.
import { MAP } from './farMap.js';
import { hash01 } from './util.js';

export const SIGHT = { seen: 4500, gone: 4700, look: 2600 }; // m from you: it stands there, it is gone, your gaze may turn to it
/** How far each reaches from its middle, and how far from the track its middle may lie. */
export const SIZE = { sails: { r: 230, lo: 470, hi: 900 }, turbines: { r: 30, lo: 480, hi: 1150 }, terraces: { r: 175, lo: 430, hi: 850 } };
export const TURBINES = { n: 5, gap: 290 };

/** The ground they need level: [{ x, z, r, y }] on the map. */
export const levelFor = () => (MAP.sights || []).filter((v) => v.kind !== 'turbines').map((v) => ({ x: v.x, z: v.z, r: SIZE[v.kind].r + 20, y: v.y }));

/** Every sight in the world: { id, kind, seed, side, x, y, z, h, at: [[x, y, z], ...] }, `at` the places it stands on. */
export function sightsOf({ frame, ground }) {
  return (MAP.sights || []).map((v) => {
    const w = frame.world(v.x, v.z), at = (v.at || [[v.x, v.z]]).map(([x, z]) => {
      const q = frame.world(x, z);
      return [q.x, ground.at(q.x, q.z), q.z];
    });
    return { id: v.id, kind: v.kind, seed: Math.imul(v.id + 31, 0x3e5d17) >>> 0, side: v.side, x: w.x, z: w.z, y: v.at ? at[0][1] : v.y, h: v.h + frame.h, at };
  });
}

/** Where on an edge an airliner comes over: every other track edge, or null. */
export const airlinerAt = (edge) => (edge.kind === 'track' && edge.k % 2 ? Math.round(edge.L * (0.2 + 0.15 * hash01(edge.seed ^ 0x3e5d17, 3))) : null);
