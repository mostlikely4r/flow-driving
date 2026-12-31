// F-89 build C: the guideway as you see it. Draws from `net.ride`, or near a gatehouse
// from the track that starts there. Chunks of 200 m, streamed around you like the N-road's,
// with the deck, its pillars, joins, what passes below, the far land's meadow and trees, the
// plain gatehouse boxes and the signs. View only: nothing here is read by the sim.
import * as THREE from 'three';
import { GeoBuilder, mat, groundQuad } from './geo.js';
import { GW, GwLine, Guideway, topAt, bankAt, joinPose, noseS, speedAt, placeOf, splitPlaces } from './guideway.js';
import { RED, CHARGE } from './futureScenery.js';
import { slabUV } from './futureNroad.js';
import { N_FIELD_Y, N_FIELD_OUT, NY } from './nroad.js';
import { directionTex } from './nroadScenery.js';
import { hash01, mulberry32, clamp, wrapAngle, smooth01 } from './util.js';
import { ROAD_STEP } from './road.js';
import { carPose, carIndicator, CHAIN_BODIES } from './chains.js';

const CHUNK = 200;
const AHEAD = 1700, BEHIND = 500;
const SHADOW = new Set(['post', 'steel', 'building', 'dark', 'nConcreteX']);
const TONES = [[0.98, 1, 0.94], [0.88, 0.95, 0.8], [1.06, 1.04, 0.9], [0.8, 0.9, 0.74], [1.0, 0.94, 0.72]];
const BLUE = [0.212, 0.457, 0.604]; // #7fb4cc in linear
const Z4 = [[0, 0], [0, 0], [0, 0], [0, 0]];

// the deck's cross-section loop, left to right and round: slab, kerbs (0.45 high, 0.25 wide), 0.5 thick
const DECK_LOOP = [
  [-2.3, 0.45], [-2.05, 0.45], [-2.05, 0], [2.05, 0], [2.05, 0.45], [2.3, 0.45], [2.3, -0.5], [-2.3, -0.5], [-2.3, 0.45],
];
const LANE = [[-1.75, 0.02], [1.75, 0.02]];
const RAIL = [[-0.15, 0.03], [0.15, 0.03]];
const JOIN_TURN = 0.35, JOIN_R = 2200, GATE_L = 1000;

const rel = (q, ox, oz, out) => {
  out.x = q.x - ox;
  out.z = q.z - oz;
  out.h = q.h;
  out.k = q.k;
  out.nx = -Math.cos(q.h);
  out.nz = Math.sin(q.h);
  return out;
};

export class GuidewayView {
  constructor(scene, scenery) {
    this.scene = scene;
    this.sc = scenery;
    this.parts = new Map(); // key -> part
    this.pending = new Map(); // `${gateEdge.seed}:${rides}` -> { gw, gateEdge, gateInfo } (a few, pruned each frame)
    this.gateInfoCache = new Map(); // gateEdge.seed -> gateInfo (only the gatehouses in view)
    this.nodeMergeCache = new WeakMap(); // node -> { primary, nose, noseB }
    this.joinCache = new WeakMap(); // edge.join -> { nose, sCut, dB, side }
    this.entriesNet = new WeakMap(); // node -> entries
    this.last = null; // the last ride's { gw, edge, gateInfo } for the gatehouse behind
    this.mode = null;
    this.world = null;
  }

  // ------------------------------------------------------------------ streaming
  update(net, p, budget = 1) {
    const want = this.wanted(net, p);
    for (const [k, part] of this.parts) if (!want.has(k)) this.drop(k, part);
    const build = (k, d) => {
      if (this.parts.has(k)) this.drop(k, this.parts.get(k));
      this.parts.set(k, this.build(k, d));
    };
    const todo = [...want].filter(([k]) => !this.parts.has(k)).sort((a, b) => a[1].d - b[1].d);
    for (const [k, d] of todo.slice(0, budget)) build(k, d);
    if (this.mode !== this.sc.mode) {
      this.mode = this.sc.mode;
      for (const part of this.parts.values()) this.light(part);
    }
  }

  light(part) {
    for (const m of part.signMats) m.emissiveIntensity = this.sc.night ? m.userData.nightE : 0;
  }

