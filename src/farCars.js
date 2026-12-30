// F-48 slice 2A: the future's passenger cars, as mockups/F-48-future-cars.html draws them.
//
// Only what is different about them lives here: their curves, their painting, their lamps and the
// few parts that stick out. carBody.js lofts, paints, lights and shades them like the other cars, so
// a future car is one draw too, on the same shader. Body keys are `far:` + the variant.
//
// Every place along the car is x, metres from the nose, and y, metres up, as in the drawings.
// The length and the width come from variants.js: gaps and contact stay true.
import * as THREE from 'three';

export const FAR_CARS = ['far:hatch', 'far:sedan', 'far:estate', 'far:suv'];
export const isFar = (body) => body.startsWith('far:');
/** The body key of a passenger variant in the far land (a caravan's tow car keeps today's body: 2B). */
export const farBody = (variant) => (FAR_CARS.includes(`far:${variant}`) ? `far:${variant}` : null);

const DARK = '#1b1b20', FRAME = '#0b0e10', SEAM = 'rgba(0,0,0,.7)';
const AMBER = ['#8d8648', '#4f4c25', '#23240f'];
export const BLUE = ['#5b8aa3', '#2c4c5c', '#101d23'];

// ---------------------------------------------------------------- the glass one-box: estate and SUV
// v is a share of the height above `lift`, u a share of the length (the drawing's own measure)
function oneBox({ len, H, lift, wr, open, plates, rep }) {
  const y = (v) => lift + v * (H - lift), at = (pts) => pts.map(([u, v]) => [u * len, y(v)]);
  return {
    H, wr, y0: lift + 0.2, a: 0.9, plates, rep,
    top: at([[0, 0.24], [0.027, 0.365], [0.128, 0.565], [0.26, 0.745], [0.39, 0.86], [0.6, 0.965], [0.75, 0.99], [0.936, 1], [0.99, 0.69], [1, 0.62]]),
    belt: at([[0, 0.22], [0.06, 0.35], [0.16, 0.42], [0.4, 0.47], [0.65, 0.53], [1, 0.5]]),
    plan: [[0, 0.93], [0.9, 0.985], [2.4, 1], [len - 0.7, 1], [len, 0.97]],
    nose: [lift + 0.1, lift + 0.75], tail: [lift + 0.15, lift + 1.1],
    hy: y(0.3225), ty: y(0.5425),
    cut: [0.45, 0.6, 1],
    arch: open ? [9, 9] : [0, 0],
    inset: open ? 0.13 : 0.25,
    mirror: [1.28, 1.03 + lift * 0.6, 0.66],
    paint(P) {
      const s = (pts) => at(pts), W = P.W;
      // everything above the waistline is glass, the roof too: a low line in front, a step up behind the front door
      P.glass('side', s([[0.03, 0.375], [0.03, 1.2], [1, 1.2], [0.988, 0.672], [0.65, 0.6], [0.6, 0.435], [0.35, 0.39], [0.16, 0.375]]), BLUE, y(0.38), y(1));
      for (const [a, b, w] of [[[0.16, 0.375], [0.128, 0.56], 0.02], [[0.35, 0.39], [0.392, 0.86], 0.035], [[0.65, 0.6], [0.6, 0.965], 0.02], [[0.68, 0.605], [0.632, 0.97], 0.02]]) {
        const k = (1.15 - a[1]) / (b[1] - a[1]); // (on over the roof as a hoop)
        P.line('side', s([a, [a[0] + (b[0] - a[0]) * k, 1.15]]), FRAME, w);
      }
      P.fill('side', s([[0.634, 0.43], [0.668, 0.545], [0.975, 0.6], [0.985, 0.485]]), FRAME, 0.3);
      P.glass('side', s([[0.645, 0.442], [0.672, 0.533], [0.972, 0.587], [0.98, 0.495]]), ['#2b4650', '#1a2c33', '#101d23'], y(0.44), y(0.59));
      P.line('side', s([[0.35, 0.39], [0.35, 0.17], [0.56, 0.17], [0.6, 0.435]]), SEAM, 0.012);
      P.fill('side', s([[0.37, 0.335], [0.37, 0.355], [0.41, 0.357], [0.41, 0.337]]), '#22282b', 0.3);
      P.glass('front', [[-W, y(0.385)], [-W, H + 0.1], [W, H + 0.1], [W, y(0.385)]], BLUE, y(0.38), y(1));
      P.line('front', [[-W, y(0.565)], [W, y(0.565)]], FRAME, 0.012);
      P.glass('rear', [[-W, y(0.675)], [-W, H + 0.1], [W, H + 0.1], [W, y(0.675)]], BLUE, y(0.6), y(1));
      P.fill('rear', [[-W * 0.4, y(0.48)], [-W * 0.4, y(0.605)], [W * 0.4, y(0.605)], [W * 0.4, y(0.48)]], '#182a31', 0.12);
      P.line('rear', [[-W, y(0.455)], [W, y(0.455)]], SEAM, 0.01);
      if (open) for (const [v, w] of [['side', len], ['front', W], ['rear', W]]) P.fill(v, [[v === 'side' ? 0 : -w, 0], [v === 'side' ? 0 : -w, y(0.2)], [w, y(0.2)], [w, 0]], DARK, 0.7);
    },
    lamps: (r) => ({
      F: [r('head', 0.5, 0, 0.36, 0.115, [[0.5, 0, 1]]), r('ind', 0.755, 0, 0.13, 0.115, [[0.755, 0, 0.8]])],
      R: [r('tail', 0.685, 0, 0.35, 0.19, [[0.62, 0, 0.8], [0.76, 0, 0.8]]), r('ind', 0.435, 0, 0.13, 0.19, [[0.435, 0, 0.85]])],
    }),
  };
}

