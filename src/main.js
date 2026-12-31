import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import './cloudShade.js'; // (first: it goes into every lit material made after it)
import { CONFIG, DEFAULTS, speedLimitKmh, saveSetting } from './config.js';
import { DEV } from './dev.js';
import { clamp, approach, mulberry32, KMH } from './util.js';
import { Traffic } from './traffic.js';
import { Player, REAR_AXLE } from './player.js';
import { Scenery, LAMP_EVERY } from './scenery.js';
import { innerEdge, nLanes } from './layout.js';
import { Environment } from './environment.js';
import { GlowSystem, BeamSystem } from './fx.js';
import { StreakSystem } from './streaks.js';
import { CrashView } from './crashView.js';
import { TrafficView } from './trafficView.js';
import { drawRings } from './roundaboutView.js';
import { NroadScenery } from './nroadScenery.js';
import { GuidewayView, drawChains } from './guidewayView.js';
import { rideHud, rideSound } from './ride.js';
import { Gaze, gazeFree } from './rideGaze.js';
import { BAY_HALF } from './ride.js';
import { topAt, bankAt } from './guideway.js';
import { Rails, RailTraffic, bindRails, heard as trainHeard, plannedKind } from './rail.js';
import { RailView } from './railScenery.js';
import { LAYER_TRAFFIC, LAYER_TRAFFIC_MIRROR, inMirrorRange } from './vehicleInstances.js';
import { createVehicleVisual, setLayerRecursive } from './vehicles.js';
import { VARIANTS } from './variants.js';
import { setMaxAnisotropy, matrixTexture } from './textures.js';
import { makeFarCockpit } from './farCockpit.js';
import { paintAllCars, makeSoloCar, carEmitters, carMaterial, carGeometry, contactShadowMaterial, contactShadowGeometry, CAR_SIGS } from './carBody.js';
import { paintAllWork, workMaterial, workGeometry } from './workBody.js';
import { MSI, gantryS } from './msi.js';
import { ClosureView } from './closureView.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { Radio } from './radio.js';
import { LaneMap } from './lanemap.js';
import { Hud } from './hud.js';
import { Stats } from './stats.js';
import { Overlay, OVERLAY_MODES, OVERLAY_NAMES } from './overlay.js';
import { SCENARIOS, applyScenario } from './scenarios.js';
import { CastStage } from './castStage.js';
import { CastViewer } from './castViewer.js';
import { Journal, clock as clockText, sendJournal, journalHash } from './journal.js';
import { SprayView } from './spray.js';
import { createWipers } from './wipers.js';
import { Hills } from './hills.js';
import { HillsView } from './hillsView.js';
import { FarWoods } from './farWoods.js';
import { FarPlaces } from './farPlaces.js';
import { TUNNEL, tunnelAt, otherWorld, farLimit } from './tunnel.js';
import { junction } from './junctions.js';
import { TunnelView } from './tunnelView.js';
import { HillLight } from './hillLight.js';
import { AirlinerView } from './farAirlinerView.js';
import { bindSim, applyTimeSim, applyWeatherSim, stepSim, advanceDrive, applyDrivePress, holdFlash, drainEvents, playerLimit, makeRoute, motorwayS, placeOnNroad, placeAtGate, classLimit } from './session.js';

// ---------------------------------------------------------------- renderer
const container = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.pixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = CONFIG.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
container.appendChild(renderer.domElement);
setMaxAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));

const LAYER_WORLD = 0, LAYER_SELF = 1, LAYER_COCKPIT = 2;

const scene = new THREE.Scene();

// ?scenario=<name> sets up a repeatable situation (see src/scenarios.js).
// Overrides are not saved to your settings. Dev only: the hosted build is the game.
const PARAMS = DEV ? new URLSearchParams(location.search) : new URLSearchParams();
const SCENARIO_NAME = DEV ? PARAMS.get('scenario') : null;
const SCENARIO = SCENARIOS[SCENARIO_NAME] || null;
if (SCENARIO) {
  CONFIG.lanes = SCENARIO.lanes;
  if (SCENARIO.splits) CONFIG.splits = true; // (F-30: so the journal says so)
  if (SCENARIO.junctionDrive) CONFIG.junctionDrive = true; // (F-65)
  if (SCENARIO.nroads) CONFIG.nroads = true; // (F-31)
  if (SCENARIO.classicCruise) CONFIG.adaptiveCruise = false; // (F-70: nobody brakes for you)
  if (SCENARIO.timeOfDay) CONFIG.timeOfDay = SCENARIO.timeOfDay;
}

// Proefrit (F-37) slice 3: ?dev&replay=1&seed=3&until=412&driver=forens&tod=day
// Re-simulates a bot drive here, then freezes on the moment so a frame can be
// shot of it (tools/frame.js). Dev only, like ?scenario=.
const REPLAY = DEV && PARAMS.has('replay')
  ? {
      seed: Number(PARAMS.get('seed') ?? CONFIG.seed),
      until: Number(PARAMS.get('until') ?? 0),
      driver: PARAMS.get('driver') || 'forens',
      tod: PARAMS.get('tod') || CONFIG.timeOfDay,
      cfg: (() => {
        try {
          return JSON.parse(PARAMS.get('cfg') || '{}');
        } catch {
          return {};
        }
      })(),
    }
  : null;
if (REPLAY) {
  // Start from the shipped defaults, not from your saved settings: the headless
  // runner does too, and a journal is only comparable when the config is.
  for (const [k, v] of Object.entries(DEFAULTS)) CONFIG[k] = typeof v === 'object' && v !== null ? structuredClone(v) : v;
  CONFIG.seed = REPLAY.seed;
  CONFIG.timeOfDay = REPLAY.tod;
  Object.assign(CONFIG, REPLAY.cfg);
}
// F-24: ?rain=1 drives wet without saving it (like ?scenario=); a replay takes
// it from its config instead.
if (DEV && !REPLAY && PARAMS.has('rain')) CONFIG.rain = PARAMS.get('rain') !== '0';
// F-48: ?high=1 has the far land's N-roads from its one map, over its hills
if (DEV && !REPLAY && PARAMS.has('high')) CONFIG.highLand = PARAMS.get('high') !== '0';
// F-49: ?rail=1 starts you 1.5 km before the first railway, at dusk (?rail=night: at night;
// ?rail=freight: at night, before the first one where a freight train is planned)
const RAIL_START = DEV && !REPLAY && !SCENARIO && PARAMS.has('rail');
if (RAIL_START) CONFIG.timeOfDay = ['day', 'grey', 'night'].find((t) => t === PARAMS.get('rail')) || (PARAMS.get('rail') === 'freight' ? 'night' : 'dusk');
// F-89: ?guide=1 (dev) or the menu's note starts you on the arm to the first gatehouse of the far
// junction, at 80 (the button works everywhere the tunnels do)
const GUIDE_START = (() => {
  if (REPLAY || SCENARIO) return false;
  let asked = PARAMS.has('guide');
  try {
    if (sessionStorage.getItem('flow.guide')) asked = true;
    sessionStorage.removeItem('flow.guide');
  } catch {
    /* no storage, no note */
  }
  return asked;
})();
// The closure rolls are Math.random in free play, but a replay must reproduce:
// the runner seeds them from the same number.
const SIM_RNG = REPLAY ? mulberry32(REPLAY.seed + 3) : Math.random;

// F-30: free play in the browser meets a split every 15-25 km; a scenario or a
// replay only when it says so (a replay takes it from its config)
if (!REPLAY && !SCENARIO) CONFIG.splits = true;
// F-65: and the junctions are places you can drive into and out of
if (!REPLAY && !SCENARIO) CONFIG.junctionDrive = true;
// F-31: ...and an N-road starts at each of their roundabouts
if (!REPLAY && !SCENARIO) CONFIG.nroads = true;
// F-48: ...and the tunnel to the future lies 7 km down the road you start on
if (!REPLAY && !SCENARIO) CONFIG.tunnels = true;
// The menu's "Start before the tunnel" and "Start in the far land" leave a note for the reload;
// ?tunnel=1 does the same, ?tunnel=far starts in the far land just past the opening,
// ?tunnel=back starts in the far land, before the tunnel home, and ?tunnel=exit 700 m before
// the far land's junction's exit lane opens (F-48 nroad and hill).
const TUNNEL_START = (() => {
  if (!CONFIG.tunnels) return null;
  let asked = PARAMS.get('tunnel');
  try {
    const note = sessionStorage.getItem('flow.tunnel');
    if (note) asked = note;
    sessionStorage.removeItem('flow.tunnel');
  } catch {
    /* no storage, no note */
  }
  return asked == null || asked === '0' ? null
    : asked === 'far' ? TUNNEL.b + 100
    : asked === 'back' ? TUNNEL.c - 1200
    : asked === 'exit' ? junction(2).exitStart - 700
    : TUNNEL.clearA;
})();
const road = makeRoute(CONFIG.seed, SCENARIO);
const env = new Environment(scene, renderer);
{
  // F-48: the low sun of the far land stands beside its motorway, so it is ahead as you come out of the hill
  let x = 0, z = 0;
  for (let s = TUNNEL.b; s <= TUNNEL.b + 2500; s += 50) {
    const p = road.sample(s, {});
    x += p.tx;
    z += p.tz;
  }
  env.setHeading(Math.atan2(x, z));
}
const scenery = new Scenery(scene, road, renderer);
// F-49: the railways beside the road and the trains on them; for the eye only, the sim has neither
const rails = new Rails(road);
bindRails(rails);
scenery.rails = rails;
const trains = new RailTraffic(rails);
const railView = new RailView(scene, scenery, rails, trains);
const glow = new GlowSystem();
scene.add(glow.points);
const selfGlow = new GlowSystem(64); // the player's own lamps: hidden from the interior mirror
setLayerRecursive(selfGlow.points, LAYER_SELF);
scene.add(selfGlow.points);
const beams = new BeamSystem();
scene.add(beams.mesh);
const streaks = new StreakSystem(); // F-24: the lamps in the wet road
scene.add(streaks.mesh);
let wetK = CONFIG.rain ? 1 : 0; // how wet the road looks: eases to the switch
const spray = new SprayView(); // F-24: lorry spray in the rain
scene.add(spray.mesh);

// far ground plane under everything (fields texture, snapped to texture period)
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(9600, 9600),
  new THREE.MeshStandardMaterial({ map: scenery.fieldsTex.clone(), roughness: 1 }),
);
ground.material.map.repeat.set(9600 / 400, 9600 / 400);
ground.material.map.needsUpdate = true;
ground.rotation.x = -Math.PI / 2;
ground.position.y = -1.7;
ground.receiveShadow = false;
scene.add(ground);
/** The far ground plane takes the promised world's greener fields (F-48). */
function tintGround(w) {
  ground.material.color.set(w === 'promised' ? 0xc0d8a4 : 0xc6ccb0);
}
tintGround(CONFIG.world);
// F-48 far skies, build C: the promised far land has hills in its place
const hills = CONFIG.tunnels ? new Hills(CONFIG.seed) : null;
const hillsView = hills && new HillsView({ scene, hills, map: scenery.fieldsTex, grass: scenery.M.land.map, renderer });
let farWoods = null, farPlaces = null; // F-48, the high land
const woodsAt = { x: 0, z: 0 };
let treesOn = -1, treesT = 0; // the hills' version the trees stand on

// ---------------------------------------------------------------- player
const player = new Player(road);
const rngP = mulberry32(99);
const playerVis = createVehicleVisual('estate', rngP, { color: 0x23344d });
// F-48: the same car as it is in the far land, on the same springs, lamps and wheels. Both are there
// from the start, so the change at the end of a tunnel costs nothing (`wearWorld`).
const nowParts = [...playerVis.front.children], nowEm = playerVis.emFront;
const farVis = (() => {
  const made = makeSoloCar('far:estate', false, 'std', { color: 0x23344d, lamps: playerVis.mats, roll: playerVis.wheels.roll, lean: playerVis.wheels.lean });
  playerVis.front.add(made.group);
  return { front: made.group, frontMat: made.material, emFront: carEmitters('far:estate', false, 'std') };
})();
setLayerRecursive(playerVis.root, LAYER_SELF);
scene.add(playerVis.root);

// headlights (real lights)
// decay 1 keeps the road near the bumper from blowing out while still reaching ~60 m
const headLows = [];
let headDim = 1; // see the cut-off note in the frame loop
for (const sx of [1, -1]) {
  const l = new THREE.SpotLight(0xfff4e6, 0, 200, 0.5, 0.8, 1.0);
  l.position.set(sx * 0.7, 0.68, 2.3);
  l.target.position.set(sx * 4.5, 0.05, 40);
  playerVis.front.add(l, l.target);
  headLows.push(l);
}
const headHigh = new THREE.SpotLight(0xf6f8ff, 0, 450, 0.3, 0.6, 1.0);
headHigh.position.set(0, 0.75, 2.3);
headHigh.target.position.set(0, 0.8, 100);
playerVis.front.add(headHigh, headHigh.target);

