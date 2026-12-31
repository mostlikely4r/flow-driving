// F-48 far skies, build C: the clouds' shade in every lit material. It dims the sun's direct light and
// nothing else. All of them share these uniforms; with `uCloudK` at 0 nothing is looked up.
import * as THREE from 'three';
import { CLOUD, cloudMap, cloudDrift, cloudLight } from './clouds.js';

const U = { uCloud: { value: null }, uCloudAt: { value: new THREE.Vector2() }, uCloudK: { value: 0 } };

const HEAD = `
uniform sampler2D uCloud;
uniform vec2 uCloudAt;
uniform float uCloudK;
`;
const LOOK = `
float cloudSun = 1.;
if (uCloudK > 0.) {
  vec3 cloudP = cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition;
  cloudSun -= uCloudK * ${(1 - CLOUD.dark).toFixed(2)} * textureLod(uCloud, (cloudP.xz + uCloudAt) / ${CLOUD.tile.toFixed(1)}, 0.).r;
}
`;
const INFO = 'getDirectionalLightInfo( directionalLight, directLight );';
const LIGHTS = LOOK + THREE.ShaderChunk.lights_fragment_begin.replace(INFO, `${INFO}\n\t\tdirectLight.color *= cloudSun;`);

function shade(sh) {
  if (sh.uniforms.uCloud) return; // (a material that wraps another's comes by twice)
  Object.assign(sh.uniforms, U);
  sh.fragmentShader = HEAD + sh.fragmentShader.replace('#include <lights_fragment_begin>', LIGHTS);
}

// Every lit material here is a MeshStandardMaterial or a MeshPhysicalMaterial. Whatever one of them
// sets as its own onBeforeCompile runs first; the shade is added after it.
const plain = (sh) => shade(sh);
Object.defineProperty(THREE.MeshStandardMaterial.prototype, 'onBeforeCompile', {
  configurable: true,
  get() {
    return this._shaded || plain;
  },
  set(own) {
    const f = function (sh, renderer) {
      own.call(this, sh, renderer);
      shade(sh);
    };
    f.toString = () => own.toString(); // (three tells programs apart by it)
    this._shaded = f;
  },
});

export class CloudShade {
  constructor(seed) {
    this.map = cloudMap(seed);
    const tex = new THREE.DataTexture(Uint8Array.from(this.map, (v) => Math.round(v * 255)), CLOUD.n, CLOUD.n, THREE.RedFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    U.uCloud.value = tex;
    this.k = 0;
  }

  /** `on`: a dry day in the far land. It fades in seconds, or is there at once with `now`. Gives the sun's share at your place. */
  update(on, dt, time, shift, p, now = false) {
    const to = on ? 1 : 0;
    this.k = now ? to : this.k + Math.max(-dt / 4, Math.min(dt / 4, to - this.k));
    U.uCloudK.value = this.k;
    const d = cloudDrift(time);
    U.uCloudAt.value.set(d.x - (shift.x % CLOUD.tile), d.z - (shift.z % CLOUD.tile));
    return this.k ? 1 - this.k * (1 - cloudLight(this.map, p.x - shift.x, p.z - shift.z, time)) : 1;
  }
}
