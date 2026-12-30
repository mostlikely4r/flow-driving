// F-48: the tunnel to the future, without any rendering: where the two tunnels and the far
// land between them lie, which world a place belongs to, how the walls close in and how the
// dyke rises. Everything follows from s on the road you start on; on any other road, and with
// `CONFIG.tunnels` off, there is no tunnel and every function here says so.
//
// The sim reads this file, so it knows places and never the world: `worldAt` is told yours.
import { CONFIG } from './config.js';
import { clamp, smooth01 } from './util.js';

export const TUNNEL = {
  clearA: 5900, // no junction, gantry, viaduct, closure, railway, landmark or split from here...
  a: 7000, // tunnel 1: in at the foot of the dyke...
  b: 7600, // ...and out of the hill
  c: 12800, // tunnel 2: into the other hill...
  d: 13400, // ...and out of the other dyke
  clearB: 14500, // ...to here
  openA: 8700, // (F-48 nroad: the one junction allowed in the clear stretch, its span inside here)
  openB: 11700,
  wall: 12.9, // the tube's outer wall, from the median (3 lanes; see tubeWall)
  inner: 0.45, // the wall between the two tubes, either side of the median
  ceil: 5.2,
  narrowM: 150, // the guardrail moves in to the tube's wall over this
  riseM: 600, // the land beside the road rises to the dyke over this
  dykeH: 9,
  ringM: 200, // the last part before the hill is smooth pale rings
};

let onRoad = null;
/** route.js says where the start road is: `fn(s)` is true on it (null: no tunnels). */
export function setTunnels(fn) {
  onRoad = fn || null;
}
const on = (s) => !!onRoad && onRoad(s);

/** Is there a tunnel on this road at all? */
export const hasTunnels = (s = TUNNEL.a) => on(s);

/** The tunnel at s: { k: 1 | 2, a, b, dyke, hill } (its ends, and which is which), or null. */
export function tunnelAt(s) {
  const T = TUNNEL;
  if (!on(s)) return null;
  if (s >= T.a && s < T.b) return { k: 1, a: T.a, b: T.b, dyke: T.a, hill: T.b };
  if (s >= T.c && s < T.d) return { k: 2, a: T.c, b: T.d, dyke: T.d, hill: T.c };
  return null;
}

/** Is s in the far land, between the two hills? */
export const inFarLand = (s) => s >= TUNNEL.b && s < TUNNEL.c && on(s);

/**
 * F-48 slice 3: the limit (km/h) that applies at s going `dir` (1: along s, -1: the other
 * carriageway): null outside the far land and with the tunnels off. In the far land it is
 * `farKmh`; over the last `slowM` before the way back it falls smoothly to `homeKmh`.
 */
export function farLimit(s, dir) {
  if (!CONFIG.tunnels || !inFarLand(s)) return null;
  const T = CONFIG.tunnel;
  const left = dir > 0 ? TUNNEL.c - s : s - TUNNEL.b; // metres to the end this direction leaves by
  return left >= T.slowM ? T.farKmh : T.homeKmh + ((T.farKmh - T.homeKmh) * left) / T.slowM;
}

/** Does [a, b] reach into the stretch that is kept clear? */
export const nearTunnel = (a, b = a) => a < TUNNEL.clearB && b > TUNNEL.clearA && on(TUNNEL.a);

/** Does [a, b] lie wholly in the one opening in that stretch: the far land's junction? */
export const inFarOpen = (a, b) => a >= TUNNEL.openA && b <= TUNNEL.openB && on(TUNNEL.a);

/** The parts of the road in order: 0 home, 1 the first tube, 2 the far land, 3 the second tube, 4 home again. */
export function partAt(s) {
  const T = TUNNEL;
  if (!on(s) || s < T.a) return 0;
  return s < T.b ? 1 : s < T.c ? 2 : s < T.d ? 3 : 4;
}

export const otherWorld = (w) => (w === 'promised' ? 'now' : 'promised');
/** The world s lies in when yours at home is `home`: the far land has the other one. A tube is in neither (null). */
export function worldAt(s, home) {
  const p = partAt(s);
  return p % 2 ? null : p === 2 ? otherWorld(home) : home;
}

/**
 * The world whose body a vehicle wears at s, going `dir` (1: along s) on the start road. It changes
 * at the end it comes out of, a little before it: so nobody ever drives out half changed.
 */
const CHANGE_M = 20;
export function bodyWorldAt(s, dir, home) {
  const p = partAt(s);
  if (p % 2 === 0) return worldAt(s, home);
  const land = partAt(s + dir * CHANGE_M) === p ? p - dir : p + dir;
  return land === 2 ? otherWorld(home) : home;
}

/** Metres to the nearest end of a tube from outside it (0 inside one; Infinity without tunnels). */
export function toPortal(s) {
  if (!on(s)) return Infinity;
  const T = TUNNEL;
  if (s < T.a) return T.a - s;
  if (s < T.b) return 0;
  if (s < T.c) return Math.min(s - T.b, T.c - s);
  return s < T.d ? 0 : s - T.d;
}

/** Metres to the nearest dyke's portal from the land before it (Infinity in the far land and in a tube). */
export function toDyke(s) {
  if (!on(s)) return Infinity;
  if (s <= TUNNEL.a) return TUNNEL.a - s;
  return s >= TUNNEL.d ? s - TUNNEL.d : Infinity;
}

/** The tube's outer wall for a road whose right-hand edge line is at `edge`: a narrow kerb past it, no hard shoulder. */
export const tubeWall = (edge) => edge + 1.05;

/** Where the guardrail (at `rail` on the open road) or the tube's wall stands at s. */
export function railLatAt(s, rail, edge) {
  const d = toPortal(s);
  if (d >= TUNNEL.narrowM) return rail;
  const w = tubeWall(edge);
  return w + (rail - w) * smooth01(d / TUNNEL.narrowM);
}

/** The dyke's own cross-section on the approach, or null: `bank` is the slope beside the road, `face` the dyke across it (m). */
export function dykeRow(s) {
  const u = toDyke(s);
  if (u >= TUNNEL.riseM) return null;
  return {
    bank: TUNNEL.dykeH * Math.pow(1 - u / TUNNEL.riseM, 1.5),
    face: TUNNEL.dykeH * smooth01(clamp((44 - u) / 36, 0, 1)),
    wide: 10 + (16 * u) / TUNNEL.riseM,
  };
}

/** How much higher the guideway runs at s: it climbs to its own opening above the road's. */
export function trackLift(s) {
  const d = toPortal(s);
  return d >= 200 ? 0 : 1.4 * (1 - smooth01((d - 20) / 180));
}

/** Where the median's side of the road ends at s: the barrier's face (at `rail`), or the wall between the tubes. */
export function innerLatAt(s, rail) {
  const d = toPortal(s);
  if (d >= TUNNEL.narrowM) return rail;
  const w = TUNNEL.inner + 0.12;
  return w + (rail - w) * smooth01(d / TUNNEL.narrowM);
}
