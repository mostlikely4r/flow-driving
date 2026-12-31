// Proefrit (F-37) slice 2: the render-free part of a drive.
//
// `main.js` and the headless runner drive exactly the same sim through this
// module: the same traffic setup, the same substeps, the same key mapping, the
// same closure rolls. Nothing here imports Three.js or touches the DOM, so a
// bot run in Node tests the game the browser runs.
//
// A `Sim` is the small bundle of state a drive needs:
//   { road, player, traffic, msi, rng, time, closureDist, lastGantry, journal,
//     notices, scenario }
import { CONFIG, speedLimitKmh, isDaylight } from './config.js';
import { pedalStep } from './input.js';
import { Route } from './route.js';
import { setRouteLanes, nLanes, laneLat } from './layout.js';
import { Player, boxPush } from './player.js';
import { Traffic } from './traffic.js';
import { MSI, gantryIndexAt } from './msi.js';
import { Journal } from './journal.js';
import { SCENARIOS, applyScenario } from './scenarios.js';
import { junctionsNear, inSplitZone } from './junctions.js';
import { junctionHasEstate } from './land.js';
import { JunctionRings, bodyBoxes, roundaboutOn } from './roundabout.js';
import { NroadNet, LIVE } from './nroad.js';
import { ownCar } from './perceptionWay.js';
import { bendOf } from './wander.js';
import { Crash, Watch, cushionBody } from './crash.js';
import { farLimit, TUNNEL, inFarLand } from './tunnel.js';
import { assist, assistK } from './ride.js';
import { roadAt } from './futureRoad.js';

const IDLE = { steer: 0, throttle: 0, brake: 0, analog: false };

/** Wrap already-built sim objects. Used by main.js, which owns the scene. */
export function bindSim({ road, player, traffic, msi = null, rng = Math.random, journal = null, scenario = null, oncoming = null, seed = null }) {
  const route = road && road.splits ? road : null;
  const sim = {
    road,
    route, // F-30: the route with its splits (null: one road, as before)
    others: [], // F-30: the other roads' traffic near a split (a branch ahead, the road you didn't take)
    oncoming, // the other carriageway, if the caller has one (main.js; visuals only)
    player,
    traffic,
    msi,
    rng,
    time: 0, // driving time (s)
    closureDist: 0, // metres since the last random-closure roll
    lastGantry: null,
    journal: journal || new Journal(),
    notices: [], // sim-level things the renderer/HUD may want to show
    scenario: scenario || null,
    seed: seed ?? CONFIG.seed,
    rain: !!traffic.wet, // F-24 (applyWeatherSim keeps it in step with the traffic)
    ramps: new Map(), // junction block -> the ramp the sim has for it (F-20)
    exits: new Map(), // junction block -> the exit the sim has for it (F-21)
    rings: new Map(), // junction block -> its roundabouts' traffic (F-31 5.4)
    net: null, // the N-roads (F-31), when they are on
    crash: null, // F-70: null until something happens (crash.js)
    watch: null, // ...and what you did just before, for whose mistake it was
  };
  sim.watch = new Watch(sim);
  let spare = null;
  player.onHit = (what) => {
    const c = sim.crash || (spare ||= new Crash(sim));
    if (!c.contact(what)) return false;
    sim.crash = c;
    spare = null;
    return true;
  };
  player.wrecks = (p) => (sim.crash ? sim.crash.boxesNear(p) : []);
  for (const tr of [traffic, oncoming]) if (tr && road) tr.bendAt = bendOf(tr, road); // F-53
  if (CONFIG.nroads && roundaboutOn()) startNroads(sim);
  if (route) {
    traffic.edge = route.edge;
    // (a new sim around the same route, the dev teleport: branch traffic ahead is made afresh)
    for (const n of route.nodes) if (!n.chosen) n.tr = null;
    player.onRoute = (p, sPrev) => crossNose(sim, p, sPrev);
  }
  return sim;
}

/**
 * Build a complete headless sim.
 * The order is main.js's: Road → Player → Traffic → MSI → an idle player step
 * → fill traffic → apply the time of day (so night density applies to what is
 * filled). Same order means the same world for the same seed.
 */
export function createSim({ seed, timeOfDay, scenario = null, rng = Math.random, rain = CONFIG.rain, splits = null, nroads = false }) {
  const sc = typeof scenario === 'string' ? SCENARIOS[scenario] || null : scenario;
  if (sc && sc.lanes) CONFIG.lanes = sc.lanes;
  if (timeOfDay) CONFIG.timeOfDay = timeOfDay;
  setRouteLanes(null);
  CONFIG.junctionDrive = nroads || !!(sc && sc.junctionDrive); // (F-65: per sim, not sticky)
  CONFIG.nroads = nroads || !!(sc && sc.nroads); // (F-31: the same; `nroads`: free play as the browser has it)

  // F-30: the route (with splits only when asked: the scenario, the caller, or CONFIG)
  const road = makeRoute(seed, sc, splits);
  const player = new Player(road);
  const traffic = new Traffic({
    dir: 1,
    density: CONFIG.trafficDensity,
    ahead: CONFIG.rangeAhead,
    behind: CONFIG.rangeBehind,
    seed: seed + 1,
    limitKmh: speedLimitKmh(),
  });
  traffic.places = true; // F-48 slice 3: the start road has the far land's own limit
  const msi = (traffic.msi = new MSI(traffic));
  player.update(0.001, IDLE, { vehicles: [], lanes: [] });
  if (sc) {
    if (sc.player.s != null) player.s = sc.player.s; // a junction scenario starts at its own place
    player.placeInLane(sc.player.lane, sc.player.kmh ?? 100);
    applyScenario(traffic, sc, player.s);
    player.update(0.001, IDLE, traffic);
  } else {
    traffic.initialFill(player.s, player.proxy);
  }
  const sim = bindSim({ road, player, traffic, msi, rng, scenario: sc ? sc : null, seed });
  applyTimeSim(sim, timeOfDay || CONFIG.timeOfDay);
  applyWeatherSim(sim, rain);
  return sim;
}

