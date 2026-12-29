// Sky, sun/moon, fog, ambient light and reflections for day / dusk / night.
// The sky itself is the clouded dome (F-67, skyDome.js) for day and dusk, dry and
// wet; grey without rain is the flat fog colour (F-64), night its own dome.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { mulberry32 } from './util.js';
import { SkyDome, skyTable } from './skyDome.js';
import { horizonGlows, greenGlowAt } from './horizon.js';

const MODES = {
  day: {
    elevation: 36, azimuth: 205,
    sun: 0xfff1dc, sunI: 3.0, hemiSky: 0xbcd3f0, hemiGround: 0x56603e, hemiI: 1.05,
    fog: 0xc2d2e0, fogNear: 120, fogFar: 2200, wetFog: [125, 1620], exposure: 0.62, bloom: 0.12, envI: 0.9,
  },
  dusk: {
    elevation: 2.5, azimuth: 290,
    sun: 0xffa060, sunI: 1.5, hemiSky: 0x5c6a8f, hemiGround: 0x2c2a22, hemiI: 0.45,
    fog: 0x92807f, fogNear: 120, fogFar: 2000, wetFog: [100, 1350], exposure: 0.75, bloom: 0.35, envI: 0.6,
  },
  /**
   * F-64: a dry overcast day — the A12 in November, which is most of the year.
   * No sun disc and no shadows: the sky is one flat grey and it is the same grey
   * as the haze, so the horizon dissolves instead of cutting a line across it.
   * Daylight, so the limit and the lights stay those of `day`.
   */
  grey: {
    elevation: 62, azimuth: 200,
    sun: 0xd8dde3, sunI: 0.7, hemiSky: 0xa9b1ba, hemiGround: 0x4b4f47, hemiI: 1.25,
    fog: 0xaeb6bb, fogNear: 200, fogFar: 2800, exposure: 0.58, bloom: 0.08, envI: 0.8,
  },
  night: {
    sun: 0x8ea6e0, sunI: 0.06, hemiSky: 0x1d2742, hemiGround: 0x0b0c0a, hemiI: 0.055,
    fog: 0x07080c, fogNear: 60, fogFar: 2600, exposure: 1.0, bloom: 0.75, envI: 0.12,
  },
};

/**
 * F-48: the promised world's palette, laid over MODES[mode] when the world is
 * 'promised'. A cleaner brochure blue, greener grass and a lighter, bluer haze:
 * noticeable side by side, never cartoonish. Night is unchanged except for its
 * lamp colours, which live with the scenery that owns those lamps.
 */
const PROMISED = {
  day: {
    sun: 0xfff7e6, sunI: 3.1,
    hemiSky: 0xaad2f6, hemiGround: 0x6d8346, hemiI: 1.18,
    fog: 0xd2e6f2, fogNear: 160, fogFar: 2600, wetFog: [165, 1890], exposure: 0.66, bloom: 0.1, envI: 1.0,
  },
  dusk: {
    hemiSky: 0x6d80aa, hemiGround: 0x34392a, hemiI: 0.5,
    fog: 0x9aa4ae, fogNear: 150, fogFar: 2300, wetFog: [120, 1530], exposure: 0.78,
  },
  night: {},
};

/**
 * F-24: the wet variant of each time of day, laid over the world's table. An
 * overcast grey sky, a dim sun that casts no shadow, the fog pulled in (`fogMul`)
 * and the exposure a touch down. Night loses its stars.
 */
const WET = {
  day: {
    elevation: 30,
    sun: 0xd8dde3, sunI: 0.75, hemiSky: 0xa9b1ba, hemiGround: 0x4b4f47, hemiI: 1.2,
    fog: 0x9ba3aa, envI: 0.75, bloom: 0.1,
  },
  dusk: {
    sun: 0xc8a088, sunI: 0.45,
    hemiSky: 0x4d5263, hemiGround: 0x22231e, hemiI: 0.42, fog: 0x55555c, envI: 0.5,
  },
  night: { fog: 0x07080b, hemiI: 0.03 },
};
const WET_FOG_NEAR = 0.5, WET_FOG_FAR = 0.45, WET_EXPOSURE = 0.92;

/**
 * F-67: what the paint mirrors below the sky, per mode (dry, wet): a dark ground
 * and a tree-line band round the horizon, so a car's flank has a horizon to show.
 */
const ENV_LAND = {
  day: { ground: [0x4b5a3a, 0x3c4434], band: [0x34402a, 0x2c3328] },
  dusk: { ground: [0x1c1c18, 0x121310], band: [0x15160f, 0x0f100d] },
  grey: { ground: [0x464a42, 0x3c4038], band: [0x353c31, 0x2e3329] },
  night: { ground: [0x050505, 0x040404], band: [0x020202, 0x020202] },
};

