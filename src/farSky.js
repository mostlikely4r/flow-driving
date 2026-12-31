// F-48 far skies: the sky over the far land (and over the promised world at home), one shader with a
// table per hour and weather, like SKIES in skyDome.js. The dome overhead, the mirrors and the
// reflections (`envMesh`, frozen: no beams, bow or stars) all draw from it.
//
// Where things stand follows from `FAR_SUN`: degrees beside the far land's motorway, so the low sun
// is ahead as you come out of the hill. What comes and goes (the bow, a shooting star) follows from
// the seed and the game's time (`bowAt`, `starAt`), never from Math.random.
import * as THREE from 'three';
import { hash01, mulberry32, smooth01 } from './util.js';

const RAD = Math.PI / 180;

/**
 * [degrees beside the road (left is +), degrees up] of the sun, or at night the moon.
 * All that is low stands on the right: the guideway runs over the median, on your left.
 */
const FAR_SUN = {
  dusk: [-10, 4], // (left of the interior mirror)
  grey: [-28, 24],
  night: [-24, 24],
  wetDay: [-35, 17],
  wetDusk: [-35, 13],
  wetNight: [-24, 24],
};
/** The place of the sun or the moon for an hour (null: as today's table has it). `heading` is the road's, in radians. */
export function farSunAt(mode, rain, heading) {
  const p = FAR_SUN[rain ? (mode === 'grey' ? 'wetDay' : `wet${mode[0].toUpperCase()}${mode.slice(1)}`) : mode];
  return p ? { azimuth: heading / RAD + p[0], elevation: p[1] } : null;
}

// ---------------------------------------------------------------- what comes and goes
const BOW = { every: 180, wait: 60, stay: [40, 80], fade: 8 };
/** 0..1: how clearly the rainbow stands there at time t: 40 to 80 s, every 2 to 4 minutes. */
export function bowAt(seed, t) {
  const k = Math.floor(t / BOW.every), d = t - k * BOW.every - hash01(k * 53 + seed * 31, 811) * BOW.wait;
  const stay = BOW.stay[0] + (BOW.stay[1] - BOW.stay[0]) * hash01(k * 53 + seed * 31, 812);
  return smooth01(d / BOW.fade) * smooth01((stay + BOW.fade - d) / BOW.fade);
}
const STAR = { every: 270, wait: 90, lasts: 0.7 };
/** The shooting star at time t: null, or { k: 0..1 how far along, az, el, dir } in radians (az beside the road). */
export function starAt(seed, t) {
  const n = Math.floor(t / STAR.every), r = (i) => hash01(n * 71 + seed * 31, 820 + i);
  const k = (t - n * STAR.every - r(0) * STAR.wait) / STAR.lasts;
  if (k < 0 || k > 1) return null;
  return { k, az: (5 + 35 * r(1)) * RAD, el: (26 + 16 * r(2)) * RAD, dir: 0.35 + 0.5 * r(3) }; // (to the left, clear of the moon)
}

// ---------------------------------------------------------------- the shader
// (kinds, as `uKind`)
const DAY = 0, DUSK = 1, RAIN = 2, NIGHT = 3, GREY = 4;

const NOISE = `
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
// round heads with creases between them, as the top of a heaped cloud has
float cell(vec2 p){vec2 i=floor(p),f=fract(p);float d=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),r=g+vec2(h2(i+g),h2(i+g+37.7))-f;d=min(d,dot(r,r));}return 1.-d;}
float puff(vec2 p){return .60*cell(p)+.28*cell(p*2.3+3.1)+.12*cell(p*5.1+7.7);}`;

// Heaped clouds seen from the side: `n` places round the horizon, each with a cloud or not.
// x: how far inside the cloud (below 0: outside), y: how high in it (0 at the flat base, 1 on top), zw: a place in it.
const TOWERS = `
uniform float uT;
uniform vec2 uSeed;
vec4 towers(vec3 v, float n, float base, float top, float sd, float share, float speed){
  float el = asin(clamp(v.y,-1.,1.)), az = atan(v.x, v.z) / 6.2831853 * n + uT * speed;
  float best = -9., up = 0.; vec2 at = vec2(0.);
  for (int i = -1; i <= 1; i++) {
    float id = floor(az) + float(i), k = mod(id, n) + sd * 17. + uSeed.x;
    float r = h2(vec2(k, 3.7)), q = h2(vec2(k, 9.1)), w = .55 + .55 * h2(vec2(k, 5.3));
    if (q > share) continue;
    float x = (az - id - .5 - (r - .5) * .5) / w;
    float H = top * mix(.4, 1., r * r);
    // one high head and lower shoulders
    float form = max(exp(-x * x * 9.) , .62 * exp(-pow(x - .45 * (q / share - .5) * 2., 2.) * 14.)) + .28 * exp(-x * x * 3.);
    form *= smoothstep(1., .55, abs(x));
    float d = form - (el - base) / H;
    if (d > best) { best = d; up = clamp((el - base) / H, 0., 1.); at = vec2((az - id) * 6.2831853 / n, el) + vec2(r, q) * 1.7; }
  }
  return vec4(best, up, at);
}`;

