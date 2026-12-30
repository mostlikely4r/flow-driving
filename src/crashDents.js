// F-70: bent metal on the game's own smooth car bodies.
//
// The outline that gave way in crashBody.js (`crush`, `scuff`, per 10 cm of front, back and flanks) moves
// the points of the nearest body. The paint shader keeps looking at where a point was, so windows,
// lamps and plates bend along with the metal they are painted on.
import * as THREE from 'three';
import { fitType, bodyType } from './carBody.js';

const BODY = 0, WHEEL = 1, DARK = 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const tri = (x) => 1 - 4 * Math.abs(x - Math.floor(x) - 0.5); // -1..1 with sharp creases
/** What you see of a dent: nothing under 2 cm (the bumper springs back), and past 35 cm it hardly grows. */
const seen = (d) => { d = Math.max(0, d - 0.018); return d < 0.34 ? d : 0.34 + (d - 0.34) * 0.35; };

const refined = new Map(); // (per shape: every car that crashes gets a copy)
/** Split every body triangle in four, so there are points enough to fold. */
export function refine(g) {
  if (!refined.has(g)) refined.set(g, split(g));
  return refined.get(g).clone();
}
function split(g) {
  const P = g.attributes.position.array, N = g.attributes.normal.array, part = g.attributes.aPart.array, U = g.attributes.aWUV.array, W = g.attributes.aWheel.array, ix = g.index.array;
  const pos = Array.from(P), nrm = Array.from(N), prt = Array.from(part), wuv = Array.from(U), whl = Array.from(W), idx = [], mid = new Map();
  const half = (a, b) => {
    const key = a < b ? a * 1e6 + b : b * 1e6 + a;
    if (mid.has(key)) return mid.get(key);
    const i = prt.length, n = [0, 1, 2].map((k) => nrm[a * 3 + k] + nrm[b * 3 + k]), l = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) { pos.push((pos[a * 3 + k] + pos[b * 3 + k]) / 2); nrm.push(n[k] / l); }
    prt.push(BODY); wuv.push(2, 2); whl.push(0, 0, 0, 0);
    mid.set(key, i);
    return i;
  };
  for (let t = 0; t < ix.length; t += 3) {
    const [a, b, c] = [ix[t], ix[t + 1], ix[t + 2]];
    if (part[a] !== BODY) { idx.push(a, b, c); continue; }
    const d = half(a, b), e = half(b, c), f = half(c, a);
    idx.push(a, d, f, d, b, e, f, e, c, d, e, f);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  out.setAttribute('aPart', new THREE.Float32BufferAttribute(prt, 1));
  out.setAttribute('aWUV', new THREE.Float32BufferAttribute(wuv, 2));
  // (F-88: which points are a wheel. Left out, the card reads 0,0,0,1: the whole car swivels as one front wheel)
  out.setAttribute('aWheel', new THREE.Float32BufferAttribute(whl, 4));
  out.setIndex(idx);
  return out;
}

