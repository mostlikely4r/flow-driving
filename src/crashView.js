// F-70: the picture and the sound of a crash (src/crash.js): the bent cars, dust, bits, marks, steam, the rail
// that gave way and the cracked windscreen. It only looks: nothing here goes back into the sim.
import * as THREE from 'three';
import { createVehicleVisual, applyLook, setLayerRecursive } from './vehicles.js';
import { TrafficView } from './trafficView.js';
import { Bent } from './crashDents.js';
import { Smoke, Bits, Marks, bumper, plate } from './crashDebris.js';
import { bodiesOf } from './crash.js';
import { VARIANTS } from './variants.js';
import { farBody } from './farCars.js';
import { mulberry32, clamp } from './util.js';
import { landH } from './land.js';
import { pavementEdge } from './layout.js';

const LIGHT = { day: 0.95, grey: 0.62, dusk: 0.3, night: 0.07 }; // how bright dust is
const MINE = 0x23344d;

export class CrashView {
  /** `layers`: { self, cockpit }: your own car from outside, and what you see from the seat. `farVis`: your car in the far land (F-48). */
  constructor({ scene, scenery, playerVis, farVis, cockpit, layers }) {
    Object.assign(this, { scene, scenery, playerVis, layers });
    this.smoke = new Smoke();
    this.bits = new Bits(scene);
    this.marks = new Marks();
    scene.add(this.smoke.mesh, this.marks.mesh);
    this.rail = new RailBend(scene, scenery);
    // your own car can bend from the start: it looks the same until it does
    const mine = bodiesOf('estate').list[0];
    this.bents = [new Bent(playerVis, mine, 'estate'), new Bent(farVis, mine, 'far:estate')];
    for (const { bonnet } of this.bents) {
      bonnet.layers.set(layers.cockpit);
      bonnet.visible = false;
    }
    this.bent = this.bents[0]; // the body you wear
    this.screen = crackedScreen();
    this.screen.visible = false;
    this.screen.layers.set(layers.cockpit);
    cockpit.add(this.screen);
    this.cars = new Map(); // CrashCar -> { car, vis, bent }
    this.off = {}; // bumpers your car lost
    this.at = null; // where the last crash was
    this._w = {};
  }

  /** F-48: your car is today's or the far land's; its dents go with it. */
  wear(far) {
    const was = this.bent;
    this.bent = this.bents[far ? 1 : 0];
    if (was === this.bent) return;
    this.bent.body = was.body;
    this.bent.update();
    this.bent.bonnet.visible = was.bonnet.visible;
    was.bonnet.visible = false;
  }

  /** Draw one of everything behind the menu, so the first real hit does not wait for the graphics card. */
  warm(group) {
    const rng = mulberry32(1);
    const keep = (this.kept = new THREE.Group());
    for (const variant of Object.keys(VARIANTS)) {
      const vis = createVehicleVisual(variant, rng, {});
      if (vis.isCar && variant !== 'caravan') new Bent(vis, bodiesOf(variant).list[0], variant);
      keep.add(vis.root);
      const far = createVehicleVisual(variant, rng, { far: true });
      if (!farBody(variant) && far.kinds.front === vis.kinds.front && far.kinds.trailer === vis.kinds.trailer) continue; // (it has only today's)
      if (far.isCar) new Bent(far, bodiesOf(variant).list[0], farBody(variant));
      keep.add(far.root);
      if (variant === 'van') for (const f of [false, true]) keep.add(createVehicleVisual(variant, rng, { camper: true, far: f }).root); // (F-48 build C)
    }
    keep.add(bumper(1.8, MINE), plate('H-274-RX'));
    // (your own cracked screen and folded bonnet need shaders too)
    const own = new THREE.Mesh(this.screen.geometry, this.screen.material);
    keep.add(own);
    group.add(keep);
    this.screen.visible = true;
    this.bent.bonnet.visible = true;
    return () => { this.screen.visible = this.bent.bonnet.visible = false; };
  }

  /** The drive starts again: a whole car, a clean road. */
  reset() {
    this.smoke.clear();
    this.bits.clear();
    this.marks.clear();
    this.rail.flat();
    for (const c of [...this.cars.values()]) this.drop(c);
    for (const b of this.bents) {
      b.body = bodiesOf('estate').list[0];
      b.update();
      b.bonnet.visible = false;
    }
    this.screen.visible = false;
    this.off = {};
  }

