// F-89 builds C and E, and F-48 the high land, build E: the guideway as you see it, from its lines on the far
// land's map (guideMap.js), wherever you are: on it, on an N-road or on the motorway. Chunks of 200 m, streamed
// round you: the deck, what carries it, the signs, the gatehouses and what there is to see (shapes:
// guidewaySights.js). Further off it is drawn simply (guidewayFar.js). View only: nothing here is read by the sim.
import * as THREE from 'three';
import { GeoBuilder, mat } from './geo.js';
import { GW } from './guideMap.js';
import { bankOf, namesAt } from './guideway.js';
import { Carry, HALF_GIRDER, LOW, STEP } from './guidewayFar.js';
import { RED, CHARGE } from './futureScenery.js';
import { slabUV } from './futureNroad.js';
import { NY, N_FIELD_Y } from './nroad.js';
import { wayName } from './ride.js';
import { SIGHT, airlinerAt, sightsOf } from './rideSights.js';
import { guidewayMaterials, pierGeo, pillarGeo, buildPortal, gatehousePieces, buildSight } from './guidewaySights.js';
import { directionTex } from './nroadScenery.js';
import { FAR_Y } from './land.js';
import { hash01 } from './util.js';
import { carPose, carIndicator, carSpeed, CHAIN_BODIES } from './chains.js';

const CHUNK = 200; // m of a line a piece
export const NEAR = { seen: 1400, gone: 1550 }; // m from you: so far the line is drawn whole
const SHADOW = new Set(['post', 'steel', 'building', 'dark', 'gwConcrete']);
const Z4 = [[0, 0], [0, 0], [0, 0], [0, 0]];
// the deck's cross-section, left to right and round: slab, kerbs (0.45 high, 0.25 wide), 0.5 thick
const H = GW.half, DECK_LOOP = [[-H, 0.45], [-2.05, 0.45], [-2.05, 0], [2.05, 0], [2.05, 0.45], [H, 0.45], [H, -GW.deckT], [-H, -GW.deckT], [-H, 0.45]];
const ROUND = DECK_LOOP.map((_, i) => DECK_LOOP.slice(1, i + 1).reduce((d, p, k) => d + Math.hypot(p[0] - DECK_LOOP[k][0], p[1] - DECK_LOOP[k][1]), 0)); // m round it, for the picture
const LANES = [[-1.75, 1.75, GW.lane, RED], [-0.15, 0.15, GW.lane + 0.01, CHARGE]];
const LAMPS = 15, PORTAL = 12; // m between the lamps in the kerb; the portal stands this far before its node
const UVS = [0.42, 0.2];

/** How weathered a piece is: patches some 15 m long, a little darker or warmer than the next. */
const weather = (x, z) => {
  const k = 0.86 + 0.16 * hash01(Math.floor(x / 15) * 31 + Math.floor(z / 15), 452), w = 0.02 * hash01(Math.floor(x / 15), 453);
  return [k + w, k, k - w * 2];
};
/** A point of a row's cross-section, banked round its middle. */
const pt = (row, lat, dy) => {
  const lw = lat * row.cb - dy * row.sb, uw = lat * row.sb + dy * row.cb;
  return [row.x + row.nx * lw, row.y + uw, row.z + row.nz * lw];
};

export class GuidewayView {
  constructor(scene, scenery) {
    this.scene = scene;
    this.sc = scenery;
    if (!scenery.M.gwConcrete) guidewayMaterials(scenery.M);
    this.map = null; // the far land's map (farRoads.js) all this is made from
    this.parts = new Map(); // key -> part
    this.flown = null; // the edge whose airliner has come over
    this.callAir = null; // ...and the edge it should come over now: main.js sends it
    this.mode = null;
  }

