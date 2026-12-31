// F-48, the high land, build B: what a slope does to a car. A road may have `gradeAt(s)`: metres up per
// metre along s. A road without it is level, and nothing here is asked. Used by the player's car and by the traffic.
import { KMH, clamp } from './util.js';

export const G = 9.81;

/** How steep a road is at s, metres up per metre along s (0: level, or a road that knows no slope). */
export const gradeOf = (road, s) => (road && road.gradeAt ? road.gradeAt(s) : 0);

/** What an engine has for its load, W/kg. The far land's lorries: 700 kW for 44 tonnes, 90 km/h up 6.5%. */
const POWER = { car: 55, van: 38, caravan: 36, truck: 15.9 };

/** The most a car of this type can accelerate at speed v up a slope of `grade` (m/s², under 0 when it is too steep for its speed). */
export const climbAcc = (type, v, grade) => (POWER[type] ?? POWER.car) / Math.max(v, 3) - G * grade;

const TOP_LOOK = 80; // m: how far ahead a driver looks for the road to fall away
const TOP_EASE = 3.5; // km/h: the most anyone eases off for a top they cannot see over (at 5 a car came 7 under its own speed)

/**
 * How much a driver eases off just before a blind top (m/s). `now` is the slope they climb, `then` the
 * slope TOP_LOOK further on, `share` (0..1) how careful they are.
 */
export const easeForTop = (now, then, share) => (now <= 0 ? 0 : TOP_EASE * KMH * share * clamp(now / 0.02, 0, 1) * clamp((now - then - 0.02) / 0.025, 0, 1));
export { TOP_LOOK };

/** Down a slope drivers leave more room: up to a fifth more at 8%. */
export const roomDown = (grade) => (grade < 0 ? 1 + 0.2 * clamp(-grade / 0.08, 0, 1) : 1);