  /** The lamps of your car that still work. */
  alive(emitters) {
    return this.bent.out.lengthSq() ? emitters.filter((e) => !this.bent.dead(e.pos)) : emitters;
  }

  make(car) {
    const { drawn, veh, variant } = car, look = drawn?.look || null;
    const vis = createVehicleVisual(variant, mulberry32(veh.id * 31 + 7), {
      color: drawn ? drawn.colors.paint.getHex() : undefined, lights: look?.lights, low: look?.low, plate: drawn?.plate ?? veh.id % 16, pick: drawn?.pick, far: !!drawn?.far, camper: !!drawn?.camper,
    });
    applyLook(vis, look);
    if (drawn?.wheels) vis.wheels.roll.copy(drawn.wheels.roll);
    this.scene.add(vis.root);
    const c = { car, vis, off: {}, color: drawn ? drawn.pick.color : vis.frontMat.color.getHex(), bends: vis.isCar && variant !== 'caravan', bent: null };
    this.cars.set(car, c);
    return c;
  }
  drop(c) {
    this.scene.remove(c.vis.root);
    c.bent?.geo.dispose();
    c.bent?.bonnet.geometry.dispose();
    this.cars.delete(c.car);
  }

  /** From the crash's own straight road to the world, with speeds turned along. */
  turn(k, x, z, vx, vz) {
    const w = k.place(x, z, this._w), s = Math.sin(w.h), c = Math.cos(w.h);
    return { x: w.x, z: w.z, h: w.h, vx: vx * c + vz * s, vz: vz * c - vx * s };
  }

  /**
   * Every frame. `o`: { dt, cam, mode, wet, time, glow, streaks, sound } (dt 0 while paused).
   */
  update(k, o) {
    const { dt } = o;
    this.smoke.u.uLight.value = LIGHT[o.mode] * (o.wet ? 0.6 : 1);
    if (k) {
      if (k.mine && this.bent.body !== k.mine.body) this.bent.body = k.mine.body;
      for (const c of [...this.cars.values()]) if (!k.world || !k.cars.includes(c.car)) this.drop(c);
      if (k.world) {
        for (const car of k.cars) if (!car.me && !this.cars.has(car)) this.make(car);
        this.react(k, o);
        for (const c of this.cars.values()) this.pose(k, c, o);
        if (dt > 0) this.parts(k, o);
        this.rail.update(k);
      }
      k.events.length = 0;
    }
    if (dt > 0) {
      this.smoke.update(dt, o.cam);
      const p = this.playerVis.front, sy = Math.sin(p.rotation.y), cy = Math.cos(p.rotation.y);
      this.bits.update(dt, o.wet ? 0.4 : 0.55, (x, y, z) => {
        const dx = x - p.position.x, dz = z - p.position.z, a = dx * cy - dz * sy, f = dx * sy + dz * cy;
        return y > 0.25 && y < 1.48 && Math.abs(a) < 0.95 && f < 1.3 && f > -2.4;
      });
      this.marks.flush();
    }
    this.hear(k, o);
  }

  /** The solid meshes of the others in a crash (F-48: the tunnel's white goes behind them). */
  *solids() {
    for (const { vis } of this.cars.values()) {
      const all = [];
      vis.root.traverse((m) => m.isMesh && !m.material.transparent && all.push(m));
      yield* all;
    }
  }