  // ------------------------------------------------------------------ what there is, once
  open(map) {
    for (const [k, part] of this.parts) this.drop(k, part);
    this.map = map;
    this.carry = map && (map.carry ||= new Carry(map));
    this.pieces = []; // { key, kind, x, z, r, ... }: everything there is to draw
    if (!map) return;
    const { guide } = map, of = new Map();
    this.lines = this.carry.lines.map((e) => ({ ...e, open: [] }));
    for (const e of this.lines) of.set(e.line, e);
    for (const e of this.lines) for (const b of e.at) of.get(b.line).open.push(b.open);
    for (const e of this.lines) {
      const n = Math.ceil(e.line.L / CHUNK), p = {};
      e.marks = [];
      for (let i = 0; i < n; i++) {
        const s0 = i * CHUNK, s1 = Math.min(e.line.L, s0 + CHUNK);
        e.line.sample((s0 + s1) / 2, p);
        this.pieces.push({ key: `e:${e.id}:${i}`, kind: 'deck', e, s0, s1, x: p.x, z: p.z, r: CHUNK / 2 });
      }
    }
    // the boards 2,000 and 1,000 m before a node, and the portal at it
    for (const D of Object.values(guide.dirs)) {
      const nodes = [{ type: 'split', id: 'main', s: D.split }, ...guide.gates.filter((g) => g.dir === D.dir).map((g) => ({ type: 'off', id: g.off.on, s: g.off.s, gate: g }))];
      for (const node of nodes) {
        const names = namesAt(guide, D.dir, node), way = node.gate && wayName(map.wayOff(node.gate.id));
        const entries = node.gate ? [{ rel: 0, num: null, place: names.on }, { rel: -0.35, ...way }] : [{ rel: 0.2, num: null, place: names.left }, { rel: -0.2, num: null, place: names.right }];
        const { marks } = of.get(D[node.id]);
        for (const back of [2000, 1000, PORTAL]) if (node.s > back) marks.push({ s: node.s - back, portal: back === PORTAL, entries });
      }
    }
    for (const g of guide.gates) this.pieces.push({ key: `h:${g.id}`, kind: 'gatehouse', gate: g, x: g.x, z: g.z, r: 20 });
    this.sights = sightsOf(map);
    for (const v of this.sights) this.pieces.push({ key: `v:${v.id}`, kind: 'sight', sight: v, x: v.x, z: v.z, r: 0, seen: SIGHT.seen, gone: SIGHT.gone });
  }

  // ------------------------------------------------------------------ streaming
  /** map: the far land's (null: you are not there); ride: yours, or null. */
  update(map, ride, p, budget = 1) {
    if (map !== this.map) this.open(map);
    if (!map) return;
    const todo = [];
    for (const q of this.pieces) {
      const d = Math.hypot(q.x - p.x, q.z - p.z) - q.r, had = this.parts.get(q.key);
      if (had) {
        if (d > (q.gone || NEAR.gone)) this.drop(q.key, had);
      } else if (d < (q.seen || NEAR.seen)) todo.push([q, d * (q.seen ? 0.5 : 1)]);
    }
    todo.sort((a, b) => a[1] - b[1]);
    for (const [q] of todo.slice(0, budget)) this.parts.set(q.key, this.build(q));
    for (const part of this.parts.values()) if (part.sail) part.sail(this.sc.time);
    if (this.mode !== this.sc.mode) {
      this.mode = this.sc.mode;
      for (const part of this.parts.values()) this.light(part);
    }
    // E.3: an airliner comes over some of the edges you ride
    const E = ride && ride.edge, s = E && airlinerAt(E);
    if (s != null && this.flown !== E.seed && ride.s >= s && ride.s < s + 300) {
      this.flown = E.seed;
      this.callAir = { line: E.line, s: ride.s };
    }
  }

  /** What the gaze can turn to: [{ id, x, y, z }] in the world. */
  targets(p) {
    const out = [];
    for (const v of (this.map && this.sights) || []) if (Math.hypot(v.x - p.x, v.z - p.z) < SIGHT.look && this.parts.has(`v:${v.id}`)) out.push({ id: v.id, x: v.x, y: v.y + (v.kind === 'turbines' ? 60 : 12), z: v.z });
    return out;
  }