/** F-24: rain state that lives in the sim: the drivers' wet habits and the spray. */
export function applyWeatherSim(sim, rain) {
  sim.rain = !!rain;
  (sim.net && sim.net.away ? sim.net.home.traffic : sim.traffic).setWet(sim.rain);
  if (sim.net) sim.net.setConditions({ wet: sim.rain });
}

/** Time-of-day state that lives in the sim (no rendering). */
export function applyTimeSim(sim, tod) {
  const night = tod === 'night';
  const net = sim.net;
  if (net) net.setConditions({ night, densityScale: night ? CONFIG.nightTraffic : tod === 'dusk' ? 0.8 : 1 });
  for (const t of [net && net.away ? net.home.traffic : sim.traffic, ...(sim.others || [])]) {
    t.night = night;
    t.densityScale = night ? CONFIG.nightTraffic : tod === 'dusk' ? 0.8 : 1;
    t.setLimit(t.edge && sim.route ? classLimit(t.edge, tod) : isDaylight(tod) ? CONFIG.speedLimitDay : CONFIG.speedLimitNight);
  }
  sim.player.lightsOn = !isDaylight(tod);
}

/** F-30: a road class's limit at a time of day (the narrow class is 100 at all hours). */
export function classLimit(edge, tod = CONFIG.timeOfDay) {
  if (edge.plain) return 100;
  return isDaylight(tod) ? CONFIG.speedLimitDay : CONFIG.speedLimitNight;
}

/** F-30: the route a sim drives. With splits off it is exactly the `Road` it always was. */
export function makeRoute(seed, sc = null, splits = null) {
  const on = splits ?? (sc ? !!sc.splits : CONFIG.splits);
  const firstAt = sc && sc.splits && sc.player && sc.player.s != null ? sc.player.s + (sc.splitAheadM ?? 3000) : null;
  return new Route(seed, { splits: on, firstAt });
}

/** The limit that applies to you right now: matrix sign over your lane, or the normal one. */
export function playerLimit(sim) {
  const p = sim.player;
  if (sim.net && sim.net.away) return sim.net.limit(); // F-31: 80, or 60 on a small road
  // F-48 slice 3: in the far land the limit is 150, falling to 100 over the last 600 m before the way back
  if (sim.traffic.places && (!sim.route || !sim.route.edgeAt(p.s).salt)) {
    const z = farLimit(p.s, p.dir);
    if (z != null) return z === CONFIG.tunnel.farKmh ? CONFIG.tunnel.farKmh : CONFIG.tunnel.homeKmh;
  }
  // F-65: on the other carriageway there are no matrix signs of yours: the road's own limit
  if (p.dir < 0) return sim.hour ? classLimit(sim.route.edgeAt(p.s), sim.hour) : speedLimitKmh();
  const lim = sim.msi ? sim.msi.limitAt(p.s, p.lane) : null;
  // F-30: the class of the road you are on sets the limit (the narrow class: 100 at all hours)
  const base = sim.route ? classLimit(sim.route.edgeAt(p.s), sim.hour || CONFIG.timeOfDay) : speedLimitKmh();
  return lim != null ? Math.min(lim, base) : base;
}

/** One frame of physics: player ≤ 1/120, traffic ≤ 1/30, then signs, closures, journal. */
export function stepSim(sim, dt, ctl) {
  const p = sim.player;

  if (sim.net && sim.net.away) return stepAway(sim, dt, ctl);
  // F-65: driving the other carriageway, its traffic is the one around you
  let near = p.dir < 0 && sim.oncoming ? sim.oncoming : sim.traffic;
  const sub = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / sub;
  const tr0 = sim.traffic;
  for (let i = 0; i < sub; i++) {
    // F-70: while your car slides the crash moves it (and from the very step it hits)
    if (!sim.crash || !sim.crash.me) p.update(h, ctl, near);
    if (sim.crash) stepCrash(sim, h, ctl);
    // (F-30: onto a branch mid-frame, the rest of the frame is in its traffic and frame)
    if (near === tr0 && sim.traffic !== tr0) near = sim.traffic;
  }
  if (sim.route && p.dir > 0) updateSplits(sim);
  const tsub = Math.max(1, Math.ceil(dt / (1 / 30)));
  for (let i = 0; i < tsub; i++) {
    sim.traffic.step(dt / tsub, p.s, p.dir > 0 ? p.proxy : null);
    for (const o of sim.others) o.step(dt / tsub, p.s, null);
    if (sim.route) handOverSplits(sim);
    // the other carriageway: stepped here (it used to be main.js's own loop), with
    // your proxy when you are on it
    if (sim.oncoming) sim.oncoming.step(dt / tsub, p.s, p.dir < 0 ? p.proxy : null);
  }
  if (sim.msi) sim.msi.update(dt, p.s);
  updateClosures(sim, dt);
  updateJunctionRamps(sim);
  updateJunctionExits(sim);
  if (sim.net) sim.net.step(dt, p, sim.rings);
  updateJunctionRings(sim, dt);
  if (!sim.crash || !sim.crash.me) sim.watch.see(playerLimit(sim), sim.route && p.dir > 0 ? classLimit(sim.route.edgeAt(p.s), sim.hour || CONFIG.timeOfDay) : speedLimitKmh());
  if (sim.net && !(sim.crash && sim.crash.me) && sim.net.tryLeave(p, sim.rings)) leaveMotorway(sim);
  sim.journal.tick(dt, p, sim.traffic, playerLimit(sim));
  sim.time += dt;
}

