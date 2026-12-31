// F-48, the high land: the far land's own ground, as a function of the place. Numbers only: no
// Three.js, no CONFIG, nothing kept. Places are the map's (metres; (0, 0) is the far junction's
// bridge, z runs along the motorway there, x to its left) and heights the world's own y.
import { hash01, smooth01 } from './util.js';

/** The valley floor: the level of the fields beside today's N-roads (N_FIELD_Y). */
export const FLOOR = -0.27;
/** The motorway's valley: level to `flat` metres from its line (and `room` more round the junction), then easing up over `ease`. */
export const VALLEY = { flat: 340, ease: 900, room: 460 };
/** A rare hill: twice as high within `flat` m of its top, as before from `out` m. */
export const RARE = { flat: 375, out: 1875 };

const grad = (i, j, salt) => hash01(Math.imul(i, 73856093) ^ Math.imul(j, 19349663), salt) * Math.PI * 2;
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
/** Smooth gradient noise, about -0.7 to 0.7. */
function noise(x, z, salt) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, p = fade(u), q = fade(v);
  const g = (a, b) => {
    const w = grad(i + a, j + b, salt);
    return Math.cos(w) * (u - a) + Math.sin(w) * (v - b);
  };
  const a = g(0, 0), b = g(1, 0), c = g(0, 1), d = g(1, 1);
  return a + (b - a) * p + (c - a) * q + (a - b - c + d) * p * q;
}

/** Metres from (x, z) to a line of places [[x, z], ...]. */
export function toLine(pts, x, z) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1][0], az = pts[i - 1][1], dx = pts[i][0] - ax, dz = pts[i][1] - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, (ax + t * dx - x) ** 2 + (az + t * dz - z) ** 2);
  }
  return Math.sqrt(best);
}

/**
 * The land: `(x, z) => y`. `rare` are the places [x, z] where it stands twice as high, `valley`
 * the motorway's line through the far land (null: none).
 */
export function makeLand({ salt, rare = [], valley = null }) {
  const R = VALLEY.flat + VALLEY.room + VALLEY.ease;
  let box = null;
  if (valley) {
    const xs = valley.map((p) => p[0]), zs = valley.map((p) => p[1]);
    box = [Math.min(...xs) - R, Math.max(...xs) + R, Math.min(...zs) - R, Math.max(...zs) + R];
  }
  return (x, z) => {
    let k = 1;
    if (box && x > box[0] && x < box[1] && z > box[2] && z < box[3]) {
      k = smooth01((Math.min(toLine(valley, x, z), Math.max(0, Math.hypot(x, z) - VALLEY.room)) - VALLEY.flat) / VALLEY.ease);
      if (k === 0) return FLOOR;
    }
    let h = 62 + 235 * noise(x / 1500 + 3.3, z / 1500 - 7.1, salt * 8) + 26 * noise(x / 620, z / 620, salt * 8 + 1) + 4 * noise(x / 240, z / 240, salt * 8 + 2);
    if (h > 140) h = 140 + 50 * Math.tanh((h - 140) / 50); // (round tops)
    h = (h + Math.sqrt(h * h + 300)) / 2 - 4; // (it eases into the valley floor)
    for (const [a, b] of rare) {
      const d = Math.hypot(x - a, z - b);
      if (d < RARE.out) h *= 1 + smooth01((RARE.out - d) / (RARE.out - RARE.flat));
    }
    return FLOOR + h * k;
  };
}
