// F-48, the high land, build C: the far land's N-roads from its one map (farMap.js), as the edges and nodes
// the N-road net drives on (nroad.js). Every hub is one NNode and every link one NEdge, made when first
// asked for and kept by id, from whichever end you come. Numbers only: no Three.js.
import { MAP, MapLine, armsOf, frameOf, landAt, lineOf, unpack } from './farMap.js';
import { GuideMap, lowEnd } from './guideMap.js';
import { FarGround } from './farGround.js';
import { NEdge, NNode, VILLAGES } from './nroad.js';
import { BAY, BAY_HALF } from './ride.js';
import { levelFor } from './rideSights.js';
import { junction } from './junctions.js';
import { ringOf } from './junctionDrive.js';
import { guardrailLat } from './layout.js';
import { relicsNear } from './landmarks.js';
import { TUNNEL, inFarLand } from './tunnel.js';
import { CONFIG } from './config.js';
import { hash01, wrapAngle } from './util.js';

const PLACE_M = 15000; // m from the junction: further out the way home has only the motorway's number
const TURN = (150 * Math.PI) / 180; // two arms at least so far apart are one road that goes on

/** How long a link is, from its control points: near enough to choose a way by. */
const lengthOf = (rows) => rows.reduce((m, p, i) => m + (i ? Math.hypot(p[0] - rows[i - 1][0], p[2] - rows[i - 1][2]) : 0), 0);

export class FarRoads {
  constructor(net, j, frame) {
    Object.assign(this, { net, j, frame });
    const rows = (this.rows = MAP.links.map((l) => unpack(l.p)));
    // F-89: the guideway, whose ramps come down to the gatehouses on a bank of their own
    this.guide = new GuideMap(frame);
    const roads = [...rows, ...MAP.gates.map((g) => unpack(g.arm.p))], tracks = [...MAP.guideway.tracks, ...MAP.hops].map((t) => unpack(t.p));
    for (const g of MAP.gates) for (const w of ['off', 'on']) {
      const r = unpack(g[w].p), n = lowEnd(r, w === 'on');
      roads.push(w === 'on' ? r.slice(0, n + 1) : r.slice(-n - 1));
      tracks.push(w === 'on' ? r.slice(n) : r.slice(0, r.length - n));
    }
    this.ground = new FarGround({
      land: landAt, frame, roads, tracks,
      hubs: MAP.hubs.filter((h) => h.type === 'hub'), valley: MAP.motorways[0].pts, pads: levelFor(),
    });
    // (level ground for the old places beside the motorway; one a road runs through is not there: scenery.js asks the same)
    for (const m of relicsNear(TUNNEL.b, TUNNEL.c, { road: net.road })) {
      const w = net.road.toWorld(m.s, m.lat, {});
      if (!this.ground.roadWithin(w.x, w.z, m.r + 40)) this.ground.pads.push({ ...frame.map(w.x, w.z), r: m.r + 55 });
    }
    this.edges = new Map(); // link id -> NEdge
    this.gates = new Map(); // stop -> the NEdge from its gatehouse
    this.nodes = MAP.hubs.map((h) => {
      const w = frame.world(h.x, h.z), ring = h.type === 'ring';
      return new NNode({
        type: ring ? 'aansluiting' : 'roundabout', x: w.x, z: w.z, y: h.y, h: 0, far: true,
        seed: Math.imul(h.id + 1, 0x85ebca6b) >>> 0, hub: ring ? null : { id: h.id, map: this },
      });
    });
    this.arms = MAP.hubs.map((h) => armsOf(h.id));
    const len = rows.map(lengthOf);
    this.findHome(len);
    this.findPass(len);
    this.numbers(rows);
    this.lorries();
  }

  /** The shortest way to the junction from every hub: how far, and by which link. */
  findHome(len) {
    this.homeD = MAP.hubs.map((h) => (h.type === 'ring' ? 0 : Infinity));
    this.homeBy = MAP.hubs.map(() => null);
    const todo = new Set(MAP.hubs.map((h) => h.id));
    while (todo.size) {
      let at = null;
      for (const id of todo) if (at == null || this.homeD[id] < this.homeD[at]) at = id;
      todo.delete(at);
      for (const { link, end } of this.arms[at]) {
        const o = end ? link.a : link.b, d = this.homeD[at] + len[link.id];
        if (d >= this.homeD[o]) continue;
        this.homeD[o] = d;
        this.homeBy[o] = link.id;
      }
    }
  }