  light(part) {
    for (const m of part.signMats) m.emissiveIntensity = this.sc.night ? m.userData.nightE : 0;
  }

  begin(key, ox, oz, oy = 0) {
    const group = new THREE.Group();
    group.position.set(ox, oy, oz);
    const B = {};
    return { key, group, ownMats: [], signMats: [], B, ox, oy, oz, trees: [], bucket: (n, colors = false) => (B[n] ||= new GeoBuilder(colors)) };
  }

  finish(part) {
    for (const [name, b] of Object.entries(part.B)) {
      if (b.empty) continue;
      const mesh = new THREE.Mesh(b.build(), this.sc.M[name]);
      mesh.receiveShadow = !['nWater', 'sightWater'].includes(name);
      mesh.castShadow = SHADOW.has(name);
      part.group.add(mesh);
    }
    if (part.trees.length) this.sc.trees.set(part.key, part.trees);
    this.light(part);
    this.scene.add(part.group);
    delete part.B;
    return part;
  }

  drop(key, part) {
    this.parts.delete(key);
    if (part.trees.length) this.sc.trees.remove(key);
    this.scene.remove(part.group);
    if (part.instanced) part.instanced.dispose();
    if (part.key[0] === 'v') this.sc.rotors = this.sc.rotors.filter((r) => r.chunk !== part.key);
    part.group.traverse((o) => o.geometry && o.geometry.dispose());
    for (const m of part.ownMats) {
      if (m.map && m.map.own) m.map.dispose();
      m.dispose();
    }
  }

  build(q) {
    if (q.kind === 'gatehouse') return this.buildGatehouse(q);
    if (q.kind === 'sight') {
      const part = this.begin(q.key, q.x, q.z, q.sight.y - FAR_Y);
      buildSight(part, this.sc, q.sight);
      return this.finish(part);
    }
    return this.buildDeck(q);
  }

  // ------------------------------------------------------------------ the deck
  row(line, s, ox, oz, v = GW.v) {
    const p = line.sample(s, {}), bank = bankOf(line, s, v);
    return { s, x: p.x - ox, z: p.z - oz, h: p.h, nx: p.nx, nz: p.nz, y: line.yAt(s), cb: Math.cos(bank), sb: Math.sin(bank) };
  }

  speed(e, s) {
    const vs = e.gate && e.gate[e.ramp].vs;
    return vs ? vs[Math.min(vs.length - 1, Math.max(0, Math.round(s / 2)))] : GW.v;
  }

  buildDeck({ key, e, s0, s1 }) {
    const { line } = e, o = line.sample(s0, {}), ox = Math.round(o.x), oz = Math.round(o.z), part = this.begin(key, ox, oz);
    const n = Math.max(1, Math.ceil((s1 - s0) / STEP - 1e-9)), rows = Array.from({ length: n + 1 }, (_, k) => {
      const s = s0 + ((s1 - s0) * k) / n;
      return this.row(line, s, ox, oz, this.speed(e, s));
    });
    for (let k = 0; k < n; k++) {
      const A = rows[k], B = rows[k + 1], mid = (A.s + B.s) / 2, on = e.at.find((b) => mid > b.a && mid < b.b);
      if (on) this.wing(part, on, A, B);
      else this.slab(part, A, B, [-1, 1].filter((sg) => !e.open.some((q) => q.side === sg && mid > q.a && mid < q.b)));
      if (!on || Math.abs(on.at(mid).lat) >= 3.5) this.lane(part, A, B);
      if (!on) this.under(part, e, A, B);
    }
    this.piers(part, e, s0, s1);
    for (const m of e.marks) if (m.s >= s0 && m.s < s1) (m.portal ? this.portalAt : this.signAt).call(this, part, this.row(line, m.s, ox, oz), m.entries);
    return this.finish(part);
  }