const SPECS = {
  // ---------------------------------------------------------------- the orange wedge
  'far:hatch': {
    H: 1.47, wr: 0.31, y0: 0.2, a: 0.55,
    top: [[0, 0.58], [0.1, 0.65], [0.5, 0.82], [1.1, 1.13], [1.65, 1.34], [2.16, 1.44], [2.75, 1.47], [3.72, 1.45], [3.95, 1.12], [4.1, 0.84]],
    belt: [[0, 0.54], [0.5, 0.68], [1.2, 0.8], [2.2, 0.86], [4.1, 0.84]],
    plan: [[0, 0.95], [0.8, 1], [3.4, 1], [4.1, 0.97]],
    nose: [0.12, 0.8], tail: [0.15, 1.1],
    hy: 0.69, ty: 0.48,
    plates: [0.45, 0.54], rep: [1.45, 0.48],
    cut: [0.33, 0.28, 1],
    arch: [9, 0],
    inset: 0.13,
    mirror: [1.62, 1.0, 0.74],
    paint(P) {
      const W = P.W;
      for (const [v, a, b] of [['side', 0, 4.2], ['front', -W, W], ['rear', -W, W]]) P.fill(v, [[a, 0], [a, 0.6], [b, 0.6], [b, 0]], DARK, 0.6);
      // one bubble over the whole front, without pillars or front side windows, up to the hoop
      P.glass('side', [[0.5, 0.8], [0.5, 1.7], [2.26, 1.7], [2.16, 1.45], [1.62, 0.68], [1.0, 0.71]], AMBER, 0.7, 1.45);
      P.glass('front', [[-0.8, 0.86], [-0.8, 1.6], [0.8, 1.6], [0.8, 0.86], [0.42, 0.825], [-0.42, 0.825]], AMBER, 0.75, 1.42);
      // behind it the side window, and a smaller one under it
      for (const pts of [[[1.98, 0.95], [2.3, 1.37], [3.1, 1.38], [3.32, 1.33], [3.42, 1.22], [3.2, 0.95]], [[1.93, 0.88], [3.16, 0.88], [3.02, 0.68], [1.79, 0.68]]]) {
        P.outline('side', pts, FRAME, 0.03);
        P.glass('side', pts, AMBER, 0.68, 1.38);
      }
      P.line('side', [[3.5, 1.43], [3.12, 0.61]], SEAM, 0.012);
      P.line('side', [[1.72, 0.58], [1.72, 0.27], [2.85, 0.27]], 'rgba(150,148,160,.5)', 0.012);
      P.line('side', [[0, 0.605], [4.1, 0.605]], '#0a0a0c', 0.02);
      P.glass('side', [[3.86, 1.3], [4.0, 1.04], [4.1, 0.84], [4.1, 0.66], [3.96, 0.66]], ['#2c2b18', '#201f12', '#15150c'], 0.66, 1.3);
      P.line('front', [[-0.85, 0.6], [0.85, 0.6]], '#08080a', 0.03);
      // the cut-off tail: dark glass, in a frame wide enough to tell the colour from afar
      const tail = [[-0.6, 0.94], [-0.45, 1.33], [0.45, 1.33], [0.6, 0.94], [0.56, 0.74], [-0.56, 0.74]];
      P.outline('rear', tail, FRAME, 0.03);
      P.glass('rear', tail, ['#2c2b18', '#201f12', '#15150c'], 0.74, 1.33);
    },
    lamps: (r) => ({
      F: [r('head', 0.72, 0.01, 0.15, 0.21, [[0.72, 0.01, 1]]), r('ind', 0.72, -0.21, 0.24, 0.08, [[0.72, -0.21, 0.8]])],
      R: [r('tail', 0.69, 0, 0.32, 0.16, [[0.69, 0, 1]]), r('ind', 0.455, 0, 0.13, 0.16, [[0.455, 0, 0.8]])],
    }),
    extras(add) {
      // the roof fin: a wedge, leaning back
      const w = 0.045, p = [[2.1, 1.43], [2.46, 1.6], [2.56, 1.59], [2.52, 1.45]];
      add(prism(p, -w, w), 'paint');
    },
  },
  // ---------------------------------------------------------------- the green teardrop
  'far:sedan': {
    H: 1.45, wr: 0.32, y0: 0.2, a: 0.8,
    top: [[0, 0.46], [0.08, 0.55], [0.7, 0.77], [1.35, 0.99], [2.0, 1.23], [2.75, 1.41], [3.4, 1.45], [3.75, 1.36], [4.3, 1.08], [4.6, 0.88], [4.75, 0.78]],
    belt: [[0, 0.44], [0.8, 0.66], [1.8, 0.78], [3, 0.82], [4.2, 0.8], [4.75, 0.7]],
    // seen from above: full over the front wheels, a waist at the doors, fullest at the back
    plan: [[0, 0.88], [0.8, 0.985], [1.9, 0.93], [2.5, 0.92], [3.3, 0.98], [3.9, 1], [4.45, 0.99], [4.75, 0.93]],
    nose: [0.12, 0.76], tail: [0.15, 1.0],
    hy: 0.59, ty: 0.67,
    plates: [0.5, 0.53], rep: [1.5, 0.62],
    cut: [0.14, 0.28, 1],
    arch: [9, 0.36],
    inset: 0.13,
    disc: 1,
    mirror: [1.55, 1.0, 0.72],
    paint(P) {
      // two teardrops with a rib between them, an oval in each side, body colour in between
      for (const s of [-1, 1]) {
        const drop = [[s * 0.05, 0.86], [s * 0.05, 1.2], [s * 0.13, 1.35], [s * 0.34, 1.35], [s * 0.52, 1.14], [s * 0.52, 0.9], [s * 0.3, 0.8]];
        P.outline('front', drop, FRAME, 0.025, true);
        P.glass('front', drop, AMBER, 0.8, 1.35, true);
      }
      const oval = [[1.72, 0.92], [2.3, 1.12], [2.85, 1.29], [3.28, 1.31], [3.46, 1.18], [3.3, 0.99], [2.7, 0.88]];
      P.outline('side', oval, FRAME, 0.025, true);
      P.glass('side', oval, AMBER, 0.88, 1.31, true);
      P.line('side', [[3.62, 1.43], [3.72, 1.15], [3.62, 0.8], [3.3, 0.6], [2.6, 0.46], [1.6, 0.36]], 'rgba(0,0,0,.45)', 0.014, true);
      P.line('side', [[1.62, 0.84], [1.7, 0.4]], SEAM, 0.012);
      P.line('side', [[2.95, 0.74], [3.15, 0.77]], '#17181a', 0.045);
      for (const rad of [0.4, 0.44, 0.48]) P.ring(0.82, 0.34, rad, '#6d5f45', 0.026);
      P.ring(0.82, 0.34, 0.505, 'rgba(0,0,0,.6)', 0.01);
      const back = [[-0.52, 0.9], [-0.4, 1.27], [0.4, 1.27], [0.52, 0.9]];
      P.outline('rear', back, FRAME, 0.05);
      P.glass('rear', back, AMBER, 0.85, 1.3);
      P.fill('rear', [[-0.34, 0.54], [-0.27, 0.28], [0.27, 0.28], [0.34, 0.54]], '#141517', 0.6);
    },
    lamps: (r) => ({
      F: [r('head', 0.47, 0, 0.32, 0.115, [[0.47, 0, 1]]), r('ind', 0.18, 0, 0.22, 0.1, [[0.18, 0, 0.8]])],
      R: [r('tail', 0.69, 0, 0.32, 0.16, [[0.69, 0, 1]]), r('ind', 0.46, 0, 0.13, 0.16, [[0.46, 0, 0.8]])],
    }),
    // the red strip along the wing burns with every signature's own tail lamps
    strip: { x: 0.6, y: 1.415, back: 4.7 },
    extras(add, near) {
      // the wing, level with the roof, on broad side panels that lean in as the cabin does
      add(slab([[3.35, 0.56, 1.4, 1.452], [3.8, 0.66, 1.395, 1.45], [4.66, 0.68, 1.385, 1.45]]), 'paint');
      add(box(1.28, 0.07, 0.06, 0, 1.417, 4.68), 'lamp');
      const edge = [[3.3, 0.8], [3.45, 1.42], [4.55, 1.42], [4.32, 1.33], [4.2, 1.12], [4.3, 0.95], [4.62, 0.76]];
      const lean = (y) => 0.86 - 0.2 * Math.max(0, (y - 0.78) / 0.64) ** 1.3;
      for (const s of [-1, 1]) {
        const g = prism(near ? edge : [edge[0], edge[1], edge[2], edge[4], edge[6]], -0.03, 0.03), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setX(i, s * lean(p.getY(i)) + p.getX(i));
        g.computeVertexNormals();
        add(g, 'paint');
      }
    },
  },
  'far:estate': oneBox({ len: 4.8, H: 1.5, lift: 0, wr: 0.32, open: false, plates: [0.54, 0.47], rep: [1.35, 0.5] }),
  'far:suv': oneBox({ len: 4.65, H: 1.7, lift: 0.14, wr: 0.37, open: true, plates: [0.56, 0.56], rep: [1.4, 0.66] }),
};
export const farSpec = (body) => SPECS[body];

