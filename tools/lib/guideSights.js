// F-89 E.3 on the far land's map: what there is to see from the guideway (src/rideSights.js), about every 4.5 km
// of it: a lake with sails, a row of turbines or a terraced building, 400 to 1,200 m to the side, clear of every
// line, road, hub and large building of the map, and on land that is nearly level (it is made quite level there:
// FarGround's `pads`). Used by tools/landmap.js only.
import { MapLine, unpack } from '../../src/farMap.js';
import { makeLand, toLine } from '../../src/farLand.js';
import { SIZE, TURBINES } from '../../src/rideSights.js';
import { mulberry32 } from '../../src/util.js';

const KINDS = ['sails', 'turbines', 'terraces'], EVERY = 4500, FROM = 2400, TRIES = 500;
const LEVEL = { sails: 8, terraces: 9 }; // m between the lowest and the highest place of its ground

export function guideSights(map) {
  const landAt = makeLand({ salt: map.salt, rare: map.rare, valley: map.motorways[0].pts });
  const BOX = 400, boxes = new Map(), out = [], key = (x, z) => `${Math.floor(x / BOX)}:${Math.floor(z / BOX)}`;
  const put = (rows, track) => rows.forEach((p) => {
    const k = key(p[0], p[2]);
    if (!boxes.has(k)) boxes.set(k, []);
    boxes.get(k).push([p[0], p[2], track]);
  });
  for (const l of map.links) put(unpack(l.p), false);
  for (const g of map.gates) put(unpack(g.arm.p), false);
  for (const t of [...map.guideway.tracks, ...map.hops, ...map.gates.flatMap((g) => [g.off, g.on])]) put(unpack(t.p), true);
  for (const h of map.hubs) put([[h.x, 0, h.z]], false);
  const clear = (x, z, road, track) => {
    const n = Math.ceil(Math.max(road, track) / BOX), i = Math.floor(x / BOX), j = Math.floor(z / BOX);
    for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) for (const p of boxes.get(`${i + a}:${j + b}`) || []) if (Math.hypot(p[0] - x, p[1] - z) < (p[2] ? track : road)) return false;
    return Math.max(Math.abs(x), Math.abs(z)) < map.half - 700 && toLine(map.motorways[0].pts, x, z) > 900 + road && !map.sites.some((s) => Math.hypot(s.x - x, s.z - z) < 300 + road);
  };
  const spread = (x, z, r) => {
    let lo = landAt(x, z), hi = lo;
    for (const f of [0.35, 0.7, 1]) for (let k = 0; k < 12; k++) {
      const y = landAt(x + r * f * Math.sin((k * Math.PI) / 6), z + r * f * Math.cos((k * Math.PI) / 6));
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    return [lo, hi];
  };
  let turn = 0;
  for (const t of map.guideway.tracks) {
    const line = new MapLine(unpack(t.p)), n = Math.round((line.L - FROM) / EVERY), rng = mulberry32((map.salt ^ (t.id.length * 7919)) >>> 0);
    for (let i = 0; i < n; i++) {
      let got = null;
      for (let k = 0; k < KINDS.length && !got; k++) {
        const kind = KINDS[(turn + k) % KINDS.length], { r, lo, hi } = SIZE[kind];
        for (let q = 0; q < TRIES; q++) {
          const s = FROM + (i + rng()) * EVERY * 0.9, lat = (rng() < 0.5 ? -1 : 1) * (lo + rng() * (hi - lo)), p = line.sample(Math.min(line.L, s), {}), x = p.x + p.nx * lat, z = p.z + p.nz * lat;
          const base = { kind, track: t.id, s: Math.round(p.s ?? s), side: Math.sign(lat), x: Math.round(x), z: Math.round(z), h: +(((p.h % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)).toFixed(4) };
          if (kind === 'turbines') { // a row, more or less along the track
            const a = p.h + (rng() - 0.5) * 0.7, at = Array.from({ length: TURBINES.n }, (_, m) => [Math.round(x + Math.sin(a) * (m - 2) * TURBINES.gap), Math.round(z + Math.cos(a) * (m - 2) * TURBINES.gap)]);
            if (!at.every(([u, v]) => clear(u, v, 90, 330))) continue;
            const y = at.map(([u, v]) => landAt(u, v));
            if (!got || Math.min(...y) > got.y) got = { ...base, y: +Math.min(...y).toFixed(1), at }; // (the highest: on a ridge)
          } else {
            if (!clear(x, z, r + 60, r + 170)) continue;
            const [a, b] = spread(x, z, r + 20), seen = line.yAt(base.s) - b;
            // (the levellest, and best a little below you)
            const w = b - a + (seen > 8 && seen < 90 ? 0 : 3);
            if (b - a <= LEVEL[kind] && (!got || w < got.w)) got = { ...base, w, y: +((a + b) / 2).toFixed(1) };
          }
        }
      }
      if (!got) continue;
      const { w, ...sight } = got;
      if (out.some((o) => Math.hypot(o.x - sight.x, o.z - sight.z) < 1500)) continue;
      out.push({ id: out.length, ...sight });
      turn = KINDS.indexOf(sight.kind) + 1;
    }
  }
  return out;
}
