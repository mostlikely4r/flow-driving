// F-89 build D: the cars on the guideway and the chains they form. No Three.js and no world: the
// sim never knows the world. A car is { edge or join, s, v, a, variant, color, to }: `s` is metres
// along its edge, or on a join line its metres before the join (`join` is one of the edge's joins, `joinOf`
// the edge); `to` is its choice at the next node, drawn when it enters the edge. The rule runs for every
// car and for you at 1/30 s, from the state before the step:
//
//   gap  = distance to the car ahead, bumper to bumper, minus the wanted gap
//   want = 200 km/h with nobody within 400 m
//        = min(215 km/h, v_ahead + (gap > 0 ? min(4.2, 0.2 * gap) : gap)) otherwise
//   a    = clamp(a_ahead + 0.8 * (want - v), -1.5, 1.5)
//
// The wanted gap is 1 m; 60 m for a link that gives way (a chain is at most six cars); 15 m to a car
// coming down the joining track, and on an `off` edge; 8 m from `decide` before a node between a car
// and one going another way, and between cars on the two arms of a node until the nose. A wanted gap
// that grows moves at most wRate (1 m/s), so no car is slammed to -1.5 m/s² and a car still closing
// behind it can match it; it falls at once. Where `speedAt` is below the normal 200 km/h the track's
// own profile wins (and the rule can only hold it back for a car ahead).
// On a ramp up to a join the row is kept in time, not in metres: a car's `s` and `v` there are what they would be
// at 200 km/h (`rowOf`, guideway.js), so cars that are still slower come in at their place in the row.
import { GW, bankOf, joinPose, joinSpeed, metresOf, rowLeft, speedAt, bankAt, topAt, noseS } from './guideway.js';
import { VARIANTS } from './variants.js';
import { lookFor } from './archetypes.js';
import { clamp, mulberry32 } from './util.js';

export const CH = {
  dt: 1 / 30, // s: the rule's step
  gain: 0.8, acc: 1.5, // the rule's gain (1/s) and the most it asks (m/s²)
  vMax: 215 / 3.6, // m/s: the most `want` reaches, to close up
  near: 400, // m: with nobody ahead within this, want is 200 km/h
  close: 4.2, kGap: 0.2, // m/s, 1/s: how much faster than the car ahead a car may want, by the gap
  wRate: 1.0, // m/s: a wanted gap grows at most this fast (it falls at once)
  gap: 1, seventh: 60, joinGap: 15, offGap: 15, leaveGap: 8, max: 6, // m, m, ...: the wanted gaps
  stay: [100, 260], rest: [70, 110], restGap: 20, restRate: 0.4, // s, s, m, m/s: how long a car stays docked before it lets go for a while, how long that is, how far and how gently
  partFrom: 950, partRate: 0.5, // m before a node, m/s: from where and how fast cars that part open up
  joinFrom: 1500, // m before a join where the two tracks are one row
  far: 1700, // m: a car farther than this from you is gone
  gate: 400, // m: a car that drove into the gatehouse less than this ahead of you is on the track ahead
  many: 14, // the most cars there are at once
};
export const CHAIN_BODIES = ['hatch', 'sedan', 'estate', 'suv'];
const PAINT = [0xf1f0ea, 0xa9c8e6, 0xd2a24c, 0xf1f0ea, 0xbfd6ea]; // (as the motorway's convoys)

/** The node at the end of `edge`, from where the ride is: `edge.end`, or its start node when it is the previous edge. */
function nodeAfter(edge, ride) {
  if (!edge) return null;
  if (edge.end) return edge.end;
  const cur = ride.edge;
  return cur && cur.from && cur.from.edge === edge ? cur.from : null;
}

/** The arm you take with no choice: `on` at a way off, `main` at a split. */
export function defaultName(node) {
  return node.type === 'off' ? 'on' : node.main;
}

