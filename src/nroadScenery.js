// F-31 step 1: the N-road as you see it. Chunks of 200 m along each edge and one
// group per node, streamed around you like the motorway's (scenery.js), with its
// materials and its trees. The road, the ditches and the nodes are where
// nroad.js says they are: what is drawn is what is driven.
import * as THREE from 'three';
import { GeoBuilder, mat, groundQuad } from './geo.js';
import { innerEdge, pavementEdge } from './layout.js';
import { ARM_END, RING } from './junctionDrive.js';
import { junctionsNear } from './junctions.js';
import { NCLASS, NY, N_FIELD_Y, N_WATER_Y, N_FIELD_OUT, T_CORNER, covered, mouthAt, rootLine, hubGroundY, DECK_OUT, RAIL } from './nroad.js';
import { bendGroups, steepOf } from './farSigns.js';
import { beforeView } from './farFields.js';
import { CUT } from './farGround.js';
import { PARALLEL, armLimit, parallelOf } from './parallelRoad.js';
import { drawRing, armPoint, armAsphalt, teeth } from './ringScenery.js';
import { speedSignTexture } from './textures.js';
import { inFarLand, otherWorld } from './tunnel.js';
import { FAR_ROAD, PLANTER, SEEN, buildPlanter, diamond, plantIsland, roundKind, segText, segWidth, slabUV, BUSHES, bushAt, waterQuad, FAR_WATER_Y } from './futureNroad.js';
import { HILL, HILL_BODY, HILL_RAIL, hillOf, hillRails, insideHill, roadAt } from './futureRoad.js';
import { FutureHill, hillFace, hillTakes } from './futureHill.js';
import { SIGHT, hillPlace } from './rideSights.js';
import { RED, CHARGE } from './futureScenery.js';
import { BAY, BAY_HALF, bayOuter } from './ride.js';
import { hash01, mulberry32, wrapAngle } from './util.js';
import { LAYER_TRAFFIC } from './vehicleInstances.js';

export const NCHUNK = 200;
const NODE_R = 32; // the node draws its arms out to here, their roads go on
const VIEW = { ahead: 1700, behind: 700, arm: 620 };
const Z4 = [[0, 0], [0, 0], [0, 0], [0, 0]];
const SHADOW = new Set(['post', 'steel', 'building', 'kerb', 'turbine']); // (not nFlora: the bushes in the planters throw the shadow)

// ------------------------------------------------------------------ signs
const cache = new Map();
function canvasTex(w, h, draw, own = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.own = own;
  return t;
}
const cachedTex = (key, w, h, draw) => {
  if (!cache.has(key)) cache.set(key, canvasTex(w, h, draw));
  return cache.get(key);
};
const FONT = 'Arial, Helvetica, sans-serif';

/** A warning triangle with a symbol: 'ring', 'left' or 'right' (a bend). */
const warnTex = (kind) => cachedTex(`warn|${kind}`, 256, 232, (g, w, h) => {
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(w / 2, 16);
  g.lineTo(w - 14, h - 14);
  g.lineTo(14, h - 14);
  g.closePath();
  g.fillStyle = '#fff';
  g.fill();
  g.strokeStyle = '#c4161c';
  g.lineWidth = 26;
  g.stroke();
  g.strokeStyle = g.fillStyle = '#111';
  g.lineWidth = 13;
  if (kind === 'ring') {
    for (let k = 0; k < 3; k++) { // three arrows chasing anticlockwise
      const a = (k * TAU3) - 0.4;
      g.beginPath();
      g.arc(w / 2, 150, 32, a, a - 1.5, true);
      g.stroke();
      const e = a - 1.75, x = w / 2 + Math.cos(e) * 32, y = 150 + Math.sin(e) * 32;
      const tx = Math.sin(e), ty = -Math.cos(e), nx = Math.cos(e), ny = Math.sin(e);
      g.beginPath();
      g.moveTo(x + tx * 14, y + ty * 14);
      g.lineTo(x - tx * 8 + nx * 15, y - ty * 8 + ny * 15);
      g.lineTo(x - tx * 8 - nx * 15, y - ty * 8 - ny * 15);
      g.fill();
    }
  } else {
    const m = kind === 'left' ? -1 : 1;
    g.beginPath();
    g.moveTo(w / 2 - m * 18, 196);
    g.quadraticCurveTo(w / 2 - m * 18, 130, w / 2 + m * 22, 106);
    g.stroke();
    g.beginPath();
    g.moveTo(w / 2 + m * 46, 92);
    g.lineTo(w / 2 + m * 12, 88);
    g.lineTo(w / 2 + m * 28, 124);
    g.fill();
  }
});
const TAU3 = (Math.PI * 2) / 3;

const giveWayTex = () => cachedTex('giveway', 256, 232, (g, w, h) => {
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(16, 16);
  g.lineTo(w - 16, 16);
  g.lineTo(w / 2, h - 18);
  g.closePath();
  g.fillStyle = '#fff';
  g.fill();
  g.strokeStyle = '#c4161c';
  g.lineWidth = 28;
  g.stroke();
});

/** F-48, the high land: more bends, the first to the left or to the right (J4, J5). */
const windingTex = (first) => cachedTex(`winding|${first}`, 256, 232, (g, w, h) => {
  triangle(g, w, h);
  const m = first === 'left' ? -1 : 1;
  g.lineWidth = 13;
  g.beginPath();
  g.moveTo(w / 2 - m * 8, 198);
  g.bezierCurveTo(w / 2 - m * 8, 160, w / 2 + m * 34, 166, w / 2 + m * 24, 142);
  g.bezierCurveTo(w / 2 + m * 16, 122, w / 2 - m * 26, 128, w / 2 - m * 14, 96);
  g.stroke();
  g.beginPath();
  g.moveTo(w / 2 - m * 4, 72);
  g.lineTo(w / 2 - m * 34, 98);
  g.lineTo(w / 2 + m * 6, 108);
  g.fill();
});
/** A steep climb (J6) or descent (J7), with its percentage; the far land's own figures. */
const slopeTex = (up, pct) => cachedTex(`slope|${up ? 'up' : 'down'}|${pct}`, 256, 232, (g, w, h) => {
  triangle(g, w, h);
  g.beginPath();
  g.moveTo(up ? 62 : 194, 200);
  g.lineTo(up ? 200 : 56, 200);
  g.lineTo(up ? 200 : 56, 148);
  g.fill();
  const t = `${pct}%`, size = 40;
  segText(g, String(pct), w / 2 - segWidth(g, String(pct), size) / 2 - 12, 118, size);
  g.font = `bold 34px ${FONT}`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(t.slice(-1), w / 2 + segWidth(g, String(pct), size) / 2 - 8, 119);
});
function triangle(g, w, h) {
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(w / 2, 16);
  g.lineTo(w - 14, h - 14);
  g.lineTo(14, h - 14);
  g.closePath();
  g.fillStyle = '#fff';
  g.fill();
  g.strokeStyle = '#c4161c';
  g.lineWidth = 26;
  g.stroke();
  g.strokeStyle = g.fillStyle = '#111';
}

/** The round blue plate under it: go round this way. */
const ringPlateTex = () => cachedTex('ringplate', 192, 192, (g, w) => {
  g.beginPath();
  g.arc(w / 2, w / 2, 92, 0, 7);
  g.fillStyle = '#fff';
  g.fill();
  g.beginPath();
  g.arc(w / 2, w / 2, 84, 0, 7);
  g.fillStyle = '#0a4ea2';
  g.fill();
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineWidth = 15;
  for (let k = 0; k < 3; k++) {
    const a = k * TAU3;
    g.beginPath();
    g.arc(w / 2, w / 2, 48, a, a - 1.4, true);
    g.stroke();
    const e = a - 1.7, x = w / 2 + Math.cos(e) * 48, y = w / 2 + Math.sin(e) * 48;
    const tx = Math.sin(e), ty = -Math.cos(e), nx = Math.cos(e), ny = Math.sin(e);
    g.beginPath();
    g.moveTo(x + tx * 16, y + ty * 16);
    g.lineTo(x - tx * 8 + nx * 19, y - ty * 8 + ny * 19);
    g.lineTo(x - tx * 8 - nx * 19, y - ty * 8 - ny * 19);
    g.fill();
  }
});

/** F-48: the future's figures are segments, on boards whose ends come to a point. Same place, same size. */
const farAdviceTex = (kmh) => cachedTex(`advice|${kmh}|far`, 192, 192, (g, w) => {
  diamond(g, w, w, 30);
  g.fillStyle = '#fff';
  g.fill();
  diamond(g, w, w, 30, 9);
  g.fillStyle = '#0a4ea2';
  g.fill();
  g.fillStyle = '#fff';
  segText(g, String(kmh), (w - segWidth(g, String(kmh), 84)) / 2, w / 2, 84);
});
/** Its limit: the same white disc with the same red rim, and figures as high as today's. */
const farLimitTex = (limit) => cachedTex(`limit|${limit}|far`, 256, 384, (g) => {
  g.fillStyle = '#d61f26';
  g.beginPath();
  g.arc(128, 128, 124, 0, 7);
  g.fill();
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(128, 128, 94, 0, 7);
  g.fill();
  g.fillStyle = '#111';
  segText(g, String(limit), 128 - segWidth(g, String(limit), 102) / 2, 128, 102, 0.15);
});
const farHectoTex = (num, km) => canvasTex(128, 160, (g, w, h) => {
  diamond(g, w, h, 14);
  g.fillStyle = '#fff';
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = '#f5c400';
  g.fillRect(0, 0, w, 74);
  g.restore();
  g.fillStyle = '#111';
  for (const [t, y] of [[num, 42], [km, 114]]) {
    let size = 34;
    while (segWidth(g, t, size) > 100) size--;
    segText(g, t, (w - segWidth(g, t, size)) / 2, y, size);
  }
}, true);

/** F-48 nroad C: the board before the zip, "2 → 1" (diamond-ended in the future's look, as its other boards). */
const mergeTex = (far) => cachedTex(`merge|${far ? 'far' : 'now'}`, 512, 400, (g, W, H) => {
  if (far) {
    diamond(g, W, H, 56);
    g.fillStyle = '#fff';
    g.fill();
    diamond(g, W, H, 56, 12);
    g.fillStyle = '#0a4d8f';
    g.fill();
  } else {
    g.fillStyle = '#0a4d8f';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#fff';
    g.lineWidth = 14;
    g.strokeRect(12, 12, W - 24, H - 24);
  }
  const h = 160, y = H / 2;
  g.fillStyle = g.strokeStyle = '#fff';
  const w2 = segWidth(g, '2', h), w1 = segWidth(g, '1', h);
  segText(g, '2', W * 0.26 - w2 / 2, y, h);
  segText(g, '1', W * 0.76 - w1 / 2, y, h);
  // the arrow between them
  const a0 = W * 0.26 + w2 / 2 + 16, a1 = W * 0.76 - w1 / 2 - 16;
  g.lineWidth = Math.max(10, h * 0.13);
  g.lineCap = 'butt';
  g.beginPath();
  g.moveTo(a0, y);
  g.lineTo(a1 - 28, y);
  g.stroke();
  g.beginPath();
  g.moveTo(a1, y);
  g.lineTo(a1 - 44, y - 38);
  g.lineTo(a1 - 44, y + 38);
  g.closePath();
  g.fill();
});

