// F-53 (R27): where a driver holds the car across the lane. Nobody sits on the middle: a car
// slides off to one side, its driver steers it back, holds it a while, and it goes again. Behind a
// lorry a driver leans out to look past it, bends pull a car in or push it out, and gusts of wind
// nudge the tall ones. Pure logic, no three.js.
//
// State per car in `veh.sw`; `veh.wanderTol` is how far this driver lets it go (0: a car on rails).
// Everything adds up to one target and the offset `x` follows it with a limited speed and
// acceleration, so nothing jumps. Metres to the right in the driving direction: left is negative.
//
// It draws from a private stream, never from `traffic.rng`, and no traffic decision reads it: the
// traffic is the same with and without (`npm run lateral`).
import { CONFIG } from './config.js';
import { KMH, mulberry32, clamp, lerp, hash01, smooth01 } from './util.js';
import { leaderIn, followerIn, gapBetween } from './traffic.js';

const between = (rng, [a, b]) => lerp(a, b, rng());
const isHeavy = (veh) => veh.type === 'truck' || veh.type === 'caravan';
const TALL = { truck: true, van: true, caravan: true };

/** A new driver's habits (called once per car, from makeVehicle). */
export function newWander(veh) {
  const W = CONFIG.wander;
  const rng = mulberry32((veh.seed ^ 0x5bd1e995) >>> 0);
  const heavy = isHeavy(veh);
  const sloppy = rng() < W.sloppyShare && !heavy;
  veh.wanderTol = between(rng, heavy ? W.tolHeavy : sloppy ? W.tolSloppy : W.tol);
  const cut = between(rng, W.bendCut);
  veh.sw = {
    rng, cut, // bends: 1 cuts the inside, below 0 runs wide
    x: 0, v: 0, // the offset and its speed
    phase: 'hold', t: between(rng, W.holdS) * rng(), side: rng() < 0.5 ? -1 : 1, goal: 0, speed: W.runOff[0],
    look: 0, lookT: 0, nextLook: 4 * rng(), behind: null, behindT: 0, // looking past: 0 no, 1 going out, 2 there
    gust: 0, gustPh: rng() * 6.28, gustK: 0, // the wind, and how far it is let in
  };
}

/** Put a car that appears on the road somewhere in its drift, not on the middle. */
export function startWander(veh, tr) {
  const w = veh.sw;
  if (w) w.x = clamp((w.rng() * 1.6 - 0.8) * veh.wanderTol * roadFactor(veh, tr), -limit(veh, tr), limit(veh, tr));
}

/** On to a road from a ring or a junction: those end in the middle of the lane. */
export function resetWander(veh) {
  if (veh.sw) Object.assign(veh.sw, { x: 0, v: 0, gust: 0, gustK: 0, look: 0 });
}

/** The furthest off the middle a car may be: 10 cm inside the line. */
export function limit(veh, tr) {
  // (the vluchtstrook's 3.2 m start at the line, its lane's middle at 1.75 m)
  const width = veh.lane < 0 ? 2 * (CONFIG.hardShoulder - CONFIG.laneWidth / 2) : tr.laneW || CONFIG.laneWidth;
  return Math.max(0, (width - veh.width) / 2 - CONFIG.wander.marginM);
}

/** N-road lanes are narrower, and there is somebody coming the other way. */
function roadFactor(veh, tr) {
  const W = CONFIG.wander;
  if (!tr.single) return 1;
  return !tr.narrow ? W.nroad : isHeavy(veh) ? W.minorHeavy : W.minorCar;
}

/** The wind along the road, 0..1: gusts of 300-600 m, with about as much still air between. */
export function gustAt(s) {
  const cell = CONFIG.wander.gustEveryM, i = Math.floor(s / cell);
  const len = lerp(300, 600, hash01(i, 531)), from = hash01(i, 532) * (cell - len);
  const f = (s - i * cell - from) / len;
  if (f <= 0 || f >= 1) return 0;
  return lerp(0.5, 1, hash01(i, 533)) * smooth01(Math.min(f, 1 - f) * 4);
}

/** The road's curvature for a Traffic: its own centre line, or the route's. */
export function bendOf(tr, road) {
  const p = {};
  return (s) => (tr.road || road).sample(s, p).k;
}

/** Nobody in the lane on the left, now or in the next two seconds, where the car would lean out. */
function clearLeft(veh, tr) {
  const list = tr.lanes[veh.lane + 1];
  if (!list) return true;
  const m = CONFIG.wander.lookClearM, a = leaderIn(list, veh), b = followerIn(list, veh);
  return !(a && gapBetween(a, veh) < m + 2 * Math.max(0, veh.v - a.v)) && !(b && gapBetween(veh, b) < m + 2 * Math.max(0, b.v - veh.v));
}

