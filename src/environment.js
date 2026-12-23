// Sky, sun/moon, fog, ambient light and reflections for day / dusk / night.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { CONFIG } from './config.js';
import { mulberry32 } from './util.js';
import { SkyDome, skyTable } from './skyDome.js';

const MODES = {
  day: {
    elevation: 36, azimuth: 205, turbidity: 7, rayleigh: 1.4, mie: 0.006, mieG: 0.8,
    sun: 0xfff1dc, sunI: 3.0, hemiSky: 0xbcd3f0, hemiGround: 0x56603e, hemiI: 1.05,
    fog: 0xc3cfd9, fogNear: 250, fogFar: 3600, exposure: 0.62, bloom: 0.12, envI: 0.9,
  },
  dusk: {
    elevation: 2.5, azimuth: 290, turbidity: 9, rayleigh: 2.8, mie: 0.01, mieG: 0.85,
    sun: 0xffa060, sunI: 1.5, hemiSky: 0x5c6a8f, hemiGround: 0x2c2a22, hemiI: 0.45,
    fog: 0x8a7e86, fogNear: 200, fogFar: 3000, exposure: 0.75, bloom: 0.35, envI: 0.6,
  },
  /**
   * F-64: a dry overcast day — the A12 in November, which is most of the year.
   * No sun disc and no shadows: the sky is one flat grey and it is the same grey
   * as the haze, so the horizon dissolves instead of cutting a line across it.
   * Daylight, so the limit and the lights stay those of `day`.
   */
  grey: {
    elevation: 62, azimuth: 200, turbidity: 20, rayleigh: 0.45, mie: 0.025, mieG: 0.55,
    sun: 0xd8dde3, sunI: 0.7, hemiSky: 0xa9b1ba, hemiGround: 0x4b4f47, hemiI: 1.25,
    fog: 0xaeb6bb, fogNear: 200, fogFar: 2800, exposure: 0.58, bloom: 0.08, envI: 0.8,
  },
  night: {
    sun: 0x8ea6e0, sunI: 0.06, hemiSky: 0x1d2742, hemiGround: 0x0b0c0a, hemiI: 0.055,
    fog: 0x030408, fogNear: 60, fogFar: 2600, exposure: 1.0, bloom: 0.75, envI: 0.12,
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
    turbidity: 4.5, rayleigh: 1.15, mie: 0.005, sun: 0xfff7e6, sunI: 3.1,
    hemiSky: 0xaad2f6, hemiGround: 0x6d8346, hemiI: 1.18,
    fog: 0xd2e6f2, fogNear: 330, fogFar: 4200, exposure: 0.66, bloom: 0.1, envI: 1.0,
  },
  dusk: {
    turbidity: 7.5, hemiSky: 0x6d80aa, hemiGround: 0x34392a, hemiI: 0.5,
    fog: 0x9aa4ae, fogNear: 240, fogFar: 3400, exposure: 0.78,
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
    turbidity: 20, rayleigh: 0.45, mie: 0.025, mieG: 0.55, elevation: 30,
    sun: 0xd8dde3, sunI: 0.75, hemiSky: 0xa9b1ba, hemiGround: 0x4b4f47, hemiI: 1.2,
    fog: 0x9ba3aa, envI: 0.75, bloom: 0.1,
  },
  dusk: {
    turbidity: 18, rayleigh: 1.1, mie: 0.02, sun: 0xc8a088, sunI: 0.45,
    hemiSky: 0x4d5263, hemiGround: 0x22231e, hemiI: 0.42, fog: 0x55555c, envI: 0.5,
  },
  night: { fog: 0x05060a, hemiI: 0.03 },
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

export class Environment {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = CONFIG.shadows;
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

    this.sky = new Sky();
    this.sky.scale.setScalar(4500);
    this.sky.material.depthWrite = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky);

    this.nightSky = this.makeNightSky();
    scene.add(this.nightSky);

    // F-67: the clouded sky (the old Sky stays for ?look=old, grey and night)
    this.dome = CONFIG.look === 'old' ? null : new SkyDome(CONFIG.seed);
    if (this.dome) scene.add(this.dome.mesh);

    scene.fog = new THREE.Fog(0xffffff, 200, 3000);
    this.mode = null;
    this.world = CONFIG.world;
    this.rain = false;
    this.envCache = {};
  }

  makeNightSky() {
    const g = new THREE.Group();
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(4000, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {},
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
        fragmentShader: `varying vec3 vDir; void main(){
          float h = vDir.y;
          vec3 zen = vec3(0.002,0.003,0.009);
          vec3 hor = vec3(0.012,0.011,0.013);  // a faint town glow on the horizon
          vec3 c = mix(hor, zen, smoothstep(-0.02, 0.3, h));
          c += vec3(0.012,0.008,0.004) * exp(-max(h,0.0)*22.0);
          if (h < 0.0) c = vec3(0.004,0.004,0.005);
          gl_FragColor = vec4(c,1.0);
        }`,
      }),
    );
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

  /** The mode's numbers for a world (F-48 lays PROMISED over MODES). */
  modeTable(mode, world, rain = false) {
    const m = world === 'promised' ? { ...MODES[mode], ...PROMISED[mode] } : MODES[mode];
    if (!rain) return m;
    const w = { ...m, ...WET[mode] };
    w.fogNear = m.fogNear * WET_FOG_NEAR;
    w.fogFar = m.fogFar * WET_FOG_FAR;
    w.exposure = m.exposure * WET_EXPOSURE;
    return w;
  }

  envFor(mode, world = this.world, rain = this.rain) {
    const key = `${mode}:${world}:${rain ? 'wet' : 'dry'}`;
    if (this.envCache[key]) return this.envCache[key];
    const m = this.modeTable(mode, world, rain);
    const sc = new THREE.Scene();
    if (this.dome) {
      const rt = this.pmrem.fromScene(this.envScene(sc, mode, world, rain, m), 0.02);
      this.envCache[key] = rt.texture;
      return rt.texture;
    }
    if (mode === 'night') {
      const ns = this.makeNightSky();
      ns.scale.setScalar(0.02);
      if (rain) ns.children[1].visible = false; // no stars through the cloud
      sc.add(ns);
    } else if (rain || mode === 'grey') {
      // overcast: an even grey dome, a little lighter overhead (F-64: dry grey too)
      sc.add(new THREE.Mesh(new THREE.SphereGeometry(100, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(m.fog).multiplyScalar(1.1), side: THREE.BackSide })));
    } else {
      const sky = new Sky();
      sky.scale.setScalar(100);
      this.applySkyUniforms(sky, m);
      sc.add(sky);
      // a darkish ground plane so reflections have a horizon
      const green = world === 'promised';
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(400, 400),
        new THREE.MeshBasicMaterial({ color: mode === 'day' ? (green ? 0x5f8046 : 0x4b5a3a) : 0x1c1c18 }),
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -1;
      sc.add(ground);
    }
    const rt = this.pmrem.fromScene(sc, 0.02);
    this.envCache[key] = rt.texture;
    return rt.texture;
  }

  /** F-67: the reflection scene: the same sky as overhead (frozen), the ground and a tree line. */
  envScene(sc, mode, world, rain, m) {
    const table = skyTable(mode, world, rain);
    if (table) sc.add(this.dome.envMesh(table, m.fog, sunVector(m)));
    else if (mode === 'night') {
      const ns = this.makeNightSky();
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

  applySkyUniforms(sky, m) {
    const u = sky.material.uniforms;
    u.turbidity.value = m.turbidity;
    u.rayleigh.value = m.rayleigh;
    u.mieCoefficient.value = m.mie;
    u.mieDirectionalG.value = m.mieG;
    const phi = THREE.MathUtils.degToRad(90 - m.elevation);
    const theta = THREE.MathUtils.degToRad(m.azimuth);
    const v = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
    u.sunPosition.value.copy(v);
    return v;
  }

  setMode(mode, world = this.world, rain = this.rain) {
    this.mode = mode;
    this.world = world;
    this.rain = !!rain;
    const m = this.modeTable(mode, world, this.rain);
    const night = mode === 'night';
    // F-64: no sun disc when it is grey, and the fog colour is the whole sky
    const overcast = this.rain || mode === 'grey';
    // in the rain the day sky is an even overcast grey: the background is the fog colour
    this.sky.visible = !night && !overcast;
    // F-67: the clouded sky takes over day and dusk, dry and wet; grey and night stay
    const table = this.dome ? skyTable(mode, world, this.rain) : null;
    if (this.dome) {
      this.dome.set(table, m.fog, night ? this.sunDir : sunVector(m));
      if (table) this.sky.visible = false;
    }
    this.nightSky.visible = night;
    // the stars and the moon are behind the cloud in the rain
    for (const c of this.nightSky.children.slice(1)) c.visible = !this.rain;
    if (!night) {
      this.sunDir.copy(this.applySkyUniforms(this.sky, m));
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
    this.scene.background = night ? new THREE.Color(0x010204) : overcast && !table ? new THREE.Color(m.fog) : null;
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

  update(focus, time = 0) {
    // shadow camera follows the player, snapped to texel grid to avoid shimmer
    const texel = 140 / 2048;
    const fx = Math.round(focus.x / texel) * texel;
    const fz = Math.round(focus.z / texel) * texel;
    this.sun.target.position.set(fx, 0, fz);
    this.sun.position.set(fx + this.sunDir.x * 300, this.sunDir.y * 300, fz + this.sunDir.z * 300);
    this.sky.position.set(focus.x, 0, focus.z);
    this.nightSky.position.set(focus.x, 0, focus.z);
    if (this.dome) {
      this.dome.mesh.position.set(focus.x, 0, focus.z);
      this.dome.tick(time);
    }
  }
}
