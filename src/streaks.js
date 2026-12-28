// F-24 slice 2: lamps mirrored in the wet road. Rendering only: no sim code reads it.
//
// Every lamp that shows a glow (GlowSystem.add passes them on through `sink`) and
// every lit matrix face gets one flat quad on the road between your eye and the
// lamp. The fragment shader works out, for its spot of road, how far the wet
// surface has to tilt there to throw the lamp into your eye: hardly at all where
// a mirror would show it, more towards you and towards the lamp. That gives the
// long, narrow streak by itself, for a tail lamp as for a street lamp.
//
// All lamps are one instanced draw call. It is made for one eye point, so main.js
// shows the mesh for the main view only, never for the mirrors. The paved
// materials write 1 in the stencil buffer (`markPaved`) and the paint writes 0:
// a streak shows on asphalt only, never on grass and never over a line.
import * as THREE from 'three';
import { clamp } from './util.js';

const RANGE_M = 250;
const MAX = 1500;
const CUT_RANGE_M = 120; // cars nearer than this block the streaks of the lamps behind them

const VS = /* glsl */ `
  attribute vec3 iPos;   // the lamp, from the eye
  attribute vec3 iCol;
  attribute vec4 iData;  // lamp size, road height under the lamp (from the eye), blocked up to (m), how much
  uniform float uEyeG;   // road height under the eye, from the eye
  uniform float uSigma;
  varying vec2 vRel;
  varying vec3 vCol;
  varying vec4 vData;
  varying vec4 vLine;    // direction to the lamp, its distance, its height over the road
  void main() {
    float D = max(length(iPos.xz), 0.5);
    vec2 dir = iPos.xz / D;
    float H = max(-uEyeG, 0.2);
    float h = max(iPos.y - iData.y, 0.1);
    // as far as a tilt of three sigma still reaches, either way
    float t0 = max(0.4, H / (6.0 * uSigma + h / D));
    float t1 = max(t0 + 0.1, D - 0.6 * h / (6.0 * uSigma + H / D));
    // a lamp on a ramp: only the piece near it, where the road is still about that high
    t0 = mix(t0, max(t0, D - 12.0), smoothstep(0.1, 0.6, abs(iData.y - uEyeG)));
    float t = mix(t0, max(t1, t0 + 0.1), position.y);
    float tm = D * H / (H + h);
    float half_ = 0.4 * iData.x + 2.5 * uSigma * (H + h) + 0.004 * D;
    vec2 p = dir * t + vec2(-dir.y, dir.x) * position.x * 2.0 * half_;
    vRel = p;
    vCol = iCol;
    vData = iData;
    vLine = vec4(dir, D, h);
    float y = mix(uEyeG, iData.y, clamp(t / D, 0.0, 1.0)) + 0.02;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p.x, y, p.y, 1.0);
  }
`;
const FS = /* glsl */ `
  uniform float uEyeG, uSigma, uGain, uStep, uTrack, uLat, uK, uInner, uLaneW, uLanes, uFogNear, uFogFar;
  uniform vec2 uCell, uFwd;
  varying vec2 vRel;
  varying vec3 vCol;
  varying vec4 vData;
  varying vec4 vLine;
  const float CAP = 0.42;

  float hash(vec2 p) {
    p = mod(p, 256.0);
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    float D = vLine.z, h = vLine.w, H = max(-uEyeG, 0.2);
    float t = dot(vRel, vLine.xy);
    float w = dot(vRel, vec2(-vLine.y, vLine.x));
    if (t < 0.3 || t > D - 0.05) discard;
    float a = H / t, b = h / (D - t);

    // The water's ripples, fixed to the road. Their size follows what a pixel can
    // still show at this distance, in steps of two that blend into each other; what
    // passes by faster than a frame can follow smooths itself out.
    float foot = max(t * t * 0.0012 / H, 0.03) * 2.0;
    float lod = log2(foot * 8.0);
    float l0 = clamp(floor(lod), 0.0, 6.0), lf = clamp(lod - l0, 0.0, 1.0);
    float s0 = exp2(3.0 - l0);
    vec2 g = vRel + uCell;
    float n = mix(noise(g * s0), noise(g * s0 * 0.5), lf) - 0.5;
    float calm = 1.0 / (1.0 + pow(uStep * s0 * 0.3, 2.0));
    n *= calm;

    // the tilt the road needs here, along the line of sight and across it
    float along = (a - b) * 0.5;
    float lampW = 0.3 * vData.x * t / D;
    float across = uSigma * 0.8 * (a + b) * t * (D - t) / D;
    float wide = sqrt(lampW * lampW + across * across) + t * 0.0008;
    w += n * wide * 1.6;
    float I = exp(-along * along / (2.0 * uSigma * uSigma)) * exp(-w * w / (wide * wide));
    // water mirrors at a glancing angle, hardly at all looking down at it
    float c = clamp((a + b) * 0.5, 0.0, 1.0);
    I *= 0.03 + 0.97 * pow(1.0 - c, 5.0);
    I *= smoothstep(-0.32, 0.3, n + 0.12);

    // the wheel tracks are smoother than the open asphalt between them
    float s = dot(vRel, uFwd);
    float lat = abs(uLat + dot(vRel, vec2(-uFwd.y, uFwd.x)) + 0.5 * uK * s * s) - uInner;
    float off = abs((fract(lat / uLaneW) - 0.5) * uLaneW) - 0.85;
    float track = exp(-off * off / 0.12) * step(0.0, lat) * step(lat, uLanes * uLaneW);
    I *= mix(1.0, mix(0.55, 1.15, track), uTrack * (1.0 - smoothstep(60.0, 140.0, t)));

    // a car in between keeps the lamp from the road on its near side
    I *= 1.0 - vData.w * (1.0 - smoothstep(vData.z - 0.6, vData.z + 0.6, t));
    I *= 1.0 - smoothstep(${(RANGE_M * 0.4).toFixed(1)}, ${RANGE_M.toFixed(1)}, D);
    I *= 1.0 - smoothstep(uFogNear, uFogFar, D);
    // However many lie on one spot, they fill up to CAP in their own colour and no
    // further: a streak stays dimmer than a lamp, and a jam's never add up to white.
    vec3 col = vCol * I * uGain;
    float m = max(col.r, max(col.g, col.b));
    float fill = m / (m + CAP);
    gl_FragColor = vec4(col / max(m, 1e-4) * CAP * fill, fill);
  }
`;