function drawTo(rng, node) {
  if (node.type === 'off') return rng() < 0.25 ? 'off' : 'on'; // at an off 1 in 4 goes off
  return rng() < 0.5 ? 'left' : 'right'; // at a split half and half
}

/** F-89 D.7: a car's pose on the track: its height, slope and bank as your car has them. */
export function carPose(car) {
  if (car.join) {
    const j = car.join, d = metresOf(j, car.s), p = joinPose(j, d);
    // (the join line runs backwards from the merge: its slope and its bank are the other way about)
    return { x: p.x, z: p.z, y: p.y + GW.lane, yaw: p.h, pitch: Math.atan(j.line.gradeAt(d)), roll: bankOf(j.line, d, joinSpeed(j, d)) };
  }
  const E = car.edge, s = car.s;
  const p = E.line.sample(s, {});
  const slope = (topAt(E, s + 1) - topAt(E, s - 1)) / 2;
  return { x: p.x, z: p.z, y: topAt(E, s) + GW.lane, yaw: p.h, pitch: -Math.atan(slope), roll: -bankAt(E, s) };
}

/** How fast a car really goes. */
export const carSpeed = (car) => (car.join ? (car.v * joinSpeed(car.join, metresOf(car.join, car.s))) / GW.v : car.v);

/** F-89 D.7: the indicator a car shows: from decide to the nose, when it leaves the default arm. */
export function carIndicator(c) {
  if (c.join || !c.edge) return 0;
  const E = c.edge;
  if (E.kind === 'track' && E.end && c.to && E.L - c.s <= GW.decide && c.to !== defaultName(E.end)) {
    return c.to === 'left' ? -1 : 1;
  }
  if (c.past && c.s < c.past.nose) return c.past.dir;
  return 0;
}

// ------------------------------------------------------------------ the chains
export class Chains {
  /** Made when the ride starts: `edge` is the arm you drove in on, `end` the gatehouse's end of it. */
  constructor(ride, edge, end) {
    this.ride = ride;
    this.cars = [];
    this.me = { me: true, len: ride.p.len, v: ride.v, a: 0, edge: ride.edge, s: ride.s, to: null, leader: null, dist: Infinity, wgap: CH.gap, wg: null, dockL: null, dockT: 0, gap0: 0, broken: false };
    this.rng = mulberry32((ride.seed ^ 0x51a1c3) >>> 0);
    this.nextId = 1;
    this.ticks = 0; // the rule's steps so far
    this.accT = CH.dt; // (the first tick is at once: the rule sets your speed from the start)
    this.joins = null; // what comes in at each join of the ride's edge: { E, plans: [{ j, items }] }
    this.meChain = 1; // cars in your chain, yours included (1: you are alone)
    this.myGap = Infinity; // m: bumper gap to the nearest car of your chain (ahead or behind)
    this.planJoins();
    // D.5: a car that drove into the gatehouse less than 400 m ahead of you is on the track ahead, same body and colour
    const p = ride.p, dir = end ? 1 : -1;
    const live = ride.net.live.get(edge);
    const tr = live && live.tr[dir];
    if (tr) {
      const list = tr.vehicles
        .filter((v) => CHAIN_BODIES.includes(v.variant))
        .map((v) => ({ v, s: dir * v.u }))
        .filter((x) => x.s > p.s && x.s - p.s <= CH.gate)
        .sort((a, b) => a.s - b.s);
      for (const x of list) {
        if (this.cars.length >= CH.many) break;
        const look = lookFor(x.v);
        const car = this.add(ride.edge, x.s - p.s, x.v.v, x.v.variant, look ? look.color : 0x8d9296);
        this.enterEdge(car, ride.edge);
      }
    }
  }

  add(edge, s, v, variant, color) {
    const car = {
      id: this.nextId++, edge, join: null, joinOf: null, s, v, a: 0, variant, color,
      len: VARIANTS[variant].len, to: null, past: null, odo: 0, leader: null, dist: Infinity, wgap: CH.gap, wg: null, dockL: null, dockT: 0, gap0: 0, broken: false, joined: -1, linked: false,
    };
    this.cars.push(car);
    return car;
  }