const GLSL = `
uniform vec4 uOut, uCrack; uniform vec2 uHitF, uBare;
varying vec2 vHurt;
float hh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float hn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}
// laminated windscreen: a star of cracks from where it was struck, with a few rings
float star(vec2 q){float r=length(q)+.001,a=atan(q.y,q.x);
 float s=a*2.7+hn(vec2(a*3.,r*5.))*1.1,l=abs(fract(s)-.5),w=.012+.004/r;
 float c=smoothstep(w,.0,abs(l-.5+.0)*1.)+0.;
 float g=abs(fract(r*7.+hn(vec2(a*2.2,1.))*1.7)-.5);
 c=max(c,smoothstep(.06,.0,g)*step(.35,hn(vec2(a*4.,floor(r*7.)*3.)))*smoothstep(.75,.1,r));
 return max(c*smoothstep(1.1,.35,r),smoothstep(.1,.0,r)*.8);}
// the other windows are hardened glass: a white web of crumbs
float web(vec2 q){q*=46.;vec2 i=floor(q),f=fract(q);float a=9.,b=9.;
 for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){vec2 o=vec2(x,y),p=o+vec2(hh(i+o),hh(i+o+7.3))-f;float d=dot(p,p);if(d<a){b=a;a=d;}else b=min(b,d);}
 return .45+.55*smoothstep(.12,.0,sqrt(b)-sqrt(a));}
`;
const HURT = `
if (vPart < .5) {
  vec3 n0 = normalize(vN); bool front = n0.z < -uCut.x, back = n0.z > uCut.y;
  float glass = cM.b;
  if (glass > .5) {
    float k = front ? uCrack.x : back ? uCrack.y : vSide > 0. ? uCrack.z : uCrack.w;
    if (k > .01) {
      float c = front ? star(vP.xy * vec2(-1., 1.) - uHitF) : web(back ? vP.xy : vP.zy);
      cC.rgb = mix(cC.rgb, vec3(.5, .54, .54), c * k); cR = mix(cR, .75, c * k);
    }
  }
  // rubbed and creased paint
  float streak = hn(vec2(vP.z * 2.6 + vP.x * 3., vP.y * 64.)), blot = hn(vP.zy * 9. + vP.x * 7.);
  float rub = smoothstep(.0, 1., vHurt.y) * smoothstep(.42, .7, streak * .75 + blot * .35) * (1. - glass) * smoothstep(.98, .8, vP.y);
  cC = mix(cC, vec4(mix(vec3(.03), vec3(.42, .42, .4), step(.55, blot)), 1.), rub * .85); cR = mix(cR, .7, rub);
  float crease = smoothstep(.05, .3, vHurt.x) * smoothstep(.62, .78, hn(vP.xz * 11. + vP.y * 5.)) * (1. - glass);
  cC = mix(cC, vec4(.09, .09, .092, 1.), crease * .7); cR = mix(cR, .8, crease);
  // where the bumper came off: the dark behind it, and the beam that took the blow
  float bare = front ? uBare.x : back ? uBare.y : 0.;
  if (bare > .5 && vP.y < .56 + .05 * hn(vec2(vP.x * 9., 3.))) {
    float beam = step(.36, vP.y) * step(vP.y, .47);
    cC = vec4(mix(vec3(.012), vec3(.12, .123, .126) * (.6 + .6 * blot), beam), 1.); cR = mix(.9, .5, beam); cLamp = vec4(0.);
  }
  float dead = vP.z < 0. ? (vSide > 0. ? uOut.x : uOut.y) : (vSide > 0. ? uOut.z : uOut.w);
  cC.rgb = mix(cC.rgb, vec3(.05, .052, .055) + .25 * step(.72, blot), dead * cLens * .9);
  cLamp *= 1. - dead;
}
`;

