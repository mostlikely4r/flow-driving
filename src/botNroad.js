// F-31 step 2: the bot off the motorway. Up the exit road, round the
// roundabouts, along the N-roads, down the on-ramp and back into lane 0.
//
// It is part of botDriver.js and has the same two hands: it reads the percept
// (`way`, perceptionWay.js) and holds keys. What it does is what a driver does
// there: see the node on the blue board, pick an arm, slow down, give way to
// whoever is on the ring, follow the car in front, and signal before leaving.
import { KMH, clamp, wrapAngle } from './util.js';
import { laneLat } from './layout.js';
import { steerKeys } from './steerKeys.js';
import { arcFor, wrap, RING_R, ARC_R } from './roundabout.js';
import { RING } from './junctionDrive.js';
import { Path, T_IN, T_LINE } from './nroad.js';

const PLAN_M = 92; // from here on the way through the node is planned
const OFF_KMH = 21; // off the ring: the tightest bend there is, with keys
const RING_KMH = 25, ENTER_KMH = 26, TURN_KMH = 18;
const GAP_RING = 3.6, GAP_TEE = 6.6; // s: the gaps it takes
const BRAKE = 1.7; // m/s²: how it slows down for what it can see coming

const KEEP_RIGHT = 0.3; // m: on a narrow side road you keep to its edge, a lorry comes the other way

const BODY = [0, 0.4, 0.8, 1.3];
// (a lorry swinging in: wait for its tail where the first of it reaches your line)
const BODY_LONG = [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75];

/** A pose at a node: d metres out along arm h, in the lane that comes in or goes out. */
const armPose = (c, a, d, inward) => {
  const ux = Math.sin(a.h), uz = Math.cos(a.h), t = inward ? a.off : -a.off;
  return { x: c.x + ux * d + uz * t, z: c.z + uz * d - ux * t, yaw: a.h + (inward ? Math.PI : 0) };
};

/** The arc between an arm and the ring (as roundabout.js drives it), e metres along it. */
function arcPoint(c, a, arc, e, inward) {
  if (inward ? e <= 0 : e >= arc.A) return armPose(c, a, inward ? arc.D - e : arc.D + e - arc.A, inward);
  const sg = inward ? 1 : -1, ux = Math.sin(a.h), uz = Math.cos(a.h), k = a.off + ARC_R;
  const q = inward ? a.h + Math.PI - e / ARC_R : a.h + (arc.A - e) / ARC_R;
  return { x: c.x + ux * arc.D + sg * uz * k + ARC_R * Math.cos(q), z: c.z + uz * arc.D - sg * ux * k - ARC_R * Math.sin(q) };
}

/** Points along a road, moved m metres to the right of the way they run. */
function toTheRight(pts, m) {
  return pts.map((q, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    return L < 0.01 ? q : { ...q, x: q.x - ((b.z - a.z) / L) * m, z: q.z + ((b.x - a.x) / L) * m };
  });
}

export class NroadPilot {
  constructor(bot, { rides = 'stay' } = {}) {
    this.bot = bot;
    this.rides = rides; // F-89: 'stay' on the guideway, or 'off' (the first way off)
    this.plan = null; // the way through the node ahead: { key, pts, ... }
    this.last = null; // the node behind you
    this.on = false;
    this.seen = null;
    this.age = 0;
    this.stats = { nodes: 0, arms: [], waits: [], signals: [], motorways: 0, exits: 0 };
    this.waitT = 0;
  }

  /** Is this the pilot's to drive (and not the motorway bot's)? */
  wants(p) {
    const w = p.way;
    if (!w) return (this.on = false);
    if (this.merging && w.on !== 'strip') this.handOver();
    if (w.on !== 'motorway') this.on = true;
    else if (this.on) this.on = !!w.line.length || (!!this.plan && !!w.node); // (still in the exit lane)
    else if (this.bot.takesExits && w.exit && w.exit.d < 130 && w.line.length && p.self.lane === 0 && !this.bot.lc) this.on = true;
    if (!this.on) this.plan = null;
    return this.on;
  }

  /** How long ago you looked at the others: up to 0.1 s. */
  look(p, dt) {
    this.age = this.seen === p ? this.age + dt : 0;
    this.seen = p;
  }

