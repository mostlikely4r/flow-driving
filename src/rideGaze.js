// F-89 E.6: the wandering gaze. Hands off for a while on the guideway, and your head turns to what
// there is to see, and back. No rendering: it gives angles, main.js puts the camera there.
import { clamp, wrapAngle, smooth01 } from './util.js';
import { GW, noseS } from './guideway.js';

const DEG = Math.PI / 180;
export const GAZE = {
  idle: 30, // s without any input
  most: 60 * DEG, // from ahead: further than this it does not look
  least: 9 * DEG, // nearer to ahead than this you see it already
  turn: 4, // s there, and back
  hold: [6, 10], // s
  rest: [12, 22], // s ahead before the next time (at least 10)
  rate: 19 * DEG, // a second, at most
};

/** May the gaze wander here? On a track edge, not between the choice being fixed and the nose, never on the way off. */
export function gazeFree(ride) {
  if (!ride || ride.done || ride.edge.kind !== 'track') return false;
  const E = ride.edge;
  if (E.end && ride.s > E.L - GW.decide - 70 * GAZE.turn) return false; // (in time to be back ahead)
  return !(E.from && ride.s < noseS(E.from));
}

export class Gaze {
  constructor() {
    this.yaw = this.pitch = 0;
    this.phase = null; // null | 'to' | 'at' | 'back'
    this.t = 0;
    this.rest = 0;
    this.n = 0;
    this.on = null;
  }

  /** Ahead again: the camera's own spring brings the head back (within 0.5 s). */
  stop() {
    this.phase = this.on = null;
    this.yaw = this.pitch = 0;
    this.rest = GAZE.rest[0];
  }

  /**
   * `me` { x, y, z, yaw }, `idle` seconds without input, `free` gazeFree(), `targets` [{ id, x, y, z }].
   * `most`: how far aside it looks (rad).
   * Sets yaw (left positive) and pitch from ahead; true while the gaze has the head.
   */
  update(dt, me, idle, free, targets, most = GAZE.most) {
    if (idle < GAZE.idle) {
      if (this.phase) this.stop();
      this.rest = Math.max(0, this.rest - dt);
      return false;
    }
    const see = (o) => {
      const dx = o.x - me.x, dz = o.z - me.z, d = Math.hypot(dx, dz) || 1;
      return { d, yaw: wrapAngle(Math.atan2(dx, dz) - me.yaw), pitch: clamp(Math.atan2(o.y - me.y, d), -5 * DEG, 14 * DEG) };
    };
    if (!this.phase) {
      this.rest = Math.max(0, this.rest - dt);
      if (this.rest > 0 || !free) return false;
      let best = null;
      for (const o of targets) {
        const a = see(o);
        if (Math.abs(a.yaw) <= most && Math.abs(a.yaw) >= GAZE.least && (!best || a.d < best.d)) best = { d: a.d, id: o.id };
      }
      if (!best) return false;
      this.on = best.id;
      this.phase = 'to';
      this.t = 0;
      this.n++;
      this.holds = GAZE.hold[0] + ((this.n * 0.618) % 1) * (GAZE.hold[1] - GAZE.hold[0]);
    }
    this.t += dt;
    const o = targets.find((q) => q.id === this.on), a = o && see(o);
    if (this.phase !== 'back' && (!a || !free)) this.back();
    let yaw = 0, pitch = 0;
    if (this.phase === 'back') {
      const k = 1 - smooth01(this.t / GAZE.turn);
      yaw = this.from[0] * k;
      pitch = this.from[1] * k;
    } else {
      const k = this.phase === 'to' ? smooth01(this.t / GAZE.turn) : 1;
      yaw = clamp(a.yaw, -most, most) * k;
      pitch = a.pitch * k;
    }
    const step = GAZE.rate * dt;
    this.yaw += clamp(yaw - this.yaw, -step, step);
    this.pitch += clamp(pitch - this.pitch, -step, step);
    if (this.phase === 'to' && this.t >= GAZE.turn) {
      this.phase = 'at';
      this.t = 0;
    } else if (this.phase === 'at' && this.t >= this.holds) this.back();
    else if (this.phase === 'back' && this.t >= GAZE.turn && Math.abs(this.yaw) < 0.002) {
      this.stop();
      this.rest = GAZE.rest[0] + ((this.n * 0.382) % 1) * (GAZE.rest[1] - GAZE.rest[0]);
      return false;
    }
    return true;
  }

  back() {
    this.phase = 'back';
    this.t = 0;
    this.from = [this.yaw, this.pitch];
  }
}