const adviceTex = (kmh) => cachedTex(`advice|${kmh}`, 192, 192, (g, w) => {
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, w);
  g.fillStyle = '#0a4ea2';
  g.fillRect(8, 8, w - 16, w - 16);
  g.fillStyle = '#fff';
  g.font = `bold 104px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(kmh), w / 2, w / 2 + 6);
});

const chevronTex = (sg) => cachedTex(`chevron|${sg}`, 192, 192, (g, w) => {
  g.fillStyle = '#c4161c';
  g.fillRect(0, 0, w, w);
  g.strokeStyle = '#fff';
  g.lineWidth = 40;
  g.beginPath();
  g.moveTo(w / 2 - sg * 32, 8);
  g.lineTo(w / 2 + sg * 36, w / 2);
  g.lineTo(w / 2 - sg * 32, w - 8);
  g.stroke();
});

/** F-89 C.6: the white P on blue at the lay-by. */
const parkingTex = () => cachedTex('parking', 256, 256, (g, w, h) => {
  g.fillStyle = '#0a4ea2';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#fff';
  g.lineWidth = 14;
  g.strokeRect(10, 10, w - 20, h - 20);
  g.fillStyle = '#fff';
  g.font = `bold 190px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('P', w / 2, h / 2 + 8);
});

/** F-48, the high land: the P of a lay-by with a view (a hill with the sun over it), and how far on it is. */
const viewTex = (far) => cachedTex(`view|${far}`, 256, 256, (g, w, h) => {
  g.fillStyle = '#0a4ea2';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineWidth = 12;
  g.strokeRect(10, 10, w - 20, h - 20);
  g.font = `bold 130px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('P', 78, far ? 92 : 128);
  const y = far ? 124 : 164;
  g.beginPath();
  g.moveTo(122, y);
  g.quadraticCurveTo(152, y - 58, 178, y - 26);
  g.quadraticCurveTo(200, y - 48, 232, y);
  g.fill();
  g.beginPath();
  g.arc(206, y - 72, 13, 0, 7);
  g.fill();
  if (far) segText(g, far, (w - segWidth(g, far, 62) - 34) / 2, 188, 62);
  if (far) {
    g.font = `bold 44px ${FONT}`;
    g.fillText('m', w / 2 + segWidth(g, far, 62) / 2 + 8, 194);
  }
});

function plate(g, x, y, num, size, far = false) {
  if (!num) return 0;
  g.font = `bold ${size}px ${FONT}`;
  const w = g.measureText(num).width + size * 0.5;
  const motorway = num[0] === 'A';
  g.fillStyle = motorway ? '#c4161c' : '#f5c400';
  g.fillRect(x, y - size * 0.62, w, size * 1.24);
  g.fillStyle = motorway ? '#fff' : '#111';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  if (far) segText(g, num, x + (w - segWidth(g, num, size * 0.72)) / 2, y, size * 0.72);
  else g.fillText(num, x + size * 0.25, y + size * 0.05);
  return w;
}

/** The way to a mountain pass: two white peaks, 90 wide, standing on y. */
function peaks(g, x, y) {
  g.fillStyle = '#fff';
  g.beginPath();
  [[0, 0], [34, -62], [50, -34], [62, -48], [90, 0]].forEach(([u, v], i) => g[i ? 'lineTo' : 'moveTo'](x + u, y + v));
  g.fill();
}

/** The blue board before a roundabout or a T: its shape and where each arm goes. */
export function directionTex(entries, ring, far = false) {
  return canvasTex(1024, 768, (g, W, H) => {
    g.fillStyle = '#0a3d8f';
    g.strokeStyle = '#fff';
    g.lineWidth = 12;
    if (far) {
      diamond(g, W, H, 74);
      g.fill();
      diamond(g, W, H, 74, 14);
      g.stroke();
    } else {
      g.fillRect(0, 0, W, H);
      g.strokeRect(14, 14, W - 28, H - 28);
    }
    // (a fork: two ways nearly ahead, so each name gets its own half above the arrows)
    const fork = entries.length === 2 && entries.every((e) => Math.abs(Math.sin(e.rel)) <= 0.6);
    const cx = W / 2, cy = fork ? 520 : 420, R = 74;
    g.lineWidth = 30;
    g.lineCap = 'butt';
    const line = (x0, y0, x1, y1) => {
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    };
    line(cx, H - 60, cx, cy + (ring ? R : 0));
    if (ring) {
      g.beginPath();
      g.arc(cx, cy, R, 0, 7);
      g.stroke();
    }
    for (const e of entries) {
      // (headings grow to the left, the board's x to the right)
      const ux = -Math.sin(e.rel), uy = -Math.cos(e.rel);
      const a = ring ? R : 0, b = Math.abs(ux) > 0.6 ? 170 : 190;
      line(cx + ux * a, cy + uy * a, cx + ux * b, cy + uy * b);
      g.fillStyle = '#fff';
      g.beginPath();
      g.moveTo(cx + ux * (b + 44), cy + uy * (b + 44));
      g.lineTo(cx + ux * b - uy * 40, cy + uy * b + ux * 40);
      g.lineTo(cx + ux * b + uy * 40, cy + uy * b - ux * 40);
      g.fill();
      if (fork) {
        const o = entries[e === entries[0] ? 1 : 0], sg = e.rel > o.rel ? -1 : 1, words = e.place.split(' ');
        let px = 76;
        g.font = `bold ${px}px ${FONT}`;
        while (Math.max(...words.map((w) => g.measureText(w).width)) > 385 && px > 34) g.font = `bold ${--px}px ${FONT}`;
        const lines = [];
        for (const w of words) {
          const l = lines.length - 1;
          if (l >= 0 && g.measureText(`${lines[l]} ${w}`).width <= 385) lines[l] += ` ${w}`;
          else lines.push(w);
        }
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const x = cx + sg * 206, y0 = e.num ? 190 : 130;
        lines.forEach((t, i) => g.fillText(t, x, y0 + (i - (lines.length - 1) / 2) * px * 1.12));
        if (e.num) {
          g.font = `bold 64px ${FONT}`;
          plate(g, x - (g.measureText(e.num).width + 32) / 2, 90, e.num, 64, far);
        }
        continue;
      }
      let size = 80;
      g.font = `bold ${size}px ${FONT}`;
      const side = ux < -0.6 ? -1 : ux > 0.6 ? 1 : 0;
      const room = side ? 345 : 700;
      while (g.measureText(e.place).width > room && size > 34) g.font = `bold ${--size}px ${FONT}`;
      const edge = far ? 54 : 40; // (in from a pointed end)
      const x = side < 0 ? edge : side > 0 ? W - edge : cx, y = side ? cy - 96 : 132;
      g.textAlign = side < 0 ? 'left' : side > 0 ? 'right' : 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#fff';
      g.fillText(e.place, x, y);
      if (e.num) {
        g.font = `bold 64px ${FONT}`;
        const w = g.measureText(e.num).width + 32;
        const px = side < 0 ? edge : side > 0 ? W - edge - w : cx - w / 2;
        plate(g, px, side ? cy + 86 : 58, e.num, 64, far);
        if (e.pass) peaks(g, side > 0 ? px - 114 : px + w + 24, (side ? cy + 86 : 58) + 30);
      } else if (e.pass) peaks(g, side < 0 ? edge : side > 0 ? W - edge - 90 : cx - 45, (side ? cy + 86 : 58) + 30);
    }
  }, true);
}

const hectoTex = (num, km) => canvasTex(128, 160, (g, w, h) => {
  g.fillStyle = num ? '#fff' : '#0a6b3a';
  g.fillRect(0, 0, w, h);
  if (num) {
    g.fillStyle = '#f5c400';
    g.fillRect(6, 6, w - 12, 66);
  }
  g.fillStyle = '#111';
  g.font = `bold 44px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (num) g.fillText(num, w / 2, 41);
  g.fillText(km, w / 2, 116);
}, true);

// ------------------------------------------------------------------ the field
/** How far an arm's land reaches on one side before the next arm's begins (`side` +1: right of s growing). */
export const fieldLimit = (edge, s, side) => armLimit(edge, s, side, N_FIELD_OUT);

/** No farms or clumps in the motorway's own land, where an N-road comes out at one (this side only drives there). */
const fieldFar = (e) => (e.root && e.root.end ? 330 : 0);

const TONES = [[0.98, 1, 0.94], [0.88, 0.95, 0.8], [1.06, 1.04, 0.9], [0.8, 0.9, 0.74], [1.0, 0.94, 0.72]];
const GREEN_MID = [0.86, 1.0, 0.8]; // (F-48 nroad C: the planted middle between the hill's two roads)

export class NroadScenery {
  constructor(scene, scenery) {
    this.scene = scene;
    this.sc = scenery;
    this.parts = new Map(); // key -> { group, ownMats, signMats, key }
    this.mode = null;
    this.world = scenery.world;
    this.stale = new Set(); // F-48: what the world switch still has to build again
  }

  /** F-48: does this edge or node look like the future's? The far land's are the other world than yours at home. */
  future(at) {
    return (at.far ? otherWorld(this.world) : this.world) === 'promised';
  }

