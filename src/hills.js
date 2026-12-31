// F-48, the high land: the far land's hills round you, as numbers only, for the picture (hillsView.js) and for
// what is planted. No Three.js, and nothing the sim reads: the ground itself is farGround.js, from the one map.
import { hash01, smooth01 } from './util.js';
import { FAR_Y } from './land.js';
import { CUT } from './farGround.js';

export const HG = { n: 256, cell: 40 }; // the grid: cells a side, metres a cell of the middle patch
const N = HG.n, M = N - 1, C = HG.cell, HALF = N / 2;

const grad = (i, j, salt) => hash01(Math.imul(i, 73856093) ^ Math.imul(j, 19349663), salt) * Math.PI * 2;
/** Smooth gradient noise, about -0.7 to 0.7, one wave in about 1.6 units. */
export function noise(x, z, salt) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
  const f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const g = (a, b) => {
    const w = grad(i + a, j + b, salt);
    return Math.cos(w) * (u - a) + Math.sin(w) * (v - b);
  };
  const p = f(u), q = f(v);
  const a = g(0, 0), b = g(1, 0), c = g(0, 1), d = g(1, 1);
  return a + (b - a) * p + (c - a) * q + (a - b - c + d) * p * q;
}
/**
 * Three of these lie still on the world, 160 m, 40 m and 10 m a cell: heights and slopes straight from the
 * ground, and what else the picture wants to know of each cell (`more`: hillsView.js asks where the woods are).
 */
class Patch {
  constructor(H, by) {
    Object.assign(this, { H, by, cell: by * CUT.cell, S: new Float32Array(4 * N * N), ci: null, cj: null, todo: [], left: 0, version: 0 });
  }

  centre(x, z) {
    const i = Math.round(x / this.cell), j = Math.round(z / this.cell), { ci, cj } = this;
    if (i === ci && j === cj) return;
    this.ci = i;
    this.cj = j;
    const add = (i0, i1, j0, j1) => {
      if (i0 >= i1 || j0 >= j1) return;
      this.todo.push({ i0, i1, j1, i: i0, j: j0 });
      this.left += (i1 - i0) * (j1 - j0);
    };
    if (ci == null || Math.abs(i - ci) >= N || Math.abs(j - cj) >= N) {
      this.todo = [];
      this.left = 0;
      add(i - HALF, i + HALF, j - HALF, j + HALF);
      return;
    }
    if (i > ci) add(ci + HALF, i + HALF, j - HALF, j + HALF);
    else add(i - HALF, ci - HALF, j - HALF, j + HALF);
    const a = Math.max(i, ci) - HALF, b = Math.min(i, ci) + HALF; // (the columns that were there already)
    if (j > cj) add(a, b, cj + HALF, j + HALF);
    else add(a, b, j - HALF, cj - HALF);
  }

  /** Work out at most n cells of what came in; gives how many it did. */
  fill(ground, n, more) {
    const { H, S, by, ci, cj } = this, k = 1 / (2 * this.cell);
    let did = 0;
    while (this.todo.length && did < n) {
      const r = this.todo[0], { i, j } = r;
      if (++r.i === r.i1) {
        r.i = r.i0;
        if (++r.j === r.j1) this.todo.shift();
      }
      this.left--;
      if (i < ci - HALF || i >= ci + HALF || j < cj - HALF || j >= cj + HALF) continue; // (it went out again)
      const q = (i & M) + N * (j & M), at = (a, b) => ground.cell((i + a) * by, (j + b) * by);
      H[q] = at(0, 0) - FAR_Y;
      S[4 * q] = (at(1, 0) - at(-1, 0)) * k;
      S[4 * q + 1] = (at(0, 1) - at(0, -1)) * k;
      if (more) S[4 * q + 2] = more(ground, i * this.cell, j * this.cell);
      did++;
    }
    if (did) this.version++;
    return did;
  }

  /** The height here above FAR_Y, blended as the shader does. */
  at(x, z) {
    return spline(x / this.cell, z / this.cell, (i, j) => this.H[(i & M) + N * (j & M)]);
  }
}

/** Where the picture goes over from the fine cells to the coarse and from those to the far ones, metres from you; and the cells worked out a frame. */
export const FINE = { from: 800, to: 1100, frame: 100, unseen: 600 };
export const WIDE = { from: 3700, to: 4700 };

/** Heights blended round cell (u, v) as the picture's shader does. */
function spline(u, v, cell) {
  const i = Math.floor(u), j = Math.floor(v);
  const w = (t) => [((1 - t) ** 3) / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, (t * t * t) / 6];
  const a = w(u - i), b = w(v - j);
  let h = 0;
  for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) h += a[p] * b[q] * cell(i + p - 1, j + q - 1);
  return h;
}

export class Hills {
  constructor() {
    const patch = (cell) => new Patch(new Float32Array(N * N), cell / CUT.cell);
    Object.assign(this, { fine: patch(CUT.cell), wide: patch(C), far: patch(4 * C), x: 0, z: 0, version: 0 });
  }

  /** One frame at (x, z); `unseen`: you are in the tunnel on your way there, so a few cells at a time. */
  update(ground, x, z, unseen = false) {
    const { fine, wide, far } = this;
    this.x = x;
    this.z = z;
    fine.centre(x, z);
    wide.centre(x, z);
    far.centre(x, z);
    // (all at once when you are put down somewhere new; from the tunnel bit by bit)
    let n = unseen ? FINE.unseen : fine.left + wide.left + far.left > 20000 ? Infinity : FINE.frame;
    for (const patch of [fine, wide, far]) if (n > 0) n -= patch.fill(ground, n, this.more);
    this.version = fine.version + wide.version + far.version;
  }

  /** Metres above FAR_Y, blended as the picture's shader does. */
  at(x, z) {
    const d = Math.hypot(x - this.x, z - this.z), { fine, wide, far } = this;
    const k = smooth01((FINE.to - d) / (FINE.to - FINE.from)), f = smooth01((d - WIDE.from) / (WIDE.to - WIDE.from));
    return (k ? k * fine.at(x, z) : 0) + (k < 1 && f < 1 ? (1 - k) * (1 - f) * wide.at(x, z) : 0) + (f ? f * far.at(x, z) : 0);
  }
}