  /** By which link the nearest mountain pass is reached from every hub (at its foot: the pass itself), for the signs. */
  findPass(len) {
    const d = MAP.hubs.map(() => Infinity);
    this.passBy = MAP.hubs.map(() => null);
    for (const l of MAP.links) if (l.pass) for (const h of [l.a, l.b]) [d[h], this.passBy[h]] = [0, l.id];
    for (let more = true; more;) {
      more = false;
      for (const l of MAP.links) for (const [h, o] of [[l.a, l.b], [l.b, l.a]]) {
        if (l.pass || MAP.hubs[o].type === 'ring' || d[o] + len[l.id] >= d[h]) continue;
        d[h] = d[o] + len[l.id];
        this.passBy[h] = l.id;
        more = true;
      }
    }
  }

  /** One number for a road that goes on over its hubs, and the same on both sides of the junction. */
  numbers(rows) {
    const of = MAP.links.map((l) => l.id), root = (i) => (of[i] === i ? i : (of[i] = root(of[i])));
    const out = (link, end) => {
      const r = rows[link.id], a = end ? r[r.length - 1] : r[0], b = end ? r[r.length - 2] : r[1];
      return Math.atan2(b[0] - a[0], b[2] - a[2]);
    };
    for (const arms of this.arms) {
      const big = arms.filter((a) => a.link.cls === 'N-80'), pairs = [], used = new Set();
      big.forEach((a, i) => big.slice(i + 1).forEach((b) => pairs.push({ a, b, t: Math.abs(wrapAngle(out(a.link, a.end) - out(b.link, b.end))) })));
      for (const { a, b, t } of pairs.sort((p, q) => q.t - p.t)) {
        if (t < TURN || used.has(a) || used.has(b)) continue;
        used.add(a).add(b);
        of[root(a.link.id)] = root(b.link.id);
      }
    }
    of[root(this.arms[0][0].link.id)] = root(this.arms[1][0].link.id);
    const taken = new Set(), num = new Map();
    this.num = MAP.links.map((l) => {
      if (l.cls !== 'N-80') return null;
      const r = root(l.id);
      if (!num.has(r)) {
        let n = 200 + Math.floor(hash01(r, 811) * 190);
        while (taken.has(n)) n = 200 + ((n - 199) % 190);
        taken.add(n);
        num.set(r, `N${n}`);
      }
      return num.get(r);
    });
  }

  /** Links no lorry takes: the passes, and a road from whose far hub only such roads go on. */
  lorries() {
    const no = (this.noLorries = new Set(MAP.links.filter((l) => l.pass).map((l) => l.id)));
    for (let more = true; more;) {
      more = false;
      this.arms.forEach((arms, id) => {
        const open = arms.filter((a) => !no.has(a.link.id));
        if (MAP.hubs[id].type === 'ring' || open.length !== 1) return;
        no.add(open[0].link.id);
        more = true;
      });
    }
  }

  edge(id) {
    let e = this.edges.get(id);
    if (e) return e;
    const link = MAP.links[id], end = [link.a, link.b].findIndex((h) => MAP.hubs[h].type === 'ring');
    const seed = Math.imul(id + 1, 0x9e3779b1) >>> 0, sg = end < 0 ? 0 : MAP.hubs[end ? link.b : link.a].sg;
    e = new NEdge({
      from: this.nodes[link.a], cls: link.cls, num: this.num[id], seed,
      root: end < 0 ? null : { j: this.j, sg, lat: Math.abs(ringOf(this.j, sg).lat), G: guardrailLat(), way: this.net.way, end },
      mapped: {
        link, line: lineOf(link, this.frame), to: this.nodes[link.b], ground: this.ground, map: this, noLorries: this.noLorries.has(id),
        bays: MAP.viewpoints.filter((v) => v.link === id && v.bay).map((v) => ({ c: v.s, sg: v.bay, h: v.h + this.frame.h })),
        village: VILLAGES[Math.floor(hash01(seed, 812) * VILLAGES.length)],
      },
    });
    e._bridges = this.ground.bridgesOn(e.line);
    this.edges.set(id, e);
    if (end >= 0) this.nodes[end ? link.b : link.a]._arms = [{ h: this.heading(e, end), edge: e, end, role: end ? 'from' : 'on' }];
    return e;
  }

