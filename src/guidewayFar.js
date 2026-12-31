// F-48, the high land, build E: what carries the guideway, by the height it runs at, and the whole of it as you see
// it from afar: a plain deck and plain piers to 6 km, made once.
//
// Up to 12 m over the land it stands on pillars 35 m or so apart; higher on heavy piers about 75 m apart, with a
// girder that grows deeper towards them; where it lies within LOW of the land there is a low wall under it instead.
import * as THREE from 'three';
import { GeoBuilder } from './geo.js';
import { GW } from './guideMap.js';
import { bankOf } from './guideway.js';
import { hash01 } from './util.js';

export const STEP = 5; // m between two cross-sections of a deck
export const LOW = 6; // m over the land: nearer than this a wall
const HIGH = 12, SPAN = 75; // m: from here on heavy piers, so far apart
export const HALF_GIRDER = 1.45; // m, half the width of the girder under the slab
const MID = 0.7; // m, its depth halfway two piers
const SEEN = 6000, AREA = 3000, ROW = 40; // m: how far it is drawn, a mesh's area, between two cross-sections

/** Where line `e` still lies against the one it leaves or comes into: { a, b: its own metres, side, at(s) } for each. */
function besides(e) {
  return e.beside.map((b) => {
    const rows = [], dir = b.end ? -1 : 1, p = {};
    let side = 0, sM = b.at;
    for (let d = 0; d <= Math.min(1500, e.line.L); d += STEP) {
      const s = b.s + dir * d;
      e.line.sample(s, p);
      const q = b.line.project(p.x, p.z, sM + (b.back ? d : dir * d) - (d ? (b.back ? d : dir * d) - (b.back ? STEP : dir * STEP) : 0), {});
      sM = q.s;
      rows.push({ d, s: q.s, lat: q.lat });
      if (Math.abs(q.lat) >= GW.noseGap) {
        side = Math.sign(q.lat);
        break;
      }
    }
    side ||= Math.sign(rows[rows.length - 1].lat);
    const far = rows[rows.length - 1].d, from = rows.find((r) => Math.abs(r.lat) > 0.25) || rows[0], ends = [b.s, b.s + dir * far], on = [from.s, rows[rows.length - 1].s];
    return {
      line: b.line, side, a: Math.min(...ends), b: Math.max(...ends), open: { a: Math.min(...on), b: Math.max(...on), side },
      at(s) {
        const u = Math.min(rows.length - 1, Math.max(0, Math.abs(s - b.s) / STEP)), i = Math.min(rows.length - 2, Math.floor(u)), f = u - i;
        return { s: rows[i].s + (rows[i + 1].s - rows[i].s) * f, lat: rows[i].lat + (rows[i + 1].lat - rows[i].lat) * f };
      },
    };
  });
}

export class Carry {
  constructor(map) {
    Object.assign(this, { map, kept: new Map(), lines: map.guide.lines.map((e) => ({ ...e, at: besides(e) })) });
  }

  /** May something stand here under a deck at height y: no road and no other line passes below? `r` its half width. */
  free(x, z, y, r) {
    const { ground, frame } = this.map, m = frame.map(x, z);
    return !ground.around(m.x, m.z, 3).some((t) => t.y < y - 3 && t.d < (t.track ? 9.5 : t.flat > 16 ? 24 : 5.5) + r);
  }

  /** The places of a line's piers, about SPAN / 2 apart: the even ones are where a heavy one may stand. [s, ...] */
  places(e) {
    let at = this.kept.get(e.line);
    if (at) return at;
    const { L } = e.line, even = this.map.guide.stations(e.line, SPAN) || [];
    // (where the line runs on a track of the map: beside the other direction's)
    const own = even.length ? even[0] : L, n = Math.max(1, Math.round(own / SPAN)), all = [...Array.from({ length: n }, (_, i) => (own * i) / n), ...even];
    if (all[all.length - 1] < L - 20) all.push(L);
    at = all.flatMap((s, i) => (i + 1 < all.length ? [s, (s + all[i + 1]) / 2] : [s]));
    this.kept.set(e.line, at);
    at.pier = new Array(at.length);
    return at;
  }