/** Does this driver look past the vehicle ahead? Keeps `w.look`; the offset it wants, or null. */
function lookPast(veh, tr, dt) {
  const W = CONFIG.wander, w = veh.sw;
  w.nextLook -= dt;
  let ld = null;
  if (!isHeavy(veh) && veh.lane >= 0 && veh.v > W.lookMinKmh * KMH) {
    ld = leaderIn(tr.laneList(veh.lane), veh);
    // (a look under way is not called off because the gap grew a little)
    if (!ld || !TALL[ld.type] || gapBetween(ld, veh) > veh.v * (W.lookGapS + (w.look ? 0.4 : 0)) || veh.v0base < ld.v0base + W.lookWantKmh * KMH) ld = null;
  }
  w.behindT = ld && ld === w.behind ? w.behindT + dt : 0;
  w.behind = ld;
  const single = tr.single, s = tr.dir * veh.u;
  const may = ld && clearLeft(veh, tr) && !(single && tr.oncomingNear && tr.oncomingNear(s));
  if (!w.look) {
    if (!may || w.nextLook > 0 || w.behindT < W.lookAfterS) return null;
    w.look = 1;
    w.lookT = between(w.rng, W.lookS);
  }
  const depth = Math.min(limit(veh, tr), single && !tr.oncomingNear ? W.lookBlindM : W.lookM);
  if (w.look === 1 && w.x < -depth + 0.05) w.look = 2;
  if (w.look === 2) w.lookT -= dt;
  if (!may || w.lookT <= 0) {
    w.look = 0;
    w.nextLook = between(w.rng, W.lookEveryS);
    w.phase = 'correct'; // back to the middle, at the pace it went out
    w.goal = 0;
    w.speed = W.lookSpeed;
    return null;
  }
  return -depth;
}

/** Run off, correct, hold: the next phase. */
function nextPhase(veh, tr) {
  const W = CONFIG.wander, w = veh.sw, tol = veh.wanderTol * roadFactor(veh, tr);
  if (w.phase === 'hold') {
    w.phase = 'run';
    if (w.rng() < W.otherSide) w.side = -w.side;
    w.goal = w.side * tol * between(w.rng, W.runTo);
    w.speed = between(w.rng, W.runOff);
  } else if (w.phase === 'run') {
    w.phase = 'correct';
    w.goal = tol * between(w.rng, [-W.correctTo, W.correctTo]);
    w.speed = between(w.rng, W.correct);
  } else {
    w.phase = 'hold';
    w.t = between(w.rng, W.holdS);
  }
}

/** The parts of a road where the car must be on the middle: where another path takes it over. */
function atSeam(veh, tr) {
  const s = tr.dir * veh.u;
  if (tr.nroad) return Math.min(s, tr.nroad.L - s) < CONFIG.wander.seamM;
  if (veh.lane !== -1) return false;
  return (veh.ramp && s < veh.ramp.s0) || (veh.exit && s > veh.exit.sGore - CONFIG.wander.seamM);
}

/** One frame. `steady`: this driver wants another lane or is on its way there, and stops wandering. */
export function stepWander(veh, tr, dt, steady) {
  const W = CONFIG.wander, w = veh.sw;
  if (!w) return;
  const k = clamp(veh.v / (30 * KMH), 0, 1); // (a car that stands still does not move sideways)
  const windy = (veh.type === 'truck' || veh.type === 'van') && veh.wanderTol > 0 ? W.gustM * clamp((veh.v / KMH - 60) / 10, 0, 1) : 0;
  let goal = 0, speed = W.steadySpeed, acc = W.steadyAcc;
  if (steady || !veh.wanderTol || atSeam(veh, tr)) {
    w.look = 0;
    w.behindT = 0;
    w.phase = 'hold';
    w.t = 1;
  } else {
    const look = lookPast(veh, tr, dt);
    if (look != null) {
      goal = look;
      speed = W.lookSpeed;
    } else {
      goal = w.goal;
      if (tr.bendAt) {
        // toward the inside of the bend: a positive k is a left one along the road
        const bend = tr.bendAt(tr.dir * veh.u) * tr.dir;
        goal -= Math.sign(bend) * w.cut * Math.min(isHeavy(veh) ? W.bendHeavyM : W.bendM, W.bendGain * Math.abs(bend));
      }
      speed = w.speed + (tr.bendAt ? 0.05 : 0);
      if (w.speed < W.lookSpeed) acc = W.acc;
    }
    // the lean before a move eases back on its own: together they stay inside the line
    const lim = Math.max(0, limit(veh, tr) - windy), d = veh.drift || 0;
    goal = clamp(goal, Math.min(0, -lim - d), Math.max(0, lim - d));
    if (look == null) {
      if (w.phase === 'hold') w.t -= dt;
      if (w.phase === 'hold' ? w.t <= 0 : Math.abs(goal - w.x) < 0.02) nextPhase(veh, tr);
    }
  }
  const err = goal - w.x;
  const want = Math.sign(err) * Math.min(speed, Math.abs(err) / 0.35, Math.sqrt(2 * acc * Math.abs(err)));
  w.v += clamp(want - w.v, -acc * dt, acc * dt);
  w.x += w.v * k * dt;
  w.gustK = Math.min(1, w.gustK + dt / 2); // (a car that just appeared does not start in mid-swing)
  w.gust = windy ? w.gustK * windy * gustAt(tr.dir * veh.u) * Math.sin((tr.time * 2 * Math.PI) / W.gustPeriodS + w.gustPh) : 0;
}