/** F-70: the crash's own steps. Sliding past a split's nose picks the road, as driving past it does. */
function stepCrash(sim, h, ctl) {
  const { crash, player: p, route } = sim;
  const before = p.s;
  crash.step(h, ctl);
  if (!route || !crash.me) return;
  const node = route.pendingNode(before - 5, 60);
  if (node && before < node.g && p.s >= node.g) chooseSplit(sim, node, crash.sideAt(node, p.lat));
}

/**
 * Random closures in free play, taken down once well behind you, and the red
 * cross you drove under. Uses sim.rng, never Math.random: `seed + t` has to
 * reproduce.
 */
export function updateClosures(sim, dt) {
  const { player, traffic } = sim;
  if (!sim.scenario && nLanes() >= 2 && player.dir > 0) {
    sim.closureDist += player.v * dt;
    if (sim.closureDist > 1000) {
      sim.closureDist -= 1000;
      const busy = traffic.closures.some((c) => c.s1 > player.s - 500);
      if (!busy && sim.rng() < CONFIG.closuresPer10km / 10) {
        const lane = sim.rng() < 0.55 ? 0 : Math.floor(sim.rng() * nLanes());
        const s0 = player.s + CONFIG.rangeAhead + 1200 + sim.rng() * 600;
        const s1 = s0 + 500 + sim.rng() * 1100;
        // (the draws are the same either way: a split only drops the closure, and
        // so does a junction for lane 0: nobody could get to its exit, or off its strip)
        const shut = lane === 0 && junctionsNear(s0 - 3000, s1 + 3000).some((j) => s1 > j.exitStart - 400 && s0 < j.s1 + 300);
        if (!shut && !inSplitZone(s0 - 400, s1 + 200)) traffic.addClosure(lane, s0, s1);
      }
    }
  }
  for (const c of [...traffic.closures]) if (c.s1 < player.s - CONFIG.rangeBehind - 400) traffic.removeClosure(c);
  // driving under a red cross
  const gi = gantryIndexAt(player.s);
  if (sim.lastGantry != null && gi === sim.lastGantry + 1) {
    const f = sim.msi ? sim.msi.face(gi, player.lane) : null;
    if (f && f.face === 'x') {
      sim.journal.event('red-cross', { lane: player.lane });
      sim.notices.push({ type: 'red-cross', lane: player.lane });
    }
  }
  sim.lastGantry = gi;
}

/**
 * On-ramps in free play (F-20). One ramp per junction, kept while it is in the
 * simulated range and removed once well behind, the way closures are. Ramps are
 * tracked by junction block, so a ramp is never added twice. `sim.ramps` holds
 * the ones the sim has; `traffic.ramps` is what the sim and the scenery read.
 */
export function updateJunctionRamps(sim) {
  if ((sim.scenario && !sim.newWay) || !CONFIG.rampsFreePlay) return;
  const at = motorwayS(sim), traffic = motorwayTraffic(sim);
  const sMin = at - CONFIG.rangeBehind;
  const sMax = at + CONFIG.rangeAhead + 500;
  for (const j of junctionsNear(sMin, sMax)) {
    if (j.rampTop < sMin || j.rampTop > sMax) continue;
    if (sim.ramps.has(j.b)) continue;
    const perMin = CONFIG.rampPerMin * (traffic.densityScale ?? 1);
    const truckShare = junctionHasEstate(j) ? 0.3 : null; // lorries from the estate beside it (F-40)
    sim.ramps.set(j.b, traffic.addRamp(j.rampTop, { perMin, truckShare }));
  }
  for (const [b, r] of sim.ramps) {
    if (r.sEnd >= at - CONFIG.rangeBehind - 200) continue;
    traffic.removeRamp(r);
    sim.ramps.delete(b);
  }
}

/**
 * Exits in free play (F-21), beside the on-ramps: one per junction, kept from
 * far enough back that its roll window is inside the simulated range (so nobody
 * appears already past the chance to leave) until the give-way at the top is
 * well behind you. Tracked by junction block, so an exit is never added twice.
 */