  /** A car enters an edge (at its start, or at a join): its choice at the edge's next node is drawn now. */
  enterEdge(car, edge) {
    const node = nodeAfter(edge, this.ride);
    car.to = edge.kind === 'track' && node ? drawTo(this.rng, node) : null;
  }

  /** D.5: at every join of the ride's edge, 1 to 4 cars, planned when the edge is entered. */
  planJoins() {
    const E = this.ride.edge;
    this.joins = { E, plans: E.joins.map((j) => ({ j, items: this.planJoin() })) };
  }

  planJoin() {
    const n = 1 + Math.floor(this.rng() * 4);
    const items = [];
    for (let i = 0; i < n; i++) {
      const ahead = this.rng() < 0.7; // 7 in 10 come ahead of you
      let gap = 0, free = false;
      for (let k = 0; k < 12 && !free; k++) {
        gap = ahead ? 40 + this.rng() * 80 : 40 + this.rng() * 60; // (behind: up to 100 m, the far end of a 1,600 m join)
        free = !items.some((q) => q.ahead === ahead && Math.abs(q.gap - gap) < 15);
      }
      const variant = CHAIN_BODIES[Math.floor(this.rng() * CHAIN_BODIES.length)];
      const color = PAINT[Math.floor(this.rng() * PAINT.length)];
      if (free) items.push({ ahead, gap, variant, color, d: CH.joinFrom + (ahead ? -gap : gap), done: false });
    }
    return items;
  }

  /** D.5: when you are 1,500 m before a join, its cars start. */
  spawns() {
    const ride = this.ride;
    if (this.joins.E !== ride.edge) this.planJoins();
    for (const { j, items } of this.joins.plans) {
      if (ride.s >= j.s || rowLeft(ride.edge, j, ride.s) > CH.joinFrom) continue;
      for (const it of items) {
        if (it.done) continue;
        it.done = true;
        if (this.cars.length >= CH.many) continue;
        // an ahead car starts `gap` ahead of the front of your row, so it never appears inside your chain
        let d = it.d;
        if (it.ahead) {
          let cur = this.me, lead = 0;
          while (cur.leader && cur.dist < CH.near && lead + cur.dist < CH.near) {
            lead += cur.dist;
            cur = cur.leader;
          }
          const rho = cur.join ? cur.s : cur.edge === ride.edge ? rowLeft(cur.edge, j, cur.s) : 0;
          d = rho - it.gap;
          if (d < CH.joinGap) continue; // (your row is at the join already)
        }
        const car = this.add(null, d, GW.v, it.variant, it.color);
        car.join = j;
        car.joinOf = ride.edge;
        car.s = Math.min(d, j.row);
      }
    }
  }

  /** The player's own choice at the next node: `on`/`main` with none made. */
  playerTo() {
    const ride = this.ride, node = ride.edge && ride.edge.end;
    if (!node) return null;
    if (ride.choice) return ride.choice;
    return defaultName(node);
  }