  /**
   * The junctions' N-roads keep the motorway's own turbines, landmarks, farms and trees off them:
   * is a road within `r` of `w`, a place beside the motorway at `s`? The land is built before the
   * junction's roads are, so a road that is not there yet is worked out from its seed.
   */
  static keepClear(net) {
    const lines = new Map(); // way, junction, side -> its middle every 20 m, and the hill on it
    const pointsOf = (j, sg) => {
      const e = (net.roots.get(j.b) || {})[sg], key = `${net.way.salt}:${j.b}:${sg}:${e ? e.id : ''}`;
      let pts = lines.get(key);
      if (!pts) {
        if (!e && j.sBridge < net.road.sStart) return NONE; // (the motorway there is gone already)
        const at = e || { ...rootLine(net.road, net.seed + net.way.salt, j, sg), cls: 'N-80', root: {}, far: !net.way.salt && inFarLand(j.sBridge) };
        const { line, L } = at, back = !!e && !!e.root.end, h = hillOf(at);
        pts = { at: [], hill: h && line.sample(h.c, {}) };
        for (let d = 40; d < Math.min(2900, L); d += 20) {
          const p = line.sample(back ? L - d : d, _t);
          pts.at.push(p.x, p.z);
        }
        lines.set(key, pts);
      }
      return pts;
    };
    return (w, r, s) => {
      // (F-48, the high land: its roads are all there from the start)
      const map = inFarLand(s) && net.highLand();
      if (map) return map.ground.roadWithin(w.x, w.z, r);
      for (const j of junctionsNear(s - 3000, s + 3000)) for (const sg of [1, -1]) {
        const { at: pts, hill } = pointsOf(j, sg);
        if (hill && Math.hypot(hill.x - w.x, hill.z - w.z) < 85 + r) return true; // (F-48: nor through the hill)
        for (let i = 0; i < pts.length; i += 2) if (Math.abs(pts[i] - w.x) < r && Math.abs(pts[i + 1] - w.z) < r) return true;
      }
      return false;
    };
  }

  /** key -> how to build it, for everything that should stand around you. */
  wanted(net, p, jts) {
    const out = new Map();
    const edge = (e, a, b) => {
      // (F-48: the hill as soon as its road is there: you see it from far)
      if (hillOf(e) && this.future(e)) out.set(`H${e.id}`, { hill: e, d: net.at === e ? Math.abs(hillOf(e).c - p.s) : 700 });
      // (a motorway junction draws its own arm, out to where its bank ends)
      const cut = (end) => (e.gateAt(end) ? 0 : e.rootAt(end) ? ARM_END + 1 - e.root.lat : NODE_R);
      const from = cut(0), to = e.L - cut(1);
      const lo = Math.max(from, a), hi = Math.min(to, b);
      for (let i = Math.floor(lo / NCHUNK); i * NCHUNK < hi; i++) {
        const s0 = Math.max(from, i * NCHUNK), s1 = Math.min(to, (i + 1) * NCHUNK);
        if (s1 - s0 > 0.5) out.set(`n${e.id}:${i}`, { e, i, s0, s1, d: net.at === e ? Math.abs((s0 + s1) / 2 - p.s) : 700 });
      }
    };
    const arms = (n) => {
      out.set(n.hub ? `Nh${n.hub.id}` : `N${n.parent.id}`, { n, d: 300 });
      for (const a of n.arms) edge(a.edge, a.end ? a.edge.L - VIEW.arm : 0, a.end ? a.edge.L : VIEW.arm);
    };
    const E = net.at;
    if (E) {
      const [back, fwd] = p.dir > 0 ? [VIEW.behind, VIEW.ahead] : [VIEW.ahead, VIEW.behind];
      edge(E, p.s - back, p.s + fwd);
      if (p.s + fwd > E.L && !E.rootAt(1) && !E.gateAt(1)) arms(E.b);
      if (p.s - back < 0 && !E.rootAt(0) && !E.gateAt(0)) arms(E.a);
    }
    // F-89 E.3: from the guideway: a way off's hill from 2,400 m on (the one you drive through later), with
    // the road it stands over; and on the way off, the road you come out on
    const ride = net.ride && !net.ride.done ? net.ride : null;
    if (ride) {
      const off = ride.edge.end ? null : net.wayOff(ride.edge).edge;
      if (off) edge(off, 0, Math.max(0, VIEW.ahead - (ride.edge.L - ride.s)));
      for (const w of ride.hills()) {
        const at = hillPlace(w), d = Math.hypot(at.x - p.x, at.z - p.z);
        if (d > (this.parts.has(`H${w.edge.id}`) ? SIGHT.gone : SIGHT.seen)) {
          out.delete(`H${w.edge.id}`);
          continue;
        }
        edge(w.edge, HILL.first - 300, HILL.first + 200);
      }
    }
    for (const jt of jts.values()) for (const e of Object.values(net.rootsOf(jt.j))) edge(e, e.root.end ? e.L - VIEW.arm - 200 : 0, e.root.end ? e.L : VIEW.arm + 200);
    return out;
  }

  update(net, p, jts, budget = 1) {
    const switched = this.world !== this.sc.world;
    this.world = this.sc.world; // (what is wanted depends on it)
    const want = this.wanted(net, p, jts);
    for (const [k, part] of this.parts) if (!want.has(k)) this.drop(k, part);
    const build = (k, w) => {
      if (this.parts.has(k)) this.drop(k, this.parts.get(k));
      this.parts.set(k, w.hill ? this.buildHill(k, w.hill) : w.n ? this.buildNode(k, w.n) : this.buildChunk(k, w));
    };
    if (switched) {
      // F-48: the world was switched: what is near you now, behind the flash, the rest at the usual pace (as Scenery does)
      for (const k of this.parts.keys()) this.stale.add(k);
      if (net.at) for (const [k, w] of want) if (this.stale.has(k) && w.d < 900) build(k, w);
    }
    const todo = [...want].filter(([k]) => !this.parts.has(k) || this.stale.has(k)).sort((a, b) => a[1].d - b[1].d);
    for (const [k, w] of todo.slice(0, budget)) build(k, w);
    for (const part of this.parts.values()) for (const [mesh, far] of part.small) {
      const { center: c, radius } = mesh.geometry.boundingSphere;
      mesh.visible = Math.hypot(part.ox + c.x - p.x, part.oz + c.z - p.z) - radius < far;
    }
    for (const part of this.parts.values()) if (part.hill) part.hill.update(p.x, p.z, this.sc.time, budget > 1);
    if (this.mode !== this.sc.mode) {
      this.mode = this.sc.mode;
      for (const part of this.parts.values()) this.light(part);
    }
  }

  /** F-48: how far you are inside the hill on this road, 0 to 1 (there is none in today's look). */
  inHill(e, s) {
    return e && this.future(e) ? insideHill(e, s) : 0;
  }
  /** ...and which: the piece itself, for the light inside. */
  hillAt(e) {
    const part = this.parts.get(`H${e.id}`);
    return part ? part.hill : null;
  }
  buildHill(key, e) {
    const hill = new FutureHill(this.sc.M, e), part = { key, hill, group: hill.group, ownMats: [], signMats: [], small: [] };
    this.sc.trees.set(key, e.mapped ? hill.trees.map((t) => ({ ...t, own: true })) : hill.trees);
    this.scene.add(hill.group);
    return part;
  }

  light(part) {
    for (const m of part.signMats) m.emissiveIntensity = this.sc.night ? m.userData.nightE : 0;
  }

  drop(key, part) {
    this.parts.delete(key);
    this.stale.delete(key);
    this.sc.trees.remove(key);
    this.scene.remove(part.group);
    if (part.hill) part.hill.dispose();
    part.group.traverse((o) => o.geometry && o.geometry.dispose());
    for (const m of part.ownMats) {
      if (m.map && m.map.own) m.map.dispose();
      m.dispose();
    }
  }

  /** F-89 C.9: the world moved by (dx, dz): move the groups and the trees that still stand. */
  shift(dx, dz) {
    for (const part of this.parts.values()) {
      if (part.ox != null) {
        part.ox += dx;
        part.oz += dz;
      }
      part.group.position.x += dx;
      part.group.position.z += dz;
    }
    const tr = this.sc.trees;
    for (const key of this.parts.keys()) {
      const set = tr.sets.get(key);
      if (!set) continue;
      for (const t of set) {
        t.x += dx;
        t.z += dz;
      }
      tr.dirty = true;
    }
  }

  begin(key, ox, oz, oy = 0) {
    const group = new THREE.Group();
    group.position.set(ox, oy, oz);
    const B = {};
    return { key, group, ownMats: [], signMats: [], B, ox, oz, trees: [], signs: [], small: [], bucket: (n, colors = false) => (B[n] ||= new GeoBuilder(colors)) };
  }

  finish(part) {
    for (const [name, b] of Object.entries(part.B)) {
      if (b.empty) continue;
      const mesh = new THREE.Mesh(b.build(), this.sc.M[name]);
      mesh.receiveShadow = !['pool', 'lampHead', 'reflector', 'ditch', 'nWater', 'windowLit'].includes(name);
      mesh.castShadow = SHADOW.has(name);
      if (name === 'pool') mesh.renderOrder = 4;
      if (SEEN[name]) {
        // (F-48: small things: only as far as you can see them, and the flowers not in the mirrors)
        mesh.geometry.computeBoundingSphere();
        part.small.push([mesh, SEEN[name]]);
        if (name === 'nBloom') mesh.layers.set(LAYER_TRAFFIC);
      }
      part.group.add(mesh);
    }
    this.sc.trees.set(part.key, part.trees);
    this.light(part);
    this.scene.add(part.group);
    delete part.B;
    return part;
  }

  /**
   * A sign beside a road for drivers going `dir` along the edge: `lat` metres to
   * their right. `yMid` is the board's middle above the ground.
   */
  sign(part, e, s, dir, lat, tex, w, h, yMid, { posts = 1, post = true } = {}) {
    const q = e.line.sample(s, {});
    const hd = q.h + (dir < 0 ? Math.PI : 0);
    const x = q.x - part.ox + q.nx * dir * lat, z = q.z - part.oz + q.nz * dir * lat;
    // (F-48: behind the far land's planters is water: a board there is as high as on the bank, its posts go down into it)
    const bank = e.C.ditch[0], deep = lat > bank ? 1 : 0;
    const g = e.groundY(s, Math.min(lat, bank)), rx = -Math.cos(hd), rz = Math.sin(hd);
    part.signs.push([s, dir]);
    if (post) for (let k = 0; k < posts; k++) {
      const off = posts === 1 ? 0 : (k ? 1 : -1) * (w / 2 - 0.35);
      const top = yMid + h / 2 - 0.05;
      part.bucket('post').addGeo(new THREE.CylinderGeometry(0.045, 0.045, top + 0.3 + deep, 6), mat(x + rx * off, g + (top - 0.3 - deep) / 2, z + rz * off, 0));
    }
    const m = this.sc.signMesh(part.group, part, tex, w, h, x - Math.sin(hd) * 0.07, g + yMid, z - Math.cos(hd) * 0.07, hd + Math.PI, 0.3);
    m.material.alphaTest = 0.5; // (triangles and round plates)
    return m;
  }

