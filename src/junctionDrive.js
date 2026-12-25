// The junction you can drive (F-65): the surfaces of one aansluiting, in the
// motorway's own (s, lat) frame.
//
// No rendering and no Three.js: the player asks what is under the car, the
// scenery asks where the two roundabouts and their plateaus are, and a headless
// probe asks the same. Every mark comes from `junctions.js`, so the ribbon you
// drive up is exactly the ribbon that is drawn.
//
// The two roundabouts (a haltercombinatie): one on each side of the bridge, at
// (sBridge, ±RAMP_TOP_LAT()). Each has four entries: the exit road (in), the
// on-ramp (out), the crossing road to the bridge (inwards) and the crossing
// road to the polder, the estate or the fields (outwards).
import { CONFIG } from './config.js';
import { guardrailLat, pavementEdge, inDitch } from './layout.js';
import { landY } from './land.js';
import { junctionsNear, exitPath, rampPath, crossRoadY, mirrorS, RAMP_TOP_LAT } from './junctions.js';

// The roundabout's rings (metres from its centre), F-31 5.4's geometry: outer
// radius 18 m, a 5.5 m ring lane, a 2 m overrunnable apron in red setts and the
// raised island inside it. (F-65 drew 17/6/2; the ring narrowed to the plan's
// lane when the traffic came, 2026-12-06.)
export const RING = {
  rOuter: 18, // outer edge of the ring's asphalt
  rIsland: 12.5, // the apron's inner edge, where the red setts end
  rApron: 10.5, // the raised island's edge
  lsInner: 0.15, // the white edge line inside the ring road
  rPlateau: 22, // the circular embankment top under the ring
};

/** The splitter island of an arm: from d0 to d1 metres out, half w0 to w1 wide. */
export const SPLITTER = { d0: RING.rOuter + 1.3, d1: 32, w0: 1.15, w1: 0.35, y: 0.04 };

/** Where the crossing road stops: the drawn world's edge (a barrier stands there). */
export const ARM_END = 296;

/** The half width of a ramp or exit ribbon's asphalt. */
export const RIBBON_HW = 3.7;

/**
 * How far the asphalt of a road that meets a ring square reaches from its
 * middle, d metres from the ring's centre: it opens out along the 12 m arcs its
 * cars turn in and out over (roundabout.js). `off` is its lanes' offset.
 */
export function flare(half, off, d, R = 12, r = (RING.rOuter + RING.rIsland) / 2) {
  const D = Math.sqrt((r + R) ** 2 - (off + R) ** 2); // where the arcs begin
  if (d >= D) return half;
  const x = Math.min(D - d, R);
  return half + R - Math.sqrt(R * R - x * x) + 0.5 * Math.min(1, x / 6);
}

/** The crossing road's half width, d metres from a ring's centre. */
export const crossHalf = (d) => flare(3.6, 1.75, d);

const ribbonHalf = (y) => 1.75 + 1.25 * Math.min(1, Math.max(0, y / 6.05));

/** One roundabout of junction j: centre and the height of its surface. */
export function ringOf(j, sg) {
  const lat = sg * RAMP_TOP_LAT();
  return { j, sg, s: j.sBridge, lat, y: crossRoadY(Math.abs(lat)) };
}

/** The two roundabouts of a junction, near first. */
export const ringsOf = (j) => [ringOf(j, 1), ringOf(j, -1)];

/**
 * Where a ramp or an exit road is at s, in the motorway's frame, for one
 * carriageway (sg = +1 yours, −1 the other). Null outside its span.
 * `which` is 'exit' or 'ramp'.
 */
export function armAt(j, sg, which, s) {
  const mir = (x) => mirrorS(j, x);
  if (which === 'exit') {
    if (sg > 0) {
      if (s < j.exitGore || s > j.sBridge) return null;
      const p = exitPath(j, Math.min(s, j.exitTop));
      return { lat: p.lat, y: p.y };
    }
    if (s < j.sBridge || s > mir(j.exitGore)) return null;
    const p = exitPath(j, mir(s));
    return { lat: -p.lat, y: p.y };
  }
  if (sg > 0) {
    if (s < j.rampTop || s > j.s0) return null;
    const p = rampPath(j, s);
    return { lat: p.lat, y: p.y };
  }
  if (s < mir(j.s0) || s > mir(j.rampTop)) return null;
  const p = rampPath(j, mir(s));
  return { lat: -p.lat, y: p.y };
}

/**
 * The surface at (s, lat) of one junction, or null when the point is not on the
 * junction's roads, its embankment or its roundabouts.
 *
 * `yNow` is the height the car is at now: the crossing road runs 6 m over the
 * motorway, so a point is only taken to be ON the deck when the car is already
 * up there (or is off the motorway's own band). That keeps a car driving under
 * the bridge at y = 0.
 *
 * The record: { y, kind, latLo, latHi, dLo, dHi } — latLo/latHi clamp lat (a
 * corridor, a rail or the crossing road's end), dLo/dHi clamp s − sBridge (the
 * bridge parapets). kind: 'asphalt' | 'apron' | 'island' | 'grass'.
 */