  /**
   * The distance to `b` along the row if it is ahead of `a` in the same row, else Infinity. A join's
   * row mixes the two tracks by their distance to the join (and `a` before joining is in it too).
   */
  aheadOf(a, b) {
    const ride = this.ride;
    if (a.edge && b.edge && a.edge === b.edge) return b.s > a.s ? b.s - a.s : Infinity;
    if (a.join && b.join) return a.join === b.join && b.s < a.s ? a.s - b.s : Infinity;
    if (a.edge) {
      const E = a.edge;
      if (b.join) {
        if (b.joinOf !== E || b.join.s <= a.s) return Infinity;
        const rho = rowLeft(E, b.join, a.s);
        return b.s < rho ? rho - b.s : Infinity;
      }
      if (b.edge) {
        // F-89 D.6: the arms of a node are one row (the decks are one) until the nose: the other arm too
        if (E.from && b.edge.from === E.from && a.s <= noseS(E.from)) return b.s > a.s ? b.s - a.s : Infinity;
        const d = E.L - a.s;
        if (d <= CH.near + 10 && a.to) {
          const node = nodeAfter(E, ride);
          if (node && b.edge.from === node) return d + b.s; // (any of the node's arms: the one it takes, or another)
        }
      }
      return Infinity;
    }
    if (a.join) {
      const E = a.joinOf;
      if (b.edge === E) {
        const rho = rowLeft(E, a.join, b.s);
        return rho < a.s ? a.s - rho : Infinity;
      }
      if (b.edge) {
        const d = a.s + (E.L - a.join.s);
        if (d <= CH.near + 10 && a.to && E.end) {
          const arm = E.end.arms[a.to];
          if (arm && b.edge === arm) return d + b.s;
        }
      }
    }
    return Infinity;
  }

  /**
   * F-89 D.4: two tracks in one row by distance to the join, from 1,500 m before it. A car coming
   * down the joining track, and the car it comes in ahead of or behind, keep 15 m until it has
   * merged; then they are just two cars of the track and close up to 1 m.
   */
  joinRow(f, L) {
    if (!f.join && !L.join) return false;
    return (f.join ? f.joinOf : f.edge) === (L.join ? L.joinOf : L.edge);
  }

  /** F-89 D.6: from partFrom before a node (long chains: every gap that opens adds up), a car going another way than the one ahead falls back to 8 m. */
  parting(f, L) {
    if (!f.edge || !L.edge) return false;
    const E = f.edge;
    if (E.kind !== 'track') return false;
    const node = nodeAfter(E, this.ride);
    if (!node || E.L - f.s > CH.partFrom) return false;
    // a car leaving at a way off is leaving the track: it backs off from whatever is ahead (the off edge keeps 15 m)
    if (node.type === 'off' && f.to === 'off') return true;
    if (L.edge === E) return f.to !== L.to;
    const arm = f.to ? node.arms[f.to] : null;
    return L.edge !== arm;
  }

  /** The wanted gap between a follower and its leader, before the chain-of-six limit. */
  contextGap(f, L) {
    let g = CH.gap;
    if (f.edge && f.edge.kind === 'off') g = Math.max(g, CH.offGap);
    if (this.joinRow(f, L)) g = Math.max(g, CH.joinGap);
    if (this.parting(f, L) || this.armPair(f, L)) g = Math.max(g, CH.leaveGap);
    return g;
  }

  /** F-89 D.6: two cars on different arms of one node are one row until the follower has passed the nose. */
  armPair(f, L) {
    const F = f.edge, G = L.edge;
    if (!F || !G || F === G || !F.from || G.from !== F.from) return false;
    return f.s <= noseS(F.from);
  }

  /**
   * F-89 D.3: the wanted gap of `e`: the context gap, or 60 m where its docked link gives way.
   * A chain is at most six cars; when a run of docked links is longer, its newest link gives way
   * (an arriving car keeps the 60 m, not the docked tail; F-89 D, decision of 2026-12-31).
   */
  wanted(e) {
    const g = e.gap0;
    return g === CH.gap && e.broken ? CH.seventh : g;
  }

  /** Split every run of docked links (context gap 1) longer than six: its newest link gives way. */
  capRuns(ents) {
    const tops = new Map();
    for (const e of ents) {
      if (!e.dockL) continue;
      let x = e;
      while (x.dockL) x = x.dockL;
      if (!tops.has(x)) tops.set(x, []);
      tops.get(x).push(e);
    }
    // (root first, then each follower by its depth in the run)
    for (const [root, list] of tops) {
      const depth = (e) => {
        let d = 1;
        for (let x = e; x.dockL; x = x.dockL) d++;
        return d;
      };
      const all = [root, ...list].sort((a, b) => depth(a) - depth(b));
      let seg = all;
      const work = [seg];
      while (work.length) {
        seg = work.pop();
        if (seg.length <= CH.max) continue;
        let pick = null, key = null;
        for (let i = 1; i < seg.length; i++) {
          const e = seg[i];
          const k = [e.dockT, e.joined === e.dockT ? 0 : 1, e.id || 0];
          if (!key || k[0] > key[0] || (k[0] === key[0] && (k[1] > key[1] || (k[1] === key[1] && k[2] > key[2])))) {
            key = k;
            pick = i;
          }
        }
        seg[pick].broken = true;
        work.push(seg.slice(0, pick), seg.slice(pick));
      }
    }
  }