  /** The red lane and its charging rail. */
  lane(part, A, B) {
    const top = part.bucket('futDeckTop', true);
    for (const [a, b, y, col] of LANES) top.quad(pt(A, a, y), pt(A, b, y), pt(B, b, y), pt(B, a, y), ...Z4, col);
  }

  /** One track's own deck, with a kerb on each of `kerbs` (none where another deck lies against it). */
  slab(part, A, B, kerbs) {
    const conc = part.bucket('gwConcrete', true), tone = weather(A.x + part.ox, A.z + part.oz);
    for (let k = 0; k + 1 < DECK_LOOP.length; k++) {
      let [l0, d0] = DECK_LOOP[k], [l1, d1] = DECK_LOOP[k + 1];
      const sg = Math.sign(l0 + l1);
      if (k === 2) {
        if (!kerbs.includes(-1)) l0 = -H;
        if (!kerbs.includes(1)) l1 = H;
      } else if (sg && k !== 6 && !kerbs.includes(sg)) continue;
      conc.quad(pt(A, l0, d0), pt(A, l1, d1), pt(B, l1, d1), pt(B, l0, d0), slabUV(ROUND[k], A.s), slabUV(ROUND[k + 1], A.s), slabUV(ROUND[k + 1], B.s), slabUV(ROUND[k], B.s), tone);
    }
    this.deckSides(part, A, B, kerbs);
  }

  /** What a deck adds to the one it still lies against: from that one's edge to its own, with its own kerb. */
  wing(part, on, A, B) {
    const conc = part.bucket('gwConcrete', true), tone = weather(A.x + part.ox, A.z + part.oz);
    const of = (R) => {
      const q = on.at(R.s), m = this.row(on.line, q.s, part.ox, part.oz), way = Math.cos(m.h - R.h) > 0 ? 1 : -1;
      if (Math.abs(q.lat) < 0.25) return null;
      return { in: (dy) => pt(m, on.side * H, dy), sg: on.side * way };
    };
    const a = of(A), b = of(B);
    if (!a || !b) return;
    const face = (pa, qa, qb, pb, u) => conc.quad(pa, qa, qb, pb, slabUV(u, A.s), slabUV(u + 1.5, A.s), slabUV(u + 1.5, B.s), slabUV(u, B.s), tone);
    const { sg } = a, i = sg * 2.05, l = sg * H, T = -GW.deckT;
    face(a.in(0), pt(A, i, 0), pt(B, i, 0), b.in(0), 0);
    face(pt(A, i, 0), pt(A, i, 0.45), pt(B, i, 0.45), pt(B, i, 0), 2);
    face(pt(A, i, 0.45), pt(A, l, 0.45), pt(B, l, 0.45), pt(B, i, 0.45), 2.5);
    face(pt(A, l, 0.45), pt(A, l, T), pt(B, l, T), pt(B, l, 0.45), 3);
    face(pt(A, l, T), a.in(T), b.in(T), pt(B, l, T), 4);
    this.deckSides(part, A, B, [sg]);
  }

  /** What the rain left on its sides, and the lamps let into the kerbs, one each side every 15 m. */
  deckSides(part, A, B, kerbs) {
    const conc = part.bucket('gwConcrete', true), lamp = part.bucket('hillLit', true), len = Math.max(0.1, B.s - A.s);
    const on = (lat, y, t) => pt(A, lat, y).map((v, k) => v + (pt(B, lat, y)[k] - v) * t);
    for (const sg of kerbs) {
      const n = hash01(Math.round(A.s) * 3 + (sg > 0 ? 1 : 0), 451);
      if (n < 0.45) {
        const t = n * 1.8, w = (0.12 + n * 0.5) / len, k = 0.6 + n * 0.5, lat = sg * 2.306;
        conc.quad(on(lat, 0.44, t), on(lat, 0.44, t + w), on(lat, -0.42, t + w * 0.7), on(lat, -0.42, t + w * 0.2), UVS, UVS, UVS, UVS, [k, k * 0.97, k * 0.9]);
      }
      if (Math.round(A.s) % LAMPS) continue;
      const lat = sg * 2.043, q = [on(lat, 0.2, 0.05), on(lat, 0.2, 0.05 + 0.55 / len), on(lat, 0.31, 0.05 + 0.55 / len), on(lat, 0.31, 0.05)];
      lamp.quad(...q, ...Z4, [1.15, 1.05, 0.82]);
    }
  }

