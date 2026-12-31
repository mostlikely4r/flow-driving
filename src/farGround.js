// F-48, the high land, build C: the ground of the far land's map, `landAt` with the cuttings and banks its
// roads make. One function of the place, for the car's wheels (NEdge.groundY) and for the picture (hills.js).
// Numbers only: no Three.js and no CONFIG. Places are the world's.
//
// The truth is a grid that lies still on the world, one height every CUT.cell m, blended as the picture's
// shader blends it. So what is drawn and what is driven on can never differ. Under a road the ground dips out
// of the way (CUT.sink): the road draws its own strip there, out to CUT.out, where it meets this ground.
import { toLine } from './farLand.js';
import { curveAt } from './farMap.js';
import { clamp, smooth01 } from './util.js';

export const CUT = {
  cell: 10,
  field: 0.37, // the field beside a road lies this far under its asphalt (NY - N_FIELD_Y)
  sink: 1.4, // ...and this ground so far under that field, below the road's own strip
  flat: 16, // m from a road's middle: here its bank begins...
  out: 31, // ...and here its strip ends, on this ground
  hub: 45, hubOut: 60, // the same two round a roundabout
  bank: 0.33, soft: 500, // a bank of 1 in 3, easing out
  reach: 130, // m from a road where it is no longer felt
  under: 3.8, deck: 12, side: 0.5, // no bank comes nearer than this under the guideway, so far each side of its middle, then 1 in 2
};
/** The motorway's own land lies on the far plane (land.js) to `out`; from `out + ease` on it is the map's. */
const HOME = { y: -1.7, out: 330, ease: 70 };
const BOX = 130; // m, a cell of the index of the roads: no smaller than CUT.reach
const HALF = 1024, KEEP = 400000;