  /** Pier i of a line: { s, big }, or null where none stands. */
  pier(e, i) {
    const at = this.places(e);
    if (i < 0 || i >= at.length || e.at.some((b) => at[i] > b.a - 20 && at[i] < b.b + 2)) return null; // (the deck it lies against has its own)
    if (at.pier[i] !== undefined) return at.pier[i];
    const p = {}, y0 = e.line.yAt(at[i]), over = (s) => (e.line.sample(s, p), e.line.yAt(s) - this.map.ground.bareAt(p.x, p.z));
    const h = over(at[i]), big = h > HIGH;
    let got = null;
    if (h > LOW - 1 && !(big && i % 2)) for (const d of [0, 6, -6, 12, -12, 18, -18]) {
      const s = at[i] + d;
      if (s < 0 || s > e.line.L || over(s) < LOW - 1) continue; // (`over` leaves its place in p)
      if (!this.free(p.x, p.z, y0, big ? 2.4 : 1)) continue;
      got = { s, big };
      break;
    }
    return (at.pier[i] = got);
  }

  index(e, s) {
    const at = this.places(e);
    let lo = 0, hi = at.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (at[m] <= s) lo = m;
      else hi = m;
    }
    return lo;
  }

  /** The piers that stand in [s0, s1). */
  piers(e, s0, s1) {
    const out = [];
    for (let i = this.index(e, s0) - 1, n = this.index(e, s1) + 2; i <= n; i++) {
      const q = this.pier(e, i);
      if (q && q.s >= s0 && q.s < s1) out.push(q);
    }
    return out;
  }

  /** How deep the girder under the slab is at s: deepest at a heavy pier, none where the deck runs low. */
  girder(e, s) {
    let i = this.index(e, s);
    i -= i % 2;
    const a = this.pier(e, i), b = this.pier(e, i + 2), deep = (q) => (q && q.big ? Math.min(3, 1.5 + 0.012 * (e.line.yAt(q.s) - this.map.ground.bareAt(...this.at(e, q.s)))) : 0);
    const at = this.places(e), s0 = a ? a.s : at[i], s1 = b ? b.s : at[Math.min(at.length - 1, i + 2)], u = s1 > s0 ? Math.min(1, Math.max(0, (s - s0) / (s1 - s0))) : 0;
    const da = deep(a), db = deep(b), mid = da && db ? MID : da || db ? MID / 2 : 0, k = Math.abs(1 - 2 * u), end = u < 0.5 ? da : db;
    return mid + (end - mid) * k * k;
  }
  at(e, s) {
    const p = e.line.sample(s, {});
    return [p.x, p.z];
  }
}

