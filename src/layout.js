// Cross-section of the motorway. Lateral coordinate "lat" is measured from the
// median centre line, positive to the right (your carriageway). Lanes are
// indexed from the RIGHT: lane 0 is the rightmost (keep-right) lane.
//
// F-30: the lane count is the road you are on, not one setting for the world.
// `nLanes()` is it (the menu's `CONFIG.lanes` until a split's branch with
// another class takes over); a road that is not yours passes its own `n`.
import { CONFIG } from './config.js';
import { clamp } from './util.js';

let routeLanes = null;
/** Lanes of the road you are on. */
export const nLanes = () => routeLanes ?? CONFIG.lanes;
/** The route sets this when you take a branch with another lane count (null: the setting). */
export function setRouteLanes(n) {
  routeLanes = n == null ? null : n | 0;
}

export const innerEdge = () => CONFIG.barrierHalf + CONFIG.innerShoulder; // left edge line
export const outerEdgeLine = (n = nLanes()) => innerEdge() + n * CONFIG.laneWidth; // right edge line
export const pavementEdge = (n = nLanes()) => outerEdgeLine(n) + CONFIG.hardShoulder + 0.5; // end of asphalt
export const guardrailLat = (n = nLanes()) => pavementEdge(n) + 0.7;

/** Lateral position (from median, local to the direction of travel) of lane i's centre.
 *  `lanes` defaults to the road you are on; the persona rig builds its own, smaller road. */
export function laneLat(i, lanes = nLanes()) {
  const n = Math.max(1, lanes | 0);
  return innerEdge() + CONFIG.laneWidth * (n - 1 - i + 0.5);
}

/** Lane index (0 = rightmost) nearest to a lateral position, -1 = hard shoulder, N = beyond left.
 *  With `lo` < 0 (a split's extra lanes on the right) the lanes −1..lo count as lanes. */
export function laneAt(lat, n = nLanes(), lo = 0) {
  const k = Math.floor((lat - innerEdge()) / CONFIG.laneWidth); // from left
  if (k >= n) {
    if (lo < 0) return Math.max(lo, n - 1 - k);
    return -1;
  }
  return clamp(n - 1 - k, 0, n - 1);
}

/** All lane indices that a body of half-width hw at lat overlaps (with margin). */
export function lanesOccupied(lat, hw, margin = 0.25, n = nLanes(), lo = 0) {
  const out = [];
  for (let i = lo; i < n; i++) {
    if (Math.abs(lat - laneLat(i, n)) < CONFIG.laneWidth / 2 + hw - margin) out.push(i);
  }
  return out;
}
