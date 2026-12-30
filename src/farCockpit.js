// F-48 slice 2A: the seat of your car in the far land, as mockups/F-48-future-cars.html draws it:
// pale blocks, two ochre grips on a column instead of a wheel, one long strip of figures under the
// windscreen, a small screen beside the column, and glass overhead with a dark tint.
//
// What you look past stays where it is in your own car: the eye, the mirrors, the top of the dash and
// the windscreen's frame. So the view over the bonnet, the wipers and the drops are the same in both.
import * as THREE from 'three';

const W = 1024, H = 192, STRIP = 112; // the canvas: the strip on top, the small screen under it
const LIT = '#ffb43c', DIM = '#4a3413', COLD = '#8fe0d0';

/** `draw(st)` writes the screens; `grips` turns with the steering. */
export function makeFarCockpit() {
  const group = new THREE.Group(), grips = new THREE.Group();
  const mat = (color, roughness = 0.9) => new THREE.MeshStandardMaterial({ color, roughness });
  const pale = mat(0x77705f, 1), shade = mat(0x4a463d, 1), edge = mat(0x1f1e21, 0.8), ochre = mat(0xb07a2c, 0.75), cloth = mat(0x8a6236, 1), floor = mat(0x2c2b30, 1);
  const box = (w, h, d, x, y, z, m, rx = 0, to = group) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx;
    to.add(mesh);
    return mesh;
  };
  const up = new THREE.Vector3(0, 1, 0);
  const beam = (a, b, w, d, m, to = group) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, A.distanceTo(B), d), m);
    mesh.quaternion.setFromUnitVectors(up, B.clone().sub(A).normalize());
    mesh.position.copy(A.add(B).multiplyScalar(0.5));
    to.add(mesh);
  };

  // ---- the dash: stepped blocks, no higher than today's
  box(1.76, 0.5, 0.5, 0, 0.62, 1.13, shade);
  box(1.7, 0.04, 0.4, 0, 0.995, 1.15, shade, 0.12);
  box(1.72, 0.12, 0.16, 0, 0.8, 0.85, pale);
  box(1.6, 0.13, 0.1, 0, 0.935, 0.85, edge, 0.3); // behind the strip
  for (const x of [-0.72, -0.44, -0.16]) box(0.25, 0.16, 0.05, x, 0.65, 0.86, pale); // lockers

  // ---- the screens: one canvas, two windows on it
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d'), tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const glass = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.95, roughness: 0.4 });
  const pane = (w, h, u0, v0, u1, v1, x, y, z, rx) => {
    const geo = new THREE.PlaneGeometry(w, h), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    const mesh = new THREE.Mesh(geo, glass);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, Math.PI, 0);
    group.add(mesh);
  };
  // (centred before you, and on towards the middle of the car)
  pane(1.0, 0.109, 0, 1 - STRIP / H, 1, 1, 0.26, 0.955, 0.79, 0.3);
  pane(0.2, 0.0625, 0, 0, 0.25, 80 / H, 0.0, 0.8, 0.765, 0.15);
  box(0.23, 0.085, 0.03, 0.0, 0.797, 0.784, edge, 0.15);

  // ---- the column and its two grips
  const col = new THREE.Group();
  col.position.set(0.37, 0.8, 0.5);
  col.rotation.set(0.45, Math.PI, 0);
  box(0.11, 0.1, 0.34, 0, -0.02, -0.19, pale, 0, col);
  box(0.12, 0.09, 0.05, 0, 0, 0, edge, 0, grips);
  for (const s of [1, -1]) {
    beam([s * 0.05, -0.015, 0], [s * 0.15, -0.045, 0], 0.03, 0.03, edge, grips);
    const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.115, 4, 12), ochre);
    grip.position.set(s * 0.163, 0.012, 0.012);
    grip.rotation.set(0.25, 0, s * 0.18);
    grips.add(grip);
    box(0.03, 0.022, 0.02, s * 0.15, 0.09, 0.02, edge, 0, grips); // a button for the thumb
  }
  col.add(grips);
  group.add(col);

  // ---- the frame round the glass
  for (const s of [1, -1]) {
    beam([s * 0.76, 1.0, 1.26], [s * 0.67, 1.42, 0.42], 0.055, 0.08, pale); // the windscreen's edge, where it always was
    beam([s * 0.84, 0.95, -0.85], [s * 0.72, 1.44, -0.8], 0.05, 0.1, pale);
    beam([s * 0.82, 0.96, -2.3], [s * 0.7, 1.43, -2.1], 0.06, 0.1, pale);
    beam([s * 0.67, 1.42, 0.42], [s * 0.7, 1.44, -2.1], 0.022, 0.022, pale); // the roof's edge
    box(0.1, 0.42, 3.4, s * 0.86, 0.75, -0.45, pale);
    box(0.13, 0.05, 3.5, s * 0.84, 0.97, -0.5, shade);
    box(0.05, 0.05, 0.42, s * 0.79, 0.86, 0.05, ochre); // arm rest
    box(0.16, 0.38, 0.55, s * 0.72, 0.8, -2.05, shade);
  }
  box(1.4, 0.014, 0.03, 0, 1.418, 0.44, pale); // the one thin bar across
  box(1.42, 0.03, 0.06, 0, 1.44, -0.8, pale);
  box(1.4, 0.05, 0.08, 0, 1.42, -2.08, pale);
  box(1.46, 0.06, 0.12, 0, 0.98, -2.33, shade);
  box(1.5, 0.4, 0.06, 0, 0.78, -2.36, shade);
  group.add(roofGlass());

  // ---- floor, seats, boot
  box(1.7, 0.04, 2.6, 0, 0.32, -0.1, floor);
  for (const s of [1, -1]) {
    const mine = s > 0; // (no headrest: your head is in it)
    box(0.52, 0.14, 0.54, s * 0.37, 0.5, -0.2, cloth);
    box(0.52, mine ? 0.5 : 0.64, 0.13, s * 0.37, mine ? 0.8 : 0.87, -0.52, cloth, -0.2);
    if (!mine) box(0.3, 0.15, 0.1, s * 0.37, 1.27, -0.62, cloth, -0.1);
  }
  box(0.2, 0.2, 0.7, 0, 0.45, 0.05, pale);
  box(1.34, 0.14, 0.5, 0, 0.52, -1.38, cloth);
  box(1.34, 0.56, 0.13, 0, 0.83, -1.68, cloth, -0.22);
  for (const x of [0.4, -0.4]) box(0.3, 0.12, 0.09, x, 1.17, -1.78, cloth, -0.12);
  box(1.4, 0.04, 0.55, 0, 0.94, -2.05, floor);

  // ---------------------------------------------------------------- the figures
  // seven bars a digit: a b c d e f g
  const BARS = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f];
  function digits(text, n, x, y, h, color) {
    const w = h * 0.52, t = h * 0.13, q = t * 0.6;
    const bar = (x0, y0, x1, y1, on) => {
      g.strokeStyle = on ? color : 'rgba(255,190,90,.07)';
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    };
    g.lineWidth = t;
    g.lineCap = 'butt';
    [...String(text).padStart(n)].forEach((c, i) => {
      const m = c === '-' ? 0x40 : c === ' ' ? 0 : BARS[+c] ?? 0, a = x + i * (w + t * 1.9), b = a + w, k = y + h / 2, z = y + h;
      bar(a + q, y, b - q, y, m & 1);
      bar(b, y + q, b, k - q, m & 2);
      bar(b, k + q, b, z - q, m & 4);
      bar(a + q, z, b - q, z, m & 8);
      bar(a, k + q, a, z - q, m & 16);
      bar(a, y + q, a, k - q, m & 32);
      bar(a + q, k, b - q, k, m & 64);
    });
    return x + n * (w + t * 1.9);
  }
  const label = (text, x, y, color, px = 22, align = 'left') => {
    g.fillStyle = color;
    g.font = `600 ${px}px Arial`;
    g.textAlign = align;
    g.fillText(text, x, y);
  };
  const arrow = (x, way, on) => {
    g.fillStyle = on ? '#4dff86' : '#12301d';
    g.beginPath();
    g.moveTo(x, 56);
    g.lineTo(x - way * 44, 22);
    g.lineTo(x - way * 44, 90);
    g.fill();
  };

  /** `st`: { kmh, limit, gear, gap (s or null), cc: {on, has, set}, acc, left, right, high, over, rpm, night }. */
  function draw(st) {
    glass.emissiveIntensity = st.night ? 0.5 : 0.95; // (readable, and no glare in the dark)
    g.fillStyle = '#0a0806';
    g.fillRect(0, 0, W, H);
    g.textBaseline = 'middle';
    arrow(16, -1, st.left);
    arrow(W - 16, 1, st.right);
    // speed, large and straight before you (the strip's left part: +x is left)
    digits(Math.round(Math.abs(st.kmh)), 3, 190, 16, 80, LIT);
    label('km/h', 362, 88, LIT);
    // how hard the motor works, as a row of blocks
    for (let i = 0; i < 12; i++) {
      g.fillStyle = !st.over && i / 12 < st.rpm ? COLD : '#16211f';
      g.fillRect(362 + i * 13, 24, 9, 34);
    }
    // the limit, as the sign you know
    g.fillStyle = st.night ? '#8f8c84' : '#d8d5cb';
    g.strokeStyle = '#d2321f';
    g.lineWidth = 9;
    g.beginPath();
    g.arc(600, 56, 38, 0, 7);
    g.fill();
    g.stroke();
    label(String(st.limit), 600, 59, '#17130d', String(st.limit).length > 2 ? 34 : 42, 'center');
    if (st.over) { // (the lamps that come on when the engine is off)
      label('!', 706, 58, '#ff5a2a', 60, 'center');
      label('\u2212  +', 800, 58, '#ff5a2a', 40, 'center');
      g.strokeStyle = '#ff5a2a';
      g.lineWidth = 4;
      g.strokeRect(752, 32, 96, 50);
    } else {
      const c = st.cc.on ? '#5bea7a' : st.cc.has ? LIT : DIM;
      label(st.acc ? 'ACC' : 'CRUISE', 690, 26, c);
      digits(st.cc.has ? st.cc.set : '---', 3, 696, 46, 48, c);
      if (st.high) label('\u2261D', 868, 58, '#5a93ff', 40, 'center');
    }
    // the small screen: the gap ahead, and the gear
    const y = STRIP;
    label('GAP', 14, y + 20, COLD, 20);
    label(st.gap == null ? '\u2014' : `${st.gap.toFixed(1)} s`, 14, y + 54, st.gap != null && st.gap < 1 ? '#ff6a3a' : COLD, 38);
    label(st.gear, 242, y + 42, LIT, 50, 'right');
    tex.needsUpdate = true;
  }

  return { group, grips, draw };
}

/** The glass overhead: clear at the windscreen, darker further back, so the sky never dazzles. */
function roofGlass() {
  const st = [[1.4, 0.45, 0.66, 0.16], [1.43, 0.1, 0.67, 0.42], [1.45, -0.3, 0.69, 0.62], [1.45, -0.8, 0.7, 0.68], [1.43, -2.08, 0.7, 0.7]];
  const pos = [], col = [], idx = [];
  st.forEach(([y, z, w, a], i) => {
    for (const s of [1, -1]) {
      pos.push(s * w, y, z);
      col.push(0.035, 0.06, 0.075, a);
    }
    if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  mesh.renderOrder = 18; // (under the wipers' drops and the cracks)
  return mesh;
}