export function updateJunctionExits(sim) {
  if ((sim.scenario && !sim.newWay) || !CONFIG.exitsFreePlay) return;
  const at = motorwayS(sim), traffic = motorwayTraffic(sim);
  const sMin = at - CONFIG.rangeBehind;
  const sMax = at + CONFIG.rangeAhead + 500;
  for (const j of junctionsNear(sMin, sMax)) {
    if (j.sTop < sMin - 200) continue; // the exit is behind you
    if (j.exitStart - 2500 > sMax) continue; // its roll window is not in range yet
    if (sim.exits.has(j.b)) continue;
    const truckShare = junctionHasEstate(j) ? 0.3 : CONFIG.exitTruckShare;
    sim.exits.set(j.b, traffic.addExit(j, { share: CONFIG.exitShare, truckShare }));
  }
  for (const [b, x] of sim.exits) {
    if (x.sTop >= at - CONFIG.rangeBehind - 200) continue;
    traffic.removeExit(x);
    sim.exits.delete(b);
  }
}

/**
 * The roundabouts' traffic (F-31 5.4), per junction block, kept while the
 * junction is in the simulated range and dropped with its cars once it is far
 * behind. Only when the roundabouts carry traffic (`roundaboutOn()`: the
 * drivable junction with `CONFIG.roundabouts.enabled`), so every other tool and
 * scenario is untouched.
 */
export function updateJunctionRings(sim, dt) {
  if (!roundaboutOn()) return;
  const net = sim.net;
  const player = sim.player;
  const traffic = motorwayTraffic(sim);
  const at = motorwayS(sim);
  const keep = CONFIG.rangeAhead + 1500;
  const sMin = at - CONFIG.rangeBehind - 400;
  const sMax = at + CONFIG.rangeAhead + 600;
  for (const j of junctionsNear(sMin, sMax)) {
    if (j.sBridge < sMin || j.sBridge > sMax) continue;
    if (sim.rings.has(j.b)) continue;
    const jt = new JunctionRings(j, traffic, {
      road: sim.road,
      seed: ((sim.seed ?? CONFIG.seed) + j.b * 2654435761) >>> 0,
      links: net ? (sg) => net.rootLink(j, sg) : null,
    });
    if (net) net.bindRings(j, jt);
    // (the local road's arrivals start at a random moment, from the junction's own seed)
    for (const r of jt.rings) r.spawnT = jt.rng() * (60 / Math.max(0.01, CONFIG.roundabouts.localPerMin));
    sim.rings.set(j.b, jt);
  }
  const env = { player };
  for (const [b, jt] of sim.rings) {
    jt.step(dt, env);
    if (Math.abs(jt.j.sBridge - at) > keep) {
      jt.dispose();
      if (net) net.unbindRings(jt);
      sim.rings.delete(b);
    }
  }
}

/**
 * Drive with the bot, frame by frame, exactly as a browser frame does it: the
 * bot decides from the last percept, its presses go through the keyboard
 * mapping, the pedals ramp, then the sim steps. The headless runner and the
 * browser replay both call this, so a frame shot later is the same drive.
 *
 * `onStep(sim, dt, t)` is for the runner's diagnostics (min gap, min TTC); the
 * bot itself never sees anything but the percept. `laneMap` is filled the same
 * way the frame loop fills it, so the time-space diagram has history.
 */
export function advanceDrive(sim, { bot, perception, until, dt = 1 / 60, perceptEvery = 0.1, onStep = null, laneMap = null, stop = null }) {
  let t = 0;
  const pedal = { thr: 0, brk: 0, thrHeld: 0, brkHeld: 0 };
  const look = (t) => perception.update(t, sim.player, sim.traffic, sim.msi, playerLimit(sim), sim.net ? { net: sim.net, rings: sim.rings } : null);
  let percept = look(0);
  let perceptT = 0;
  while (t < until - 1e-9 && !(stop && stop(t))) {
    if (percept.way) percept.way.me = ownCar(sim.player);
    const out = bot.update(dt, percept);
    for (const p of out.presses) applyDrivePress(sim, p);
    const ctl = pedalStep(pedal, out.keys, dt);
    stepSim(sim, dt, ctl);
    holdFlash(sim, out.keys.flash);
    drainEvents(sim);
    perceptT -= dt;
    if (perceptT <= 0) {
      percept = look(t);
      perceptT = perceptEvery;
    }
    if (onStep) onStep(sim, dt, t);
    if (laneMap) laneMap.update(dt, sim.traffic, sim.player, sim.traffic.limitKmh, false);
    t += dt;
  }
  return { t, percept };
}

/** A key press, exactly as handlePresses maps it. Returns false for other keys. */
export function applyDrivePress(sim, { code, shift }) {
  const p = sim.player;
  const big = shift ? CONFIG.ccStepBig : CONFIG.ccStepSmall;
  // F-89 B.3.6: on the track Q and E choose the arm; the cruise keys do nothing
  const ride = sim.net && sim.net.ride;
  if (ride) {
    if (code === 'KeyQ') return ride.pick(-1);
    if (code === 'KeyE') return ride.pick(1);
    return ['KeyC', 'KeyR', 'Equal', 'NumpadAdd', 'BracketRight', 'PageUp', 'Minus', 'NumpadSubtract', 'BracketLeft', 'PageDown'].includes(code);
  }
  switch (code) {
    case 'KeyC':
      p.toggleCruise();
      return true;
    case 'KeyR':
      p.resumeCruise();
      return true;
    case 'Equal':
    case 'NumpadAdd':
    case 'BracketRight':
      p.adjustCruise(big);
      return true;
    case 'PageUp':
      p.adjustCruise(CONFIG.ccStepBig);
      return true;
    case 'Minus':
    case 'NumpadSubtract':
    case 'BracketLeft':
      p.adjustCruise(-big);
      return true;
    case 'PageDown':
      p.adjustCruise(-CONFIG.ccStepBig);
      return true;
    case 'KeyQ':
      p.indicator(-1);
      return true;
    case 'KeyE':
      p.indicator(1);
      return true;
  }
  return false;
}

