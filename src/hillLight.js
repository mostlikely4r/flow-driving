// F-48 nroad, build D: the light on you while you drive through the hill. No white-out, that belongs
// to the tunnel: the sky's light closes in and opens again, your eye opens up a little, and the lamps
// of the ceiling slide over the dashboard. Everything follows from where you are, never from a clock.
import * as THREE from 'three';
import { LAMP_L, LAMP_EVERY, LAMP_Y } from './futureHill.js';

const lerp = (a, b, t) => a + (b - a) * t;

export class HillLight {
  /** `cabins`: the seats of your car, today's and the future's; their dashboards take the lamps. */
  constructor({ scene, renderer, env, cabins }) {
    Object.assign(this, { scene, renderer, env });
    this.on = false;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
      uniforms: { uHill: { value: new THREE.Matrix4() }, uFwd: { value: 1 }, uK: { value: 0 } },
      vertexShader: `uniform mat4 uHill; varying vec3 vP, vN;
        void main(){
          vec4 w = modelMatrix * vec4(position, 1.0);
          vP = (uHill * w).xyz;
          vN = mat3(uHill) * mat3(modelMatrix) * normal;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      // (a lamp shines in through the windscreen: from ahead of you, until the roof is in its way)
      fragmentShader: `uniform float uFwd, uK; varying vec3 vP, vN;
        void main(){
          vec3 n = normalize(vN);
          float s = 0.0, k0 = floor(vP.z / ${LAMP_EVERY.toFixed(1)});
          for (int i = -1; i <= 1; i++) {
            float z = (k0 + float(i) + 0.5) * ${LAMP_EVERY.toFixed(1)};
            for (int j = 0; j < 2; j++) {
              vec3 d = vec3((j == 0 ? ${LAMP_L[0].toFixed(2)} : ${LAMP_L[1].toFixed(2)}) * sign(vP.x), ${LAMP_Y.toFixed(2)}, z) - vP;
              float r = length(d);
              s += max(0.0, dot(d, n) / r) * smoothstep(0.1, 0.45, d.z * uFwd) * exp(-max(0.0, d.z * uFwd - 0.45) * 0.75) * 9.0 / (r * r);
            }
          }
          gl_FragColor = vec4(vec3(1.0, 0.9, 0.72) * s * uK, 1.0);
        }`,
    });
    this.sheets = [];
    for (const cabin of cabins) {
      const dash = [];
      cabin.traverse((o) => {
        if (o.isMesh && o.parent === cabin && o.geometry.type === 'BoxGeometry' && o.position.z > 0.8 && o.position.y > 0.6 && o.position.y < 1.06 && Math.abs(o.position.x) < 0.5) dash.push(o);
      });
      for (const o of dash) {
        const m = new THREE.Mesh(o.geometry, this.mat);
        m.layers.mask = o.layers.mask;
        m.visible = false;
        o.add(m);
        this.sheets.push(m);
      }
    }
  }

  /** `k`: how far you are inside (0 to 1); `hill`: the FutureHill; `yaw`: the way you look along it. */
  update(k, hill, yaw) {
    const on = k > 0 && !!hill;
    if (!on && !this.on) return;
    if (on !== this.on) for (const m of this.sheets) m.visible = on;
    this.on = on;
    const { env } = this, m = env.base;
    env.hemi.intensity = m.hemiI * lerp(1, 0.5, on ? k : 0);
    this.scene.environmentIntensity = m.envI * lerp(1, 0.45, on ? k : 0);
    this.renderer.toneMappingExposure = m.exposure * lerp(1, 1.3, on ? k : 0);
    if (!on) return;
    this.mat.uniforms.uHill.value.copy(hill.group.matrixWorld).invert();
    this.mat.uniforms.uFwd.value = Math.cos(yaw - hill.group.rotation.y) < 0 ? -1 : 1;
    this.mat.uniforms.uK.value = 1.1 * k;
  }
}