  pose(k, c, o) {
    const { car, vis } = c, f = k.left, b = car.body, r = car.rock;
    vis.root.visible = !this.shows || this.shows(b.z); // (F-48: past a tunnel's portal)
    if (!vis.root.visible) return;
    const put = (part, body, x, z, pitch, roll) => {
      const w = k.place(x, z, this._w), dE = -x - pavementEdge(k.N);
      part.position.set(w.x, dE > 0 && !k.node ? landH(z, 1, dE, 0) : 0, w.z);
      part.rotation.set(pitch, w.h + body.yaw + body.w * f, roll);
    };
    put(vis.front, b, b.x + b.vx * f, b.z + b.vz * f, r.pitch, r.roll);
    if (b.lock < 0.5) TrafficView.rollWheels(vis.wheels, vis.front.position.x, vis.front.position.z, vis.front.rotation.y, 0);
    if (vis.trailer) {
      const t = car.bodies[1], [hx, hz] = t.at(0, -car.trailerMid);
      put(vis.trailer, t, hx + t.vx * f, hz + t.vz * f, 0, 0);
    }
    // lamps
    const night = o.mode !== 'day', m = vis.mats, on = (o.time + (car.veh.id % 7) * 0.09) % 0.72 < 0.38 && car.hazard;
    m.head.emissiveIntensity = night ? 1.3 : 0.8;
    m.tail.emissiveIntensity = (night ? 0.5 : 0) + (car.brake ? (night ? 1.5 : 4) : 0);
    m.indL.emissiveIntensity = m.indR.emissiveIntensity = on ? 6 : 0;
    m.marker.emissiveIntensity = night ? 2.5 : 0;
    m.drl.emissiveIntensity = 0;
    const st = { night, brake: car.brake, indL: on, indR: on, head: true, lights: vis.look?.lights || 'std' };
    const em = c.bent ? vis.emFront.filter((e) => !c.bent.dead(e.pos)) : vis.emFront;
    TrafficView.glowPart(o.glow, vis.front, em, o.cam, st, 1, vis.front.position.y);
    if (vis.trailer) TrafficView.glowPart(o.glow, vis.trailer, vis.emTrailer, o.cam, st, 1, vis.trailer.position.y);
    if (o.streaks) car.bodies.forEach((q, i) => {
      const w = k.place(q.x, q.z, this._w);
      o.streaks.block(w.x, w.z, (i ? vis.trailer : vis.front).rotation.y, q.hl * 2, q.hw * 2);
    });
  }

  /** What each hit throws up and sounds like. */
  react(k, o) {
    const { bits, smoke } = this, r = bits.rng;
    for (const e of k.events) {
      if (e.kind === 'take' && e.car.me) {
        // (the bits of a crash far behind you make room)
        if (this.at && Math.hypot(this.at.x - this.playerVis.front.position.x, this.at.z - this.playerVis.front.position.z) > 400) { bits.clear(); this.marks.clear(); }
        this.at = this.playerVis.front.position.clone();
      }
      if (e.kind !== 'hit') continue;
      const other = e.b && !e.b.fixed ? e.b : null, a = e.a.fixed ? e.b : e.a, dv = e.dv;
      const w0 = k.place(e.x, e.z, this._w), far = Math.hypot(w0.x - o.cam.x, w0.z - o.cam.z);
      o.sound?.hit(dv, { near: e.mine ? 1 : clamp(1 - far / 160, 0, 0.6), wall: !!e.wall });
      if (dv < 1.2 || far > 400) continue;
      const q = clamp(dv / 8, 0, 1), glancing = Math.abs(e.nx) > 0.8;
      const p = this.turn(k, e.x, e.z, other ? (e.a.vx + other.vx) / 2 : a.vx * 0.7, other ? (e.a.vz + other.vz) / 2 : a.vz * 0.75);
      const paint = (body) => (body.car.me ? MINE : this.cars.get(body.car)?.color ?? 0x808080);
      bits.burst(p.x, p.z, p.vx, p.vz, Math.round(6 + 62 * q * (glancing ? 0.5 : 1)), paint(a), false);
      if (other) bits.burst(p.x, p.z, p.vx, p.vz, Math.round(28 * q), paint(other), true);
      for (let i = 0; i < 5 + 20 * q; i++) {
        smoke.puff(p.x + (r() - 0.5) * 1.6, 0.25 + r() * 0.7, p.z + (r() - 0.5) * 0.9, {
          vx: p.vx * (0.5 + 0.35 * r()) + (r() - 0.5) * 4, vz: p.vz * (0.5 + 0.35 * r()) + (r() - 0.5) * 3, vy: 0.4 + r() * 1.4, life: 0.7 + r() * 0.9,
          s0: 0.25, s1: 1.3 + r() * 1.3, a: (0.1 + 0.2 * q) * (o.wet ? 0.6 : 1), c: r() < 0.4 ? [0.34, 0.32, 0.3] : [0.52, 0.5, 0.47], drag: 2.2,
        });
      }
    }
  }