const FRAG = `varying vec3 vD;
uniform float uVeil; // the sun's share while a cloud's shade is over you (cloudShade.js)
uniform vec3 uHor, uMid, uZen, uSun, uSunC, uDiscC, uLit, uDark, uGold;
uniform float uMidY, uZenY, uLive, uBow, uWet;
uniform int uKind;
uniform vec4 uStar, uStarTo; // the shooting star: its head (w: how bright) and its tail
${NOISE}
${TOWERS}
vec3 bowCol(float x){ // 0 inside (violet) to 1 outside (red)
  vec3 c = exp(-pow((vec3(x) - vec3(.76, .54, .28)) / vec3(.25, .22, .21), vec3(2.)));
  c.r += .30 * exp(-pow((x - .06) / .13, 2.));
  return (c * .82 + .18 * (c.r + c.g + c.b) / 3.) * smoothstep(-.2, .15, x) * smoothstep(1.25, .85, x);
}
// a heap of cloud laid over the sky: lit from the sun's side, dim and hazy at its foot
vec3 heap(vec3 c, vec3 v, float n, float base, float top, float sd, float share, float speed, float grain, float haze, float front){
  if (v.y > sin(base + top * 1.5) || v.y < sin(base) - .02) return c;
  vec4 t = towers(v, n, base, top, sd, share, speed);
  if (t.x < -.45) return c;
  vec2 d = t.zw * grain;
  // which way the light comes from, in the picture: beside you, and from above
  float beside = v.z * uSun.x - v.x * uSun.z;
  vec2 l = normalize(vec2(beside * .8, .55 + uSun.y * .6));
  d += (vec2(ns(d * .9), ns(d * .9 + 9.)) - .5) * .7;
  float p = puff(d), q = puff(d + l * .30);
  float edge = t.x + (p - .68) * .72;
  float foot = smoothstep(base - .004, base + .010, asin(v.y) + (ns(d * 2.) - .5) * .012);
  float a = smoothstep(0., .07, edge) * foot;
  if (a <= 0.) return c;
  float light = clamp(.50 + (p - q) * 1.25 + (t.y - .38) * .85 + (p - .66) * .5, 0., 1.);
  vec3 cc = mix(uDark, uLit, smoothstep(.0, 1., light));
  cc += uSunC * (1. - smoothstep(0., .28, edge)) * front; // the edge the light comes through
  cc = mix(cc, uHor, haze * (1. - .7 * t.y));
  return mix(c, cc, a);
}
void main() {
  vec3 v = normalize(vD); float y = max(v.y, 0.);
  float cs = dot(v, uSun), s = max(cs, 0.), away = acos(clamp(cs, -1., 1.));
  vec3 flatSun = normalize(vec3(uSun.x, 0., uSun.z)), side = vec3(flatSun.z, 0., -flatSun.x), top = cross(uSun, side);
  top *= sign(top.y);
  vec2 q = vec2(dot(v, side), dot(v, top)); // round the sun or the moon, in radians near it
  float toward = dot(normalize(vec3(v.x, 0., v.z) + 1e-5), flatSun); // -1..1, along the horizon
  vec3 c = mix(uHor, uMid, smoothstep(0., uMidY, y));
  c = mix(c, uZen, smoothstep(uMidY * .55, uZenY, y));
  vec2 p = v.xz / (y + .16) + uSeed;
  vec2 drift = vec2(uT * .004, uT * .0015);

  if (uKind == ${DAY}) {
    c += uSunC * (pow(s, 900.) * 22. + pow(s, 14.) * .3) * uVeil + uSunC * pow(s, 4.) * .1;
    // high, thin and far apart
    float n = fbm(p * vec2(.5, .8) + drift * .6);
    c = mix(c, uLit, smoothstep(.56, .86, n) * .4 * smoothstep(.12, .4, y));
    c = heap(c, v, 16., .016, .10, 1., .85, .0004, 38., .55, .0);
    c = heap(c, v, 7., .045, .27, 2., .75, .0005, 15., .20, .0);
  } else if (uKind == ${DUSK}) {
    c += uSunC * (exp(-away * 5.) * .34 + exp(-away * 22.) * .3);
    // the red sun: you can look straight at it, and its foot is lost in the haze
    float r = .0265, e = fwidth(away) + .0006;
    float disc = smoothstep(r + e, r - e, away), low = q.y / r;
    vec3 red = uDiscC * mix(.62, 1., smoothstep(-.9, .7, low));
    c = mix(c, red, disc * smoothstep(-1.12, -.1, low));
    // one thin streak of cloud over it
    float x = q.x / .30, wob = (ns(vec2(q.x * 16. + uSeed.x, 2.)) - .5) * .008;
    float th = .0042 * (1. - x * x) * (.55 + .9 * ns(vec2(q.x * 34. + uSeed.x + uT * .01, 7.)));
    float st = smoothstep(th + .0016, max(th - .0016, 0.), abs(q.y - .004 - wob - q.x * .03)) * step(abs(x), 1.) * smoothstep(1., .6, abs(x));
    c = mix(c, uDark, st * .8);
  } else if (uKind == ${RAIN}) {
    // dark cloud in layers
    float n = fbm(p * vec2(.55, .9) + drift), m = fbm(p * vec2(1.3, 2.1) + drift * 2. + 5.);
    vec3 dk = mix(uMid, uDark, smoothstep(.02, .4, y));
    dk = mix(dk, uLit, smoothstep(.38, .72, n) * .6 + smoothstep(.5, .8, m) * .18);
    // gold along the horizon, most of it below the sun, cut by bars of cloud
    float bars = .45 + .55 * smoothstep(.32, .62, fbm(vec2(atan(v.x, v.z) * 5., y * 46.) + uSeed + drift));
    float near = pow(.5 + .5 * toward, 3.);
    dk += uGold * exp(-y * 17.) * bars * (.10 + .9 * near);
    // a hole torn in it, with bright edges
    float ang = atan(q.x, -q.y); // 0 straight down from the sun, the seam straight up
    float rad = length(q * vec2(.72, 1.15));
    float torn = fbm(q * 9. + uSeed + drift) - .5, rip = fbm(q * 24. + uSeed.yx) - .5;
    float edge = rad + torn * .20 + rip * .07;
    float hole = smoothstep(.115, .045, edge), rim = smoothstep(.24, .09, edge) * (1. - hole);
    vec3 open = uSunC * .85 + uDiscC * 1.5 * exp(-dot(q, q) * 260.);
    dk += uSunC * rim * (.32 + .5 * smoothstep(.0, .3, rip + .15));
    dk += uSunC * exp(-away * 4.2) * .16;
    c = mix(dk, open, hole);
    if (uLive > .5) {
      // beams, fanning down out of the hole
      float ray = ns(vec2(ang * 7. + uSeed.x, uT * .035)) * .65 + ns(vec2(ang * 19. + uSeed.y, uT * .05 + 9.)) * .35;
      float fan = smoothstep(1.4, .5, abs(ang)) * smoothstep(.06, .17, length(q)) * exp(-length(q) * 1.9);
      c += uSunC * smoothstep(.42, .74, ray) * fan * smoothstep(.012, .11, y) * .62;
    }
    // veils of rain hang under the cloud
    float az = atan(v.x, v.z), slant = az * 9. + y * 5. - uT * .006;
    float veil = smoothstep(.5, .78, ns(vec2(slant, 1.5) + uSeed)) * (.7 + .3 * ns(vec2(slant * 13., y * 3.)));
    c = mix(c, mix(uHor, uDark, .35), veil * .55 * smoothstep(.30, .05, y) * (1. - hole));
    if (uBow > 0.) {
      // the bow: 42 degrees round the point opposite the sun, and a faint second one at 51, turned about
      float a = degrees(acos(clamp(-cs, -1., 1.)));
      float patchy = .72 + .28 * smoothstep(.3, .6, ns(v.xz * 5. + uSeed));
      vec3 b = bowCol((a - 41.) / 2.) + .17 * bowCol((53. - a) / 3.4);
      b += vec3(.13, .14, .16) * smoothstep(41.6, 40.2, a) * smoothstep(4., 38., a);
      c += b * mix(vec3(.34), uSunC * .42, .55) * uBow * patchy;
      c *= 1. - .10 * uBow * smoothstep(42.8, 44., a) * smoothstep(50., 48.5, a);
    }
  } else if (uKind == ${NIGHT}) {
    float R = .035, e = fwidth(q.x) + .0009;
    float glow = exp(-away * 11.) * .34 + exp(-away * 3.4) * .10;
    if (uWet < .5) {
      c += uSunC * glow;
      // the crescent, lit from below on the side the sun went down
      float m = length(q), bite = length(q - vec2(-.42, .36) * R);
      float lit = smoothstep(R + e, R - e, m) * smoothstep(R * .93 - e * 3., R * .93 + e * 3., bite) * step(0., cs);
      float dim = smoothstep(R + e, R - e, m) * step(0., cs);
      c = mix(c, c + uSunC * .035, dim);
      c += uDiscC * lit * 2.6;
      float side2 = .16 + .84 * pow(.5 + .5 * toward, 2.);
      vec3 was = c;
      c = heap(c, v, 13., .004, .13, 4., .85, .0003, 34., .42, .10 * side2);
      c = mix(was, c, .97);
      c = mix(c, heap(c, v, 7., .004, .215, 5., .72, .0004, 19., .20, .22 * side2), 1.);
      c = mix(c, mix(uHor, uZen, .35), (1. - side2) * .55 * smoothstep(.26, .05, y));
    } else {
      // rain: the moon behind a tear in the cloud, with a silver edge
      float n = fbm(p * vec2(.55, .9) + drift), torn = fbm(q * 9. + uSeed + drift) - .5, rip = fbm(q * 26. + uSeed.yx) - .5;
      vec3 dk = mix(mix(uHor, uDark, smoothstep(0., .4, y)), uLit, smoothstep(.36, .74, n) * .5);
      float edge = length(q * vec2(.6, 1.2)) + torn * .13 + rip * .045;
      float hole = smoothstep(.075, .03, edge), rim = smoothstep(.15, .06, edge) * (1. - hole);
      float m = length(q), bite = length(q - vec2(-.42, .36) * R);
      float lit = smoothstep(R + e, R - e, m) * smoothstep(R * .93 - e * 5., R * .93 + e * 5., bite) * step(0., cs);
      dk += uSunC * (rim * (.16 + .5 * smoothstep(0., .3, rip + .12)) + exp(-away * 5.) * .10);
      c = mix(dk, mix(uZen, uSunC, .22) + uDiscC * lit * 1.7, hole);
    }
    if (uStar.w > 0.) {
      // the shooting star: a line from its tail to its head
      vec3 ab = uStar.xyz - uStarTo.xyz, av = v - uStarTo.xyz;
      float k = clamp(dot(av, ab) / max(dot(ab, ab), 1e-6), 0., 1.), d = length(av - ab * k);
      c += vec3(.85, .93, 1.) * uStar.w * k * k * smoothstep(.0016 + e, .0, d) * 2.2;
    }
  } else {
    // grey: a pearl sky, brightest round where the sun would be
    c += uSunC * (exp(-away * 6.) * .5 + exp(-away * 2.0) * .42);
    float n = fbm(p * vec2(.32, .6) + drift * .7), m = fbm(p * vec2(.9, 1.7) + drift + 4.);
    c *= 1. + ((n - .47) * .34 + (m - .47) * .12) * smoothstep(.03, .3, y);
  }
  // exactly the fog colour at and below the horizon
  c = mix(uHor, c, smoothstep(0., .035, v.y));
  float grain = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))) - .5;
  c = max(c + grain * (.0003 + .012 * c) * uLive, 0.);
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const VERT = 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }';

/** The colours, in sRGB hex as in environment.js. `hor` is always the mode's fog colour and not in here. */
const SKIES = {
  day: { kind: DAY, mid: 0x86bbe6, zen: 0x2f73c4, midY: 0.16, zenY: 0.75, sunC: 0xfff0dc, lit: 0xffffff, dark: 0x8fa6c4, bright: 1.7 },
  dusk: { kind: DUSK, mid: 0xc8686e, zen: 0xf08a72, midY: 0.26, zenY: 0.72, sunC: 0xff7a5c, disc: 0xff5a4e, dark: 0x6d4a62 },
  grey: { kind: GREY, mid: 0xaab2ba, zen: 0x8f9aa6, midY: 0.2, zenY: 0.8, sunC: 0xfff4e4 },
  night: { kind: NIGHT, mid: 0x0d1838, zen: 0x050b20, midY: 0.2, zenY: 0.6, sunC: 0xa9c2f2, disc: 0xf2f4ff, lit: 0x6f87b8, dark: 0x121c38 },
  wetDay: { kind: RAIN, mid: 0x6f7883, zen: 0x4a525e, midY: 0.2, zenY: 0.7, sunC: 0xffdc9c, disc: 0xfff6de, lit: 0x8b939d, dark: 0x3c444f, gold: 0xffc265 },
  wetDusk: { kind: RAIN, mid: 0x5b4d59, zen: 0x35303d, midY: 0.2, zenY: 0.7, sunC: 0xff9a72, disc: 0xffc9a0, lit: 0x75606a, dark: 0x292632, gold: 0xff8a5c },
  wetNight: { kind: NIGHT, wet: 1, mid: 0x0c1428, zen: 0x0b1530, midY: 0.2, zenY: 0.6, sunC: 0xa9c2f2, disc: 0xf2f4ff, lit: 0x1c2944, dark: 0x080d1b },
};
const skyOf = (mode, rain) => SKIES[!rain ? mode : mode === 'grey' ? 'wetDay' : `wet${mode[0].toUpperCase()}${mode.slice(1)}`];

const COLORS = ['uHor', 'uMid', 'uZen', 'uSunC', 'uDiscC', 'uLit', 'uDark', 'uGold'];
function makeUniforms(seedAt) {
  const u = {
    uSun: { value: new THREE.Vector3(0, 1, 0) }, uStar: { value: new THREE.Vector4() }, uStarTo: { value: new THREE.Vector4() },
    uMidY: { value: 0.2 }, uZenY: { value: 0.8 }, uLive: { value: 1 }, uVeil: { value: 1 }, uBow: { value: 0 }, uWet: { value: 0 }, uKind: { value: 0 },
    uT: { value: 0 }, uSeed: { value: seedAt },
  };
  for (const k of COLORS) u[k] = { value: new THREE.Color(0, 0, 0) };
  return u;
}
function setUniforms(u, t, fog, sunDir) {
  u.uHor.value.set(fog);
  for (const [k, hex] of [['uMid', t.mid], ['uZen', t.zen], ['uSunC', t.sunC], ['uDiscC', t.disc], ['uLit', t.lit], ['uDark', t.dark], ['uGold', t.gold]]) u[k].value.set(hex ?? 0x000000);
  u.uLit.value.multiplyScalar(t.bright ?? 1); // (white is not white after the tone mapping)
  u.uSun.value.copy(sunDir).normalize();
  u.uMidY.value = t.midY;
  u.uZenY.value = t.zenY;
  u.uKind.value = t.kind;
  u.uWet.value = t.wet ?? 0;
}
const domeMaterial = (u) => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u, vertexShader: VERT, fragmentShader: FRAG });

// The stars: many faint ones, and 40 bright ones with a soft cross, each flickering at its own pace.
// A star behind a cloud of the horizon, or behind the moon, is not drawn (the same `towers`).
const STAR_VERT = `attribute vec4 aStar; // size, brightness, pace, phase
uniform float uPx;
uniform vec3 uSun;
varying float vB, vBig;
${NOISE}
${TOWERS}
void main() {
  vec3 v = normalize(position);
  float hid = max(towers(v, 13., .004, .13, 4., .85, .0003).x, towers(v, 7., .004, .215, 5., .72, .0004).x);
  float b = aStar.y * smoothstep(-.02, -.22, hid) * smoothstep(.05, .22, v.y) * smoothstep(.034, .05, acos(clamp(dot(v, uSun), -1., 1.)));
  vBig = step(3., aStar.x);
  b *= mix(1., .62 + .38 * sin(uT * aStar.z + aStar.w) * sin(uT * aStar.z * .37 + aStar.w * 2.), vBig);
  vB = b;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  gl_Position.z = gl_Position.w;
  gl_PointSize = aStar.x * uPx;
}`;
const STAR_FRAG = `varying float vB, vBig;
void main() {
  vec2 d = gl_PointCoord * 2. - 1.;
  float a = 1.;
  if (vBig > .5) {
    float r = length(d);
    a = exp(-r * r * 60.) * 1.6 + exp(-r * r * 9.) * .10;
    a += (exp(-abs(d.x) * 34.) * exp(-abs(d.y) * 4.5) + exp(-abs(d.y) * 34.) * exp(-abs(d.x) * 4.5)) * .45 * smoothstep(1., .5, r);
  }
  gl_FragColor = vec4(vec3(.86, .92, 1.) * vB * a, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const FAINT = 1500, BRIGHT = 40;
function makeStars(u, px) {
  const rng = mulberry32(4207), n = FAINT + BRIGHT, pos = new Float32Array(n * 3), star = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const big = i >= FAINT, th = 2 * Math.PI * rng(), y = big ? 0.2 + 0.6 * rng() : 0.08 + 0.92 * rng(), r = Math.sqrt(1 - y * y);
    pos.set([Math.cos(th) * r * 3800, y * 3800, Math.sin(th) * r * 3800], i * 3);
    star.set(big ? [15 + 13 * rng(), 0.55 + 0.6 * rng(), 0.5 + 1.1 * rng(), 6.28 * rng()] : [1.6, Math.pow(rng(), 3) * 0.5 + 0.035, 0, 0], i * 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aStar', new THREE.BufferAttribute(star, 4));
  return new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uT: u.uT, uSeed: u.uSeed, uSun: u.uSun, uPx: { value: px } }, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: false, depthWrite: false, fog: false,
  }));
}