  // ------------------------------------------------------------------ what carries it
  /** The girder of a high viaduct, and the low wall where the deck lies just over the land. */
  under(part, e, A, B) {
    const conc = part.bucket('gwConcrete', true), T = -GW.deckT, tone = weather(A.x + part.ox, A.z + part.oz).map((v) => v * 0.97);
    const da = this.carry.girder(e, A.s), db = this.carry.girder(e, B.s), face = (a, b, c, d, u, w) => conc.quad(a, b, c, d, slabUV(u, A.s), slabUV(u + w, A.s), slabUV(u + w, B.s), slabUV(u, B.s), tone);
    if (da > 0.02 || db > 0.02) {
      const w = HALF_GIRDER, v = w - 0.3;
      for (const sg of [1, -1]) face(pt(A, sg * w, T), pt(A, sg * v, T - da), pt(B, sg * v, T - db), pt(B, sg * w, T), 0, 1.5);
      face(pt(A, -v, T - da), pt(A, v, T - da), pt(B, v, T - db), pt(B, -v, T - db), 2, 2);
    }
    const { ground } = this.map, mid = [(A.x + B.x) / 2 + part.ox, (A.z + B.z) / 2 + part.oz], y = (A.y + B.y) / 2;
    if (y - ground.at(...mid) > LOW || !this.carry.free(...mid, y, 1)) return;
    const foot = (R, sg) => {
      const p = pt(R, sg * 1.7, 0);
      return [p[0], Math.min(ground.at(p[0] + part.ox, p[2] + part.oz) - 0.6, R.y - 1), p[2]];
    };
    for (const sg of [1, -1]) face(pt(A, sg * 1.7, T), foot(A, sg), foot(B, sg), pt(B, sg * 1.7, T), 0, 2);
    for (const R of [A, B]) conc.quad(pt(R, -1.7, T), foot(R, -1), foot(R, 1), pt(R, 1.7, T), ...Z4.map(() => UVS), tone); // (seen where the wall ends)
  }

  piers(part, e, s0, s1) {
    const conc = part.bucket('gwConcrete', true), { ground } = this.map;
    for (const q of this.carry.piers(e, s0, s1)) {
      const p = e.line.sample(q.s, {}), foot = ground.at(p.x, p.z) - (q.big ? 1.6 : 0.4), h = e.line.yAt(q.s) - GW.deckT - (q.big ? this.carry.girder(e, q.s) - 0.05 : 0) - foot;
      if (h > 0.6) conc.addGeo(q.big ? pierGeo(h) : pillarGeo(h), mat(p.x - part.ox, foot, p.z - part.oz, p.h), weather(q.s, 7));
    }
  }

  // ------------------------------------------------------------------ signs and gatehouses
  /** F-89 C.7: the board 2,000 and 1,000 m before a node, on an arm from the deck. */
  signAt(part, R, entries) {
    const w = 3.2, h = 2.4, yMid = R.y + 1.9, at = (lat) => [R.x + R.nx * lat, R.z + R.nz * lat], steel = part.bucket('post');
    const [px, pz] = at(H + 0.55), [x, z] = at(H + 2);
    steel.addGeo(new THREE.CylinderGeometry(0.07, 0.07, h + 1.3, 6), mat(px, yMid - 0.62, pz, 0));
    steel.addGeo(new THREE.BoxGeometry(0.9, 0.14, 0.14), mat(...at(H + 0.2).toSpliced(1, 0, R.y - 0.3), R.h));
    const m = this.sc.signMesh(part.group, part, directionTex(entries, false, true), w, h, x - Math.sin(R.h) * 0.1, yMid, z - Math.cos(R.h) * 0.1, R.h + Math.PI, 0.3);
    m.material.alphaTest = 0.5;
  }