/** Make a solo car visual (vehicles.js) bendable. `variant`: its body, today's or a far one (F-48). */
export class Bent {
  constructor(vis, body, variant) {
    this.body = body;
    this.vis = vis;
    this.T = fitType(variant);
    this.type = bodyType(variant);
    this.mesh = vis.front.children[0];
    const g = (this.geo = refine(this.mesh.geometry));
    this.n = g.attributes.position.count;
    this.off = new Float32Array(this.n * 3);
    this.nrm = Float32Array.from(g.attributes.normal.array);
    this.hurt = new Float32Array(this.n * 2);
    for (const [name, arr, k] of [['aOff', this.off, 3], ['aNew', this.nrm, 3], ['aHurt', this.hurt, 2]]) g.setAttribute(name, new THREE.BufferAttribute(arr, k).setUsage(THREE.DynamicDrawUsage));
    this.mesh.geometry = g;
    this.mesh.frustumCulled = false;
    this.flat = this.normals(false);
    this.out = new THREE.Vector4(0, 0, 0, 0); // (its own default ends in a 1: a broken lamp on a whole car)
    this.crack = new THREE.Vector4(0, 0, 0, 0);
    this.bare = new THREE.Vector2();
    this.hitF = new THREE.Vector2(0, 1.12);
    this.was = 0;
    this.patch(vis.frontMat);
    this.mesh.customDepthMaterial = depth();
    // your own bonnet, for the seat: from inside the rest of the body is left out
    const top = -this.T.a - 0.02, P = g.attributes.position.array, N = g.attributes.normal.array, part = g.attributes.aPart.array, ix = g.index.array, pick = [];
    for (let t = 0; t < ix.length; t += 3) {
      const v = [ix[t], ix[t + 1], ix[t + 2]];
      if (part[v[0]] === BODY && v.every((i) => P[i * 3 + 2] > top && P[i * 3 + 1] > 0.55) && v.some((i) => N[i * 3 + 1] > 0.2)) pick.push(...v);
    }
    const bg = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(g.attributes)) bg.setAttribute(k, a);
    bg.setIndex(pick);
    this.bonnet = new THREE.Mesh(bg, vis.frontMat);
    this.bonnet.frustumCulled = false;
    vis.front.add(this.bonnet);
  }

  patch(m) {
    const before = m.onBeforeCompile, u = { uOut: { value: this.out }, uCrack: { value: this.crack }, uHitF: { value: this.hitF }, uBare: { value: this.bare } };
    m.side = THREE.DoubleSide;
    m.onBeforeCompile = (s) => {
      before(s);
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aOff, aNew; attribute vec2 aHurt; varying vec2 vHurt;')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = aNew;')
        .replace('vPart = aPart;', 'transformed += aOff; vHurt = aHurt; vPart = aPart;');
      s.fragmentShader = s.fragmentShader
        .replace('void project() {', `${GLSL}\nvoid project() {`)
        .replace('diffuseColor.rgb = mix(diffuseColor.rgb, cC.rgb, cC.a);', `${HURT}\ndiffuseColor.rgb = mix(diffuseColor.rgb, cC.rgb, cC.a);`);
    };
    m.customProgramCacheKey = () => 'flowcar-bent';
  }

  /** Area-weighted normals of the body as it is, or as it was. */
  normals(bent) {
    const P = this.geo.attributes.position.array, O = this.off, ix = this.geo.index.array, out = new Float32Array(this.n * 3);
    const q = (i, k) => P[i * 3 + k] + (bent ? O[i * 3 + k] : 0);
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t], b = ix[t + 1], c = ix[t + 2];
      const ux = q(b, 0) - q(a, 0), uy = q(b, 1) - q(a, 1), uz = q(b, 2) - q(a, 2), vx = q(c, 0) - q(a, 0), vy = q(c, 1) - q(a, 1), vz = q(c, 2) - q(a, 2);
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const i of [a, b, c]) { out[i * 3] += nx; out[i * 3 + 1] += ny; out[i * 3 + 2] += nz; }
    }
    for (let i = 0; i < this.n; i++) { const l = Math.hypot(out[i * 3], out[i * 3 + 1], out[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) out[i * 3 + k] /= l; }
    return out;
  }

  /** Bend to the body's present outline. Cheap when nothing changed. */
  update() {
    const B = this.body;
    let rub = 0;
    for (const f of ['F', 'B', 'L', 'R']) for (const v of B.scuff[f]) rub += Math.min(v, 1.5);
    const now = B.bent + Math.round(rub * 8) * 1e6;
    if (now === this.was) return false;
    this.was = now;
    const { hl, hw } = B, T = this.T;
    // read a face's samples in between
    const read = (arr, u) => { const x = clamp(u / 0.1, 0, arr.length - 1.001), i = Math.floor(x); return arr[i] + (arr[i + 1] - arr[i]) * (x - i); };
    const F = (x) => seen(read(B.crush.F, x + hw)), R = (x) => seen(read(B.crush.B, x + hw));
    const side = (x, z) => seen(read(x > 0 ? B.crush.L : B.crush.R, z + hl));
    const cowl = -T.a, zoneF = hl - cowl, zoneB = 0.95;
    const P = this.geo.attributes.position.array, N = this.geo.attributes.normal.array, part = this.geo.attributes.aPart.array;
    const at = (x, y, z, ny, k, o) => {
      let dx = 0, dy = 0, dz = 0, deep = 0;
      const sF = hl - z, sB = hl + z, belt = T.beltF(-z), up = sm(0.62, 0.8, y), glass = sm(belt - 0.02, belt + 0.12, y);
      if (sF < zoneF) {
        const d = F(x), q = clamp(sF / zoneF, 0, 1), g = (1 - q) ** 1.15, fold = sm(0.05, 0.18, d);
        dz -= d * g;
        // the bonnet: one sharp ridge across, smaller folds in front of and behind it
        const ridge = q < 0.42 ? q / 0.42 : (1 - q) / 0.58;
        dy += up * d * fold * (0.78 * ridge * (0.75 + 0.25 * Math.cos((x / hw) * 1.5)) + 0.1 * tri(q * 4.3 + x * 0.55) * (1 - q));
        // the wings and the nose buckle outwards and down
        const w = sm(0.72, 0.95, Math.abs(x) / hw) * (1 - up * 0.7);
        dx += Math.sign(x) * w * d * fold * (0.16 * tri(q * 2.7 + y * 0.8) + 0.05);
        dz += (1 - q) ** 4 * d * fold * 0.16 * tri(x * 1.7 + y * 2.1);
        dy -= (1 - up) * (1 - q) ** 2 * d * 0.12;
        deep = Math.max(deep, d * (0.35 + 0.65 * g));
      }
      if (sB < zoneB) {
        const d = R(x), q = clamp(sB / zoneB, 0, 1), g = (1 - q) ** 1.1 * (1 - 0.72 * glass), fold = sm(0.05, 0.18, d);
        dz += d * g;
        dz -= (1 - q) ** 3 * d * fold * 0.2 * tri(y * 2.3 + x * 0.9) * (1 - glass);
        dy += up * (1 - glass) * d * fold * 0.3 * (q < 0.4 ? q / 0.4 : (1 - q) / 0.6);
        dx += Math.sign(x) * sm(0.7, 0.95, Math.abs(x) / hw) * (1 - glass) * d * fold * 0.14 * tri(q * 2.4 + y);
        deep = Math.max(deep, d * g);
      }
      const wide = sm(0.5, 0.95, Math.abs(x) / hw);
      if (wide > 0) {
        const cabin = sm(cowl + 0.25, cowl - 0.1, z) * sm(-hl + 0.7, -hl + 1.0, z);
        const d = Math.min(side(x, clamp(z, -hl, hl)), 0.36 - 0.18 * cabin);
        const h = sm(0.1, 0.35, y) * (1 - 0.88 * sm(belt - 0.14, belt + 0.1, y));
        dx -= Math.sign(x) * d * wide * h * (1 + 0.3 * tri(z * 1.9 + y * 0.9) * sm(0.04, 0.14, d) + 0.18 * tri(y * 3.1 + 0.2));
        deep = Math.max(deep, d * h * wide);
      }
      o[0] = dx; o[1] = dy; o[2] = dz; o[3] = deep;
    };
    const o = [0, 0, 0, 0], mF = seen(B.maxCrush('F')), mB = seen(B.maxCrush('B')), mL = Math.min(0.2, seen(B.maxCrush('L'))), mR = Math.min(0.2, seen(B.maxCrush('R')));
    for (let i = 0; i < this.n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], k = part[i], j = i * 3;
      if (k === WHEEL) {
        // a wheel moves as a whole, and points where the bent wing pushes it
        const wx = Math.sign(x) * (hw - (T.far ? T.far.inset : 0.13)), wz = z > 0 ? -T.wf : -T.wb;
        at(Math.sign(x) * hw * 0.9, 0.5, wz, 0, k, o);
        const toe = clamp((o[2] * (z > 0 ? -1 : 1) * 0.9 + Math.abs(o[0]) * 1.4) * Math.sign(x), -0.45, 0.45) * (z > 0 ? 1 : 0.4), c = Math.cos(toe), s = Math.sin(toe), rx = x - wx, rz = z - wz;
        this.off[j] = clamp(o[0], -0.14, 0.14) + rx * c + rz * s - rx;
        this.off[j + 1] = 0;
        this.off[j + 2] = clamp(o[2], -0.12, 0.12) - rx * s + rz * c - rz;
        continue;
      }
      if (k === DARK) {
        // the black inside keeps behind the skin
        this.off[j] = x > 0 ? -mL : mR;
        this.off[j + 1] = 0;
        this.off[j + 2] = z > 0 ? -(mF ? mF * 1.25 + 0.05 : 0) : mB ? mB * 1.25 + 0.05 : 0;
        continue;
      }
      at(x, y, z, N[j + 1], k, o);
      this.off[j] = o[0]; this.off[j + 1] = o[1]; this.off[j + 2] = o[2];
      this.hurt[i * 2] = o[3];
      let s = 0;
      if (hl - z < 0.25) s = Math.max(s, read(B.scuff.F, x + hw) * (1 - (hl - z) / 0.25));
      if (hl + z < 0.25) s = Math.max(s, read(B.scuff.B, x + hw) * (1 - (hl + z) / 0.25));
      const wide = sm(0.8, 0.97, Math.abs(x) / hw);
      if (wide) s = Math.max(s, read(x > 0 ? B.scuff.L : B.scuff.R, clamp(z, -hl, hl) + hl) * wide * sm(0.2, 0.35, y));
      this.hurt[i * 2 + 1] = Math.min(1, s * 0.6);
    }
    // the smooth normal, turned as much as the metal under it turned
    const now2 = this.normals(true), n = this.nrm, f = this.flat;
    for (let i = 0; i < this.n; i++) {
      const j = i * 3;
      if (part[i] !== BODY) continue;
      const a = N[j] + now2[j] - f[j], b = N[j + 1] + now2[j + 1] - f[j + 1], c = N[j + 2] + now2[j + 2] - f[j + 2], l = Math.hypot(a, b, c) || 1;
      n[j] = a / l; n[j + 1] = b / l; n[j + 2] = c / l;
    }
    for (const k of ['aOff', 'aNew', 'aHurt']) this.geo.attributes[k].needsUpdate = true;
    // what breaks: a lamp when its corner went in, a window when the metal round it did
    const at2 = (fn, s) => Math.max(fn(s * hw * 0.72), fn(s * hw * 0.5));
    const corner = (s, z) => side(s, z) * 0.8;
    this.out.set(...[[F, 1, 1], [F, -1, 1], [R, 1, -1], [R, -1, -1]].map(([fn, s, e]) => (Math.max(at2(fn, s), corner(s, e * (hl - 0.12))) > 0.09 ? 1 : 0)));
    let door = [0, 0];
    for (let z = -1.2; z < cowl; z += 0.2) door = [Math.max(door[0], side(1, z)), Math.max(door[1], side(-1, z))];
    this.crack.set(mF > 0.24 ? 1 : 0, mB > 0.2 ? 1 : 0, door[0] > 0.1 ? 1 : 0, door[1] > 0.1 ? 1 : 0);
    // (the star sits where the blow came from)
    let at0 = 0, sum = 0;
    for (let x = -0.8; x <= 0.8; x += 0.1) { at0 += x * F(x); sum += F(x); }
    if (sum > 0) this.hitF.x = clamp((at0 / sum) * 0.9 - 0.18, -0.5, 0.5);
    this.bare.set(mF > 0.19 ? 1 : 0, mB > 0.19 ? 1 : 0);
    this.front = mF; this.back = mB;
    return true;
  }
  /** Is the lamp at this place (own frame) dead? */
  dead(p) {
    return (p.z > 0 ? (p.x > 0 ? this.out.x : this.out.y) : p.x > 0 ? this.out.z : this.out.w) > 0;
  }
}

function depth() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aOff;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += aOff;');
  };
  return m;
}