  parts(k, o) {
    const { smoke, marks, bits } = this, { dt, wet } = o, r = smoke.rng;
    const all = [...this.cars.values()];
    if (k.me) all.push({ car: k.me, bent: this.bent, off: this.off, color: MINE });
    // (one car bends per frame, in turn: two at once would be a frame you can feel)
    const bend = all.filter((c) => c.bent || c.bends), turnOf = bend[(this.n = (this.n || 0) + 1) % bend.length];
    for (const c of all) {
      const b = c.car.body;
      if (c === turnOf && !c.bent) c.bent = new Bent(c.vis, b, (c.car.drawn?.far && farBody(c.car.variant)) || c.car.variant);
      else if (c === turnOf && c.bent.update()) {
        // a bumper that came off lies on the road, the plate a little further on
        for (const [end, key] of [[1, 'x'], [-1, 'y']]) {
          if (!c.bent.bare[key] || c.off[key]) continue;
          c.off[key] = true;
          const [x, z] = b.at(end * 0.25, end * (b.hl - 0.1)), out = end * 1.6;
          const p = this.turn(k, x, z, b.vx * 0.86 + (r() - 0.5) * 3 + b.s * out, b.vz * 0.86 + b.c * out);
          bits.part(bumper(VARIANTS[c.car.variant].width, c.color), p.x, 0.45, p.z, p.h + b.yaw + (end < 0 ? Math.PI : 0), p.vx, p.vz, 0.005, 1.4);
          if (end < 0) continue; // (the plate at the back sits on the tailgate, not on the bumper)
          const [px, pz] = b.at(-0.5, b.hl), q = this.turn(k, px, pz, b.vx * 0.93 - 1.5, b.vz * 0.93 + b.c * out);
          bits.part(plate('H-274-RX'), q.x, 0.5, q.z, q.h + b.yaw, q.vx, q.vz, 0.015);
        }
        if (c.car.me) {
          this.bent.bonnet.visible = this.bent.front > 0.05;
          this.screen.visible = this.bent.crack.x > 0;
        }
      }
      // tyres: marks, smoke when dry, spray when wet
      c.car.bodies.forEach((q, n) => {
        if (q.asleep) return;
        q.wheels.forEach((w, i) => {
          const key = `${c.car.me ? 'me' : c.car.veh.id}:${n}:${i}`;
          if (w.slip < 0.5 || w.on !== 'road') { marks.wheel(key, 0, 0, 0); return; }
          const [x, z] = q.at(w.a, w.b), s = clamp(w.slip / 9, 0, 1), p = this.turn(k, x, z, q.vx, q.vz);
          marks.wheel(key, p.x, p.z, (wet ? 0.13 : 0.62) * (0.4 + 0.6 * s));
          if (r() < dt * (wet ? 34 : 26) * s) smoke.puff(p.x, 0.12, p.z, wet
            ? { vx: p.vx * 0.55, vz: p.vz * 0.55, vy: 1.1, life: 0.9, s0: 0.4, s1: 2, a: 0.17, c: [0.72, 0.75, 0.77], drag: 1.8 }
            : { vx: p.vx * 0.22, vz: p.vz * 0.22, vy: 0.5, life: 1.5 + r(), s0: 0.3, s1: 2.1 + r(), a: 0.15 * s, c: [0.7, 0.7, 0.71], drag: 1.6, rise: 0.3 });
        });
      });
      // steam from a bonnet that folded: a puff first, then thinner and thinner
      const since = k.t - c.car.hitT;
      if (c.car.state === 'wreck' && c.bent?.front > 0.14 && since > 0.4 && since < 45 && r() < dt * 15 * Math.exp(-since / 16)) {
        const [x, z] = b.at((r() - 0.5) * 0.9, b.hl - 0.35 - r() * 0.7), p = this.turn(k, x, z, b.vx * 0.8, b.vz * 0.8);
        smoke.puff(p.x, 0.95, p.z, { vx: p.vx + (r() - 0.5) * 0.4, vz: p.vz + (r() - 0.5) * 0.4, vy: 1.1, life: 1.7 + r() * 1.4, s0: 0.18, s1: 1.3 + r() * 0.8, a: 0.17, c: [0.86, 0.87, 0.88], drag: 1.1, rise: 0.8 });
      }
    }
  }

  /** Tyres and scraping, for as long as something slides. */
  hear(k, o) {
    if (!o.sound) return;
    let slide = 0, rub = 0;
    if (k && k.world && o.dt > 0) {
      for (const c of k.cars) for (const q of c.bodies) {
        if (q.asleep) continue;
        const w = k.place(q.x, q.z, this._w), close = clamp(1 - Math.hypot(w.x - o.cam.x, w.z - o.cam.z) / 70, 0, 1) * (c.me ? 1 : 0.55);
        for (const t of q.wheels) if (t.on === 'road') slide = Math.max(slide, t.slip * close);
      }
      for (const h of k.world.touching) if (h.f > 400) rub = Math.max(rub, Math.abs(h.slide));
    }
    o.sound.update({ slide, rub, wet: o.wet, near: o.inside ? 0.8 : 1 });
  }
}

