// F-48 slice 4: the airliner: one thick wing of 90 m with the passengers inside it, two decks of
// windows along its front, engines on top at the back, small upright tips, and under its tail
// the door that cars drive in by. Our own design. When and where it flies is farAirliner.js's.
import * as THREE from 'three';
import { GeoBuilder } from './geo.js';
import { mulberry32, clamp, smooth01 } from './util.js';
import { TUNNEL as T } from './tunnel.js';
import { AIR, comes, planFlight, poseAt, heardAt } from './farAirliner.js';

const KEY = 'flow.airliner'; // set once you have had the first one
const HALF = AIR.span / 2;
const PAINT = [0.86, 0.84, 0.78], OCHRE = [0.72, 0.36, 0.07], DARK = [0.03, 0.033, 0.04], METAL = [0.42, 0.43, 0.44];

// ------------------------------------------------------------------ the wing's shape
// Its own frame: x to its left, y up, z forward.
const lead = (x) => 21 - 0.62 * (Math.hypot(x, 7) - 7); // the front edge
const trail = (x) => -23 + 2.2 * smooth01(Math.abs(x) / 16) - 0.05 * Math.abs(x); // the back edge
const thick = (x) => 1.1 + 8 * Math.pow(1 - smooth01(Math.abs(x) / (HALF + 14)), 1.5); // at its thickest
const stern = (x) => 1.7 * (1 - smooth01((Math.abs(x) - 9) / 9)); // half the height of its blunt back in the middle
const lift = (x) => 0.035 * Math.abs(x);
/** The surface at x, u of the way back from the front edge (0..1), over (1) or under (-1). */
function skin(x, u, side) {
  const a = lead(x), c = a - trail(x);
  const y = 5 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4) * thick(x);
  return [x, lift(x) + side * (y * (side > 0 ? 1.1 : 0.9) + stern(x) * smooth01((u - 0.45) / 0.55)), a - u * c];
}
const backAt = (x, z) => clamp((lead(x) - z) / (lead(x) - trail(x)), 0, 1);