  // ---------------------------------------------------------------- 200 m of road
  buildChunk(key, { e, i, s0, s1 }) {
    const o = e.line.sample(s0, {});
    const part = this.begin(key, o.x, o.z);
    const { bucket, ox, oz } = part;
    const C = e.C, big = e.cls === 'N-80', future = this.future(e);
    const hill = big ? hillOf(e) : null; // (F-48 nroad C: the hill's stretch, in either look)
    const signLat = (d) => Math.min(C.strip + d, C.ditch[0] - 0.25); // (never in the far land's water)
    const rng = mulberry32((e.seed ^ Math.imul(i + 3, 0x5bd1e995)) >>> 0);
    const rows = [];
    // (F-48, the high land: closer together in a sharp bend, or its edge shows corners)
    const step = (s) => { const k = e.mapped ? Math.max(Math.abs(e.line.sample(s, _t).k), Math.abs(e.line.sample(s + 4, _t).k)) : 0; return k > 1 / 45 ? 2 : k > 1 / 150 ? 3.5 : 5; };
    for (let s = s0; ; s = Math.min(s1, s + step(s))) {
      const q = e.line.sample(s, {});
      rows.push({ s, q, y: e.roadY(s), k: e.ditchK(s), rd: hill ? roadAt(e, s) : null, lim: { 1: fieldLimit(e, s, 1), [-1]: fieldLimit(e, s, -1) } });
      if (s >= s1) break;
    }
    const at = (R, l, y) => [R.q.x - ox + R.q.nx * l, y, R.q.z - oz + R.q.nz * l];
    const E = pavementEdge(), L0 = innerEdge() + 0.5;
    const mk = bucket('marking'), land = bucket(e.mapped && future ? 'farLand' : 'land', true);
    const asph = bucket(!future ? 'asphalt' : big ? 'nConcrete' : 'nConcreteX'), block = future ? null : bucket('grassBlock');
    const strip = (b, A, B, l0, l1, dy) => groundQuad(b, at(A, l0, A.y + dy), at(A, l1, A.y + dy), at(B, l1, B.y + dy), at(B, l0, B.y + dy), Z4);
    const green = big ? bucket('nGreen') : null;
    const uvG = (p) => [(p[0] + ox) / 7, -(p[2] + oz) / 7];
    // (F-48, the high land: how steep the land beside the road is, as its own picture has it)
    const slopeAt = (R, sg) => (R[sg > 0 ? 'gr' : 'gl'] ??= (() => {
      const { ground } = e.mapped, x = R.q.x + R.q.nx * sg * CUT.out, z = R.q.z + R.q.nz * sg * CUT.out;
      return Math.hypot(ground.at(x + 10, z) - ground.at(x - 10, z), ground.at(x, z + 10) - ground.at(x, z - 10)) / 20;
    })());
    // (in from the motorway's own land, which falls away 320 m out)
    const fieldFrom = e.root ? 316 - e.root.lat : -Infinity;
    const lay = -(e.id % 5) * 0.012; // (two edges' fields never lie in one plane)
    for (let r = 0; r + 1 < rows.length; r++) {
      const A = rows[r], B = rows[r + 1];
      const u = (l) => (L0 + l + C.half + E) / (2 * E);
      const split = hill && (A.rd.k > 0 || B.rd.k > 0); // (the hill draws its own road in hillRoad)
      if (!split) {
        if (future) groundQuad(asph, at(A, -C.strip, A.y), at(A, C.strip, A.y), at(B, C.strip, B.y), at(B, -C.strip, B.y), [slabUV(-C.strip, A.s), slabUV(C.strip, A.s), slabUV(C.strip, B.s), slabUV(-C.strip, B.s)]);
        else groundQuad(asph, at(A, -C.half, A.y), at(A, C.half, A.y), at(B, C.half, B.y), at(B, -C.half, B.y),
          [[u(-C.half), A.s / 16], [u(C.half), A.s / 16], [u(C.half), B.s / 16], [u(-C.half), B.s / 16]]);
        if (big) {
          for (const l of [-0.35, 0.35]) strip(mk, A, B, l - 0.05, l + 0.05, 0.012);
          strip(green, A, B, -0.3, 0.3, 0.006);
        }
      }
      for (const sg of [1, -1]) {
        if (block) strip(block, A, B, sg * C.half, sg * C.strip, -0.008);
        const ls = [C.strip, ...C.ditch];
        const tone = TONES[Math.floor(hash01(e.id * 31 + Math.floor(A.s / 130), sg > 0 ? 71 : 72) * TONES.length)];
        const put = (l0, l1, y, col) => {
          const a = (R, l) => at(R, sg * Math.min(l, Math.max(C.strip, R.lim[sg])), y(R, l));
          const q = [a(A, l0), a(A, l1), a(B, l1), a(B, l0)];
          const n = sg > 0 ? [0, 1, 2, 3] : [1, 0, 3, 2];
          const v = n.map((k) => q[k]);
          // (right of the road seen along s: a, b, c, d wound so it faces up)
          const up = (v[1][2] - v[0][2]) * (v[2][0] - v[0][0]) - (v[1][0] - v[0][0]) * (v[2][2] - v[0][2]) >= 0;
          const w = up ? v : [v[1], v[0], v[3], v[2]];
          land.quad(w[0], w[1], w[2], w[3], ...w.map(uvG), col.length ? col : [1, 0, 0]);
          if (col.length || land.c.length < 18) return;
          // (F-48, the high land: [how light, how much field, the slope] at each corner: farFields.js)
          const C4 = w.map((p) => { const i = q.indexOf(p); return col.at(i === 0 || i === 3 ? l0 : l1, i < 2 ? A : B); });
          [0, 1, 2, 0, 2, 3].forEach((c, i) => C4[c].forEach((v, k) => (land.c[land.c.length - 18 + i * 3 + k] = v)));
        };
        const gy = (R, l) => e.groundY(R.s, e.mapped ? sg * l : l); // (the high land's two sides are not alike)
        if (e.mapped) {
          // F-48, the high land: its strip to where it lies on the map's ground, and a skirt down into that
          if (e.bridgeAt((A.s + B.s) / 2)) continue;
          const out = [...ls, 11, 15, 20, 25, CUT.out];
          const field = future ? { at: (l, R) => [l < 11 ? 0.93 : 1, Math.min(1, Math.max(0, (l - 11) / 12)), slopeAt(R, sg)] } : null;
          for (let j = 0; j + 1 < out.length; j++) put(out[j], out[j + 1], gy, field || (j < 4 ? [0.95, 1, 0.88] : tone));
          put(CUT.out, CUT.out + 3, (R, l) => gy(R, l) - (l > CUT.out ? 0.8 : 0), field || tone);
          const ka = e.ditchK(A.s, sg), kb = e.ditchK(B.s, sg), full = future ? 0 : 0.75;
          if (Math.max(ka, kb) > 0 && Math.min(ka, kb) >= full && Math.min(A.lim[sg], B.lim[sg]) > C.ditch[3]) {
            const [l0, l1, dy] = future ? [C.ditch[0] + 0.05, C.ditch[3] - 0.02, FAR_WATER_Y - NY] : [C.ditch[1] - 0.35, C.ditch[2] + 0.35, N_WATER_Y - NY];
            strip(bucket(future ? 'nWater' : 'ditch'), A, B, sg * l0, sg * l1, dy);
          }
          continue;
        }
        for (let j = 0; j + 1 < ls.length; j++) put(ls[j], ls[j + 1], gy, [0.95, 1, 0.88]);
        if (Math.min(e.rootD(A.s), e.rootD(B.s)) >= fieldFrom) {
          put(C.ditch[3], N_FIELD_OUT, () => N_FIELD_Y + lay, tone);
          put(N_FIELD_OUT, N_FIELD_OUT + 18, (R, l) => (l > N_FIELD_OUT ? -1.75 : N_FIELD_Y + lay), tone);
        }
        if (future) {
          // (it ends where the bed comes up through it)
          if (Math.max(A.k, B.k) > 0 && Math.min(A.lim[sg], B.lim[sg]) > C.ditch[3]) waterQuad(bucket('nWater'), at, A, B, sg * (C.ditch[0] + 0.05), sg * (C.ditch[3] - 0.02));
        } else if (A.k > 0.75 && B.k > 0.75 && Math.min(A.lim[sg], B.lim[sg]) > C.ditch[3]) {
          const w0 = sg * (C.ditch[1] - 0.35), w1 = sg * (C.ditch[2] + 0.35);
          groundQuad(bucket('ditch'), at(A, w0, N_WATER_Y), at(A, w1, N_WATER_Y), at(B, w1, N_WATER_Y), at(B, w0, N_WATER_Y), Z4);
        }
      }
    }
    // dashes: the edge lines of an N-80, the middle of a small road
    const dash = (l, w, len, period) => {
      for (let s = Math.ceil(s0 / period) * period; s < s1; s += period) {
        if (hill && Math.abs(s + len / 2 - hill.c) < HILL.wide) continue; // (the hill's road has its own)
        const a = { s, q: e.line.sample(s, {}), y: e.roadY(s) }, t = Math.min(s1, s + len);
        strip(mk, a, { s: t, q: e.line.sample(t, {}), y: e.roadY(t) }, l - w / 2, l + w / 2, 0.012);
      }
    };
    if (big) for (const sg of [1, -1]) dash(sg * 3.44, 0.12, 3, 6);
    else dash(0, 0.1, 3, 12);
    if (hill) this.hillRoad(part, e, hill, rows, s0, s1, future, asph);
    for (const b of e.bridges) if (b.s0 < s1 && b.s1 > s0) this.bridge(part, e, Math.max(s0, b.s0), Math.min(s1, b.s1));

    // reflector posts every 50 m, hectometre posts with the road's number
    // (F-48: the future's stand in every fourth gap between two planters)
    const white = bucket('turbine'), refl = bucket('reflector'), every = future ? 4 * PLANTER.every : 50;
    for (let s = Math.ceil(s0 / every) * every; s < s1; s += every) {
      if (hill && Math.abs(s - hill.c) < HILL.wide) continue; // (no posts on the hill's split road)
      const q = e.line.sample(s, {});
      for (const sg of [1, -1]) {
        let l = sg * (e.far && big ? NCLASS[e.cls].strip + 0.55 : C.strip + 0.55);
        if (e.gateFrom && sg > 0 && s > BAY.a0 && s < BAY.a1) l = Math.max(l, bayOuter(e, s) + 0.55); // (outside the lay-by)
        if (e.mapped && (e.railAt(s, sg) != null || (e.bays && bayOuter(e, s, sg)))) continue; // (the guardrail has its own)
        const g = e.groundY(s, l);
        const x = q.x - ox + q.nx * l, z = q.z - oz + q.nz * l;
        white.addGeo(new THREE.BoxGeometry(0.11, 1.0, 0.06), mat(x, g + 0.45, z, q.h));
        refl.addGeo(new THREE.BoxGeometry(0.07, 0.14, 0.08), mat(x, g + 0.78, z, q.h));
      }
    }
    if (big) {
      const s = i * NCHUNK + 100;
      if (s > s0 && s < s1) {
        const km = ((((e.seed >>> 3) % 300) * 100 + s) / 1000).toFixed(1).replace('.', ',');
        for (const dir of [1, -1]) if (!(e.bays && bayOuter(e, s + dir * 6, dir))) this.sign(part, e, s + dir * 6, dir, signLat(1), (future ? farHectoTex : hectoTex)(e.num, km), 0.36, 0.45, 0.95);
      }
    }
    // a sharp bend: the warning, its advisory speed and the red-and-white chevrons
    const has = (s) => s >= s0 && s < s1;
    if (e.mapped) this.farSigns(part, e, s0, s1, signLat);
    else for (const b of e.bends) {
      for (const dir of [1, -1]) {
        const s = dir > 0 ? b.s0 - 130 : b.s1 + 130;
        if (!has(s)) continue;
        const left = b.sign * dir > 0;
        this.sign(part, e, s, dir, signLat(1.4), warnTex(left ? 'left' : 'right'), 0.95, 0.86, 2.4);
        this.sign(part, e, s, dir, signLat(1.4), (future ? farAdviceTex : adviceTex)(b.kmh), 0.6, 0.6, 1.6, { post: false });
      }
      for (let s = b.s0 + 60, k = 0; s < b.s1 - 40; s += 45, k++) {
        if (!has(s)) continue;
        // on the outside: a curve to the left (sign > 0) has it on the right
        const dir = b.sign > 0 ? 1 : -1; // (the drivers who have the outside on their right)
        const x = signLat(1.1);
        this.sign(part, e, s, dir, x, chevronTex(-1), 0.7, 0.7, 1.0);
        this.sign(part, e, s, -dir, -x, chevronTex(1), 0.7, 0.7, 1.0, { post: false });
      }
    }
    // F-48 nroad C: the boards before the zip, 400 m and 150 m before it, on the right of each way
    if (hill) {
      const tex = mergeTex(future);
      for (const dir of [1, -1]) for (const back of [400, 150]) {
        const s = dir * (dir * hill.c + 20 - back);
        if (!has(s)) continue;
        const x = Math.abs(s - hill.c);
        const lat = x >= HILL.wide ? signLat(1.3) : hillRails(x, N_FIELD_OUT)[1] + 0.9;
        this.sign(part, e, s, dir, lat, tex, 1.35, 1.1, 2.2, { posts: 2 });
      }
    }
    // the limit, once you are on this road
    for (const [s, dir, node] of [[70, 1, e.a], [e.L - 70, -1, e.b]]) {
      if (has(s) && node.type !== 'aansluiting') this.sign(part, e, s, dir, signLat(1.3), future ? farLimitTex(C.limit) : speedSignTexture(C.limit, ''), 0.75, 1.12, 2.2);
    }
    // before a node: the triangle at 150 m, the blue board at 300 m
    for (const end of [0, 1]) {
      const node = end ? e.b : e.a, dir = end ? 1 : -1;
      const ring = node.type !== 'tjunction';
      const me = node.arms.find((a) => a.edge === e && a.end === end);
      if (!ring && me.role !== 'from') continue; // (the main road runs on past a T)
      // (at a motorway junction they stand before its bank)
      const [dw, db] = e.rootAt(end) ? [270, 330] : [150, 300];
      const w = end ? e.L - dw : dw, b = end ? e.L - db : db;
      if (has(w)) this.sign(part, e, w, dir, signLat(1.4), ring ? warnTex('ring') : giveWayTex(), 0.95, 0.86, 2.3);
      if (has(b)) this.sign(part, e, b, dir, NCLASS[e.cls].ditch[0] - 1.1, directionTex(this.entries(node, me, e), ring, future), 3.2, 2.4, 2.5, { posts: 2 });
    }
    const side = parallelOf(e);
    if (side) this.parallel(part, side, s0, s1, e.L, lay);
    if (e.gateFrom) this.layby(part, e, s0, s1);
    if (e.mapped) {
      this.guardrails(part, e, s0, s1);
      for (const b of e.bays || []) this.viewpoint(part, e, b, s0, s1);
    }
    this.plant(part, e, i, s0, s1, rng);
    if (future) this.planters(part, e, s0, s1);
    if (e.mapped) {
      for (const t of part.trees) t.own = true;
      // (none before a viewpoint: farFields.js)
      part.trees = part.trees.filter((t) => t.scale < 0.38 || !beforeView(e.mapped.map, t.x, t.y, t.z, 11 * t.scale));
    }
    return this.finish(part);
  }

