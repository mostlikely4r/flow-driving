// F-48 far skies, build C: the far land's hills to look at: one mesh round you in place of the flat
// ground, 20 m cells near by to 160 m at the haze. Its heights come from the grid of hills.js, as a
// texture; it moves in steps of its own cells, so a hill never swims. Today's world never has it.
import * as THREE from 'three';
import { HG, FINE, WIDE } from './hills.js';
import { FIELD_GLSL, woodHere } from './farFields.js';
import { CUT } from './farGround.js';
import { FAR_Y } from './land.js';

const N = HG.n, C = HG.cell;
const RINGS = [[20, 640], [40, 1280], [80, 2560], [160, 3520]]; // [cell, half its size]
// F-48, the high land: finer near you, where the land meets the roads' own strips, and out to the end of the haze
export const HORIZON = 12160;
const HIGH_RINGS = [[5, 240], [10, 480], [20, 960], [40, 1920], [80, 3840], [160, HORIZON]];
const STEP = 160; // it moves by the largest cell, so every ring's corners stay where they were
const WAIT = 0.2; // s between two pictures of land that sinks

/** The rings as one mesh. `seam` is, on a ring's outer edge, the way to the two corners of the next ring it lies between. */
function ringMesh(RINGS) {
  const pos = [], seam = [], idx = [];
  RINGS.forEach(([c, R], k) => {
    const n = (2 * R) / c, hole = k ? RINGS[k - 1][1] : 0, last = k === RINGS.length - 1, at = new Map();
    const v = (i, j) => {
      const key = i + j * (n + 1);
      let q = at.get(key);
      if (q === undefined) {
        q = pos.length / 3;
        at.set(key, q);
        pos.push(i * c - R, 0, j * c - R);
        const x = !last && (j === 0 || j === n) && i % 2, z = !last && (i === 0 || i === n) && j % 2;
        seam.push(x ? c : 0, z ? c : 0);
      }
      return q;
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i * c - R, z = j * c - R;
      if (x >= -hole && x < hole && z >= -hole && z < hole) continue;
      const a = v(i, j), b = v(i + 1, j), d = v(i, j + 1), e = v(i + 1, j + 1);
      if ((i + j) % 2) idx.push(a, d, b, b, d, e);
      else idx.push(a, d, e, a, e, b);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setAttribute('seam', new THREE.Float32BufferAttribute(seam, 2));
  g.setIndex(idx);
  return g;
}

const VERT = `
uniform highp sampler2D uH;
#ifdef HIGH
uniform highp sampler2D uFine, uFar;
uniform vec2 uFineCell, uFarCell, uEye;
#endif
uniform vec2 uCell;
attribute vec2 seam;
varying vec2 vCell;
varying float vHill;
vec4 spline(float t) {
  float s = 1. - t;
  return vec4(s * s * s, 3. * t * t * t - 6. * t * t + 4., 3. * s * s * s - 6. * s * s + 4., t * t * t) / 6.;
}
float blend(highp sampler2D tex, vec2 c, vec2 cell) {
  vec2 f = fract(c);
  ivec2 i = ivec2(floor(c)) + ivec2(cell);
  vec4 a = spline(f.x), b = spline(f.y);
  float h = 0.;
  for (int q = 0; q < 4; q++) for (int p = 0; p < 4; p++) h += a[p] * b[q] * texelFetch(tex, (i + ivec2(p - 1, q - 1)) & ${N - 1}, 0).r;
  return h;
}
float hill(vec2 at) {
#ifdef HIGH
  float d = distance(at, uEye), k = smoothstep(${FINE.from.toFixed(1)}, ${FINE.to.toFixed(1)}, d), f = smoothstep(${WIDE.from.toFixed(1)}, ${WIDE.to.toFixed(1)}, d);
  float h = k < 1. ? (1. - k) * blend(uFine, at / ${CUT.cell.toFixed(1)}, uFineCell) : 0.;
  if (k > 0. && f < 1.) h += k * (1. - f) * blend(uH, at / ${C.toFixed(1)}, uCell);
  return f > 0. ? h + f * blend(uFar, at / ${(4 * C).toFixed(1)}, uFarCell) : h;
#else
  return blend(uH, at / ${C.toFixed(1)}, uCell);
#endif
}
`;
const HEAD = `
uniform sampler2D uSlope;
uniform vec2 uCell;
#ifdef HIGH
uniform sampler2D uFineSlope, uFarSlope, uGrass;
uniform vec2 uFineCell, uFarCell, uEye, uBase;
${FIELD_GLSL}
#endif
uniform vec3 uMeadow;
varying vec2 vCell;
varying float vHill;
vec2 slopeHere;
float cellHash(vec2 p) { return fract(sin(dot(mod(p, 512.), vec2(12.9898, 78.233))) * 43758.5453); }
`;

export class HillsView {
  constructor({ scene, hills, map, grass, renderer }) {
    this.hills = hills;
    this.grass = grass;
    hills.more = woodHere;
    this.seen = -1;
    this.wait = 0;
    const tex = (data, format, type, filter) => {
      const t = new THREE.DataTexture(data, N, N, format, type);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.magFilter = t.minFilter = filter;
      return t;
    };
    this.tex = tex;
    this.full = renderer.extensions.has('OES_texture_float_linear');
    this.slope = this.full ? new Float32Array(N * N * 2) : new Uint16Array(N * N * 2);
    this.tH = tex(hills.H, THREE.RedFormat, THREE.FloatType, THREE.NearestFilter);
    this.tS = tex(this.slope, THREE.RGFormat, this.full ? THREE.FloatType : THREE.HalfFloatType, THREE.LinearFilter);
    // the fields of the flat ground it takes the place of, laid the same way (main.js)
    this.map = map.clone();
    this.map.repeat.set(1, 1);
    this.map.offset.set(0, 0);
    this.map.needsUpdate = true;
    const u = (this.u = { uH: { value: this.tH }, uSlope: { value: this.tS }, uCell: { value: new THREE.Vector2() }, uMeadow: { value: new THREE.Color(0x6d8f45) } });
    const m = (this.mat = new THREE.MeshStandardMaterial({ map: this.map, roughness: 1, color: 0xc0d8a4 }));
    m.defines = { ...m.defines, REACH: '6000.' };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = VERT + sh.vertexShader
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n vCell = position.xz;\n vMapUv = vec2(position.x + mod(uCell.x, 10.) * 40., -position.z - mod(uCell.y, 10.) * 40.) / 400.;')
        .replace('#include <begin_vertex>', `vec3 transformed = position;
          vHill = seam == vec2(0.) ? hill(position.xz) : .5 * (hill(position.xz - seam) + hill(position.xz + seam));
          transformed.y += vHill;`)
        // a mirror sees 650 m: land past that is held just inside its far plane (nearer land still before it),
        // so a hill never comes into it out of nothing
        .replace('#include <project_vertex>', `#include <project_vertex>
          gl_Position.z = min(gl_Position.z, gl_Position.w * (1. - 2e-5 * (1. - min(1., gl_Position.w / REACH))));`);
      sh.fragmentShader = HEAD + sh.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          #ifdef HIGH
          float dEye = distance(vCell, uEye), kFine = smoothstep(${FINE.from.toFixed(1)}, ${FINE.to.toFixed(1)}, dEye), kFar = smoothstep(${WIDE.from.toFixed(1)}, ${WIDE.to.toFixed(1)}, dEye);
          vec3 lies = mix(texture2D(uFineSlope, (vCell / ${CUT.cell.toFixed(1)} + mod(uFineCell, ${N.toFixed(1)}) + .5) / ${N.toFixed(1)}).rgb,
            mix(texture2D(uSlope, (vCell / ${C.toFixed(1)} + mod(uCell, ${N.toFixed(1)}) + .5) / ${N.toFixed(1)}).rgb,
              texture2D(uFarSlope, (vCell / ${(4 * C).toFixed(1)} + mod(uFarCell, ${N.toFixed(1)}) + .5) / ${N.toFixed(1)}).rgb, kFar), kFine);
          slopeHere = lies.xy;
          vec2 at = vCell + uBase;
          float grain = dot(texture2D(uGrass, (at + (vHill - 1.7) * vec2(.8, .6)) / 7.).rgb, vec3(.3, .6, .1)) * 5.2;
          // (the flat land along the motorway keeps the fields of the far plane, as its own strip does)
          diffuseColor.rgb = mix(diffuseColor.rgb, farField(at, length(slopeHere), vHill, lies.z, 1., length(vViewPosition), grain), smoothstep(.1, 1.1, vHill));
          #else
          slopeHere = texture2D(uSlope, (vCell / ${C.toFixed(1)} + mod(uCell, ${N.toFixed(1)}) + .5) / ${N.toFixed(1)}).rg;
          float steep = length(slopeHere);
          float up = max(smoothstep(.03, .10, steep), smoothstep(6., 16., vHill));
          vec2 at = vCell + mod(uCell, 5120.) * 40.;
          // parcels of about 210 by 130 m, their rows shifted, with a hedge along them
          vec2 w = at + 9. * vec2(sin(at.y / 83.), sin(at.x / 71.));
          float row = floor(w.y / 132.);
          vec2 p = vec2(w.x + 211. * cellHash(vec2(row, 7.)), w.y) / vec2(211., 132.), g = (fract(p) - .5) * vec2(211., 132.);
          float px = max(.5, length(fwidth(at)) * .7);
          vec2 edge = vec2(105.5, 66.) - abs(g);
          float hedge = 1. - smoothstep(2.2, 2.2 + px, min(edge.x, edge.y));
          hedge *= min(1., 5. / px) * step(.3, cellHash(floor(p) + (edge.x < edge.y ? sign(g.x) * .5 : 0.)));
          vec3 grass = uMeadow * (.86 + .28 * cellHash(floor(p) + 3.)) * (1. + .10 * smoothstep(10., 45., vHill));
          vec3 meadow = mix(grass, uMeadow * vec3(.34, .42, .36), hedge * .85);
          diffuseColor.rgb = mix(diffuseColor.rgb, meadow, up);
          #endif`)
        .replace('#include <normal_fragment_begin>', `vec3 normal = normalize((viewMatrix * vec4(-slopeHere.x, 1., -slopeHere.y, 0.)).xyz);
          vec3 nonPerturbedNormal = normal;
          float faceDirection = 1.;`);
    };
    this.mesh = new THREE.Mesh(ringMesh(RINGS), m);
    this.mesh.position.y = FAR_Y;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** The high land's own rings, and the cells of its three patches. */
  goHigh(high) {
    const { u } = this, half = this.full ? THREE.FloatType : THREE.HalfFloatType, v2 = () => ({ value: new THREE.Vector2() });
    this.sent = {};
    this.tS.dispose();
    this.tP = {};
    for (const [k, h, slope] of [['fine', 'uFine', 'uFineSlope'], ['wide', 'uH', 'uSlope'], ['far', 'uFar', 'uFarSlope']]) {
      const patch = high[k], S = this.full ? patch.S : new Uint16Array(patch.S.length);
      const tH = k === 'wide' ? this.tH : this.tex(patch.H, THREE.RedFormat, THREE.FloatType, THREE.NearestFilter), tS = this.tex(S, THREE.RGBAFormat, half, THREE.LinearFilter);
      this.tP[k] = { S, tH, tS };
      u[h] = { value: tH };
      u[slope] = { value: tS };
    }
    Object.assign(u, { uFineCell: v2(), uFarCell: v2(), uEye: v2(), uBase: v2(), uGrass: { value: this.grass } });
    this.mat.defines = { ...this.mat.defines, HIGH: '', REACH: `${HORIZON}.` };
    this.mat.needsUpdate = true;
    this.mesh.geometry.dispose();
    this.mesh.geometry = ringMesh(HIGH_RINGS);
  }

  /** ...and what changed in them since the last picture. */
  sendHigh(high) {
    for (const [k, { S, tH, tS }] of Object.entries(this.tP)) {
      const patch = high[k];
      if (this.sent[k] === patch.version) continue;
      this.sent[k] = patch.version;
      if (S !== patch.S) for (let i = 0; i < S.length; i++) S[i] = THREE.DataUtils.toHalfFloat(patch.S[i]);
      tH.needsUpdate = tS.needsUpdate = true;
    }
  }

  update(on, dt, shift, p) {
    this.mesh.visible = on;
    if (!on) return;
    const { high } = this.hills;
    if (high && !this.tP) this.goHigh(high);
    const H = this.hills, bx = Math.round((p.x - shift.x) / STEP) * STEP, bz = Math.round((p.z - shift.z) / STEP) * STEP;
    this.mesh.position.set(bx + shift.x, FAR_Y, bz + shift.z);
    this.u.uCell.value.set(bx / C, bz / C);
    if (high) {
      this.u.uFineCell.value.set(bx / CUT.cell, bz / CUT.cell);
      this.u.uFarCell.value.set(bx / (4 * C), bz / (4 * C));
      this.u.uBase.value.set(bx, bz);
      this.u.uEye.value.set(p.x - bx, p.z - bz);
      this.sendHigh(high);
      return;
    }
    this.wait -= dt;
    if (H.version === this.seen || (this.wait > 0 && this.seen >= 0)) return;
    this.seen = H.version;
    this.wait = WAIT;
    const { slope: S, full } = this, h = H.H, k = 1 / (2 * C), half = THREE.DataUtils.toHalfFloat;
    for (let j = 0, q = 0; j < N; j++) {
      const a = ((j + 1) & (N - 1)) * N, b = ((j - 1) & (N - 1)) * N;
      for (let i = 0; i < N; i++, q += 2) {
        const sx = (h[((i + 1) & (N - 1)) + j * N] - h[((i - 1) & (N - 1)) + j * N]) * k, sz = (h[i + a] - h[i + b]) * k;
        S[q] = full ? sx : half(sx);
        S[q + 1] = full ? sz : half(sz);
      }
    }
    this.tH.needsUpdate = this.tS.needsUpdate = true;
  }
}
