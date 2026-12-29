// F-70: what comes off and what hangs in the air. Dust, steam and tyre smoke (one cloud
// of soft points), bits and loose parts on the road, and the marks of sliding wheels.
import * as THREE from 'three';
import { mulberry32 } from './util.js';

const MAX = 700;
export class Smoke {
  constructor() {
    const g = (this.geo = new THREE.BufferGeometry());
    this.a = { position: new Float32Array(MAX * 3), aSize: new Float32Array(MAX), aCol: new Float32Array(MAX * 4) };
    for (const [k, v] of Object.entries(this.a)) g.setAttribute(k, new THREE.BufferAttribute(v, v.length / MAX).setUsage(THREE.DynamicDrawUsage));
    this.u = { uScale: { value: 500 }, uLight: { value: 1 } };
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false,
      vertexShader: 'attribute float aSize;attribute vec4 aCol;uniform float uScale;varying vec4 vC;varying float vR;varying vec2 vG;void main(){vG=vec2(position.y,aSize);vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(900.,aSize*uScale/max(.3,-m.z));vC=aCol;vC.a*=smoothstep(.4,2.2,-m.z);vR=fract(position.x*7.3+aSize);}',
      fragmentShader: `varying vec4 vC;varying float vR;varying vec2 vG;uniform float uLight;
        float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){vec2 q=gl_PointCoord-.5;float r=length(q)*2.;float w=n(gl_PointCoord*3.+vR*40.)*.6+n(gl_PointCoord*7.+vR*90.)*.4;
        float a=smoothstep(1.,.15,r+w*.55-.2)*vC.a;a*=smoothstep(0.,.3*vG.y,vG.x+(.5-gl_PointCoord.y)*vG.y);if(a<.003)discard; // (thins out towards the road, so no edge where they meet)
        gl_FragColor=vec4(vC.rgb*uLight*(.86+.28*(1.-gl_PointCoord.y)*w*1.6),a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.onBeforeRender = (r, s, cam) => { const t = r.getRenderTarget(); this.u.uScale.value = (t ? t.height : r.domElement.height) * cam.projectionMatrix.elements[5] * 0.5; this.mesh.material.uniformsNeedUpdate = true; };
    this.rng = mulberry32(5);
    this.clear();
  }
  clear() { this.list = []; }
  puff(x, y, z, o) { if (this.list.length < MAX) this.list.push({ x, y, z, vx: 0, vy: 0, vz: 0, age: 0, life: 1.5, s0: 0.3, s1: 1.6, a: 0.3, c: [0.6, 0.6, 0.6], drag: 1.5, ...o }); }
  update(dt, cam) {
    const L = this.list, { position: P, aSize: S, aCol: C } = this.a;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      if ((p.age += dt) >= p.life) { L.splice(i, 1); continue; }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k + (p.rise || 0) * (1 - k);
      p.x += (p.vx + 0.35) * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += p.vz * dt;
    }
    if (cam) for (const p of L) p.d = (p.x - cam.x) ** 2 + (p.y - cam.y) ** 2 + (p.z - cam.z) ** 2;
    L.sort((a, b) => b.d - a.d);
    L.forEach((p, i) => {
      const t = p.age / p.life;
      P.set([p.x, p.y, p.z], i * 3);
      S[i] = p.s0 + (p.s1 - p.s0) * Math.sqrt(t);
      C.set([...p.c, p.a * Math.min(1, t * 12) * (1 - t) ** 1.5], i * 4);
    });
    this.geo.setDrawRange(0, L.length);
    for (const a of Object.values(this.geo.attributes)) a.needsUpdate = true;
  }
}

const BITS = 150, DARK = new THREE.Color(0x141517), GLASS = new THREE.Color(0xb9c6c8), AMBER = new THREE.Color(0xc8641a), RED = new THREE.Color(0x8c1410);
export class Bits {
  constructor(scene) {
    this.scene = scene;
    const g = new THREE.TetrahedronGeometry(1);
    g.scale(1, 0.28, 0.7);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.5 }), BITS);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, DARK);
    scene.add(this.mesh);
    this.parts = [];
    this.clear();
  }
  clear() {
    this.rng = mulberry32(17);
    this.list = [];
    for (const p of this.parts) this.scene.remove(p.mesh);
    this.parts = [];
    this.mesh.count = 0;
    this.moving = false;
  }
  /** A burst at (x, z), thrown along (vx, vz). */
  burst(x, z, vx, vz, n, paint, back) {
    const r = this.rng, P = new THREE.Color(paint);
    for (let i = 0; i < n && this.list.length < BITS; i++) {
      const a = r() * 6.283, s = r() * r() * 5, k = r();
      this.list.push({ x: x + (r() - 0.5) * 0.8, y: 0.35 + r() * 0.5, z: z + (r() - 0.5) * 0.5, vx: vx * (0.75 + 0.35 * r()) + Math.cos(a) * s, vy: 0.5 + r() * 3.2, vz: vz * (0.75 + 0.35 * r()) + Math.sin(a) * s,
        rot: new THREE.Euler(r() * 6, r() * 6, r() * 6), wx: (r() - 0.5) * 30, wy: (r() - 0.5) * 30, size: 0.014 + 0.055 * r() ** 2.2, c: k < 0.42 ? DARK : k < 0.66 ? GLASS : k < 0.74 ? (back ? RED : AMBER) : P });
    }
    this.moving = true;
    this.list.forEach((p, i) => this.mesh.setColorAt(i, p.c));
    this.mesh.instanceColor.needsUpdate = true;
  }
  /** A whole part that comes off: it tumbles, slides and stays on the road. */
  part(mesh, x, y, z, yaw, vx, vz, flat = 0.005, tilt = 0) {
    mesh.position.set(x, y, z);
    mesh.rotation.set(tilt, yaw, 0, 'YXZ');
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    const r = this.rng;
    this.parts.push({ mesh, vx, vz, vy: 0.8 + r(), wy: (r() - 0.5) * 7, wx: tilt ? -tilt * 1.5 : (r() - 0.5) * 9, flat, up: !!tilt });
    this.moving = true;
  }
  /** `inside(x, y, z)`: in your own car, where no bits fly. */
  update(dt, mu, inside) {
    if (!this.moving) return;
    let busy = false;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
    const fall = (p, floor) => {
      p.vy -= 9.81 * dt;
      let y = (p.mesh ? p.mesh.position.y : p.y) + p.vy * dt;
      if (y < floor) {
        y = floor; p.vy = p.vy < -0.8 ? -p.vy * 0.25 : 0;
        const sp = Math.hypot(p.vx, p.vz), k = sp > 0.01 ? Math.max(0, sp - 9.81 * mu * dt) / sp : 0;
        p.vx *= k; p.vz *= k; p.wx *= 1 - 8 * dt; p.wy *= 1 - 3 * dt;
        if (sp < 0.05) p.wx = p.wy = 0;
        p.down = true;
      }
      if (Math.abs(p.vx) + Math.abs(p.vz) > 0.02 || p.vy !== 0) busy = true;
      return y;
    };
    this.list.forEach((p, i) => {
      p.y = fall(p, p.size * 0.35);
      p.x += p.vx * dt; p.z += p.vz * dt;
      p.rot.x += p.wx * dt; p.rot.y += p.wy * dt;
      if (p.down) { p.rot.x += (Math.round(p.rot.x / Math.PI) * Math.PI - p.rot.x) * Math.min(1, dt * 12); p.rot.z *= 1 - Math.min(1, dt * 12); }
      this.mesh.setMatrixAt(i, m.compose(v.set(p.x, p.y, p.z), q.setFromEuler(p.rot), s.setScalar(inside(p.x, p.y, p.z) ? 0 : p.size)));
    });
    this.mesh.count = this.list.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const p of this.parts) {
      const o = p.mesh;
      o.position.y = fall(p, p.flat);
      o.position.x += p.vx * dt; o.position.z += p.vz * dt;
      o.rotation.y += p.wy * dt; o.rotation.x += p.wx * dt;
      if (p.down) o.rotation.x += ((p.up ? 0 : Math.round(o.rotation.x / Math.PI) * Math.PI) - o.rotation.x) * Math.min(1, dt * 10);
    }
    this.moving = busy;
  }
}

/** A bumper skin: a stiff bowed shell, dark plastic below, torn at one end. It lies on the road with its face up. */
export function bumper(width, color) {
  const n = 16, pos = [], col = [], idx = [], P = new THREE.Color(color), D = new THREE.Color(0x141517);
  const rows = [[0.17, -0.1], [0.15, -0.01], [0.06, 0.035], [-0.03, 0.03], [-0.05, 0.012], [-0.15, 0.0], [-0.18, -0.08]];
  for (let i = 0; i <= n; i++) {
    const u = (i / n) * 2 - 1, x = u * width * 0.47, bow = 0.2 - 0.05 * u * u - 0.16 * u ** 6, torn = u > 0.8 ? 1 - (u - 0.8) * 1.6 : 1, dent = 0.05 * Math.exp(-(((u + 0.35) / 0.13) ** 2));
    rows.forEach(([w, up], k) => {
      pos.push(x + (k % 2) * 0.03 * (u > 0.9 ? 1 : 0), Math.max(0, up + bow - dent), -w * torn);
      const c = k < 4 ? P : D;
      col.push(c.r, c.g, c.b);
    });
  }
  const m = rows.length;
  for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + m; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, side: THREE.DoubleSide }));
}
export function plate(text) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 56;
  const g = c.getContext('2d');
  g.fillStyle = '#e0ab12'; g.fillRect(0, 0, 256, 56);
  g.fillStyle = '#1c3f9a'; g.fillRect(0, 0, 22, 56);
  g.fillStyle = '#14140f'; g.font = '700 42px Arial'; g.textAlign = 'center'; g.fillText(text, 140, 43);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const p = new THREE.PlaneGeometry(0.52, 0.11, 6, 1), a = p.attributes.position;
  for (let i = 0; i < a.count; i++) a.setZ(i, 0.03 * Math.sin(a.getX(i) * 9));
  p.rotateX(-Math.PI / 2);
  return new THREE.Mesh(p, new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, side: THREE.DoubleSide }));
}

const QUADS = 5000;
export class Marks {
  constructor() {
    const g = (this.geo = new THREE.BufferGeometry());
    this.pos = new Float32Array(QUADS * 12);
    this.col = new Float32Array(QUADS * 16);
    const idx = new Uint32Array(QUADS * 6);
    for (let i = 0; i < QUADS; i++) idx.set([0, 1, 2, 2, 1, 3].map((k) => k + i * 4), i * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.clear();
  }
  clear() { this.n = 0; this.from = Infinity; this.last = new Map(); this.geo.setDrawRange(0, 0); }
  /** One wheel, at (x, z), leaving `a` 0..1 of a mark. */
  wheel(key, x, z, a) {
    const p = this.last.get(key);
    if (a < 0.02) { this.last.delete(key); return; }
    if (!p) { this.last.set(key, { x, z, a: 0, l: null }); return; }
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.14) return;
    if (d > 6 || this.n >= QUADS) { this.last.delete(key); return; }
    const w = 0.095, nx = (-dz / d) * w, nz = (dx / d) * w, now = [x + nx, z + nz, x - nx, z - nz], was = p.l || [p.x + nx, p.z + nz, p.x - nx, p.z - nz], i = this.n++;
    this.pos.set([was[0], 0.012, was[1], was[2], 0.012, was[3], now[0], 0.012, now[1], now[2], 0.012, now[3]], i * 12);
    for (let k = 0; k < 4; k++) this.col.set([0.006, 0.006, 0.007, k < 2 ? p.a : a], i * 16 + k * 4);
    this.last.set(key, { x, z, a, l: now });
    this.from = Math.min(this.from, i);
  }
  flush() {
    if (this.from >= this.n) return;
    // (only the new ones go to the graphics card)
    for (const k of ['position', 'color']) {
      const a = this.geo.attributes[k], size = a.itemSize * 4;
      a.clearUpdateRanges();
      a.addUpdateRange(this.from * size, (this.n - this.from) * size);
    }
    this.from = Infinity;
    this.geo.setDrawRange(0, this.n * 6);
    this.geo.attributes.position.needsUpdate = this.geo.attributes.color.needsUpdate = true;
  }
}