  /**
   * F-48 nroad C: the road at the hill. Where k > 0 the two directions stand apart as two roads
   * of their own: pale concrete (asphalt in today's look) where they widen, the planted middle
   * between them, red lanes with their charge rail down the middle of each lane from x 200
   * inward (the future's look), the broken line between the lanes, the guardrails where you
   * are held (inner to x 250, outer to x 330), and the arrows on lane 1 after the middle.
   */
  hillRoad(part, e, hill, rows, s0, s1, future, asph) {
    const { bucket, ox, oz } = part;
    const c = hill.c, _q = {}, Z = [0, 0];
    const at = (R, l, y) => [R.q.x - ox + R.q.nx * l, y, R.q.z - oz + R.q.nz * l];
    const P = (R, l, dy = 0) => at(R, l, R.y + dy);
    const W = (s, l, dy) => {
      const q = e.line.sample(s, _q);
      return [q.x - ox + q.nx * l, e.roadY(s) + dy, q.z - oz + q.nz * l];
    };
    const flat = (b, P0, Q, R, S, uv, col) => {
      const ux = Q[0] - P0[0], uz = Q[2] - P0[2], vx = R[0] - P0[0], vz = R[2] - P0[2];
      if (uz * vx - ux * vz >= 0) b.quad(P0, Q, R, S, uv[0], uv[1], uv[2], uv[3], col);
      else b.quad(P0, S, R, Q, uv[0], uv[3], uv[2], uv[1], col);
    };
    const land = bucket('land', true), mk = bucket('marking'), steel = bucket('steel'), posts = bucket('post');
    const deck = future ? bucket('futDeckTop', true) : null;
    // (F-48 nroad D: the road inside the hill is the hill's own, in its own light)
    const under = (a, b = a) => future && Math.max(Math.abs(a - c), Math.abs(b - c)) <= HILL_BODY.deep + 1e-6;
    const uvG = (p) => [(p[0] + ox) / 7, -(p[2] + oz) / 7];
    const uvOf = (R, l) => (future ? slabUV(l - Math.sign(l) * R.rd.off * R.rd.k, R.s) : Z);
    const outer = (R) => R.rd.off + R.rd.w + 0.18, inner = (R) => R.rd.off - R.rd.w - 0.18;
    for (let r = 0; r + 1 < rows.length; r++) {
      const A = rows[r], B = rows[r + 1];
      if (A.rd.k === 0 && B.rd.k === 0) continue;
      if (under(A.s, B.s)) continue;
      for (const sg of [1, -1]) {
        const a0 = sg * outer(A), a1 = sg * inner(A), b0 = sg * outer(B), b1 = sg * inner(B);
        flat(asph, P(A, a0), P(A, a1), P(B, b1), P(B, b0), [uvOf(A, a0), uvOf(A, a1), uvOf(B, b1), uvOf(B, b0)]);
      }
      const ia = inner(A), ib = inner(B);
      if ((A.rd.k + B.rd.k) / 2 < 0.1) {
        flat(asph, P(A, ia), P(A, -ia), P(B, -ib), P(B, ib), [uvOf(A, ia), uvOf(A, -ia), uvOf(B, -ib), uvOf(B, ib)]);
      } else {
        const q = [P(A, ia), P(A, -ia), P(B, -ib), P(B, ib)];
        const up = (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) >= 0;
        const w = up ? q : [q[1], q[0], q[3], q[2]];
        land.quad(w[0], w[1], w[2], w[3], ...w.map(uvG), GREEN_MID);
      }
      if (deck && Math.max(Math.abs(A.s - c), Math.abs(B.s - c)) <= HILL.flat + 1e-6) {
        for (const sg of [1, -1]) for (const ln of [0, 1]) {
          const a = sg * (ln === 0 ? A.rd.lane0 : A.rd.lane1), b = sg * (ln === 0 ? B.rd.lane0 : B.rd.lane1), h = HILL.laneW / 2;
          flat(deck, P(A, a + sg * h, 0.008), P(A, a - sg * h, 0.008), P(B, b - sg * h, 0.008), P(B, b + sg * h, 0.008), [Z, Z, Z, Z], RED);
          flat(deck, P(A, a + 0.15, 0.02), P(A, a - 0.15, 0.02), P(B, b - 0.15, 0.02), P(B, b + 0.15, 0.02), [Z, Z, Z, Z], CHARGE);
        }
      }
    }
    // the broken line between the two lanes, where they stand apart
    for (const sg of [1, -1]) {
      const a = Math.max(s0, c - HILL.wide), b = Math.min(s1, c + HILL.wide);
      for (let d = Math.ceil(a / 6) * 6; d + 3 <= b; d += 6) {
        const ra = roadAt(e, d), rb = roadAt(e, d + 3);
        if (Math.min(ra.k, rb.k) < 0.85 || (future && d + 3 > c - HILL_BODY.deep && d < c + HILL_BODY.deep)) continue;
        const l0 = sg * ra.off, l1 = sg * rb.off;
        flat(mk, W(d, l0 - sg * 0.06, 0.014), W(d, l0 + sg * 0.06, 0.014), W(d + 3, l1 + sg * 0.06, 0.014), W(d + 3, l1 - sg * 0.06, 0.014), [Z, Z, Z, Z]);
      }
    }
    // the guardrails (where C.3 holds you) and their posts
    for (let r = 0; r + 1 < rows.length; r++) {
      const A = rows[r], B = rows[r + 1];
      const xA = Math.abs(A.s - c), xB = Math.abs(B.s - c);
      if (under(A.s, B.s)) continue;
      for (const [i, end] of [[0, HILL_RAIL.innerEnd], [1, HILL.wide]]) {
        if (xA > end || xB > end) continue;
        for (const sg of [1, -1]) {
          const la = sg * hillRails(xA, N_FIELD_OUT)[i], lb = sg * hillRails(xB, N_FIELD_OUT)[i];
          flat(steel, P(A, la, 0.45), P(A, la, 0.76), P(B, lb, 0.76), P(B, lb, 0.45), [Z, Z, Z, Z]);
        }
      }
    }
    for (let s = Math.ceil(s0 / 8) * 8; s < s1; s += 8) {
      const x = Math.abs(s - c);
      if (x > HILL.wide || under(s)) continue;
      const q = e.line.sample(s, {}), [inn, out] = hillRails(x, N_FIELD_OUT), y = e.roadY(s);
      for (const sg of [1, -1]) for (const [l, end] of [[inn, HILL_RAIL.innerEnd], [out, HILL.wide]]) {
        if (x > end) continue;
        posts.addGeo(new THREE.BoxGeometry(0.08, 0.8, 0.1), mat(q.x - ox + q.nx * sg * l, y + 0.38, q.z - oz + q.nz * sg * l, q.h));
      }
    }
    // the arrows on lane 1, from x 20 on after the middle (pointing to the zip)
    const arrow = (s, dir, l1) => {
      const a = 0.6, cs = Math.cos(a), sn = Math.sin(a);
      const A = (u, v) => W(s + dir * (u * cs - v * sn), l1 + dir * (u * sn + v * cs), 0.022);
      flat(mk, A(-1.5, -0.09), A(-1.5, 0.09), A(0.5, 0.09), A(0.5, -0.09), [Z, Z, Z, Z]);
      flat(mk, A(0.4, -0.36), A(0.4, 0.36), A(1.8, -0.01), A(1.8, 0.01), [Z, Z, Z, Z]);
    };
    for (const dir of [1, -1]) for (let x = 20; x <= 195; x += 25) {
      const s = c + dir * x;
      if (s < s0 || s >= s1 || under(s)) continue;
      arrow(s, dir, dir * roadAt(e, s).lane1);
    }
  }