// Street lamps on lit stretches: two real lights that hop from lamp to lamp
// with you, so sodium light sweeps over the car (and the cockpit) one lamp at
// a time. Distant lamps are glow sprites only.
const SODIUM = [1, 0.6, 0.22];
const COOL = [0.72, 0.84, 1]; // F-48: the promised world's lamps are cool white
const streetLights = [0, 1, 2].map(() => {
  const l = new THREE.SpotLight(0xff9a3c, 0, 48, 1.1, 0.7, 1.3);
  scene.add(l, l.target);
  return l;
});
function streetLampColor(w) {
  const light = w === 'promised' ? 0xd8e6ff : 0xff9a3c;
  for (const l of streetLights) l.color.set(light);
}
streetLampColor(CONFIG.world);
function updateStreetLamps(night, dusk) {
  const on = night || dusk;
  const s = motorwayS(sim);
  const base = Math.floor(s / LAMP_EVERY) * LAMP_EVERY;
  // the three lamps around you, our side of the median. Each fades in as you
  // approach and out behind you, so there's no jump when one becomes "real".
  for (let i = 0; i < 3; i++) {
    const l = streetLights[i];
    const sl = base + i * LAMP_EVERY;
    const d = sl - s; // -50..100
    const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const w = d >= 0 ? 1 - sm(2 * LAMP_EVERY * 0.4, 2 * LAMP_EVERY, d) : 1 - sm(LAMP_EVERY * 0.2, LAMP_EVERY, -d);
    if (!on || !scenery.lampAt(sl)) {
      l.intensity = 0;
      continue;
    }
    const p = road.sample(sl);
    l.position.set(p.x + p.nx * 2.9, 11.8, p.z + p.nz * 2.9);
    const c = innerEdge() + nLanes() * CONFIG.laneWidth * 0.45;
    l.target.position.set(p.x + p.nx * c, 0, p.z + p.nz * c);
    l.target.updateMatrixWorld();
    l.intensity = (night ? 260 : 100) * w;
  }
  if (!on) return;
  // glowing lamp heads, both carriageways, receding into the distance
  const k = night ? 1 : 0.4;
  const lampCol = scenery.look === 'promised' ? COOL : SODIUM;
  for (let sl = base - 4 * LAMP_EVERY; sl < s + 1600; sl += LAMP_EVERY) {
    if (!scenery.lampAt(sl)) continue;
    const p = road.sample(sl);
    for (const sg of [1, -1]) {
      glow.add(p.x + p.nx * sg * 2.9, 11.85, p.z + p.nz * sg * 2.9, lampCol[0] * 2.2 * k, lampCol[1] * 2.2 * k, lampCol[2] * 2.2 * k, 0.9);
    }
  }
}

// ---------------------------------------------------------------- cockpit interior
// `cockpit` holds what is the same in both worlds (mirrors, wipers, a cracked screen), `cabin` today's
// interior and `farCabin` the far land's (farCockpit.js).
const cockpit = new THREE.Group(), cabin = new THREE.Group(), farCabin = makeFarCockpit();
playerVis.front.add(cockpit);
cockpit.add(cabin, farCabin.group);
const steeringWheel = new THREE.Group();
let dashCanvas, dashCtx, dashTex;
{
  const dark = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.85 });
  const soft = new THREE.MeshStandardMaterial({ color: 0x232427, roughness: 0.95 });
  const lining = new THREE.MeshStandardMaterial({ color: 0x45464a, roughness: 1 });
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.6, 0.6), soft);
  dash.position.set(0, 0.69, 1.08);
  cabin.add(dash);
  const dashTop = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.04, 0.4), dark);
  dashTop.position.set(0, 0.995, 1.15);
  dashTop.rotation.x = 0.12;
  cabin.add(dashTop);
  const binnacle = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.2), dark);
  binnacle.position.set(0.37, 1.04, 0.86);
  cabin.add(binnacle);
  const header = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.2), dark);
  header.position.set(0, 1.405, 0.5);
  // pillars, doors (box between two points)
  const beam = (a, b, w, d, m) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const len = A.distanceTo(B);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, len, d), m);
    mesh.position.copy(A).add(B).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    cabin.add(mesh);
  };
  for (const sx of [1, -1]) {
    beam([sx * 0.76, 1.0, 1.26], [sx * 0.67, 1.42, 0.42], 0.07, 0.1, dark); // A pillar
    beam([sx * 0.84, 0.95, -0.85], [sx * 0.76, 1.42, -0.8], 0.06, 0.16, soft); // B pillar
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 2.3), soft);
    door.position.set(sx * 0.86, 0.75, 0.1);
    cabin.add(door);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 2.3), dark);
    sill.position.set(sx * 0.84, 0.97, 0.1);
    cabin.add(sill);
  }
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.04, 2.6), dark);
  floor.position.set(0, 0.32, -0.1);
  cabin.add(floor);
  cabin.add(header);
  // (to the tailgate's header and no further: the cockpit layer shows in the
  // chase view too, and a longer liner stuck out behind the roof)
  const liner = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.02, 2.62), lining);
  liner.position.set(0, 1.42, -0.69);
  cabin.add(liner);

  // The back half of the estate, for looking over your shoulder or straight
  // back (B): the seats, the rear doors, the C and D pillars, the boot and the
  // tailgate's frame. The body shell is hidden from inside (LAYER_SELF), so
  // without these the car simply ended behind your seat.
  const fabric = new THREE.MeshStandardMaterial({ color: 0x2b2c30, roughness: 1 });
  const box = (w, h, d, x, y, z, m, rx = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx;
    cabin.add(mesh);
    return mesh;
  };
  // front seats: the passenger's in full; yours without its headrest (your
  // head is in it), so looking back you see over your own shoulder
  for (const sx of [1, -1]) {
    const mine = sx > 0;
    box(0.5, 0.12, 0.52, sx * 0.37, 0.5, -0.2, fabric); // cushion
    box(0.5, mine ? 0.5 : 0.62, 0.12, sx * 0.37, mine ? 0.8 : 0.86, -0.52, fabric, -0.2); // backrest
    box(0.06, mine ? 0.4 : 0.5, 0.1, sx * 0.62, mine ? 0.78 : 0.83, -0.5, fabric, -0.2); // side bolster
    box(0.06, mine ? 0.4 : 0.5, 0.1, sx * 0.12, mine ? 0.78 : 0.83, -0.5, fabric, -0.2);
    if (!mine) {
      box(0.26, 0.17, 0.1, sx * 0.37, 1.27, -0.62, fabric, -0.1); // headrest
      for (const k of [-1, 1]) box(0.012, 0.08, 0.012, sx * 0.37 + k * 0.07, 1.16, -0.6, dark);
    }
  }
  box(0.2, 0.18, 0.5, 0, 0.45, -0.05, dark); // centre console
  // rear bench, three headrests (the middle one low)
  box(1.34, 0.14, 0.5, 0, 0.52, -1.38, fabric);
  box(1.34, 0.58, 0.13, 0, 0.84, -1.68, fabric, -0.22);
  for (const [hx, hy] of [[0.45, 1.2], [0, 1.15], [-0.45, 1.2]]) box(0.24, 0.14, 0.09, hx, hy, -1.78, fabric, -0.12);
  // boot: load floor, the side trims and the luggage cover's rail
  box(1.3, 0.04, 0.55, 0, 0.62, -2.05, dark);
  for (const sx of [1, -1]) box(0.16, 0.38, 0.55, sx * 0.72, 0.82, -2.05, soft);
  box(1.4, 0.02, 0.5, 0, 0.99, -2.03, dark); // luggage cover
  // rear doors and the panels behind them, and the sill under the windows
  for (const sx of [1, -1]) {
    box(0.1, 0.42, 1.0, sx * 0.86, 0.75, -1.45, soft);
    box(0.14, 0.05, 1.45, sx * 0.84, 0.97, -1.68, dark);
    box(0.1, 0.42, 0.45, sx * 0.84, 0.75, -2.18, soft); // quarter panel
    beam([sx * 0.84, 0.96, -1.95], [sx * 0.74, 1.42, -1.9], 0.05, 0.09, soft); // C pillar
    beam([sx * 0.82, 0.96, -2.3], [sx * 0.72, 1.42, -2.08], 0.07, 0.16, dark); // D pillar
  }
  // tailgate frame around the rear window: sill, header, the panel below
  box(1.46, 0.06, 0.12, 0, 0.98, -2.33, dark);
  box(1.4, 0.07, 0.1, 0, 1.4, -2.04, dark);
  box(1.5, 0.4, 0.06, 0, 0.78, -2.36, soft);
  box(0.36, 0.05, 0.03, 0, 1.36, -2.13, dark); // the third brake light's housing
  // instrument panel (canvas)
  dashCanvas = document.createElement('canvas');
  dashCanvas.width = 512;
  dashCanvas.height = 160;
  dashCtx = dashCanvas.getContext('2d');
  dashTex = new THREE.CanvasTexture(dashCanvas);
  dashTex.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.13),
    new THREE.MeshStandardMaterial({ map: dashTex, emissive: 0xffffff, emissiveMap: dashTex, emissiveIntensity: 0.9, roughness: 0.4 }),
  );
  panel.position.set(0.37, 0.955, 0.765);
  panel.rotation.set(0.3, Math.PI, 0);
  cabin.add(panel);
  // steering wheel
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.022, 10, 36), dark);
  steeringWheel.add(rim);
  for (const a of [Math.PI / 2 + 0.05, -Math.PI / 6, Math.PI + Math.PI / 6]) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.03, 0.015), dark);
    spoke.position.set(Math.cos(a) * 0.09, Math.sin(a) * 0.09 - 0.01, 0);
    spoke.rotation.z = a;
    steeringWheel.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 16), dark);
  hub.rotation.x = Math.PI / 2;
  steeringWheel.add(hub);
  const col = new THREE.Group();
  col.position.set(0.37, 0.78, 0.5);
  col.rotation.set(0.45, Math.PI, 0);
  col.add(steeringWheel);
  cabin.add(col);
}
// F-24: wipers and the drops on the glass, only in the rain
const wipers = createWipers();
cockpit.add(wipers.group);
setLayerRecursive(cockpit, LAYER_COCKPIT);

const crashView = new CrashView({ scene, scenery, playerVis, farVis, cockpit, layers: { self: LAYER_SELF, cockpit: LAYER_COCKPIT } }); // F-70

// ---------------------------------------------------------------- mirrors
const mres = CONFIG.mirrorRes;
function makeMirror(w, h, fov, pos, yaw, pitch, layers) {
  const rt = new THREE.WebGLRenderTarget(Math.round(w * mres), Math.round(h * mres), { type: THREE.HalfFloatType, samples: 2 });
  const cam = new THREE.PerspectiveCamera(fov, w / h, 0.3, 650);
  cam.position.copy(pos);
  cam.rotation.set(pitch, yaw, 0, 'YXZ');
  cam.layers.set(LAYER_WORLD);
  // only the near cars: the mirror set of every vehicle batch (F-54)
  cam.layers.enable(LAYER_TRAFFIC_MIRROR);
  for (const l of layers) cam.layers.enable(l);
  playerVis.front.add(cam);
  return { rt, cam };
}
const mirrors = {
  rear: makeMirror(512, 150, 15, new THREE.Vector3(0, 1.36, 0.3), 0, -0.035, []),
  left: makeMirror(256, 176, 21, new THREE.Vector3(1.02, 1.03, 1.12), -0.24, -0.04, [LAYER_SELF]),
  right: makeMirror(256, 176, 27, new THREE.Vector3(-1.02, 1.03, 1.12), 0.29, -0.04, [LAYER_SELF]),
};
const cockpitGlass = {};
function flippedPlane(w, h) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
  return g;
}
{
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x151617, roughness: 0.7 });
  // interior mirror
  const rm = new THREE.Mesh(flippedPlane(0.25, 0.073), new THREE.MeshBasicMaterial({ map: mirrors.rear.rt.texture, fog: false }));
  rm.position.set(0, 1.33, 0.6);
  rm.rotation.set(0.04, Math.PI - 0.2, 0);
  const rmFrame = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.085, 0.03), frameMat);
  rmFrame.position.set(0, 1.33, 0.618);
  rmFrame.rotation.copy(rm.rotation);
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.07, 0.02), frameMat);
  stem.position.set(0, 1.38, 0.63);
  cockpit.add(rm, rmFrame, stem);
  // side mirrors
  const lm = new THREE.Mesh(flippedPlane(0.17, 0.095), new THREE.MeshBasicMaterial({ map: mirrors.left.rt.texture, fog: false }));
  lm.position.set(0.99, 1.01, 1.088);
  lm.rotation.set(0, Math.PI + 0.12, 0);
  const rmm = new THREE.Mesh(flippedPlane(0.17, 0.095), new THREE.MeshBasicMaterial({ map: mirrors.right.rt.texture, fog: false }));
  rmm.position.set(-0.99, 1.01, 1.088);
  rmm.rotation.set(0, Math.PI - 0.12, 0);
  cockpit.add(lm, rmm);
  cockpitGlass.rear = rm;
  cockpitGlass.left = lm;
  cockpitGlass.right = rmm;
  setLayerRecursive(cockpit, LAYER_COCKPIT);
}

// HUD mirrors for bonnet / chase views
const hudScene = new THREE.Scene();
const hudCam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
const hudMirrors = {};
{
  for (const k of ['rear', 'left', 'right']) {
    const frame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x0c0d0e, toneMapped: false }));
    const glass = new THREE.Mesh(flippedPlane(1, 1), new THREE.MeshBasicMaterial({ map: mirrors[k].rt.texture }));
    glass.position.z = 0.1;
    hudScene.add(frame, glass);
    hudMirrors[k] = { frame, glass };
  }
}
function layoutHud(w, h) {
  hudCam.right = w;
  hudCam.top = h;
  hudCam.updateProjectionMatrix();
  const rw = Math.min(560, w * 0.34), rh = rw * (150 / 512);
  const place = (m, cx, cy, ww, hh) => {
    m.glass.position.set(cx, cy, 0.1);
    m.glass.scale.set(ww, hh, 1);
    m.frame.position.set(cx, cy, 0);
    m.frame.scale.set(ww + 8, hh + 8, 1);
  };
  place(hudMirrors.rear, w / 2, h - rh / 2 - 14, rw, rh);
  const sw = Math.min(260, w * 0.16), sh = sw * (176 / 256);
  place(hudMirrors.left, sw / 2 + 18, h * 0.42, sw, sh);
  place(hudMirrors.right, w - sw / 2 - 18, h * 0.42, sw, sh);
}

