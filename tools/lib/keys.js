// F-72: steering toward a point with yes/no keys, for the tools that drive.
//
// A person on the keyboard holds left or right until the car turns as hard as
// it should, lets go, and presses again when it turns too little. That is all
// this does: no part of the key is analog, so a road that only a stick can
// take fails here.
import { clamp } from '../../src/util.js';
import { steerCurvature } from '../../src/player.js';

const TOL = 0.1; // of full lock at this speed: near enough to the curve wanted

/** −1, 0 or 1: the key to hold now to drive from p to the point `to`. */
export function steerKeys(p, to) {
  const dx = to.x - p.x, dz = to.z - p.z;
  // (the arc that runs through the point; toward one further off you turn in sooner
  // than that arc asks, and for one behind you as hard as you can)
  const d = Math.hypot(dx, dz);
  const right = (-Math.cos(p.yaw) * dx + Math.sin(p.yaw) * dz) / Math.max(d, 0.1);
  const behind = Math.sin(p.yaw) * dx + Math.cos(p.yaw) * dz < 0;
  if (behind) return right < 0 ? -1 : 1;
  return keyFor(p, (2 * right) / clamp(d, 2, Math.max(8, p.v)));
}

/** The key that brings the car's curvature to `want` (1/m, right-positive). */
export function keyFor(p, want) {
  const tol = TOL * steerCurvature(1, p.v, false);
  if (want > tol && p.kappa < want - tol) return 1;
  if (want < -tol && p.kappa > want + tol) return -1;
  return 0;
}
