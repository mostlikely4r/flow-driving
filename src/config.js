// All tunables live here. Settings changed in the in-game menu are stored in
// localStorage and override these defaults. Edit freely.

export const DEFAULTS = {
  // --- road layout ---
  lanes: 3, // lanes per direction (2..5)
  laneWidth: 3.5,
  barrierHalf: 0.35, // half width of the concrete median barrier
  innerShoulder: 1.0, // asphalt between barrier and left edge line
  hardShoulder: 3.2, // vluchtstrook
  // F-30: the road splits (wegsplitsing) every 15-25 km. On in free play in the
  // browser (main.js), off for every tool and scenario that doesn't ask for it.
  splits: false,
  // F-48: the tunnel to the future, on the road you start on (tunnel.js). On in
  // free play in the browser (main.js), off here so every headless tool stays as it is.
  tunnels: false,
  // F-48, the high land: the far land's N-roads from its one map (farMap.json), over its hills. A switch
  // until build E of docs/specs/F-48-high-land.md; `?high=1` turns it on.
  highLand: false,
  // F-48 slice 3: the shared new speed in the far land (the limit nobody is told it has to
  // follow by a ticket: it is simply what everybody drives). Numbers are guesses for a try.
  tunnel: {
    farKmh: 150, // the limit in the far land
    homeKmh: 100, // what it comes down to before the way back
    slowM: 600, // m before the way back over which it comes down
    freightKmh: 120, // lorries and caravans in the far land
    spread: 0.5, // share of a driver's own km/h over or under the limit that is left at 150
  },
  // F-30 step 2: the share of AI drivers taking the branch at a split (rolled
  // once per split, 3500..2000 m before the gore); lorries a little less often.
  splitShare: 0.3,
  splitTruckShare: 0.25,
  // F-65: the aansluiting is a place you can drive into and out of (the exit
  // road, both roundabouts, the crossing road, both on-ramps, and the other
  // carriageway after the far one). On in free play in the browser and in
  // `?scenario=junction`; off for every tool and every other scenario.
  junctionDrive: false,
  // F-31 5.4: the roundabouts carry traffic (on with `junctionDrive`). Numbers
  // are proposals: a car enters at the give-way line only with a critical gap,
  // the ring runs at 28 (a lorry 18), and the local road brings in about 8 cars
  // a minute per roundabout, which is what keeps the on-ramp at its usual flow.
  roundabouts: {
    enabled: true, // (the junction probe drives the rings alone: tools/junction.js turns it off)
    ringKmh: 28, // a car's free speed on the ring
    ringTruckKmh: 18,
    enterKmh: 30, // at the give-way line
    localKmh: 45, // leaving along the local road
    localPerMin: 6.5, // arrivals from the local road, per roundabout (keeps the on-ramp near rampPerMin)
    gapS: [3.0, 4.5], // critical gap, careful driver last
    followS: [2.0, 2.5], // follow-up behind a car that just entered
  },

  // --- F-31 N-roads: off the motorway, round the roundabout and along an 80 road.
  // On in free play in the browser and in the `nroad` scenario; off everywhere else.
  nroads: false,
  nroadDensity: 5, // vehicles per km, each way, on an N-road at 80
  nroadMinorDensity: 1.5, // ...and on the 60 roads between them
  nroadTruckShare: 1 / 6, // lorries among them
  nroadBack: true, // every third roundabout or so is an aansluiting onto another motorway

  // --- time of day & limits (Dutch: 100 from 6-19h, 130 at night) ---
  // 'grey' is the dry overcast day (F-64): daylight, so the same 100 as 'day'.
  timeOfDay: 'day', // 'day' | 'grey' | 'dusk' | 'night'

  // --- F-24 rain: a toggle, not a weather timeline ---
  // Every number in `wet` is a proposal from general driving research, held to
  // a 10-15% capacity drop by `npm run rain`.
  rain: false,
  wet: {
    adaptShare: 0.85, // share of ordinary drivers who adapt at all; the rest drive as in the dry
    Tmul: 0.45, // full adaptation: time headway × (1 + Tmul)
    underKmh: 6, // full adaptation: wanted speed this much lower
    bMul: 0.85, // full adaptation: comfortable braking × this (brakes earlier, softer)
    aMul: 0.75, // full adaptation: pulls away more gently (what costs a queue its discharge)
    truckTmul: 0.15, // lorries keep speed (limiter) but leave a bit more room
    sprayM: 50, // spray reaches this far behind a lorry...
    sprayMinKmh: 50, // ...when it drives faster than this
    sprayClearM: 75, // a blinded driver drops back to this gap, where it sees past
    sprayGraceS: [1, 2], // how long a driver tolerates the spray before acting, per driver
    sprayPassBonus: 0.2, // lane-change incentive to the left for a driver blinded behind a lorry
  },

  // --- F-48 Toekomstflitsen: the promised world ---
  // 'now' is the A12 as it is; 'promised' is the same road as 1990 drew the
  // future: a guideway over the median and the left lanes, low enough at a
  // bridge for cars and vans to pass under, high enough for a lorry in between.
  // View only.
  world: 'now', // 'now' | 'promised'
  future: {
    lowUnder: 2.6, // m, underside of the deck at a bridge (a 2.5 m van fits under)
    highUnder: 4.3, // m, underside between bridges (a 4.0 m lorry + 0.3)
    curveR: 5000, // m, vertical curve radius of the rise and fall
    lowMarginM: 15, // m of low track either side of a bridge's footprint
    deckT: 0.4, // m, deck thickness
  },
  speedLimitDay: 100,
  speedLimitNight: 130,

  // --- traffic ---
  trafficDensity: 10, // vehicles per km per lane, your direction
  oncomingDensity: 9, // vehicles per km per lane, other carriageway
  rangeAhead: 1500, // simulated distance ahead of you (m)
  rangeBehind: 900, // simulated distance behind you (m)
  mix: { car: 0.69, van: 0.11, truck: 0.17, caravan: 0.03 },
  speeders: 0.07, // share of ordinary cars (archetypes add their own) that want limit + 10..45 (mostly 10-20)
  nightSpeeders: 1.7, // more of them at night
  nightTraffic: 0.5, // traffic density at night, relative to the setting (dusk: 0.8)
  slowpokes: 0.06, // share of cars that want limit - 3..9
  middleLaneHoggers: 0.07, // share of drivers who ignore keep-right
  closuresPer10km: 0.5, // random lane closures (red cross) in free play
  reactionTime: 1, // scales every driver's reaction delay (0 = instant; ~1.4 = stop-and-go from a tap of the brakes)
  brakeLightRead: 1, // how much drivers react early to brake lights ahead (stabilises queues)
  startRead: 0.8, // how much drivers in a queue start on seeing the cars ahead move off (F-22)
  startLookS: 1, // ...judging the gap the leader will leave this many seconds on (F-22)
  zipQueueKmh: 30, // below this the car behind a zipper lets it in at a queue gap: s0 + 0.8 s (F-22)
  queueSwapKmh: 40, // below this (and the target lane's leader under it + 10) a driver is in a queue (F-22)
  queueSwapGain: 0.6, // how much more a driver in a crawl wants before changing lane (m/s², F-22)
  zipZoneM: 150, // the rolling zip: the last metres before the zip point where zippers pace lane 1 (F-22)
  passBoostKmh: 5, // a little extra speed while passing someone
  moveOver: 0.25, // urge to keep right when a faster car is close behind you
  speedGain: 1, // how much a few km/h faster is worth to a car driver when choosing a lane
  normalOffsetKmh: 6, // ordinary drivers aim for limit + this...
  speedSpreadKmh: 3, // ...give or take this (std-dev)
  truckSpeedKmh: 84, // trucks are limited (80 + GPS/tolerance)
  truckOvertakeEagerness: 1.0, // 0 = never overtake, 2 = elephant races galore
  coolness: 0.99, // ACC model: 0 = plain IDM (brakes hard on any close cut-in), ~1 = calm drop-back
  anticipation: 1.0, // scales how early AI reads merges and plans overtakes (0 = purely reactive)
  telegraph: 1.0, // scales how much AI shows lane changes in advance (drift, closing up, mirror-check delay); 0 = off
  driftSpeed: 0.15, // m/s cap on the pre-move drift toward the lane line (F-53 slice B)
  driftRampS: 1.0, // s the drift's lateral speed takes to ramp from rest to that cap (no nose snap)
  driftHoldS: 3.0, // s a wish's drift stays out at least, before it may ease back (no quick out-and-back)
  // F-53: where a driver holds the car in the lane (src/wander.js). Metres, m/s and seconds.
  wander: {
    tol: [0.25, 0.45], // how far a driver lets the car slide off the middle
    tolSloppy: [0.5, 0.65], // ...a sloppy one
    sloppyShare: 0.1,
    tolHeavy: [0.15, 0.28], // ...a lorry's or caravan's
    runTo: [0.6, 1], // share of that where it is steered back
    runOff: [0.04, 0.08], // speed it slides off with
    correct: [0.1, 0.2], // speed it is steered back with
    correctTo: 0.25, // ...to within this share of the tolerance from the middle
    holdS: [1, 4], // and held there
    otherSide: 0.6, // chance the next slide is to the other side
    acc: 0.2, // m/s², sideways, while wandering
    marginM: 0.1, // always this far inside the line
    nroad: 0.5, // the tolerance on an 80 road
    minorCar: 0.4, // ...on a 60 road
    minorHeavy: 0.2,
    seamM: 60, // back on the middle this far before a junction takes the car over
    steadySpeed: 0.45, // a driver who wants another lane stops wandering, in about 2 s
    steadyAcc: 0.6,
    lean: 1.3, // × driftMax: the lean before a move has to stand out from the wander
    lookM: 0.6, // looking past the lorry ahead: this far to the left
    lookBlindM: 0.3, // ...on an N-road that can't tell what is coming
    lookSpeed: 0.45,
    lookS: [1, 2],
    lookEveryS: [8, 25],
    lookAfterS: 4, // after this long behind it
    lookGapS: 1.8, // closer than this
    lookMinKmh: 40,
    lookWantKmh: 5, // wants to go this much faster than the one ahead
    lookClearM: 15, // nobody this close in the lane on the left
    bendCut: [-0.4, 1], // bends: 1 cuts the inside, below 0 runs wide
    bendM: 0.25,
    bendHeavyM: 0.1,
    bendGain: 400, // m per 1/m of curvature
    gustM: 0.06, // wind: lorries and vans
    gustPeriodS: 1.8,
    gustEveryM: 900,
  },
  signalHorizonS: 2, // a driver may signal if the move is safe now, or in this many seconds with the gaps projected at current speeds
  signalHoldS: 3, // longest wait past tSignal before an indicator that leads nowhere is withdrawn
  resignalS: 12, // after a withdrawal, no new signal toward that side for this long (lining up is still allowed)
  lineUpS: 12, // longest time spent lining up before the wish is given up (the normal cooldown follows)
  lineUpKmh: 6, // lining up ahead may go at most this far above the driver's own wanted speed
  lineUpLift: -0.7, // deceleration cap (m/s²) when lining up behind: lifting off, never brake lights
  archetypes: 1.0, // share of cars with a recognisable driver archetype (0 = all ordinary)
  politeness: 1.0, // scales how much AI lets others in / moves right for faster cars

  // --- on-ramps (F-20) ---
  junctionEveryKm: [3, 6], // spacing between junctions in free play (one per block)
  rampRoadM: 400, // length of the on-ramp road, from the crossing road to the start of the strip
  rampTopKmh: 50, // mean speed at the ramp top for cars (sd 8); trucks 35 (sd 5)
  rampsFreePlay: true, // on-ramps at junctions in free play (off = scenery only)
  rampSpawnHoldM: 120, // no car appears while you are this close to the ramp top
  rampStripM: 350, // length of the acceleration strip, from the start of the strip to its end
  rampRunoutM: 150, // past the strip a car with no gap keeps rolling along the vluchtstrook (F-20 slice 4)
  runoutUnderKmh: 5, // on the run-out it aims this far under the lane-0 car alongside, so gaps slide past
  rampPerMin: 6, // mean cars per minute entering from a ramp (Poisson)
  rampEntryKmh: 80, // mean speed entering the strip for cars (sd 6); trucks 60 (sd 5). Only used with rampRoadM 0
  mergeKmhDefault: 12, // merge once within this many km/h of lane-0 traffic, if the gap is safe
  mergeRelaxKmh: 30, // ...and this much more over the second half of the strip (F-20)
  mergeLiftMinKmh: 50, // only ease a too-fast merger toward lane 0 above this lane-0 speed (F-20)
  mergeLastM: 120, // in the last this many metres of the strip any safe gap will do
  mergeFollowM: 9, // invoegen: from the middle of the strip on, two car lengths is a gap (F-20 slice 4)
  mergeFollowB: 3, // ...if the new follower need brake no harder than this (m/s²; −4 is a hard brake)

  // --- exits (F-21) ---
  exitsFreePlay: true, // exits at junctions in free play (off = scenery only)
  exitShare: 0.12, // share of cars, vans and caravans passing a junction that leave there
  exitTruckShare: 0.08, // ...and of lorries (0.3 where the junction has an estate, as its ramp)
  exitGoreKmh: 70, // the speed an exiting car has by the gore, so it brakes on the exit lane
  exitWaitS: [1, 4], // how long a car waits at the give-way at the top, uniform
  exitGoM: 700, // a leaving driver starts working right this many metres + ...
  exitGoSpreadM: 1100, // ... this × mergeEarly further out: a patser just before the 600 m sign,
  // a careful driver from before the first blue sign (1200 m).
  exitSignalM: 300, // in lane 0 it indicates right this far before the exit lane opens (the first baken)

  // --- player car ---
  steeringAssist: 2, // 0: raw, 1: follows road curve, 2: also straightens after release
  keyboardSteerRate: 1.7, // how fast keyboard steering ramps in (1/s)
  keyboardLatAccel: 3.2, // lateral g at full keyboard lock (m/s^2)
  // F-72: near walking pace the front wheels' lock is the limit, not the grip. The
  // keyboard blends from the two numbers above into these between fromKmh and
  // fullKmh; at fromKmh and over nothing here counts.
  slowSteer: {
    radius: 4.2, // m, at the rear axle at full lock: 11.8 m between kerbs, as a real estate (F-88)
    fromKmh: 50,
    fullKmh: 22,
    keyLatAccel: 5, // m/s^2 at full keyboard lock
    keyReturnRate: 2.4, // how fast the wheel comes back when you let go (1/s; 4 at speed)
  },
  ccStepSmall: 1,
  ccStepBig: 5,
  adaptiveCruise: false, // ACC (keeps distance). Classic CC when false.
  accTimeGap: 1.8,

  // --- rendering ---
  pixelRatio: 1.25, // capped by device pixel ratio
  shadows: true,
  bloom: true,
  overlay: 'off', // off | ar-rel | ar-abs | dev (O key)
  headlightGlare: 1.0, // glare of oncoming / following headlights (0 = none)
  mirrorRes: 1.0, // mirror render target scale
  fov: 62,
  rideGaze: true, // F-89 E.6: on the guideway, hands off for a while: your gaze wanders to what there is to see

  // --- audio ---
  volume: 0.8,
  radioVolume: 0.5,
  radioUrl: '', // your own stream URL (Y to tune); empty means no stream source
  laneMap: 0, // overhead lane map: 0 off, 1 map, 2 map + time-space (U)
  laneMapSpan: 500, // metres of road it shows (, . to zoom)

  seed: 20261112,

  // --- Proefrit (F-37): what a driver in the car can see ---
  // The bot's view (src/perception.js). Forward well beyond a sane following
  // distance, mirrors closer; lanes two away are only readable near you.
  perception: {
    aheadM: 250,
    behindM: 120,
    farM: 80,
    histS: 1.5,
    driftEps: 0.3, // (over what most cars wander, F-53)
    // Slice 3: a tall vehicle between you and a car hides it (2D line of sight
    // on the straightened road). `eyeM` is where you sit in your own car.
    occludeTypes: ['truck', 'van', 'caravan'],
    eyeM: 1.2,
    nearUnhiddenM: 30,
  },

  // --- Proefrit: moment detector thresholds (F-37) ---
  // A detector only counts once it fires where you dropped a mark (F8), so
  // these move to fit your journals. See src/moments.js and `npm run report`.
  moments: {
    cutOffTGap: 0.8, // a car merging in closer than this (time gap, s)
    cutOffChaseM: 40, // ...while this close when it crosses the line
    unannouncedM: 60, // a lane change this close with little warning
    unannouncedSignal: 1, // s of visible signal that counts as announced
    unannouncedDrift: 0.35, // m of visible drift toward the line that counts
    phantomBrake: 2, // m/s² braking by the car ahead with nothing in front of it
    phantomLook: 40, // m ahead of it that would explain the braking
    popInM: 150, // appears/vanishes inside this distance
    notLetInS: 8, // signalling this long without a gap opening
    boxedInKmh: 15, // under your set speed ...
    boxedInS: 60, // ...for this long, with no lane to escape to
    escapeGapM: 25, // free gap in a neighbouring lane that counts as an escape
    tailgateTGap: 0.6, // car behind closer than this (time gap, s)
    tailgateS: 10, // ...for this long
    dawdlerS: 30, // blocked by a slower car in a left lane this long
    dawdlerKmh: 5, // how much slower it has to be
    forcedBrake: 3, // your own braking, m/s²
    nearMissTTC: 1.5, // time to collision, s
    signalPatienceS: 8, // an indicator on this long without a move is a promise not kept
    pointlessM: 120, // a left lane change this close with nothing slower to overtake
    pointlessLookM: 120, // how far ahead in the lane it left a leader would explain the move
    letInGainM: 8, // a car behind opening this much room counts as letting you in
    movedOverS: 10, // a car ahead moving right within this long after your flash
    movedOverM: 25, // or after you closed to this distance
    cleanOvertakeNoBrake: 1, // no braking harder than this counts as clean, m/s²
    elephantS: 20, // two trucks side by side ahead for this long
    elephantM: 300, // ...within this distance of you
    waveDropKmh: 30, // speed drop that counts as riding a wave
    calmWindowS: 30, // calm share: no friction moment in this window
  },
};

const KEY = 'snelweg.settings.v1';

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export const CONFIG = { ...structuredClone(DEFAULTS), ...(typeof localStorage !== 'undefined' ? load() : {}) };

export function saveSetting(key, value) {
  CONFIG[key] = value;
  try {
    const cur = load();
    cur[key] = value;
    localStorage.setItem(KEY, JSON.stringify(cur));
  } catch {
    /* ignore */
  }
}

export function resetSettings() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** F-64: day and the grey overcast day are the 100 hours; dusk and night are 130. */
export function isDaylight(tod = CONFIG.timeOfDay) {
  return tod === 'day' || tod === 'grey';
}

export function speedLimitKmh() {
  return isDaylight() ? CONFIG.speedLimitDay : CONFIG.speedLimitNight;
}