// ---------------------------------------------------------------- camera & post
const camera = new THREE.PerspectiveCamera(CONFIG.fov, window.innerWidth / window.innerHeight, 0.08, 6000);
camera.layers.enable(LAYER_SELF);
camera.layers.enable(LAYER_COCKPIT);
// the instanced traffic of the main view (F-54); the mirrors have their own set
camera.layers.enable(LAYER_TRAFFIC);
// ... and the shadow map has to see it too, or no car casts a shadow
env.sun.shadow.camera.layers.enable(LAYER_TRAFFIC);
const composer = new EffectComposer(renderer);
// F-24: the streaks show on asphalt only, by stencil (streaks.js)
composer.renderTarget1.stencilBuffer = composer.renderTarget2.stencilBuffer = true;
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.3, 0, 0.88);
// Round bloom: three's blur uses sigma = kernel radius, cut off at one sigma,
// which is nearly a box filter, so a bright lamp blooms into a square.
// Use a proper Gaussian that has faded out by the kernel edge.
for (const m of bloom.separableBlurMaterials) {
  const c = m.uniforms.gaussianCoefficients.value;
  const sigma = c.length / 2.4;
  for (let i = 0; i < c.length; i++) c[i] = Math.exp((-0.5 * i * i) / (sigma * sigma));
}
bloom.compositeMaterial.uniforms.bloomFactors.value = [1.0, 0.8, 0.6, 0.4, 0.25];
composer.addPass(bloom);
composer.addPass(new OutputPass());

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  layoutHud(w, h);
}
window.addEventListener('resize', onResize);
onResize();

// ---------------------------------------------------------------- traffic
const view = new TrafficView(scene, road, glow, beams);
let traffic, oncoming;
let msi = null; // matrix signs for our carriageway
let sim = null; // the render-free bundle the browser and a bot run share
const closureView = new ClosureView(scene, road);
function makeTraffic() {
  const lim = speedLimitKmh();
  traffic = new Traffic({
    dir: 1,
    density: CONFIG.trafficDensity,
    ahead: CONFIG.rangeAhead,
    behind: CONFIG.rangeBehind,
    seed: CONFIG.seed + 1,
    limitKmh: lim,
    onAdd: (v) => view.add(v),
    onRemove: (v) => view.remove(v),
  });
  oncoming = new Traffic({
    dir: -1,
    density: CONFIG.oncomingDensity,
    ahead: 2100,
    behind: 350,
    seed: CONFIG.seed + 2,
    limitKmh: lim,
    spawnBehind: false,
    onAdd: (v) => view.add(v),
    onRemove: (v) => view.remove(v),
  });
  msi = traffic.msi = new MSI(traffic);
  traffic.places = true; // F-48 slice 3: the far land's own limit, on the start road
  oncoming.places = true;
  player.update(0.001, { steer: 0, throttle: 0, brake: 0, analog: false }, { vehicles: [], lanes: [] });
  if (SCENARIO) startScenario();
  else traffic.initialFill(player.s, player.proxy);
  // A replay must not spend vehicle ids on the other carriageway before our own
  // fill: the ids are one global counter, and the journal records them. The
  // oncoming traffic is visuals only, so it is filled after the replay instead.
  if (!REPLAY) oncoming.initialFill(player.s, null);
  // F-24: the drivers' wet habits (no rng draws, so the fill above is the dry one)
  traffic.setWet(CONFIG.rain);
  oncoming.setWet(CONFIG.rain);
}
if (RAIL_START) {
  let st = rails.next(1500);
  if (PARAMS.get('rail') === 'freight') for (let x = st; x; x = rails.next(x.s0)) if (plannedKind(x, 0, true) === 'freight') { st = x; break; }
  player.s = Math.max(0, st.s0 - 1500);
  player.placeInLane(player.lane, 100);
}
if (TUNNEL_START != null) {
  player.s = TUNNEL_START;
  player.placeInLane(1, 100);
}
if (GUIDE_START) {
  player.s = junction(2).exitStart - 700;
  player.placeInLane(1, 100);
}
function startScenario() {
  if (sim) clearCrash();
  if (SCENARIO.player.s != null) player.s = SCENARIO.player.s; // start at the junction's own place
  player.placeInLane(SCENARIO.player.lane, SCENARIO.player.kmh);
  applyScenario(traffic, SCENARIO, player.s);
  player.update(0.001, { steer: 0, throttle: 0, brake: 0, analog: false }, traffic);
}
makeTraffic();
/** F-70: nothing happened: the car whole, the road clean, your keys back. */
function clearCrash() {
  sim.watch.list.length = 0;
  crashView.reset();
  if (!sim.crash) return;
  if (sim.crash.ended) {
    player.hazard = false;
    radio.setMuted(audio.muted);
  }
  sim.crash.clear();
  sim.crash = null;
  player.engineOff = false;
  player.wallSlack = 0;
}

// ---------------------------------------------------------------- state
const input = new Input(renderer.domElement);
const audio = new AudioEngine();
const radio = new Radio((t, k) => hud.toast(t, k));
const hud = new Hud();
const stats = new Stats();
// Proefrit (F-37): every drive is recorded; F8 drops a mark and the pause menu
// takes the notes. Ending a drive asks three optional questions and POSTs the
// journal to the dev server (playtests/human/).
const journal = new Journal();
// From here on the frame goes through session.js: the same sim the bot drives.
sim = bindSim({ road, player, traffic, msi, rng: SIM_RNG, journal, scenario: SCENARIO, oncoming, seed: CONFIG.seed });
if (GUIDE_START) {
  placeAtGate(sim);
  traffic = sim.traffic;
}
rails.way = () => (sim.net ? sim.net.way.salt : 0); // (F-31: an N-road can bring you to another motorway)
let debriefOpen = false;
// F-31: the N-roads, drawn beside the motorway's own chunks
const nroads = CONFIG.nroads ? new NroadScenery(scene, scenery) : null;
const guidewayView = CONFIG.nroads && CONFIG.tunnels ? new GuidewayView(scene, scenery) : null; // F-89 C
let clearOf = null; // the net scenery.keepClear is for
/** The motorway's land keeps off the N-roads: before any of it is built. */
function clearNroads() {
  const net = sim && sim.net;
  if (net && net !== clearOf) scenery.keepClear = NroadScenery.keepClear((clearOf = net));
}
/** F-48, the high land: its map while you are in it, else null. */
const highMap = () => (hillsView && sim && sim.net && inFar() && lookWorld() === 'promised' ? sim.net.highLand() : null);
/** The far land's hills, worked out in the tunnel on your way there. */
function updateHills(dt) {
  if (!hills || !sim || !tunnelView) return;
  const on = inFar() && lookWorld() === 'promised', s = motorwayS(sim);
  const coming = !on && otherWorld(CONFIG.world) === 'promised' && !(sim.net && sim.net.away) && tunnelAt(s);
  if (on || coming) hills.update(sim, worldShift, dt, { unseen: !on });
  hillsView.update(on, dt, worldShift, player);
  // the high land: its woods, its far roads and its houses (made in the tunnel too, or as you are put down)
  const map = CONFIG.highLand && (on || coming) && sim.net ? sim.net.highLand() : null;
  if (map && !farWoods) {
    farWoods = new FarWoods(scene, scenery.trees);
    farPlaces = new FarPlaces(scene);
  }
  if (farWoods) {
    const put = !!map && (farWoods.map !== map || Math.hypot(player.x - woodsAt.x, player.z - woodsAt.z) > 250);
    woodsAt.x = player.x;
    woodsAt.z = player.z;
    farWoods.update(map, player, worldShift, put && on);
    farPlaces.update(map, player, worldShift, scenery.night);
    farWoods.group.visible = farPlaces.group.visible = !!map && on;
  }
  ground.visible = !on;
  const { trees } = scenery;
  if (on !== !!trees.lift) {
    trees.lift = on ? (x, z) => hills.at(x, z) : null;
    trees.dirty = true;
  } else if (on && (treesT -= dt) <= 0 && treesOn !== hills.version) {
    treesT = 1;
    treesOn = hills.version;
    trees.relift();
  }
}
function updateScenery(budget, dt = 1 / 60) {
  updateHills(dt);
  const net = sim && sim.net;
  clearNroads();
  if (net && net.asleep) scenery.sleep();
  else scenery.update(sim ? motorwayS(sim) : player.s, budget);
  if (net && nroads) nroads.update(net, player, sim.rings, budget);
  if (net && guidewayView) guidewayView.update(net, player, budget);
}
let calmPick = 0;
const overlay = new Overlay(document.getElementById('overlay'));
const laneMap = new LaneMap();
const castStage = new CastStage(scene, road, new TrafficView(scene, road, glow, beams, { solo: true }), player);
const castViewer = new CastViewer(castStage);
castViewer.onOpen = () => {
  hud.toggle(hud.menuEl, false);
  renderer.shadowMap.needsUpdate = CONFIG.shadows;
};
castViewer.onClose = () => {
  if (!started) document.getElementById('start').classList.remove('hidden');
  else if (paused) hud.toggle(hud.menuEl, true);
};
laneMap.setMode(CONFIG.laneMap);
// The dev overlay is a tuning view: only in dev mode, never on the hosted build.
const overlayModes = DEV ? OVERLAY_MODES : OVERLAY_MODES.filter((m) => m !== 'dev');
overlay.setMode(overlayModes.includes(CONFIG.overlay) ? CONFIG.overlay : 'off');
const VIEWS = ['cockpit', 'bonnet', 'chase'];
const VIEW_NAMES = { cockpit: 'Cockpit', bonnet: 'Bonnet', chase: 'Chase' };
let viewIdx = 0;
let paused = true;
let started = false;
let lookYaw = 0, lookPitch = 0;
const gaze = new Gaze(); // F-89 E.6
let shake = 0; // a knock shakes the view, 0..1
let hornOn = false;
// Shoulder check (F-13): tap Z / X for a quick glance over the shoulder at the
// blind spot, hold to keep looking.
const glance = { left: 0, right: 0 };
const SHOULDER_L = 2.35, SHOULDER_R = -2.2; // rad, about 135° / 125°
let chaseYaw = player.yaw;
let time = 0;
let lastBlink = false;
let lastRoll = 0;
let rideBeep = ''; // F-89 C.8: the last ride bar state, for the beeps
let rideHeld = false, rideOverride = null; // tools: show one state of the ride bar (C1)
const worldShift = { x: 0, z: 0 }; // F-89 C.9: the sum of every shift the view has taken, for world-laid patterns
let mode = null;

// N walks these in order; 'grey' (F-64) is the dry overcast day, which is the
// light most Dutch motorway driving actually happens in.
const TIME_TOAST = {
  day: 'Day · limit 100',
  grey: 'Grey · limit 100',
  dusk: 'Dusk · limit 130',
  night: 'Night · limit 130',
};

// F-48: the other world has the same hours and weather as this one, and they come with you through
// the tunnel (F-48 far skies, build A). `inFar` is which land; `lookWorld` is the world the view draws,
// the one on the other side of the tunnel, and `lookRain` is your own rain on both sides.
const inFar = () => !!(tunnelView && tunnelView.far);
const lookWorld = () => (inFar() ? otherWorld(CONFIG.world) : CONFIG.world);
const lookRain = () => CONFIG.rain;
let homeMode = null;

/** F-48: your own car and its seat, and the bodies of the others, as the land you are in has them. */
function wearWorld() {
  const far = lookWorld() === 'promised';
  view.world = CONFIG.world;
  for (const o of nowParts) o.visible = !far;
  farVis.front.visible = far;
  playerVis.emFront = far ? farVis.emFront : nowEm;
  cabin.visible = !far;
  farCabin.group.visible = far;
  crashView.wear(far);
  dashT = 0; // (its figures are drawn this very frame)
}

function applyTime(home = homeMode) {
  homeMode = home;
  const m = (mode = home);
  sim.hour = null; // (the sim reads CONFIG.timeOfDay, as it always did at home)
  env.setMode(m, lookWorld(), lookRain());
  // (F-48: the light past the next opening is made ready now, not in the frame you come out)
  if (CONFIG.tunnels) env.envFor(m, otherWorld(lookWorld()), !!CONFIG.rain);
  scenery.setNight(m);
  applyTimeSim(sim, m);
  // the other carriageway: visuals only here, it never touches your lane
  oncoming.night = m === 'night';
  oncoming.densityScale = m === 'night' ? CONFIG.nightTraffic : m === 'dusk' ? 0.8 : 1;
  oncoming.setLimit(oncoming.edge ? classLimit(oncoming.edge, m) : speedLimitKmh());
  bloom.strength = CONFIG.bloom ? env.bloomStrength : 0;
  bloom.enabled = CONFIG.bloom;
  // (F-70: other lights are other shaders; a crash's are made now, not at the hit)
  if (crashView.kept) compileFor(crashView.kept, scene);
  glow.mat.uniforms.uFade.value = m === 'night' ? 1 / 2600 : 1 / 900;
  spray.setMode(m);
}
let dashT = 0; // until the dash is drawn again
let tunnelView = null; // (made below, once there is a world to look at)
let hillLight = null; // F-48: the light in the hill on the far land's N-road
let airliner = null, airHeard = null; // F-48 slice 4
applyTime(CONFIG.timeOfDay);

