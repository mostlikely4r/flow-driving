// F-70 crash test: the driver's seat. The inside of the car as src/main.js draws it (that code is not a
// module of its own, so what you can see from the seat is repeated here), with its three mirrors and a
// windscreen that can crack. Same frame as a car body: +z forward, +x left.
import * as THREE from 'three';
import { createWipers } from '../../src/wipers.js';

export function makeSeat(layers) {
  const g = new THREE.Group();
  const M = (color, roughness) => new THREE.MeshStandardMaterial({ color, roughness });
  const dark = M(0x18191b, 0.85), soft = M(0x232427, 0.95), lining = M(0x45464a, 1), fabric = M(0x2b2c30, 1);
  const box = (w, h, d, x, y, z, m, rx = 0) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); q.rotation.x = rx; g.add(q); return q; };
  const beam = (a, b, w, d, m) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), q = new THREE.Mesh(new THREE.BoxGeometry(w, A.distanceTo(B), d), m);
    q.position.copy(A).add(B).multiplyScalar(0.5);
    q.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize());
    g.add(q);
  };
  box(1.76, 0.6, 0.6, 0, 0.69, 1.08, soft);
  box(1.7, 0.04, 0.4, 0, 0.995, 1.15, dark, 0.12);
  box(0.5, 0.06, 0.2, 0.37, 1.04, 0.86, dark);
  box(1.6, 0.06, 0.2, 0, 1.405, 0.5, dark);
  box(1.7, 0.04, 2.6, 0, 0.32, -0.1, dark);
  box(1.62, 0.02, 2.62, 0, 1.42, -0.69, lining);
  for (const s of [1, -1]) {
    beam([s * 0.76, 1.0, 1.26], [s * 0.67, 1.42, 0.42], 0.07, 0.1, dark);
    beam([s * 0.84, 0.95, -0.85], [s * 0.76, 1.42, -0.8], 0.06, 0.16, soft);
    box(0.1, 0.42, 2.3, s * 0.86, 0.75, 0.1, soft);
    box(0.14, 0.05, 2.3, s * 0.84, 0.97, 0.1, dark);
    box(0.5, 0.12, 0.52, s * 0.37, 0.5, -0.2, fabric);
    box(0.5, s > 0 ? 0.5 : 0.62, 0.12, s * 0.37, s > 0 ? 0.8 : 0.86, -0.52, fabric, -0.2);
    if (s < 0) box(0.26, 0.17, 0.1, s * 0.37, 1.27, -0.62, fabric, -0.1);
    box(0.1, 0.42, 1.0, s * 0.86, 0.75, -1.45, soft);
    box(0.14, 0.05, 1.45, s * 0.84, 0.97, -1.68, dark);
    box(0.1, 0.42, 0.45, s * 0.84, 0.75, -2.18, soft);
    beam([s * 0.84, 0.96, -1.95], [s * 0.74, 1.42, -1.9], 0.05, 0.09, soft);
    beam([s * 0.82, 0.96, -2.3], [s * 0.72, 1.42, -2.08], 0.07, 0.16, dark);
  }
  box(1.34, 0.58, 0.13, 0, 0.84, -1.68, fabric, -0.22);
  box(1.46, 0.06, 0.12, 0, 0.98, -2.33, dark);
  box(1.4, 0.07, 0.1, 0, 1.4, -2.04, dark);
  box(1.5, 0.4, 0.06, 0, 0.78, -2.36, soft);
  // the instruments
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const d = c.getContext('2d'), tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.13), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.9, roughness: 0.4 }));
  panel.position.set(0.37, 0.955, 0.765);
  panel.rotation.set(0.3, Math.PI, 0);
  g.add(panel);
  let shown = '';
  const dash = (kmh, blinkL, blinkR, dead) => {
    const key = `${kmh}|${blinkL}|${blinkR}|${dead}`;
    if (key === shown) return;
    shown = key;
    d.fillStyle = '#050607'; d.fillRect(0, 0, 512, 160);
    d.textAlign = 'center'; d.font = '600 88px "Segoe UI", Arial';
    d.fillStyle = '#e9edef'; d.fillText(kmh, 256, 104);
    d.font = '22px "Segoe UI", Arial'; d.fillStyle = '#8a9498'; d.fillText('km/h', 256, 140);
    for (const [on, x, s] of [[blinkL, 92, -1], [blinkR, 420, 1]]) {
      d.fillStyle = on ? '#35e06a' : '#0f1a13';
      d.beginPath(); d.moveTo(x + s * 26, 40); d.lineTo(x - s * 4, 18); d.lineTo(x - s * 4, 62); d.fill(); d.fillRect(x - s * 4 - (s > 0 ? 22 : 0), 31, 22, 18);
    }
    if (dead) { d.fillStyle = '#ff5a2a'; d.font = '700 26px Arial'; d.fillText('!', 78, 118); d.fillText('−  +', 432, 118); d.strokeStyle = '#ff5a2a'; d.lineWidth = 3; d.strokeRect(398, 96, 68, 30); d.beginPath(); d.arc(78, 109, 18, 0, 7); d.stroke(); }
    tex.needsUpdate = true;
  };
  // the wheel
  const wheel = new THREE.Group(), col = new THREE.Group();
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.022, 10, 36), dark));
  for (const a of [Math.PI / 2 + 0.05, -Math.PI / 6, Math.PI + Math.PI / 6]) { const q = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.03, 0.015), dark); q.position.set(Math.cos(a) * 0.09, Math.sin(a) * 0.09 - 0.01, 0); q.rotation.z = a; wheel.add(q); }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 16), dark);
  hub.rotation.x = Math.PI / 2; wheel.add(hub);
  col.position.set(0.37, 0.78, 0.5); col.rotation.set(0.45, Math.PI, 0); col.add(wheel); g.add(col);
  const wipers = createWipers();
  g.add(wipers.group);

  // the cracked windscreen, just inside the glass
  const A = new THREE.Vector3(0, 1.005, 1.245), B = new THREE.Vector3(0, 1.4, 0.47), up = B.clone().sub(A).normalize(), out = new THREE.Vector3(1, 0, 0).cross(up).normalize();
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.42, A.distanceTo(B)), new THREE.MeshStandardMaterial({ map: cracks(), transparent: true, depthWrite: false, roughness: 0.35, side: THREE.DoubleSide, fog: false }));
  screen.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), up, out));
  screen.position.copy(A).add(B).multiplyScalar(0.5).addScaledVector(out, -0.012);
  screen.renderOrder = 19;
  screen.visible = false;
  g.add(screen);

  // mirrors
  const mirrors = {};
  const frame = M(0x151617, 0.7);
  const add = (name, w, h, fov, pos, yaw, pitch, at, rot, size, self) => {
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 2 }), cam = new THREE.PerspectiveCamera(fov, w / h, 0.3, 650);
    cam.position.set(...pos); cam.rotation.set(pitch, yaw, 0, 'YXZ');
    cam.layers.set(layers.world); cam.layers.enable(layers.mirror);
    if (self) cam.layers.enable(layers.self);
    const geo = new THREE.PlaneGeometry(...size), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    const glass = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: rt.texture, fog: false }));
    glass.position.set(...at); glass.rotation.set(...rot);
    const back = new THREE.Mesh(new THREE.BoxGeometry(size[0] + 0.02, size[1] + 0.012, 0.03), frame);
    back.position.set(at[0], at[1], at[2] + 0.018); back.rotation.copy(glass.rotation);
    g.add(glass, back);
    mirrors[name] = { rt, cam };
  };
  add('rear', 640, 188, 15, [0, 1.36, 0.3], 0, -0.035, [0, 1.33, 0.6], [0.04, Math.PI - 0.2, 0], [0.25, 0.073], false);
  add('left', 320, 220, 21, [1.02, 1.03, 1.12], -0.24, -0.04, [0.99, 1.01, 1.088], [0, Math.PI + 0.12, 0], [0.17, 0.095], true);
  add('right', 320, 220, 27, [-1.02, 1.03, 1.12], 0.29, -0.04, [-0.99, 1.01, 1.088], [0, Math.PI - 0.12, 0], [0.17, 0.095], true);
  g.traverse((o) => o.layers.set(layers.seat));
  return { group: g, wheel, wipers, dash, screen, mirrors };
}