// ------------------------------------------------------------------ its paint, seen from above and from below
const W = 2048, H = 1024, PX = W / 94, PZ = H / 2 / 48;
const uvOf = ([x, , z], side) => [(x + 47) / 94, ((z + 25) / 48) * 0.5 + (side > 0 ? 0.5 : 0)];
function paintTexture() {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d'), r = mulberry32(2015);
  for (const side of [1, -1]) {
    const X = (x) => (x + 47) * PX, Z = (z) => (side > 0 ? 0 : H / 2) + (23 - z) * PZ;
    const box = (x0, x1, z0, z1, c) => {
      g.fillStyle = c;
      g.fillRect(X(x0), Z(z1), (x1 - x0) * PX, (z1 - z0) * PZ);
    };
    /** A band from u0 to u1 of the way back, over |x| from a to b. */
    const band = (u0, u1, a, b, c) => {
      g.fillStyle = c;
      for (const sg of [1, -1]) {
        g.beginPath();
        for (let i = 0; i <= 30; i++) { const x = a + ((b - a) * i) / 30; g.lineTo(X(sg * x), Z(lead(x) - u0(x) * (lead(x) - trail(x)))); }
        for (let i = 30; i >= 0; i--) { const x = a + ((b - a) * i) / 30; g.lineTo(X(sg * x), Z(lead(x) - u1(x) * (lead(x) - trail(x)))); }
        g.fill();
      }
    };
    box(-47, 47, -25, 23, side > 0 ? '#ece8dd' : '#dcd8cb');
    // plates, each its own shade, and the joints between them
    for (let x = -46; x < 46; x += 4) for (let z = -25; z < 23; z += 6) box(x, x + 4, z, z + 6, r() < 0.5 ? `rgba(90,84,70,${r() * 0.09})` : `rgba(255,255,250,${r() * 0.16})`);
    for (let x = -46; x <= 46; x += 4) box(x - 0.04, x + 0.04, -25, 23, 'rgba(60,56,50,0.4)');
    for (let z = -25; z <= 23; z += 6) box(-47, 47, z - 0.05, z + 0.05, 'rgba(60,56,50,0.32)');
    // flaps along the back, the tips in ochre
    const m = (d) => (x) => 1 - d / (lead(x) - trail(x));
    band(m(4.1), m(3.8), 11, 41, 'rgba(50,46,42,0.85)');
    for (const x of [11, 21, 31, 41]) band(m(4), m(0), x, x + 0.22, 'rgba(50,46,42,0.85)');
    band(() => 0, () => 1, 36.5, 38, '#7f2417');
    band(() => 0, () => 1, 38, 47, '#c9731f');
    // the decks' windows lie in dark strips
    const deck = (d0, d1, to) => band((x) => d0 / (lead(x) - trail(x)), (x) => d1 / (lead(x) - trail(x)), 0, to, '#23272b');
    if (side > 0) deck(0.3, 2.6, 28);
    else {
      deck(0.15, 2.5, 32);
      deck(3.3, 6.1, 24);
    }
    if (side < 0) {
      // the door for the cars, let into the belly, with its hinge, its two tracks and a bright edge
      box(-6.1, 6.1, -21.6, -4.4, '#c9731f');
      box(-5.5, 5.5, -21, -5, '#77756d');
      for (let z = -20.4; z < -5; z += 1.1) box(-5.5, 5.5, z, z + 0.12, 'rgba(30,30,30,0.5)');
      for (const x of [-2.6, 2.6]) box(x - 1, x + 1, -21, -5, 'rgba(30,30,30,0.35)');
      box(-5.5, 5.5, -5.5, -5, '#2b2b2b');
      // the wheels' bays
      for (const x of [-13, 13]) box(x - 2.1, x + 2.1, -8.5, 0.5, '#1b1b1c');
      box(-1.5, 1.5, 8.5, 16, '#1b1b1c');
      // what it has flown through
      for (let i = 0; i < 90; i++) {
        const x = (r() - 0.5) * 80, z = lead(x) - 4 - r() * 22, l = 3 + r() * 9;
        const s = g.createLinearGradient(0, Z(z), 0, Z(z - l));
        s.addColorStop(0, `rgba(70,60,46,${0.05 + r() * 0.15})`);
        s.addColorStop(1, 'rgba(70,60,46,0)');
        g.fillStyle = s;
        g.fillRect(X(x), Z(z), (0.2 + r() * 0.7) * PX, l * PZ);
      }
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function wingGeometry() {
  const b = new GeoBuilder(), xs = [], N = 16;
  for (let i = -32; i <= 32; i++) xs.push(HALF * Math.sign(i) * Math.pow(Math.abs(i) / 32, 1.05));
  const us = Array.from({ length: N + 1 }, (_, i) => (1 - Math.cos((Math.PI * i) / N)) / 2);
  for (let i = 0; i < xs.length - 1; i++) for (const side of [1, -1]) for (let k = 0; k < N; k++) {
    const q = [skin(xs[i], us[k], side), skin(xs[i], us[k + 1], side), skin(xs[i + 1], us[k + 1], side), skin(xs[i + 1], us[k], side)];
    if (side > 0) q.reverse();
    b.quad(...q, ...q.map((p) => uvOf(p, side)));
  }
  const g = b.build();
  smoothNormals(g);
  return g;
}
/** One normal for every corner at the same place: a smooth skin from loose triangles. */
function smoothNormals(g) {
  const p = g.attributes.position, n = g.attributes.normal, sum = new Map();
  const key = (i) => `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
  for (let i = 0; i < p.count; i++) {
    const s = sum.get(key(i)) || sum.set(key(i), [0, 0, 0]).get(key(i));
    s[0] += n.getX(i);
    s[1] += n.getY(i);
    s[2] += n.getZ(i);
  }
  for (let i = 0; i < p.count; i++) {
    const s = sum.get(key(i)), l = Math.hypot(...s) || 1;
    n.setXYZ(i, s[0] / l, s[1] / l, s[2] / l);
  }
}

/** Everything on the wing: `solid` in plain colours, `lit` for what gives light. */
function parts() {
  const solid = new GeoBuilder(true), lit = new GeoBuilder(true), r = mulberry32(90), z4 = [[0, 0], [0, 0], [0, 0], [0, 0]];
  const both = (b, q, c) => b.quad(...q, ...z4, c);
  /** A solid between two four-cornered faces, each listed the same way round. */
  const block = (A, B, c, b = solid) => {
    both(b, A, c);
    both(b, [...B].reverse(), c);
    for (let i = 0; i < 4; i++) both(b, [A[i], B[i], B[(i + 1) % 4], A[(i + 1) % 4]], c);
  };
  // the decks: panes along the front edge, one row over it and two that you see from below
  for (const [side, d0, d1, to] of [[1, 0.5, 2.3, 27], [-1, 0.35, 2.2, 31], [-1, 3.6, 5.8, 23]]) for (let x = 0.3; x < to; x += 2.1) for (const sg of [1, -1]) {
    const pane = (d, xx) => {
      const p = skin(sg * xx, backAt(xx, lead(xx) - d), side);
      return [p[0], p[1] + side * 0.28, p[2] + 0.2];
    };
    const q = [pane(d0, x), pane(d1, x), pane(d1, x + 1.6), pane(d0, x + 1.6)];
    if (sg * side < 0) q.reverse();
    const k = 0.7 + 0.5 * r(), c = r() < 0.86 ? [1.5 * k, 1.02 * k, 0.55 * k] : [0.1, 0.13, 0.16];
    both(lit, q, c);
  }
  // the blunt back in the middle: a last row of windows over the door
  for (let x = -17; x < 17; x += 1) {
    const q = [skin(x + 1, 1, 1), skin(x, 1, 1), skin(x, 1, -1), skin(x + 1, 1, -1)];
    both(solid, q, Math.abs(x + 0.5) < 10 ? [0.08, 0.09, 0.1] : PAINT);
    if (Math.abs(x + 0.5) < 9 && x % 2 === 0) {
      const y = lift(x), z = Math.min(trail(x), trail(x + 1)) - 0.08;
      both(lit, [[x + 1.5, y + 0.8, z], [x, y + 0.8, z], [x, y - 0.7, z], [x + 1.5, y - 0.7, z]], [1.3, 0.9, 0.5]);
    }
  }
  // the tips stand up, leaning out a little
  for (const sg of [1, -1]) {
    const x = sg * HALF, zf = lead(HALF), zb = trail(HALF), y = lift(HALF), w = 0.35;
    const foot = [[x - w, y - 0.7, zf], [x + w, y - 0.7, zf], [x + w, y - 0.7, zb - 1], [x - w, y - 0.7, zb - 1]];
    const top = [[x + sg * 1.6 - 0.12, y + 7, zb + 3.2], [x + sg * 1.6 + 0.12, y + 7, zb + 3.2], [x + sg * 1.6 + 0.12, y + 7, zb - 3], [x + sg * 1.6 - 0.12, y + 7, zb - 3]];
    block(foot, top, OCHRE);
  }
  // four engines on short necks, their ends out past the back edge
  for (const x of [-15.5, -5.6, 5.6, 15.5]) {
    const z = trail(x), y = skin(x, 0.8, 1)[1] + 2.5;
    const ring = new THREE.LatheGeometry([[1.75, 8.5], [2.15, 8.1], [2.3, 6], [2.2, 2], [1.75, -2.2], [1.5, -2.3]].map(([a, b]) => new THREE.Vector2(a, b)), 20);
    solid.addGeo(ring, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y, z), PAINT);
    const inlet = new THREE.LatheGeometry([[0, 7.4], [1.75, 8.5]].map(([a, b]) => new THREE.Vector2(a, b)), 20);
    solid.addGeo(inlet, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y, z), DARK);
    const cone = new THREE.LatheGeometry([[1.5, -2.3], [1.15, -1.2], [0.7, -1.2], [0, -3.6]].map(([a, b]) => new THREE.Vector2(a, b)), 20);
    solid.addGeo(cone, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y, z), METAL);
    block([[x - 0.7, y - 4, z + 7.5], [x + 0.7, y - 4, z + 7.5], [x + 0.7, y - 4, z + 0.5], [x - 0.7, y - 4, z + 0.5]], [[x - 0.5, y - 1.6, z + 6.5], [x + 0.5, y - 1.6, z + 6.5], [x + 0.5, y - 1.6, z - 0.5], [x - 0.5, y - 1.6, z - 0.5]], PAINT);
  }
  return { solid: solid.build(), lit: lit.build() };
}

/** The wheels, hung at (0, 0, 0), that fold forward into the belly. */
function gearGeometry(x, long, twins) {
  const b = new GeoBuilder(true);
  b.addGeo(new THREE.CylinderGeometry(0.32, 0.26, long, 8), new THREE.Matrix4().setPosition(x, -long / 2, 0), METAL);
  for (let i = 0; i < twins; i++) for (const sg of [1, -1]) {
    const z = (i - (twins - 1) / 2) * 1.75;
    b.addGeo(new THREE.CylinderGeometry(0.78, 0.78, 0.6, 14), new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(x + sg * 0.75, -long, z), DARK);
  }
  if (twins > 1) b.addGeo(new THREE.BoxGeometry(0.4, 0.4, (twins - 1) * 1.75), new THREE.Matrix4().setPosition(x, -long, 0), METAL);
  return b;
}

/** The light from below is the grass's green: the paint gives a little of its own back, or the pale belly turns into a lawn. */
function wingMaterial() {
  const map = paintTexture();
  return new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0.08, emissiveMap: map, emissive: new THREE.Color(0.36, 0.25, 0.36) });
}

export function buildAirliner() {
  const g = new THREE.Group(), P = parts();
  const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1, emissive: new THREE.Color(0.11, 0.06, 0.1), side: THREE.DoubleSide });
  const add = (geo, mat, cast = true, to = g) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    to.add(m);
    return m;
  };
  add(wingGeometry(), wingMaterial());
  add(P.solid, plain);
  add(P.lit, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), false);
  const wheels = new THREE.Group(), nose = new THREE.Group();
  const main = gearGeometry(13, 5, 3), other = gearGeometry(-13, 5, 3);
  add(main.build(), plain, true, wheels);
  add(other.build(), plain, true, wheels);
  add(gearGeometry(0, 5, 1).build(), plain, true, nose);
  wheels.position.set(0, skin(13, backAt(13, -7), -1)[1] + 0.8, -7);
  nose.position.set(0, skin(0, backAt(0, 9.5), -1)[1] + 0.8, 9.5);
  g.add(wheels, nose);
  /** The wheels: 1 down, 0 folded away. */
  g.userData.wheels = (k) => {
    for (const w of [wheels, nose]) {
      w.visible = k > 0.01;
      w.rotation.x = (-Math.PI / 2) * (1 - k);
    }
  };
  return g;
}

// ------------------------------------------------------------------ on its way
const LAMPS = [[HALF + 1, 1.6, lead(HALF), 1, 0.06, 0.04, 1], [-HALF - 1, 1.6, lead(HALF), 0.05, 1, 0.25, 1], [0, 0, trail(0) - 0.4, 1, 0.95, 0.85, 0.8]];
export class AirlinerView {
  /** `always`: the first one comes, whatever you have seen (the menu's "Start before the tunnel"); `keep`: remember that it came. */
  constructor({ scene, road, always = false, keep = true }) {
    this.road = road;
    this.always = always;
    this.keep = keep;
    this.group = buildAirliner();
    this.group.rotation.order = 'YXZ';
    this.group.visible = false;
    scene.add(this.group);
    this.flight = null;
    this.t = 0;
    this.armed = false; // you are in a tunnel, or only just out
  }

  /** You are out of the hill: does it come? */
  decide() {
    let seen = false;
    try {
      seen = !!localStorage.getItem(KEY);
      if (this.keep) localStorage.setItem(KEY, '1');
    } catch {
      /* no storage: every time is the first */
    }
    const kind = comes(seen && !this.always, Math.random());
    this.always = false;
    return kind;
  }

  /**
   * Each frame, before the glows are closed. `me`: { x, z, v, s, dir, vx, vz }; `there`: you are in the far
   * land and it is the promised one (`ride`: on its guideway, where only comeOver() sends one); `tube`: the camera is in a tunnel. Returns what is heard of it, or null.
   */
  update(dt, me, { there, ride = false, tube, sun, glow }) {
    const out = me.dir > 0 ? me.s - T.b : T.c - me.s; // m out of the hill you came by
    if (ride) this.armed = false;
    else if (tube || (there && out >= 0 && out < AIR.from)) this.armed = true;
    else if (this.armed && there && out >= AIR.from) {
      this.armed = false;
      const kind = out < AIR.to && !this.flight ? this.decide() : null;
      if (kind) this.start(kind, me, sun);
    }
    const f = this.flight;
    this.group.visible = false;
    if (!f) return null;
    this.t += dt;
    if (!there || this.t > AIR.lasts - 1) {
      this.flight = null;
      return null;
    }
    if (tube) return null;
    const p = poseAt(f, this.t, _p), g = this.group;
    g.visible = true;
    g.position.set(p.x, p.y, p.z);
    g.rotation.set(-p.pitch, p.h, p.bank);
    g.userData.wheels(1 - smooth01((this.t - f.t2 + 1.5) / 7)); // (it has only just left the ground)
    g.updateMatrixWorld(true);
    for (const [x, y, z, r, gr, b, k] of LAMPS) {
      _v.set(x, y, z).applyMatrix4(g.matrixWorld);
      glow.add(_v.x, _v.y, _v.z, r * k, gr * k, b * k, 2.2);
    }
    return heardAt(f, this.t, me.x, me.z, me.vx, me.vz);
  }

  /** F-89 E.3: over the guideway: your place on it is `s` along `line`; its shadow crosses the track. */
  comeOver(line, s, me, sun) {
    if (this.flight) return;
    this.flight = planFlight({ road: line, s, dir: 1, x: me.x, z: me.z, v: me.v, sun });
    this.t = 0;
  }

  /** F-89 C.9: the world moved by (dx, dz). */
  shift(dx, dz) {
    if (this.flight) for (const q of this.flight.at) {
      q.x += dx;
      q.z += dz;
    }
  }

  start(kind, me, sun) {
    this.flight = planFlight({ road: this.road, s: me.s, dir: me.dir, x: me.x, z: me.z, v: me.v, sun, kind });
    this.t = 0;
  }
}
const _p = {}, _v = new THREE.Vector3();