function sunVector(m) {
  const phi = THREE.MathUtils.degToRad(90 - m.elevation);
  const theta = THREE.MathUtils.degToRad(m.azimuth);
  return new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
}

/**
 * F-68: the night sky. At and below the horizon it is exactly the fog colour, so far
 * land fades into it without a line; the towns' glows (horizon.js) are laid over it
 * from the horizon up, so tree lines and banks stand black against them.
 */
function nightMaterial() {
  const glows = horizonGlows();
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uHor: { value: new THREE.Color() },
      uDir: { value: glows.map((g) => new THREE.Vector2(Math.sin(g.az), Math.cos(g.az))) },
      uSize: { value: glows.map((g) => new THREE.Vector2(g.width, g.height)) },
      uCol: { value: glows.map((g) => new THREE.Vector3(...g.color)) },
      uOn: { value: new THREE.Vector3(1, 1, 0) }, // the greenhouses' glow comes and goes along the road
      uRain: { value: 0 },
    },
    // (z = w: never cut off by a mirror's far distance)
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `varying vec3 vDir;
      uniform vec3 uHor, uOn, uCol[3]; uniform vec2 uDir[3], uSize[3]; uniform float uRain;
      void main(){
        vec3 v = normalize(vDir);
        float h = max(v.y, 0.0);
        vec3 c = mix(uHor, vec3(0.0010, 0.0014, 0.0042), smoothstep(0.0, 0.35, h));
        for (int i = 0; i < 3; i++) {
          float a = acos(clamp(dot(normalize(v.xz + 1e-5), uDir[i]), -1.0, 1.0)) / (uSize[i].x * mix(1.0, 1.7, uRain));
          float up = h / (uSize[i].y * mix(1.0, 0.6, uRain));
          // a low bright heart in a wide weak skirt
          float g = 0.6 * exp(-a * a * 2.2 - up * 1.6) + 0.4 * exp(-a * a * 0.7 - up * 0.6);
          c += uCol[i] * uOn[i] * g * mix(1.0, 0.45, uRain);
        }
        if (v.y < 0.0) c = uHor;
        // a little noise, or the slow dark gradients show as bands
        float n = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) - 0.5;
        c = max(c + n * (0.0003 + 0.02 * c), 0.0);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export class Environment {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.shadows = this.sun.castShadow = CONFIG.shadows;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -70;
    sc.right = 70;
    sc.top = 70;
    sc.bottom = -70;
    sc.near = 10;
    sc.far = 700;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun);
    scene.add(this.sun.target);
    this.sunDir = new THREE.Vector3(0.3, 0.8, 0.4).normalize();

    this.nightSky = this.makeNightSky();
    scene.add(this.nightSky);

    // F-67: the clouded sky
    this.dome = new SkyDome(CONFIG.seed);
    scene.add(this.dome.mesh);

    scene.fog = new THREE.Fog(0xffffff, 200, 3000);
    this.mode = null;
    this.world = CONFIG.world;
    this.rain = false;
    this.envCache = {};
  }

  makeNightSky() {
    const g = new THREE.Group();
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), nightMaterial());
    sphere.renderOrder = -10;
    g.add(sphere);
    // stars
    const rng = mulberry32(42);
    const n = 1800;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = rng(), v = rng();
      const th = 2 * Math.PI * u, y = 0.08 + v * 0.92;
      const r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(th) * r * 3800, y * 3800, Math.sin(th) * r * 3800], i * 3);
      const b = Math.pow(rng(), 3) * 0.7 + 0.04;
      col.set([b, b, b * 1.1], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }));
    stars.renderOrder = -9;
    g.add(stars);
    // moon
    const moon = new THREE.Mesh(new THREE.CircleGeometry(38, 24), new THREE.MeshBasicMaterial({ color: 0xdfe6ff, fog: false }));
    moon.position.set(-1600, 1500, -2600);
    moon.lookAt(0, 0, 0);
    g.add(moon);
    return g;
  }

  /** The night sky takes the mode's fog colour at the horizon, and the rain's wider, dimmer glow. */
  setNightSky(sky, m, rain) {
    const u = sky.children[0].material.uniforms;
    u.uHor.value.set(m.fog);
    u.uRain.value = rain ? 1 : 0;
  }

  /** The mode's numbers for a world (F-48 lays PROMISED over MODES). */
  modeTable(mode, world, rain = false) {
    const m = world === 'promised' ? { ...MODES[mode], ...PROMISED[mode] } : MODES[mode];
    if (!rain) return m;
    const w = { ...m, ...WET[mode] };
    // (F-68: day and dusk have a haze of their own when dry; the rain keeps the distances it had)
    w.fogNear = m.wetFog ? m.wetFog[0] : m.fogNear * WET_FOG_NEAR;
    w.fogFar = m.wetFog ? m.wetFog[1] : m.fogFar * WET_FOG_FAR;
    w.exposure = m.exposure * WET_EXPOSURE;
    return w;
  }

  envFor(mode, world = this.world, rain = this.rain) {
    const key = `${mode}:${world}:${rain ? 'wet' : 'dry'}`;
    if (this.envCache[key]) return this.envCache[key];
    const m = this.modeTable(mode, world, rain);
    const rt = this.pmrem.fromScene(this.envScene(new THREE.Scene(), mode, world, rain, m), 0.02);
    this.envCache[key] = rt.texture;
    return rt.texture;
  }

  /** F-67: the reflection scene: the same sky as overhead (frozen), the ground and a tree line. */
  envScene(sc, mode, world, rain, m) {
    const table = skyTable(mode, world, rain);
    if (table) sc.add(this.dome.envMesh(table, m.fog, sunVector(m)));
    else if (mode === 'night') {
      const ns = this.makeNightSky();
      this.setNightSky(ns, m, rain);
      ns.scale.setScalar(0.02);
      if (rain) ns.children[1].visible = false; // no stars through the cloud
      sc.add(ns);
    } else {
      // grey: the even dome it always had, a little lighter overhead
      sc.add(new THREE.Mesh(new THREE.SphereGeometry(100, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(m.fog).multiplyScalar(1.1), side: THREE.BackSide })));
    }
    const land = ENV_LAND[mode], w = rain ? 1 : 0;
    const fog = new THREE.Color(m.fog);
    const green = world === 'promised' && mode === 'day';
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(99, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(green ? 0x5f8046 : land.ground[w]) }),
    );
    ground.position.y = -1;
    // the tree line: up to about 7 degrees over the horizon, a third of the way into the haze
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(90, 90, 14, 40, 1, true),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(land.band[w]).lerp(fog, 0.35), side: THREE.BackSide }),
    );
    band.position.y = 5;
    sc.add(ground, band);
    return sc;
  }

  setMode(mode, world = this.world, rain = this.rain) {
    this.mode = mode;
    this.world = world;
    this.rain = !!rain;
    const m = (this.base = this.modeTable(mode, world, this.rain));
    const night = mode === 'night';
    // F-64: no sun disc when it is grey, and the fog colour is the whole sky
    const overcast = this.rain || mode === 'grey';
    // F-67: the clouded sky takes day and dusk, dry and wet; grey and night keep theirs
    const table = skyTable(mode, world, this.rain);
    this.dome.set(table, m.fog, night ? this.sunDir : sunVector(m));
    this.nightSky.visible = night;
    if (night) this.setNightSky(this.nightSky, m, this.rain);
    // the stars and the moon are behind the cloud in the rain
    for (const c of this.nightSky.children.slice(1)) c.visible = !this.rain;
    if (!night) {
      this.sunDir.copy(sunVector(m));
      if (mode === 'dusk') this.sunDir.y = Math.max(this.sunDir.y, 0.12);
    } else {
      this.sunDir.set(-0.45, 0.6, -0.65).normalize(); // moon light
    }
    this.sun.color.set(m.sun);
    this.sun.intensity = m.sunI;
    this.sun.castShadow = CONFIG.shadows && !night && !overcast; // overcast: no hard shadows
    this.hemi.color.set(m.hemiSky);
    this.hemi.groundColor.set(m.hemiGround);
    this.hemi.intensity = m.hemiI;
    this.scene.fog.color.set(m.fog);
    this.scene.fog.near = m.fogNear;
    this.scene.fog.far = m.fogFar;
    this.scene.background = night ? new THREE.Color(0x010204) : !table ? new THREE.Color(m.fog) : null;
    this.scene.environment = this.envFor(mode, world, this.rain);
    this.scene.environmentIntensity = m.envI;
    this.renderer.toneMappingExposure = m.exposure;
    this.bloomStrength = m.bloom;
    this.exposure = m.exposure;
  }

  /** F-24: rain on or off re-applies the current time of day, wet or dry. */
  setRain(on) {
    this.rain = !!on;
    if (this.mode) this.setMode(this.mode, this.world, this.rain);
  }

  /** Switching the world re-applies the current time of day in it (F-48). */
  setWorld(world) {
    this.world = world;
    if (this.mode) this.setMode(this.mode, world);
  }

  update(focus, time = 0, s = 0) {
    this.nightSky.children[0].material.uniforms.uOn.value.z = greenGlowAt(s);
    // shadow camera follows the player, snapped to texel grid to avoid shimmer
    const texel = 140 / 2048;
    const fx = Math.round(focus.x / texel) * texel;
    const fz = Math.round(focus.z / texel) * texel;
    this.sun.target.position.set(fx, 0, fz);
    this.sun.position.set(fx + this.sunDir.x * 300, this.sunDir.y * 300, fz + this.sunDir.z * 300);
    this.nightSky.position.set(focus.x, 0, focus.z);
    this.dome.mesh.position.set(focus.x, 0, focus.z);
    this.dome.tick(time);
  }
}