// ---------------------------------------------------------------- small parts (x from the nose becomes z)
/** An outline in the side view, from x0 to x1 across the car. */
function prism(pts, x0, x1) {
  const flat = pts.map(([z, y]) => new THREE.Vector2(z, y)), pos = [], idx = [];
  const tris = THREE.ShapeUtils.triangulateShape(flat, []), ccw = THREE.ShapeUtils.area(flat) > 0;
  const tri = (a, b, c) => { idx.push(pos.length / 3, pos.length / 3 + 1, pos.length / 3 + 2); pos.push(...a, ...b, ...c); };
  const P = (i, x) => [x, pts[i][1], pts[i][0]];
  for (const [a, b, c] of tris) {
    // (z to the right and y up is seen from -x)
    const [p, q] = ccw ? [b, c] : [c, b];
    tri(P(a, x0), P(p, x0), P(q, x0));
    tri(P(a, x1), P(q, x1), P(p, x1));
  }
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length, [a, b] = ccw ? [i, j] : [j, i];
    tri(P(a, x0), P(a, x1), P(b, x1));
    tri(P(a, x0), P(b, x1), P(b, x0));
  }
  return geo(pos, idx);
}
/** A plate through stations [z, half width, bottom, top]. */
function slab(st) {
  const pos = [], idx = [];
  const quad = (a, b, c, d) => { const n = pos.length / 3; pos.push(...a, ...b, ...c, ...d); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  st.slice(1).forEach(([z1, w1, b1, t1], i) => {
    const [z0, w0, b0, t0] = st[i];
    quad([-w0, t0, z0], [-w1, t1, z1], [w1, t1, z1], [w0, t0, z0]);
    quad([-w0, b0, z0], [w0, b0, z0], [w1, b1, z1], [-w1, b1, z1]);
    quad([w0, b0, z0], [w0, t0, z0], [w1, t1, z1], [w1, b1, z1]);
    quad([-w0, b0, z0], [-w1, b1, z1], [-w1, t1, z1], [-w0, t0, z0]);
  });
  const [z, w, b, t] = st[st.length - 1];
  quad([-w, b, z], [w, b, z], [w, t, z], [-w, t, z]);
  return geo(pos, idx);
}
function box(w, h, d, x, y, z) {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}
function geo(pos, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