export class GuidewayFar {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.map = null;
    // (near by it lies inside the real one; from some 1,000 m on it swells to that one's size)
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, side: THREE.DoubleSide });
    this.mat.onBeforeCompile = (sh) => {
      sh.vertexShader = `attribute vec3 swell;\n${sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position;
        transformed += swell * smoothstep(900., 1400., length((modelViewMatrix * vec4(position, 1.)).xyz));`)}`;
    };
    this.mat.customProgramCacheKey = () => 'f48farguideway';
  }

  update(map, p) {
    this.group.visible = !!map;
    if (!map) return;
    if (map !== this.map) this.make(map);
    for (const m of this.group.children) {
      const { center: c, radius } = m.geometry.boundingSphere;
      m.visible = Math.hypot(m.position.x + c.x - p.x, m.position.z + c.z - p.z) - radius < SEEN;
    }
  }

  make(map) {
    for (const m of [...this.group.children]) {
      this.group.remove(m);
      m.geometry.dispose();
    }
    this.map = map;
    const carry = (map.carry ||= new Carry(map)), areas = new Map(), { ground } = map;
    const area = (x, z) => {
      const i = Math.floor(x / AREA), j = Math.floor(z / AREA), k = `${i}:${j}`;
      if (!areas.has(k)) areas.set(k, { ox: (i + 0.5) * AREA, oz: (j + 0.5) * AREA, b: new GeoBuilder(true), swell: [] });
      return areas.get(k);
    };
    /** One face, each corner { p: where it is inside the real one, q: where from afar }. */
    const face = (A, a, b, c, d, col) => {
      A.b.quad(a.p, b.p, c.p, d.p, [0, 0], [0, 0], [0, 0], [0, 0], col);
      A.swell.push(a, b, c, a, c, d); // (as the builder lays its corners)
    };
    for (const e of carry.lines) {
      const { line } = e, n = Math.max(2, Math.ceil(line.L / ROW)), p = {};
      const sec = (s, A) => {
        line.sample(s, p);
        const y = line.yAt(s), k = bankOf(line, s, GW.v), cb = Math.cos(k), sb = Math.sin(k), g = carry.girder(e, s);
        const P = (l, v) => [p.x - A.ox + p.nx * (l * cb - v * sb), y + l * sb + v * cb, p.z - A.oz + p.nz * (l * cb - v * sb)];
        return [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([l, v]) => ({ p: P(l * 2, v > 0 ? -0.12 : -0.4), q: P(l * GW.half, v > 0 ? 0.3 : -0.5 - 0.8 * g) }));
      };
      for (let i = 0; i < n; i++) {
        const s0 = (line.L * i) / n, s1 = (line.L * (i + 1)) / n;
        if (e.at.some((q) => s0 >= q.a && s1 <= q.b)) continue; // (inside the deck it leaves or comes into)
        line.sample(s0, p);
        const A = area(p.x, p.z), a = sec(s0, A), b = sec(s1, A), t = 0.6 + 0.08 * hash01(i, 455);
        face(A, a[0], a[1], b[1], b[0], [t * 0.62, t * 0.34, t * 0.27]); // (the red lane between pale kerbs)
        for (const [u, v] of [[1, 2], [2, 3], [3, 0]]) face(A, a[u], a[v], b[v], b[u], [t, t * 0.98, t * 0.93]);
      }
      for (const q of carry.piers(e, 0, line.L + 1)) {
        line.sample(q.s, p);
        const A = area(p.x, p.z), y1 = line.yAt(q.s) - 0.45, y0 = ground.bareAt(p.x, p.z) - 2, t = 0.62;
        if (!q.big) continue; // (a slim pillar of a low stretch is nothing from there)
        const h = y1 - y0, foot = 0.8 + 0.009 * h, box = (r, y, k) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([l, d]) => {
          const at = (w) => [p.x - A.ox + (p.nx * l + p.tx * d * 0.6) * w, y, p.z - A.oz + (p.nz * l + p.tz * d * 0.6) * w];
          return { p: at(r * 0.5), q: at(r * k) };
        });
        const lo = box(foot, y0, 1.25), hi = box(0.8, y1, 1.25);
        for (let k = 0; k < 4; k++) face(A, lo[k], lo[(k + 1) % 4], hi[(k + 1) % 4], hi[k], [t, t * 0.98, t * 0.93]);
      }
    }
    for (const A of areas.values()) {
      const g = A.b.build(), pos = g.attributes.position, off = new Float32Array(pos.count * 3);
      A.swell.forEach((c, i) => c.p.forEach((v, k) => (off[3 * i + k] = c.q[k] - v)));
      g.setAttribute('swell', new THREE.BufferAttribute(off, 3));
      const m = new THREE.Mesh(g, this.mat);
      m.position.set(A.ox, 0, A.oz);
      g.boundingSphere.radius += 5;
      this.group.add(m);
    }
  }
}
