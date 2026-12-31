// F-48, the high land, build D: what else lies on the far land's hills in the distance: every road of its map as
// a plain ribbon (it lies just under a road that is drawn whole, so nothing has to give way), the motorway too,
// and its farms and villages: plain houses with a gable roof, a lit window at night. All made once, for the eye only.
import * as THREE from 'three';
import { GeoBuilder, groundQuad } from './geo.js';
import { MAP, lineOf } from './farMap.js';
import { beforeView } from './farFields.js';
import { toLine } from './farLand.js';
import { hash01, mulberry32 } from './util.js';

const Z4 = [[0, 0], [0, 0], [0, 0], [0, 0]];
const PIECE = 1500, SEEN = 7500; // m of road a mesh; how far it is drawn
const AREA = 3000, HOUSES = 6500; // m, one mesh of houses; how far it is drawn
const LOW = 0.25; // m under the road it stands for
const VILLAGE = { every: 1300, share: 0.75, homeOff: 420, high: 24, slope: 0.07, n: [14, 30], r: 130 };
const FARM = { every: 820, share: 0.6, homeOff: 380, slope: 0.15 };
const OFF_ROAD = 22;

/** The houses of the whole map, in the world: [{ x, y, z, h, w, l, tall, tint }]. */
export function housesOn(map) {
  const { ground, frame } = map, out = [], valley = MAP.motorways[0].pts, R = MAP.half * 0.98;
  const steep = (x, z, r = 25) => Math.hypot(ground.bare(x + r, z) - ground.bare(x - r, z), ground.bare(x, z + r) - ground.bare(x, z - r)) / (2 * r);
  const free = (x, z, r) => !ground.around(x, z, 3).some((t) => t.d < r + (t.track ? 8 : t.flat > 16 ? 45 : 0)) && !MAP.sites.some((s) => Math.hypot(s.x - x, s.z - z) < Math.max(s.w, s.l) / 2 + 60);
  const house = (x, z, h, rng, farm = false) => {
    if (!free(x, z, OFF_ROAD) || steep(x, z, 8) > 0.2 || out.some((o) => Math.abs(o.mx - x) < 60 && Math.hypot(o.mx - x, o.mz - z) < (o.l + 14) / 2 + 3)) return;
    const w = frame.world(x, z), y = ground.at(w.x, w.z);
    if (beforeView(map, w.x, y, w.z, 9)) return;
    const big = farm ? 1 : 0;
    out.push({ mx: x, mz: z, x: w.x, y, z: w.z, h: h + frame.h, w: 7 + 2 * rng() + 5 * big, l: 9 + 4 * rng() + 13 * big, wall: big ? 3 : 3.4 + 1.6 * rng(), roof: 3 + 1.4 * rng() + big, tint: rng(), red: rng() < 0.62 });
  };
  const each = (every, salt, fn) => {
    const n = Math.ceil(R / every);
    for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) {
      const rng = mulberry32((Math.floor(hash01(i * 7919 + j, salt) * 4294967296)) >>> 0);
      fn(rng, (i + 0.2 + 0.6 * rng()) * every, (j + 0.2 + 0.6 * rng()) * every);
    }
  };
  const off = (x, z, m) => Math.abs(x) > R || Math.abs(z) > R || toLine(valley, x, z) < m;
  each(VILLAGE.every, 8101, (rng, x, z) => {
    if (rng() > VILLAGE.share || off(x, z, VILLAGE.homeOff) || ground.bare(x, z) > VILLAGE.high || steep(x, z, 80) > VILLAGE.slope) return;
    // along two streets that cross
    const h = rng() * Math.PI, n = VILLAGE.n[0] + Math.floor(rng() * (VILLAGE.n[1] - VILLAGE.n[0]));
    for (let k = 0; k < n; k++) {
      const a = h + (k % 3 === 2 ? Math.PI / 2 : 0), d = (rng() * 2 - 1) * VILLAGE.r, side = (rng() < 0.5 ? -1 : 1) * (11 + 5 * rng());
      house(x + Math.sin(a) * d + Math.cos(a) * side, z + Math.cos(a) * d - Math.sin(a) * side, a + (rng() < 0.3 ? Math.PI / 2 : 0), rng);
    }
  });
  each(FARM.every, 8202, (rng, x, z) => {
    if (rng() > FARM.share || off(x, z, FARM.homeOff) || steep(x, z, 30) > FARM.slope || !free(x, z, 45)) return;
    const h = rng() * Math.PI, sn = Math.sin(h), cs = Math.cos(h);
    house(x, z, h, rng);
    house(x + cs * 24, z - sn * 24, h, rng, true);
    if (rng() < 0.6) house(x + sn * 34 + cs * 12, z + cs * 34 - sn * 12, h + Math.PI / 2, rng, true);
  });
  return out;
}