/** Hold F: one flash per 0.6 s. The car ahead feels pressure, as for a human. */
export function holdFlash(sim, held) {
  const p = sim.player;
  if (p.flashT <= 0 && held) {
    p.flashT = 0.6;
    sim.journal.event('flash', {});
    const who = sim.traffic.flashFrom(p.proxy);
    if (who) who.pressureT = Math.max(who.pressureT, 6);
  }
}

/**
 * Take this frame's player events into the journal and return them, so the
 * browser can still beep, toast and count collisions.
 */
export function drainEvents(sim) {
  const events = sim.player.events.slice();
  sim.journal.playerEvents(events);
  sim.player.events.length = 0;
  return events;
}

// ------------------------------------------------------------------ F-31 N-roads
/** Where you are along the motorway: your own s, or the junction you left it by. */
export const motorwayS = (sim) => (sim.net && sim.net.away ? sim.net.home.sBridge : sim.player.s);
/** The motorway's own traffic, also while you are on an N-road. */
export const motorwayTraffic = (sim) => (sim.net && sim.net.away ? sim.net.home.traffic : sim.traffic);

function startNroads(sim) {
  const p = sim.player;
  const net = (sim.net = new NroadNet({
    road: sim.road, seed: sim.seed ?? CONFIG.seed, onAdd: sim.traffic.onAdd, onRemove: sim.traffic.onRemove,
  }));
  net.highLand(); // (F-48: the far land's map is read now, not as you come to its junction)
  net.wet = sim.rain;
  net.night = !!sim.traffic.night;
  net.densityScale = sim.traffic.densityScale ?? 1;
  // what you can hit besides your own lane's traffic: oncoming cars and the rings'
  p.bodies = () => {
    const out = net.away ? net.bodiesNear(p) : [];
    for (const jt of sim.rings.values()) {
      for (const ring of jt.rings) {
        if (Math.hypot(p.x - ring.c.x, p.z - ring.c.z) > 60 || Math.abs(p.y - ring.c.y) > 2.5) continue;
        for (const car of ring.all()) bodyBoxes(car, (a) => ring.pose(car, a), out);
      }
    }
    return out;
  };
  return net;
}

/** You just drove onto an N-road: its traffic is yours, the motorway's runs on behind you. */
function leaveMotorway(sim) {
  const { net, player: p } = sim;
  net.home.traffic = sim.traffic;
  sim.traffic = net.live.get(net.at).tr[p.dir];
  routeEvents(sim);
}

function routeEvents(sim) {
  for (const e of sim.net.events.splice(0)) sim.journal.routeEvent(e, sim.player);
}

/**
 * A frame on an N-road (section 10): your car in its edge's frame, the N-roads'
 * traffic, and the motorway you left for as long as you are near it.
 */
function stepAway(sim, dt, ctl) {
  const { net, player: p } = sim;
  const main = net.home.traffic;
  const sub = Math.max(1, Math.ceil(dt / (1 / 120)));
  let back = false;
  for (let i = 0; i < sub && !back; i++) {
    const h = dt / sub;
    net.noteInput(ctl); // F-89 B.5.4: a hand on the wheel or a pedal
    if (net.ride) net.ride.step(h); // F-89 B.3.3: the track carries you
    else {
      net.autoStep(p); // F-89 B.5.5: the lay-by, when nobody took the wheel
      const k = net.auto ? 1 : assistK(net, p);
      p.update(h, k > 0 ? assist(net, p, ctl, k) : ctl, net.near(p));
      if (sim.crash) sim.crash.step(h); // (what you left lying on the motorway)
      back = net.track(p);
    }
  }
  if (back) sim.traffic = main;
  else {
    // the motorway sleeps once it is well out of sight, and is filled afresh when you
    // return; or it is another one that wakes, where this N-road comes out
    const root = net.rootNear(p);
    if (!net.asleep) {
      if (!root || root.way !== net.way) sleepMotorway(sim);
    } else if (root) {
      if (root.way !== net.way) changeMotorway(sim, root);
      wakeMotorway(sim);
    }
  }
  const at = back ? p.s : net.home.sBridge;
  const tsub = Math.max(1, Math.ceil(dt / (1 / 30)));
  for (let i = 0; i < tsub; i++) {
    if (!net.asleep) {
      main.step(dt / tsub, at, null);
      for (const o of sim.others) o.step(dt / tsub, at, null);
      if (sim.oncoming) sim.oncoming.step(dt / tsub, at, null);
    }
    net.step(dt / tsub, p, sim.rings);
  }
  if (!net.asleep) {
    if (sim.msi) sim.msi.update(dt, at);
    updateJunctionRamps(sim);
    updateJunctionExits(sim);
    updateJunctionRings(sim, dt);
  }
  if (net.away) sim.traffic = net.ride ? net.quiet : net.live.get(net.at).tr[p.dir];
  routeEvents(sim);
  sim.journal.tick(dt, p, sim.traffic, playerLimit(sim));
  sim.time += dt;
}

