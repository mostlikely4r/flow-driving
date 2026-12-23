// Look spike: one stretch of A12 with our own cars, wet at dusk and dry by day. Not part of the game.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { makeCar, makeLorry } from './car.js';

let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const canvas = document.getElementById('c'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(48, 2, .1, 1500);
const NOISE = `float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}`;
const skyU = { uDusk: { value: 1 }, uT: { value: 0 }, sun: { value: new THREE.Vector3() } };
const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 d;uniform float uDusk,uT;uniform vec3 sun;${NOISE}
void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec2 p=v.xz/(y+.16);float s=max(dot(v,sun),0.);
 vec3 day=mix(vec3(.62,.74,.83),vec3(.11,.27,.56),pow(y,.55))+vec3(1.,.78,.45)*pow(s,14.)*.35+vec3(1.,.9,.7)*pow(s,900.)*22.;
 float c=smoothstep(.4,.62,fbm(p*.75+uT*.004)),l=fbm(p*.75+sun.xz*.22+uT*.004); vec3 cd=mix(vec3(.95,.93,.9),vec3(.44,.5,.58),smoothstep(.35,.75,l)); day=mix(day,cd,c*.88*smoothstep(0.,.16,y));
 float q=fbm(p*vec2(.5,1.1)+3.),q2=fbm(p*vec2(1.2,2.4)); vec3 dk=mix(vec3(.30,.23,.21),vec3(.035,.05,.075),smoothstep(0.,.42,y)); dk=mix(dk,vec3(.055,.065,.085),smoothstep(.3,.7,q)*.85);
 float slit=exp(-pow((y-.045)*26.,2.))*(.35+.65*smoothstep(.35,.6,q2)); dk+=vec3(1.,.42,.16)*slit*(.2+.8*pow(s,3.));
 gl_FragColor=vec4(mix(day,dk,uDusk),1.);}` });
const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 48, 24), skyMat); scene.add(sky);
const sun = new THREE.DirectionalLight('#fff', 3), hemi = new THREE.HemisphereLight('#fff', '#333', .4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 220 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .03; scene.add(sun, sun.target, hemi);
const beam = new THREE.SpotLight('#ffedcf', 0, 90, .42, .8, 1.4); scene.add(beam, beam.target);
const pm = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(), envSky = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), skyMat), envGround = new THREE.Mesh(new THREE.CircleGeometry(99, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#111' })), envTrees = new THREE.Mesh(new THREE.CylinderGeometry(90, 90, 14, 40, 1, true), new THREE.MeshBasicMaterial({ color: '#111', side: THREE.BackSide })); envGround.position.y = -1; envTrees.position.y = 5; envScene.add(envSky, envGround, envTrees);

// ---- textures of our own ----
const tex = (w, h, f, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const grain = tex(512, 512, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); for (let i = 0; i < 26000; i++) { const v = 90 + rnd() * 90; g.fillStyle = `rgba(${v},${v},${v},.55)`; const s = 1 + rnd() * 2; g.fillRect(rnd() * w, rnd() * h, s, s); } }, false);
const grass = tex(512, 512, (g, w, h) => { g.fillStyle = '#5a6a34'; g.fillRect(0, 0, w, h); for (let i = 0; i < 30000; i++) { const x = rnd() * w, y = rnd() * h, k = rnd(); g.strokeStyle = `hsla(${62 + k * 34},${24 + rnd() * 26}%,${17 + rnd() * 27}%,.6)`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - .5) * 5, y - 4 - rnd() * 9); g.stroke(); } });
const treeTex = [0, 1, 2, 3].map((k) => tex(512, 640, (g, w, h) => {
  const pop = k === 3, hue = [84, 74, 92, 80][k]; g.lineCap = 'round';
  const limb = (x, y, a, l, t) => { const X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l; g.strokeStyle = '#2b2419'; g.lineWidth = t; g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); if (t > 5) for (let i = 0; i < 3; i++) limb(X, Y, a + (rnd() - .5) * (pop ? .7 : 1.7), l * (.62 + rnd() * .25), t * .62); }; limb(w / 2, h, -Math.PI / 2, pop ? 150 : 165, 17);
  const cl = []; for (let i = 0; i < (pop ? 44 : 34); i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()); cl.push(pop ? [w / 2 + Math.cos(a) * r * 62, 300 + Math.sin(a) * r * 262, 34 + rnd() * 24] : [w / 2 + Math.cos(a) * r * 172, 250 + Math.sin(a) * r * 172, 42 + rnd() * 42]); } cl.sort((a, b) => b[1] - a[1]);
  for (const pass of [0, 1]) for (const [x, y, r] of cl) for (let i = 0; i < 420; i++) { const a = rnd() * 6.283, q = Math.pow(rnd(), .55) * r, X = x + Math.cos(a) * q * 1.15, Y = y + Math.sin(a) * q * .8, lit = (-Math.sin(a) * q / r * .55 - Math.cos(a) * q / r * .25) * .5 + .5 + (300 - y) / 1500; if (pass && lit < .5) continue; g.fillStyle = `hsl(${hue - lit * 18 + rnd() * 12},${26 + rnd() * 16}%,${10 + lit * 32 + rnd() * 7}%)`; g.beginPath(); g.ellipse(X, Y, 1.6 + rnd() * 2.6, 1.1 + rnd() * 1.6, rnd() * 3, 0, 7); g.fill(); }
}));
// ---- road ----
const roadU = { uS: { value: 0 }, uWet: { value: 1 }, tG: { value: grain } };
const roadMat = new THREE.MeshStandardMaterial({ color: '#fff', roughness: .9 });
roadMat.onBeforeCompile = (s) => { Object.assign(s.uniforms, roadU); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwP=(modelMatrix*vec4(position,1.)).xyz;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 wP;uniform float uS,uWet;uniform sampler2D tG;${NOISE}
 float ln(float x,float c,float w){float f=fwidth(x);return smoothstep(w+f,w-f,abs(x-c));}`).replace('#include <color_fragment>', `vec2 r=vec2(wP.x,wP.z-uS);float g=texture2D(tG,r*.55).r,g2=texture2D(tG,r*vec2(.09,.012)).r;
 float lx=mod(wP.x+1.75,3.5)-1.75;float track=exp(-pow((abs(lx)-.78)*3.2,2.));vec3 a=vec3(.105,.103,.098)*(.62+.76*g)*(.55+.9*g2);a*=1.-.24*track;a*=1.-.18*exp(-lx*lx*9.);
 float seam=smoothstep(.02,.0,abs(abs(wP.x-1.)-6.9));a*=1.-.5*seam;
 float d=step(fract(r.y/12.),.25);float m=max(ln(wP.x,-1.75,.075)*d,ln(wP.x,1.75,.075)*d);m=max(m,max(ln(wP.x,-5.35,.1),ln(wP.x,5.35,.1)));m*=.72+.5*g;diffuseColor.rgb=mix(a*mix(1.,.5,uWet),vec3(.62,.62,.58),clamp(m,0.,1.));`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.86-.2*track,.42,uWet);'); };
