// F-67: the clouded sky, ported from the look test (spikes/look/main.js) and driven
// by Environment. One dome follows the player; its horizon is the mode's fog
// colour, so the land still fades into the sky without a line. The clouds drift
// slowly with game time from a seeded offset (no Math.random). The same shader,
// frozen, is drawn into the reflections (see Environment.envFor).
import * as THREE from 'three';

const NOISE = `float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}`;

const FRAG = `varying vec3 vD;
uniform vec3 uHor, uZen, uSun, uSunC, uLit, uDark, uSlitC;
uniform float uDisc, uGlow, uCover, uCloudA, uSoft, uSlit, uLayer, uT;
uniform vec2 uSeed;
${NOISE}
void main() {
  vec3 v = normalize(vD); float y = max(v.y, 0.);
  float s = max(dot(v, uSun), 0.);
  // the clear sky: the fog colour at the horizon, the mode's zenith overhead
  vec3 c = mix(uHor, uZen, pow(smoothstep(0., 1., y), .55));
  c += uSunC * (pow(s, 14.) * .35 + pow(s, 4.) * .12) * uGlow;
  c += uSunC * pow(s, 900.) * 22. * uDisc;
  // the clouds, seen from below: a flat layer, so they crowd towards the horizon
  vec2 p = v.xz / (y + .16) + uSeed;
  vec2 drift = vec2(uT * .004, uT * .0015);
  float n = fbm(p * .75 + drift);
  float cov = smoothstep(1. - uCover - uSoft, 1. - uCover + uSoft, n);
  float l = fbm(p * .75 + uSun.xz * .22 + drift);
  vec3 cc = mix(uLit, uDark, smoothstep(.35, .75, l));
  cc += uSunC * pow(s, 5.) * .5 * uGlow * (1. - smoothstep(.3, .7, l)); // lit edges towards the sun
  c = mix(c, cc, cov * uCloudA * smoothstep(0., .16, y));
  // rain at dusk: dark layered cloud, with a thin warm slit low over the horizon
  if (uLayer > 0.) {
    float q = fbm(p * vec2(.5, 1.1) + 3. + drift), q2 = fbm(p * vec2(1.2, 2.4) + drift * 2.);
    vec3 dk = mix(uHor, uDark, smoothstep(0., .42, y));
    dk = mix(dk, uLit, smoothstep(.3, .7, q) * .55);
    float slit = exp(-pow((y - .045) * 26., 2.)) * (.35 + .65 * smoothstep(.35, .6, q2));
    dk += uSlitC * slit * (.25 + .75 * pow(s, 3.)) * uSlit;
    c = mix(c, dk, uLayer);
  }
  // exactly the fog colour at and below the horizon
  c = mix(uHor, c, smoothstep(0., .035, v.y));
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// (F-68: at the far plane whatever the camera's far distance is: the mirrors draw to 650 m
// and cut the 4,200 m dome off, which left their sky black)
const VERT = 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }';

/**
 * The look of each sky, in sRGB hex as everywhere in environment.js. `hor` is
 * always the mode's fog colour and is not in here.
 */
const SKIES = {
  day: { zen: 0x5d8fc6, sunC: 0xfff0dc, disc: 1, glow: 1, cover: 0.42, cloudA: 0.88, soft: 0.11, lit: 0xf4f2ee, dark: 0x9ea9b8, layer: 0 },
  dusk: { zen: 0x2a3550, sunC: 0xff9a55, disc: 0.5, glow: 1.6, cover: 0.36, cloudA: 0.85, soft: 0.12, lit: 0xd99a86, dark: 0x4a4656, layer: 0 },
};
const PROMISED = {
  day: { zen: 0x4b8fd8, cover: 0.26, lit: 0xfbfbf8, dark: 0xb6c4d4 },
  dusk: { zen: 0x2c3e64, cover: 0.28 },
};
const WET = {
  // a grey sky with soft cloud layers; no sun disc
  day: { zen: 0xb8bec4, disc: 0, glow: 0.15, cover: 0.6, cloudA: 0.55, soft: 0.3, lit: 0xc4c9ce, dark: 0x7c838a, layer: 0 },
  // dark layered cloud with the thin warm slit at the horizon (the wet look-test picture)
  dusk: { zen: 0x23272f, disc: 0, glow: 0.6, cover: 0.5, cloudA: 0.4, soft: 0.25, lit: 0x3b3f48, dark: 0x1a1d24, layer: 1, slit: 0xff8a40 },
};

/** The sky's table for a mode and world, or null where the old sky stays (grey, night). */
export function skyTable(mode, world, rain) {
  if (mode === 'night' || (mode === 'grey' && !rain)) return null;
  const base = mode === 'grey' ? 'day' : mode; // grey in the rain is the rainy day
  let t = { ...SKIES[base] };
  if (world === 'promised') t = { ...t, ...PROMISED[base] };
  if (rain) t = { ...t, ...WET[base] };
  return t;
}

function makeUniforms() {
  return {
    uHor: { value: new THREE.Color() },
    uZen: { value: new THREE.Color() },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uSunC: { value: new THREE.Color() },
    uLit: { value: new THREE.Color() },
    uDark: { value: new THREE.Color() },
    uSlitC: { value: new THREE.Color() },
    uDisc: { value: 1 },
    uGlow: { value: 1 },
    uCover: { value: 0.4 },
    uCloudA: { value: 0.8 },
    uSoft: { value: 0.1 },
    uSlit: { value: 0 },
    uLayer: { value: 0 },
    uT: { value: 0 },
    uSeed: { value: new THREE.Vector2() },
  };
}

function setUniforms(u, t, fog, sunDir) {
  u.uHor.value.set(fog);
  u.uZen.value.set(t.zen);
  u.uSun.value.copy(sunDir).normalize();
  u.uSunC.value.set(t.sunC);
  u.uLit.value.set(t.lit);
  u.uDark.value.set(t.dark);
  u.uSlitC.value.set(t.slit ?? 0x000000);
  u.uDisc.value = t.disc;
  u.uGlow.value = t.glow;
  u.uCover.value = t.cover;
  u.uCloudA.value = t.cloudA;
  u.uSoft.value = t.soft;
  u.uSlit.value = t.slit ? 1 : 0;
  u.uLayer.value = t.layer;
}

function domeMaterial(u) {
  return new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u, vertexShader: VERT, fragmentShader: FRAG });
}

export class SkyDome {
  constructor(seed = 1) {
    this.u = makeUniforms();
    // a seeded place in the cloud field, so a seed always has the same sky
    const a = (((seed * 2654435761) >>> 0) % 10000) / 10000;
    this.u.uSeed.value.set(a * 97.3, (1 - a) * 61.7);
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(4200, 48, 24), domeMaterial(this.u));
    this.mesh.renderOrder = -10;
    this.mesh.frustumCulled = false;
    this.table = null;
  }

  /** Show the sky for a mode (null: hidden, the old sky stays). */
  set(table, fog, sunDir) {
    this.table = table;
    this.mesh.visible = !!table;
    if (table) setUniforms(this.u, table, fog, sunDir);
  }

  /** Clouds drift with game time. */
  tick(time) {
    this.u.uT.value = time;
  }

  /** A frozen copy for the reflections, at the start of the drift. */
  envMesh(table, fog, sunDir, radius = 100) {
    const u = makeUniforms();
    u.uSeed.value.copy(this.u.uSeed.value);
    setUniforms(u, table, fog, sunDir);
    return new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), domeMaterial(u));
  }
}