export function surfaceAt(j, s, lat, hw = 0.92, yNow = 0, salt = 0) {
  const ground = (l) => landY(s, l, salt); // the verge, the ditch and the land beyond (flat at the works themselves)
  const dsb = s - j.sBridge;
  const G = guardrailLat();
  const offBand = Math.abs(lat) > G + 0.5;
  const fits = (y) => offBand || Math.abs(y - yNow) < 2.5;

  // 1. the two roundabouts
  for (const sg of [1, -1]) {
    const c = ringOf(j, sg);
    if (Math.abs(dsb) > RING.rOuter + 4) continue;
    const d = Math.hypot(dsb, lat - c.lat);
    if (d > RING.rOuter + 1.2 || !fits(c.y)) continue;
    if (d <= RING.rApron) return { y: c.y + 0.12, kind: 'island', ring: sg, junction: j };
    if (d <= RING.rIsland) return { y: c.y + 0.03, kind: 'apron', ring: sg, junction: j };
    return { y: c.y, kind: 'asphalt', ring: sg, junction: j };
  }

  // 2. the crossing road, from the far arm to the near one (over the deck)
  const dRing = Math.abs(Math.abs(lat) - RAMP_TOP_LAT());
  if (Math.abs(dsb) <= crossHalf(dRing) && Math.abs(lat) <= ARM_END) {
    const y = crossRoadY(Math.abs(lat));
    if (fits(y)) {
      // (no parapet where the road opens out to a ring: a car coming off it would
      // be snapped sideways; with the N-roads on, the far side has an open verge)
      const deck = y > 2 && dRing > 28 && !(CONFIG.nroads && Math.abs(lat) > RAMP_TOP_LAT());
      const S = SPLITTER, onSplit = dRing > S.d0 && dRing < S.d1 && Math.abs(dsb) < S.w0 + ((S.w1 - S.w0) * (dRing - S.d0)) / (S.d1 - S.d0);
      return {
        y: onSplit ? y + S.y : y, kind: onSplit ? 'apron' : 'asphalt', cross: true, junction: j,
        // the car's length runs along lat here: stop its nose at the barrier
        latLo: CONFIG.nroads ? null : -ARM_END + 4, latHi: CONFIG.nroads ? null : ARM_END - 4,
        dLo: deck ? -3.15 + hw : null, dHi: deck ? 3.15 - hw : null,
      };
    }
  }

  // 3. the four ribbons: the exit road and the on-ramp of each carriageway, and
  // the 1:2 sides of their embankments (the toe the scenery draws under them)
  for (const sg of [1, -1]) {
    for (const which of ['exit', 'ramp']) {
      const a = armAt(j, sg, which, s);
      if (!a) continue;
      const dl = lat - a.lat;
      if (Math.abs(dl) <= RIBBON_HW && fits(a.y)) {
        const h = ribbonHalf(a.y);
        // (its rails begin past where it opens out to the ring, as the bridge's parapets do)
        const raised = a.y > 1 && Math.hypot(dsb, lat - sg * RAMP_TOP_LAT()) > 28;
        return {
          y: a.y, kind: 'asphalt', junction: j, sg, arm: which,
          ribbon: which === 'exit' ? (sg > 0 ? 'exit' : 'exitFar') : (sg > 0 ? 'ramp' : 'rampFar'),
          latLo: raised ? a.lat - h + hw : null,
          latHi: raised ? a.lat + h - hw : null,
          // the foot of the far ramp: the way onto the other carriageway
          flip: sg < 0 && which === 'ramp' && a.y < 0.6,
        };
      }
      if (a.y > 0.5 && Math.abs(dl) <= RIBBON_HW + 2 * a.y + 3) {
        return { y: Math.max(ground(lat), a.y - (Math.abs(dl) - RIBBON_HW) * 0.5), kind: 'grass', junction: j };
      }
    }
  }

  // 4. the embankment: the crossing road's 14 m wide top (and its 1:2 side down
  // to the polder), the roundabouts' circular plateaus, the polder around them
  const l = Math.abs(lat);
  if (l <= G) return null; // the motorway itself
  if (Math.abs(dsb) <= 7 && l <= 140) return { y: l < G + 7 ? ground(lat) : crossRoadY(l), kind: 'grass', junction: j };
  for (const sg of [1, -1]) {
    const c = ringOf(j, sg);
    if (Math.hypot(dsb, lat - c.lat) <= RING.rPlateau) return { y: c.y, kind: 'grass', junction: j };
  }
  // the polder: the motorway's verge and ditch run on through the junction
  const dE = l - pavementEdge();
  return { y: ground(lat), kind: inDitch(dE) ? 'water' : 'grass', junction: j };
}

/**
 * What the player's car is on at (s, lat), if anything: the first junction near
 * s that offers a surface. Null: the ordinary motorway rules apply.
 */
export function junctionDriveAt(s, lat, hw = 0.92, yNow = 0, salt = 0) {
  if (!CONFIG.junctionDrive) return null;
  for (const j of junctionsNear(s, s)) {
    const r = surfaceAt(j, s, lat, hw, yNow, salt);
    if (r) return r;
  }
  return null;
}