  /** The road from the gatehouse of stop `id` (its s 0) to its hub. */
  gateEdge(id) {
    let e = this.gates.get(id);
    if (e) return e;
    const g = MAP.gates[id], G = this.guide.gates[id], seed = Math.imul(id + 201, 0x9e3779b1) >>> 0;
    const from = new NNode({ type: 'gate', x: G.x, z: G.z, y: G.y, h: G.h, seed: (seed * 31 + 7) >>> 0, far: true });
    e = new NEdge({
      from, cls: 'N-80', num: this.numAt(g.hub), seed,
      mapped: {
        link: { id: `gate${id}`, a: null, b: g.hub, cls: 'N-80', bends: g.arm.bends, pass: g.arm.pass }, line: new MapLine(unpack(g.arm.p).reverse(), this.frame),
        to: this.nodes[g.hub], ground: this.ground, map: this, noLorries: true, gate: G, bays: [{ c: BAY.a0 + BAY_HALF, sg: 1, h: null }], village: G.name,
      },
    });
    e._bridges = this.ground.bridgesOn(e.line);
    from._arms = [{ h: this.heading(e, 0), edge: e, end: 0, role: 'from' }];
    this.gates.set(id, e);
    return e;
  }

  /** The number of the first N-road at a hub. */
  numAt(hub) {
    const arm = this.arms[hub].find((a) => this.num[a.link.id]);
    return arm ? this.num[arm.link.id] : null;
  }

  /** Where stop `id` lets you off, and what its signs say: the one nearest home by road leads to the motorway. */
  wayOff(id) {
    const edge = this.gateEdge(id), hub = MAP.gates[id].hub;
    if (MAP.gates.some((g) => this.homeD[g.hub] < this.homeD[hub])) return { edge, num: edge.num, place: edge.village };
    return { edge, num: this.j.route, place: this.j.place[0], motorway: true };
  }

  /** The way out along an edge from one of its ends. */
  heading(e, end) {
    const h = e.line.sample(end ? e.L : 0, {}).h;
    return end ? wrapAngle(h + Math.PI) : h;
  }

  /** The junction's own N-road on side sg. */
  root(sg) {
    return this.edge(this.arms[MAP.hubs.find((h) => h.type === 'ring' && h.sg === sg).id][0].link.id);
  }

  /** A hub's arms, in the order the net's own nodes have them. */
  armsAt(id) {
    const arms = this.arms[id].map(({ link, end }) => {
      const edge = this.edge(link.id);
      return { h: this.heading(edge, end), edge, end, role: link.cls === 'N-80' ? 'on' : 'minor' };
    });
    for (const g of MAP.gates) if (g.hub === id) arms.push({ h: this.heading(this.gateEdge(g.id), 1), edge: this.gateEdge(g.id), end: 1, role: 'gate' });
    return arms.sort((a, b) => wrapAngle(b.h) - wrapAngle(a.h));
  }

  /** Make the next road ahead before it is needed, one a step. */
  warm(edge) {
    const { a, b } = edge.mapped.link;
    for (const id of [a, b]) if (id != null) for (const { link } of this.arms[id]) if (!this.edges.has(link.id)) return void this.edge(link.id);
  }

  /** Is this edge the shortest way back to the motorway from this hub? */
  leadsHome(id, e) {
    return !!e.mapped && this.homeBy[id] === e.mapped.link.id;
  }

  homeSign(id) {
    return { num: this.j.route, place: this.homeD[id] > PLACE_M ? '' : this.j.place[0], motorway: true };
  }
}

/** The map's roads for this net, or null: this is not the motorway the map was made for. */
export function highLandOf(net) {
  if (!CONFIG.tunnels) return null;
  const j = junction(2), { road } = net;
  if (!inFarLand(j.sBridge)) return null;
  const frame = frameOf(road, j.sBridge), pts = MAP.motorways[0].pts;
  const off = [0, pts.length >> 1, pts.length - 1].some((i) => {
    const w = frame.world(...pts[i]), p = road.sample(TUNNEL.b + i * 100, {});
    return Math.hypot(p.x - w.x, p.z - w.z) > 0.5;
  });
  const rings = MAP.hubs.filter((h) => h.type === 'ring').every((h) => Math.abs(ringOf(j, h.sg).lat + h.x) < 0.1);
  if (!off && rings) return new FarRoads(net, j, frame);
  console.warn('the high land: this motorway is not the one its map was made for; the far land has only its junction');
  return null;
}