/**
 * For tools and look-dev: put the car on an N-road. `path` picks the arm at each
 * node from the junction's near roundabout on ('on', 'minor', 'cross'); `s` is the
 * place on the last road (negative: metres before its end), `dir` −1 drives back.
 * `link` puts you on that link of the far land's map instead (F-48, the high land), `dir` 1 from its start on;
 * `gate` on the road from the gatehouse of that stop (F-89), `dir` 1 away from it.
 */
export function placeOnNroad(sim, { path = [], s = 400, kmh = 80, sg = 1, dir = 1, link = null, gate = null } = {}) {
  const { net, player: p } = sim;
  const j = junctionsNear(motorwayS(sim), motorwayS(sim) + 20000).find((q) => q.sBridge > motorwayS(sim) - 50);
  net.ride = net.auto = null; // (you may be on the guideway)
  if (!net.away) net.home = { road: p.road, onRoute: p.onRoute, sBridge: j.sBridge, traffic: sim.traffic, sg };
  net.home.sBridge = j.sBridge;
  let e = gate != null ? net.highLand().gateEdge(gate) : link != null ? net.highLand().edge(link) : net.rootsOf(j)[sg];
  let end = 1; // (the end you drive to: a road of the far land's map may be met at either)
  for (const role of path) {
    const on = (end ? e.b : e.a).arms.filter((a) => a.edge !== e), arm = on.find((a) => a.role === role) || on[0];
    e = arm.edge;
    end = 1 - arm.end;
  }
  if (!end) dir = -dir;
  const from = s < 0 ? e.L + s : s, at = end ? from : e.L - from;
  const w = e.line.toWorld(at, dir * roadAt(e, at).lane0, {});
  p.straighten();
  Object.assign(p, { x: w.x, z: w.z, yaw: w.h + (dir < 0 ? Math.PI : 0), v: kmh / 3.6, vLat: 0, y: e.roadY(at), onRoute: null, net });
  net.moveTo(p, e, at);
  net.step(1 / 60, p, sim.rings);
  sim.traffic = net.live.get(e).tr[p.dir];
  return e;
}

/** F-89 B.7: put the car on the road to the gatehouse of a stop, 350 m before it, at 80 km/h. `?guide=1` starts here. */
export function placeAtGate(sim, { stop = 0 } = {}) {
  const p = sim.player, net = sim.net;
  if (!net || !net.highLand()) return null;
  if (!net.away) {
    p.s = junctionsNear(TUNNEL.b, TUNNEL.c).find((q) => inFarLand(q.sBridge)).exitStart - 700; // (in the far land, with the junction the next one ahead)
    p.onRoute = null;
  }
  const e = placeOnNroad(sim, { gate: stop, s: 350, dir: -1, kmh: 80 });
  Object.assign(p.cc, { on: true, set: 80, has: true, integ: 0 }); // (hands off from the start: some of these roads climb)
  return e;
}

function sleepMotorway(sim) {
  const { net } = sim;
  net.asleep = true;
  if (sim.crash) sim.crash.clear();
  for (const [b, jt] of sim.rings) {
    jt.dispose();
    net.unbindRings(jt);
    sim.rings.delete(b);
  }
  for (const t of [net.home.traffic, ...sim.others, sim.oncoming]) {
    if (!t) continue;
    for (const v of t.vehicles) t.onRemove(v);
    t.vehicles.length = 0;
  }
}

/**
 * Another motorway (5.5): the one `root`'s N-road comes out at takes the place
 * of the one you left, while both are out of sight. The route object, the
 * traffic objects and the signs stay the ones everybody holds; what they are
 * about changes. The old motorway is kept as you left it, for when you turn back.
 */
function changeMotorway(sim, root) {
  const { net, road } = sim;
  const onc = sim.oncoming, main = net.home.traffic;
  // a split you passed is settled: only the road you are on is kept
  for (const n of road.nodes) {
    if (n.join && onc) onc.removeJoin(n.join);
    if (n.chosen === 'branch' && !n.rebased) road.rebase(n);
    n.join = n.tr = n.trunkTr = null;
  }
  sim.others = [];
  net.way.snap = road.snapshot();
  const way = root.way;
  if (way.snap) road.restore(way.snap);
  else road.retarget(way.pose);
  net.way = way;
  net.home.sBridge = root.j.sBridge;
  sim.newWay = true;
  sim.ramps.clear();
  sim.exits.clear();
  sim.lastGantry = null;
  if (sim.route) setRouteLanes(road.edge.lanes);
  for (const t of [main, onc]) {
    if (!t) continue;
    t.road = t.bounds = null;
    t.ramps.length = t.exits.length = t.closures.length = t.joins.length = 0;
    t.splitNodes = null;
    t.joinOrphans = false;
    if (!sim.route) continue;
    t.edge = road.edge;
    t.setLaneCount(road.edge.lanes);
    t.setLimit(classLimit(road.edge));
  }
  if (sim.msi) sim.msi.reset();
  sim.journal.routeEvent({ kind: 'other-motorway', onto: root.j.route, exit: root.j.number }, sim.player);
}

