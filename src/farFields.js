// F-48, the high land, build D: what lies on the far land's hills, for the eye only. The colours of its
// fields as one shader function (the hills of hillsView.js and the strips beside the N-roads use the same,
// so no edge shows between them), and where its woods stand, as one number a place: the shader colours
// the land dark there, farWoods.js plants the trees. The sim reads nothing of this.
import * as THREE from 'three';
import { noise } from './hills.js';
import { smooth01 } from './util.js';
import { CUT } from './farGround.js';
import { MAP, lineOf } from './farMap.js';

/**
 * `farField(at, slope, up, wood, open, dist, grain)`: the land's colour (linear). `at`: its place in the world (m),
 * `slope`: m up a m, `up`: m above the far plane, `wood` 0..1, `open` 0..1: how much of the field's own colour and
 * hedge there is (0 on a verge), `dist` m from the eye, `grain`: the grass tile's own light and dark, 1 on average.
 */
export const FIELD_GLSL = `
float fieldHash(vec2 p) { return fract(sin(dot(mod(p, 512.), vec2(12.9898, 78.233))) * 43758.5453); }
vec3 farField(vec2 at, float slope, float up, float wood, float open, float dist, float grain) {
  // parcels of about 230 by 150 m, their rows shifted, with a hedge along most of them
  vec2 w = at + 22. * vec2(sin(at.y / 143.), sin(at.x / 171.));
  float row = floor(w.y / 150.);
  vec2 p = vec2(w.x + 230. * fieldHash(vec2(row, 7.)), w.y) / vec2(230., 150.), g = (fract(p) - .5) * vec2(230., 150.), id = floor(p);
  float px = max(.5, length(fwidth(at)) * .7), k = fieldHash(id + 3.);
  vec2 edge = vec2(115., 75.) - abs(g);
  float hedge = 1. - smoothstep(2.4, 2.4 + px, min(edge.x, edge.y));
  hedge *= min(1., 5. / px) * step(.25, fieldHash(id + (edge.x < edge.y ? sign(g.x) * .5 : 0.)));
  vec3 plain = vec3(.115, .235, .062);
  vec3 meadow = plain * (.82 + .4 * k), crop = mix(vec3(.33, .31, .10), vec3(.17, .27, .07), step(.5, fieldHash(id + 9.)));
  vec3 c = mix(meadow, crop, step(.76, k) * (1. - smoothstep(.07, .13, slope)));
  c = mix(plain, mix(c, vec3(.03, .075, .025), hedge * .8), open);
  c *= 1. + .12 * smoothstep(90., 170., up);
  c *= mix(grain, 1., smoothstep(60., 500., dist));
  // under the trees it is dark; where they are too far to draw, their crowns' light and dark
  float lump = mix(.72 + .56 * fieldHash(floor(at / 9.)), 1., smoothstep(5., 14., px));
  return mix(c, mix(vec3(.040, .062, .024), vec3(.040, .066, .024) * lump, smoothstep(500., 1500., dist)), smoothstep(.42, .58, wood));
}
`;