const road = new THREE.Mesh(new THREE.PlaneGeometry(15.4, 900), roadMat); road.rotation.x = -Math.PI / 2; road.position.set(1.4, 0, -400); road.receiveShadow = true; scene.add(road);
const road2 = road.clone(); road2.position.set(-14.2, -.005, -400); scene.add(road2);
const mirror = new Reflector(new THREE.PlaneGeometry(31, 900), { textureWidth: 1024, textureHeight: 640, clipBias: .003, multisample: 0, shader: { name: 'wet', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uWet: { value: 1 }, uS: { value: 0 }, uT: { value: 0 } },
  vertexShader: 'uniform mat4 textureMatrix;varying vec4 vUv;varying vec3 wP;void main(){vUv=textureMatrix*vec4(position,1.);wP=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float uWet,uS,uT;varying vec4 vUv;varying vec3 wP;${NOISE}
 void main(){vec2 r=vec2(wP.x,wP.z-uS);float ds=distance(cameraPosition,wP);vec3 v=(cameraPosition-wP)/ds;float lx=mod(wP.x+1.75,3.5)-1.75;float track=exp(-pow((abs(lx)-.78)*3.,2.));
 float pud=smoothstep(.36,.66,fbm(r*vec2(.6,.16))+track*.17);float fr=.05+.95*pow(1.-max(v.y,0.),5.);
 vec2 uv=vUv.xy/vUv.w;vec2 n=vec2(ns(r*vec2(9.,5.))-.5,ns(r*vec2(8.,4.)+7.)-.5)+.6*vec2(ns(r*31.+uT*3.)-.5,ns(r*29.-uT*3.)-.5);
 float k=mix(1.,.28,pud);uv+=n*vec2(.008,.03)*k;vec3 c=vec3(0.);float W=0.;for(int i=-7;i<=7;i++){float f=float(i)/7.;float w=exp(-f*f*2.2);vec2 o=vec2(f*.0035*ns(r*17.+f*5.),f*.085*k);c+=min(texture2D(tDiffuse,clamp(uv+o,.001,.999)).rgb,vec3(7.))*w;W+=w;}c/=W;
 float a=uWet*clamp(fr*(.62+.5*pud)+.1*pud,0.,.92);a+=(1.-uWet)*fr*.07;gl_FragColor=vec4(c,a);}` } });
mirror.material.transparent = true; mirror.material.depthWrite = false; mirror.rotation.x = -Math.PI / 2; mirror.position.set(-6.4, .012, -400); scene.add(mirror);

// ---- land ----
const P = 120, sm = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const land = (d, z, s) => { const w = (k, p) => Math.sin(z / P * 6.2832 * k + p + s); const bank = sm(11, 30, d) * (2.6 + .9 * w(1, 1) + .4 * w(3, 2)); return -.03 - .5 * sm(.6, 3.5, d) - .75 * Math.exp(-((d - 6.2) ** 2) / 1.6) + bank * (1 - .55 * sm(45, 90, d)) + .1 * w(5, d * .4) * sm(1.5, 6, d) + .06 * w(11, d * 1.3) * sm(1, 5, d); };
const scroll = [];
for (const s of [1, -1]) { const x0 = s > 0 ? 9.1 : 21.9, g = new THREE.PlaneGeometry(1, 1, 64, 340), p = g.attributes.position, uv = g.attributes.uv, col = []; for (let i = 0; i < p.count; i++) { const u = p.getX(i) + .5, v = p.getY(i) + .5, d = u * u * 260 + u * 6, z = 60 - v * 900, x = x0 + d; const y = land(d, z, s); uv.setXY(i, x / 4.2, z / 4); p.setXYZ(i, s * x, y, z); const n = .5 + .5 * Math.sin(z / P * 6.2832 * 7 + d * .7) * Math.sin(d * .31 + z / P * 6.2832 * 3), dry = Math.exp(-((d - 1.1) ** 2) / 1.8), wet = Math.exp(-((d - 6.2) ** 2) / 2.2); const k = .72 + .3 * n; col.push(k * (1 + .5 * dry) * (1 - .55 * wet), k * (1 + .16 * dry) * (1 - .45 * wet), k * .92 * (1 - .4 * wet)); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); if (s > 0) g.index.array.reverse(); g.computeVertexNormals(); const nrm = g.attributes.normal; if (nrm.getY(500) < 0) { g.index.array.reverse(); g.computeVertexNormals(); }
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: grass, vertexColors: true, roughness: 1 })); m.receiveShadow = true; scene.add(m); scroll.push([m, P]); }
const treeMats = treeTex.map((t) => new THREE.MeshLambertMaterial({ map: t, alphaTest: .42, side: THREE.DoubleSide })); treeMats.forEach((m) => { m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;'); }; });
const treeG = new THREE.PlaneGeometry(.8, 1); treeG.translate(0, .49, 0); { const n = treeG.attributes.normal; for (let i = 0; i < 4; i++) n.setXYZ(i, 0, 1, 0); }
const TP = 480; for (let k = 0; k < 4; k++) { const list = []; for (const s of [1, -1]) for (let i = 0; i < 95; i++) { const z = rnd() * TP, clump = Math.sin(z / TP * 6.2832 * 3 + k) + .5 * Math.sin(z / TP * 6.2832 * 7 + s); if (clump < -.35 && rnd() < .8) continue; const d = 15 + rnd() ** 1.6 * 46, bush = k < 3 && rnd() < .4; const h = bush ? 2.4 + rnd() * 2.6 : k === 3 ? 15 + rnd() * 6 : 8 + rnd() * 7; list.push([s, d - (bush ? 3 : 0), z, h, rnd()]); }
  const im = new THREE.InstancedMesh(treeG, treeMats[k], list.length * 6), M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0); let n = 0; for (const [s, d, z, h, r] of list) for (const rep of [0, 1, 2]) for (const t of [0, 1]) { const zz = 60 - z - rep * TP, x = s * ((s > 0 ? 9.1 : 21.9) + d); q.setFromAxisAngle(up, r * .9 - .45 + t * 1.45); M.compose(new THREE.Vector3(x, land(d, 60 - (z % P), s) - .15, zz), q, new THREE.Vector3(h * (.85 + r * .35), h, h)); im.setMatrixAt(n, M); im.setColorAt(n++, new THREE.Color().setHSL(.2 + r * .07, .12, .72 + r * .25)); } im.castShadow = true; im.frustumCulled = false; scene.add(im); scroll.push([im, TP]); }
// ---- rails, barrier, posts, lamps, gantry ----
const steel = new THREE.MeshStandardMaterial({ color: '#9aa1a3', metalness: .75, roughness: .42 }), conc = new THREE.MeshStandardMaterial({ color: '#8f8d86', roughness: .9, map: grain });
{ const sh = new THREE.Shape([[0, 0], [.05, .02], [.08, .07], [.03, .13], [.03, .18], [.08, .24], [.05, .29], [0, .31], [-.02, .31], [0, .24], [-.03, .16], [0, .06], [-.02, 0]].map(([x, y]) => new THREE.Vector2(x, y))), rg = new THREE.ExtrudeGeometry(sh, { depth: 900, bevelEnabled: false, steps: 1 }); for (const [x, f] of [[9.45, -1], [-22.3, 1]]) { const m = new THREE.Mesh(rg, steel); m.scale.x = f; m.position.set(x, .47, -850); m.material = steel; steel.side = THREE.DoubleSide; m.castShadow = true; scene.add(m); const pg = new THREE.BoxGeometry(.06, .85, .12), im = new THREE.InstancedMesh(pg, steel, 220), M = new THREE.Matrix4(); for (let i = 0; i < 220; i++) im.setMatrixAt(i, M.makeTranslation(x - f * .06, .36, 40 - i * 4)); im.frustumCulled = false; im.castShadow = true; scene.add(im); scroll.push([im, 4]); }
  const bs = new THREE.Shape([[-.32, 0], [-.3, .09], [-.13, .32], [-.09, .88], [.09, .88], [.13, .32], [.3, .09], [.32, 0]].map(([x, y]) => new THREE.Vector2(x, y))), b = new THREE.Mesh(new THREE.ExtrudeGeometry(bs, { depth: 900, bevelEnabled: false }), conc); b.position.set(-6.4, 0, -850); b.castShadow = b.receiveShadow = true; scene.add(b); }
const gantry = new THREE.Group(); { const dk = new THREE.MeshStandardMaterial({ color: '#5d666a', roughness: .5, metalness: .5 }), bx = (w, h, d, x, y, z, m = dk) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); q.castShadow = true; gantry.add(q); }; bx(.32, 7.2, .32, 9.9, 3.4, 0); bx(.32, 7.2, .32, -6.4, 3.4, 0); for (const [y, z] of [[6.3, -.35], [6.3, .35], [7, -.35], [7, .35]]) bx(16.4, .1, .1, 1.75, y, z); for (let i = 0; i < 17; i++) { bx(.05, .7, .05, -6 + i * .97, 6.65, .35); bx(.05, .05, .7, -6 + i * .97, 6.3, 0); }
  const ft = tex(128, 128, (g) => { g.fillStyle = '#050606'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#fff3dc'; g.font = '700 82px Arial'; g.textAlign = 'center'; g.fillText('50', 64, 93); g.globalCompositeOperation = 'multiply'; g.fillStyle = '#050606'; for (let i = 0; i < 128; i += 4) { g.fillRect(i, 0, 1.4, 128); g.fillRect(0, i, 128, 1.4); } }), fm = new THREE.MeshBasicMaterial({ map: ft, color: new THREE.Color(2.2, 2.1, 1.9) }), bk = new THREE.MeshStandardMaterial({ color: '#0a0b0c', roughness: .6 }); for (const x of [-3.5, 0, 3.5]) { bx(1.75, 1.75, .3, x, 6.3, .55, bk); const f = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.45), fm); f.position.set(x, 6.3, .71); f.name = 'face'; gantry.add(f); } }
scene.add(gantry);
// ---- traffic ----
const PAINT = ['#20262b', '#8d9599', '#0e2a4a', '#6d1512', '#c9ccca', '#343a3d', '#163a34', '#b4b8b8', '#5a4632', '#11161c'], NAMES = ['hatch', 'estate', 'saloon', 'suv', 'hatch', 'estate'], cars = [];
const own = makeCar('estate', '#173a66', { metal: .55 }); own.position.set(0, 0, 0); scene.add(own);
let ci = 0; for (const [lane, off] of [[-3.5, 4], [0, 11], [3.5, 7]]) for (let i = 0; i < 9; i++) { const lorry = lane === 3.5 && i % 4 === 1, c = lorry ? makeLorry(['#d8d9d5', '#22496b'][(i >> 2) % 2]) : makeCar(NAMES[(ci * 5 + 1) % 6], PAINT[(ci * 7 + 3) % 10], { metal: ci % 3 ? .45 : .1 }); ci++; scene.add(c); cars.push({ c, x: lane, i, off, dir: 1, lorry, p: rnd() * 6 }); }
for (const [lane, off] of [[-10.7, 0], [-14.2, 13], [-17.7, 30]]) for (let i = 0; i < 5; i++) { const c = makeCar(NAMES[(ci * 5) % 6], PAINT[(ci * 3 + 1) % 10]); ci++; c.rotation.y = Math.PI; scene.add(c); cars.push({ c, x: lane, i, off, dir: -1, p: rnd() * 6 }); }
// ---- post ----
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .5, .55, .95);
const lens = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uWet: { value: 1 }, uT: { value: 0 }, asp: { value: 2 }, uSeat: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 u;uniform sampler2D tDiffuse;uniform float uWet,uT,asp,uSeat;${NOISE}
 vec3 drops(vec2 p,float n,float t){vec2 g=p*n,i=floor(g),f=fract(g)-.5;float r=h2(i+n),k=h2(i*1.7+3.+n);float life=fract(r*7.+t*(.04+.05*k));vec2 o=vec2(r-.5,k-.5)*.6;vec2 q=f-o;q.y*=.82;float R=(.05+.2*k*k)*smoothstep(0.,.05,life)*(1.-smoothstep(.75,1.,life))*step(.52,r);float d=length(q);float m=smoothstep(R,R*.72,d);return vec3(q/max(R,.001)*m,m);}
 void main(){vec2 p=vec2(u.x*asp,u.y);vec2 o=vec2(0.);float m=0.;if(uWet*uSeat>.5){vec3 a=drops(p,15.,uT),b=drops(p+4.3,34.,uT);o=a.xy*.045+b.xy*.02;m=max(a.z,b.z);}
 vec3 c=texture2D(tDiffuse,clamp(u-o,0.,1.)).rgb;c*=1.-.22*m;
 if(uWet>.5){float s=0.;for(int i=0;i<3;i++){float k=float(i);vec2 q=vec2(p.x*(46.+k*34.)+p.y*3.,p.y*(2.2+k)+uT*(7.+k*2.));float r=h2(floor(q));s+=step(.965,r)*smoothstep(.5,.0,abs(fract(q.x)-.5))*smoothstep(0.,.5,fract(q.y))*smoothstep(1.,.5,fract(q.y))*(.11-.025*k);}c+=s*vec3(.5,.55,.6)*.2;}
 vec2 v=u-.5;c*=1.-dot(v,v)*.62;c+=(h2(u*917.+fract(uT))-.5)*.006;gl_FragColor=vec4(c,1.);}` });