/** F-24: rain on or off: the drivers (both carriageways), the sky, the spray, the wipers. */
function applyWeather(v) {
  CONFIG.rain = !!v;
  const wet = lookRain();
  applyWeatherSim(sim, wet);
  oncoming.setWet(wet);
  spray.mesh.visible = wet;
  applyTime();
}

/** F-48: out of a tunnel in the other land: its world, its hour and its weather, in this one frame. */
function applyLook() {
  scenery.look = lookWorld();
  applyWeather(CONFIG.rain);
  wetK = lookRain() ? 1 : 0;
  hud.setWorld(CONFIG.world);
  tintGround(lookWorld());
  streetLampColor(lookWorld());
  wearWorld();
}
applyWeather(CONFIG.rain);
hud.setView(VIEW_NAMES[VIEWS[viewIdx]]);

// ---------------------------------------------------------------- the world (F-48)
// `now` is the A12 as it is, `promised` the same road as 1990 drew the future.
// Only the view changes: the sim never learns which world it is in.
const flitsEl = document.getElementById('flits');
let swapping = false;

function applyWorld(w) {
  CONFIG.world = w;
  saveSetting('world', w);
  // the nearby chunks are rebuilt now (the flits covers the hitch), the rest stream in
  scenery.setWorld(w, motorwayS(sim), lookWorld());
  applyTime();
  hud.setWorld(w);
  tintGround(lookWorld());
  streetLampColor(lookWorld());
  wearWorld();
}

/** The flits: a short white flash, so the swap and the rebuild happen out of sight. */
function swapWorld(w) {
  if (w === CONFIG.world || swapping) return;
  if (!(sim.net && sim.net.away) && tunnelAt(player.s)) return; // F-48: a tube is in neither world
  const done = () => {
    applyWorld(w);
    hud.toast(lookWorld() === 'promised' ? 'De beloofde wereld' : 'De wereld zoals hij werd');
  };
  if (paused) {
    done();
    return;
  }
  swapping = true;
  flitsEl.style.transition = 'opacity 0.08s linear';
  flitsEl.style.opacity = '1';
  setTimeout(() => {
    done();
    setTimeout(() => {
      flitsEl.style.transition = 'opacity 0.18s linear';
      flitsEl.style.opacity = '0';
      swapping = false;
    }, 90);
  }, 80);
}

wearWorld();
// prebuild nearby scenery (F-89: on an N-road the motorway's place is the junction you left by)
clearNroads();
scenery.update(sim && sim.net && sim.net.away ? motorwayS(sim) : player.s, 999);
if (CONFIG.tunnels) {
  tunnelView = new TunnelView({
    scene, renderer, road, scenery, env, bloom, cockpit, own: [playerVis.root],
    vehicles: () => [...(view.inst ? view.inst.mainMeshes() : []), ...crashView.solids()],
  });
  scenery.convoys.shows = view.shows = crashView.shows = tunnelView.shows;
  if (tunnelView.place(sim && sim.net && sim.net.away ? motorwayS(sim) : player.s)) applyLook();
  if (sim && sim.net && sim.net.highLand()) hillsView.goHigh(hills.openHigh()); // (now, so its shaders are made behind the start screen)
  if (nroads) hillLight = new HillLight({ scene, renderer, env, cabins: [cabin, farCabin.group] });
  airliner = new AirlinerView({ scene, road, always: TUNNEL_START != null, keep: !REPLAY });
}

hud.buildMenu((key, v) => {
  if (key === 'timeOfDay') {
    applyTime(v);
  } else if (key === 'rain') {
    applyWeather(v);
  }
  else if (key === 'world') swapWorld(v);
  else if (key === 'trafficDensity') traffic.density = v;
  else if (key === 'oncomingDensity') oncoming.density = v;
  else if (key === 'volume') audio.setVolume(v);
  else if (key === 'radioVolume') radio.setVolume(v);
  else if (key === 'radioFolder') radio.setFiles(v);
  else if (key === 'radioUrl') {
    // A URL typed while tuned re-tunes; one that cannot play stops the radio.
    if (radio.source === 'url' && !radio.tune(radio.streamUrl() ? 'url' : 'off')) radio.tune('off');
  }
  else if (key === 'fov') {
    camera.fov = v;
    camera.updateProjectionMatrix();
  } else if (key === 'bloom') applyTime();
  else if (key === 'speeders' || key === 'middleLaneHoggers' || key === 'truckOvertakeEagerness' || key === 'politeness' || key === 'anticipation' || key === 'speedSpreadKmh')
    hud.toast('Applies to newly spawned traffic');
});

// ---------------------------------------------------------------- start / pause
// Dev-only UI ships hidden in index.html: `body.dev` (CSS .devonly) and removing
// the `hidden` class here turn it on. See src/dev.js.
document.body.classList.toggle('dev', DEV);
if (DEV) for (const el of document.querySelectorAll('#menu h3.sub, #marks, #btnend')) el.classList.remove('hidden');
const startEl = document.getElementById('start');
function setPaused(p) {
  paused = p;
  if (p && hornOn) {
    hornOn = false;
    audio.horn(false);
  }
  document.getElementById('menu').classList.toggle('hidden', !p || !started || castViewer.isOpen || debriefOpen);
  if (p) renderMarks();
  if (!p && started && journal.done && !journal.active) startJournal();
}
// No picture is drawn before its shaders are made (`getReady`): drawing makes the browser wait for all of
// them at once, and the page stood still for up to 10 s under "Click to drive". A click before that is kept.
let ready = !!REPLAY; // (a replay shows no start screen)
let startAsked = false;
const goText = document.getElementById('gotext'), btnCast = document.getElementById('btncast');
function setReady() {
  ready = true;
  last = performance.now();
  goText.textContent = 'Click to drive ▸';
  goText.parentElement.classList.remove('loading');
  btnCast.disabled = false;
  if (startAsked) startDrive();
}
startEl.addEventListener('click', () => {
  if (ready) return startDrive();
  startAsked = true;
  goText.textContent = 'Getting the road ready… you drive off as soon as it is';
});
function startDrive() {
  startEl.classList.add('hidden');
  started = true;
  audio.init();
  audio.resume();
  setPaused(false);
  if (SCENARIO) {
    startScenario();
    hud.toast(`Scenario: ${SCENARIO.title} · Backspace restarts`);
  } else if (SCENARIO_NAME) hud.toast(`Unknown scenario "${SCENARIO_NAME}"`, 'bad');
  startJournal();
}
document.getElementById('btnresume').onclick = () => setPaused(false);
if (CONFIG.tunnels) {
  // (a note for the reload; F-48 far skies: "Start in the far land" is the same kind of button)
  for (const [id, key, note] of [['btntunnel', 'flow.tunnel', '1'], ['btnfar', 'flow.tunnel', 'far'], ['btnguide', 'flow.guide', '1']]) {
    const b = document.getElementById(id);
    b.classList.remove('hidden');
    b.onclick = () => {
      try {
        sessionStorage.setItem(key, note);
      } catch {
        /* then it is a plain restart */
      }
      location.reload();
    };
  }
}
document.getElementById('btnend').onclick = () => openDebrief();
document.getElementById('btnsavejournal').onclick = () => saveDrive(false);
document.getElementById('btnskipjournal').onclick = () => saveDrive(true);
for (const b of document.querySelectorAll('#calmbtns button')) {
  b.onclick = () => pickCalm(Number(b.dataset.calm));
}

// ---------------------------------------------------------------- Proefrit (F-37)
function startJournal() {
  if (!started || journal.active) return;
  journal.start({
    kind: 'human',
    driver: 'human',
    profile: null,
    seed: CONFIG.seed,
    scenario: SCENARIO_NAME || null,
    timeOfDay: homeMode,
    limitKmh: traffic.limitKmh,
    playerLen: player.len,
    player,
  });
  if (DEV) hud.toast('Drive journal recording · F8 marks a moment');
}

/** The pause menu lists your marks so each can get its one-line note. */
function renderMarks() {
  const box = document.getElementById('marks');
  if (!box) return;
  box.innerHTML = '';
  const marks = journal.marks;
  if (!marks.length) {
    const p = document.createElement('p');
    p.className = 'note';
    p.textContent = journal.active
      ? 'No marks yet. F8 during a drive drops one.'
      : 'Not recording a drive right now. F8 during a drive drops a mark.';
    box.appendChild(p);
    return;
  }
  marks.forEach((m, i) => {
    const row = document.createElement('label');
    row.className = 'markrow';
    const at = document.createElement('span');
    at.textContent = `${clockText(m.t)} · ${(m.s / 1000).toFixed(1)} km`;
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.placeholder = 'what happened?';
    inp.value = m.note || '';
    inp.onchange = () => journal.setMarkNote(i, inp.value);
    row.append(at, inp);
    box.appendChild(row);
  });
}

function pickCalm(n) {
  calmPick = n;
  for (const b of document.querySelectorAll('#calmbtns button')) b.classList.toggle('on', Number(b.dataset.calm) === n);
}

function openDebrief() {
  if (!started || !DEV) return;
  if (!journal.active) {
    hud.toast('No drive to save');
    return;
  }
  debriefOpen = true;
  calmPick = 0;
  document.getElementById('qwrong').value = '';
  document.getElementById('qbest').value = '';
  for (const b of document.querySelectorAll('#calmbtns button')) b.classList.remove('on');
  document.getElementById('debrief').classList.remove('hidden');
  setPaused(true);
}

function closeDebrief() {
  debriefOpen = false;
  document.getElementById('debrief').classList.add('hidden');
}

async function saveDrive(skip) {
  if (!journal.active) {
    closeDebrief();
    setPaused(true);
    return;
  }
  const answers = skip
    ? { skipped: true }
    : {
        skipped: false,
        calm: calmPick || null,
        wrong: document.getElementById('qwrong').value.trim().slice(0, 400) || null,
        best: document.getElementById('qbest').value.trim().slice(0, 400) || null,
      };
  const data = journal.finish({ answers, reason: skip ? 'skipped' : 'debrief' });
  closeDebrief();
  setPaused(true);
  if (!data) return;
  const path = await sendJournal(data);
  hud.toast(path ? `Journal saved: ${path}` : 'Journal downloaded', path ? 'info' : 'warn', 4200);
  if (path) console.log(`[proefrit] wrote ${path}`);
}

// F-70: after a heavy crash the drive is over. When you have sat there for a while (or press a key), a
// quiet button; it says nothing about what happened.
const newDriveEl = document.getElementById('newdrive');
const isOver = () => !!(sim.crash && sim.crash.ended);
let newDriveAsked = false;
function offerNewDrive() {
  const c = sim.crash, since = isOver() && c.restAt != null ? c.t - c.restAt : 0;
  newDriveEl.classList.toggle('on', since > 20 || (newDriveAsked && since > 3));
  if (!isOver()) newDriveAsked = false;
}
async function newDrive() {
  if (!newDriveEl.classList.contains('on')) return;
  newDriveEl.classList.remove('on');
  newDriveEl.blur();
  const data = journal.active ? journal.finish({ answers: { skipped: true }, reason: 'crash' }) : null;
  if (data && DEV) await sendJournal(data);
  if (!SCENARIO || SCENARIO.splits) {
    location.reload();
    return;
  }
  startScenario();
  startJournal();
}
newDriveEl.onclick = newDrive;

// A closed tab should not lose the drive: send it quietly to the dev endpoint.
window.addEventListener('beforeunload', () => {
  if (!journal.active) return;
  const data = journal.finish({ answers: { skipped: true, unload: true }, reason: 'unload' });
  if (!data) return;
  if (DEV && navigator.sendBeacon) {
    navigator.sendBeacon('/__journal', new Blob([JSON.stringify(data)], { type: 'application/json' }));
  }
});
btnCast.addEventListener('click', (e) => {
  e.stopPropagation();
  startEl.classList.add('hidden');
  castViewer.show();
});
document.getElementById('btncastmenu').onclick = () => castViewer.show();
window.addEventListener('blur', () => { if (hornOn) { hornOn = false; audio.horn(false); } });

