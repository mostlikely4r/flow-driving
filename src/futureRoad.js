// F-48 nroad, build C: the shape of the future's N-road at its hill, without Three.js and
// without the world. `hillOf(edge)` says where the hill stands on a far N-80 edge (if it has
// one), `roadAt(edge, s)` how its two directions stand apart at s, and `hillRails` where the
// guardrails hold you. On an edge without a hill every number is the edge's own, as today.
import { clamp, hash01, smooth01, wrapAngle } from './util.js';

/** The hill's shape: how far from its middle (m) the road is fully split, and where it is one road again. */
export const HILL = {
  first: 1030, // the first place the middle may be, from the edge's start
  endM: 680, // ...and at least this far from its end
  step: 10,
  flat: 200, // x up to here: the two roads stand fully apart (the hill's own stretch)
  wide: 330, // x from here: one road again
  turn: (4 * Math.PI) / 180, // the most a heading may change over 400 m at the chosen middle
  share: 1 / 3, // of the non-root edges that have a hill
  out: 8.5, // how much further from the middle a direction's road moves (m)
  widen: 1.78, // ...and how much wider it is there (m)
  lane: 1.55, // how far each lane sits either side of that road's middle (m)
  laneW: 2.7, // a lane's width there
  maxTurn: (5.6 * Math.PI) / 180, // the most a pose is turned along a lane's slope
};

/** The guardrails either side of one direction's road, `x` metres from the middle (m, either side of 0). */
export const HILL_RAIL = { inner: 6.25, outer: 14.65, innerEnd: 250 };
/** The hill itself: from its middle to its front, and over how many metres its sound and light close in (m). */
export const HILL_BODY = { deep: 30, fadeM: 10 };

/** How far you are inside the hill at s: 0 outside and at its front, 1 from 10 m in. */
export function insideHill(edge, s) {
  const h = hillOf(edge);
  return h ? clamp((HILL_BODY.deep - Math.abs(s - h.c)) / HILL_BODY.fadeM, 0, 1) : 0;
}

/**
 * The hill on `edge`: { c } or null, kept on the edge. Only a far N-80 edge has one: a
 * root edge always (if it fits), the others one in three. `c` is the place where the heading
 * changes least over 200 m either way.
 */
export function hillOf(edge) {
  if (edge.hill !== undefined) return edge.hill;
  let hill = null;
  if (edge.far && edge.cls === 'N-80' && (edge.root || hash01(edge.seed, 611) < HILL.share)) {
    const c1 = edge.L - HILL.endM;
    let best = null, least = Infinity;
    const a = {}, b = {};
    for (let c = HILL.first; c <= c1; c += HILL.step) {
      edge.line.sample(c - HILL.flat, a);
      edge.line.sample(c + HILL.flat, b);
      const d = Math.abs(wrapAngle(b.h - a.h));
      if (d < least) {
        least = d;
        best = c;
      }
    }
    if (best != null && least <= HILL.turn) hill = { c: best };
  }
  edge.hill = hill;
  return hill;
}

/**
 * The road's shape at s: `k` 0 (one road) to 1 (two directions, `flat` away from the middle),
 * `off` the middle of one direction's road, `w` its half width, and `lane0` / `lane1` the
 * middle of its right and its left lane, all metres from the edge's own middle.
 */
export function roadAt(edge, s) {
  const C = edge.C, h = hillOf(edge);
  if (!h) {
    const w = C.half - C.off;
    return { k: 0, off: C.off, w, lane0: C.off, lane1: C.off };
  }
  const x = Math.abs(s - h.c);
  const k = smooth01((HILL.wide - x) / (HILL.wide - HILL.flat));
  const off = C.off + HILL.out * k;
  const half = HILL.lane * k;
  return { k, off, w: C.half - C.off + HILL.widen * k, lane0: off + half, lane1: off - half };
}

/**
 * The guardrails on one side of the middle at x metres from the hill's middle: [inner, outer],
 * metres from the middle on that side. At `flat` and nearer they stand at 6.25 and 14.65 (the
 * hill's openings). On the way out the outer one runs to the field's edge (`out` − 5, the
 * same as the ordinary road's limit) and the inner one is gone past `innerEnd`.
 */
export function hillRails(x, out = 200) {
  const outerEnd = out - 5;
  if (x <= HILL.flat) return [HILL_RAIL.inner, HILL_RAIL.outer];
  const outer = x >= HILL.wide ? outerEnd : HILL_RAIL.outer + ((outerEnd - HILL_RAIL.outer) * (x - HILL.flat)) / (HILL.wide - HILL.flat);
  const inner = x >= HILL_RAIL.innerEnd ? 0 : HILL_RAIL.inner * ((HILL_RAIL.innerEnd - x) / (HILL_RAIL.innerEnd - HILL.flat));
  return [inner, outer];
}

/** The slope of lane `lane` along the road at s (d lane / d s), 0 without a hill. */
export function laneSlope(edge, lane, s) {
  if (!hillOf(edge)) return 0;
  const d = 0.5;
  const a = roadAt(edge, s - d), b = roadAt(edge, s + d);
  return ((lane === 1 ? b.lane1 - a.lane1 : b.lane0 - a.lane0)) / (2 * d);
}

/** How much a car going `dir` at s is turned from the road's heading by its lane's slope (rad). */
export function laneTurn(edge, lane, s, dir) {
  const slope = laneSlope(edge, lane, s);
  return clamp(-dir * Math.atan(slope), -HILL.maxTurn, HILL.maxTurn);
}
