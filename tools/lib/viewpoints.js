// F-48, the high land, build D: where its roads look out over the land. For each link of the map: its tops, and two
// more places where most land lies open; and the lay-bys, near the top of each pass and beside three other roads.
// `h` is the middle of the widest view there, on the map (radians). No trees are planted before it (src/farWoods.js).
import { wrapAngle, clamp } from '../../src/util.js';

const EYE = 1.3, DIRS = 24, WIDE = 4; // directions round, and how many of them the 60 degrees of a view are
const STEP = 100, ENDS = 250, APART = 900;
const FAR = [];
for (let d = 60; d < 10000; d *= 1.11) FAR.push(d);

/** How much land lies open from here in each direction: metres of it seen, beyond 400 m. */
function open(land, x, y, z) {
  const out = [];
  for (let k = 0; k < DIRS; k++) {
    const h = (k / DIRS) * 2 * Math.PI, sn = Math.sin(h), cs = Math.cos(h);
    let most = -Infinity, sum = 0;
    FAR.forEach((d, i) => {
      const a = (land(x + sn * d, z + cs * d) - y - EYE) / d;
      if (a > most && d > 400) sum += d - FAR[i - 1];
      most = Math.max(most, a);
    });
    out.push(sum);
  }
  return out;
}

/** The widest 60 degrees among those `ok(h)` allows: { h, m }. */
function widest(seen, ok = () => true) {
  let best = { h: 0, m: 0 };
  for (let k = 0; k < DIRS; k++) {
    const h = wrapAngle(((k + (WIDE - 1) / 2) / DIRS) * 2 * Math.PI);
    if (!ok(h)) continue;
    let m = 0;
    for (let i = 0; i < WIDE; i++) m += seen[(k + i) % DIRS];
    if (m > best.m) best = { h, m };
  }
  return best;
}

/** `lines`: a MapLine a link, on the map; `bay`: { half, out, away } of a lay-by. Gives [{ link, s, h, bay? }]. */
export function viewpoints(map, land, lines, bay) {
  const out = [], bays = [], ring = (id) => map.hubs[id].type === 'ring';
  for (const link of map.links) {
    const line = lines[link.id], places = [];
    const from = ring(link.a) ? 700 : ENDS, to = line.L - (ring(link.b) ? 700 : ENDS);
    for (let s = from; s <= to; s += STEP) {
      const p = line.sample(s, {}), y = line.yAt(s);
      places.push({ s, y, p, seen: open(land, p.x, y, p.z) });
    }
    for (const q of places) Object.assign(q, widest(q.seen));
    const mine = [], add = (q) => mine.push({ link: link.id, s: q.s, h: +q.h.toFixed(3) });
    const free = (q, by = APART) => mine.every((m) => Math.abs(m.s - q.s) >= by);
    const best = (l) => l.reduce((a, b) => (!a || b.m > a.m ? b : a), null);
    places.forEach((q, i) => {
      const near = places.filter((o) => Math.abs(o.s - q.s) <= 500), low = (w) => Math.min(q.y, ...places.filter((o) => (o.s - q.s) * w > 0 && Math.abs(o.s - q.s) <= 1500).map((o) => o.y));
      if (near.some((o, k) => o.y > q.y || (o.y === q.y && o.s < q.s)) || q.y - Math.max(low(1), low(-1)) < 20) return;
      const top = best(places.filter((o) => Math.abs(o.s - q.s) <= 300));
      if (top && free(top, 500)) add(top);
    });
    for (let k = 0; k < 2; k++) {
      const q = best(places.filter((o) => free(o) && o.m > 4000));
      if (q) add(q);
    }
    // a lay-by: where the road is straight and not steep and the land beside it is no slope, with the view on that side
    const top = places.reduce((a, b) => (b.y > a.y ? b : a));
    const first = ring(link.a) ? 1 : ring(link.b) ? -1 : 0;
    let spot = null;
    for (const q of places) {
      if (q.s < bay.half + 300 || q.s > line.L - bay.half - 300) continue;
      if (link.terrace && q.s > link.terrace[0] - 350 && q.s < link.terrace[1] + 350) continue;
      if (link.pass && Math.abs(q.s - top.s) > 1300) continue;
      if (first && ((first > 0 ? q.s : line.L - q.s) > 7000 || q.y < 30)) continue; // (on the first hill)
      let ok = true;
      for (let s = q.s - bay.half; ok && s <= q.s + bay.half; s += 10) ok = Math.abs(line.gradeAt(s)) < 0.07 && Math.abs(line.sample(s, {}).k) < 1 / 150;
      if (!ok) continue;
      for (const sg of first ? [first] : [1, -1]) {
        // (as you stand there: to the right of the way you drive, and not behind your shoulder)
        const way = q.p.h + (sg > 0 ? 0 : Math.PI), w = widest(q.seen, (h) => { const a = -wrapAngle(h - way); return a > 0.35 && a < 1.7; });
        let rise = 0;
        for (let s = q.s - bay.half; s <= q.s + bay.half; s += 20) {
          const a = line.toWorld(s, sg * 40, {}), b = line.toWorld(s, sg * 90, {});
          rise = Math.max(rise, land(a.x, a.z) - line.yAt(s) - 1, land(b.x, b.z) - line.yAt(s) - 1);
        }
        if (rise > 0) continue; // (the land there would stand before the view)
        if (!spot || w.m > spot.m) spot = { link: link.id, s: q.s, h: +w.h.toFixed(3), bay: sg, m: w.m, pass: !!link.pass, first: !!first };
      }
    }
    if (spot) bays.push(spot);
    out.push(...mine.sort((a, b) => a.s - b.s));
  }
  const rest = bays.filter((b) => !b.pass && !b.first).sort((a, b) => b.m - a.m), firsts = bays.filter((b) => b.first);
  const chosen = [...bays.filter((b) => b.pass), ...firsts, ...rest.slice(0, clamp(3 - firsts.length, 0, 3))];
  for (const { link, s, h, bay: sg } of chosen) {
    // (it takes the place of a view close to it)
    for (let i = out.length - 1; i >= 0; i--) if (out[i].link === link && Math.abs(out[i].s - s) < 400) out.splice(i, 1);
    out.push({ link, s, h, bay: sg });
  }
  return out.sort((a, b) => a.link - b.link || a.s - b.s);
}