// ---------------------------------------------------------------- matrix signs and lane closures
/** Put the current faces on the gantries that exist in the scenery. */
function updateMatrixSigns(time) {
  const flashOn = time % 1 < 0.5;
  for (const [i, e] of scenery.msiSigns) {
    for (let l = 0; l < e.mats.length; l++) {
      const m = e.mats[l];
      if (!m) continue;
      const f = msi.face(i, l);
      const key = f ? `${f.face}|${f.flash && flashOn ? 1 : 0}` : '|0';
      if (m.userData.face === key) continue;
      m.userData.face = key;
      const t = matrixTexture(f ? f.face : '', !!(f && f.flash && flashOn));
      m.map = t;
      m.emissiveMap = t;
      if (!paused && journal.active && Math.abs(gantryS(i) - player.s) < 400) {
        journal.event('msi', { gantry: i, lane: l, face: f ? f.face : '' });
      }
    }
  }
}
/** F-24: what the wet road's streaks need besides the lamps: the lit signs, the cars in between, the lanes. */
function feedStreaks(trafficList, s) {
  for (const [i, e] of scenery.msiSigns) {
    for (let l = 0; l < e.at.length; l++) {
      const p = e.at[l], f = p && msi.face(i, l);
      if (!f || !f.face) continue;
      const dx = p.x - camWorld.x, dz = p.z - camWorld.z;
      if (dx * p.fx + dz * p.fz < 0) continue; // its back
      const red = f.face === 'x';
      streaks.add(p.x, 6.1, p.z, red ? 1 : 0.9, red ? 0.1 : 0.7, red ? 0.05 : 0.6, 1);
    }
  }
  const body = (veh) => {
    const vis = veh.vis;
    if (!vis || !vis.root.visible) return;
    const meta = VARIANTS[veh.variant];
    const { position: p, rotation } = vis.front;
    streaks.block(p.x, p.z, rotation.y, meta.frontLen, meta.width);
    if (!vis.trailer) return;
    // the trailer hangs from its hitch, back to the end of the whole
    const L = vis.hitchZ - (meta.frontLen / 2 - meta.len), yaw = vis.trailer.rotation.y, h = vis.trailer.position;
    streaks.block(h.x - (Math.sin(yaw) * L) / 2, h.z - (Math.cos(yaw) * L) / 2, yaw, L, meta.width);
  };
  for (const tr of trafficList) for (const veh of tr.vehicles) body(veh);
  if (sim.net) sim.net.eachCar(body);
  for (const jt of sim.rings.values()) for (const ring of jt.rings) for (const car of ring.all()) body(car);
  const away = sim.net && sim.net.away;
  streaks.setRoad(away ? null : road.sample(s), innerEdge(), CONFIG.laneWidth, nLanes());
}
/** The limit that applies to you right now: session.playerLimit, kept local for HUD use. */

// ---------------------------------------------------------------- input handling
function handlePresses(pad) {
  const presses = input.takePresses();
  if (castViewer.isOpen) {
    castViewer.handlePresses(presses);
    input.takeWheel();
    return;
  }
  if (debriefOpen) {
    for (const p of presses) {
      if (p.code === 'Escape') saveDrive(true);
      else if (p.code === 'Enter' || p.code === 'NumpadEnter') saveDrive(false);
      else if (/^Digit[1-5]$/.test(p.code)) pickCalm(Number(p.code.slice(5)));
    }
    return;
  }
  for (const p of presses) {
    if (!started) continue;
    const c = p.code;
    // C is cruise while driving; from the pause menu it opens the viewer.
    if (c === 'KeyC' && paused) {
      castViewer.show();
      continue;
    }
    if (c === 'Escape' || c === 'KeyP') {
      setPaused(!paused);
      continue;
    }
    if (paused) continue;
    if (isOver()) {
      // F-70: nothing left to drive with: look round, the camera, the sound
      if (newDriveEl.classList.contains('on') && (c === 'Enter' || c === 'NumpadEnter')) newDrive();
      else if (sim.crash.restAt != null && sim.crash.t - sim.crash.restAt > 3) newDriveAsked = true;
      if (!['KeyZ', 'KeyX', 'KeyV', 'KeyM', 'Backspace'].includes(c)) continue;
    } else if (applyDrivePress(sim, p)) continue;
    switch (c) {
      case 'F8': {
        if (!DEV) break;
        const m = journal.mark();
        if (m) hud.toast(`Mark ${clockText(m.t)} · add a note from the pause menu`);
        else hud.toast('No journal recording', 'warn');
        break;
      }
      case 'KeyZ':
        glance.left = 0.75;
        break;
      case 'KeyX':
        glance.right = 0.75;
        break;
      case 'KeyV':
        viewIdx = (viewIdx + 1) % VIEWS.length;
        hud.setView(VIEW_NAMES[VIEWS[viewIdx]]);
        break;
      case 'KeyN': {
        const order = ['day', 'grey', 'dusk', 'night'];
        const next = order[(order.indexOf(homeMode) + 1) % order.length];
        saveSetting('timeOfDay', next);
        applyTime(next);
        hud.toast(TIME_TOAST[next]);
        break;
      }
      case 'F9':
        swapWorld(CONFIG.world === 'now' ? 'promised' : 'now');
        break;
      case 'KeyT': {
        const steps = [4, 8, 12, 18, 25];
        const i = steps.findIndex((s) => s > traffic.density);
        const v = steps[i === -1 ? 0 : i];
        traffic.density = v;
        saveSetting('trafficDensity', v);
        hud.toast(`Traffic: ${v} per km per lane`);
        break;
      }
      case 'KeyG':
        player.highBeam = !player.highBeam;
        hud.toast(player.highBeam ? 'High beam on' : 'High beam off');
        break;
      case 'KeyL':
        player.lightsOn = !player.lightsOn;
        hud.toast(player.lightsOn ? 'Lights on' : 'Lights off');
        break;
      case 'KeyJ':
        saveSetting('adaptiveCruise', !CONFIG.adaptiveCruise);
        hud.toast(CONFIG.adaptiveCruise ? 'Adaptive cruise (ACC) on' : 'Classic cruise control');
        break;
      case 'KeyK':
        saveSetting('steeringAssist', (CONFIG.steeringAssist + 1) % 3);
        hud.toast(['Steering assist off', 'Steering assist: follows curves', 'Steering assist: curves + straighten'][CONFIG.steeringAssist]);
        break;
      case 'KeyH':
      case 'F1':
        hud.toggle(hud.helpEl);
        break;
      case 'Tab':
        hud.toggle(hud.statsEl);
        hud.showStats(stats);
        break;
      case 'KeyY':
        radio.next();
        break;
      case 'KeyU': {
        const m = (laneMap.mode + 1) % 3;
        laneMap.setMode(m);
        saveSetting('laneMap', m);
        hud.toast(['Lane map off', 'Lane map', 'Lane map + time-space diagram'][m]);
        break;
      }
      case 'Comma':
      case 'Period': {
        if (!laneMap.mode) break;
        const span = laneMap.zoom(c === 'Period' ? -1 : 1);
        saveSetting('laneMapSpan', span);
        hud.toast(`Lane map: ${span} m`);
        break;
      }
      case 'KeyM':
        audio.setMuted(!audio.muted);
        radio.setMuted(audio.muted || isOver());
        hud.toast(audio.muted ? 'Sound off' : 'Sound on');
        break;
      case 'KeyI':
        player.hazard = !player.hazard;
        break;
      case 'Backspace':
        // (F-30: a split, once chosen, can't be un-chosen in place: the scenario starts afresh)
        if (SCENARIO && SCENARIO.splits) location.reload();
        else if (SCENARIO) {
          startScenario();
          hud.toast(`Restarted: ${SCENARIO.title}`);
        }
        break;
      case 'KeyO': {
        const next = overlayModes[(overlayModes.indexOf(overlay.mode) + 1) % overlayModes.length];
        overlay.setMode(next);
        saveSetting('overlay', next);
        hud.toast(OVERLAY_NAMES[next]);
        break;
      }
    }
  }
  const riding = !!(sim.net && sim.net.ride); // F-89 B.3.6: on the track Q/E and 4/5 choose, the cruise keys do nothing
  const w = input.takeWheel();
  if (w && started && !paused && !isOver() && !riding) player.adjustCruise(w);
  if (pad && started && !paused) {
    for (const b of pad.edges) {
      if (isOver() && b !== 3 && b !== 9) {
        if (b === 0 && newDriveEl.classList.contains('on')) newDrive();
        else if (sim.crash.restAt != null && sim.crash.t - sim.crash.restAt > 3) newDriveAsked = true;
        continue;
      }
      if (riding && (b === 4 || b === 5)) sim.net.ride.pick(b === 4 ? -1 : 1);
      else if (riding && (b === 0 || b === 2 || b === 12 || b === 13)) {
        // (nothing: on the track the cruise keys do nothing)
      } else if (b === 4) player.indicator(-1);
      else if (b === 5) player.indicator(1);
      else if (b === 0) player.toggleCruise();
      else if (b === 2) player.resumeCruise();
      else if (b === 12) player.adjustCruise(1);
      else if (b === 13) player.adjustCruise(-1);
      else if (b === 3) {
        viewIdx = (viewIdx + 1) % VIEWS.length;
        hud.setView(VIEW_NAMES[VIEWS[viewIdx]]);
      } else if (b === 9) setPaused(!paused);
    }
  }
}

// ---------------------------------------------------------------- dashboard canvas
function drawDash() {
  if (farCabin.group.visible) {
    const blink = blinkPhase(), p = player, on = (way) => (p.ind === way || p.hazard) && blink;
    farCabin.draw({
      kmh: p.speedKmh, limit: playerLimit(sim), gear: p.reversing ? 'R' : `D${p.gear}`, rpm: Math.min(1, p.rpm / 6500), cc: p.cc, acc: CONFIG.adaptiveCruise,
      gap: p.leader && p.vAlong > 10 / 3.6 && p.leaderGap < 250 ? p.leaderGap / p.vAlong : null, // (as the panel in the corner: hud.js)
      left: on(-1), right: on(1), high: p.highBeam && p.lightsOn, over: isOver(), night: mode !== 'day' && mode !== 'grey',
    });
    return;
  }
  const g = dashCtx;
  g.fillStyle = '#050607';
  g.fillRect(0, 0, 512, 160);
  g.textBaseline = 'middle';
  g.fillStyle = '#e8f1ff';
  g.font = 'bold 84px Arial';
  g.textAlign = 'right';
  g.fillText(String(Math.round(Math.abs(player.speedKmh))), 300, 82);
  g.font = '26px Arial';
  g.fillStyle = '#8aa0b8';
  g.textAlign = 'left';
  g.fillText('km/h', 310, 105);
  g.fillText(player.reversing ? 'R' : `D${player.gear}`, 310, 55);
  const cc = player.cc;
  g.font = 'bold 30px Arial';
  g.fillStyle = cc.on ? '#5bea7a' : cc.has ? '#7f8b96' : '#33393f';
  if (!isOver()) g.fillText(`${CONFIG.adaptiveCruise ? 'ACC' : 'CC'} ${cc.has ? cc.set : '--'}`, 390, 80);
  // indicators
  const blink = blinkPhase();
  g.fillStyle = (player.ind === -1 || player.hazard) && blink ? '#3df06a' : '#14301c';
  g.beginPath();
  g.moveTo(20, 80);
  g.lineTo(60, 50);
  g.lineTo(60, 110);
  g.fill();
  g.fillStyle = (player.ind === 1 || player.hazard) && blink ? '#3df06a' : '#14301c';
  g.beginPath();
  g.moveTo(492, 80);
  g.lineTo(452, 50);
  g.lineTo(452, 110);
  g.fill();
  // rpm bar
  g.fillStyle = '#1b2228';
  g.fillRect(80, 140, 340, 8);
  g.fillStyle = '#4aa3ff';
  if (!isOver()) g.fillRect(80, 140, (340 * Math.min(1, player.rpm / 6500)), 8);
  if (isOver()) {
    // (the lamps that come on when the engine is off)
    g.strokeStyle = g.fillStyle = '#ff5a2a';
    g.lineWidth = 3;
    g.font = '700 26px Arial';
    g.textAlign = 'center';
    g.fillText('!', 40, 134);
    g.beginPath();
    g.arc(40, 133, 17, 0, 7);
    g.stroke();
    g.fillText('−  +', 466, 134);
    g.strokeRect(432, 119, 68, 28);
  } else if (player.highBeam && player.lightsOn) {
    g.fillStyle = '#3a7bff';
    g.fillText('≡D', 80, 30);
  }
  dashTex.needsUpdate = true;
}

function blinkPhase() {
  return (time % 0.72) < 0.38;
}