export class FarSky {
  constructor(seed = 1, px = 1) {
    this.seed = seed | 0;
    this.heading = 0;
    this.bow = null; // (tools: 0..1 holds the rainbow there, null lets it come and go)
    this.star = null; // (tools: a time in its life, 0..1)
    const a = (((this.seed * 2654435761) >>> 0) % 10000) / 10000;
    this.u = makeUniforms(new THREE.Vector2(a * 97.3, (1 - a) * 61.7));
    this.group = new THREE.Group();
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(4200, 48, 24), domeMaterial(this.u));
    this.stars = makeStars(this.u, px);
    // (drawn after all that is solid, and only where nothing stands before it; the tunnel's sheets come later still)
    this.mesh.renderOrder = 45;
    this.stars.renderOrder = 46;
    this.mesh.frustumCulled = this.stars.frustumCulled = false;
    this.group.add(this.mesh, this.stars);
    this.group.visible = false;
  }

  /** Show it for an hour and weather, or hide it (`mode` null). */
  set(mode, rain, fog, sunDir) {
    this.group.visible = !!mode;
    this.day = false;
    if (!mode) return;
    this.wet = !!rain && mode !== 'night';
    this.dark = !rain && mode === 'night';
    this.day = !rain && mode === 'day';
    this.stars.visible = this.dark;
    setUniforms(this.u, skyOf(mode, rain), fog, sunDir);
  }

  update(focus, time) {
    this.group.position.set(focus.x, 0, focus.z);
    if (!this.group.visible) return;
    const { u } = this;
    u.uT.value = time;
    u.uBow.value = !this.wet ? 0 : this.bow ?? bowAt(this.seed, time);
    const f = !this.dark ? null : this.star == null ? starAt(this.seed, time) : { k: this.star, az: 0.1, el: 0.5, dir: 0.5 };
    u.uStar.value.w = 0;
    if (!f) return;
    const at = (d, out) => {
      const az = this.heading + f.az + f.dir * d, el = f.el - 0.16 * d;
      out.x = Math.sin(az) * Math.cos(el);
      out.y = Math.sin(el);
      out.z = Math.cos(az) * Math.cos(el);
    };
    at(f.k, u.uStar.value);
    at(Math.max(0, f.k - 0.45), u.uStarTo.value);
    u.uStar.value.w = smooth01(f.k / 0.2) * smooth01((1 - f.k) / 0.35);
  }

  /** The same sky for the reflections, frozen: without beams, bow or stars. */
  envMesh(mode, rain, fog, sunDir, radius = 100) {
    const u = makeUniforms(this.u.uSeed.value);
    setUniforms(u, skyOf(mode, rain), fog, sunDir);
    u.uLive.value = 0;
    return new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), domeMaterial(u));
  }
}
