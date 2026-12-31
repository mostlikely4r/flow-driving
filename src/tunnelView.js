// F-48: driving through a tunnel, for the eye. It knows which land you are in (the last one you
// came out in), what can be seen from where you are, and what the light does on the way:
// the tube's own light, the opening that grows, the white that carries you over and its fall.
//
// Everything on the way out follows from the distance to the opening, never from a clock, so
// standing still holds it and reversing goes back. Only the last fall, once you are out, takes time.
// The white is laid behind the vehicles: they stay dark shapes with their lamps on.
import * as THREE from 'three';
import { clamp, smooth01 } from './util.js';
import { LAYER_TRAFFIC } from './vehicleInstances.js';
import { TUNNEL, hasTunnels, partAt, toDyke } from './tunnel.js';
import { buildDyke, buildHill, buildShip } from './tunnelScenery.js';
import { FIELD_Y } from './land.js';

const T = TUNNEL;
export const RISE_M = 150; // the white rises over the last part of the tube...
export const FALL_S = 1.5; // ...and falls once you are out
const SEE_M = 75; // inside, the land you came from is there to see this close to its opening
const PAST_M = 130; // the vehicles past an opening, in the white
// the light at the far end is that of its hour (F-48 far skies, build B); the way home is always the same
const WARM = { day: [3.9, 3.75, 3.4], grey: [2.9, 2.95, 3.0], dusk: [2.5, 0.85, 0.92], night: [0.36, 0.48, 0.8] };
const WARM_WET = 0.8, COOL = [2.3, 2.45, 2.6];
const TUBE = { exposure: 1, hemi: 0.8, env: 0.16, sky: new THREE.Color(0xfff2dc), ground: new THREE.Color(0x8d8272) };
const LAYER_WARM = 31;
const ENDS = [
  { s: T.a, tube: 1, land: 0, dir: -1 },
  { s: T.b, tube: 1, land: 2, dir: 1 },
  { s: T.c, tube: 3, land: 2, dir: -1 },
  { s: T.d, tube: 3, land: 4, dir: 1 },
];
const lerp = (a, b, t) => a + (b - a) * t;
const SETS = new Map();
/** The same Set for the same parts, so a change is one comparison. */
const parts = (...p) => {
  const key = p.join();
  if (!SETS.has(key)) SETS.set(key, new Set(p));
  return SETS.get(key);
};

/** A plane that lies over the picture without being a transparent thing: it is drawn among the solid ones, by its order. */
const overlay = (o) => ({ transparent: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false, ...o });