  /** Somewhere between two numbers of seconds, in ticks. */
  draw([a, b]) {
    return (a + this.rng() * (b - a)) / CH.dt;
  }

  /** One rule step at 1/30 s, from the state before the step. */
  tick() {
    const ride = this.ride, me = this.me;
    me.edge = ride.edge;
    me.s = ride.s;
    me.v = ride.v;
    me.to = this.playerTo();
    this.spawns();
    this.ticks++;
    const ents = [me, ...this.cars];
    for (const e of ents) {
      e.leader = null;
      e.dist = Infinity;
      e.broken = false;
    }
    for (const a of ents) {
      for (const b of ents) {
        if (a === b) continue;
        const d = this.aheadOf(a, b);
        if (d < a.dist) {
          a.dist = d;
          a.leader = b;
        }
      }
    }
    // F-89 D.3/D.5: docked links (wanted gap 1 m) and the runs of six
    for (const e of ents) {
      let g = e.leader ? this.contextGap(e, e.leader) : 0;
      // (the map's stops lie minutes apart: between them a car lets go now and then, and comes back or not)
      e.resting = false;
      if (g === CH.gap) {
        if (e.dockL === e.leader && this.ticks > e.dockT + e.stay) e.rest = this.ticks + this.draw(CH.rest);
        if (this.ticks < e.rest) {
          g = CH.restGap;
          e.resting = true;
        }
      }
      e.gap0 = g;
      if (g === CH.gap) {
        if (e.dockL !== e.leader) {
          e.dockL = e.leader;
          e.dockT = this.ticks;
          e.stay = this.draw(CH.stay);
        }
      } else {
        e.dockL = null;
        e.dockT = 0;
      }
    }
    this.capRuns(ents);
    for (const e of ents) {
      if (!e.leader) {
        e.wgap = 0;
        e.wg = null;
        continue;
      }
      const want = (e.wgap = this.wanted(e));
      if (e.wg == null) e.wg = want;
      else if (want < e.wg) e.wg = want;
      else e.wg = Math.min(want, e.wg + (e.resting ? CH.restRate : want === CH.leaveGap || (e.edge && e.edge.kind === 'off') ? CH.partRate : CH.wRate) * CH.dt);
    }
    for (const e of ents) {
      const vs = e.join ? GW.v : speedAt(e.edge, e.s);
      // (the track's profile wins on its ramps and down the off edges: there no car goes over 200)
      const prof = vs < GW.v || (e.edge && e.edge.kind === 'off');
      const aProf = clamp((vs - e.v) / CH.dt, -GW.acc, GW.acc);
      const L = e.leader;
      // (beside a join your own ramp counts as the joining one does: in the row's metres)
      const k = L && L.join && e.edge ? GW.v / vs : 1, v = e.v * k;
      let a;
      if (!L || e.dist > CH.near) {
        // nobody within 400 m: 200 km/h, or the track's own profile where it asks for less
        a = prof ? aProf : clamp(CH.gain * (GW.v - e.v), -CH.acc, CH.acc);
      } else {
        const gap = e.dist - (e.len + L.len) / 2 - e.wg;
        const want = Math.min(CH.vMax, L.v + (gap > 0 ? Math.min(CH.close, CH.kGap * gap) : gap));
        const lv = e.join && L.edge ? GW.v / speedAt(L.edge, L.s) : 1;
        const aRule = clamp(L.a + CH.gain * (want + L.v * (lv - 1) - v), -CH.acc, CH.acc);
        a = prof ? Math.min(aProf, aRule) : aRule;
      }
      e.aNew = a;
    }
    for (const e of ents) {
      e.a = e.aNew;
      e.v = Math.max(0, e.v + e.a * CH.dt);
    }
    ride.v = me.v;
    ride.acc = me.a;
    // your chain: the cars linked to you at a docked gap, and the nearest of them
    const bump = (e) => (e.leader ? e.dist - (e.len + e.leader.len) / 2 : Infinity);
    let n = 1;
    let up = me;
    while (up.leader && bump(up) < 2) {
      n++;
      up = up.leader;
    }
    const set = new Set([me]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const c of this.cars) {
        if (!set.has(c) && c.leader && set.has(c.leader) && bump(c) < 2) {
          set.add(c);
          n++;
          grew = true;
        }
      }
    }
    this.meChain = n;
    for (const c of this.cars) c.linked = set.has(c);
    let g = bump(me) < 2 ? bump(me) : Infinity;
    for (const c of this.cars) if (c.leader === me) g = Math.min(g, bump(c));
    this.myGap = g;
  }

  /** Where a car sits in the ride's corridor: ahead positive, behind negative (or straight-line if elsewhere). */
  offsetOf(c) {
    const ride = this.ride;
    const a = this.aheadOf(this.me, c);
    if (a < Infinity) return a;
    const b = this.aheadOf(c, this.me);
    if (b < Infinity) return -b;
    const cur = ride.edge;
    const onArm = (node) => node && node._arms && Object.values(node._arms).includes(c.edge);
    if (onArm(cur.end)) return cur.L - ride.s + c.s;
    if (onArm(cur.from)) return -(ride.s + c.s);
    if (c.join && cur.from && c.joinOf === cur.from.edge) return -(ride.s + (c.joinOf.L - c.join.s) + c.s);
    const q = carPose(c);
    return Math.hypot(q.x - ride.p.x, q.z - ride.p.z);
  }

  /** Move the cars by `h` s, over nodes and joins, and let go of the ones that are gone (D.5). */
  move(h) {
    const ride = this.ride;
    for (const c of this.cars) {
      c.odo += carSpeed(c) * h;
      if (c.join) {
        c.s -= c.v * h;
        if (c.s <= 0) {
          const E = c.joinOf, j = c.join;
          c.s = j.s - c.s;
          c.join = null;
          c.joinOf = null;
          c.edge = E;
          c.joined = this.ticks; // (an arrival: its link to the row ahead is the newest)
          this.enterEdge(c, E);
        }
      } else if (c.edge) c.s += c.v * h;
    }
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i];
      let gone = false;
      while (!gone && c.edge && c.s >= c.edge.L) {
        const E = c.edge;
        const node = E.kind === 'track' ? nodeAfter(E, ride) : null;
        if (!node) {
          gone = true; // at a gatehouse
          break;
        }
        const arm = c.to ? node.arms[c.to] : null;
        if (!arm) {
          gone = true;
          break;
        }
        if (c.to !== defaultName(node)) c.past = { dir: c.to === 'off' ? 1 : arm === node.arms.left ? -1 : 1, nose: noseS(node) };
        else c.past = null;
        c.s -= E.L;
        c.edge = arm;
        this.enterEdge(c, arm);
      }
      if (!gone && Math.abs(this.offsetOf(c)) > CH.far) gone = true;
      if (gone) this.cars.splice(i, 1);
    }
  }

  /** Every step of the ride: the rule at 1/30 s, the cars along the track at every step. */
  advance(h) {
    this.accT += h;
    if (this.accT >= CH.dt - 1e-9) {
      this.tick();
      this.accT -= CH.dt;
      if (this.accT < 0) this.accT = 0;
    }
    this.move(h);
  }
}