composer.addPass(new RenderPass(scene, cam)); composer.addPass(bloom); composer.addPass(lens); composer.addPass(new OutputPass());
const st = { wet: true, seat: false, s: 0, t: 0 };
let env; function mode() {
  const w = st.wet; skyU.uDusk.value = w ? 1 : 0; skyU.sun.value.set(w ? -.25 : -.62, w ? .03 : .5, w ? -1 : .42).normalize();
  sun.color.set(w ? '#ffb489' : '#ffe6bf'); sun.intensity = w ? 0 : 3.6; sun.castShadow = !w; sun.position.copy(skyU.sun.value).multiplyScalar(100).add(new THREE.Vector3(0, 0, -18)); sun.target.position.set(0, 0, -18);
  hemi.color.set(w ? '#5a6474' : '#a9c4e6'); hemi.groundColor.set(w ? '#14130f' : '#4b4a33'); hemi.intensity = w ? .55 : .75; beam.intensity = w ? 90 : 0;
  scene.fog = new THREE.FogExp2(w ? '#4b3f3d' : '#a9bfd0', w ? .0066 : .0024); envGround.material.color.set(w ? '#0c0d0f' : '#4a4d46'); envTrees.material.color.set(w ? '#07080a' : '#39452c'); env?.dispose(); env = pm.fromScene(envScene, 0, .1, 300); scene.environment = env.texture; scene.environmentIntensity = w ? 1.5 : .85;
  renderer.toneMappingExposure = w ? 1.5 : .82; roadU.uWet.value = mirror.material.uniforms.uWet.value = lens.uniforms.uWet.value = w ? 1 : 0; lens.uniforms.uSeat.value = st.seat ? 1 : 0; bloom.strength = w ? .42 : .1; bloom.threshold = w ? .9 : 1.4;
  treeMats.forEach((m) => m.color.set(w ? '#5d6366' : '#fff')); gantry.traverse((o) => { if (o.name === 'face') o.visible = w; }); own.visible = !st.seat;
}
function size() { const w = canvas.clientWidth, h = canvas.clientHeight, r = Math.min(devicePixelRatio || 1, 1.5); renderer.setPixelRatio(r); renderer.setSize(w, h, false); composer.setPixelRatio(r); composer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); lens.uniforms.asp.value = w / h; }
function step(dt) {
  st.t += dt; const v = st.wet ? 4.2 : 27; st.s += v * dt; const w = st.wet;
  for (const [m, p] of scroll) m.position.z = st.s % p;
  roadU.uS.value = mirror.material.uniforms.uS.value = st.s; skyU.uT.value = st.t; mirror.material.uniforms.uT.value = lens.uniforms.uT.value = st.t % 100;
  gantry.position.z = w ? -46 + (st.s % 400) : -230 + (st.s * 1 % 330);
  for (const o of cars) { const L = w ? 8.6 : 27, wob = Math.sin(st.t * .32 + o.p) * (w ? .7 : 4); let z; if (o.dir > 0) { z = -(o.off * (w ? .5 : 1.4) + 4.5 + o.i * L) + wob; if (o.x === 3.5) z -= o.i > 1 ? (w ? 9 : 6) : 0; if (o.lorry) z -= w ? 5.5 : 8; if (o.x === 3.5 && o.i > 5) z -= w ? 9 : 6; if (o.x === 0) z -= w ? 1.5 : 6; } else { const R = w ? 190 : 420; z = ((o.off * 2.3 + o.i * R / 5 + st.t * (w ? 17 : 56)) % R) - R + 14; }
    o.c.position.set(o.x + Math.sin(o.p * 9) * .22, 0, z); const br = w && Math.sin(st.t * .32 + o.p + 1.9) > .15; o.c.userData.lights(w ? (o.dir > 0 ? (br ? 9 : 3) : 0) : .0, w && o.dir < 0 ? 11 : 0, 1); for (const q of o.c.userData.wheels) q.rotation.x -= v * dt / .335; }
  own.userData.lights(w ? 3.2 : 0, 0, 1); for (const q of own.userData.wheels) q.rotation.x -= v * dt / .335;
  if (st.seat) { cam.position.set(-.35, 1.32, 1); cam.lookAt(-.1, 1.12, -30); } else { cam.position.set(-1.5 + Math.sin(st.t * .12) * .5, 2.05, 7.6); cam.lookAt(.25, .95, -8); }
  beam.position.set(0, .75, -2.4); beam.target.position.set(.4, 0, -28); sky.position.copy(cam.position);
}
let warm = 0, last = 0, paused = false, frames = 0, t0 = performance.now();
const loop = (n) => { requestAnimationFrame(loop); if (paused) return; const dt = Math.min(.05, (n - last) / 1000 || 0); last = n; step(dt); composer.render(); if (++warm < 20) { t0 = performance.now(); return; } if (++frames === 60) { const e = document.getElementById('fps'); if (e) e.textContent = Math.round(60000 / (performance.now() - t0)) + ' frames per second here'; frames = 0; t0 = performance.now(); } };
size(); mode(); new ResizeObserver(size).observe(canvas);
window.look = { beam, own, scene, set(o) { Object.assign(st, o); mode(); }, st, shot(o, t = 4) { paused = true; Object.assign(st, o, { t: 0, s: 0 }); mode(); for (let i = 0; i < 4; i++) step(t / 4); composer.render(); }, renderer };
for (const b of document.querySelectorAll('button')) b.onclick = () => { const [k, v] = b.dataset.k.split('='); st[k] = v === '1'; mode(); for (const x of document.querySelectorAll('button')) { const [a, q] = x.dataset.k.split('='); x.setAttribute('aria-pressed', st[a] === (q === '1')); } };
setTimeout(() => requestAnimationFrame(loop), 60);