export class TunnelView {
  /** `own`: what is drawn over the white besides the traffic (your car, the cockpit). */
  constructor({ scene, renderer, road, scenery, env, own, cockpit, bloom, vehicles }) {
    Object.assign(this, { scene, renderer, road, scenery, env, bloom, vehicles });
    this.far = false; // you are in the far land, or came from there
    this.part = 0; // where the camera is (tunnel.js partAt)
    this.fall = 0; // the white after the opening: 1 at the portal, 0 when it is gone
    this.white = 0;
    this.inside = 0; // how far the tube's light has taken over
    this.lastS = null;
    this.ranges = null;
    this.touched = false;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.white3 = new THREE.Color(...WARM.day);
    this.warm3 = new THREE.Color(); // the light at the far end, at this hour
    this.cool3 = new THREE.Color(...COOL);
    this.makeSheets();
    this.makeLands();
    // what the white goes behind
    this.own = [];
    for (const root of own) root.traverse((o) => o.isMesh && this.own.push({ o, order: o.renderOrder }));
    this.pale = new Set();
    cockpit.traverse((o) => {
      for (const m of [].concat(o.material || [])) if (m.emissive && !m.emissiveMap && m.emissive.getHex() === 0) this.pale.add(m);
    });
    scene.traverse((o) => o.isLight && o.layers.enable(LAYER_WARM));
    this.warmCam = new THREE.OrthographicCamera(-3000, 3000, 3000, -3000, -4000, 4000);
    this.warmCam.layers.set(LAYER_WARM);
    this.warmTo = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2 });
  }

  // ---------------------------------------------------------------- the pieces
  at(s, out, dir) {
    const p = this.road.sample(s, {}), g = new THREE.Group();
    g.position.set(p.x + p.tx * out * dir, 0, p.z + p.tz * out * dir);
    g.rotation.y = p.h + (dir < 0 ? Math.PI : 0);
    return g;
  }

  makeSheets() {
    const wide = new THREE.PlaneGeometry(27, 5.6).translate(0, 2.7, 0);
    this.ends = ENDS.map((e) => {
      const disc = new THREE.Mesh(wide, new THREE.MeshBasicMaterial(overlay({ fog: false, side: THREE.DoubleSide })));
      disc.renderOrder = 49;
      const veil = new THREE.Mesh(wide, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }));
      veil.renderOrder = 3; // over the cars in the tube, under their lamps' glow
      const a = this.at(e.s, 0.4, e.dir), b = this.at(e.s, -1.5, e.dir);
      a.add(disc);
      b.add(veil);
      this.group.add(a, b);
      return { ...e, disc, veil, p: this.road.sample(e.s, {}) };
    });
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial(overlay({
      depthTest: false,
      fog: false,
      uniforms: { uCol: { value: this.white3 }, uK: { value: 0 }, uAt: { value: new THREE.Vector3() }, uWide: { value: 1.8 } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      // (a gradient this soft shows bands without a little noise)
      fragmentShader: `varying vec2 vP; uniform vec3 uCol, uAt; uniform float uK, uWide;
        void main(){
          vec2 d = (vP - uAt.xy) * vec2(uWide, 1.0);
          float w = 0.1 + 1.1 * uK;
          float a = 1.0 - (1.0 - uK * uK * uK) * (1.0 - uAt.z * uK * exp(-dot(d, d) / (w * w)));
          float n = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) - 0.5;
          gl_FragColor = vec4(uCol, clamp(a + n * 0.006, 0.0, 1.0));
        }`,
    })));
    this.sheet.frustumCulled = false;
    this.sheet.renderOrder = 50;
    this.sheet.visible = false;
    this.sheet.layers.set(LAYER_TRAFFIC); // the main view only: the mirrors look back
    this.scene.add(this.sheet);
  }

  makeLands() {
    const M = this.scenery.M;
    this.lands = ENDS.map((e, i) => {
      const g = this.at(e.s, 0, e.dir);
      if (e.land === 2) {
        const h = buildHill(M, 4100 + i * 37);
        g.add(h.group);
        g.updateMatrixWorld(true);
        const v = new THREE.Vector3();
        this.scenery.trees.set(`hill${i}`, h.trees.map((t, k) => {
          v.set(t.x, t.y, t.z).applyMatrix4(g.matrixWorld);
          return { x: v.x, y: v.y, z: v.z, kind: t.kind, scale: t.scale, rot: (k * 2.399) % 6.28, shade: 1 };
        }));
      }
      const dyke = e.land === 2 ? null : buildDyke(M, { s: e.s, out: e.dir });
      if (dyke) g.add(dyke);
      this.group.add(g);
      return { ...e, key: `hill${i}`, g, dyke };
    });
    this.ship = buildShip(M);
    this.shipX = null;
    this.group.add(this.ship);
  }

  // ---------------------------------------------------------------- which land
  /** The car is at s: true when it just came out into the other land. */
  place(s) {
    const p = partAt(s), jump = this.lastS == null || Math.abs(s - this.lastS) > 60;
    this.lastS = s;
    if (p % 2 || (p === 2) === this.far) return false;
    this.far = p === 2;
    this.fall = jump ? 0 : 1;
    return true;
  }

  /** Can what stands at s be seen from here? */
  shows = (s) => !this.ranges || this.ranges.some(([a, b]) => s >= a && s <= b);

  picture(e) {
    return (e.land === 2) === this.far;
  }

  // ---------------------------------------------------------------- each frame
  /** Where the camera is, before the traffic is drawn. */
  look(cam, sHint, away) {
    away ||= !hasTunnels(); // (an N-road brought you to another motorway: the dyke stands by the old one)
    this.away = away;
    const s = (this.s = away ? sHint : this.road.project(cam.x, cam.z, sHint, {}).s);
    const c = (this.part = partAt(s));
    this.tube = c % 2 === 1;
    // (just out, and the car not yet: still in the white of that end)
    this.early = !this.tube && (c === 2) !== this.far;
    let show, ranges;
    if (this.tube) {
      const [A, B] = this.ends.filter((e) => e.tube === c);
      const near = (e) => this.picture(e) && Math.abs(e.s - s) < SEE_M;
      show = near(A) ? parts(A.land, c) : near(B) ? parts(c, B.land) : parts(c);
      const past = (e) => (near(e) ? 1e9 : Math.abs(e.s - s) < RISE_M + 60 ? PAST_M : 0);
      ranges = [[A.s - past(A), B.s + past(B)]];
    } else if (c === 2) {
      show = parts(1, 2, 3);
      ranges = [[T.a, T.d]];
    } else {
      show = c ? parts(3, 4) : parts(0, 1);
      ranges = c ? [[T.c, 1e9]] : [[-1e9, T.b]];
    }
    this.ranges = ranges;
    this.scenery.setShown(show);
    for (const l of this.lands) {
      const on = !away && show.has(l.land) && (l.land === 2 || Math.abs(l.s - s) < 3200);
      l.g.visible = on;
      if (l.dyke) l.dyke.userData.guideway(this.scenery.promisedTrack(l.s + l.dir));
      if (l.land === 2) this.scenery.trees.hide(l.key, !on);
    }
    /** Is the camera in a tube, with no wet land left to see behind it? (The tube's own road is always dry.) */
    this.dry = this.tube && !this.ends.some((e) => e.tube === c && this.picture(e) && Math.abs(e.s - s) < SEE_M);
  }

  /** The light, after everything else of the frame has had its say. */
  update(dt, camera, mode) {
    const { env, scene, renderer, s } = this;
    this.fall = Math.max(0, this.fall - dt / FALL_S);
    const fall = smooth01(this.fall);
    const dist = Math.min(...this.ends.map((e) => Math.abs(e.s - s)));
    const busy = !this.away && (this.tube || this.early || fall > 0 || dist < 700);
    for (const e of this.ends) e.disc.visible = e.veil.visible = false;
    this.sheet.visible = false;
    if (!busy) {
      if (this.touched) this.reset();
      return;
    }
    this.touched = true;
    this.warm3.setRGB(...WARM[mode]).multiplyScalar(env.rain ? WARM_WET : 1);

    let k = fall, inside = fall, ahead = null;
    if (this.early) k = inside = 1;
    for (const e of this.ends) {
      const d = Math.abs(e.s - s);
      if (this.tube && e.tube === this.part) {
        if (this.picture(e)) inside = Math.max(inside, smooth01((d + 15) / 70));
        else {
          inside = Math.max(inside, smooth01((Math.abs(this.ends.find((o) => o.tube === e.tube && o !== e).s - s) + 15) / 70));
          k = Math.max(k, smooth01(1 - d / RISE_M));
          ahead = e;
        }
      } else if (!this.tube && e.land === this.part) inside = Math.max(inside, smooth01((15 - d) / 70));
    }
    this.white = k;
    this.inside = inside;

    // the openings, as seen from inside or right through a tube
    for (const e of this.ends) {
      const d = Math.abs(e.s - s);
      if (e.land === this.part || (this.early && e.land === this.part)) {
        const by = { day: 0.55, grey: 0.45, dusk: 0.2, night: 0 }[mode];
        e.veil.material.opacity = by * smooth01((d - 4) / 50);
        e.veil.visible = e.veil.material.opacity > 0.01;
        continue;
      }
      const own = this.picture(e);
      const a = own && this.tube ? smooth01((d - 25) / 45) : 1;
      if (a <= 0.01) continue;
      e.disc.visible = true;
      e.disc.material.opacity = a;
      if (own) e.disc.material.color.set(env.base.fog).multiplyScalar(1.5);
      else e.disc.material.color.copy(e.land === 2 ? this.warm3 : this.cool3);
    }

    // the white itself
    this.white3.copy((ahead ? ahead.land === 2 : this.far) ? this.warm3 : this.cool3);
    if (k > 0.002) {
      const u = this.sheet.material.uniforms;
      this.sheet.visible = true;
      u.uK.value = k * k * 0.985; // (late: the lines and the road stay till the last second)
      u.uWide.value = camera.aspect;
      u.uAt.value.set(0, 0, 1);
      if (ahead) {
        const v = _v.set(ahead.p.x, 2.4, ahead.p.z).applyMatrix4(camera.matrixWorldInverse);
        if (v.z > -0.5) u.uAt.value.z = 0; // looking the other way: only what fills the tube
        else {
          v.applyMatrix4(camera.projectionMatrix);
          u.uAt.value.set(clamp(v.x, -1.5, 1.5), clamp(v.y, -1.5, 1.5), 1);
        }
      }
    }
    this.lift(k > 0.002);
    const own = (ahead ? ahead.land === 2 : this.far) ? this.warm3 : null; // (a night's light is less, and blue)
    const [r, g, b] = own ? [own.r / WARM.day[0], own.g / WARM.day[1], own.b / WARM.day[2]] : [1, 1, 1];
    for (const m of this.pale) m.emissive.setRGB(0.022 * k * k * r, 0.0215 * k * k * g, 0.02 * k * k * b);

    // the light on everything
    const m = env.base;
    env.sun.intensity = m.sunI * (1 - inside);
    env.hemi.color.set(m.hemiSky).lerp(TUBE.sky, inside);
    env.hemi.groundColor.set(m.hemiGround).lerp(TUBE.ground, inside);
    env.hemi.intensity = lerp(m.hemiI, TUBE.hemi, inside) * (1 + 0.8 * k * k * g); // (the white lights the cockpit too)
    scene.environmentIntensity = lerp(m.envI, TUBE.env, inside);
    renderer.toneMappingExposure = lerp(m.exposure, TUBE.exposure, inside);
    this.bloom.strength = this.bloom.enabled ? Math.min(env.bloomStrength, lerp(env.bloomStrength, 0.1, inside)) : 0;
  }

  /** The haze for a camera that looks up the road (`way` 1) or back (-1); `main` is your own eye, not a mirror. */
  fog(way, main) {
    const { env } = this, f = this.scene.fog, m = env.base;
    f.color.set(m.fog);
    f.near = env.haze.near;
    f.far = env.haze.far;
    if (this.away || !this.touched) return;
    if (this.tube) {
      const e = this.ends.find((o) => o.tube === this.part && o.dir === way), d = Math.abs(e.s - this.s);
      if (this.picture(e)) f.near = Math.max(f.near, Math.min(d + 10, f.far - 200));
      else {
        f.color.copy(this.white3);
        f.near = Math.max(60, d + 10);
        f.far = Math.max(130, d + PAST_M);
        return;
      }
    }
    const k = main ? (this.early ? 1 : smooth01(this.fall)) : 0;
    if (k > 0) {
      f.color.lerp(this.white3, k);
      f.near = lerp(f.near, 60, k);
      f.far = lerp(f.far, 150, k);
    }
  }

  /** Is a hill or a dyke still in sight behind you? */
  touchedLand() {
    return !this.away && !this.tube && this.ends.some((e) => e.land === this.part && Math.abs(e.s - this.s) < 1500);
  }

  /** What stands before the white is drawn after it. */
  lift(on) {
    for (const mesh of this.vehicles()) if (mesh.renderOrder !== (on ? 51 : 0)) mesh.renderOrder = on ? 51 : 0;
    if (on === this.lifted) return;
    this.lifted = on;
    for (const { o, order } of this.own) o.renderOrder = on ? order + 52 : order;
  }

  reset() {
    this.touched = false;
    this.white = this.inside = 0;
    this.lift(false);
    for (const m of this.pale) m.emissive.setRGB(0, 0, 0);
    const { env } = this, m = env.base;
    env.sun.intensity = m.sunI;
    env.hemi.color.set(m.hemiSky);
    env.hemi.groundColor.set(m.hemiGround);
    env.hemi.intensity = m.hemiI;
    this.scene.environmentIntensity = m.envI;
    this.renderer.toneMappingExposure = m.exposure;
    this.bloom.strength = this.bloom.enabled ? env.bloomStrength : 0;
    this.fog(1, false);
  }

  /** The barge along the dyke: under way from the moment you are 900 m off. */
  sail(dt, s) {
    const d = toDyke(s);
    this.ship.visible = !this.away && d < 1500;
    if (d >= 900 || this.away) {
      this.shipX = null;
      if (d >= 1500) return;
    }
    const e = this.ends[s < T.b ? 0 : 3], way = e.dir < 0 ? 1 : -1;
    if (this.shipX == null || this.shipX > 700) this.shipX = -62;
    if (d < 900) this.shipX += 2.3 * dt;
    const p = e.p, x = this.shipX * way, z = -20;
    const h = p.h + (e.dir < 0 ? Math.PI : 0);
    this.ship.position.set(p.x + Math.cos(h) * x + Math.sin(h) * z, FIELD_Y + T.dykeH + 0.1, p.z - Math.sin(h) * x + Math.cos(h) * z);
    this.ship.rotation.y = h + (way < 0 ? Math.PI : 0);
  }

  // ---------------------------------------------------------------- no hitch at the opening
  /** Draw a group once, unseen, so its buffers and shaders are ready: with and without the sun's shadow. */
  warm(group, both = false) {
    const was = group.visible, sun = this.env.sun, cast = sun.castShadow, up = this.group.visible;
    group.visible = this.group.visible = true;
    group.updateMatrixWorld(true);
    group.traverse((o) => o.isMesh && o.layers.enable(LAYER_WARM));
    group.getWorldPosition(this.warmCam.position);
    this.renderer.setRenderTarget(this.warmTo);
    for (const c of both ? [true, false] : [this.wants(cast)]) {
      sun.castShadow = c && this.env.shadows;
      this.renderer.render(this.scene, this.warmCam);
    }
    this.renderer.setRenderTarget(null);
    sun.castShadow = cast;
    group.traverse((o) => o.isMesh && o.layers.disable(LAYER_WARM));
    group.visible = was;
    this.group.visible = up;
  }
  /** Will the sun throw shadows in the land you are not in? Both lands have the same hour (F-48 far skies, build A). */
  wants(now) {
    return now;
  }
  /**
   * Behind the start screen: everything there is, also what this hour and weather hide, with and without the
   * sun's shadow (its shaders too), and the two lands' big pieces. Or they would all compile in the frame you
   * come out of a tunnel. The first call only asks for the shaders, all at once, so that the browser makes them side
   * by side; when they are ready, each call draws one part of it all once, so that no frame takes seconds.
   */
  warmUp(camera) {
    if (this.warmth === 'asked' || this.warmth === 'done') return;
    if (!this.warmth) {
      this.warmth = 'asked';
      const asked = [];
      this.warmAll(camera, (eyes) => asked.push(this.renderer.compileAsync(this.scene, eyes.wide)));
      Promise.all(asked).then(() => (this.warmth = 'ready'));
      return;
    }
    if (!this.warmSteps) {
      const draw = (which, shadows) => () => this.warmAll(camera, (eyes, c) => {
        if (c !== shadows) return;
        this.renderer.shadowMap.needsUpdate = c;
        this.renderer.render(this.scene, eyes[which]);
      });
      this.warmSteps = [];
      for (const c of this.env.shadows ? [true, false] : [false]) this.warmSteps.push(draw('camera', c), draw('wide', c));
      for (const l of this.lands) this.warmSteps.push(() => this.warm(l.g, true));
      this.warmSteps.push(() => this.warm(this.ship, true));
    }
    this.warmSteps.shift()();
    if (!this.warmSteps.length) this.warmth = 'done';
  }
  /** Call `each` with everything in the scene shown, with and without the sun's shadow; then all is put back. */
  warmAll(camera, each) {
    const { renderer, scene } = this, sun = this.env.sun, cast = sun.castShadow;
    const near = this.scenery.trees.near.map((im) => ({ im, count: im.count }));
    for (const t of near) t.im.count = Math.max(1, t.count);
    const all = [];
    scene.traverse((o) => {
      all.push([o, o.visible, o.frustumCulled]);
      if (!o.isLight) o.visible = true; // (another number of lights would make other shaders)
      o.frustumCulled = false;
    });
    // (your eye, then one that sees every layer, the mirrors' too, for 3 km round; the shadow as wide)
    const wide = this.warmCam.clone(), sc = sun.shadow.camera, was = [sc.left, sc.right, sc.top, sc.bottom];
    const reach = ([l, r, t, b]) => {
      Object.assign(sc, { left: l, right: r, top: t, bottom: b });
      sc.updateProjectionMatrix();
    };
    wide.layers.enableAll();
    wide.position.copy(camera.getWorldPosition(_v));
    renderer.setRenderTarget(this.warmTo);
    reach([-3000, 3000, 3000, -3000]);
    for (const c of this.env.shadows ? [true, false] : [false]) {
      sun.castShadow = c;
      each({ camera, wide }, c);
    }
    renderer.setRenderTarget(null);
    reach(was);
    sun.castShadow = cast;
    for (const [o, visible, frustumCulled] of all) Object.assign(o, { visible, frustumCulled });
    for (const t of near) t.im.count = t.count;
  }
  /** One chunk a frame of those that were built out of sight. */
  warmNext() {
    if (this.warmth !== 'done') return;
    for (const ch of this.scenery.chunks.values()) {
      if (ch.warmed) continue;
      ch.warmed = true;
      if (ch.group.visible) continue;
      this.warm(ch.group);
      return;
    }
  }
}
const _v = new THREE.Vector3();
