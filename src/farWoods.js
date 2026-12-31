// F-48, the high land, build D: the trees on the far land's hills: its woods (farFields.js says where), and
// single ones in the fields. Tiles of them stream round you, each one mesh of tree pictures that is only drawn
// when it is in view; past SEEN the land's own dark takes over. The trees close by are TreeField's (trees.js).
import * as THREE from 'three';
import { beforeView, woodHere } from './farFields.js';
import { CUT } from './farGround.js';
import { dress } from './trees.js';
import { LAYER_TRAFFIC, LAYER_TRAFFIC_MIRROR } from './vehicleInstances.js';
import { hash01 } from './util.js';

const TILE = 624, STEP = 13, N = TILE / STEP; // m
const SEEN = [2100, 2500], MIRROR = 700; // m
const EACH = 220; // places looked at a frame, as you drive
const KEEP_OFF = { road: 24, hub: 52, track: 14 }; // m
const NEAR = 100;

export class FarWoods {
  constructor(scene, trees) {
    this.trees = trees;
    this.group = new THREE.Group();
    this.group.visible = false;
    this.group.userData.woods = true; // (for tools/highshots.js)
    scene.add(this.group);
    this.tiles = new Map(); // "i:j" -> { plants, meshes }
    this.busy = null;
    this.map = null;
    this.mats = trees.woodMaterials(SEEN);
    this.quad = trees.farGeo;
  }

  /** `map`: the far land's roads (FarRoads) while you are there, else null; `p` you; `all`: finish it now. */
  update(map, p, shift, all) {
    this.group.visible = !!map;
    if (map !== this.map) this.clear(map);
    if (!map) return;
    this.group.position.set(shift.x, 0, shift.z);
    const x = p.x - shift.x, z = p.z - shift.z, R = SEEN[1] + TILE * 0.71;
    const a = Math.floor(x / TILE), b = Math.floor(z / TILE), n = Math.ceil(R / TILE);
    const away = (i, j) => Math.hypot((i + 0.5) * TILE - x, (j + 0.5) * TILE - z);
    for (const [key, t] of this.tiles) if (away(t.i, t.j) > R + 150) this.drop(key, t);
    let left = all ? Infinity : EACH;
    while (left > 0) {
      if (!this.busy) {
        let best = null;
        for (let j = b - n; j <= b + n; j++) for (let i = a - n; i <= a + n; i++) {
          const d = away(i, j);
          if (d < R && (!best || d < best.d) && !this.tiles.has(`${i}:${j}`)) best = { i, j, d };
        }
        if (!best) break;
        this.busy = { ...best, k: 0, plants: [] };
      }
      left -= this.grow(this.busy, left);
      if (this.busy.k >= N * N) {
        this.finish(this.busy);
        this.busy = null;
      }
    }
    const lists = [];
    for (const t of this.tiles.values()) {
      const d = Math.max(Math.abs((t.i + 0.5) * TILE - x), Math.abs((t.j + 0.5) * TILE - z)) - TILE / 2;
      if (d < NEAR) lists.push(t.plants);
      if (t.meshes) t.meshes[1].visible = d < MIRROR;
    }
    this.trees.woods = { x: shift.x, z: shift.z, lists };
  }

  /** The next places of a tile, at most `most`: how many it looked at. */
  grow(t, most) {
    const { ground } = this.map, from = t.k, to = Math.min(N * N, from + most);
    for (; t.k < to; t.k++) {
      const u = t.i * N + (t.k % N), v = t.j * N + Math.floor(t.k / N), r = hash01(u, 9151 + v * 3);
      const x = (u + 0.15 + 0.7 * hash01(u, 9201 + v * 3)) * STEP, z = (v + 0.15 + 0.7 * hash01(u, 9301 + v * 3)) * STEP;
      const wood = woodHere(ground, x, z) > 0.5;
      if (!wood && r > 0.013) continue; // (some 75 single ones a square km)
      const m = ground.frame.map(x, z);
      if (ground.around(m.x, m.z, 3).some((q) => q.d < (q.track ? KEEP_OFF.track : q.flat > CUT.flat ? KEEP_OFF.hub : wood ? KEEP_OFF.road : KEEP_OFF.road + 8))) continue;
      const y = ground.at(x, z);
      if (y < -1 || beforeView(this.map, x, y, z)) continue;
      const k = hash01(u, 9401 + v * 3);
      const p = { x, y: y - 0.2, z, kind: wood ? (k < 0.6 ? 'oak' : 'ash') : k < 0.5 ? 'oak' : k < 0.8 ? 'ash' : 'bush', scale: 0.75 + 0.45 * hash01(u, 9501 + v * 3), rot: r * 6.28 + k * 40, shade: wood ? 0.8 : 1, up: 0 };
      t.plants.push(dress(p));
      if (!wood && r < 0.004) { // (now and then a clump)
        for (const [dx, dz] of [[8, 3], [-4, 8]]) {
          const y2 = ground.at(x + dx, z + dz);
          if (!beforeView(this.map, x + dx, y2, z + dz)) t.plants.push(dress({ ...p, x: x + dx, y: y2 - 0.2, z: z + dz, rot: p.rot + 10 + dx, scale: p.scale * 0.85, shape: undefined }));
        }
      }
    }
    return t.k - from;
  }

  finish({ i, j, plants }) {
    const tile = { i, j, plants, meshes: null };
    this.tiles.set(`${i}:${j}`, tile);
    if (!plants.length) return;
    const n = plants.length, at = new Float32Array(n * 3), how = new Float32Array(n * 4), tint = new Float32Array(n * 3);
    let lo = Infinity, hi = -Infinity;
    plants.forEach((p, k) => {
      at.set([p.x - i * TILE, p.y, p.z - j * TILE], k * 3);
      how.set([p.scale, p.rot, p.shape, p.tall], k * 4);
      tint.set(p.tint, k * 3);
      lo = Math.min(lo, p.y);
      hi = Math.max(hi, p.y);
    });
    const g = new THREE.InstancedBufferGeometry();
    g.index = this.quad.index;
    g.attributes.position = this.quad.attributes.position;
    g.attributes.normal = this.quad.attributes.normal;
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 3));
    g.setAttribute('aHow', new THREE.InstancedBufferAttribute(how, 4));
    g.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
    g.instanceCount = n;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(TILE / 2, (lo + hi) / 2 + 6, TILE / 2), Math.hypot(TILE * 0.71, (hi - lo) / 2 + 14) + 10);
    tile.meshes = this.mats.map((mat, k) => {
      const mesh = new THREE.Mesh(g, mat);
      mesh.position.set(i * TILE, 0, j * TILE);
      mesh.layers.set(k ? LAYER_TRAFFIC_MIRROR : LAYER_TRAFFIC);
      this.group.add(mesh);
      return mesh;
    });
  }

  drop(key, t) {
    this.tiles.delete(key);
    if (!t.meshes) return;
    for (const m of t.meshes) this.group.remove(m);
    t.meshes[0].geometry.dispose();
  }

  clear(map) {
    for (const [key, t] of this.tiles) this.drop(key, t);
    this.busy = null;
    this.map = map;
    this.trees.woods = null;
  }

  stats() {
    return { tiles: this.tiles.size, plants: [...this.tiles.values()].reduce((a, t) => a + t.plants.length, 0) };
  }
}