export class FarPlaces {
  constructor(scene, M) {
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.map = null;
    this.parts = []; // { x, z, r, far, meshes }
    this.road = new THREE.MeshStandardMaterial({ color: 0x8f8f8a, roughness: 0.93 });
    // (far off the depth is coarse: the ribbon is drawn a little nearer than it is, or the land would show through it)
    this.road.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        gl_Position.z -= .012 * smoothstep(700., 2200., gl_Position.w) * (gl_Position.w - gl_Position.z + .001) + 2e-7 * gl_Position.w * smoothstep(700., 2200., gl_Position.w);`);
    };
    this.road.customProgramCacheKey = () => 'f48farroad';
    this.house = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    this.lamp = new THREE.MeshBasicMaterial({ color: 0xffc777 });
  }

  update(map, p, shift, night) {
    this.group.visible = !!map;
    if (!map) return;
    if (map !== this.map) this.make(map);
    this.group.position.set(shift.x, 0, shift.z);
    const x = p.x - shift.x, z = p.z - shift.z;
    for (const q of this.parts) {
      const on = Math.hypot(q.x - x, q.z - z) - q.r < q.far;
      q.mesh.visible = on && (!q.lamp || night);
    }
  }

  add(b, material, ox, oz, far, lamp = false) {
    if (b.empty) return;
    const mesh = new THREE.Mesh(b.build(), material), { center: c, radius: r } = mesh.geometry.boundingSphere;
    mesh.position.set(ox, 0, oz);
    this.group.add(mesh);
    this.parts.push({ x: ox + c.x, z: oz + c.z, r, far, mesh, lamp });
  }

  make(map) {
    for (const q of this.parts) {
      this.group.remove(q.mesh);
      q.mesh.geometry.dispose();
    }
    this.parts.length = 0;
    this.map = map;
    const ribbon = (line, half, from, to, y0) => {
      for (let a = from; a < to; a += PIECE) {
        const b = new GeoBuilder(), end = Math.min(to, a + PIECE), o = line.sample(a, {}), ox = Math.round(o.x), oz = Math.round(o.z);
        const row = (s) => {
          const q = line.sample(s, {}), y = (y0 ?? line.yAt(s)) - LOW;
          return [-1, 1].map((g) => [q.x - ox + g * q.nx * half, y, q.z - oz + g * q.nz * half]);
        };
        for (let s = a, A = row(a); s < end;) {
          const t = Math.min(end, s + (Math.abs(line.sample(Math.min(end, s + 10), {}).k) > 1 / 400 ? 10 : 30)), B = row(t);
          groundQuad(b, A[0], A[1], B[1], B[0], Z4);
          s = t;
          A = B;
        }
        this.add(b, this.road, ox, oz, SEEN);
      }
    };
    for (const l of MAP.links) {
      const line = lineOf(l, map.frame);
      ribbon(line, l.cls === 'N-80' ? 3.4 : 2.7, 30, line.L - 30);
    }
    // the hubs: a ring each, and the motorway where its own scenery is not there
    const hubs = new GeoBuilder();
    for (const h of MAP.hubs) {
      if (h.type === 'ring') continue;
      const w = map.frame.world(h.x, h.z), at = (r, k) => [w.x + r * Math.sin((k / 16) * 2 * Math.PI), h.y - LOW, w.z + r * Math.cos((k / 16) * 2 * Math.PI)];
      for (let k = 0; k < 16; k++) groundQuad(hubs, at(13, k), at(20, k), at(20, k + 1), at(13, k + 1), Z4);
    }
    this.add(hubs, this.road, 0, 0, Infinity);
    this.build(map);
  }

  build(map) {
    const areas = new Map();
    for (const h of housesOn(map)) {
      const k = `${Math.floor(h.x / AREA)}:${Math.floor(h.z / AREA)}`;
      if (!areas.has(k)) areas.set(k, []);
      areas.get(k).push(h);
    }
    this.count = 0;
    for (const list of areas.values()) {
      const b = new GeoBuilder(true), lit = new GeoBuilder(), ox = Math.round(list[0].x), oz = Math.round(list[0].z);
      for (const h of list) {
        this.count++;
        const c = Math.cos(h.h), n = Math.sin(h.h), P = (u, y, v) => [h.x - ox + u * c + v * n, h.y + y, h.z - oz - u * n + v * c];
        const w = h.w / 2, l = h.l / 2, t = h.wall, r = t + h.roof, k = 0.75 + 0.35 * h.tint;
        const wall = h.tint > 0.55 ? [0.62 * k, 0.6 * k, 0.55 * k] : [0.36 * k, 0.2 * k, 0.13 * k], roof = h.red ? [0.3 * k, 0.1 * k, 0.06 * k] : [0.1 * k, 0.1 * k, 0.11 * k];
        const q = (A, B, C, D, col) => b.quad(A, B, C, D, ...Z4, col);
        for (const g of [1, -1]) {
          q(P(g * w, -2, g * l), P(g * w, -2, -g * l), P(g * w, t, -g * l), P(g * w, t, g * l), wall);
          q(P(-g * w, -2, g * l), P(g * w, -2, g * l), P(g * w, t, g * l), P(-g * w, t, g * l), wall);
          b.tri(P(-g * w, t, g * l), P(g * w, t, g * l), P(0, r, g * l), Z4[0], Z4[0], Z4[0], wall);
          q(P(g * (w + 0.4), t - 0.25, g * (l + 0.3)), P(g * (w + 0.4), t - 0.25, -g * (l + 0.3)), P(0, r, -g * (l + 0.3)), P(0, r, g * (l + 0.3)), roof);
        }
        // windows: dark by day, some lit at night
        for (const g of [1, -1]) for (const v of [-0.5, 0.45]) {
          const W = [P(g * (w + 0.04), 1, g * (v * l + 0.7)), P(g * (w + 0.04), 1, g * (v * l - 0.7)), P(g * (w + 0.04), 2.3, g * (v * l - 0.7)), P(g * (w + 0.04), 2.3, g * (v * l + 0.7))];
          q(...W, [0.05, 0.06, 0.07]);
          if (h.l < 14 && hash01(Math.round(h.mx * 10) + g * 3, Math.round(h.mz) + (v > 0 ? 5 : 9)) < 0.45) lit.quad(...W.map((p, i) => [p[0] + g * c * 0.03, p[1], p[2] - g * n * 0.03]), ...Z4);
        }
      }
      this.add(b, this.house, ox, oz, HOUSES);
      this.add(lit, this.lamp, ox, oz, HOUSES, true);
    }
  }
}