  // ---------------------------------------------------------------- the way through a node
  choose(node) {
    const from = node.arms.find((a) => a.key === node.from);
    let to = node.arms.filter((a) => a.out && a !== from);
    // (off the motorway to see the N-roads: not straight back down the on-ramp)
    if (node.from === 'exit') to = to.filter((a) => a.key !== 'ramp');
    const w = to.map((a) => (this.bot.armWeight ? this.bot.armWeight(a, node) : 1));
    let r = this.bot.routeRng() * w.reduce((s, x) => s + x, 0);
    for (let i = 0; i < to.length; i++) if ((r -= w[i]) <= 0) return { from, to: to[i] };
    return { from, to: to[to.length - 1] };
  }

  makePlan(p, node) {
    const { from, to } = this.choose(node);
    const plan = { key: node.key, kind: node.kind, c: { x: node.x, z: node.z }, from, to, arms: node.arms, k: 0, went: false, ind: 1, turn: 'right' };
    const pts = (plan.pts = []);
    const add = (q, kmh) => pts.push({ x: q.x, z: q.z, kmh });
    // the lane you are in, up to where the way through begins
    const start = (d) => {
      for (const q of this.lane(p.way)) if (Math.hypot(q.x - node.x, q.z - node.z) > d + 4) add(q, q.kmh);
    };
    // the road you come out on, d metres from the node: its lane, and on a side road the right of it
    const out = (d, from0) => armPose(node, { h: to.h, off: to.off + (to.small ? clamp((d - from0) * 0.1, 0, KEEP_RIGHT) : 0) }, d, false);
    if (node.kind === 'ring') {
      const a = arcFor(from.off), b = arcFor(to.off);
      start(a.D + 8);
      for (let e = -8; e < a.A; e += 2) add(arcPoint(node, from, a, e, true), ENTER_KMH);
      const phiIn = wrap(from.h + a.th), span = wrap(to.h - b.th - phiIn);
      for (let d = 0; d < span * RING_R; d += 2) {
        const f = phiIn + d / RING_R;
        add({ x: node.x + Math.sin(f) * RING_R, z: node.z + Math.cos(f) * RING_R }, RING_KMH);
      }
      const iOff = pts.length;
      for (let e = 0; e < b.A + 26; e += 2) add(e < b.A ? arcPoint(node, to, b, e, false) : out(b.D + e - b.A, b.D), e < b.A + 6 ? OFF_KMH : e < b.A + 14 ? 32 : 50);
      this.measure(plan);
      plan.phiIn = phiIn;
      plan.sLine = pts.find((q) => Math.hypot(q.x - node.x, q.z - node.z) < RING.rOuter + 0.5).s;
      plan.sOff = pts[iOff].s; // off the ring from here
      plan.sEnd = plan.sOff + b.A;
      // signal right past the last arm before yours, or before the ring when yours is the first
      let prev = -1;
      for (const o of node.arms) {
        if (o === to || o === from || !o.out) continue;
        const x = wrap(o.h - arcFor(o.off).th - phiIn);
        if (x < span) prev = Math.max(prev, x);
      }
      plan.sInd = prev < 0 ? plan.sLine - 45 : plan.sOff - (span - prev) * RING_R + 2;
    } else {
      const rel = wrapAngle(to.h - from.h - Math.PI);
      plan.turn = Math.abs(rel) < 0.7 ? 'on' : rel > 0 ? 'left' : 'right';
      plan.ind = plan.turn === 'left' ? -1 : 1;
      const minor = from.small, dIn = minor ? T_LINE + 1 : T_IN + 4, dOut = minor ? T_IN + 1 : T_IN + 2;
      const kmh = plan.turn === 'on' ? p.way.limitKmh : TURN_KMH;
      start(dIn);
      const path = new Path(armPose(node, from, dIn, true), armPose(node, to, dOut, false));
      const i0 = pts.length;
      for (let s = 0; s < path.len; s += 1.5) add(path.at(s), kmh);
      for (let d = dOut; d < 52; d += 3) add(out(d, dOut), Math.max(kmh, d < dOut + 6 ? 25 : 40));
      this.measure(plan);
      plan.sLine = plan.turn === 'on' || (!minor && plan.turn === 'right') ? null : pts[i0].s + (minor ? 1 : 2);
      plan.sOff = pts[i0].s;
      plan.sEnd = plan.sOff + path.len;
      plan.sInd = plan.turn === 'on' ? Infinity : plan.sOff - 65;
    }
    return plan;
  }

