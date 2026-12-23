// Look spike: our own cars. One smooth body lofted from a few curves; windows, lamps, seams and
// plates are painted on canvases and projected onto it, so every body shares the same few hundred lines.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const curve = (pts) => (z) => { // monotone-ish cubic through [z, y] points
  let i = 0; while (i < pts.length - 2 && z > pts[i + 1][0]) i++;
  const p = (k) => pts[Math.max(0, Math.min(pts.length - 1, k))], [z1, y1] = p(i), [z2, y2] = p(i + 1);
  const t = Math.max(0, Math.min(1, (z - z1) / (z2 - z1))), d = z2 - z1;
  const m = (a, b, c) => { const s = (b[1] - a[1]) / (b[0] - a[0] || 1), r = (c[1] - b[1]) / (c[0] - b[0] || 1); return s * r <= 0 ? 0 : (2 * s * r) / (s + r); };
  const m1 = i ? m(p(i - 1), p(i), p(i + 1)) : (y2 - y1) / d, m2 = i < pts.length - 2 ? m(p(i), p(i + 1), p(i + 2)) : (y2 - y1) / d;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y1 + (t3 - 2 * t2 + t) * d * m1 + (-2 * t3 + 3 * t2) * y2 + (t3 - t2) * d * m2;
};
export const TYPES = {
  hatch: { L: 2.1, W: 0.89, a: -0.92, c: 1.78, rw: [1.05, 1.36], top: [[-2.1, .7], [-1.85, .8], [-1.1, .95], [-.95, .99], [-.1, 1.4], [.45, 1.47], [1.25, 1.43], [1.62, 1.36], [1.95, 1.03], [2.1, .96]], belt: [[-2.1, .66], [-1, .88], [1, .95], [2.1, .97]] },
  estate: { L: 2.35, W: 0.91, a: -1.05, c: 2.05, rw: [1.05, 1.36], top: [[-2.35, .68], [-2.1, .78], [-1.25, .94], [-1.08, .98], [-.2, 1.39], [.4, 1.46], [1.6, 1.43], [1.95, 1.37], [2.22, 1.04], [2.35, .96]], belt: [[-2.35, .64], [-1.1, .87], [1, .93], [2.35, .96]] },
  saloon: { L: 2.4, W: 0.91, a: -1.0, c: 1.42, rw: [1.08, 1.33], top: [[-2.4, .66], [-2.15, .76], [-1.25, .93], [-1.05, .97], [-.15, 1.37], [.35, 1.43], [.85, 1.38], [1.62, 1.07], [2.2, 1.03], [2.4, .95]], belt: [[-2.4, .62], [-1.1, .87], [1, .94], [2.4, .95]] },
  suv: { L: 2.3, W: 0.95, a: -1.0, c: 1.95, rw: [1.24, 1.56], top: [[-2.3, .88], [-2.08, .99], [-1.2, 1.12], [-1.02, 1.16], [-.2, 1.6], [.4, 1.68], [1.4, 1.65], [1.85, 1.56], [2.15, 1.2], [2.3, 1.1]], belt: [[-2.3, .82], [-1, 1.04], [1, 1.11], [2.3, 1.12]] },
};
const WR = 0.335;
function bodyGeo(T) {
  const top = curve(T.top), belt0 = curve(T.belt), L = T.L, zs = [], pos = [], idx = [], N = 88;
  for (let i = 0; i <= N; i++) { const t = i / N; zs.push(-L * Math.cos(Math.PI * t) * .55 + (t * 2 - 1) * L * .45); }
  const sect = (z) => {
    const e = Math.max(0, 1 - (L - Math.abs(z)) / .3), r = 1 - Math.sqrt(Math.max(0, 1 - e * e)); // rounded ends
    const W = T.W * (1 - .035 * (z / L) ** 2) - r * .16, tp = top(z) - r * .04, b = Math.min(belt0(z), tp - .035), g = Math.max(0, Math.min(1, (tp - b - .05) / .38)), y0 = .2 + r * .05;
    const wr = W * .9 + (T.W * .7 - W * .9) * g, P = [[W * .9, y0], [W * .975, y0 + .1], [W, .5], [W * .99, .5 + (b - .5) * .6], [W * .955, b], [wr, b + (tp - b) * .8], [wr * .84, tp - .012 * g - .004], [wr * .4, tp + .012], [0, tp + .018]];
    const out = [], seg = (a, b2, n, c0, c3) => { for (let k = 0; k < n; k++) { const t = k / n, q = [0, 1].map((d) => .5 * (2 * a[d] + (b2[d] - c0[d]) * t + (2 * c0[d] - 5 * a[d] + 4 * b2[d] - c3[d]) * t * t + (3 * a[d] - c0[d] - 3 * b2[d] + c3[d]) * t ** 3)); out.push(q); } };
    for (let i = 0; i < P.length - 1; i++) seg(P[i], P[i + 1], 6, i === 4 ? P[4] : P[Math.max(0, i - 1)], i === 3 ? P[4] : i + 2 < P.length ? P[i + 2] : [-P[7][0], P[7][1]]);
    out.push(P[P.length - 1]);
    return out.concat(out.slice(0, -1).reverse().map(([x, y]) => [-x, y]));
  };
  const S = zs.map(sect), M = S[0].length, K = 12;
  const add = (x, y, z) => pos.push(x, y, z), quad = (a, b, c, d, f) => f ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d);
  S.forEach((s, i) => s.forEach(([x, y]) => add(x, y, zs[i])));
  for (let i = 0; i < N; i++) for (let j = 0; j < M - 1; j++) quad(i * M + j, i * M + j + 1, (i + 1) * M + j, (i + 1) * M + j + 1, true);
  for (const end of [0, 1]) { // front and rear faces, bulging a little
    const s = S[end ? N : 0], z = end ? L : -L, base = pos.length / 3, H = (M + 1) / 2;
    for (let k = 0; k <= K; k++) { const u = 1 - 2 * k / K; for (let j = 0; j < H; j++) { const [x, y] = s[j]; add(x * u, y, z + (end ? 1 : -1) * (.075 * (1 - u * u) * Math.sin(Math.PI * Math.min(1, (y - .15) / .95)))); } }
    for (let k = 0; k < K; k++) for (let j = 0; j < H - 1; j++) quad(base + k * H + j, base + k * H + j + 1, base + (k + 1) * H + j, base + (k + 1) * H + j + 1, !!end);
  }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g = mergeVertices(g, 1e-4); g.computeVertexNormals();
  { const p = g.attributes.position, n = g.attributes.normal; let ok = 0; for (let i = 0; i < p.count; i++) if (p.getX(i) * n.getX(i) + (p.getY(i) - .6) * n.getY(i) + p.getZ(i) * n.getZ(i) * .3 > 0) ok++; if (ok < p.count * .9) console.warn('car surface faces inward', ok, p.count); }
  g.userData = { top, belt: belt0 };
  return g;
}
const PX = 220, SW = 5.2, SH = 1.9; // side view: 5.2 x 1.9 m; rear and front: 2.2 m wide
function paintMaps(T, geo) {
  const { top, belt } = geo.userData, w = Math.round(SW * PX), h = Math.round(SH * PX), cs = {};
  for (const k of ['col', 'emi', 'mat']) { const c = document.createElement('canvas'); c.width = w; c.height = h * 2; cs[k] = c.getContext('2d'); }
  const { col, emi, mat } = cs; emi.fillStyle = '#000'; emi.fillRect(0, 0, w, h * 2); mat.fillStyle = '#4d0000'; mat.fillRect(0, 0, w, h * 2);
  // mat: red = roughness; col alpha = "not body paint"
  const both = (f, c, rough) => { col.fillStyle = c; f(col); col.fill(); mat.fillStyle = `rgb(${Math.round(rough * 255)},0,0)`; f(mat); mat.fill(); };
  const poly = (ps) => (g) => { g.beginPath(); ps.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); };
  const box = (x, y, bw, bh, r) => (g) => { g.beginPath(); g.roundRect(x, y, bw, bh, r); };
  const sx = (z) => (z + SW / 2) * PX, sy = (y) => h - y * PX;
  // ---- side ----
  const win = (z0, z1) => { const a = [], b = []; for (let i = 0; i <= 40; i++) { const z = z0 + (z1 - z0) * i / 40, B = Math.min(belt(z), top(z) - .035), up = B + (top(z) - B) * .79, lo = B + .03; if (up - lo > .015) { a.push([sx(z), sy(up)]); b.unshift([sx(z), sy(lo)]); } } return a.concat(b); };
  both(poly(win(T.a, T.c)), '#0b0e10', .35);
  const mid = T.a + (T.c - T.a) * .53; both(poly(win(T.a + .09, mid - .04)), '#10181c', .04); both(poly(win(mid + .04, T.c - .1)), '#10181c', .04);
  both(box(sx(-T.L), sy(.31), 2 * T.L * PX, .14 * PX, 2), '#121415', .75);
  col.strokeStyle = 'rgba(0,0,0,.75)'; col.lineWidth = 2.2;
  for (const z of [T.a + .1, mid, Math.min(T.c - .15, 1.28)]) { col.beginPath(); col.moveTo(sx(z), sy(belt(z))); col.quadraticCurveTo(sx(z + .03), sy(.6), sx(z), sy(.33)); col.stroke(); }
  for (const z of [mid - .16, Math.min(T.c - .3, 1.12)]) both(box(sx(z - .09), sy(belt(z) - .1), .17 * PX, 6, 3), '#22282b', .3);
  const lampY = Math.min(belt(T.L), top(T.L)) - .05, lampW = T.top[0][1] - .05;
  const lamp = (x, y, bw, bh, c, e, r = 7) => { both(box(x, y, bw, bh, r), c, .1); const g2 = emi.createLinearGradient(x, y, x, y + bh); g2.addColorStop(0, e); g2.addColorStop(.5, e); g2.addColorStop(1, '#000'); emi.fillStyle = g2; box(x + 3, y + 3, bw - 6, bh - 6, r)(emi); emi.fill(); };
  lamp(sx(T.L - .27), sy(lampY), .5 * PX, .17 * PX, '#5c0a0a', '#7a0000'); lamp(sx(-T.L - .1), sy(lampW), .42 * PX, .13 * PX, '#c9d2d4', '#000077');
  // ---- rear (left half of the lower row) and front (right half) ----
  const hw = 1.1, RX = (x) => (x + hw) * PX, FX = (x) => (x + hw) * PX + w / 2, ry = (y) => 2 * h - y * PX;
  const [r0, r1] = T.rw; for (const [X, y0, y1, k] of [[RX, r0, r1, 0], [FX, T.top[2][1] + .07, T.rw[1] + .02, 1]]) { both(poly([[X(-.71), ry(y0)], [X(-.56), ry(y1)], [X(.56), ry(y1)], [X(.71), ry(y0)]]), '#0a0d0f', .3); both(poly([[X(-.67), ry(y0 + .02)], [X(-.54), ry(y1 - .02)], [X(.54), ry(y1 - .02)], [X(.67), ry(y0 + .02)]]), k ? '#131c20' : '#0f171b', .04); }
  col.strokeStyle = 'rgba(0,0,0,.6)'; col.lineWidth = 2.2; col.strokeRect(RX(-.63), ry(lampY + .08), 1.26 * PX, .46 * PX);
  both(box(RX(-1), ry(.4), 2 * PX, .3 * PX, 3), '#141617', .7); both(box(RX(-.36), ry(.31), .72 * PX, .05 * PX, 3), '#4a4f52', .25);
  for (const s of [-1, 1]) { const x = s < 0 ? -1 : .5; lamp(RX(x), ry(lampY), .5 * PX, .17 * PX, '#6a0c0a', '#ff0000'); both(box(RX(s < 0 ? -.68 : .52), ry(lampY - .115), .16 * PX, .045 * PX, 3), '#d8d2cc', .1); lamp(RX(s * .72 - .1), ry(.35), .2 * PX, .05 * PX, '#4a0907', '#100000', 3); }
  both(box(RX(-.54), ry(lampY - .02), 1.08 * PX, .012 * PX, 1), '#9aa3a6', .15);
  const plate = (X, y) => { both(box(X(-.26), ry(y), .52 * PX, .115 * PX, 4), '#e0ab12', .45); const c = col; c.fillStyle = '#1c3f9a'; c.fillRect(X(-.255), ry(y) + 2, 9, .115 * PX - 4); c.fillStyle = '#14140f'; c.font = `700 ${.1 * PX}px Arial`; c.textAlign = 'center'; c.fillText('FL-026-D', X(.02), ry(y) + .094 * PX); };
  both(box(FX(-.58), ry(lampW - .02), 1.16 * PX, .1 * PX, 5), '#0b0d0e', .4); both(box(FX(-.7), ry(.42), 1.4 * PX, .17 * PX, 8), '#0d0f10', .6); plate(FX, lampW - .17);
  for (const s of [-1, 1]) lamp(FX(s < 0 ? -.98 : .5), ry(lampW), .48 * PX, .13 * PX, '#dfe6e6', '#0000ff');
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c.canvas); t.anisotropy = 8; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; };
  return { col: tex(col, true), emi: tex(emi), mat: tex(mat), lampY, lampW };
}
const GLSL = `
uniform sampler2D tCol,tEmi,tMat; uniform float uTail,uHead,uWheelF,uWheelR; varying vec3 vP,vN;
vec4 cC; vec3 cE; float cR;
void project(){ vec3 n=normalize(vN),a=abs(n); vec2 uv=vec2(-1.);
 if(a.x>.62&&!(a.z>.6)) uv=vec2((vP.z+${(SW / 2).toFixed(2)})/${SW.toFixed(2)}, .5+vP.y/${SH.toFixed(2)}*.5);
 else if(n.z>.2) uv=vec2((vP.x+1.1)/${SW.toFixed(2)}, vP.y/${SH.toFixed(2)}*.5);
 else if(n.z<-.28) uv=vec2(.5+(-vP.x+1.1)/${SW.toFixed(2)}, vP.y/${SH.toFixed(2)}*.5);
 if(uv.x<0.){cC=vec4(0.);cE=vec3(0.);cR=.3;} else {cC=texture2D(tCol,uv);cE=texture2D(tEmi,uv).rgb;cR=texture2D(tMat,uv).r;} }`;