// ---------------------------------------------------------------- camera update
const _v3 = new THREE.Vector3();
const _fogCol = new THREE.Color();
/** F-48, the high land: what there is to look at from the viewpoint's lay-by you stand in, or null. */
function viewFrom() {
  const E = sim.net && sim.net.at;
  if (!highMap() || !E || !E.bays || Math.abs(player.v) > 0.3) return null;
  const b = E.bays.find((q) => Math.abs(player.s - q.c) < BAY_HALF && player.lat * q.sg > E.C.half);
  if (!b) return null;
  const all = [0, 0.42, -0.42].map((a, i) => ({ id: `view${i}`, x: player.x + 3000 * Math.sin(b.h + a), y: player.y - 60, z: player.z + 3000 * Math.cos(b.h + a) }));
  return gaze.phase ? all : [all[gaze.n % 3]]; // (one after the other)
}
let freeCam = null; // tools: a camera of our own (F-89 C checks, stills from 20 m up)
function updateCamera(dt, pad) {
  camera.far = highMap() ? 14000 : 6000;
  const v = VIEWS[viewIdx];
  if (freeCam) {
    if (camera.parent !== scene) scene.add(camera);
    camera.position.set(freeCam.x, freeCam.y, freeCam.z);
    camera.rotation.set(freeCam.pitch ?? -Math.PI / 2, (freeCam.h ?? 0) + Math.PI, 0, 'YXZ');
    camera.near = 0.1;
    camera.fov = CONFIG.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    return;
  }
  let target = 0;
  glance.left = Math.max(0, glance.left - dt);
  glance.right = Math.max(0, glance.right - dt);
  let rate = 9;
  if (input.is('lookLeft') || glance.left > 0) {
    target = SHOULDER_L;
    rate = 13; // a quick head turn
  } else if (input.is('lookRight') || glance.right > 0) {
    target = SHOULDER_R;
    rate = 13;
  }
  else if (input.is('lookBack')) target = Math.PI * 0.97;
  else if (input.mouseLook.active) target = input.mouseLook.yaw;
  else if (pad && Math.abs(pad.lookX) > 0.15) target = -pad.lookX * 1.4;
  if (pad && pad.held(1)) target = Math.PI * 0.97;
  // F-89 E.6: hands off on the guideway: the gaze wanders, and any key, button or mouse has it back ahead
  let gazing = false;
  if (guidewayView && sim && v === 'cockpit' && CONFIG.rideGaze && !paused) {
    const targets = guidewayView.targets(sim.net);
    if (airliner && airliner.flight && airliner.group.visible) targets.push({ id: 'air', ...airliner.group.position });
    const over = viewFrom(); // (F-48: standing still in a viewpoint's lay-by, over the land)
    gazing = gaze.update(dt, { x: player.x, y: player.y + 1.2, z: player.z, yaw: player.yaw }, input.idle, !!over || gazeFree(sim.net && sim.net.ride), over || targets, over ? 1.9 : undefined);
  } else if (gaze.phase) gaze.stop();
  if (gazing) {
    target = gaze.yaw;
    rate = 60;
  }
  lookYaw += (target - lookYaw) * approach(rate, dt);
  const pt = input.mouseLook.active ? input.mouseLook.pitch : gazing ? gaze.pitch : 0;
  lookPitch += (pt - lookPitch) * approach(9, dt);
  if (!input.mouseLook.active) input.mouseLook.yaw *= 1 - approach(6, dt);

  const fov = v === 'chase' ? CONFIG.fov - 2 : CONFIG.fov;
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  if (v === 'cockpit' || v === 'bonnet') {
    if (camera.parent !== playerVis.front) playerVis.front.add(camera);
    camera.layers.enable(LAYER_SELF);
    // F-67: the new body's windows are painted, not see-through, and its rounded
    // tail no longer hides the cockpit's rear half: outside views leave it out
    camera.layers[v === 'cockpit' ? 'enable' : 'disable'](LAYER_COCKPIT);
    if (v === 'cockpit') {
      camera.layers.disable(LAYER_SELF); // the body shell would block the view from inside
      // slight head motion with acceleration
      const lean = sim.crash && sim.crash.me ? 0 : clamp(-player.acc * 0.006, -0.03, 0.03);
      // turning the head over the shoulder also moves it: forward and toward
      // the window, so you see past the B-pillar into the blind spot
      const turn = Math.min(1, Math.abs(lookYaw) / 2.3);
      camera.position.set(0.37 + Math.sin(lookYaw) * 0.08 + Math.sign(lookYaw) * 0.07 * turn, 1.22 + 0.02 * turn, -0.17 + lean + 0.1 * turn);
      if (shake > 0) {
        const a = 0.035 * shake;
        camera.position.x += (Math.random() - 0.5) * a;
        camera.position.y += (Math.random() - 0.5) * a;
      }
      camera.near = 0.06;
    } else {
      camera.position.set(0, 1.3, 1.0);
      camera.near = 0.3;
    }
    camera.rotation.set(lookPitch - 0.035, Math.PI + lookYaw, 0, 'YXZ');
    if (v === 'cockpit' && sim.crash && sim.crash.world) {
      // your head: thrown once, and the belt and the neck bring it back
      const soft = (x, most) => most * Math.tanh(x / most), hz = soft(sim.crash.head.z, 0.2), hx = soft(sim.crash.head.x, 0.14);
      camera.position.x += hx;
      camera.position.y -= hz * hz * 0.9 + Math.abs(hx) * 0.12;
      camera.position.z += hz;
      camera.rotation.x -= Math.max(0, hz) * 0.9;
      camera.rotation.z = hx * 0.55;
    }
  } else {
    if (camera.parent !== scene) scene.add(camera);
    camera.layers.enable(LAYER_SELF);
    camera.layers.disable(LAYER_COCKPIT);
    let dy = player.yaw - chaseYaw;
    if (sim.crash && sim.crash.me) {
      // F-70: it follows where the car goes rather than where it points, so you see it turn
      const vx = Math.sin(player.yaw) * player.v - Math.cos(player.yaw) * player.slide, vz = Math.cos(player.yaw) * player.v + Math.sin(player.yaw) * player.slide;
      dy = Math.hypot(vx, vz) > 3 && !isOver() ? Math.atan2(vx, vz) - chaseYaw : 0;
    }
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    chaseYaw += dy * approach(4, dt);
    const yawC = chaseYaw + lookYaw;
    // (F-88: it hangs on the rear axle, so in a turn you see the nose swing in and not the tail out)
    const r = REAR_AXLE, px = playerVis.front.position.x - Math.sin(player.yaw) * r, pz = playerVis.front.position.z - Math.cos(player.yaw) * r;
    camera.position.set(px - Math.sin(yawC) * (7.6 - r), 2.55 + player.y, pz - Math.cos(yawC) * (7.6 - r));
    camera.lookAt(_v3.set(px + Math.sin(yawC) * (6 + r), 1.1 + player.y, pz + Math.cos(yawC) * (6 + r)));
    camera.near = 0.3;
  }
  camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------- F-89 C.9: the world moved
/** Move every part of the view that still stands by one shift, and what rollWheels/spray/streaks keep. */
function shiftViews(sh) {
  if (!sh) return;
  const { dx, dz } = sh;
  if (guidewayView) guidewayView.shift(dx, dz);
  if (nroads) nroads.shift(dx, dz);
  if (airliner) airliner.shift(dx, dz);
  // (F-89 D: the cars on the guideway sit in s along the track's lines, which the shift moved with
  // your car; `drawChains` poses them afresh each frame, so they need nothing here)
  // wheels: keep their last place with the car, so no leap is read as a roll
  const moveWheels = (vis) => {
    if (!vis) return;
    if (vis.wheels) {
      vis.wheels.x += dx;
      vis.wheels.z += dz;
    }
    if (vis.axle) {
      vis.axle.x += dx;
      vis.axle.z += dz;
    }
  };
  moveWheels(playerVis);
  moveWheels(farVis);
  for (const tr of [traffic, oncoming, ...sim.others]) if (tr) for (const v of tr.vehicles) moveWheels(v.vis);
  for (const jt of sim.rings.values()) for (const r of jt.rings) for (const car of r.all()) moveWheels(car.vis);
  if (sim.net) sim.net.eachCar((car) => moveWheels(car.vis));
  // the world-laid patterns (the grass patchwork and the far fields) move with the world too
  worldShift.x += dx;
  worldShift.z += dz;
  Object.assign(env.shift, worldShift);
  scenery.grassShift.set(worldShift.x, worldShift.z);
  ground.material.map.offset.set(-worldShift.x / 400, worldShift.z / 400);
  // the wet road's streaks and the spray are rebuilt every frame: nothing they keep lies behind
  streaks.clear?.();
  spray.clear?.();
}

// ---------------------------------------------------------------- per-frame
let last = performance.now();
const _t = {};
const _tan = (r, s) => r.sample(s, _t);
const camWorld = new THREE.Vector3();
// F-48 slice 3: the limit your cruise last saw, and whether that was in the far land (null: not yet)
let cruiseLimit = null, cruiseFar = false;
function frame(now) {
  requestAnimationFrame(frame);
  // rAF's timestamp can be earlier than the performance.now() taken at start-up:
  // never let dt go negative (it drove the keyboard pedals to full brake).
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  const ctl = input.controls(dt);
  handlePresses(ctl.pad);

  // The viewer freezes the sim and uses the main camera on the stage. Nothing
  // below runs while it is open, so the rig cannot step traffic or touch play.
  if (castViewer.isOpen) {
    castViewer.update(dt, camera, mode !== 'day');
    renderer.shadowMap.needsUpdate = CONFIG.shadows && mode !== 'night';
    composer.render(dt);
    return;
  }

  if (!paused) {
    time += dt;
    // physics, matrix signs, closures and the journal sample: shared with the bot
    stepSim(sim, dt, ctl);
    if (sim.shifted) shiftViews(sim.shifted); // F-89 C.9: moved in the same frame
    // F-30: taking a split's branch hands you to that road's traffic
    traffic = sim.traffic;
    // F-48 slice 3: in the far land and at its two ends your cruise follows the limit; elsewhere it stays yours
    {
      const p = player;
      const onStart = !(sim.net && sim.net.away) && (!sim.route || !sim.route.edgeAt(p.s).salt);
      const far = onStart && farLimit(p.s, p.dir) != null;
      const lim = playerLimit(sim);
      if (cruiseLimit != null && lim !== cruiseLimit && (far || cruiseFar) && !isOver() && p.cc.on && Math.abs(p.cc.set - cruiseLimit) <= 15) {
        p.adjustCruise(lim - cruiseLimit);
      }
      cruiseLimit = lim;
      cruiseFar = far;
    }
    // (the other carriageway is stepped inside stepSim, F-65: it can be yours)
    if (!isOver()) stats.update(dt, player, traffic, (t, k) => hud.toast(t, k));
    for (const n of sim.notices.splice(0)) {
      if (n.type === 'red-cross' && !isOver()) {
        stats.redCrosses++;
        hud.toast('Red cross: this lane is closed. In real life that is a hefty fine.', 'bad');
      }
    }
    closureView.sync(traffic.closures);
    // horn (F-03): sound while held; drivers react once per press
    {
      const h = input.is('horn') && !isOver();
      if (h !== hornOn) {
        hornOn = h;
        audio.horn(h);
        journal.event('horn', { on: h });
        if (h) traffic.honkFrom(player.proxy);
      }
    }
    trains.update(dt, { s: motorwayS(sim), v: Math.max(0, player.vAlong), dir: player.dir, salt: rails.saltAt(motorwayS(sim)), away: !!(sim.net && sim.net.away), night: mode === 'night' });
    holdFlash(sim, input.is('flash') && !isOver());
    if (sim.crash) for (const e of sim.crash.events) {
      if (e.kind === 'crashed') stats.collisions++; // (one, however often metal touches in it)
      else if (e.kind === 'end') {
        radio.setMuted(true);
        player.flashT = 0;
        player.cc.has = false;
      }
    }
    offerNewDrive();
    // events from player
    for (const e of drainEvents(sim)) {
      if (e.type === 'cc') {
        if (e.on) audio.beep(e.adjust ? (e.adjust > 0 ? 1400 : 1100) : 1250, 0.06, 1);
        else audio.beep(800, 0.09, 2);
        if (e.on && !e.adjust) hud.toast(`${CONFIG.adaptiveCruise ? 'ACC' : 'Cruise'} ${e.set} km/h${e.resume ? ' (resume)' : ''}`);
        if (!e.on && e.braked) hud.toast('Cruise off (brake)');
      } else if (e.type === 'crash') {
        audio.crash(e.strength);
        stats.collisions++;
        hud.toast('Collision!', 'bad');
        shake = Math.max(shake, Math.min(1, e.strength / 2));
      } else if (e.type === 'gear') {
        audio.beep(e.reverse ? 900 : 1200, 0.05, 1);
        hud.toast(e.reverse ? 'Reverse' : 'Drive');
      } else if (e.type === 'msg') hud.toast(e.text);
    }
    scenery.animate(dt);
  }

  // ----- visuals
  // F-48: out of a tunnel the look of everything changes in this one frame, by the car's place
  const away = !!(sim.net && sim.net.away);
  if (tunnelView && tunnelView.place(away ? motorwayS(sim) : player.s)) applyLook();
  const inTube = !!tunnelView && !away && !!tunnelAt(player.s);
  const inHill = hillLight && sim.net ? nroads.inHill(sim.net.at, player.s) : 0; // F-48: 0 to 1, in the hill on an N-road
  const night = mode !== 'day' || inTube; // (lamps on)
  const lights = player.lightsOn || inTube;
  // the body on its springs (player.body: pedals, the ground, a knock)
  // F-89 B.3.4: on the track its slope and bank come on top of the body's own springs
  TrafficView.pose(playerVis, player.x, player.z, player.yaw, player.body.pitch + player.track.pitch, player.body.roll + player.track.roll, player.y + player.body.heave);
  playerVis.wheels.roll.y = player.wheelAngle;
  if (sim.crash && sim.crash.me) playerVis.wheels.lean.set(0, 0); // (its springs are the crash's own)
  else playerVis.wheels.lean.set(player.body.dive, player.body.sway);
  if (sim.crash && sim.crash.me && sim.crash.me.body.lock > 0.5) playerVis.wheels.roll.x = lastRoll; // (blocked wheels do not turn)
  lastRoll = playerVis.wheels.roll.x;
  // (F-88: geared as in a real car, over a turn at full lock; the grips of the future turn 90° at most)
  steeringWheel.rotation.z = player.wheelAngle * 15;
  farCabin.grips.rotation.z = 1.6 * Math.tanh(steeringWheel.rotation.z / 1.6);
  // The real lights stay weak so a white van ahead isn't blown out; the road
  // itself is lit by a ground beam below and the retroreflective lines.
  // A real dipped beam has a sharp cut-off: close behind a car it only lights
  // the bumper. Our cone has none, so dim the real lights when a vehicle is
  // close ahead (or just beside) in the beam, else its back blinds you.
  {
    let near = Infinity;
    for (const veh of traffic.vehicles) {
      const dl = veh.u - player.u - (veh.len + player.len) / 2;
      const dlat = Math.abs(veh.latLocal - player.latLocal);
      if (dl < -1 || dl > 40 || dlat > 4.5) continue;
      near = Math.min(near, Math.max(0.5, dl) * (dlat > 2 ? 1.8 : 1));
    }
    const f = Math.pow(clamp(near / 32, 0.1, 1), 1.3);
    headDim += (f - headDim) * Math.min(1, dt * 5);
  }
  const dark = tunnelView ? 1 - tunnelView.white : 1; // (F-48: against the white the cars ahead are dark shapes)
  for (const l of headLows) l.intensity = lights && !crashView.bent.dead(l.position) ? 26 * headDim * dark : 0;
  {
    const bu = scenery.M.marking.userData.beam;
    bu.uBeamPos.value.set(player.x, player.y, player.z);
    bu.uBeamDir.value.set(Math.sin(player.yaw), Math.cos(player.yaw));
    bu.uBeam.value = lights ? (mode === 'night' ? 1 : mode === 'dusk' ? 0.35 : 0) : 0;
    bu.uHigh.value = player.highBeam || player.flashT > 0 ? 1 : 0;
  }
  headHigh.intensity = lights && (player.highBeam || player.flashT > 0) ? 110 : 0;

  shake = Math.max(0, shake - dt * 2.5);
  updateCamera(dt, ctl.pad);
  playerVis.root.updateMatrixWorld(true);
  camera.getWorldPosition(camWorld);
  // (F-48: spray and wipers stop at the portal; the wet land behind you stays wet as long as you can see it)
  if (tunnelView) tunnelView.look(camWorld, motorwayS(sim), away);
  const under = tunnelView && !tunnelView.away ? tunnelView : null;
  const rainHere = lookRain() && !under?.tube, wetSeen = lookRain() && !under?.dry;
  spray.mesh.visible = rainHere;

  const blink = blinkPhase();
  if (blink !== lastBlink && (player.ind !== 0 || player.hazard)) audio.tick(blink);
  lastBlink = blink;

  glow.begin(camWorld);
  // (before the wet road's streaks listen in: these lamps are 50 m off it)
  railView.update({ x: player.x, z: player.z, s: motorwayS(sim), fx: Math.sin(player.yaw), fz: Math.cos(player.yaw), salt: rails.saltAt(motorwayS(sim)) }, glow, mode, lookRain());
  if (airliner) {
    const onRide = !!(sim.net && sim.net.ride);
    if (guidewayView && guidewayView.callAir) { // F-89 E.3: one comes over the guideway
      const { line, s } = guidewayView.callAir;
      guidewayView.callAir = null;
      if (onRide && inFar() && lookWorld() === 'promised') airliner.comeOver(line, s, { x: player.x, z: player.z, v: player.v }, env.sunDir);
    }
    const fx = Math.sin(player.yaw) * player.v, fz = Math.cos(player.yaw) * player.v;
    airHeard = airliner.update(paused ? 0 : dt, { x: player.x, z: player.z, v: player.v, s: motorwayS(sim), dir: player.dir, vx: fx, vz: fz }, {
      there: inFar() && (!away || onRide) && lookWorld() === 'promised', ride: onRide, tube: inTube || tunnelView.tube, sun: env.sunDir, glow,
    });
  }
  beams.begin(camWorld);
  wetK = clamp(wetK + (wetSeen ? dt : -dt) * 1.5, 0, 1);
  scenery.setWet(wetK);
  streaks.begin(camWorld, camera.getWorldDirection(_v3), player.y, { wet: wetK, mode, dt, v: paused ? 0 : player.v });
  glow.sink = selfGlow.sink = streaks.on ? streaks : null;
  // the promised world's convoys go into the same batches as the traffic (F-48)
  const main = sim.net && sim.net.away ? sim.net.home.traffic : sim.traffic;
  const allTraffic = [main, ...sim.others, oncoming];
  const sMain = motorwayS(sim); // (F-31: on an N-road, the junction you left by)
  view.update(allTraffic, sMain, camWorld, night, time, (v) => {
    scenery.drawConvoys(v, night, camWorld, TrafficView.pose, TrafficView.glowPart, inMirrorRange);
    // F-89 D.7: the cars on the guideway's track, in the same batches
    drawChains(v, sim.net, night, camWorld, time, TrafficView.pose, TrafficView.glowPart, inMirrorRange);
    // F-31 5.4: the roundabouts' cars, in the same batches
    drawRings(v, sim.rings, sim.net, player, camWorld, night, time);
  });
  spray.update(allTraffic, road, camWorld, time, { x: player.x, z: player.z, yaw: player.yaw, lights });
  wipers.update(paused || (isOver() && sim.crash.t > sim.crash.me.hitT + 0.6) ? 0 : dt, rainHere && VIEWS[viewIdx] === 'cockpit');
  updateStreetLamps(mode === 'night' && !(sim.net && sim.net.asleep), mode === 'dusk' && !(sim.net && sim.net.asleep));
  updateMatrixSigns(time);
  closureView.update(time, glow, mode === 'night');
  crashView.update(sim.crash, { dt: paused ? 0 : dt, cam: camWorld, mode: inTube && mode !== 'night' ? 'dusk' : mode, wet: rainHere, time, glow, streaks: streaks.on ? streaks : null, sound: audio.boom, inside: VIEWS[viewIdx] === 'cockpit' });
  if (streaks.on) feedStreaks(allTraffic, sMain);
  if (lights && night) {
    // your own dipped beam on the road (ground-only, like the AI cars')
    const fx = Math.sin(player.yaw), fz = Math.cos(player.yaw);
    const high = player.highBeam || player.flashT > 0;
    const hx = player.x + fx * 2.4, hz = player.z + fz * 2.4;
    // (F-48, the high land: it lies on the road, up and down with it)
    const E = highMap() && sim.net.at && sim.net.at.mapped ? sim.net.at : null, y0 = E ? player.y : 0;
    const up = E && ((d) => E.roadY(clamp(player.s + player.dir * (d + 2.4), 0, E.L)) - player.y);
    beams.add(hx, hz, fx, fz, 0.3, 46, 3.0, 15, y0 + 0.035, 0.55 * (inTube ? 0.3 * dark : 1), 1, 0.95, 0.85, up);
    if (high) beams.add(hx, hz, fx, fz, 6, 110, 4, 22, y0 + 0.036, 0.35, 0.95, 0.97, 1, up);
  }
  glow.end();
  beams.end();
  // the player's own lamps
  selfGlow.begin(camWorld);
  const pm = playerVis.mats;
  const pBrake = player.brake > 0.05 || (player.acc < -1 && !player.cc.on);
  const indL = (player.ind === -1 || player.hazard) && blink;
  const indR = (player.ind === 1 || player.hazard) && blink;
  pm.head.emissiveIntensity = lights ? (night ? 1.3 : 3) : 0.8;
  pm.tail.emissiveIntensity = (lights ? 0.5 : 0) + (pBrake ? (night ? 1.5 : 4) : 0);
  pm.indL.emissiveIntensity = indL ? 6 : 0;
  pm.indR.emissiveIntensity = indR ? 6 : 0;
  if (VIEWS[viewIdx] === 'chase') {
    TrafficView.glowPart(selfGlow, playerVis.front, crashView.alive(playerVis.emFront), camWorld, { night: lights, brake: pBrake, indL, indR, head: true, high: player.highBeam || player.flashT > 0 }, 1, player.y);
  } else {
    selfGlow.sink = null;
    // seen in side mirrors only: tail + indicator glows from mirror position
    TrafficView.glowPart(selfGlow, playerVis.front, crashView.alive(playerVis.emFront).filter((e) => e.kind !== 'head'), mirrors.left.cam.getWorldPosition(_v3), { night: lights, brake: pBrake, indL, indR, head: false }, 0.6, player.y);
  }
  selfGlow.end();
  glow.sink = selfGlow.sink = null; // (the cast stage feeds the same glows)
  if (streaks.on) streaks.end();

  env.setHeight(highMap() ? camWorld.y : null, player.y);
  env.update(playerVis.front.position, time, sMain);
  if (tunnelView) {
    tunnelView.warmUp(camera);
    if (!paused) tunnelView.sail(dt, sMain);
    tunnelView.update(paused ? 0 : dt, camera, mode);
    tunnelView.warmNext();
  }
  if (hillLight) hillLight.update(inHill, inHill && nroads.hillAt(sim.net.at), player.yaw);
  ground.position.x = Math.round(player.x / 400) * 400;
  ground.position.z = Math.round(player.z / 400) * 400;
  updateScenery(1, paused ? 0 : dt);
  scenery.trees.update(camWorld, camera.getWorldDirection(_v3)); // F-68: the near trees

  // audio
  if (audio.ctx) {
    const fwd = camera.getWorldDirection(_v3);
    const near = [];
    const heard = [...allTraffic];
    if (sim.net) {
      const list = [];
      sim.net.eachCar((car) => list.push(car));
      for (const jt of sim.rings.values()) for (const r of jt.rings) list.push(...r.all());
      heard.push({ vehicles: list });
    }
    for (const tr of heard) {
      for (const veh of tr.vehicles) {
        if (!veh.vis || !veh.vis.root.visible || veh.type === 'bike') continue;
        const pos = veh.vis.front.position;
        const dx = pos.x - camWorld.x, dz = pos.z - camWorld.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > 200 * 200) continue;
        const yaw = veh.vis.front.rotation.y;
        near.push({ veh, x: dx, z: dz, d2, v: veh.v, type: veh.type, rvx: Math.sin(yaw) * veh.v - Math.sin(player.yaw) * player.v, rvz: Math.cos(yaw) * veh.v - Math.cos(player.yaw) * player.v });
      }
    }
    for (const { car, vis } of crashView.cars.values()) {
      if (!car.engine) continue; // F-70: it still runs, on its way to the shoulder
      const dx = vis.front.position.x - camWorld.x, dz = vis.front.position.z - camWorld.z, yaw = vis.front.rotation.y, d2 = dx * dx + dz * dz, v = car.body.along;
      if (d2 < 200 * 200) near.push({ veh: car.veh, x: dx, z: dz, d2, v, type: car.veh.type, rvx: Math.sin(yaw) * v - Math.sin(player.yaw) * player.v, rvz: Math.cos(yaw) * v - Math.cos(player.yaw) * player.v });
    }
    near.sort((a, b) => a.d2 - b.d2);
    near.length = Math.min(near.length, 6);
    audio.update(dt, { rpm: player.rpm, throttle: player.throttle, speed: player.v, interior: VIEWS[viewIdx] === 'cockpit', scrape: player.scrapeT > 0, off: player.engineOff, tube: inTube ? 1 : inHill, ride: rideSound(sim.net, player), rain: lookRain() && !inTube }, { fx: fwd.x, fz: fwd.z }, paused ? [] : near);
    const vx = Math.sin(player.yaw) * player.v, vz = Math.cos(player.yaw) * player.v;
    audio.updateTrains(paused ? [] : trains.seen().map((t) => ({ ...trainHeard(t, camWorld.x, camWorld.z, vx, vz), id: t.id })), VIEWS[viewIdx] === 'cockpit');
    audio.updateAir(paused ? null : airHeard, VIEWS[viewIdx] === 'cockpit');
  }

  // HUD
  hud.update(dt, player, playerLimit(sim), blink, { vehicles: sim.net && sim.net.away ? sim.net.count() : traffic.vehicles.length + oncoming.vehicles.length });
  // F-89 C.8: the ride bar, and its soft beeps at the count and when it is yours
  {
    const st = rideHeld ? rideOverride : rideHud(sim.net, player);
    hud.ride(st);
    const key = st ? `${st.state}|${st.num}` : '';
    if (!rideHeld && !paused && audio.ctx && key !== rideBeep) {
      if (st && st.state === 'f') {
        const prev = rideBeep.split('|')[0];
        if (prev !== 'f' || st.num === '3' || st.num === '2' || st.num === '1') {
          if (prev !== st.num) audio.beep(880, 0.09, 1);
        }
      } else if (rideBeep.startsWith('f|') && st && (st.state === 'g' || st.state === 'h')) {
        audio.beep(1250, 0.07, 1);
      }
      rideBeep = key;
    }
  }
  dashT -= dt;
  if (dashT <= 0) {
    dashT = 0.08;
    drawDash();
    hud.showStats(stats);
  }

  laneMap.update(dt, player.dir < 0 && oncoming ? oncoming : traffic, player, traffic.limitKmh, paused || !started);

  if (!ready) return getReady();

  // ----- render
  const v = VIEWS[viewIdx];
  const needSide = v !== 'chase';
  if (overlay.mode !== 'off') {
    const W = window.innerWidth, H = window.innerHeight;
    camera.updateMatrixWorld(true);
    const views = [{ cam: camera, w: W, h: H }];
    if (v === 'cockpit') {
      for (const k of ['rear', 'left', 'right']) views.push({ cam: mirrors[k].cam, glass: cockpitGlass[k], glassCam: camera, w: W, h: H, small: true });
    } else {
      hudScene.updateMatrixWorld(true);
      for (const k of ['rear', 'left', 'right']) {
        if (k !== 'rear' && !needSide) continue;
        views.push({ cam: mirrors[k].cam, glass: hudMirrors[k].glass, glassCam: hudCam, w: W, h: H, small: true });
      }
    }
    overlay.update(traffic, player, views);
  }
  renderer.shadowMap.needsUpdate = false;
  const prevBg = scene.background;
  const way = tunnelView ? (Math.sin(player.yaw) * _tan(road, sMain).tx + Math.cos(player.yaw) * _t.tz < 0 ? -1 : 1) : 1;
  if (tunnelView) tunnelView.fog(-way, false);
  // (F-48: the hill you came out of, or the dyke, stays in the mirrors for a while)
  const back = tunnelView && tunnelView.touchedLand() ? 1500 : 650;
  for (const [k, m] of Object.entries(mirrors)) {
    if (k !== 'rear' && !needSide) continue;
    if (m.cam.far !== back) {
      m.cam.far = back;
      m.cam.updateProjectionMatrix();
    }
    renderer.setRenderTarget(m.rt);
    renderer.render(scene, m.cam);
  }
  renderer.setRenderTarget(null);
  scene.background = prevBg;
  renderer.shadowMap.needsUpdate = CONFIG.shadows && mode !== 'night';
  // F-24: with your eye in a lorry's spray the fog closes in on the main view
  // (the mirrors, drawn above, look back out of it)
  const eye = spray.eyeIn(traffic, player, dt);
  if (tunnelView) {
    camera.getWorldDirection(_v3);
    tunnelView.fog(_v3.x * _tan(road, sMain).tx + _v3.z * _t.tz < 0 ? -1 : 1, true);
  }
  const fog = scene.fog;
  const fogNear = fog.near, fogFar = fog.far, fogCol = _fogCol.copy(fog.color);
  if (eye > 0.01) {
    fog.near = fogNear + (1 - fogNear) * eye;
    fog.far = fogFar + (50 - fogFar) * eye;
    fog.color.lerp(spray.mat.uniforms.uColor.value, eye * 0.8);
  }
  streaks.setFog(fog.near, fog.far);
  streaks.mesh.visible = streaks.on; // (made for this eye: not in the mirrors)
  composer.render(dt);
  streaks.mesh.visible = false;
  fog.near = fogNear;
  fog.far = fogFar;
  fog.color.copy(fogCol);
  if (v !== 'cockpit') {
    hudMirrors.left.frame.visible = hudMirrors.left.glass.visible = needSide;
    hudMirrors.right.frame.visible = hudMirrors.right.glass.visible = needSide;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(hudScene, hudCam);
    renderer.autoClear = true;
  }
}
// ---------------------------------------------------------------- Proefrit: replay
// Re-drive a bot run up to `until` here, then freeze. The bot and the sim are the
// same modules the headless runner uses, so the journal hash it reports can be
// checked against the run it came from (tools/frame.js does exactly that).
let replayResult = null;
async function replayThenStart() {
  const { BotDriver } = await import('./botDriver.js');
  const { Perception } = await import('./perception.js');
  // The road and the traffic already hold their seeds; only the journal's config
  // diff must look like the runner's, which never touches CONFIG.seed.
  CONFIG.seed = DEFAULTS.seed;
  journal.start({
    kind: 'bot',
    driver: 'bot',
    profile: REPLAY.driver,
    seed: REPLAY.seed,
    scenario: SCENARIO_NAME || null,
    timeOfDay: homeMode,
    limitKmh: playerLimit(sim),
    playerLen: player.len,
    player,
    recordFps: false,
  });
  const bot = new BotDriver(REPLAY.driver, { seed: REPLAY.seed });
  const t0 = performance.now();
  advanceDrive(sim, { bot, perception: new Perception(), until: REPLAY.until, laneMap });
  // count contacts after the fact: drainEvents() empties player.events every step
  const contacts = sim.journal.data.events.filter((e) => e.type === 'crash' || e.type === 'crashed').length;
  const data = journal.finish({ reason: 'until', contacts });
  // the other carriageway, for the picture only (bot runs never simulate it)
  oncoming.initialFill(player.s, null);
  // the scene the driver would see: everything within the streaming range, now
  clearNroads();
  scenery.update(player.s, 999);
  startEl.classList.add('hidden');
  started = true;
  paused = true;
  document.getElementById('menu').classList.add('hidden');
  replayResult = {
    done: true,
    driver: REPLAY.driver,
    seed: REPLAY.seed,
    until: REPLAY.until,
    t: data.end.t,
    s: player.s,
    kmh: player.vAlong / KMH,
    vehicles: traffic.vehicles.length,
    hash: journalHash(data),
    bodyHash: journalHash(data, { bodyOnly: true }),
    secs: Math.round(performance.now() - t0) / 1000,
    journal: data,
  };
  console.log(`[proefrit] replay ${REPLAY.driver} seed ${REPLAY.seed} until ${REPLAY.until}: t ${data.end.t}, s ${Math.round(player.s)}, ${traffic.vehicles.length} cars, body ${replayResult.bodyHash}`);
  // frozen from here (paused), but render it: the still is the point
  requestAnimationFrame(frame);
}