/** The rail where it gave way: a finer piece takes the place of the scenery's own, and its posts lean along. */
class RailBend {
  constructor(scene, scenery) {
    Object.assign(this, { scene, scenery, list: [], was: 0, rail: null });
  }
  flat() {
    this.rail = null;
    for (const p of this.list) this.shape(p, () => 0);
  }
  update(k) {
    const { rail } = k;
    if (!rail.bent || (rail === this.rail && rail.bent === this.was)) return;
    if (rail !== this.rail) this.list = this.list.filter((p) => this.here(p));
    this.rail = rail;
    this.was = rail.bent;
    for (const c of k.cars) for (const b of c.bodies) {
      if (rail.giveAt(b.z) < 0.02 && rail.giveAt(b.z + b.hl) < 0.02 && rail.giveAt(b.z - b.hl) < 0.02) continue;
      if (!this.list.some((p) => p.line === k.line && b.z - b.hl > p.s0 && b.z + b.hl < p.s1)) this.cut(k, b.z - 15, b.z + 60);
    }
    for (const p of this.list) if (p.line === k.line) this.shape(p, (s) => rail.giveAt(s));
  }
  here(p) {
    for (const c of this.scenery.chunks.values()) if (p.groups.has(c.group)) return true;
    this.scene.remove(p.mesh);
    p.mesh.geometry.dispose();
    return false;
  }
  cut(k, from, to) {
    const { steel, post } = this.scenery.M, a = k.place(0, (from + to) / 2, {}), reach = (to - from) / 2 + 40;
    const at = (x, z) => k.line.project(x, z, (from + to) / 2);
    let s0 = Infinity, s1 = -Infinity;
    const groups = new Set(), posts = [];
    for (const { group } of this.scenery.chunks.values()) for (const m of group.children) {
      if (m.material !== steel && m.material !== post) continue;
      const P = m.geometry.attributes.position, gx = group.position.x, gz = group.position.z, seen = new Map();
      // where a point is along the rail, or null when it is not part of it
      const on = (v) => {
        if (seen.has(v)) return seen.get(v);
        const x = P.getX(v) + gx, z = P.getZ(v) + gz, y = P.getY(v);
        let out = null;
        if (y > (m.material === steel ? 0.4 : -0.1) && y < 0.85 && Math.hypot(x - a.x, z - a.z) < reach) {
          const q = at(x, z), G = k.railLat(q.s, Infinity) + 0.08;
          if (Math.abs(q.lat - G) < (m.material === steel ? 0.12 : 0.25)) out = q.s;
        }
        seen.set(v, out);
        return out;
      };
      if (m.material === steel) {
        const ix = m.geometry.index ? m.geometry.index.array : null, n = ix ? ix.length : P.count, keep = [];
        for (let t = 0; t < n; t += 3) {
          const v = [0, 1, 2].map((i) => (ix ? ix[t + i] : t + i)), s = v.map(on);
          if (s.some((q) => q == null) || Math.max(...s) < from || Math.min(...s) > to) { keep.push(...v); continue; }
          s0 = Math.min(s0, ...s);
          s1 = Math.max(s1, ...s);
        }
        if (keep.length < n) { m.geometry.setIndex(keep); groups.add(group); }
      } else {
        const list = [];
        for (let v = 0; v < P.count; v++) { const s = on(v); if (s != null && s > from && s < to) list.push([v, P.getX(v), P.getY(v), P.getZ(v), Math.round(s / 4) * 4]); }
        if (list.length) posts.push({ P, list });
      }
    }
    if (!(s1 > s0)) return;
    const n = Math.max(1, Math.round((s1 - s0) / 0.5)), idx = [], uv = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j < 5; j++) {
      uv.push((s0 + ((s1 - s0) * i) / n) / 4, PROFILE[j][1]);
      if (i < n && j < 4) { const q = i * 5 + j; idx.push(q, q + 1, q + 5, q + 1, q + 6, q + 5); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * 15), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, steel);
    mesh.castShadow = mesh.receiveShadow = true;
    const mid = k.line.sample((s0 + s1) / 2, {});
    mesh.position.set(mid.x, 0, mid.z);
    this.scene.add(mesh);
    const rows = Array.from({ length: n + 1 }, (_, i) => { const s = s0 + ((s1 - s0) * i) / n; return { ...k.line.sample(s, {}), s, G: k.railLat(s, Infinity) + 0.08 }; });
    this.list.push({ line: k.line, s0, s1, mesh, rows, posts, groups });
  }
  shape(p, give) {
    const pos = p.mesh.geometry.attributes.position, { x, z } = p.mesh.position;
    p.rows.forEach((r, i) => {
      const d = give(r.s);
      PROFILE.forEach(([l, y], j) => {
        const lat = r.G + l + d;
        pos.setXYZ(i * 5 + j, r.x + r.nx * lat - x, y - d * 0.12 * (1 + j * 0.15), r.z + r.nz * lat - z);
      });
    });
    pos.needsUpdate = true;
    p.mesh.geometry.computeVertexNormals();
    p.mesh.geometry.computeBoundingSphere();
    for (const { P, list } of p.posts) {
      for (const [v, vx, vy, vz, s] of list) {
        const d = give(s) * clamp(vy / 0.6, 0, 1.2), q = d ? p.line.sample(s, this._p || (this._p = {})) : null;
        P.setX(v, vx + (q ? q.nx * d : 0));
        P.setZ(v, vz + (q ? q.nz * d : 0));
      }
      P.needsUpdate = true;
    }
  }
}
const PROFILE = [[0, 0.45], [-0.08, 0.51], [-0.03, 0.6], [-0.08, 0.69], [0, 0.76]]; // (src/scenery.js)