  /** F-48, the high land: where a road goes over the guideway: its deck's sides and underside, the rails, and the piers. */
  bridge(part, e, a, b) {
    const { bucket, ox, oz } = part, edge = e.C.strip + DECK_OUT, conc = bucket('nConcrete'), steel = bucket('steel'), g = e.mapped.ground;
    const P = (s, l, dy) => {
      const q = e.line.sample(s, _p);
      return [q.x - ox + q.nx * l, e.roadY(s) + dy, q.z - oz + q.nz * l];
    };
    const both = (k, A, B, C, D) => { k.quad(A, B, C, D, ...Z4); k.quad(D, C, B, A, ...Z4); };
    for (let s = a; s < b - 0.01; s += 4) {
      const t = Math.min(b, s + 4);
      for (const sg of [1, -1]) {
        groundQuad(conc, P(s, sg * e.C.strip, -0.01), P(s, sg * edge, -0.01), P(t, sg * edge, -0.01), P(t, sg * e.C.strip, -0.01), Z4);
        both(conc, P(s, sg * edge, -0.01), P(t, sg * edge, -0.01), P(t, sg * edge, -1.2), P(s, sg * edge, -1.2));
        both(steel, P(s, sg * edge, 0.55), P(t, sg * edge, 0.55), P(t, sg * edge, 0.95), P(s, sg * edge, 0.95));
        const q = P(s, sg * edge, 0.45);
        bucket('post').addGeo(new THREE.BoxGeometry(0.1, 0.95, 0.1), mat(...q, e.line.sample(s, _p).h));
      }
      both(conc, P(s, -edge, -1.2), P(s, edge, -1.2), P(t, edge, -1.2), P(t, -edge, -1.2));
    }
    for (let s = Math.ceil(a / 24) * 24; s < b; s += 24) {
      const q = e.line.sample(s, {}), m = g.frame.map(q.x, q.z), top = e.roadY(s) - 1.2, foot = g.at(q.x, q.z) - 0.5;
      if (top - foot < 1.5 || g.around(m.x, m.z, 2).some((t) => t.d < 9)) continue; // (not on the guideway)
      conc.addGeo(new THREE.BoxGeometry(edge * 1.3, top - foot, 1.1), mat(q.x - ox, (top + foot) / 2, q.z - oz, q.h));
    }
  }

  /** F-48, the high land: the signs before steep stretches and sharp bends, and the chevrons in those. */
  farSigns(part, e, s0, s1, signLat) {
    const has = (s) => s >= s0 && s < s1, ends = 75;
    // (each `at` m before what it warns of, but on this road; none where there is no room)
    const before = (s, dir, at) => {
      const q = dir > 0 ? Math.max(ends, s - at) : Math.min(e.L - ends, s + at);
      return (s - q) * dir > 25 && has(q) ? q : null;
    };
    const bad = (s, dir) => e.bridgeAt(s) || bayOuter(e, s, dir) > 0;
    const put = (s, dir, tex, h, y, post = true) => {
      while (bad(s, dir)) s -= dir * 5;
      const rail = e.railAt(s, dir);
      this.sign(part, e, s, dir, rail != null ? rail + 0.5 : signLat(1.4), tex, h * 1.1, h, y, { post });
    };
    for (const g of steepOf(e)) for (const dir of [1, -1]) {
      const s = before(dir > 0 ? g.s0 : g.s1, dir, 150);
      if (s != null) put(s, dir, slopeTex(g.sign * dir > 0, g.pct), 0.86, 2.3);
    }
    for (const dir of [1, -1]) for (const g of bendGroups(e, dir)) {
      const s = before(g.from, dir, g.own ? 90 : 130);
      if (s == null) continue;
      const side = g.sign * dir > 0 ? 'left' : 'right';
      put(s, dir, (g.n > 1 ? windingTex : warnTex)(side), 0.86, 2.4);
      put(s, dir, farAdviceTex(g.kmh), 0.6, 1.6, false);
    }
    for (const b of e.bends) {
      if (b.kmh > 60) continue;
      const every = b.kmh <= 40 ? 9 : b.kmh <= 50 ? 14 : 22, n = Math.max(2, Math.round((b.s1 - b.s0) / every));
      for (let k = 0; k <= n; k++) {
        const s = b.s0 + ((b.s1 - b.s0) * k) / n;
        if (!has(s)) continue;
        // on the outside: a curve to the left (sign > 0) has it on the right
        const dir = b.sign > 0 ? 1 : -1;
        if (bad(s, dir)) continue;
        const rail = e.railAt(s, dir), x = rail != null ? rail + 0.45 : signLat(1.1);
        this.sign(part, e, s, dir, x, chevronTex(-1), 0.7, 0.7, 1.1);
        this.sign(part, e, s, -dir, -x, chevronTex(1), 0.7, 0.7, 1.1, { post: false });
      }
    }
  }

  /** F-48, the high land: the guardrails where the land falls away (nroad.js RAIL says where, and holds the car there). */
  guardrails(part, e, s0, s1) {
    const { bucket, ox, oz } = part, steel = bucket('steel'), lat = e.C.strip + RAIL.out;
    for (const sg of [1, -1]) for (const r of e.railsOn(sg)) {
      const a = Math.max(s0, r.s0), b = Math.min(s1, r.s1);
      if (b <= a) continue;
      // (it goes down into the verge at its ends)
      const P = (s, dl, up) => {
        const q = e.line.sample(s, _p), down = 0.75 * (1 - Math.min(1, Math.min(s - r.s0, r.s1 - s) / 8)), l = sg * (lat + dl);
        return [q.x - ox + q.nx * l, e.roadY(s) + up - down, q.z - oz + q.nz * l];
      };
      for (let s = a; s < b - 0.01; s += 4) {
        const t = Math.min(b, s + 4);
        // (a rail with a fold in it, seen from both sides)
        for (const [d0, u0, d1, u1] of [[0, 0.76, -0.05, 0.68], [-0.05, 0.68, 0.02, 0.6], [0.02, 0.6, -0.05, 0.52], [-0.05, 0.52, 0, 0.44]]) {
          const q = [P(s, d0, u0), P(t, d0, u0), P(t, d1, u1), P(s, d1, u1)];
          steel.quad(...q, ...Z4);
        }
        const q = P(s, 0.1, 0.32);
        bucket('post').addGeo(new THREE.BoxGeometry(0.07, 0.85, 0.1), mat(...q, _p.h));
      }
      for (let s = Math.ceil(a / 40) * 40; s < b; s += 40) bucket('reflector').addGeo(new THREE.BoxGeometry(0.05, 0.12, 0.07), mat(...P(s, -0.03, 0.84), _p.h));
    }
  }

  /** F-48, the high land: a viewpoint's lay-by: its asphalt and edge line, a low wall on the side of the view, a bench behind it and a P sign. */
  viewpoint(part, e, b, s0, s1) {
    const a = Math.max(s0, b.c - BAY_HALF), z1 = Math.min(s1, b.c + BAY_HALF);
    const { bucket, ox, oz } = part, C = e.C, { sg } = b;
    const P = (s, l, dy) => {
      const q = e.line.sample(s, _p);
      return [q.x - ox + q.nx * sg * l, e.roadY(s) + dy, q.z - oz + q.nz * sg * l];
    };
    const both = (k, ...q) => { k.quad(...q, ...Z4); k.quad(q[3], q[2], q[1], q[0], ...Z4); };
    const wall0 = b.c - BAY_HALF + BAY.taper - 4, wall1 = b.c + BAY_HALF - BAY.taper + 4, wl = BAY.hi + 0.3;
    for (let s = a; s < z1 - 0.01; s += 5) {
      const t = Math.min(z1, s + 5), oA = Math.max(C.strip, bayOuter(e, s, sg)), oB = Math.max(C.strip, bayOuter(e, t, sg)), in0 = C.strip - 0.05;
      groundQuad(bucket('nConcreteX'), P(s, in0, 0.003), P(s, oA, 0.003), P(t, oB, 0.003), P(t, in0, 0.003), [slabUV(in0, s), slabUV(oA, s), slabUV(oB, t), slabUV(in0, t)]);
      if (oA > C.strip + 0.35 && oB > C.strip + 0.35) {
        groundQuad(bucket('marking'), P(s, oA - 0.16, 0.015), P(s, oA - 0.04, 0.015), P(t, oB - 0.04, 0.015), P(t, oB - 0.16, 0.015), Z4);
        both(bucket('nConcrete'), P(s, oA, 0.003), P(t, oB, 0.003), P(t, oB, -0.6), P(s, oA, -0.6));
      }
    }
    // the wall, 0.55 m high: to sit on, and low enough to look over from the car
    for (let s = Math.max(s0, wall0); s < Math.min(s1, wall1) - 0.01; s += 5) {
      const t = Math.min(s1, wall1, s + 5), W = bucket('nConcrete');
      both(W, P(s, wl, 0.55), P(t, wl, 0.55), P(t, wl, -0.5), P(s, wl, -0.5));
      both(W, P(s, wl + 0.4, 0.55), P(t, wl + 0.4, 0.55), P(t, wl + 0.4, -0.9), P(s, wl + 0.4, -0.9));
      groundQuad(W, P(s, wl, 0.55), P(s, wl + 0.4, 0.55), P(t, wl + 0.4, 0.55), P(t, wl, 0.55), Z4);
      for (const c of [wall0, wall1]) if (Math.abs(s - c) < 0.01 || Math.abs(t - c) < 0.01) both(W, P(c, wl, 0.55), P(c, wl + 0.4, 0.55), P(c, wl + 0.4, -0.9), P(c, wl, -0.9));
    }
    for (const at of [b.c - 32, b.c + 18]) {
      if (at < s0 || at >= s1) continue;
      const l = wl + 2, q = e.line.sample(at, {}), g = e.groundY(at, sg * l), h = q.h, o = [q.x - ox + q.nx * sg * l, q.z - oz + q.nz * sg * l];
      const box = (w, t, d, up, out) => bucket(up > 0.5 || t < 0.1 ? 'benchWood' : 'nConcrete').addGeo(new THREE.BoxGeometry(d, t, w), mat(o[0] + q.nx * sg * out, g + up, o[1] + q.nz * sg * out, h));
      box(1.9, 0.07, 0.42, 0.45, 0);
      box(1.9, 0.34, 0.06, 0.74, -0.22);
      for (const k of [-0.7, 0.7]) bucket('nConcrete').addGeo(new THREE.BoxGeometry(0.4, 0.6, 0.12), mat(o[0] + q.tx * k, g + 0.12, o[1] + q.tz * k, h));
    }
    for (const [back, w] of [[BAY_HALF + 6, 0.85], [BAY_HALF + 290, 0.85]]) {
      const s = b.c - sg * back;
      if (s >= s0 && s < s1 && s > 80 && s < e.L - 80) {
        const rail = e.railAt(s, sg);
        this.sign(part, e, s, sg, rail != null ? rail + 0.6 : Math.min(C.strip + 1.4, C.ditch[0] - 0.25), viewTex(back > BAY_HALF + 50 ? '300' : ''), w, w, 2.1);
      }
    }
  }

