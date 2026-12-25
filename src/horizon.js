// F-68 step 6: where the night horizon glows, without any rendering: two far towns
// in fixed compass directions, so they move round as the road bends, and now and
// then the light of greenhouses. `environment.js` paints them on the night sky.
import { CONFIG } from './config.js';
import { hash01, smooth01 } from './util.js';

const h = (k) => hash01((CONFIG.seed | 0) * 31 + 7, 700 + k);
const GREEN_BLOCK = 6000; // the greenhouses' glow comes and goes in blocks of this
const FADE = 900;

/**
 * [{ az, width, height, color }]: az is a compass direction in radians (0 is +z,
 * the way the road sets off), width and height are in radians, color is linear.
 * One town lies ahead of the first kilometres, the other about behind them; the
 * third is the greenhouses', whose strength `greenGlowAt(s)` gives.
 */
export function horizonGlows() {
  const side = h(0) < 0.5 ? 1 : -1;
  const az = side * (0.15 + 0.3 * h(1));
  const violet = h(5) < 0.5;
  return [
    { az, width: 0.3 + 0.12 * h(2), height: 0.045, color: [0.085, 0.036, 0.011] },
    { az: az + Math.PI + (h(3) - 0.5) * 1.2, width: 0.2 + 0.1 * h(4), height: 0.034, color: [0.055, 0.024, 0.008] },
    { az: az - side * (0.8 + 0.5 * h(6)), width: 0.13, height: 0.03, color: violet ? [0.034, 0.008, 0.05] : [0.062, 0.042, 0.009] },
  ];
}

/** 0..1: how strong the greenhouses' glow is at s (none of it in about half the blocks). */
export function greenGlowAt(s) {
  const b = Math.floor(s / GREEN_BLOCK), d = s - b * GREEN_BLOCK;
  if (hash01(b * 131 + (CONFIG.seed | 0) * 31, 710) > 0.5) return 0;
  return smooth01(d / FADE) * smooth01((GREEN_BLOCK - d) / FADE);
}