  /** The line of the lane you are in, as you drive it. */
  lane(w) {
    return w.on === 'nroad' && w.limitKmh === 60 ? toTheRight(w.line, KEEP_RIGHT) : w.line;
  }

  measure(plan) {
    let s = 0;
    plan.pts.forEach((q, i) => {
      if (i) s += Math.hypot(q.x - plan.pts[i - 1].x, q.z - plan.pts[i - 1].z);
      q.s = s;
    });
    plan.len = s;
  }

  /** How far along a line of points you are (they carry their own s). */
  along(pts, k, me) {
    while (k < pts.length - 2) {
      const a = pts[k], b = pts[k + 1];
      const L = Math.max(0.01, b.s - a.s), t = ((me.x - a.x) * (b.x - a.x) + (me.z - a.z) * (b.z - a.z)) / (L * L);
      if (t < 1) break;
      k++;
    }
    const a = pts[k], b = pts[Math.min(pts.length - 1, k + 1)];
    const L = Math.max(0.01, b.s - a.s);
    const t = ((me.x - a.x) * (b.x - a.x) + (me.z - a.z) * (b.z - a.z)) / (L * L);
    return { k, s: a.s + t * L };
  }

  // ---------------------------------------------------------------- the others
  /** May you go? Everyone on the ring who will pass your entry needs longer to get there than you and a gap. */
  ringClear(p, plan, me, dLine) {
    const c = plan.c, merge = plan.phiIn;
    const need = GAP_RING + Math.max(0, dLine) / Math.max(3, me.v);
    for (const o of p.way.others) {
      const dx = o.x - c.x, dz = o.z - c.z, rho = Math.hypot(dx, dz);
      // (one still outside it that cannot stop at its line any more counts too)
      if (rho > RING.rOuter + 3 + o.len / 2 + (o.v * o.v) / 6) continue;
      const phi = Math.atan2(dx, dz), out = Math.sin(o.yaw) * dx + Math.cos(o.yaw) * dz;
      if (rho > RING_R + 1.6 && out > 0.35 * rho) continue; // it has left the ring
      if (rho > RING.rOuter + 1 && (o.v < 1.5 || Math.abs(wrapAngle(phi - plan.from.h)) < 0.35)) continue; // it waits, or is on your own arm
      const dm = wrap(merge - phi) * RING_R;
      if (dm > (Math.PI * 2 - 0.55) * RING_R) continue; // just past your entry: you follow it
      if (o.ind === 1 && plan.arms.some((a) => a.out && wrap(a.h - arcFor(a.off).th - phi) < wrap(merge - phi))) continue;
      if ((dm - o.len / 2) / Math.max(5.5, o.v) < need) return false;
    }
    return true;
  }

  /** Does everyone on the ring who is near your entry stand still? */
  ringStands(p, plan) {
    const c = plan.c;
    return !p.way.others.some((o) => {
      const dx = o.x - c.x, dz = o.z - c.z;
      return o.v > 0.8 && Math.hypot(dx, dz) < RING.rOuter && wrap(plan.phiIn - Math.atan2(dx, dz)) * RING_R < 22;
    });
  }

  /** The same at a T: the cars on the main road, from the left and (turning left) from the right. */
  teeClear(p, plan, me, dLine) {
    const c = plan.c;
    const need = GAP_TEE + Math.max(0, dLine) / Math.max(4, me.v);
    for (const o of p.way.others) {
      const dx = o.x - c.x, dz = o.z - c.z;
      if (Math.hypot(dx, dz) < 13 && o.v > 0.4 && Math.cos(o.yaw - plan.from.h) > -0.9) {
        // (someone on the junction itself, not driving in ahead of you)
        if (Math.abs(wrapAngle(Math.atan2(dx, dz) - plan.from.h)) > 0.5) return false;
      }
      for (const a of plan.arms) {
        if (a === plan.from || a.small) continue;
        const rel = wrapAngle(a.h - plan.from.h - Math.PI); // + : on your left
        if (plan.turn === 'right' && rel < 0) continue;
        const d = dx * Math.sin(a.h) + dz * Math.cos(a.h), t = dx * Math.cos(a.h) - dz * Math.sin(a.h);
        if (d < -6 || Math.abs(t) > 9 || Math.cos(o.yaw - a.h) > -0.5) continue;
        if (o.ind === 1 && rel > 0 && d < 70 && plan.from.small) continue; // it turns into your road
        if (Math.max(0, d - o.len / 2 - 4) / Math.max(5, o.v) < need) return false;
      }
    }
    return true;
  }