  /** F-48: the future's planters between the road and the water, every 15 m; none where the ditch gives out before a node. */
  planters(part, e, s0, s1) {
    const { bucket, ox, oz, trees } = part, lat = e.C.strip, { every, len, w, h } = PLANTER;
    const hill = hillOf(e);
    const at = (s, l, up) => {
      const q = e.line.sample(s, _p);
      return [q.x - ox + q.nx * l, e.roadY(s) + up, q.z - oz + q.nz * l];
    };
    for (let k = Math.ceil((s0 - (every - len) / 2) / every); ; k++) {
      const s = k * every + (every - len) / 2;
      if (s >= s1) break;
      if (Math.min(e.ditchK(s), e.ditchK(s + len)) < 0.6) continue;
      // (F-48 nroad C: at the hill they stand only in the planted middle between the two roads)
      if (hill && (Math.abs(s - hill.c) > 244 || Math.abs(s + len - hill.c) > 244)) continue;
      if (hill && s < hill.c + HILL_BODY.deep + 2 && s + len > hill.c - HILL_BODY.deep - 2) continue; // (and not in the hill itself)
      for (const sg of [1, -1]) {
        if (Math.min(fieldLimit(e, s, sg), fieldLimit(e, s + len, sg)) < lat + w) continue;
        const seed = (e.seed ^ Math.imul(k * 2 + (sg > 0 ? 1 : 0) + 5, 0x9e3779b1)) >>> 0;
        buildPlanter(bucket('nFlora', true), bucket('nBloom', true), at, s, lat, sg, seed);
        for (let i = 0; i < BUSHES; i++) {
          const x = s + 0.7 + (i * (len - 1.4)) / (BUSHES - 1), [size, rot] = bushAt(seed % 9973, i);
          // (cut low where a sign stands behind it)
          const low = part.signs.some(([q, dir]) => dir === sg && Math.abs(q - x) < 14);
          const p = at(x, sg * (lat + w / 2 + (hash01(seed % 9973, i) - 0.5) * 0.3), h - 0.12);
          trees.push({ x: p[0] + ox, y: p[1], z: p[2] + oz, kind: 'bush', scale: low ? 0.17 : size, shade: 1.5, rot });
        }
      }
    }
  }

  /** The parallel road's piece in this chunk (its corners and drives with the chunk they start in), and the yards at its ends. */
  parallel(part, side, s0, s1, L, lay) {
    const { bucket, ox, oz } = part;
    const { pts, sg, lat } = side, e = side.edge;
    const y = N_FIELD_Y + 0.05, E = pavementEdge(), W = PARALLEL.half;
    const future = this.future(e), asph = bucket(future ? 'nConcreteX' : 'asphalt'), block = bucket('grassBlock');
    const has = (s) => { const t = Math.min(side.s1, Math.max(side.s0, s)); return t >= s0 && t < s1; };
    const at = (p, r, dy) => [p.x - ox - Math.cos(p.h) * r, y + dy, p.z - oz + Math.sin(p.h) * r];
    for (let i = 0; i + 1 < pts.length; i++) {
      const A = pts[i], B = pts[i + 1];
      if (!has((A.s + B.s) / 2)) continue;
      const put = (b, l0, l1, dy, uv) => groundQuad(b, at(A, l0, dy), at(A, l1, dy), at(B, l1, dy), at(B, l0, dy), uv);
      const u = (l) => 0.5 + l / (2 * E);
      if (future) put(asph, -W, W, 0, [slabUV(-W, A.q), slabUV(W, A.q), slabUV(W, B.q), slabUV(-W, B.q)]);
      else put(asph, -W, W, 0, [[u(-W), A.q / 16], [u(W), A.q / 16], [u(W), B.q / 16], [u(-W), B.q / 16]]);
      for (const k of [1, -1]) put(block, k * W, k * (W + 0.5), -0.02, Z4);
    }
    for (const [s, back] of [[side.s0 - PARALLEL.turn, -1], [side.s1 + PARALLEL.turn, 1]]) {
      if (!has(s)) continue;
      // the yard the road comes out of: a farm just past its end, and trees round it
      const rng = mulberry32((e.seed ^ (back > 0 ? 0x7a3d : 0x19c5)) >>> 0), tip = lat + PARALLEL.turn + PARALLEL.drive;
      const add = (as, l, kind, scale, shade = 1) => {
        if (Math.abs(l) > fieldLimit(e, as, sg) - 3) return;
        const q = e.line.sample(as, {});
        part.trees.push({ x: q.x + q.nx * l, z: q.z + q.nz * l, y: e.groundY(as, l) - 0.03, kind, scale, shade, rot: rng() * 6.28 });
      };
      this.sc.farm(s, sg * (tip + 14), rng, null, bucket, () => {}, e.line, ox, oz);
      for (let k = 0; k < 5; k++) for (const w of [1, -1]) {
        add(s + w * (3.4 + rng()), sg * (tip - 26 + k * 6), 'bush', 0.9 + rng() * 0.4);
        if (k % 2) add(s + w * (5.5 + rng() * 2), sg * (tip - 24 + k * 6), 'ash', 0.6 + rng() * 0.3);
      }
    }
  }

  entries(node, me, e) {
    if (node.type === 'aansluiting') {
      const j = e.root.j, sg = e.root.sg;
      // from the N-road the on-ramp of this side is on the right, the bridge is straight on
      return [
        { rel: -Math.PI / 2, num: j.route, place: j.place[sg > 0 ? 0 : 1] },
        { rel: 0, num: null, place: 'Over de A-weg'.replace('A-weg', j.route) },
      ];
    }
    return node.arms.filter((a) => a !== me).map((a) => ({ rel: wrapAngle(a.h - me.h - Math.PI), ...node.armSign(a) }));
  }

  /** F-89 C.6: the lay-by of B.5 (asphalt, a white edge line, a strip of bank under it) and its P sign. */
  layby(part, e, s0, s1) {
    if (s1 <= BAY.a0 || s0 >= BAY.a1) return;
    const { bucket, ox, oz } = part, C = e.C;
    const bayB = bucket('nConcreteX'), mk = bucket('marking');
    const a = Math.max(s0, BAY.a0), b = Math.min(s1, BAY.a1);
    const cuts = [a, b, ...([BAY.t0, BAY.t1].filter((s) => s > a && s < b))].sort((p, q) => p - q);
    const rows = [];
    for (let k = 0; k + 1 < cuts.length; k++) {
      const from = cuts[k], to = cuts[k + 1];
      for (let s = from; s < to - 1e-6; s += 5) rows.push(s);
    }
    rows.push(b);
    const P = (s, l, y) => {
      const q = e.line.sample(s, {});
      return [q.x - ox + q.nx * l, y, q.z - oz + q.nz * l];
    };
    for (let r = 0; r + 1 < rows.length; r++) {
      const sA = rows[r], sB = rows[r + 1];
      const outA = bayOuter(e, sA), outB = bayOuter(e, sB);
      // (the asphalt from the road's edge out to the bay's outer edge)
      if (outA > C.strip + 0.02 || outB > C.strip + 0.02) {
        const in0 = C.strip - 0.05, yA = e.roadY(sA) + 0.003, yB = e.roadY(sB) + 0.003;
        const oA = Math.max(C.strip - 0.05, outA), oB = Math.max(C.strip - 0.05, outB);
        groundQuad(bayB, P(sA, in0, yA), P(sA, oA, yA), P(sB, oB, yB), P(sB, in0, yB),
          [slabUV(in0, sA), slabUV(oA, sA), slabUV(oB, sB), slabUV(in0, sB)]);
        // (the outer white line, and the bank down to the field)
        if (outA > C.strip + 0.35 && outB > C.strip + 0.35) {
          groundQuad(mk, P(sA, outA - 0.14, yA + 0.012), P(sA, outA - 0.02, yA + 0.012), P(sB, outB - 0.02, yB + 0.012), P(sB, outB - 0.14, yB + 0.012), Z4);
          bayB.quad(P(sA, outA, yA), P(sA, outA, N_FIELD_Y), P(sB, outB, N_FIELD_Y), P(sB, outB, yB), Z4[0], Z4[0], Z4[0], Z4[0]);
        }
      }
    }
    // the P sign beside the bay, facing drivers on their way in
    const sp = 245;
    if (e.gateFrom && sp >= s0 && sp < s1) this.sign(part, e, sp, 1, BAY.hi + 1.4, parkingTex(), 0.85, 0.85, 2.0);
  }

