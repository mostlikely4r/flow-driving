// F-48 far skies, build C: the shade of the day's clouds on the far land, as numbers only: one small
// noise that repeats every TILE metres, made from a seed. The shaders (cloudShade.js) read the same
// noise as a texture, so the sun's disc and the ground under you always agree.
import { hash01, smooth01 } from './util.js';

export const CLOUD = {
  n: 128, tile: 4096, // texels a side, metres it covers
  v: 12, dir: [-0.936, -0.351], // m/s, the way the sky's thin clouds go (farSky.js: uT * (.004, .0015))
  dark: 0.35, // what is left of the sun in the middle of a shade
};
const N = CLOUD.n;

/** N x N values 0..1, 1 in full shade, about 40% of the land in shade. */
export function cloudMap(seed = 1) {
  const f = new Float32Array(N * N);
  const layer = (cells, amp, salt) => {
    const g = (i, j) => hash01(((i + cells) % cells) + 97 * ((j + cells) % cells), seed * 16 + salt);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i / N) * cells, z = (j / N) * cells, a = Math.floor(x), b = Math.floor(z), u = smooth01(x - a), v = smooth01(z - b);
      f[i + N * j] += amp * ((g(a, b) * (1 - u) + g(a + 1, b) * u) * (1 - v) + (g(a, b + 1) * (1 - u) + g(a + 1, b + 1) * u) * v);
    }
  };
  layer(7, 1, 1); // (waves of about 1,200, 600 and 300 m)
  layer(13, 0.5, 2);
  layer(29, 0.2, 3);
  const mid = Float32Array.from(f).sort()[Math.floor(N * N * 0.6)];
  return f.map((q) => smooth01((q - mid) / 0.22 + 0.5));
}

/** How far the shade has gone at time t: what to add to a place before looking it up, within one tile. */
export function cloudDrift(t, out = {}) {
  const T = CLOUD.tile, m = (q) => ((q % T) + T) % T;
  out.x = m(-CLOUD.dir[0] * CLOUD.v * t);
  out.z = m(-CLOUD.dir[1] * CLOUD.v * t);
  return out;
}

/** The share of the sun that reaches (x, z), base coordinates, at time t: CLOUD.dark to 1. */
export function cloudLight(map, x, z, t) {
  const d = cloudDrift(t), at = (q) => (q / CLOUD.tile) * N - 0.5;
  const u = at(x + d.x), v = at(z + d.z), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  const g = (p, q) => map[(((p % N) + N) % N) + N * (((q % N) + N) % N)];
  const s = (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
  return 1 - (1 - CLOUD.dark) * s;
}