// F-67: paint every vehicle canvas once and compile the car and work shaders
// behind the menu, so the first vehicle of a kind on screen does not stall a frame.
// Everything else in the scene comes along; the promise is there when it is all made.
function warmCars() {
  const t0 = performance.now();
  for (const t of [...paintAllCars(CAR_SIGS), ...paintAllWork()]) renderer.initTexture(t);
  const painted = performance.now() - t0;
  const g = new THREE.Group();
  const geos = [];
  const add = (geo, material, attrs) => {
    geo = geo.clone();
    for (const [name, size] of attrs) geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(size), size));
    geos.push(geo);
    const inst = new THREE.InstancedMesh(geo, material, 1);
    inst.setColorAt(0, new THREE.Color(0xffffff));
    inst.castShadow = inst.receiveShadow = true;
    g.add(inst);
  };
  add(carGeometry('hatch', false, 'far'), carMaterial('hatch', false, 'std'), [['aLamp', 4], ['aRoll', 3]]);
  add(workGeometry('van', 'far'), workMaterial('van'), [['aLamp', 4], ['aRoll', 3], ['aPaint2', 3]]);
  g.add(new THREE.InstancedMesh(contactShadowGeometry(), contactShadowMaterial(), 1));
  g.position.copy(playerVis.front.position);
  const crashWarm = crashView.warm(g); // F-70: and a crash's
  scene.add(g);
  const done = () => {
    // (drawn once too: the shaders for their shadows are only made by drawing, and a crash needs them at the hit)
    renderer.setRenderTarget(composer.renderTarget1);
    renderer.shadowMap.needsUpdate = CONFIG.shadows && mode !== 'night';
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    crashWarm();
    scene.remove(g);
    for (const geo of geos) geo.dispose();
    console.log(`[look] vehicles painted and compiled in ${Math.round(performance.now() - t0)} ms (painted in ${Math.round(painted)} ms, ready at ${Math.round(performance.now())} ms)`);
  };
  // (for the target the game draws into: a shader made for the screen itself is another one, and of no use here)
  return compileFor(scene).then(done, done);
}
/** Make the shaders of `what` (in the light of `inScene`) while nobody waits for them. */
function compileFor(what, inScene = null) {
  renderer.setRenderTarget(composer.renderTarget1);
  const compiled = renderer.compileAsync ? renderer.compileAsync(what, camera, inScene) : Promise.resolve(renderer.compile(what, camera, inScene));
  renderer.setRenderTarget(null);
  return compiled;
}
/**
 * Called each frame instead of drawing it, until every shader is there. The first frame has filled the
 * scene by now, and in free play the tunnel makes what this hour and weather hide (`tunnelView.warmUp`).
 */