function wakeMotorway(sim) {
  const { net } = sim;
  net.asleep = false;
  for (const t of [net.home.traffic, sim.oncoming]) if (t) t.initialFill(net.home.sBridge, null);
}

// ------------------------------------------------------------------ F-30 splits
/**
 * The splits near you, once per frame: a branch ahead gets its own traffic
 * (bounded to past its gore, spawning out of sight); after you chose, the road
 * you didn't take is cut and dropped once empty; after the branch, the re-base
 * once the window behind is clear of the split (5.5).
 */
export function updateSplits(sim) {
  const { route, player: p } = sim;
  // (step 2: each road knows the splits it is the trunk of: lanes, rolls, the nose)
  for (const t of [sim.traffic, ...sim.others]) if (t.splitNodes) t.splitNodes.length = 0;
  for (const node of route.nodesNear(p.s - CONFIG.rangeBehind - 2000, p.s + CONFIG.rangeAhead + 1600)) {
    const T = trunkOf(sim, node);
    if (T) (T.splitNodes || (T.splitNodes = [])).push(node);
    if (!node.chosen && !node.tr && node.g - p.s < CONFIG.rangeAhead + 1500) node.tr = makeBranchTraffic(sim, node);
    updateJoin(sim, node);
    if (node.chosen === 'branch' && !node.rebased) {
      const old = node.trunkTr;
      if (p.s - CONFIG.rangeBehind - 250 > node.g + 300 && (!old || old.vehicles.length === 0)) rebase(sim, node);
    }
    // (the branch you didn't take goes once empty, and once nobody behind is still bound for it)
    const pending = T && T.vehicles.some((v) => v.splitTo === node || (v.lane < 0 && !v.ramp && !v.exit));
    if (node.chosen === 'continue' && node.tr && node.tr.vehicles.length === 0 && p.s > node.g + 300 && !pending) {
      sim.others = sim.others.filter((o) => o !== node.tr);
      node.tr = null;
    }
  }
}

/**
 * Step 3: the branch's other carriageway comes over the flyover onto the
 * trunk's oncoming side. Added while the split is ahead (its lanes filled out
 * of sight), dropped once you are well past it on the trunk; a branch choice
 * keeps it until the re-base, which takes its cars out on the branch over.
 */
function updateJoin(sim, node) {
  const onc = sim.oncoming;
  const p = sim.player;
  if (!onc || node.rebased) return;
  const c = node.geo.conn;
  if (!node.join && !node.chosen && trunkOf(sim, node) && c.sB - 1300 - p.s < CONFIG.rangeAhead + 2600 && onc.dir < 0) {
    // (the branch carries the split share of the trunk's traffic, both ways: its
    // oncoming side brings in share / (1 − share) of what the trunk's other side has)
    const sh = CONFIG.splitShare;
    const perMin = ((CONFIG.oncomingDensity * onc.N * 95) / 60) * (sh / (1 - sh)) * (onc.densityScale ?? 1);
    node.join = onc.addJoin(node, { perMin, sPlayer: p.s });
  }
  if (node.join && node.chosen === 'continue' && p.s > c.sA + 1000) {
    onc.removeJoin(node.join);
    // (what is still out on the branch past A is beyond the trees: gone with it)
    for (let i = onc.vehicles.length - 1; i >= 0; i--) {
      const v = onc.vehicles[i];
      if (v.conn === node.join && onc.dir * v.u > c.sA) {
        onc.vehicles.splice(i, 1);
        onc.onRemove(v);
      }
    }
    node.join = null;
  }
}

/** The traffic of the road a split leaves (its trunk), while it is simulated. */
function trunkOf(sim, node) {
  if (node.rebased) return null;
  if (node.chosen === 'branch') return node.trunkTr || null;
  return sim.traffic.edge === node.edge ? sim.traffic : null;
}

/** Step 2: past each nose the cars in the split's lanes go over to the branch's traffic. */
function handOverSplits(sim) {
  for (const T of [sim.traffic, ...sim.others]) {
    if (!T.splitNodes || !T.splitNodes.length) continue;
    for (const node of T.splitNodes) {
      if (!T.vehicles.some((v) => v.lane < 0 && T.dir * v.u >= node.g)) continue;
      if (!node.tr && !node.chosen) node.tr = makeBranchTraffic(sim, node);
      T.handOverAtNose(node, node.tr);
    }
  }
}

function makeBranchTraffic(sim, node) {
  const main = sim.traffic;
  const tr = new Traffic({
    dir: 1,
    density: main.density,
    ahead: main.ahead,
    behind: main.behind,
    seed: (sim.route.seed * 13 + node.id * 101 + 7) >>> 0,
    limitKmh: classLimit(node.branch),
    lanes: node.branch.lanes,
    onAdd: main.onAdd,
    onRemove: main.onRemove,
  });
  tr.road = node.branch.road;
  tr.bendAt = bendOf(tr, sim.road);
  tr.edge = node.branch;
  tr.bounds = { lo: node.g, hi: Infinity, spawnLo: node.g + 300, spawnGap: 700 };
  tr.night = main.night;
  tr.densityScale = main.densityScale;
  tr.setWet(!!main.wet);
  sim.others.push(tr);
  return tr;
}