  /** F-89 C.9: the world moved by (dx, dz): move the groups and trees that still stand. */
  shift(dx, dz) {
    for (const part of this.parts.values()) {
      part.ox += dx;
      part.oz += dz;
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

  begin(key, ox, oz) {
    const group = new THREE.Group();
    group.position.set(ox, 0, oz);
    const B = {};
    return { key, group, ownMats: [], signMats: [], B, ox, oz, trees: [], bucket: (n, colors = false) => (B[n] ||= new GeoBuilder(colors)) };
  }

  finish(part) {
    for (const [name, b] of Object.entries(part.B)) {
      if (b.empty) continue;
      const mesh = new THREE.Mesh(b.build(), this.sc.M[name]);
      mesh.receiveShadow = !['nWater', 'nBloom'].includes(name);
      mesh.castShadow = SHADOW.has(name);
      part.group.add(mesh);
    }
    this.sc.trees.set(part.key, part.trees);
    this.light(part);
    this.scene.add(part.group);
    delete part.B;
    return part;
  }

  drop(key, part) {
    this.parts.delete(key);
    this.sc.trees.remove(key);
    this.scene.remove(part.group);
    part.group.traverse((o) => o.geometry && o.geometry.dispose());
    for (const m of part.ownMats) {
      if (m.map && m.map.own) m.map.dispose();
      m.dispose();
    }
  }

  // ------------------------------------------------------------------ what to draw
  wanted(net, p) {
    const out = new Map();
    const add = (key, desc) => {
      desc.key = key;
      if (!out.has(key)) out.set(key, desc);
    };
    if (!net) return out;
    const ride = net.ride && !net.ride.done ? net.ride : null;
    let sources = [];

    const used = new Set(); // the gatehouses this frame still needs
    if (ride) {
      const cur = ride.edge, gw = ride.gw, sCar = ride.s;
      this.last = { gw, edge: cur, gateInfo: null };
      // the gatehouse this ride started at (its pending track was made on the approach)
      let startGate = null;
      for (const pen of this.pending.values()) if (pen.gw.seed === ride.seed) { startGate = pen; break; }
      if (startGate && cur === gw.first) used.add(startGate.gateInfo.seed);
      else startGate = null;
      // an off edge ends at the gatehouse where you leave the track
      let endGate = null;
      if (!cur.end) {
        const w = net.wayOff(cur);
        if (w && w.edge) endGate = this.gateInfo(w.edge);
        this.last.gateInfo = endGate;
        if (endGate) used.add(endGate.seed);
      }
      sources.push({ kind: 'ride', gw, cur, sCar, startGate, endGate, net });
    } else if (net.at) {
      const E = net.at;
      if (E.gateAt(1) && p.dir > 0 && E.L - p.s <= 1200) {
        // approaching a gatehouse on its arm: make its track now, keep it for the ride
        const key = `${E.seed}:${net.rides}`;
        let pen = this.pending.get(key);
        if (!pen) {
          const q = E.line.sample(E.L, {});
          const C = E.C, h = E.b.h;
          const x = E.b.x + q.nx * C.off, z = E.b.z + q.nz * C.off;
          const seed = (E.seed ^ net.rides) >>> 0;
          const gw = new Guideway({ x, z, h, seed });
          pen = { gw, gateEdge: E, gateInfo: this.gateInfo(E) };
          this.pending.set(key, pen);
          this.pendingPark(pen);
        }
        const d = E.L - p.s;
        used.add(pen.gateInfo.seed);
        sources.push({ kind: 'pending', gw: pen.gw, sCar: -d, startGate: pen, net });
      } else if (E.gateAt(0) && p.s <= BEHIND + 24 && this.last && this.last.gateInfo) {
        // the gatehouse you just came out of (drawn behind you for a while)
        const off = this.last.edge;
        used.add(this.last.gateInfo.seed);
        sources.push({ kind: 'behind', gw: this.last.gw, cur: off, sCar: off.L - p.s, pOnRoad: p.s, endGate: this.last.gateInfo, net, behind: true });
      }
    }

    for (const src of sources) {
      const { gw, net } = src;
      if (src.kind === 'pending') {
        const cur = gw.first, sCar = src.sCar;
        this.addEdge(out, add, net, cur, sCar - BEHIND, sCar + AHEAD, sCar, { gateStart: src.startGate });
        // arms of its far node are only in view much later; none yet
        this.addJoins(out, add, net, { cur, sCar });
        this.addGatehouse(out, add, src.startGate.gateInfo, -sCar);
        this.addSecond(out, add, src.startGate.gateInfo, sCar, gw.first);
        continue;
      }
      const cur = src.cur, sCar = src.sCar;
      if (src.kind === 'ride') {
        this.addEdge(out, add, net, cur, sCar - BEHIND, sCar + AHEAD, sCar, { gateStart: src.startGate, gateEnd: src.endGate });
        // the node at the end of the edge: both arms in view when within reach
        const node = cur.end;
        if (node && node.type !== 'gate') {
          const dist = cur.L - sCar;
          if (dist < AHEAD) {
            for (const arm of Object.values(node.arms)) {
              this.addEdge(out, add, net, arm, 0, AHEAD - dist, -dist, {});
            }
          }
        }
        // the other arm of the node you left: stays until its nose is 500 m behind you
        if (cur.from) {
          const m = this.nodeMerge(cur.from);
          if (sCar <= m.nose + BEHIND) {
            for (const arm of Object.values(cur.from.arms)) {
              if (arm === cur) continue;
              this.addEdge(out, add, net, arm, 0, Math.min(arm.L, m.nose + BEHIND), sCar, { sibling: true });
            }
          }
        }
        // joins on the edges in view
        this.addJoins(out, add, net, src);
        if (src.startGate && cur === gw.first && sCar <= BEHIND + 24) {
          this.addGatehouse(out, add, src.startGate.gateInfo, sCar);
          this.addSecond(out, add, src.startGate.gateInfo, sCar, gw.first, cur);
        }
        if (src.endGate && !cur.end && cur.L - sCar <= AHEAD + 24) {
          this.addGatehouse(out, add, src.endGate, cur.L - sCar);
          this.addSecond(out, add, src.endGate, cur.L - sCar, null, cur);
        }
      } else {
        // behind: the off edge you came down, from the gatehouse back
        const lo = Math.max(0, cur.L - BEHIND + src.pOnRoad), hi = cur.L;
        this.addEdge(out, add, net, cur, lo, hi, sCar, { gateEnd: src.endGate });
        this.addGatehouse(out, add, src.endGate, src.pOnRoad);
        this.addSecond(out, add, src.endGate, src.pOnRoad, null, cur, true);
      }
    }
    // let go of every gatehouse, track and gate info the view no longer needs (rule 4)
    for (const k of [...this.gateInfoCache.keys()]) if (!used.has(k)) this.gateInfoCache.delete(k);
    for (const [k, pen] of [...this.pending]) if (!used.has(pen.gateInfo.seed)) this.pending.delete(k);
    if (this.last && !(this.last.gateInfo && used.has(this.last.gateInfo.seed))) this.last = null;
    return out;
  }

  /** The gate arm's Guideway is the same as the one Ride will make: remember its seed for later. */
  pendingPark(pen) {
    if (this.pending.size > 6) {
      const old = this.pending.keys().next().value;
      this.pending.delete(old);
    }
  }

  addJoins(out, add, net, src) {
    const { cur, sCar } = src;
    const edges = [cur];
    const node = cur.end;
    if (node && node.type !== 'gate') {
      const dist = cur.L - sCar;
      if (dist < AHEAD) for (const arm of Object.values(node.arms)) edges.push(arm);
    }
    for (const edge of edges) {
      if (!edge.join) continue;
      const j = edge.join;
      const carS = edge === cur ? sCar : -(cur.L - sCar);
      const lo = Math.max(0, j.s - carS - AHEAD), hi = Math.min(j.L, j.s - carS + BEHIND);
      if (hi <= lo + 0.5) continue;
      const ji = this.joinInfo(edge);
      const i0 = Math.max(0, Math.floor(lo / CHUNK)), i1 = Math.floor((hi - 1e-6) / CHUNK);
      for (let i = i0; i <= i1; i++) {
        const d0 = i * CHUNK, d1 = Math.min(j.L, (i + 1) * CHUNK);
        if (d1 <= d0) continue;
        const mid = (Math.max(d0, lo) + Math.min(d1, hi)) / 2;
        add(`j:${edge.seed}:${i}`, { kind: 'join', edge, j, ji, i, s0: d0, s1: d1, d: Math.abs(mid - carS), net });
      }
    }
  }

  addEdge(out, add, net, edge, lo, hi, carS, opt) {
    lo = Math.max(0, lo);
    hi = Math.min(edge.L, hi);
    if (hi <= lo + 0.5) return;
    const i0 = Math.max(0, Math.floor(lo / CHUNK)), i1 = Math.floor((Math.min(edge.L, hi) - 1e-6) / CHUNK);
    const nm = edge.from ? this.nodeMerge(edge.from) : null;
    const ji = edge.join ? this.joinInfo(edge) : null;
    const entries = edge.end && edge.kind === 'track' ? this.nodeEntries(net, edge.end) : null;
    for (let i = i0; i <= i1; i++) {
      const s0 = Math.max(0, i * CHUNK), s1 = Math.min(edge.L, (i + 1) * CHUNK);
      if (s1 <= s0) continue;
      const mid = (Math.max(s0, lo) + Math.min(s1, hi)) / 2;
      add(`e:${edge.seed}:${i}`, {
        kind: 'edge', edge, i, s0, s1, d: Math.abs(mid - carS),
        node: nm && edge.from ? { ...nm, primary: edge === nm.primary, edge } : null,
        join: ji, gateStart: opt.gateStart ? opt.gateStart.gateInfo : null, gateEnd: opt.gateEnd || null,
        gateEdgeKind: opt.gateStart && edge.kind === 'track' && edge.k === 0 ? 'start' : opt.gateEnd && edge.kind === 'off' ? 'end' : null,
        entries, sibling: !!opt.sibling,
      });
    }
  }

  addGatehouse(out, add, gate, dist) {
    if (!gate) return;
    add(`h:${gate.seed}`, { kind: 'gatehouse', gate, d: Math.max(0, Math.abs(dist) - 60), net: null, edge: null });
  }

  /** The drawn second track of a gatehouse. `tCar`: your outward coordinate from the gate (negative before it). */
  addSecond(out, add, gate, tCar, firstEdge, curEdge, behindOnly = false) {
    if (!gate) return;
    const lo = behindOnly ? Math.max(gate.nose, 0) : Math.max(gate.nose, tCar - BEHIND);
    const hi = behindOnly ? Math.min(GATE_L, Math.max(gate.nose, BEHIND - tCar)) : Math.min(GATE_L, tCar + AHEAD);
    if (hi <= lo + 0.5) return;
    const i0 = Math.floor(lo / CHUNK), i1 = Math.floor((hi - 1e-6) / CHUNK);
    for (let i = i0; i <= i1; i++) {
      const s0 = Math.max(0, i * CHUNK), s1 = Math.min(GATE_L, (i + 1) * CHUNK);
      if (s1 <= s0) continue;
      const mid = (Math.max(s0, lo) + Math.min(s1, hi)) / 2;
      add(`s:${gate.seed}:${i}`, { kind: 'second', gate, i, s0, s1, d: Math.abs(mid - tCar), edge: null, net: null });
    }
  }

  // ------------------------------------------------------------------ the gatehouse's second track
  gateInfo(gateEdge) {
    const key = gateEdge.seed;
    let g = this.gateInfoCache.get(key);
    if (g) return g;
    const gateEnd = gateEdge.gateAt(1) ? 1 : 0;
    const sGate = gateEnd ? gateEdge.L : 0;
    const q = gateEdge.line.sample(sGate, {});
    const C = gateEdge.C;
    const nN = { x: q.nx, z: q.nz };
    const hN = q.h;
    const hOut = gateEnd ? hN : wrapAngle(hN + Math.PI);
    const nS = { x: -Math.cos(hOut), z: Math.sin(hOut) };
    // the two tracks at the gate, in the N-road's frame: ours in the right lane, the second in the left
    const gateBase = { x: q.x, z: q.z, h: hN };
    const our = { x: q.x + nN.x * C.off, z: q.z + nN.z * C.off };
    const sec = { x: q.x - nN.x * C.off, z: q.z - nN.z * C.off };
    const dirOur = { x: Math.sin(hOut), z: Math.cos(hOut) };
    // bend away from ours: in the second track's frame, which side is our track on?
    const dx = our.x - sec.x, dz = our.z - sec.z;
    const l = dx * nS.x + dz * nS.z;
    const sign = l > 0 ? 1 : -1;
    // its line: 0.35 rad to its side, eased over 200 m, 1,000 m long
    const trans = 200, k = sign / JOIN_R;
    const arc = Math.max(20, Math.round((JOIN_TURN * JOIN_R - trans) / ROAD_STEP) * ROAD_STEP);
    const rest = GATE_L - (2 * trans + arc);
    const queue = [{ len: trans, k0: 0, k1: k }, { len: arc, k0: k, k1: k }, { len: trans, k0: k, k1: 0 }, { len: rest, k0: 0, k1: 0 }];
    const line = new GwLine(sec.x, sec.z, hOut, queue);
    line.ensure(GATE_L + 20);
    const seed = (gateEdge.seed ^ 0x7a11) >>> 0;
    const edge = { id: 0, seed, kind: 'track', k: 0, line, L: GATE_L, crossings: [], spans: [], join: null, from: null, end: null, arm: 'off' };
    // the nose: first outward metres where the two tracks' middles are noseGap apart
    let nose = 100;
    for (let t = 0; t <= 500; t += 2) {
      const px = our.x + dirOur.x * t, pz = our.z + dirOur.z * t;
      const lat = Math.abs(line.project(px, pz, t, {}).lat);
      if (lat >= GW.noseGap) {
        nose = t;
        break;
      }
    }
    g = { seed: key, gateEdge, gateEnd, sGate, gateBase, our, sec, hN, hOut, secondEdge: edge, nose, q: { ...q } };
    this.gateInfoCache.set(key, g);
    return g;
  }

  // ------------------------------------------------------------------ merge shapes
  nodeMerge(node) {
    let m = this.nodeMergeCache.get(node);
    if (m) return m;
    const arms = Object.values(node.arms);
    const primary = arms[0], sibling = arms[1];
    const nose = noseS(node);
    const pa = primary.line.sample(nose, {});
    const noseB = sibling.line.project(pa.x, pa.z, nose, {}).s;
    m = { primary, sibling, nose, noseB };
    this.nodeMergeCache.set(node, m);
    return m;
  }

  joinInfo(edge) {
    const j = edge.join;
    let ji = this.joinCache.get(j);
    if (ji) return ji;
    let nose = Infinity;
    for (let d = 0; d <= j.L; d += 2) {
      const jp = joinPose(edge, d);
      const lat = Math.abs(edge.line.project(jp.x, jp.z, j.s - d, {}).lat);
      if (lat >= GW.noseGap) {
        nose = d;
        break;
      }
    }
    if (!isFinite(nose)) nose = 300;
    const jp = joinPose(edge, nose);
    const sCut = edge.line.project(jp.x, jp.z, j.s - nose, {}).s;
    const lat = edge.line.project(jp.x, jp.z, sCut, {}).lat;
    // the join's own coordinate at that cut (so its deck starts where the merged one ends, no slit)
    const cq = edge.line.sample(sCut, {});
    const dB = j.line.project(cq.x, cq.z, nose, {}).s;
    ji = { nose, sCut, dB, side: lat >= 0 ? 1 : -1 };
    this.joinCache.set(j, ji);
    return ji;
  }

  nodeEntries(net, node) {
    let e = this.entriesNet.get(node);
    if (e) return e;
    if (node.type === 'off') {
      const w = net.wayOff(node.arms.off);
      e = [
        { rel: 0, num: null, place: placeOf(node.arms.on.seed) },
        { rel: -0.35, num: w ? w.num : null, place: w ? w.village : placeOf(node.arms.off.seed) },
      ];
    } else {
      const [pl, pr] = splitPlaces(node.seed);
      e = [
        { rel: 0.2, num: null, place: pl },
        { rel: -0.2, num: null, place: pr },
      ];
    }
    this.entriesNet.set(node, e);
    return e;
  }

  // ------------------------------------------------------------------ build: dispatch
  build(key, desc) {
    if (desc.kind === 'gatehouse') return this.buildGatehouse(key, desc);
    if (desc.kind === 'join') return this.buildJoin(key, desc);
    if (desc.kind === 'second') return this.buildSecond(key, desc);
    return this.buildEdgeChunk(key, desc);
  }

  // ------------------------------------------------------------------ rows and deck pieces
  rowsFor(edge, a, b, ox, oz, topFn, bankFn, step = 5) {
    const rows = [];
    const n = Math.max(1, Math.ceil((b - a) / step - 1e-9));
    for (let k = 0; k <= n; k++) {
      const s = a + ((b - a) * k) / n;
      const q = edge.line.sample(s, {});
      rows.push({ s, x: q.x - ox, z: q.z - oz, wx: q.x, wz: q.z, h: q.h, nx: q.nx, nz: q.nz, top: topFn(s), bank: bankFn(s) });
    }
    return rows;
  }

  /** A point of a row's cross-section, banked round its middle. */
  static pt(row, lat, dy) {
    const cb = Math.cos(row.bank), sb = Math.sin(row.bank);
    const lw = lat * cb - dy * sb, uw = lat * sb + dy * cb;
    return [row.x + row.nx * lw, row.top + uw, row.z + row.nz * lw];
  }

  /** One track's own deck over `rows`: slab, kerbs, red lane and charging rail. */
  deck(part, rows, opts = {}) {
    if (rows.length < 2) return;
    const conc = part.bucket('nConcreteX');
    const top = part.bucket('futDeckTop', true);
    const P = GuidewayView.pt;
    for (let r = 0; r + 1 < rows.length; r++) {
      const A = rows[r], B = rows[r + 1];
      for (let k = 0; k + 1 < DECK_LOOP.length; k++) {
        const [l0, d0] = DECK_LOOP[k], [l1, d1] = DECK_LOOP[k + 1];
        const p0 = P(A, l0, d0), p1 = P(A, l1, d1), p2 = P(B, l1, d1), p3 = P(B, l0, d0);
        conc.quad(p0, p1, p2, p3, slabUV(l0, A.s), slabUV(l1, A.s), slabUV(l1, B.s), slabUV(l0, B.s));
      }
      if (opts.lane !== false) {
        const lane = (prof, col) => {
          for (let k = 0; k + 1 < prof.length; k++) {
            const [l0, d0] = prof[k], [l1, d1] = prof[k + 1];
            top.quad(P(A, l0, d0), P(A, l1, d1), P(B, l1, d1), P(B, l0, d0), Z4[0], Z4[0], Z4[0], Z4[0], col);
          }
        };
        lane(LANE, RED);
        lane(RAIL, CHARGE);
      }
    }
  }

  /** A merged deck from rows of world-space loop points (8 per row), top at the loop's kerbs. */
  loopDeck(part, loops, sVals) {
    if (loops.length < 2) return;
    const conc = part.bucket('nConcreteX');
    for (let r = 0; r + 1 < loops.length; r++) {
      const A = loops[r], B = loops[r + 1];
      for (let k = 0; k < 8; k++) {
        const k2 = (k + 1) % 8;
        conc.quad(A[k], A[k2], B[k2], B[k], [0.5, sVals[r] / 10], [0.5, sVals[r] / 10], [0.5, sVals[r + 1] / 10], [0.5, sVals[r + 1] / 10]);
      }
    }
  }

  /**
   * A merged stretch: primary rows at s in [a, b]; `secondAt(row)` gives the other track's pose
   * in the same (relative) frame. Draws slab, kerbs, primary lane, and the other lane where apart.
   */
  mergeDeck(part, edge, ox, oz, a, b, secondAt, topFn, opts = {}) {
    if (b - a < 0.5) return;
    const n = Math.max(1, Math.ceil((b - a) / 5 - 1e-9));
    const rows = [];
    for (let k = 0; k <= n; k++) {
      const s = a + ((b - a) * k) / n;
      const q = edge.line.sample(s, {});
      const row = { s, x: q.x - ox, z: q.z - oz, wx: q.x, wz: q.z, h: q.h, nx: q.nx, nz: q.nz, top: topFn(s), bank: opts.bank ? opts.bank(s) : 0 };
      const bq = secondAt(row);
      row.bx = bq.x; row.bz = bq.z; row.bnx = bq.nx; row.bnz = bq.nz; row.bh = bq.h;
      const latB = (row.bx - row.x) * row.nx + (row.bz - row.z) * row.nz;
      row.latB = latB;
      rows.push(row);
    }
    // which side the other track lies on (use the row where they are furthest apart)
    let side = 1, far = -1;
    for (const r of rows) if (Math.abs(r.latB) > far) { far = Math.abs(r.latB); side = r.latB >= 0 ? 1 : -1; }
    const loops = [];
    const top = part.bucket('futDeckTop', true);
    const sVals = [];
    for (const row of rows) {
      const latOpp = -side * GW.half;
      const po = { x: row.x + row.nx * latOpp, z: row.z + row.nz * latOpp };
      // the other track's outer edge: away from the primary, in its own frame
      const latAinB = (row.x - row.bx) * row.bnx + (row.z - row.bz) * row.bnz;
      const outSign = latAinB >= 0 ? -1 : 1;
      const latBo = outSign * GW.half;
      const pb = { x: row.bx + row.bnx * latBo, z: row.bz + row.bnz * latBo };
      const latPB = (pb.x - row.x) * row.nx + (pb.z - row.z) * row.nz;
      let L, R;
      if (latOpp <= latPB) { L = po; R = pb; } else { L = pb; R = po; }
      const y = row.top;
      const inL = { x: L.x + row.nx * 0.25, z: L.z + row.nz * 0.25 };
      const inR = { x: R.x - row.nx * 0.25, z: R.z - row.nz * 0.25 };
      loops.push([
        [L.x, y + 0.45, L.z], [inL.x, y + 0.45, inL.z], [inL.x, y, inL.z], [inR.x, y, inR.z],
        [inR.x, y + 0.45, inR.z], [R.x, y + 0.45, R.z], [R.x, y - GW.deckT, R.z], [L.x, y - GW.deckT, L.z],
      ]);
      sVals.push(row.s);
    }
    this.loopDeck(part, loops, sVals);
    // the primary track's lane and rail, on its own pose
    const topRow = (A, B, lat0, dy0, lat1, dy1, col) => {
      const cb = Math.cos(A.bank), sb = Math.sin(A.bank), cb2 = Math.cos(B.bank), sb2 = Math.sin(B.bank);
      const P = (r, lat, dy, c, s) => {
        const lw = lat * c - dy * s, uw = lat * s + dy * c;
        return [r.x + r.nx * lw, r.top + uw, r.z + r.nz * lw];
      };
      top.quad(P(A, lat0, dy0, cb, sb), P(A, lat1, dy1, cb, sb), P(B, lat1, dy1, cb2, sb2), P(B, lat0, dy0, cb2, sb2), Z4[0], Z4[0], Z4[0], Z4[0], col);
    };
    for (let r = 0; r + 1 < rows.length; r++) {
      const A = rows[r], B = rows[r + 1];
      topRow(A, B, -1.75, 0.02, 1.75, 0.02, RED);
      topRow(A, B, -0.15, 0.03, 0.15, 0.03, CHARGE);
    }
    // the other track's lane where its lane is clear of the primary's (separation >= 3.5 m)
    for (let r = 0; r + 1 < rows.length; r++) {
      const A = rows[r], B = rows[r + 1];
      if (Math.abs(A.latB) < 3.5 || Math.abs(B.latB) < 3.5) continue;
      const lane = (lat0, dy0, lat1, dy1, col) => {
        const p = (row, lat, dy) => [row.bx + row.bnx * lat, row.top + dy, row.bz + row.bnz * lat];
        top.quad(p(A, lat0, dy0), p(A, lat1, dy1), p(B, lat1, dy1 + (B.top - A.top)), p(B, lat0, dy0 + (B.top - A.top)), Z4[0], Z4[0], Z4[0], Z4[0], col);
      };
      lane(-1.75, 0.02, 1.75, 0.02, RED);
      lane(-0.15, 0.03, 0.15, 0.03, CHARGE);
    }
  }

  // ------------------------------------------------------------------ pillars, crossings, trees, signs
  pillars(part, edge, ox, oz, ranges, topFn) {
    const conc = part.bucket('nConcreteX');
    const cr = edge.crossings || [];
    for (const [a, b] of ranges) {
      for (let s = Math.ceil(a / 35) * 35; s < b - 0.01; s += 35) {
        if (s < 0) continue;
        let skip = false;
        for (const c of cr) if (Math.abs(s - c.s) < 9.4) skip = true;
        if (skip) continue;
        const top = topFn(s);
        const h = top - GW.deckT - N_FIELD_Y;
        if (h < 0.6) continue;
        const q = edge.line.sample(s, {});
        const x = q.x - ox, z = q.z - oz;
        conc.addGeo(new THREE.BoxGeometry(0.9, h, 0.9), mat(x, N_FIELD_Y + h / 2, z, q.h));
      }
    }
  }

  /** What passes below: 300 m of far N-road, or a canal 12 m wide, square to its skew. */
  crossing(part, edge, c, ox, oz) {
    const q = edge.line.sample(c.s, {});
    const bx = q.x - ox, bz = q.z - oz;
    const hRoad = q.h + Math.PI / 2 + c.skew;
    const ar = { x: Math.sin(hRoad), z: Math.cos(hRoad) }, nr = { x: -Math.cos(hRoad), z: Math.sin(hRoad) };
    const P = (along, lat, y) => [bx + ar.x * along + nr.x * lat, y, bz + ar.z * along + nr.z * lat];
    if (c.kind === 'road') {
      const asph = part.bucket('nConcrete'), green = part.bucket('nGreen'), mk = part.bucket('marking'), land = part.bucket('land', true);
      const y = NY;
      for (let a = -150; a < 150; a += 10) {
        const a2 = a + 10;
        groundQuad(asph, P(a, -3.62, y), P(a, 3.62, y), P(a2, 3.62, y), P(a2, -3.62, y),
          [slabUV(-3.62, a), slabUV(3.62, a), slabUV(3.62, a2), slabUV(-3.62, a2)]);
        groundQuad(green, P(a, -0.3, y + 0.006), P(a, 0.3, y + 0.006), P(a2, 0.3, y + 0.006), P(a2, -0.3, y + 0.006), Z4);
        for (const lat of [-0.35, 0.35]) groundQuad(mk, P(a, lat - 0.05, y + 0.012), P(a, lat + 0.05, y + 0.012), P(a2, lat + 0.05, y + 0.012), P(a2, lat - 0.05, y + 0.012), Z4);
        for (const sg of [1, -1]) {
          // (the bank down to the meadow)
          const lo = sg * 3.62, hi = sg * 5.2;
          if (sg > 0) land.quad(P(a, lo, y), P(a, hi, N_FIELD_Y), P(a2, hi, N_FIELD_Y), P(a2, lo, y), Z4[0], Z4[0], Z4[0], Z4[0], [0.95, 1, 0.88]);
          else land.quad(P(a, hi, N_FIELD_Y), P(a, lo, y), P(a2, lo, y), P(a2, hi, N_FIELD_Y), Z4[0], Z4[0], Z4[0], Z4[0], [0.95, 1, 0.88]);
        }
      }
    } else {
      // a canal: 12 m wide, crossing under the track at its skew
      const water = part.bucket('nWater');
      const y = N_FIELD_Y + 0.015, hw = 6;
      for (let a = -150; a < 150; a += 30) {
        const a2 = a + 30;
        groundQuad(water, P(a, -hw, y), P(a, hw, y), P(a2, hw, y), P(a2, -hw, y), Z4);
      }
    }
  }

  /** F-89 C.7: the board 2,000 and 1,000 m before a node, on a post beside the track. */
  signAt(part, edge, ox, oz, sSig, entries, q) {
    const top = topAt(edge, sSig);
    const lat = GW.half + 1.6;
    const x = q.x - ox + q.nx * lat, z = q.z - oz + q.nz * lat;
    const w = 2.4, h = 1.8, yMid = top + 1.9;
    const topY = yMid + h / 2 - 0.05;
    const H = topY - N_FIELD_Y + 0.1;
    part.bucket('post').addGeo(new THREE.CylinderGeometry(0.05, 0.05, H, 6), mat(x, N_FIELD_Y + H / 2, z, 0));
    const tex = directionTex(entries, false, true);
    const m = this.sc.signMesh(part.group, part, tex, w, h, x - Math.sin(q.h) * 0.07, yMid, z - Math.cos(q.h) * 0.07, q.h + Math.PI, 0.3);
    m.material.alphaTest = 0.5;
  }

  /** The meadow beside a track (field tones to N_FIELD_OUT), and the tree rows every 300 to 500 m. */
  landAndTrees(part, edge, s0, s1, ox, oz, opts = {}) {
    const land = part.bucket('land', true);
    const seed = edge.seed >>> 0;
    const lay = -0.008 - ((seed % 4096) / 4096) * 0.22;
    const rows = [];
    const n = Math.max(1, Math.ceil((s1 - s0) / 10));
    for (let k = 0; k <= n; k++) {
      const s = s0 + ((s1 - s0) * k) / n;
      const q = edge.line.sample(s, {});
      rows.push({ s, x: q.x - ox, z: q.z - oz, nx: q.nx, nz: q.nz });
    }
    const uvG = (p) => [(p[0] + ox) / 7, -(p[2] + oz) / 7];
    for (const sg of [1, -1]) {
      for (let r = 0; r + 1 < rows.length; r++) {
        const A = rows[r], B = rows[r + 1];
        const tone = TONES[Math.floor(hash01(seed * 31 + Math.floor((A.s + 5) / 130), sg > 0 ? 71 : 72) * TONES.length)];
        const L = (R, lat, y) => [R.x + R.nx * sg * lat, y, R.z + R.nz * sg * lat];
        const q0 = [L(A, 0, N_FIELD_Y + lay), L(A, N_FIELD_OUT, N_FIELD_Y + lay), L(B, N_FIELD_OUT, N_FIELD_Y + lay), L(B, 0, N_FIELD_Y + lay)];
        groundQuad(land, q0[0], q0[1], q0[2], q0[3], q0.map(uvG), tone);
        const q1 = [L(A, N_FIELD_OUT, N_FIELD_Y + lay), L(A, N_FIELD_OUT + 18, -1.75), L(B, N_FIELD_OUT + 18, -1.75), L(B, N_FIELD_OUT, N_FIELD_Y + lay)];
        groundQuad(land, q1[0], q1[1], q1[2], q1[3], q1.map(uvG), tone);
      }
    }
    // tree rows, never within 12 m of a track
    const spacing = 300 + hash01(seed, 401) * 200;
    const start = hash01(seed, 402) * spacing;
    // lines near enough to keep clear of (sampled every 12 m)
    const bad = [];
    const pushLine = (ln, a, b) => {
      for (let s = a; s <= b; s += 12) {
        const q = ln.sample(s, {});
        bad.push(q.x, q.z);
      }
    };
    if (edge.from) {
      for (const arm of Object.values(edge.from.arms)) if (arm !== edge) pushLine(arm.line, 0, Math.min(arm.L, 360));
    }
    if (edge.end) {
      for (const arm of Object.values(edge.end.arms)) if (arm !== edge) pushLine(arm.line, 0, Math.min(arm.L, 360));
    }
    if (edge.join) {
      for (let d = 0; d <= 360; d += 12) {
        const jp = joinPose(edge, d);
        bad.push(jp.x, jp.z);
      }
    }
    const clear = (x, z) => {
      for (let k = 0; k < bad.length; k += 2) if (Math.hypot(x - bad[k], z - bad[k + 1]) < 12.5) return false;
      if (opts.avoid) for (const q of opts.avoid) if (Math.hypot(x - q.x, z - q.z) < 13) return false;
      return true;
    };
    const rng = mulberry32((seed ^ Math.imul(Math.floor(s0 / 100) + 3, 0x5bd1e995)) >>> 0);
    for (let sRow = start; sRow < edge.L; sRow += spacing) {
      if (sRow < s0 || sRow >= s1) continue;
      const q = edge.line.sample(sRow, {});
      for (const sg of [1, -1]) {
        const kind = hash01(seed, 411) < 0.45 ? 'poplar' : hash01(seed, 412) < 0.5 ? 'oak' : 'ash';
        for (let lat = 14; lat <= N_FIELD_OUT; lat += 9) {
          if (rng() < 0.15) continue;
          const l = sg * (lat + (rng() - 0.5) * 4);
          const x = q.x + q.nx * l, z = q.z + q.nz * l;
          if (!clear(x, z)) continue;
          part.trees.push({ x, y: N_FIELD_Y - 0.03, z, kind, scale: 0.82 + rng() * 0.35, shade: 0.97, rot: rng() * 6.28 });
        }
      }
    }
  }

  // ------------------------------------------------------------------ build: an edge's 200 m chunk
  buildEdgeChunk(key, d) {
    const { edge, s0, s1 } = d;
    const o = edge.line.sample(s0, {});
    const ox = o.x, oz = o.z;
    const part = this.begin(key, ox, oz);
    const topFn = (s) => topAt(edge, s);
    const bankFn = (s) => bankAt(edge, s);
    // what deck lies where in [s0, s1]: merged stretches first, the rest is this edge's own
    const merged = [];
    const cl = (x, y) => [Math.max(s0, x), Math.min(s1, y)];
    if (d.node) {
      const nm = d.node;
      if (nm.primary) {
        const [a, b] = cl(0, nm.nose);
        if (b - a > 0.5) merged.push({ type: 'node', a, b, nm });
      }
    }
    if (d.join) {
      const ji = d.join;
      const [a, b] = cl(ji.sCut, edge.join.s);
      if (b - a > 0.5) merged.push({ type: 'join', a, b, ji });
    }
    if (d.gateStart && d.gateEdgeKind === 'start') {
      const [a, b] = cl(0, d.gateStart.nose);
      if (b - a > 0.5) merged.push({ type: 'gate', a, b, gate: d.gateStart, start: true });
    }
    if (d.gateEnd && edge.kind === 'off') {
      const [a, b] = cl(edge.L - d.gateEnd.nose, edge.L);
      if (b - a > 0.5) merged.push({ type: 'gate', a, b, gate: d.gateEnd, start: false });
    }
    // the edge's own deck: [s0, s1] less what is merged, and less what lies before the sibling's nose
    let own = [[s0, s1]];
    let loCut = null;
    if (d.node && !d.node.primary && d.node.edge === edge) loCut = d.node.noseB;
    for (const m of merged) {
      const arr = [];
      for (const [a, b] of own) {
        if (m.b <= a + 0.5 || m.a >= b - 0.5) {
          arr.push([a, b]);
          continue;
        }
        if (m.a > a + 0.5) arr.push([a, m.a]);
        if (b > m.b + 0.5) arr.push([m.b, b]);
      }
      own = arr;
    }
    if (loCut != null) {
      own = own.map(([a, b]) => [Math.max(a, loCut), b]).filter(([a, b]) => b - a > 0.5);
    }
    // own deck segments
    for (const [a, b] of own) {
      if (b - a < 0.5) continue;
      const rows = this.rowsFor(edge, a, b, ox, oz, topFn, bankFn);
      this.deck(part, rows);
    }
    // merged stretches
    for (const m of merged) {
      if (m.type === 'node') {
        const sib = m.nm.sibling;
        const secondAt = (row) => {
          const sb = sib.line.project(row.wx, row.wz, row.s, {});
          const q = sib.line.sample(sb.s, {});
          return rel(q, ox, oz, {});
        };
        this.mergeDeck(part, edge, ox, oz, m.a, m.b, secondAt, () => GW.low);
      } else if (m.type === 'join') {
        const jline = edge.join.line;
        const sJ = edge.join.s;
        const secondAt = (row) => {
          const dj = jline.project(row.wx, row.wz, sJ - row.s, {}).s;
          const jp = joinPose(edge, dj);
          return rel(jp, ox, oz, {});
        };
        this.mergeDeck(part, edge, ox, oz, m.a, m.b, secondAt, () => GW.low);
      } else if (m.type === 'gate') {
        const g = m.gate, sec = g.secondEdge;
        const secondAt = (row) => {
          const t = m.start ? row.s : edge.L - row.s;
          const q = sec.line.sample(clamp(t, 0, sec.L), {});
          return rel(q, ox, oz, {});
        };
        this.mergeDeck(part, edge, ox, oz, m.a, m.b, secondAt, topFn);
      }
    }
    // pillars under the deck (not on the sibling before its nose)
    const pillarRanges = [];
    if (d.node && !d.node.primary && d.node.edge === edge) {
      const lo = Math.max(s0, d.node.noseB);
      if (s1 > lo + 0.5) pillarRanges.push([lo, s1]);
    } else {
      pillarRanges.push([s0, s1]);
    }
    this.pillars(part, edge, ox, oz, pillarRanges, topFn);
    // what passes below (only the edge's own crossings)
    for (const c of edge.crossings || []) if (c.s >= s0 && c.s < s1) this.crossing(part, edge, c, ox, oz);
    // the boards 2,000 and 1,000 m before a node
    if (d.entries && edge.end) {
      for (const back of [2000, 1000]) {
        const sSig = edge.L - back;
        if (sSig >= s0 && sSig < s1) this.signAt(part, edge, ox, oz, sSig, d.entries, edge.line.sample(sSig, {}));
      }
    }
    let avoid = null;
    for (const g of [d.gateStart, d.gateEnd]) {
      if (!g) continue;
      avoid ||= [];
      for (let d = 0; d <= 380; d += 12) {
        const q = g.secondEdge.line.sample(d, {});
        avoid.push({ x: q.x, z: q.z });
      }
    }
    this.landAndTrees(part, edge, s0, s1, ox, oz, avoid ? { avoid } : {});
    return this.finish(part);
  }

  // ------------------------------------------------------------------ build: a join's chunk
  buildJoin(key, d) {
    const { edge, j, ji, s0, s1 } = d;
    const line = j.line;
    const ox = line.sample(s0, {}).x, oz = line.sample(s0, {}).z;
    const part = this.begin(key, ox, oz);
    const fake = { kind: 'track', k: 1, seed: (edge.seed ^ 0x6a01) >>> 0, line, L: j.L, crossings: [], spans: [], join: null, from: null, end: null };
    const topFn = () => GW.low;
    const bankFn = (s) => {
      const q = line.sample(s, {});
      const b = clamp(Math.atan((GW.v * GW.v * q.k) / 9.81), (-GW.bankMax * Math.PI) / 180, (GW.bankMax * Math.PI) / 180);
      return b * smooth01((s - ji.nose) / 150);
    };
    const a = Math.max(s0, ji.dB);
    if (s1 > a + 0.5) {
      const rows = this.rowsFor(fake, a, s1, ox, oz, topFn, bankFn);
      this.deck(part, rows);
      this.pillars(part, fake, ox, oz, [[a, s1]], topFn);
    }
    const avoid = [];
    for (let d = 0; d <= 380; d += 12) avoid.push(joinPose(edge, d));
    this.landAndTrees(part, fake, s0, s1, ox, oz, { avoid });
    return this.finish(part);
  }

  // ------------------------------------------------------------------ build: the gatehouse's second track
  buildSecond(key, d) {
    const { gate, s0, s1 } = d;
    const edge = gate.secondEdge;
    const line = edge.line;
    const ox = line.sample(s0, {}).x, oz = line.sample(s0, {}).z;
    const part = this.begin(key, ox, oz);
    const topFn = (s) => topAt(edge, s);
    const bankFn = (s) => {
      const q = line.sample(s, {});
      const v = speedAt(edge, s);
      const b = clamp(Math.atan((v * v * q.k) / 9.81), (-GW.bankMax * Math.PI) / 180, (GW.bankMax * Math.PI) / 180);
      return b * smooth01((s - gate.nose) / 150);
    };
    const a = Math.max(s0, gate.nose);
    if (s1 > a + 0.5) {
      const rows = this.rowsFor(edge, a, s1, ox, oz, topFn, bankFn);
      this.deck(part, rows);
      this.pillars(part, edge, ox, oz, [[a, s1]], topFn);
    }
    const avoid = [];
    const dirX = Math.sin(gate.hOut), dirZ = Math.cos(gate.hOut);
    for (let t = 0; t <= 380; t += 12) avoid.push({ x: gate.our.x + dirX * t, z: gate.our.z + dirZ * t });
    this.landAndTrees(part, edge, s0, s1, ox, oz, { avoid });
    // it ends behind trees
    if (s1 >= GATE_L - 1) {
      const q = line.sample(GATE_L - 2, {});
      const rng = mulberry32((edge.seed ^ 0x51a7) >>> 0);
      for (let k = 0; k < 26; k++) {
        const along = GATE_L + 2 + rng() * 36, lat = (rng() - 0.5) * 46;
        const x = q.x + Math.sin(q.h) * along + -Math.cos(q.h) * lat;
        const z = q.z + Math.cos(q.h) * along + Math.sin(q.h) * lat;
        part.trees.push({ x, y: N_FIELD_Y - 0.03, z, kind: rng() < 0.5 ? 'oak' : 'ash', scale: 1.0 + rng() * 0.4, shade: 1, rot: rng() * 6.28 });
      }
    }
    return this.finish(part);
  }

  // ------------------------------------------------------------------ build: the gatehouse
  buildGatehouse(key, d) {
    const g = d.gate;
    const e = g.gateEdge;
    const q0 = e.line.sample(g.gateEnd ? e.L : 0, {});
    const ox = q0.x, oz = q0.z;
    const part = this.begin(key, ox, oz);
    // a gate at the end of its N-road (the arm): the last 12 m of the road; at its start (a way off):
    // the 12 m before the road begins, on the track side, so you come out onto the road ahead
    const sF = g.gateEnd ? e.L - 12 : -12;
    const sB = sF + 12;
    const blue = part.bucket('building', true);
    const dark = part.bucket('dark');
    // a box along the road, at `lat` from l0 to l1, `y` from y0 to y1
    const box = (b, l0, l1, y0, y1, col) => {
      const sM = (sF + sB) / 2;
      const q = e.line.sample(sM, {});
      const lc = (l0 + l1) / 2;
      const x = q.x - ox + q.nx * lc, z = q.z - oz + q.nz * lc;
      b.addGeo(new THREE.BoxGeometry(Math.abs(l1 - l0), y1 - y0, sB - sF), mat(x, (y0 + y1) / 2, z, q.h), col);
    };
    // walls and beam (plain blue boxes)
    for (const [l0, l1] of [[-3.9, -3.65], [-0.25, 0.25], [3.65, 3.9]]) box(blue, l0, l1, NY, 3.4, BLUE);
    box(blue, -3.9, 3.9, 3.1, 3.4, BLUE);
    // the glass gables over the two openings
    for (const sg of [1, -1]) {
      const base0 = sg * 1.95 - 1.95, base1 = sg * 1.95 + 1.95, apexL = sg * 1.95 + sg * 0.6;
      const P = (s, l, y) => {
        const q = e.line.sample(s, {});
        return [q.x - ox + q.nx * l, y, q.z - oz + q.nz * l];
      };
      const yb = 3.4, ya = 4.9;
      const A0 = P(sF, base0, yb), A1 = P(sF, base1, yb), A2 = P(sF, apexL, ya);
      const B0 = P(sB, base0, yb), B1 = P(sB, base1, yb), B2 = P(sB, apexL, ya);
      const q = e.line.sample(sF, {});
      const fwd = [Math.sin(q.h), 0, Math.cos(q.h)];
      const faceTri = (a, b, c, ref) => {
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        if (nx * ref[0] + ny * ref[1] + nz * ref[2] >= 0) blue.tri(a, b, c, Z4[0], Z4[0], Z4[0], BLUE);
        else blue.tri(a, c, b, Z4[0], Z4[0], Z4[0], BLUE);
      };
      const faceQuad = (a, b, c, dd, ref) => {
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        if (nx * ref[0] + ny * ref[1] + nz * ref[2] >= 0) blue.quad(a, b, c, dd, Z4[0], Z4[0], Z4[0], Z4[0], BLUE);
        else blue.quad(a, dd, c, b, Z4[0], Z4[0], Z4[0], Z4[0], BLUE);
      };
      faceTri(A0, A1, A2, [-fwd[0], 0, -fwd[2]]);
      faceTri(B0, B1, B2, [fwd[0], 0, fwd[2]]);
      faceQuad(A0, B0, B2, A2, [0, 1, 0]);
      faceQuad(A1, B1, B2, A2, [0, 1, 0]);
    }
    // dark inside: floor, ceiling, walls and a back at the end of the box
    const P = (s, l, y) => {
      const q = e.line.sample(s, {});
      return [q.x - ox + q.nx * l, y, q.z - oz + q.nz * l];
    };
    const dq = (a, b, c, dd) => dark.quad(a, b, c, dd, Z4[0], Z4[0], Z4[0], Z4[0]);
    // floor (just over the road or track)
    groundQuad(dark, P(sF, -3.65, NY + 0.02), P(sF, 3.65, NY + 0.02), P(sB, 3.65, NY + 0.02), P(sB, -3.65, NY + 0.02), Z4);
    // ceiling (facing down)
    dark.quad(P(sF, 3.65, 3.1), P(sF, -3.65, 3.1), P(sB, -3.65, 3.1), P(sB, 3.65, 3.1), Z4[0], Z4[0], Z4[0], Z4[0]);
    // inner side walls and the middle wall's two faces
    for (const [l, sgn] of [[-3.65, 1], [3.65, -1], [-0.25, -1], [0.25, 1]]) {
      const a = P(sF, l, NY), b = P(sF, l, 3.1), c = P(sB, l, 3.1), dd = P(sB, l, NY);
      // winding: the face must point toward the opening (sgn * lat)
      const q = e.line.sample(sF, {});
      const ref = [q.nx * sgn, 0, q.nz * sgn];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * ref[0] + ny * ref[1] + nz * ref[2] >= 0) dq(a, b, c, dd);
      else dq(a, dd, c, b);
    }
    // the dark back wall at the far end of the box (facing the facade)
    {
      const q = e.line.sample(sF, {});
      const a = P(sB, -3.65, NY), b = P(sB, -3.65, 3.1), c = P(sB, 3.65, 3.1), dd = P(sB, 3.65, NY);
      const ref = [-Math.sin(q.h), 0, -Math.cos(q.h)];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * ref[0] + ny * ref[1] + nz * ref[2] >= 0) dq(a, b, c, dd);
      else dq(a, dd, c, b);
    }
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
    if (far > 1700 || ds < -600) continue; // (the track is drawn 1,700 m ahead and 500 m behind)
    const vis = chainVisFor(view, car.variant);
    vis.colors.paint.setHex(car.color);
    poseFn(vis, q.x, q.z, q.yaw, q.pitch, q.roll, q.y);
    vis.wheels.roll.set(((car.odo % 4096) + 4096) % 4096, 0, car.v / 60);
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
