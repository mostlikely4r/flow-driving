// F-48, the high land: the far land's one map, read from farMap.json (made by tools/landmap.js,
// never by hand). Numbers only. Lines are made when first asked for; nothing is ever planned here.
//
// In the file a line is a row of places about 20 m apart, in millimetres [x, y, z]: the first two as
// they are, the rest as the change of the step before. They steer a uniform cubic B-spline: it starts
// and ends exactly on the first and last place, is exactly straight and level where they are, and
// its bends are never sharper than theirs.
import MAP from './farMap.json' with { type: 'json' };
import { Road, ROAD_STEP } from './road.js';
import { makeLand } from './farLand.js';
import { wrapAngle } from './util.js';

export { MAP };
export const landAt = makeLand({ salt: MAP.salt, rare: MAP.rare, valley: MAP.motorways[0].pts });

/** Rows of [x, y, z] (m) <-> the file's numbers. */
export function pack(rows) {
  const out = [], mm = rows.map((r) => r.map((v) => Math.round(v * 1000)));
  mm.forEach((r, i) => r.forEach((v, k) => out.push(i < 2 ? v : v - 2 * mm[i - 1][k] + mm[i - 2][k])));
  return out;
}
export function unpack(p) {
  const rows = [];
  for (let i = 0; i < p.length; i += 3) {
    const a = rows[rows.length - 1], b = rows[rows.length - 2];
    rows.push([0, 1, 2].map((k) => (b ? p[i + k] + 2 * a[k] - b[k] : p[i + k])));
  }
  return rows.map((r) => r.map((v) => v / 1000));
}

/** The spline's place and its first and second change at u (0 .. rows - 1), for x, y and z. */
export function curveAt(rows, u, out) {
  const n = rows.length - 1, i = Math.min(n - 1, Math.max(0, Math.floor(u))), t = u - i, w = 1 - t;
  const p1 = rows[i], p2 = rows[i + 1];
  for (let k = 0; k < 3; k++) {
    // (one place more at either end, straight on)
    const a = i ? rows[i - 1][k] : 2 * p1[k] - p2[k], b = p1[k], c = p2[k], d = i + 2 <= n ? rows[i + 2][k] : 2 * p2[k] - p1[k];
    out[k] = (w * w * w * a + (3 * t * t * t - 6 * t * t + 4) * b + (3 * w * w * w - 6 * w * w + 4) * c + t * t * t * d) / 6;
    out[3 + k] = (-w * w * a + (3 * t * t - 4 * t) * b - (3 * w * w - 4 * w) * c + t * t * d) / 2;
    out[6 + k] = w * (a - 2 * b + c) + t * (b - 2 * c + d);
  }
  return out;
}

const PAD = 120; // (straight and level on past both ends: a car on a node still has a frame)

/**
 * A line of the map as the game's own `Road`: a point every 2 m, s = 0 at its start and `L` at its end
 * (rounded to an even number: a scale of at most 1 in 2,000), and besides it `py` and `pg`, the height and
 * the slope (m up per m along s) at every point. `frame`: where the map lies in the world (null: map places).
 */
export class MapLine extends Road {
  constructor(rows, frame = null) {
    super(1);
    this.queue = [];
    const SUB = 4, n = (rows.length - 1) * SUB, len = new Float64Array(n + 1), o = new Float64Array(9);
    // how far along each quarter of a step is (Simpson)
    const speed = (u) => (curveAt(rows, u, o), Math.hypot(o[3], o[5]));
    let v0 = speed(0);
    for (let i = 1; i <= n; i++) {
      const m = speed((i - 0.5) / SUB), v1 = speed(i / SUB);
      len[i] = len[i - 1] + (v0 + 4 * m + v1) / (6 * SUB);
      v0 = v1;
    }
    this.L = 2 * Math.round(len[n] / 2);
    this.sStart = -PAD;
    const N = (this.L + 2 * PAD) / ROAD_STEP + 1, k = len[n] / this.L;
    this.px = new Array(N); this.pz = new Array(N); this.ph = new Array(N); this.pk = new Array(N);
    this.py = new Array(N); this.pg = new Array(N);
    let q = 0, h0 = null;
    for (let j = 0; j < N; j++) {
      const s = j * ROAD_STEP - PAD, over = s < 0 ? s : Math.max(0, s - this.L), at = Math.min(len[n], Math.max(0, s * k));
      while (q < n - 1 && len[q + 1] < at) q++;
      curveAt(rows, (q + (at - len[q]) / (len[q + 1] - len[q])) / SUB, o);
      const v = Math.hypot(o[3], o[5]);
      let h = Math.atan2(o[3], o[5]) + (frame ? frame.h : 0);
      if (h0 != null) h = h0 + wrapAngle(h - h0); // (headings run on, never round)
      h0 = h;
      const x = o[0] + (over * o[3]) / v, z = o[2] + (over * o[5]) / v;
      const w = frame ? frame.world(x, z) : { x, z };
      this.px[j] = w.x;
      this.pz[j] = w.z;
      this.ph[j] = h;
      this.pk[j] = over ? 0 : (o[6] * o[5] - o[8] * o[3]) / (v * v * v);
      this.pg[j] = o[4] / v;
      this.py[j] = o[1] + over * this.pg[j];
    }
    this.cx = this.px[N - 1];
    this.cz = this.pz[N - 1];
    this.heading = this.ph[N - 1];
  }

  planMore() {
    this.queue.push({ len: 400, k0: 0, k1: 0 });
  }

  extend() {
    super.extend();
    const g = this.pg[this.pg.length - 1];
    this.py.push(this.py[this.py.length - 1] + g * ROAD_STEP);
    this.pg.push(g);
  }

  #of(a, s) {
    this.ensure(s);
    const f = Math.max(0, (s - this.sStart) / ROAD_STEP), i = Math.floor(f);
    return a[i] + (a[i + 1] - a[i]) * (f - i);
  }

  /** The height of the asphalt (or the track's top) at s. */
  yAt(s) {
    return this.#of(this.py, s);
  }

  /** Metres up per metre along s. */
  gradeAt(s) {
    return this.#of(this.pg, s);
  }
}

/** Where the map lies in the world: `road` is the motorway, `sBridge` the far junction's bridge on it. */
export function frameOf(road, sBridge) {
  const p = road.sample(sBridge, {}), c = Math.cos(p.h), n = Math.sin(p.h);
  return {
    h: p.h,
    world: (x, z) => ({ x: p.x + x * c + z * n, z: p.z - x * n + z * c }),
    map: (x, z) => ({ x: (x - p.x) * c - (z - p.z) * n, z: (x - p.x) * n + (z - p.z) * c }),
  };
}

const made = new WeakMap();
/** The line of a link or a guideway stretch of the map, in the world (`frame`) or on the map (null). */
export function lineOf(item, frame = null) {
  const had = made.get(item);
  if (had && had.frame === frame) return had.line;
  const line = new MapLine(unpack(item.p), frame);
  made.set(item, { frame, line });
  return line;
}

/** The links that meet at a hub (or one of the junction's two rings): [{ link, end }], `end` 0 where the link starts there. */
export const armsOf = (hub) => MAP.links.flatMap((link) => (link.a === hub ? [{ link, end: 0 }] : link.b === hub ? [{ link, end: 1 }] : []));