let readying = 0, warmed = false;
function getReady() {
  if (!readying) {
    readying = performance.now();
    warmCars().then(() => (warmed = true));
  }
  // (a shader that never reports back must not keep you here: then draw, and wait for it as the browser does)
  const late = performance.now() - readying > 30000;
  if (late) console.warn('[look] shaders not ready after 30 s, starting anyway');
  if (late || (warmed && (!tunnelView || tunnelView.warmth === 'done'))) setReady();
}

if (REPLAY) {
  warmCars();
  replayThenStart().catch((e) => {
    console.error('[proefrit] replay failed: ' + (e && e.stack ? e.stack : e));
    replayResult = { done: false, error: String(e && e.message ? e.message : e) };
    requestAnimationFrame(frame);
  });
} else {
  requestAnimationFrame(frame);
}

// debug handle
window.__game = {
  /** The start screen is done loading: a click starts the drive at once (the browser tools wait for it). */
  get ready() {
    return ready;
  },
  radio,
  hills, hillsView, ground, // F-48
  rails, trains, railView, // F-49
  get tunnelView() {
    return tunnelView; // F-48
  },
  get airliner() {
    return airliner;
  },
  player, playerVis, traffic, oncoming, sim, road, scene, renderer, CONFIG, scenery, laneMap, env, // (env: Q-89's carry check)
  hud, guidewayView, nroads, // F-89 C.8, C.2, E.3
  topAt, bankAt, // F-89 C.3 (the deck's height and bank at s)
  /** F-89 C.1: show one state of the ride bar until released (null: hide). */
  holdRide(st) {
    rideHeld = true;
    rideOverride = st || null;
  },
  releaseRide() {
    rideHeld = false;
  },
  /** F-89 checks: a camera of our own (null: back to the driving views). */
  free(x, y, z, h = 0, pitch = -Math.PI / 2) {
    freeCam = x == null ? null : { x, y, z, h, pitch };
  },
  /** F-89 E checks: the gaze, how long nobody touched anything, and a dusk the far land never has. */
  gaze, gazeFree, input,
  get look() {
    return { yaw: lookYaw, pitch: lookPitch };
  },
  cars(on) { // (stills without the traffic, and without your own car)
    playerVis.front.visible = on;
    if (view.inst) for (const m of [...view.inst.mainMeshes(), view.inst.shadow && view.inst.shadow.mesh]) if (m) m.layers.set(on ? LAYER_TRAFFIC : 31);
    if (on && view.inst && view.inst.shadow) view.inst.shadow.mesh.layers.enable(LAYER_TRAFFIC_MIRROR);
  },
  light(m) {
    env.setMode(m, lookWorld(), lookRain());
    scenery.setNight(m);
  },
  /** F-48 far skies: any hour and weather, without saving them (tools/skyshots.js). */
  sky(m, rain) {
    CONFIG.rain = !!rain;
    applyTime(m);
    applyWeather(rain);
  },
  /** F-89 C.5: ride on for `seconds` without rendering (the sim and the view's chunks only). */
  fastRide(seconds, dt = 1 / 30) {
    const NO = { steer: 0, throttle: 0, brake: 0, analog: false };
    const n = Math.round(seconds / dt);
    for (let i = 0; i < n; i++) {
      stepSim(sim, dt, NO);
      if (sim.shifted) shiftViews(sim.shifted);
      updateScenery(1, dt);
    }
    return {
      t: sim.net.ride ? sim.net.ride.ridden : null,
      parts: guidewayView ? guidewayView.parts.size : 0,
      nroadParts: nroads ? nroads.parts.size : 0,
      geo: renderer.info.memory.geometries,
      tex: renderer.info.memory.textures,
    };
  },
  mirrors, // (tools/lookshots.js reads their pictures)
  /** The main camera, so `npm run perf` can tell the main pass from the mirrors. */
  get camera() {
    return camera;
  },
  /** Instanced draw-call bookkeeping (F-54), for the profiler and a check. */
  get vehicleStats() {
    return view.inst ? view.inst.stats() : null;
  },
  cast: castViewer, castStage, crashView,
  /** Proefrit slice 3: the moment a ?replay= run stopped on, with both hashes. */
  get replay() {
    return replayResult;
  },
  /** Proefrit slice 3: pick the camera by name, for a frame. */
  setView(name) {
    const i = VIEWS.indexOf(name);
    if (i < 0) return VIEWS[viewIdx];
    viewIdx = i;
    hud.setView(VIEW_NAMES[VIEWS[viewIdx]]);
    return VIEWS[viewIdx];
  },
  /** Debug / look-dev: switch worlds without the flash (F-48). */
  setWorld(w) {
    applyWorld(w);
  },
  /** Debug / look-dev: onto an N-road (session.js placeOnNroad). */
  nroad(opt) {
    const e = placeOnNroad(sim, opt);
    traffic = sim.traffic;
    updateScenery(999);
    return { id: e.id, num: e.num, L: e.L, cls: e.cls, node: e.b.type, arms: e.b.arms.map((a) => a.role), bends: e.bends };
  },
  /** Debug / look-dev: jump to distance s along the road with fresh traffic. */
  teleport(s) {
    for (const tr of [traffic, oncoming]) for (const v of tr.vehicles) view.remove(v);
    if (sim.net && sim.net.away) sim.net.goHome(player);
    player.s = s;
    player.placeInLane(player.lane, Math.max(60, player.v * 3.6));
    makeTraffic();
    cruiseLimit = null;
    cruiseFar = false;
    // the frame's sim points at the new traffic and signs; keep the closure clock
    const prev = sim;
    sim = bindSim({ road, player, traffic, msi, rng: Math.random, journal, scenario: SCENARIO, oncoming });
    if (prev) {
      if (prev.net) for (const jt of prev.rings.values()) jt.dispose();
      if (prev.net) for (const l of prev.net.live.values()) l.drop();
      sim.time = prev.time;
      sim.closureDist = prev.closureDist;
      sim.lastGantry = prev.lastGantry;
      sim.hour = prev.hour;
    }
    Object.assign(window.__game, { traffic, oncoming, sim });
    updateScenery(999);
  },
};
