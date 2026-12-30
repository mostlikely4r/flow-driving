// F-48 slice 4: the airliner's flight, without any rendering: when it comes, the line it flies
// over you, and what you hear of it. Its shape is in farAirlinerView.js.
//
// It starts by your place on the road, 60 to 150 m out of the hill, and from there it flies its own
// line at its own speed. In the far land the sun stands behind you on the way in, so its shadow
// runs ahead of it and gets to you first; the line is laid so that it does on any road.
import { clamp, smooth01, wrapAngle } from './util.js';

export const AIR = {
  span: 90,
  from: 60, // m out of the hill: your eyes have adjusted
  to: 150,
  v: 75, // m/s
  climb: 2, // m/s while it comes over...
  climbs: 8, // ...and later on, far ahead
  over: 110, // m, over your head
  shadowAt: 2.2, // s after the start its shadow is on you...
  within: 25, // ...or its middle this near, m
  asideMost: 120, // and for that it passes at most this far to one side
  turn: 0.016, // rad/s, once it is past
  turnMost: 0.6, // rad, all in all
  noseUp: 0.15, // rad
  oneIn: 6, // after the first time: about one trip in this many...
  later: { over: 310, aside: 380, at: 12, turnMost: 0.15 }, // ...higher, off to the side, and no shadow on you
  lasts: 75, // s
  sound: 343, // m/s
};
const T0 = -10, STEP = 0.1; // (what you hear at the start left it before that)

/** Does it come this time? 'first', 'later' or null. `seen`: you have had the first one; `r` 0..1. */
export const comes = (seen, r) => (!seen ? 'first' : r < 1 / AIR.oneIn ? 'later' : null);

/** Height gained dt seconds after it was over you: level at first, so that it stays in your windscreen, then steeper. */
const gained = (dt) => AIR.climb * dt + (AIR.climbs - AIR.climb) * (dt > 24 ? dt - 14 : dt > 4 ? (dt - 4) ** 2 / 40 : 0);

/**
 * The flight for a car at (x, z) going v m/s, s metres along `road` in direction `dir`. `sun` is the
 * unit vector to the sun. Times are from now on.
 */
export function planFlight({ road, s, dir, x, z, v, sun, kind = 'first' }) {
  const p = road.sample(s, {}), lat = (x - p.x) * p.nx + (z - p.z) * p.nz;
  const way = (q) => q.h + (dir < 0 ? Math.PI : 0);
  const h0 = way(p), first = kind === 'first';
  const over = first ? AIR.over : AIR.later.over;
  // Its shadow lies `cast` m from it, away from the sun. Seen from your car it comes as far down that line as the
  // road allows; what is left over it flies to the sun's side of you, so that its shadow still crosses you.
  const off = wrapAngle(Math.atan2(-sun.x, -sun.z) - h0);
  const rel = first && Math.cos(off) > -0.2 ? clamp(off, -0.6, 0.15) : 0; // (hardly to the left: the guideway hides the sky there)
  const w = Math.sqrt(AIR.v ** 2 - (v * Math.sin(rel)) ** 2) - v * Math.cos(rel); // its speed past you
  let t2 = first ? AIR.shadowAt + 3.3 : AIR.later.at, aside = -AIR.later.aside;
  if (first) for (let i = 0; i < 6; i++) {
    const cast = ((over + gained(AIR.shadowAt - t2)) * Math.hypot(sun.x, sun.z)) / sun.y;
    const lead = cast * Math.cos(off - rel), miss = cast * Math.sin(off - rel);
    aside = -Math.sign(miss) * clamp(Math.abs(miss) - AIR.within, 0, AIR.asideMost);
    if (lead > 0) t2 = AIR.shadowAt + lead / w; // (with the sun ahead of you the shadow comes after it)
  }
  const q = road.sample(s + dir * v * t2, {}), h1 = way(q);
  const head = Math.atan2(v * Math.sin(h1) + w * Math.sin(h1 + rel), v * Math.cos(h1) + w * Math.cos(h1 + rel));
  // it turns off to the right, the side where no guideway hides it, unless it is going there already; a later one
  // passes on that side and turns in, across the road far ahead of you
  const turnTo = !first || rel < -0.2 ? 1 : -1;
  // (heading 0 is +z and +x is to its left)
  const cx = q.x + q.nx * lat + Math.cos(h1 + rel) * aside, cz = q.z + q.nz * lat - Math.sin(h1 + rel) * aside;
  // from over your head on, and back from there
  const n = Math.round((AIR.lasts - T0) / STEP) + 1, at = new Array(n), k2 = Math.round((t2 - T0) / STEP);
  let X = cx, Z = cz, turned = 0;
  for (let k = k2; k < n; k++) {
    const t = T0 + k * STEP, h = head + turned;
    // (it leans into the turn, and out of it again)
    const r = AIR.turn * turnTo * smooth01((t - t2 - 1.5) / 4) * smooth01(((first ? AIR : AIR.later).turnMost - Math.abs(turned)) / 0.1);
    at[k] = { x: X, z: Z, h, r };
    X += Math.sin(h) * AIR.v * STEP;
    Z += Math.cos(h) * AIR.v * STEP;
    turned += r * STEP;
  }
  for (let k = k2 - 1; k >= 0; k--) at[k] = { x: cx - Math.sin(head) * AIR.v * STEP * (k2 - k), z: cz - Math.cos(head) * AIR.v * STEP * (k2 - k), h: head, r: 0 };
  return { kind, at, t2, over };
}

/** Where it is t seconds after the start: { x, y, z, h, pitch, bank }. */
export function poseAt(f, t, out = {}) {
  const u = clamp((t - T0) / STEP, 0, f.at.length - 1.001), k = Math.floor(u), a = f.at[k], b = f.at[k + 1], w = u - k;
  out.x = a.x + (b.x - a.x) * w;
  out.z = a.z + (b.z - a.z) * w;
  out.y = f.over + gained(t - f.t2);
  out.h = a.h + (b.h - a.h) * w;
  out.pitch = AIR.noseUp;
  out.bank = (-(a.r + (b.r - a.r) * w) * AIR.v) / 9.81;
  return out;
}

const _p = {};
/**
 * What you hear of it at t in (x, z), moving (vx, vz): { k, x, z, d, closing }. `k` is 1 for the first
 * one right overhead. The sound was on its way for a while, so it comes from where the aircraft
 * was, and most of it goes out behind: it swells after it has passed.
 */
export function heardAt(f, t, x, z, vx = 0, vz = 0) {
  let te = t;
  for (let i = 0; i < 12; i++) {
    poseAt(f, te, _p);
    te = t - Math.hypot(_p.x - x, _p.y, _p.z - z) / AIR.sound;
  }
  poseAt(f, te, _p);
  const dx = x - _p.x, dz = z - _p.z, d = Math.hypot(dx, _p.y, dz);
  const ahead = (dx * Math.sin(_p.h) + dz * Math.cos(_p.h)) / d; // 1: you are in front of it, -1: behind
  const k = Math.pow(AIR.over / Math.max(d, 60), 1.15) * (0.3 + 0.7 * smooth01((0.45 - ahead) / 1.1));
  return { k, x: -dx, z: -dz, d, closing: AIR.v * ahead - (vx * dx + vz * dz) / d };
}