/** How strong a streak is against its surroundings, per light. */
const GAIN = { night: 0.6, dusk: 0.9, grey: 0.25, day: 0.2 };

const STENCIL = { stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp };
/** Streaks show on this material (`on`), or are cut out by it (paint on the road). */
export function markPaved(mat, on = true) {
  mat.setValues({ ...STENCIL, stencilRef: on ? 1 : 0 });
}

export class StreakSystem {
  constructor() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.arr = {};
    for (const [name, n] of [['iPos', 3], ['iCol', 3], ['iData', 4]]) {
      this.arr[name] = new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, this.arr[name]);
    }
    g.instanceCount = 0;
    this.geo = g;
    const u = {};
    for (const [k, v] of Object.entries({
      uEyeG: -1.2, uSigma: 0.05, uGain: 0, uStep: 0, uTrack: 0, uLat: 0, uK: 0, uInner: 0, uLaneW: 3.5, uLanes: 3, uFogNear: 100, uFogFar: 1000,
      uCell: new THREE.Vector2(), uFwd: new THREE.Vector2(0, 1),
    })) u[k] = { value: v };
    this.u = u;
    this.mat = new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: VS,
      fragmentShader: FS,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8,
      blending: THREE.CustomBlending, // (premultiplied: see the shader's last lines)
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      // only where asphalt is what you see
      stencilWrite: true,
      stencilWriteMask: 0,
      stencilRef: 1,
      stencilFunc: THREE.EqualStencilFunc,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4; // under the beams, the spray and the glows
    this.mesh.visible = false; // main.js shows it for the main view alone
    this.origin = new THREE.Vector3();
    this.fwd = new THREE.Vector3();
    this.blocks = [];
    this.nBlocks = 0;
    this.count = 0;
    this.wet = 0;
    this.gain = null;
  }

  /** Anything to draw this frame? */
  get on() {
    return this.wet > 0.003;
  }

  /**
   * Start a frame. `eye` and `fwd` are the main camera's, `ground` the road's height
   * under you, `wet` 0..1, `v` your speed (m/s). Rain and light blend in.
   */
  begin(eye, fwd, ground, { wet, mode, dt, v }) {
    this.wet = wet;
    const gain = GAIN[mode] ?? GAIN.dusk;
    this.gain = this.gain == null ? gain : this.gain + (gain - this.gain) * Math.min(1, dt * 5);
    this.count = 0;
    this.nBlocks = 0;
    this.origin.copy(eye);
    this.fwd.copy(fwd);
    this.mesh.position.copy(eye);
    const u = this.u;
    u.uEyeG.value = Math.min(-0.2, ground - eye.y);
    u.uGain.value = this.gain * wet;
    u.uStep.value = Math.abs(v) / 60;
    // the noise repeats every 256 cells of 8 per metre at its finest, so 32 m, and
    // every 4096 m at its coarsest: wrapping there never shows
    u.uCell.value.set(eye.x - Math.floor(eye.x / 4096) * 4096, eye.z - Math.floor(eye.z / 4096) * 4096);
  }

  /** Where the lanes are around you, for the wheel tracks: a road sample at your s, or null off the motorway. */
  setRoad(p, inner, laneW, lanes) {
    const u = this.u;
    u.uTrack.value = p ? 1 : 0;
    if (!p) return;
    u.uFwd.value.set(p.tx, p.tz);
    u.uLat.value = (this.origin.x - p.x) * p.nx + (this.origin.z - p.z) * p.nz;
    u.uK.value = p.k;
    u.uInner.value = inner;
    u.uLaneW.value = laneW;
    u.uLanes.value = lanes;
  }

  setFog(near, far) {
    this.u.uFogNear.value = near;
    this.u.uFogFar.value = far;
  }

  /** A body that stands in the way: its centre, its yaw, its length and width. Any time in the frame. */
  block(x, z, yaw, len, width) {
    const dx = x - this.origin.x, dz = z - this.origin.z;
    if (dx * dx + dz * dz > CUT_RANGE_M * CUT_RANGE_M || dx * this.fwd.x + dz * this.fwd.z < 0) return;
    const b = this.blocks[this.nBlocks] || (this.blocks[this.nBlocks] = {});
    this.nBlocks++;
    b.c = Math.cos(yaw);
    b.s = Math.sin(yaw);
    // the eye in the body's own frame (x across, z along)
    b.ex = -dx * b.c + dz * b.s;
    b.ez = -dx * b.s - dz * b.c;
    b.hl = len / 2 - 0.35; // (short of its own lamps, front and back)
    b.hw = width / 2;
  }

  /** One lamp, in the world, over road at height `ground`. Colour as the glow has it. */
  add(x, y, z, r, g, b, size, ground = 0) {
    if (this.count >= MAX) return;
    const o = this.origin;
    const dx = x - o.x, dz = z - o.z;
    const D = Math.hypot(dx, dz);
    if (D > RANGE_M || D < 1.5) return;
    if (dx * this.fwd.x + dz * this.fwd.z < 0) return;
    const gy = ground - o.y;
    if (gy > -0.2 || y - ground < 0.05) return; // that road is above your eye
    const i = this.count++;
    const P = this.arr.iPos.array, C = this.arr.iCol.array, A = this.arr.iData.array;
    P[i * 3] = dx;
    P[i * 3 + 1] = y - o.y;
    P[i * 3 + 2] = dz;
    C[i * 3] = r;
    C[i * 3 + 1] = g;
    C[i * 3 + 2] = b;
    A[i * 4] = size;
    A[i * 4 + 1] = gy;
    A[i * 4 + 2] = 0;
    A[i * 4 + 3] = 0;
  }

  /** How far from the eye bodies in between block each lamp (`cut`, metres), and how completely. */
  cutBlocked() {
    const P = this.arr.iPos.array, A = this.arr.iData.array;
    for (let n = 0; n < this.count; n++) {
      if (P[n * 3 + 1] - A[n * 4 + 1] > 2.6) continue; // a street lamp shines over them
      const dx = P[n * 3], dz = P[n * 3 + 2], D = Math.hypot(dx, dz);
      let cut = 0, cutK = 0;
      for (let i = 0; i < this.nBlocks; i++) {
        const q = this.blocks[i];
        const lx = q.ex + dx * q.c - dz * q.s, lz = q.ez + dx * q.s + dz * q.c;
        const dl = lz - q.ez;
        // the part of the line of sight beside this body, as fractions of it
        let f0 = 0, f1 = 1;
        if (Math.abs(dl) > 1e-3) {
          const p0 = (-q.hl - q.ez) / dl, p1 = (q.hl - q.ez) / dl;
          f0 = Math.max(0, Math.min(p0, p1));
          f1 = Math.min(1, Math.max(p0, p1));
        } else if (Math.abs(lz) > q.hl) continue;
        if (f1 <= f0) continue;
        const x0 = q.ex + (lx - q.ex) * f0, x1 = q.ex + (lx - q.ex) * f1;
        const near = x0 * x1 < 0 ? 0 : Math.min(Math.abs(x0), Math.abs(x1));
        const k = 1 - clamp((near / q.hw - 0.6) / 0.35, 0, 1);
        if (k > cutK || (k === cutK && k > 0 && f1 * D > cut)) {
          cutK = k;
          cut = f1 * D;
        }
      }
      A[n * 4 + 2] = cut;
      A[n * 4 + 3] = cutK;
    }
  }

  end() {
    this.cutBlocked();
    this.geo.instanceCount = this.count;
    for (const a of Object.values(this.arr)) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * a.itemSize);
      a.needsUpdate = true;
    }
  }
}