const types = {}, wheelT = {};
function typeOf(name) {
  if (types[name]) return types[name];
  const T = TYPES[name], geo = bodyGeo(T);
  return (types[name] = { T, geo, maps: paintMaps(T, geo) });
}
function wheel() {
  if (wheelT.g) return wheelT;
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.translate(128, 128); g.fillStyle = '#0c0d0e'; g.beginPath(); g.arc(0, 0, 128, 0, 7); g.fill(); g.fillStyle = '#17191a'; g.beginPath(); g.arc(0, 0, 90, 0, 7); g.fill();
  for (let i = 0; i < 5; i++) { g.save(); g.rotate(i * Math.PI * .4); const q = g.createLinearGradient(-20, 0, 20, 0); q.addColorStop(0, '#777f84'); q.addColorStop(.5, '#d5dbdd'); q.addColorStop(1, '#6c7478'); g.fillStyle = q; g.beginPath(); g.moveTo(-9, 0); g.lineTo(-19, -86); g.lineTo(19, -86); g.lineTo(9, 0); g.fill(); g.restore(); }
  g.strokeStyle = '#c4cbce'; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, 88, 0, 7); g.stroke(); g.fillStyle = '#9aa2a6'; g.beginPath(); g.arc(0, 0, 17, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const geo = new THREE.CylinderGeometry(WR, WR, .22, 40); geo.rotateZ(Math.PI / 2);
  const tyre = new THREE.MeshStandardMaterial({ color: '#0d0e0f', roughness: .85 }), rim = new THREE.MeshStandardMaterial({ map: t, roughness: .35, metalness: .5 });
  return Object.assign(wheelT, { g: geo, m: [tyre, rim, rim] });
}
const spriteT = (() => { let t; return () => { if (t) return t; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); [[0, 1], [.1, .55], [.3, .14], [.6, .03], [1, 0]].forEach(([o, a]) => r.addColorStop(o, `rgba(255,255,255,${a})`)); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return (t = new THREE.CanvasTexture(c)); }; })();
export function glow(color, size) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: spriteT(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); s.scale.setScalar(size); return s; }
function contact(w, l) { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.filter = 'blur(11px)'; g.fillStyle = '#000'; g.fillRect(25, 20, 78, 88); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: .9 })); m.position.y = .02; m.renderOrder = 2; return m; }
export function makeCar(name, color, { metal = .35 } = {}) {
  const { T, geo, maps } = typeOf(name), grp = new THREE.Group(), u = { tCol: { value: maps.col }, tEmi: { value: maps.emi }, tMat: { value: maps.mat }, uTail: { value: 0 }, uHead: { value: 0 }, uWheelF: { value: -T.L + .86 }, uWheelR: { value: T.L - .86 } };
  const m = new THREE.MeshPhysicalMaterial({ color, metalness: metal, roughness: .3, clearcoat: 1, clearcoatRoughness: .025, envMapIntensity: 1.55 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP,vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;vN=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + GLSL)
      .replace('#include <color_fragment>', `if(abs(vP.x)>.45&&(distance(vP.zy,vec2(uWheelF,${WR}))<.385||distance(vP.zy,vec2(uWheelR,${WR}))<.385)) discard; project(); diffuseColor.rgb=mix(diffuseColor.rgb,cC.rgb,cC.a); diffuseColor.rgb*=smoothstep(.1,.42,vP.y)*.55+.45;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,cR,cC.a);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metalness*(1.-cC.a);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vec3(1.,.035,.012)*cE.r*uTail+vec3(1.,.9,.72)*cE.b*uHead;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat*=mix(1.,step(cR,.32),cC.a);');
  };
  m.customProgramCacheKey = () => 'flowcar';
  const body = new THREE.Mesh(geo, m); body.castShadow = true; grp.add(body);
  const well = new THREE.Mesh(new THREE.BoxGeometry(T.W * 1.62, .5, T.L * 1.86), new THREE.MeshBasicMaterial({ color: '#020303' })); well.position.y = .47; grp.add(well);
  const w = wheel(); grp.userData.wheels = [];
  for (const z of [u.uWheelF.value, u.uWheelR.value]) for (const s of [-1, 1]) { const q = new THREE.Mesh(w.g, w.m); q.position.set(s * (T.W - .13), WR, z); q.castShadow = true; grp.add(q); grp.userData.wheels.push(q); }
  for (const s of [-1, 1]) { const mr = new THREE.Mesh(new THREE.SphereGeometry(.1, 14, 10), m.clone()); mr.material.onBeforeCompile = () => {}; mr.material.customProgramCacheKey = () => 'mirror'; mr.scale.set(1.15, .72, .6); mr.position.set(s * (T.W + .07), T.belt[1][1] + .1, T.a + .3); grp.add(mr); }
  const pc = document.createElement('canvas'); pc.width = 256; pc.height = 56; { const g = pc.getContext('2d'), L = () => 'BDFGHJKLNPRSTVXZ'[Math.floor(Math.random() * 16)], D = () => Math.floor(Math.random() * 10); g.fillStyle = '#e0ab12'; g.beginPath(); g.roundRect(0, 0, 256, 56, 7); g.fill(); g.fillStyle = '#1c3f9a'; g.fillRect(3, 3, 22, 50); g.fillStyle = '#14140f'; g.font = '700 45px Arial'; g.textAlign = 'center'; g.fillText([L() + L(), '' + D() + D() + D(), L()].join('-'), 140, 44); }
  const pt = new THREE.CanvasTexture(pc); pt.colorSpace = THREE.SRGBColorSpace; pt.anisotropy = 8; const pl = new THREE.Mesh(new THREE.PlaneGeometry(.52, .115), new THREE.MeshStandardMaterial({ map: pt, roughness: .5 })); pl.position.set(0, maps.lampY - .23, T.L + .083); grp.add(pl);
  grp.add(contact(T.W * 2.5, T.L * 2.3));
  const gl = []; for (const s of [-1, 1]) { const a = glow('#ff1c08', 1); a.position.set(s * .74, maps.lampY - .08, T.L + .12); const b = glow('#fff0d2', 1); b.position.set(s * .72, maps.lampW - .06, -T.L - .14); grp.add(a, b); gl.push(a, b); }
  grp.userData.lights = (tail, head, spread = 1) => { u.uTail.value = tail; u.uHead.value = head; gl.forEach((q, i) => { const v = i % 2 ? head : tail; q.visible = v > .05; q.scale.setScalar((i % 2 ? 1.7 : .85) * spread); q.material.opacity = Math.min(1, v * (i % 2 ? .12 : .16)); }); };
  return grp;
}
export function makeLorry(color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 768; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 512, 768);
  g.fillStyle = 'rgba(0,0,0,.12)'; for (let i = 0; i < 90; i++) g.fillRect(Math.random() * 512, Math.random() * 768, 1.5, 60 + Math.random() * 160);
  g.strokeStyle = 'rgba(0,0,0,.65)'; g.lineWidth = 4; g.strokeRect(8, 8, 496, 742); g.beginPath(); g.moveTo(256, 8); g.lineTo(256, 750); g.stroke();
  for (const x of [150, 212, 300, 362]) { g.fillStyle = '#7d8588'; g.fillRect(x, 14, 7, 730); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(x + 7, 14, 3, 730); g.fillStyle = '#50585b'; g.fillRect(x - 5, 520, 17, 26); } for (let y = 70; y < 740; y += 150) for (const x of [10, 484]) { g.fillStyle = '#6a7275'; g.fillRect(x, y, 18, 30); }
  g.fillStyle = '#c9261a'; for (let i = 0; i < 9; i++) g.fillRect(i * 58, 736, 36, 12);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const side = new THREE.MeshPhysicalMaterial({ color, roughness: .5, clearcoat: .4 }), rear = new THREE.MeshPhysicalMaterial({ map: t, roughness: .45, clearcoat: .4, clearcoatRoughness: .2 }), dark = new THREE.MeshStandardMaterial({ color: '#0b0c0d', roughness: .8 }), grp = new THREE.Group();
  const bx = (w, h, d, x, y, z, m) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); q.castShadow = true; grp.add(q); return q; };
  bx(2.5, 2.85, 12, 0, 2.52, 0, [side, side, side, dark, rear, side]); bx(2.3, .25, 12, 0, .98, 0, dark); bx(2.45, .13, .1, 0, .52, 5.9, side); bx(2.4, 2.7, 2, 0, 2, -7.6, side); bx(.3, .5, .06, -.95, .72, 5.8, dark); bx(.3, .5, .06, .95, .72, 5.8, dark);
  grp.add(contact(3.6, 15.5));
  const wg = new THREE.CylinderGeometry(.5, .5, .55, 28); wg.rotateZ(Math.PI / 2); grp.userData.wheels = []; for (const z of [4.4, 3.1, 1.8, -7.4]) for (const s of [-1, 1]) { const q = new THREE.Mesh(wg, dark); q.position.set(s * .95, .5, z); grp.add(q); }
  const pl = document.createElement('canvas'); pl.width = 256; pl.height = 56; const p = pl.getContext('2d'); p.fillStyle = '#e0ab12'; p.fillRect(0, 0, 256, 56); p.fillStyle = '#111'; p.font = '700 46px Arial'; p.textAlign = 'center'; p.fillText('OK-19-FL', 128, 45); const pt = new THREE.CanvasTexture(pl); pt.colorSpace = THREE.SRGBColorSpace; const pm = new THREE.Mesh(new THREE.PlaneGeometry(.52, .115), new THREE.MeshStandardMaterial({ map: pt })); pm.position.set(0, .74, 6.03); grp.add(pm);
  const lm = new THREE.MeshStandardMaterial({ color: '#5a0a08', emissive: '#ff0a03', roughness: .2 }), gl = []; for (const s of [-1, 1]) { bx(.44, .15, .06, s * .95, .8, 6, lm); const q = glow('#ff1c08', 1); q.position.set(s * .95, .8, 6.12); grp.add(q); gl.push(q); for (const y of [3.88]) bx(.12, .05, .04, s * 1.1, y, 6.01, lm); }
  grp.userData.lights = (tail, head, sp = 1) => { lm.emissiveIntensity = tail; gl.forEach((q) => { q.visible = tail > .05; q.scale.setScalar(.85 * sp); q.material.opacity = Math.min(1, tail * .16); }); };
  return grp;
}