/** The strips beside the N-roads. Their vertex colour is no colour: [how light, how much of the field, the slope there]. */
export function farLandMaterial(grass, shift) {
  const m = new THREE.MeshStandardMaterial({ map: grass, roughness: 1, vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGrassShift = { value: shift };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uGrassShift; varying vec3 vPlace;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        // (its outer part lies on the land itself: drawn a hand nearer, in the same place on the screen, so the
        // land's own larger triangles never show through it)
        { float far = -mvPosition.z; vec4 near = mvPosition;
          near.xyz *= 1. - smoothstep(0., .3, color.g) * min(.02, .35 / max(far, 1.) + .003);
          vec4 q = projectionMatrix * near; gl_Position.z = q.z / q.w * gl_Position.w; }
        vPlace = (modelMatrix * vec4(transformed, 1.)).xyz - vec3(uGrassShift.x, 0., uGrassShift.y);
        vMapUv = (vPlace.xz + vPlace.y * vec2(.8, .6)) / 7.;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPlace;\n${FIELD_GLSL}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float grain = dot(diffuseColor.rgb, vec3(.3, .6, .1)) * 5.2;
        diffuseColor.rgb = farField(vPlace.xz, vColor.b, vPlace.y + 1.7, 0., vColor.g, length(vViewPosition), grain) * vColor.r;`)
      .replace('#include <color_fragment>', '');
  };
  m.customProgramCacheKey = () => 'f48farland';
  return m;
}

// ------------------------------------------------------------------ the woods
const CELL = 40, KEEP = 300000;
const heights = new WeakMap(); // ground -> its bare land every 40 m

/** The land with no road on it every 40 m, kept: (i, j) * 40 in the world. */
function bare(ground, i, j) {
  let m = heights.get(ground);
  if (!m) heights.set(ground, (m = { h: new Map(), w: new Map() }));
  const key = i * 67108864 + j;
  let h = m.h.get(key);
  if (h === undefined) {
    if (m.h.size > KEEP) m.h.clear();
    m.h.set(key, (h = ground.bareAt(i * CELL, j * CELL)));
  }
  return h;
}

/** How much wood there is at (i, j) * 40 m, 0..1: on slopes, not on all of them, and small ones in the folds. */
export function woodCell(ground, i, j) {
  const h = bare(ground, i, j), key = i * 67108864 + j, m = heights.get(ground).w;
  let w = m.get(key);
  if (w !== undefined) return w;
  const a = bare(ground, i + 1, j), b = bare(ground, i - 1, j), c = bare(ground, i, j + 1), d = bare(ground, i, j - 1);
  const slope = Math.hypot(a - b, c - d) / (2 * CELL), fold = (a + b + c + d - 4 * h) / (CELL * CELL);
  const x = i * CELL, z = j * CELL, n = noise(x / 300, z / 300, 71);
  // (the noise is mostly within 0.35 of 0: about two slopes in three may have a wood)
  w = smooth01((slope - (0.15 + 0.2 * n)) / 0.03 + 0.5) * smooth01((0.16 - n) / 0.08);
  if (fold > 0.0008) w = Math.max(w, smooth01((fold - 0.0008) / 0.0006) * smooth01((slope - 0.03) / 0.03) * smooth01((noise(x / 210, z / 210, 72) - 0.02) / 0.08));
  if (m.size > KEEP) m.clear();
  m.set(key, w);
  return w;
}

/** The same at any place in the world. */
export function woodAt(ground, x, z) {
  const u = x / CELL, v = z / CELL, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
  if (f === 0 && g === 0) return woodCell(ground, i, j);
  const p = woodCell(ground, i, j) * (1 - f) + woodCell(ground, i + 1, j) * f, q = woodCell(ground, i, j + 1) * (1 - f) + woodCell(ground, i + 1, j + 1) * f;
  return p + (q - p) * g;
}

/** The same as it is seen: no wood within some 35 m of a road, so none on the strip the road draws itself. */
export function woodHere(ground, x, z) {
  const w = woodAt(ground, x, z);
  if (w < 0.02) return w;
  const m = ground.frame.map(x, z);
  let k = 1;
  for (const t of ground.around(m.x, m.z, 1)) k = Math.min(k, smooth01((t.d - (t.flat - CUT.flat) - 31) / 12));
  return w * k;
}

// ------------------------------------------------------------------ the views kept open
const VIEW = { half: 0.56, far: 350, along: 200, crown: 13 }; // rad each side; m of trees kept low; m of road each way
const eyes = new WeakMap(); // FarRoads -> a grid of the places you look from
/** Would a tree with its foot at (x, y, z) in the world stand before a viewpoint's widest view? */
export function beforeView(map, x, y, z, crown = VIEW.crown) {
  let grid = eyes.get(map);
  if (!grid) {
    eyes.set(map, (grid = new Map()));
    for (const v of MAP.viewpoints) {
      const line = lineOf(MAP.links[v.link], map.frame), h = v.h + map.frame.h;
      for (let d = -VIEW.along; d <= VIEW.along; d += 25) {
        const s = v.s + d;
        if (s < 0 || s > line.L) continue;
        const p = line.sample(s, {}), key = `${Math.floor(p.x / VIEW.far)}:${Math.floor(p.z / VIEW.far)}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push({ x: p.x, y: line.yAt(s) + 1.3, z: p.z, sn: Math.sin(h), cs: Math.cos(h) });
      }
    }
  }
  const a = Math.floor(x / VIEW.far), b = Math.floor(z / VIEW.far), cos = Math.cos(VIEW.half);
  for (let j = b - 1; j <= b + 1; j++) for (let i = a - 1; i <= a + 1; i++) for (const e of grid.get(`${i}:${j}`) || []) {
    const dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz);
    if (d < VIEW.far && y + crown > e.y - 0.01 * d && dx * e.sn + dz * e.cs > cos * d) return true;
  }
  return false;
}