/** The cracked windscreen, just inside the glass, in the frame of a car body. */
export function crackedScreen() {
  const A = new THREE.Vector3(0, 1.005, 1.245), B = new THREE.Vector3(0, 1.4, 0.47), up = B.clone().sub(A).normalize(), out = new THREE.Vector3(1, 0, 0).cross(up).normalize();
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.42, A.distanceTo(B)), new THREE.MeshStandardMaterial({ map: cracks(), transparent: true, depthWrite: false, roughness: 0.35, side: THREE.DoubleSide, fog: false }));
  screen.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), up, out));
  screen.position.copy(A).add(B).multiplyScalar(0.5).addScaledVector(out, -0.012);
  screen.renderOrder = 19;
  return screen;
}

/** Cracks in laminated glass: rays from one spot, joined by short crooked pieces. */
function cracks() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 640;
  const g = c.getContext('2d');
  let s = 91;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const X = 640, Y = 330, rays = [];
  for (let i = 0; i < 17; i++) {
    let a = (i / 17) * 6.283 + (r() - 0.5) * 0.3, x = X, y = Y;
    const p = [[x, y]], far = 160 + r() * r() * 620;
    for (let q = 0; q < far;) { const d = 14 + r() * 34; q += d; a += (r() - 0.5) * 0.22; x += Math.cos(a) * d; y += Math.sin(a) * d; p.push([x, y]); }
    rays.push(p);
  }
  const line = (a, b, w, al) => { for (const [o, col] of [[1.2, `rgba(20,24,26,${al * 0.7})`], [0, `rgba(226,234,236,${al})`]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(a[0] + o, a[1] + o); g.lineTo(b[0] + o, b[1] + o); g.stroke(); } };
  for (const p of rays) for (let i = 1; i < p.length; i++) line(p[i - 1], p[i], Math.max(1.1, 3 - i * 0.1), Math.max(0.4, 0.95 - i * 0.03));
  for (let k = 1; k < 9; k++) for (let i = 0; i < rays.length; i++) { const a = rays[i][k], b = rays[(i + 1) % rays.length][k]; if (a && b && r() < 0.95 - k * 0.09) line(a, b, 1.6, 0.85 - k * 0.06); }
  const h = g.createRadialGradient(X, Y, 0, X, Y, 46);
  h.addColorStop(0, 'rgba(232,238,238,.75)'); h.addColorStop(0.5, 'rgba(220,228,228,.28)'); h.addColorStop(1, 'rgba(220,228,228,0)');
  g.fillStyle = h; g.fillRect(X - 50, Y - 50, 100, 100);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