  /** The first car on the line ahead of you: its tail, and how fast it goes. */
  leader(p, pts, k, s, me) {
    let best = null;
    for (const o of p.way.others) {
      const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw);
      const age = this.age;
      for (const e of o.len > 8 ? BODY_LONG : BODY) {
        // from its tail (0) by its middle (1) to its nose (2)
        const x = o.tx + (o.x - o.tx) * e + fx * o.v * age, z = o.tz + (o.z - o.tz) * e + fz * o.v * age;
        if ((x - me.x) ** 2 + (z - me.z) ** 2 > 130 * 130) continue;
        for (let i = k; i < pts.length - 1 && pts[i].s < s + 120; i++) {
          const a = pts[i], b = pts[i + 1], L = Math.max(0.01, b.s - a.s);
          const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
          const t = (x - a.x) * ux + (z - a.z) * uz;
          if (t < 0 || t > L || Math.abs((x - a.x) * -uz + (z - a.z) * ux) > o.width / 2 + 1.1) continue;
          if (ux * fx + uz * fz < 0.25) continue; // it crosses, or comes the other way
          const gap = a.s + t - s - me.len / 2;
          if (gap > -1.5 && (!best || gap < best.gap)) best = { gap, v: o.v * Math.max(0.3, ux * fx + uz * fz) * (o.len > 8 && e > 0.3 ? 0.4 : 1), id: o.id };
          break;
        }
      }
    }
    return best;
  }

  /** A car that pulls into the ring ahead of you, over its line but not yet in your way: it goes first. */
  pullingIn(p, plan, me) {
    const c = plan.c, phi = Math.atan2(me.x - c.x, me.z - c.z), toExit = wrap(plan.to.h - arcFor(plan.to.off).th - phi);
    let best = null;
    for (const o of p.way.others) {
      const dx = o.x - c.x, dz = o.z - c.z, rho = Math.hypot(dx, dz);
      if (o.v < 0.4 || rho < RING_R + 0.8 || rho > RING.rOuter + o.len / 2 - 0.5) continue;
      if (Math.sin(o.yaw) * dx + Math.cos(o.yaw) * dz > -0.15 * rho) continue; // it drives out, or round
      const da = wrap(Math.atan2(dx, dz) - phi);
      if (da > 1.8 || da > toExit) continue;
      const gap = da * RING_R - (me.len + 1.8) / 2;
      if (gap > -1 && (!best || gap < best.gap)) best = { gap, v: o.v * 0.7, id: o.id };
    }
    return best;
  }

  // ---------------------------------------------------------------- drive
  update(dt, p) {
    const bot = this.bot, w = p.way, me = w.me;
    this.look(p, dt);
    if (w.on === 'ride') return this.riding(dt, p, me);
    const node = w.node;
    if (this.plan && this.plan.done) this.plan = null;
    if (!this.plan && node && node.from && node.kind && node.key !== this.last && node.d < PLAN_M) this.plan = this.makePlan(p, node);
    if (this.last && (!node || node.key !== this.last) && !this.plan) this.last = null;
    if (w.on === 'strip') return this.merge(dt, p, me);
    this.merging = null;

    let pts, k = 0, s;
    const plan = this.plan;
    if (plan) {
      pts = plan.pts;
      ({ k, s } = this.along(pts, plan.k, me));
      plan.k = k;
    } else {
      pts = [{ x: me.x, z: me.z, s: 0 }, ...this.lane(w).filter((q) => (q.x - me.x) * Math.sin(me.yaw) + (q.z - me.z) * Math.cos(me.yaw) > 1)];
      this.measure({ pts });
      s = 0;
    }

    // ---------- how fast: the limit, what the road asks further on, the line, the car ahead
    const top = w.limitKmh != null ? w.limitKmh + Math.min(4, bot.profile.setOverKmh) : 100;
    let v0 = top * KMH;
    const slowFor = (kmh, d) => (v0 = Math.min(v0, Math.sqrt((kmh * KMH) ** 2 + 2 * BRAKE * Math.max(0, d))));
    for (let i = k + 1; i < pts.length && pts[i].s < s + 130; i++) if (pts[i].kmh) slowFor(pts[i].kmh, pts[i].s - s - 1);
    if (!plan && node && node.kind === 'ring') slowFor(ENTER_KMH, node.d - 28);
    if (!plan && node && node.kind === 'tee' && node.arms.find((a) => a.key === node.from)?.small) slowFor(TURN_KMH, node.d - 14);
    if (w.bend) slowFor(w.bend.kmh + 2, w.bend.d);
    let a = clamp((v0 - me.v) * 0.9, -4, 1.8);
    let waiting = false;
    // (held up before the line after all: look again)
    if (plan && plan.sLine != null && plan.went && me.v < 0.5 && plan.sLine - s - me.len / 2 > -0.3) plan.went = false;
    if (plan && plan.sLine != null && !plan.went) {
      const dl = plan.sLine - s - me.len / 2;
      const clear = dl > 32 || (plan.kind === 'ring' ? this.ringClear(p, plan, me, dl) : this.teeClear(p, plan, me, dl));
      // (your nose is over the line and the ring stands still for you: then it is your turn)
      const letIn = !clear && plan.kind === 'ring' && dl < -0.3 && this.waitT > 1.5 && this.ringStands(p, plan);
      if (letIn || (clear && dl < clamp((me.v * me.v) / 4.5, 0.9, 13))) {
        plan.went = true; // too late to stop, and it was clear: go
        this.stats.waits.push(this.waitT);
      } else if (!clear) {
        a = Math.min(a, dl < 0.4 ? -4 : (-me.v * me.v) / (2 * Math.max(0.3, dl - 0.4)) * 1.05);
        if (dl > 1.6 && me.v < 2.2) a = Math.max(a, 0.3); // (roll up to the line)
        waiting = true;
      }
      this.waitT = waiting && me.v < 0.6 ? this.waitT + dt : clear ? 0 : this.waitT;
    }
    let lead = this.leader(p, pts, k, s, me);
    if (plan && plan.kind === 'ring' && w.on === 'ring' && plan.went && s < plan.sOff) {
      const q = this.pullingIn(p, plan, me);
      if (q && (!lead || q.gap < lead.gap)) lead = q;
    }
    if (lead) {
      const dv = me.v - lead.v, T = 1.25, s0 = 2.4;
      const want = s0 + Math.max(0, me.v * T + (me.v * dv) / (2 * Math.sqrt(1.6 * 2)));
      a = Math.min(a, 1.6 * (1 - (me.v / Math.max(1, v0)) ** 4 - (want / Math.max(0.3, lead.gap)) ** 2));
    }
    this.pedals(p, a, me);

    // ---------- where to: a point a little further on
    // (a hairpin of the high land: aimed further ahead than steerKeys counts with, it would cut over the middle)
    const hairpin = w.on === 'nroad' && !!w.bend && w.bend.kmh <= 50 && w.bend.d < 20;
    const look = plan && (w.on === 'ring' || s > plan.sLine - 14 || plan.kind === 'tee') && me.v < 13 ? clamp(3 + me.v * 0.55, 4, 14) : clamp(5 + me.v * 0.75, 6, hairpin ? Math.max(8, me.v) : 26);
    let to = pts[pts.length - 1];
    for (let i = k + 1; i < pts.length; i++) if (pts[i].s > s + look) {
      to = pts[i];
      break;
    }
    if (pts.length > 1) {
      const key = steerKeys(me, to);
      if (key > 0) bot.keys.right = true;
      if (key < 0) bot.keys.left = true;
    }

    // ---------- the indicator
    if (plan) {
      const on = s > plan.sInd && s < plan.sEnd;
      if (on && !plan.signalT) plan.signalT = bot.time;
      if (s > plan.sOff && plan.kind === 'ring' && !plan.told) {
        plan.told = true;
        this.stats.signals.push(plan.signalT ? bot.time - plan.signalT : 0);
      }
      bot.signal(on ? plan.ind : 0);
      if (s > plan.sEnd + 8 || k >= pts.length - 3) {
        plan.done = true;
        this.last = plan.key;
        this.stats.nodes++;
        this.stats.arms.push({ kind: plan.kind, to: plan.to.key, num: plan.to.sign && plan.to.sign.num, motorway: !!(plan.to.sign && plan.to.sign.motorway), small: !!plan.to.small });
        if (plan.from.key === 'exit') this.stats.exits++;
        this.waitT = 0;
      }
    } else bot.signal(w.on === 'motorway' && w.exit && w.exit.d > -60 ? 1 : 0); // (over into the exit lane)
    bot.setState(waiting ? 'GIVEWAY' : plan ? 'NODE' : lead && lead.gap < 60 ? 'FOLLOW' : 'NROAD', w.on);
    return { keys: bot.keys, presses: bot.presses };
  }

  /**
   * F-89 B.3.7: the track carries you: no keys at all. `rides: 'off'` takes the first way off:
   * one press of E at its first board.
   */
  riding(dt, p, me) {
    const bot = this.bot;
    this.plan = null;
    this.merging = null;
    bot.indPending = null; // (the indicator on the track is the ride's own)
    bot.ind = p.self.ind;
    const b = p.way.board;
    if (this.rides === 'off' && b && b.type === 'off' && !b.choice) bot.press('KeyE');
    bot.setState('RIDE', 'guideway');
    return { keys: bot.keys, presses: bot.presses };
  }

  /** Two pedals that are only down or up, for the acceleration `a`. */
  pedals(p, a, me) {
    const keys = this.bot.keys;
    if (p.self.cc.on) this.bot.press('KeyC');
    if (me.v < 0.4 && a <= 0.05) keys.brake = true;
    else if (a < -0.35) keys.brake = me.acc > a - 0.1;
    else if (a > 0) keys.throttle = me.acc < a + 0.15;
  }

  /** Down the on-ramp, onto the strip: signal, find a gap, and into lane 0. */
  merge(dt, p, me) {
    const bot = this.bot, s = p.self, lane0 = p.lanes[0];
    this.plan = null;
    bot.signal(-1);
    const end = p.way.strip.end;
    const m = (this.merging ||= { t: 0, go: false });
    m.t += dt;
    if (!m.go && m.t > 1.6 && bot.gapAccepted(p, 0, { relaxed: end < 120 })) m.go = true;
    // (it closed while you were still on the strip)
    const b = lane0 && lane0.behind;
    if (m.go && s.lat > laneLat(0) + 2.2 && b && b.gap < 6) m.go = false;
    const target = m.go ? laneLat(0) : laneLat(-1);
    const ahead = lane0 && lane0.ahead, vA = ahead && ahead.gap < 60 ? ahead.kmh * KMH : Infinity;
    const lead = this.leader(p, [{ x: me.x, z: me.z, s: 0 }, ...p.way.line.map((q) => ({ ...q, s: Math.hypot(q.x - me.x, q.z - me.z) }))], 0, 0, me);
    let a = clamp((Math.min(100 * KMH, vA + 1) - me.v) * 0.8, -1.5, 2.5);
    // beside a car: fall in behind it rather than race it
    if (!m.go && ahead && ahead.gap < 6) a = Math.min(a, -0.8);
    if (lead) a = Math.min(a, 1.6 * (1 - ((2.4 + Math.max(0, me.v * 1.2 + (me.v * (me.v - lead.v)) / 3.6)) / Math.max(0.3, lead.gap)) ** 2));
    if (!m.go && end < -350) a = Math.min(a, -2);
    this.pedals(p, a, me);
    bot.steerTo(p, target, 0.12);
    bot.setState('MERGE', m.go ? 'into lane 0' : 'on the strip');
    return { keys: bot.keys, presses: bot.presses };
  }

  /** In lane 0: the motorway bot drives from here. */
  handOver() {
    const bot = this.bot;
    this.on = false;
    this.merging = null;
    this.stats.motorways++;
    bot.laneTarget = 0;
    bot.lc = null;
    bot.lcCd = 3;
    bot.clearIndicator();
    bot.setState('CRUISE', 'merged');
  }
}