  /** F-89 E.2: the low portal at a node, with the same board over the track. */
  portalAt(part, R, entries) {
    buildPortal(part.bucket('gwConcrete', true), R.x, R.z, R.h, R.y);
    const m = this.sc.signMesh(part.group, part, directionTex(entries, false, true), 3.6, 2.7, R.x - Math.sin(R.h) * 0.36, R.y + 4.75, R.z - Math.cos(R.h) * 0.36, R.h + Math.PI, 0.3);
    m.material.alphaTest = 0.5;
  }

  buildGatehouse({ key, gate: g }) {
    const part = this.begin(key, g.x, g.z, g.y - NY), g3 = new THREE.Group();
    g3.rotation.y = g.h; // (it stands over the last 12 m of its N-road)
    gatehousePieces(-12, Math.imul(g.id + 1, 0x7a11) >>> 0).build(g3, this.sc.M);
    for (const m of g3.children) if (m.material === this.sc.M.hillPane) m.renderOrder = 3;
    part.group.add(g3);
    return this.finish(part);
  }
}

// ------------------------------------------------------------------ F-89 D.7: the chain cars
// Drawn as `Convoys.draw` does it: into the traffic's own instanced batches, in the far body, with
// the bank and slope your car has. One scratch visual per body, reused for every car of that body.
const chainVis = new Map();
function chainVisFor(view, variant) {
  let vis = chainVis.get(variant);
  if (!vis) {
    vis = view.inst.add({ variant }, { color: 0xffffff, low: false, tint: false, lights: 'std' }, () => 0.5);
    view.inst.wear(vis, true); // (the guideway is the promised world's, and so are its cars)
    chainVis.set(variant, vis);
  }
  return vis;
}

/** F-89 D.7: the cars of the ride's chain, before the batches close (the extra pass of TrafficView.update). */
export function drawChains(view, net, night, cam, time, poseFn, glowFn, mirrorFn) {
  const ride = net && net.ride && !net.ride.done ? net.ride : null;
  const ch = ride && ride.chains;
  if (!ch || !view.inst) return;
  const cars = ch.cars;
  let drawn = 0;
  for (const car of cars) {
    const q = carPose(car);
    const far = Math.hypot(q.x - ride.p.x, q.z - ride.p.z);
    const ds = ch.offsetOf(car); // (ahead positive; a car on another arm counts as ahead)
    if (far > 1700 || ds < -600) continue;
    const vis = chainVisFor(view, car.variant);
    vis.colors.paint.setHex(car.color);
    poseFn(vis, q.x, q.z, q.yaw, q.pitch, q.roll, q.y);
    vis.wheels.roll.set(((car.odo % 4096) + 4096) % 4096, 0, carSpeed(car) / 60);
    const ind = carIndicator(car);
    const on = (time + (car.id % 7) * 0.09) % 0.72 < 0.38; // (blinks as the other cars do)
    const indL = ind === -1 && on, indR = ind === 1 && on;
    const brake = car.a < -0.8;
    view.inst.write(vis, night, brake, indL, indR, mirrorFn(ds));
    if (Math.abs(ds) < 1500) {
      glowFn(view.glow, vis.front, vis.emFront, cam, { night, brake, indL, indR, head: true, lights: 'std' }, 1, q.y);
    }
    drawn++;
  }
  view.chainsDrawn = drawn; // for a check or a profile
}