  /** Rows of trees (always where a road is cut off out of sight), hedges, far clumps and farms. */
  plant(part, e, i, s0, s1, rng) {
    const { trees } = part;
    const C = e.C, future = this.future(e);
    // (F-48: where the hill, its water and its walkway stand)
    const hill = future ? hillOf(e) : null, face = hill ? hillFace(e) : 1;
    const taken = (s, lat, r) => !!hill && hillTakes(face * lat, -face * (s - hill.c), r);
    // (where the road lies split round the hill, in either look, the rows stand outside it)
    const split = hillOf(e), clear = (s) => {
      const rd = split && Math.abs(s - split.c) < HILL.wide ? roadAt(e, s) : null;
      return rd && rd.k > 0 ? rd.off + rd.w + 2 : 0;
    };
    const add = (s, lat, kind, scale, shade = 1) => {
      if (Math.abs(lat) < clear(s)) return;
      if (future) {
        if (kind === 'reed') return;
        if (kind === 'ash') scale *= 0.8; // (an oak where a slim tree stood)
        kind = roundKind(kind);
      }
      if (s < 0 || s > e.L || Math.abs(lat) > Math.min(fieldLimit(e, s, Math.sign(lat)), N_FIELD_OUT) - 3) return;
      if (taken(s, lat, 3)) return;
      const q = e.line.sample(s, {});
      trees.push({ x: q.x + q.nx * lat, z: q.z + q.nz * lat, y: e.groundY(s, lat) - 0.03, kind, scale, shade, rot: rng() * 6.28 });
    };
    const farms = !e.mapped; // (F-48: a farm stands on level ground; build D puts them on the slopes)
    const side = parallelOf(e);
    for (const sg of [1, -1]) {
      // (its trees stand behind the parallel road)
      const beside = (s) => !!side && side.sg === sg && s > side.s0 - PARALLEL.turn - 6 && s < side.s1 + PARALLEL.turn + 6;
      const past = side ? side.lat + PARALLEL.half + 0.4 : 0;
      const r = hash01(e.id * 53 + i, sg > 0 ? 81 : 82);
      const kind = hash01(e.id, 83) < 0.45 ? 'poplar' : hash01(e.id, 84) < 0.5 ? 'oak' : 'ash';
      const row = r < 0.32;
      for (let s = Math.ceil(s0 / 8) * 8; s < s1; s += 8) {
        const out = Math.max(beside(s) ? past : C.ditch[3], clear(s), clear(s + 8));
        if (side && side.sg === sg && (Math.abs(s - side.s0 + PARALLEL.turn) < 5 || Math.abs(s - side.s1 - PARALLEL.turn) < 5)) continue; // (its corner)
        if (covered(e, s) && future) {
          // (broad crowns close the row three in four, with a bush under the gap; the planters' green stands before it)
          if ((s / 8) % 4 !== 3) add(s + rng() * 1.5, sg * (out + 2.4), 'oak', 0.95 + rng() * 0.25);
          if ((s / 8) % 2 === 1) add(s + 4 + rng() * 2, sg * (out + 4.5 + rng() * 2), 'bush', 1.3 + rng() * 0.4, 0.92);
        } else if (covered(e, s)) {
          add(s + rng() * 1.5, sg * (out + 2.2), 'poplar', 0.95 + rng() * 0.3);
          add(s + 3 + rng() * 2, sg * (out + 5.5 + rng() * 2), rng() < 0.5 ? 'ash' : 'bush', 0.8 + rng() * 0.4, 0.92);
          add(s + 5, sg * (out + 1.4 + rng()), 'bush', 0.9 + rng() * 0.4);
        } else if (row && (s / 8) % 2 === 0) add(s, sg * (out + 2.4), kind, 0.8 + rng() * 0.25);
        else if (r > 0.8 && rng() < 0.5) add(s + rng() * 5, sg * (out + 0.6), 'reed', 0.7 + rng() * 0.5);
      }
      const mid = (s0 + s1) / 2;
      if (mid < 200 || mid > e.L - 200 || e.rootD(mid) < fieldFar(e)) continue;
      if (hash01(e.id * 59 + i, sg > 0 ? 85 : 86) < 0.16) {
        const lat = sg * (52 + rng() * 45);
        if (farms && !taken(mid, lat, 40)) this.sc.farm(mid, lat, rng, null, part.bucket, (s, l, k, sc) => add(s, l, k, sc), e.line, part.ox, part.oz);
      } else if (rng() < 0.6) {
        const lat = sg * (80 + rng() * 95), n = 4 + Math.floor(rng() * 9);
        for (let k = 0; k < n; k++) add(s0 + 20 + k * 9 + rng() * 5, lat + (rng() - 0.5) * 9, rng() < 0.6 ? 'oak' : 'ash', 0.75 + rng() * 0.45, 0.93);
      }
    }
  }

  // ---------------------------------------------------------------- a node
  buildNode(key, n) {
    const dy = n.y - NY; // (F-48, the high land: the whole of it at its own level)
    const part = this.begin(key, n.x, n.z, dy);
    const { bucket } = part;
    const c = { x: 0, y: NY, z: 0 };
    const grass = n.hub && this.future(n) ? bucket('farLand', true) : bucket('grass'), mk = bucket('marking');
    // the ground under it, falling to the field between the arms
    const N = 48;
    const at = (r, a, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
      const uv = (p) => [(p[0] + n.x) / 7, -(p[2] + n.z) / 7];
      const q = [at(0, 0, NY - 0.12), at(34, a0, NY - 0.12), at(34, a1, NY - 0.12), at(0, 0, NY - 0.12)];
      groundQuad(grass, ...q, q.map(uv), VERGE);
      const r = [at(34, a0, NY - 0.12), at(46, a0, N_FIELD_Y - 0.06), at(46, a1, N_FIELD_Y - 0.06), at(34, a1, NY - 0.12)];
      groundQuad(grass, ...r, r.map(uv), VERGE);
      if (n.hub) for (const [r0, r1] of [[46, 50], [50, 55], [55, CUT.hubOut], [CUT.hubOut, CUT.hubOut + 3]]) {
        const p = [[r0, a0], [r1, a0], [r1, a1], [r0, a1]].map(([d, a]) => {
          const x = Math.sin(a) * d, z = Math.cos(a) * d;
          return [x, hubGroundY(n, n.x + x, n.z + z) - dy - 0.06 - (d > CUT.hubOut ? 0.8 : 0), z];
        });
        groundQuad(grass, ...p, p.map(uv), r0 < 55 ? VERGE : FIELD);
      }
    }
    const ring = n.type === 'roundabout', future = this.future(n);
    if (ring) {
      drawRing(bucket, c, n.arms.map((a) => ({ h: a.h, half: a.edge.C.half, off: a.edge.C.off, inn: true, island: true, to: NODE_R })), future ? { road: FAR_ROAD } : {});
      if (future) plantIsland(bucket('nFlora', true), bucket('nBloom', true), c, n.seed);
    }
    for (const a of n.arms) {
      const P = armPoint(c, a.h), C = a.edge.C, big = a.edge.cls === 'N-80';
      const minorT = !ring && a.role === 'from';
      if (!ring) armAsphalt(bucket, P, (d) => mouthAt(n, a, d), minorT ? 3 : 0, NODE_R, minorT ? NY - 0.004 : NY, future ? FAR_ROAD : undefined);
      const from = ring ? 32 : minorT ? 8.6 : 0;
      const q = (d0, d1, t0, t1, b = mk, y = NY + 0.012) => groundQuad(b, P(d0, t0, y), P(d0, t1, y), P(d1, t1, y), P(d1, t0, y), Z4);
      if (big && !ring) {
        // (open to turning cars across the mouth of the small road)
        for (const t of [-0.35, 0.35]) q(9, NODE_R, t - 0.05, t + 0.05);
        q(9, NODE_R, -0.3, 0.3, bucket('nGreen'), NY + 0.006);
        for (let d = 0.5; d < 9; d += 2) q(d, d + 1, -0.05, 0.05);
      } else if (minorT) for (let d = from + 2; d < NODE_R - 3; d += 6) q(d, d + 3, -0.05, 0.05);
      if (minorT) teeth(bucket, P, 7, 0.25, mouthAt(n, a, 7.2) - 0.8 - (T_CORNER > 0 ? 1.2 : 0), NY + 0.014, future);
      for (const sg of [1, -1]) {
        // the edge lines, along the flare
        if (big) for (let d = ring ? 26 : 12; d < NODE_R - 1; d += 6) q(d, d + 3, sg * 3.44 - 0.06, sg * 3.44 + 0.06);
      }
      // give way: the sign on the right of the line, and on the island
      if (ring || minorT) {
        const hd = a.h + Math.PI;
        const spots = ring ? [[RING.rOuter + 2.2, C.half + 2.4], [RING.rOuter + 3, 0]] : [[9, C.half + 5]];
        for (const [d, t] of spots) {
          const p = P(d, t, NY);
          bucket('post').addGeo(new THREE.CylinderGeometry(0.045, 0.045, 2.7, 6), mat(p[0], NY + 1.3, p[2], 0));
          const put = (tex, w, h, y) => {
            this.sc.signMesh(part.group, part, tex, w, h, p[0] - Math.sin(hd) * 0.07, NY + y, p[2] - Math.cos(hd) * 0.07, hd + Math.PI, 0.3).material.alphaTest = 0.5;
          };
          put(giveWayTex(), 0.85, 0.77, 2.3);
          if (ring) put(ringPlateTex(), 0.6, 0.6, 1.55);
        }
      }
    }
    if (ring) {
      // the middle of the island: a low hedge and a few trees, so you look round it, not across
      const rng = mulberry32(n.seed ^ 0x51ed);
      const k = rng() < 0.5 && !future ? 'ash' : 'oak';
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * 6.283, r = 4.5 + rng() * 2.5;
        part.trees.push({ x: n.x + Math.sin(a) * r, z: n.z + Math.cos(a) * r, y: NY + 0.1, kind: 'bush', scale: 0.5 + rng() * 0.25, shade: 1, rot: rng() * 6.28 });
      }
      for (let i = 0; i < 2; i++) part.trees.push({ x: n.x + rng() * 3 - 1.5, z: n.z + i * 4 - 2, y: NY + 0.1, kind: k, scale: 0.6 + rng() * 0.2, shade: 1, rot: rng() * 6.28 });
    }
    if (n.hub) for (const t of part.trees) Object.assign(t, { y: t.y + dy, own: true });
    return this.finish(part);
  }
}
const _t = {}, _p = {}, NONE = { at: [], hill: null };
const VERGE = [0.96, 0, 0], FIELD = [1, 0.6, 0.2]; // (farFields.js: [how light, how much field, the slope])