export class FarGround {
  /**
   * land: (x, z) => y on the map; frame: where the map lies (farMap.js); roads and tracks: the control points
   * [[x, y, z], ...] of each line; hubs: [{ x, y, z }]; valley: the motorway's line; pads: [{ x, z, r, y }] on the map, level at y
   * (none: on the far plane, for what stands beside the motorway).
   */
  constructor({ land, frame, roads, tracks, hubs, valley, pads = [] }) {
    Object.assign(this, { land, frame, valley, pads });
    this.kept = new Map();
    this.boxes = new Map();
    this.near = new Uint8Array(HALF * HALF); // 1: a road, 2: a track in this box or one beside it
    const add = (e, bit) => {
      const a = Math.floor(e.x / BOX) + HALF / 2, b = Math.floor(e.z / BOX) + HALF / 2, k = a + b * HALF;
      if (this.boxes.has(k)) this.boxes.get(k).push(e);
      else this.boxes.set(k, [e]);
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) this.near[a + u + (b + v) * HALF] |= bit;
    };
    for (const rows of roads) rows.forEach((p, i) => add({ rows, i, x: p[0], z: p[2], track: false }, 1));
    for (const rows of tracks) rows.forEach((p, i) => add({ rows, i, x: p[0], z: p[2], track: true }, 2));
    for (const h of hubs) add({ rows: null, y: h.y, x: h.x, z: h.z, track: false }, 1);
    this.o = new Float64Array(9);
    this.box = null;
    if (valley) {
      const xs = valley.map((p) => p[0]), zs = valley.map((p) => p[1]), R = HOME.out + HOME.ease;
      this.box = [Math.min(...xs) - R, Math.max(...xs) + R, Math.min(...zs) - R, Math.max(...zs) + R];
    }
  }

  /** The land with no road on it, at a place of the map; the motorway's own land lies on the far plane. */
  bare(x, z) {
    const h = this.land(x, z), b = this.box;
    if (!b || x < b[0] || x > b[1] || z < b[2] || z > b[3]) return h;
    return HOME.y + (h - HOME.y) * smooth01((toLine(this.valley, x, z) - HOME.out) / HOME.ease);
  }

  /** Is a guideway's line in this part of the map at all? */
  trackNear(x, z) {
    return !!(this.near[Math.floor(x / BOX) + HALF / 2 + (Math.floor(z / BOX) + HALF / 2) * HALF] & 2);
  }

  /** Every line's nearest places to (x, z), [{ d, y, flat, track }]: a road that comes back has more than one. */
  around(x, z, bits = 3) {
    const a = Math.floor(x / BOX) + HALF / 2, b = Math.floor(z / BOX) + HALF / 2, out = [];
    if (a < 1 || b < 1 || a > HALF - 2 || b > HALF - 2 || !(this.near[a + b * HALF] & bits)) return out;
    const d2 = (p) => (p[0] - x) ** 2 + (p[2] - z) ** 2;
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) for (const e of this.boxes.get(a + u + (b + v) * HALF) || []) {
      if (!(bits & (e.track ? 2 : 1))) continue;
      const q = (e.x - x) ** 2 + (e.z - z) ** 2;
      if (q > (CUT.reach + 10) ** 2) continue;
      if (!e.rows) {
        out.push({ d: Math.sqrt(q), y: e.y, flat: CUT.hub, track: false });
        continue;
      }
      const { rows, i } = e, n = rows.length - 1;
      if ((i && d2(rows[i - 1]) <= q) || (i < n && d2(rows[i + 1]) < q)) continue;
      out.push(this.nearest(rows, i, x, z, e.track));
    }
    return out;
  }

  /** Is this place of the map on level ground made for something, or within m metres of it? */
  onPad(x, z, m = 0) {
    return this.pads.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + m);
  }

  /** The curve's own nearest place, from its control point i on. */
  nearest(rows, i, x, z, track) {
    const o = this.o, n = rows.length - 1;
    let u = i;
    for (let k = 0; k < 4; k++) {
      curveAt(rows, u, o);
      const dx = o[0] - x, dz = o[2] - z, v2 = o[3] * o[3] + o[5] * o[5];
      const step = -(dx * o[3] + dz * o[5]) / Math.max(0.3 * v2, v2 + dx * o[6] + dz * o[8]);
      u = clamp(u + clamp(step, -0.7, 0.7), Math.max(0, i - 1), Math.min(n, i + 1));
      if (Math.abs(step) < 1e-4) break;
    }
    curveAt(rows, u, o);
    return { d: Math.hypot(o[0] - x, o[2] - z), y: o[1], flat: CUT.flat, track };
  }

  /** The highest a bank may come near the guideway (Infinity: it is not near), at a place of the map. */
  cap(x, z) {
    let y = Infinity;
    for (const t of this.around(x, z, 2)) y = Math.min(y, t.y - CUT.under + CUT.side * Math.max(0, t.d - CUT.deck));
    return y;
  }

  /** Where a road (a MapLine in the world) must stand on a bridge: its bank may not come up to it. [{ s0, s1 }] */
  bridgesOn(line) {
    const out = [], p = {};
    for (let s = 0; s <= line.L; s += 4) {
      line.sample(s, p);
      const top = line.yAt(s) - CUT.field;
      if (!(Math.min(this.capAt(p.x, p.z), this.capAt(p.x + p.nx * 8.3, p.z + p.nz * 8.3), this.capAt(p.x - p.nx * 8.3, p.z - p.nz * 8.3)) < top)) continue;
      const last = out[out.length - 1];
      if (last && s - last.s1 < 60) last.s1 = s + 8;
      else out.push({ s0: s - 8, s1: s + 8 });
    }
    return out;
  }

  /** How high a bank may come at a place in the world, for the guideway over it (Infinity: as high as it likes). */
  capAt(x, z) {
    const m = this.frame.map(x, z);
    return this.trackNear(m.x, m.z) ? this.cap(m.x, m.z) : Infinity;
  }

  /** Does a road of the map come within r metres of a place in the world? (Not its first 40 m at the motorway's junction.) */
  roadWithin(x, z, r) {
    const m = this.frame.map(x, z), n = Math.ceil(r / BOX), a = Math.floor(m.x / BOX) + HALF / 2, b = Math.floor(m.z / BOX) + HALF / 2;
    for (let v = -n; v <= n; v++) for (let u = -n; u <= n; u++) for (const e of this.boxes.get(a + u + (b + v) * HALF) || []) {
      if (!e.track && Math.hypot(e.x - m.x, e.z - m.z) < r + 10 && Math.hypot(e.x, e.z) > 100) return true;
    }
    return false;
  }

  /** The height at a place of the map, before it is blended. */
  raw(x, z) {
    let h = this.bare(x, z);
    const by = this.around(x, z, 3);
    let cap = Infinity;
    const press = [];
    for (const t of by) {
      if (t.track) cap = Math.min(cap, t.y - CUT.under + CUT.side * Math.max(0, t.d - CUT.deck));
      else press.push({ e: Math.max(0, t.d - t.flat), y: t.y - CUT.field - CUT.sink });
    }
    for (const p of this.pads) {
      const d = Math.hypot(p.x - x, p.z - z) - p.r;
      if (d < CUT.reach) press.push({ e: Math.max(0, d), y: p.y ?? HOME.y });
    }
    // (the nearest has the last word)
    press.sort((p, q) => q.e - p.e);
    for (const { e, y } of press) {
      const room = e * CUT.bank + (e * e) / CUT.soft;
      h = Math.min(Math.max(h, Math.min(y - room, cap)), y + room);
    }
    return h;
  }

  /** The grid's own height at its place (i, j): (i, j) * CUT.cell in the world. */
  cell(i, j) {
    const key = i * 67108864 + j; // (2^26: cells far past any map)
    let h = this.kept.get(key);
    if (h === undefined) {
      const m = this.frame.map(i * CUT.cell, j * CUT.cell);
      h = this.raw(m.x, m.z);
      if (this.kept.size >= KEEP) this.kept.clear();
      this.kept.set(key, h);
    }
    return h;
  }

  /** The ground at a place in the world. */
  at(x, z) {
    return blend((i, j) => this.cell(i, j), x / CUT.cell, z / CUT.cell);
  }

  /** The land with no road on it, at a place in the world. */
  bareAt(x, z) {
    const m = this.frame.map(x, z);
    return this.bare(m.x, m.z);
  }
}

const A = new Float64Array(4), B = new Float64Array(4);
const weights = (t, w) => {
  const s = 1 - t;
  w[0] = (s * s * s) / 6;
  w[1] = (3 * t * t * t - 6 * t * t + 4) / 6;
  w[2] = (3 * s * s * s - 6 * s * s + 4) / 6;
  w[3] = (t * t * t) / 6;
};
/** A grid of heights blended at (u, v) in cells, as the picture's shader does it (hillsView.js). */
export function blend(cell, u, v) {
  const i = Math.floor(u), j = Math.floor(v);
  weights(u - i, A);
  weights(v - j, B);
  let h = 0;
  for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) h += A[p] * B[q] * cell(i + p - 1, j + q - 1);
  return h;
}