/**
 * The player's hook: crossing a gore nose chooses the road. Returns null, or
 * {traffic} when your position must be re-measured (the branch's frame, or
 * stopped at the cushion) and, on the branch, the traffic you are now in.
 */
function crossNose(sim, p, sPrev) {
  const route = sim.route;
  const node = route.pendingNode(sPrev - 5, 60);
  // F-70: hard into the cushion is a crash, from the bumper on
  if (node && p.onHit && node.g - p.s < 6 && p.s < node.g + 5) {
    const b = cushionBody(route, node), e = p.yaw - route.sample(p.s, {}).h;
    if (boxPush(-p.lat - b.x, p.s - b.z, Math.sin(e), Math.cos(e), p.len, p.width, 0, 1, b.hl * 2, b.hw * 2) && p.onHit({ cushion: node })) return { crash: true };
  }
  if (!node || !(sPrev < node.g && p.s >= node.g)) return null;
  const c = route.cushion(node);
  const hw = p.width / 2;
  if (Math.abs(p.lat - c.lat) < c.half + hw) {
    // into the crash cushion: stopped just before the nose, still to choose
    const q = route.sample(p.s, {});
    const back = p.s - (node.g - 0.05);
    p.x -= q.tx * back;
    p.z -= q.tz * back;
    p.s = node.g - 0.05;
    const hit = p.v;
    p.v = 0;
    if (hit > 1 && p.clock - p.lastHit > 0.9) {
      p.lastHit = p.clock;
      p.emit('crash', { strength: Math.min(3, hit / 5), cushion: true });
    }
    return { traffic: null };
  }
  chooseSplit(sim, node, p.lat > c.lat ? 'branch' : 'continue');
  if (node.chosen !== 'branch') return null;
  // (your lanes are renumbered: −1..−m are the branch's m−1..0 now; the bot reads this)
  p.frameN = (p.frameN || 0) + 1;
  p.frameShift = node.branch.lanes;
  return { traffic: sim.traffic };
}

/** You chose at the nose (5.5): the cut, and on the branch the switch of frame and traffic. */
export function chooseSplit(sim, node, which) {
  const route = sim.route;
  const p = sim.player;
  route.choose(node, which);
  const tr = node.tr || makeBranchTraffic(sim, node);
  node.tr = tr;
  const old = sim.traffic;
  const onc = sim.oncoming;
  const laneBefore = p.lane;
  if (which === 'branch') {
    // the road you left: no more spawning past the gore, cut out of sight
    old.road = node.edge.road;
    old.bounds = { lo: -Infinity, hi: node.cut, spawnLo: -Infinity, spawnHi: node.g, spawnGap: 700 };
    node.trunkTr = old;
    // you are in the branch's traffic now, with its lanes, its signs and its limit
    sim.traffic = tr;
    sim.others = sim.others.filter((o) => o !== tr).concat([old]);
    if (old.msi) {
      tr.msi = old.msi;
      tr.msi.traffic = tr;
      old.msi = null;
    }
    sim.ramps.clear();
    sim.exits.clear();
    setRouteLanes(node.branch.lanes);
    if (onc) {
      onc.road = node.edge.road;
      onc.bounds = { lo: -Infinity, hi: node.cut, spawnLo: Infinity, spawnHi: -Infinity };
    }
  } else {
    tr.bounds = { lo: node.g, hi: node.cut, spawnLo: Infinity, spawnHi: -Infinity };
  }
  const shift = which === 'branch' ? node.branch.lanes : 0;
  sim.journal.routeEvent({ kind: 'choose', node: node.id, name: node.name, branch: which, laneShift: shift, laneBefore }, p);
}

/** The branch becomes the route (5.5): its line everywhere, its oncoming carriageway. */
function rebase(sim, node) {
  const route = sim.route;
  route.rebase(node);
  sim.others = sim.others.filter((o) => o !== node.trunkTr);
  node.trunkTr = null;
  const tr = sim.traffic;
  tr.road = null;
  tr.bounds = null;
  const onc = sim.oncoming;
  if (onc) {
    // the trunk's oncoming cars left are on the other road: gone with it; the
    // join's cars still out on the branch past A are the branch's oncoming
    // traffic now, in its frame (step 3)
    const j = node.join;
    const m = node.branch.lanes;
    const keep = [];
    for (const v of onc.vehicles) {
      const s = onc.dir * v.u;
      if (j && v.conn === j && v.lane < 0 && s > j.sA) {
        v.u = onc.dir * (j.sAb + (s - j.sA));
        v.lane += m;
        v.targetLane = v.state === 'move' ? v.targetLane + m : v.lane;
        v.latLocal = laneLat(v.lane, m);
        v.conn = null;
        keep.push(v);
      } else onc.onRemove(v);
    }
    onc.vehicles.length = 0;
    onc.vehicles.push(...keep);
    if (j) onc.removeJoin(j);
    node.join = null;
    onc.road = null;
    onc.bounds = null;
    onc.edge = node.branch;
    onc.setLaneCount(node.branch.lanes);
    onc.setLimit(classLimit(node.branch));
  }
  sim.journal.routeEvent({ kind: 'rebase', node: node.id, laneShift: node.branch.lanes }, sim.player);
}