/** Cracks in laminated glass: rays from one spot, joined by short crooked pieces. */
function cracks() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 640;
  const g = c.getContext('2d');
  let s = 91;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const X = 640, Y = 330, rays = [];
  for (let i = 0; i < 17; i++) {
    let a = (i / 17) * 6.283 + (r() - 0.5) * 0.3, x = X, y = Y;
    const p = [[x, y]], far = 160 + r() * r() * 620;
    for (let q = 0; q < far;) { const d = 14 + r() * 34; q += d; a += (r() - 0.5) * 0.22; x += Math.cos(a) * d; y += Math.sin(a) * d; p.push([x, y]); }
    rays.push(p);
  }
  const line = (a, b, w, al) => { for (const [o, col] of [[1.2, `rgba(20,24,26,${al * 0.7})`], [0, `rgba(226,234,236,${al})`]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(a[0] + o, a[1] + o); g.lineTo(b[0] + o, b[1] + o); g.stroke(); } };
  for (const p of rays) for (let i = 1; i < p.length; i++) line(p[i - 1], p[i], Math.max(1.1, 3 - i * 0.1), Math.max(0.4, 0.95 - i * 0.03));
  for (let k = 1; k < 9; k++) for (let i = 0; i < rays.length; i++) { const a = rays[i][k], b = rays[(i + 1) % rays.length][k]; if (a && b && r() < 0.95 - k * 0.09) line(a, b, 1.6, 0.85 - k * 0.06); }
  const h = g.createRadialGradient(X, Y, 0, X, Y, 46);
  h.addColorStop(0, 'rgba(232,238,238,.75)'); h.addColorStop(0.5, 'rgba(220,228,228,.28)'); h.addColorStop(1, 'rgba(220,228,228,0)');
  g.fillStyle = h; g.fillRect(X - 50, Y - 50, 100, 100);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
