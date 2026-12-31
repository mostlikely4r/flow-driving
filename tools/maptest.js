// F-48, the high land, build A: does the far land's map (src/farMap.json) hold to its own rules? The table is in
// docs/specs/F-48-high-land.md. It tests the very lines the game will read, through src/farMap.js. Under a minute.
//  A1 it joins   A2 steepness   A3 bends   A4 the guideway stays out of the land   A5 nothing meets by accident
//  A6 it is high land   A7 loops close, and home is always to be found   and the places kept: stops, terrace hills,
//  large buildings, passes, hubs' arms, the roads to the gatehouses, the sights along the guideway. (Its ramps: guidetest.)   (A8, the same each time: npm run landmap -- --same)
// Usage: npm run maptest
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { CONFIG } from '../src/config.js';
import { Road } from '../src/road.js';
import { junction } from '../src/junctions.js';
import { ARM_END, ringOf } from '../src/junctionDrive.js';
import { TUNNEL } from '../src/tunnel.js';
import { NY } from '../src/nroad.js';
import { MAP, MapLine, armsOf, frameOf, landAt, lineOf, unpack } from '../src/farMap.js';
import { FLOOR, VALLEY, toLine } from '../src/farLand.js';
import { wrapAngle } from '../src/util.js';

CONFIG.lanes = 3;
let failed = 0;
const DEG = 180 / Math.PI, km = (m) => (m / 1000).toFixed(1);
/** One line a rule: the worst there is beside what is allowed. */
function rule(name, ok, text) {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${text}`);
}
const hub = (id) => MAP.hubs[id], G = MAP.guideway;
const pose = (line, s) => ({ ...line.sample(s, {}), y: line.yAt(s), g: line.gradeAt(s) });
const links = MAP.links.map((l) => ({ l, line: lineOf(l), name: `link ${l.id} (${l.a}-${l.b})` }));
const tracks = G.tracks.map((t) => ({ t, line: lineOf(t), name: `track ${t.id}` }));
const worst = () => ({ v: 0, at: '' });
const more = (w, v, at) => { if (v > w.v) { w.v = v; w.at = at; } };

// ------------------------------------------------------------------ A1
{
  const d = worst(), h = worst(), y = worst();
  for (const { l, line, name } of links) for (const [s, id, sg] of [[0, l.a, 1], [line.L, l.b, -1]]) {
    const p = pose(line, s), n = hub(id);
    more(d, Math.hypot(p.x - n.x, p.z - n.z), name);
    for (let u = 0; u <= 60; u += 2) {
      const q = pose(line, s + sg * u);
      more(y, Math.abs(q.y - n.y), `${name} at ${u} m`);
      more(h, Math.abs(wrapAngle(q.h - p.h)) * DEG, `${name} at ${u} m`);
    }
  }
  for (const { t, line, name } of tracks) for (const [s, id] of [[0, t.from], [line.L, t.to]]) {
    const p = pose(line, s), n = G.nodes.find((q) => q.id === id);
    more(d, Math.hypot(p.x - n.x, p.z - n.z), name);
    more(h, Math.abs(wrapAngle(p.h - n.h)) * DEG, name);
    more(y, Math.max(Math.abs(p.y - n.y), Math.abs(p.g) * 2), name);
  }
  rule('A1 joins', d.v <= 0.01 && h.v <= 0.1 && y.v <= 0.01, `off its end at most ${(d.v * 100).toFixed(2)} cm, turned ${h.v.toFixed(3)} degrees, ${(y.v * 100).toFixed(2)} cm up or down in the first 60 m`);
  const seen = new Map([[0, 0], [1, 0]]), todo = [0, 1];
  while (todo.length) { const id = todo.shift(); for (const { link, end } of armsOf(id)) { const o = end ? link.a : link.b; if (!seen.has(o)) { seen.set(o, seen.get(id) + 1); todo.push(o); } } }
  rule('A1 reachable', seen.size === MAP.hubs.length, `${seen.size} of ${MAP.hubs.length} hubs from the junction, at most ${Math.max(...seen.values())} links away`);
  let few = 9, many = 0, close = 180;
  for (const n of MAP.hubs) {
    const out = armsOf(n.id).map(({ link, end }) => { const q = lineOf(link), p = q.sample(end ? q.L : 0, {}); return end ? p.h + Math.PI : p.h; });
    if (n.type === 'hub') { few = Math.min(few, out.length); many = Math.max(many, out.length); }
    else if (out.length !== 1) few = 0;
    out.forEach((a, i) => out.slice(i + 1).forEach((b) => (close = Math.min(close, Math.abs(wrapAngle(a - b)) * DEG))));
  }
  rule('A1 arms', few >= 2 && many <= 4 && close >= 59.9, `${few} to ${many} a hub, at least ${close.toFixed(1)} degrees apart`);
}

// ------------------------------------------------------------------ A2, A3
{
  const kind = { 'ordinary links': { g: 0.08, R: 1500, r: 100 }, passes: { g: 0.12, R: 1500, r: 40 }, guideway: { g: 0.045, R: 5000, r: 1500 } };
  for (const [k, max] of Object.entries(kind)) {
    const g = worst(), v = worst(), b = worst(), list = k === 'guideway' ? tracks : links.filter(({ l }) => !!l.pass === (k === 'passes'));
    for (const { line, name } of list) for (let i = 0; i < line.py.length; i++) {
      const s = i * 2 + line.sStart;
      if (s < 0 || s > line.L) continue;
      more(g, Math.abs(line.pg[i]), `${name} at ${s}`);
      more(b, Math.abs(line.pk[i]), `${name} at ${s}`);
      if (s < line.L) more(v, Math.abs(line.pg[i + 1] - line.pg[i]) / 2, `${name} at ${s}`);
    }
    rule(`A2 ${k}`, g.v <= max.g && v.v <= 1 / max.R, `at most ${(g.v * 100).toFixed(1)}% (${max.g * 100}%; ${g.at}), tops and dips ${(1 / v.v).toFixed(0)} m round (${max.R})`);
    rule(`A3 ${k}`, b.v <= 1 / max.r, `sharpest bend ${(1 / b.v).toFixed(0)} m (${max.r}; ${b.at})`);
  }
  let bare = 0, bends = 0, fast = 0;
  for (const { l, line } of links) {
    bends += l.bends.length;
    for (let s = 0; s <= line.L; s += 2) {
      const k = Math.abs(line.pk[(s - line.sStart) / 2]);
      if (k <= 1 / 230) continue;
      const e = l.bends.find((q) => s >= q.s0 && s <= q.s1);
      if (!e) bare++;
      else if (e.kmh > 30 && (e.kmh / 3.6) ** 2 * k > 2.2 + 1e-6) fast++;
    }
  }
  rule('A3 advisory speeds', !bare && !fast, `${bends} bends under 230 m; ${bare} places without one, ${fast} where it asks more than 2.2 m/s2`);
}

// ------------------------------------------------------------------ A4
{
  let least = Infinity, at = '', most = 0;
  for (const { line, name } of tracks) for (let s = 0; s <= line.L; s++) {
    const p = line.sample(s, {}), y = line.yAt(s);
    for (const lat of [-8.3, 0, 8.3]) {
      const c = y - landAt(p.x + p.nx * lat, p.z + p.nz * lat);
      if (c < least) { least = c; at = `${name} at ${s}`; }
      most = Math.max(most, c);
    }
  }
  rule('A4 out of the land', least >= 3, `at least ${least.toFixed(2)} m over it (3; ${at}), at most ${most.toFixed(0)} m`);
}

// ------------------------------------------------------------------ A5
const grid = new Map(), CELL = 70, near = (x, z) => { const out = [], a = Math.floor(x / CELL), b = Math.floor(z / CELL); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(grid.get(`${a + i},${b + j}`) || [])); return out; };
{
  for (const o of [...links, ...tracks]) for (let s = 0; s <= o.line.L; s += 5) {
    const p = o.line.sample(s, {}), k = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push({ o, s, x: p.x, z: p.z, y: o.line.yAt(s) });
  }
  let apart = Infinity, at = '', self = Infinity, by = '', cross = Infinity, on = '', crossings = 0, under = 0, tt = Infinity;
  for (const o of links) {
    let was = null;
    for (let s = 0; s <= o.line.L; s += 5) {
      const p = o.line.sample(s, {}), y = o.line.yAt(s);
      let over = null;
      for (const q of near(p.x, p.z)) {
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        if (q.o.t) {
          if (d > 8.3 + 5) continue;
          over = Math.sign(q.y - y);
          if (Math.abs(q.y - y) < cross) { cross = Math.abs(q.y - y); on = `${o.name} at ${s}`; }
        } else if (q.o === o) {
          if (Math.abs(q.s - s) > 260 && d < self) { self = d; by = `${o.name} at ${s}`; }
        } else if (d < apart && ![o.l.a, o.l.b].some((n) => (n === q.o.l.a || n === q.o.l.b) && Math.hypot(hub(n).x - p.x, hub(n).z - p.z) < 160)) { apart = d; at = `${o.name} at ${s} and ${q.o.name}`; }
      }
      if (over && !was) { crossings++; if (over > 0) under++; }
      was = over;
    }
  }
  for (const o of tracks) for (let s = 0; s <= o.line.L; s += 5) {
    const p = o.line.sample(s, {});
    if (G.nodes.some((n) => Math.hypot(n.x - p.x, n.z - p.z) < 900)) continue;
    for (const q of near(p.x, p.z)) if (q.o.t && (q.o !== o || Math.abs(q.s - s) > 400)) tt = Math.min(tt, Math.hypot(q.x - p.x, q.z - p.z));
  }
  const show = (v) => (v === Infinity ? `over ${CELL}` : v.toFixed(0));
  rule('A5 links', apart >= 60 && self >= 60, `at least ${show(apart)} m apart but at hubs (60; ${at}), ${show(self)} m from itself (${by})`);
  rule('A5 guideway', cross >= 5 && tt === Infinity, `${crossings} crossings with links (${under} below it), at least ${cross.toFixed(1)} m of height (5; ${on}); it never comes near itself`);
  const valley = MAP.motorways[0].pts;
  let mw = Infinity;
  for (const o of [...links, ...tracks]) for (let s = o.l && o.l.a < 2 ? 340 : 0; s <= o.line.L; s += 20) { const p = o.line.sample(s, {}); if (Math.abs(p.z) < 5000) mw = Math.min(mw, toLine(valley, p.x, p.z)); }
  rule('A5 motorway', mw >= 300, `nothing but the junction's own two links within ${mw.toFixed(0)} m (300)`);
}

// ------------------------------------------------------------------ A6
{
  const tops = [], S = 200, E = MAP.half - 400;
  const h = new Map(), at = (x, z) => { const k = x * 1e5 + z; if (!h.has(k)) h.set(k, landAt(x, z)); return h.get(k); };
  for (let x = -E; x <= E; x += S) for (let z = -E; z <= E; z += S) {
    const y = at(x, z);
    if (y < 150) continue;
    let top = true;
    for (let a = -2; a <= 2 && top; a++) for (let b = -2; b <= 2; b++) if (at(x + a * S, z + b * S) > y) { top = false; break; }
    if (top) tops.push({ x, z, y });
  }
  const rare = MAP.rare.map(([x, z]) => landAt(x, z)), rest = tops.filter((t) => MAP.rare.every(([x, z]) => Math.hypot(x - t.x, z - t.z) > 2100));
  let gap = Infinity;
  MAP.rare.forEach(([a, b], i) => MAP.rare.slice(i + 1).forEach(([c, d]) => (gap = Math.min(gap, Math.hypot(a - c, b - d)))));
  rule('A6 tops', rest.length > 20 && Math.max(...rest.map((t) => t.y)) <= 190, `${rest.length} of 150 to ${Math.max(...rest.map((t) => t.y)).toFixed(0)} m (190)`);
  rule('A6 rare hills', rare.length >= 4 && rare.length <= 6 && Math.min(...rare) >= 300 && Math.max(...rare) <= 380 && gap >= 8000, `${rare.length} of ${Math.min(...rare).toFixed(0)} to ${Math.max(...rare).toFixed(0)} m, at least ${km(gap)} km apart`);
  const range = links.map(({ line }) => { const y = line.py.slice(60, -60); return y.reduce((a, b) => Math.max(a, b)) - y.reduce((a, b) => Math.min(a, b)); });
  rule('A6 links climb', range.filter((r) => r > 80).length * 2 >= links.length, `${range.filter((r) => r > 80).length} of ${links.length} by more than 80 m, the most ${Math.max(...range).toFixed(0)} m`);
  // from the first N-roads a rare hill is in sight: nothing on the straight line to its top
  let seen = null;
  for (const { l, line } of links.filter(({ l }) => l.a < 2)) for (let s = 200; s < line.L && !seen; s += 40) for (const [i, [x, z]] of MAP.rare.entries()) {
    const p = line.sample(s, {}), y = line.yAt(s) + 1.2, d = Math.hypot(x - p.x, z - p.z), top = rare[i], J = Math.hypot(x, z);
    if (J < 4000 || J > 8000) continue;
    let clear = true;
    for (let u = 30; u < d - 400; u += 30) if (landAt(p.x + ((x - p.x) * u) / d, p.z + ((z - p.z) * u) / d) > y + ((top - y) * u) / d) { clear = false; break; }
    if (clear) seen = `from link ${l.id} at ${s} m, ${km(d)} km away and ${top.toFixed(0)} m high`;
  }
  rule('A6 a rare hill in sight', !!seen, seen || 'not from the first N-roads');
}

// ------------------------------------------------------------------ A7
{
  const d = worst(), h = worst(), y = worst(), len = [];
  for (const loop of G.loops) for (const back of [false, true]) {
    const list = loop.map((id) => tracks.find((q) => q.t.id === id)), order = back ? [...list].reverse() : list;
    const end = (q, out) => { const p = pose(q.line, out !== back ? q.line.L : 0); return back ? { ...p, h: p.h + Math.PI, g: -p.g } : p; };
    order.forEach((q, i) => { const a = end(q, true), b = end(order[(i + 1) % order.length], false); more(d, Math.hypot(a.x - b.x, a.z - b.z), q.name); more(h, Math.abs(wrapAngle(a.h - b.h)) * DEG, q.name); more(y, Math.abs(a.y - b.y), q.name); });
    if (!back) len.push(list.reduce((s, q) => s + q.line.L, 0));
  }
  rule('A7 loops close', d.v < 0.01 && h.v < 0.1 && y.v < 0.01 && len.every((l) => l > 40000 && l < 60000), `${len.map(km).join(' and ')} km (${len.map((l) => (l / (200 / 3.6) / 60).toFixed(0)).join(' and ')} min at 200), both ways; ${(d.v * 100).toFixed(2)} cm, ${h.v.toFixed(3)} degrees and ${(y.v * 100).toFixed(2)} cm at the joints`);
  // home: from every hub the arm that is shortest leads on, link after link, to the junction
  const dist = new Map([[0, 0], [1, 0]]);
  for (let k = 0; k < MAP.hubs.length; k++) for (const { l, line } of links) for (const [a, b] of [[l.a, l.b], [l.b, l.a]]) if (dist.has(a) && dist.get(a) + line.L < (dist.get(b) ?? Infinity)) dist.set(b, dist.get(a) + line.L);
  let lost = 0;
  for (const n of MAP.hubs) { let id = n.id, k = 0; while (id > 1 && k++ < 99) id = armsOf(id).map(({ link, end }) => ({ o: end ? link.a : link.b, w: lineOf(link).L + (dist.get(end ? link.a : link.b) ?? Infinity) })).sort((p, q) => p.w - q.w)[0]?.o ?? 1e9; if (id > 1) lost++; }
  rule('A7 home', !lost, `found from every hub, the longest way ${km(Math.max(...dist.values()))} km`);
}

// ------------------------------------------------------------------ the places kept
{
  const still = (line, a, b) => { const p = pose(line, a); let h = 0, y = 0; for (let s = a; s <= b; s += 2) { const q = pose(line, s); h = Math.max(h, Math.abs(wrapAngle(q.h - p.h)) * DEG); y = Math.max(y, Math.abs(q.y - p.y)); } return [h, y]; };
  let over = 0, far = 0, h = 0, y = 0;
  for (const s of MAP.stops) {
    const { line } = tracks.find((q) => q.t.id === s.track), p = pose(line, s.s), n = hub(s.hub), [a, b] = still(line, s.s - 200, s.s + 200);
    over = Math.max(over, p.y - landAt(p.x, p.z), Math.hypot(p.x - s.x, p.z - s.z) > 1 ? 99 : 0);
    far = Math.max(far, Math.hypot(p.x - n.x, p.z - n.z));
    h = Math.max(h, a); y = Math.max(y, b);
  }
  rule('stops', MAP.stops.length >= 6 && MAP.stops.length <= 10 && over <= 12 && far <= 600 && h < 0.1 && y < 0.01, `${MAP.stops.length} (6 to 10), at most ${over.toFixed(1)} m over the land (12) and ${far.toFixed(0)} m from a hub (600), straight and level for 400 m (${h.toFixed(3)} degrees, ${(y * 100).toFixed(2)} cm)`);
  let close = Infinity;
  for (const { line } of tracks) for (let s = 0; s < line.L; s += 20) { const p = line.sample(s, {}); close = Math.min(close, Math.hypot(p.x, p.z)); }
  rule('guideway near the junction', close <= 3000, `${km(close)} km (3)`);
  const t = links.filter(({ l }) => l.terrace);
  let th = 0, ty = 0, tl = Infinity;
  for (const { l, line } of t) { const [a, b] = still(line, l.terrace[0], l.terrace[1]); th = Math.max(th, a); ty = Math.max(ty, b); tl = Math.min(tl, l.terrace[1] - l.terrace[0]); }
  rule('terrace hills', t.length === 4 && t.filter(({ l }) => l.a < 2).length === 2 && t.every(({ l }) => l.cls === 'N-80') && th < 0.1 && ty < 0.01 && tl >= 700, `${t.length}, two of them on the junction's own links; ${tl.toFixed(0)} m straight and level (${th.toFixed(3)} degrees, ${(ty * 100).toFixed(2)} cm)`);
  const passes = links.filter(({ l }) => l.pass), tall = Math.max(...passes.map(({ line }) => Math.max(...line.py)));
  const onRare = passes.filter(({ line }) => MAP.rare.some(([x, z]) => { for (let s = 0; s < line.L; s += 20) { const p = line.sample(s, {}); if (line.yAt(s) > 190 && Math.hypot(p.x - x, p.z - z) < 1500) return true; } return false; }));
  rule('passes', passes.length >= 1 && passes.length <= 3 && onRare.length >= 1, `${passes.length} (at most 3), ${onRare.length} over a rare hill, the highest ${tall.toFixed(0)} m`);
  const minor = links.filter(({ l }) => l.cls === 'N-minor').length;
  rule('small roads', Math.abs(minor / links.length - 0.25) < 0.05, `${minor} of ${links.length} links`);
}

// ------------------------------------------------------------------ the large buildings (F1, and what A.8 asks)
{
  const count = (k, v) => MAP.sites.filter((s) => s[k] === v).length, ons = ['valley', 'slope', 'top'].map((k) => count('on', k)), N = MAP.sites.length;
  rule('buildings', N >= 14 && N <= 18 && ons.every((n) => Math.abs(n - N / 3) <= 1.7) && count('road', 'under') === 5 && count('road', 'round') === 6, `${N} (14 to 18): ${ons.join(' + ')} in valleys, on slopes, on tops; ${count('road', 'under')} over a road (5), ${count('road', 'round')} a road bends round (6)`);
  let tight = Infinity, at = '', skew = 0, round = [Infinity, 0], heads = 0;
  for (const s of MAP.sites) {
    const own = s.track ? tracks.find((q) => q.t.id === s.track) : links[s.link], sn = Math.sin(s.h), c = Math.cos(s.h);
    let best = Infinity, by = 0;
    for (const o of [...links, ...tracks]) for (let p = 0; p <= o.line.L; p += 5) {
      const i = (p - o.line.sStart) / 2, x = o.line.px[i | 0] - s.x, z = o.line.pz[i | 0] - s.z;
      if (Math.abs(x) > 700 || Math.abs(z) > 700) continue;
      const u = x * sn + z * c, v = x * c - z * sn, d = Math.hypot(Math.max(0, Math.abs(u) - s.l / 2), Math.max(0, Math.abs(v) - s.w / 2));
      if (o === own && s.road === 'under') { if (Math.abs(u) <= s.l / 2 + 10 && Math.abs(v) < s.w / 2 + 40) skew = Math.max(skew, Math.abs(v)); continue; }
      if (d < tight) { tight = d; at = `${s.kind} ${s.id} and ${o.name}`; }
      if (o === own && d < best) { best = d; by = p; }
    }
    if (s.road === 'round') {
      round = [Math.min(round[0], best), Math.max(round[1], best)];
      // over the kilometre before it (from whichever side), how far off it the road points, on average
      const off = [1, -1].map((sg) => { let w = 0, k = 0; for (let q = 250; q <= 1000; q += 25) { const e = by - sg * q; if (e < 0 || e > own.line.L) continue; const p = own.line.sample(e, {}); w += Math.abs(wrapAngle(Math.atan2(s.x - p.x, s.z - p.z) - (sg > 0 ? p.h : p.h + Math.PI))); k++; } return k ? (w / k) * DEG : 180; });
      heads = Math.max(heads, Math.min(...off));
    }
  }
  rule('F1 roads and buildings', tight >= 20 && skew < 0.6, `at least ${tight.toFixed(0)} m apart (20; ${at}); a road below one is at most ${(skew * 100).toFixed(0)} cm off its middle`);
  rule('roads bend round', round[0] >= 40 && round[1] <= 160 && heads <= 25, `${round.map((v) => v.toFixed(0)).join(' to ')} m from the wall (60 to 150 or so); before it a road points at most ${heads.toFixed(0)} degrees beside the building on average (25)`);
}

// ------------------------------------------------------------------ the gatehouses' roads (build E)
{
  const g = worst(), v = worst(), b = worst(), join = worst(), way = { v: 180, at: '' }, near = { v: Infinity, at: '' }, foot = worst();
  let passes = 0;
  for (const q of MAP.gates) {
    // (its line runs from the gatehouse to the hub, as the game reads it)
    const pts = unpack(q.arm.p), line = new MapLine(pts), n = hub(q.hub), A = pose(line, 0), B = pose(line, line.L), atHub = Math.hypot(A.x - n.x, A.z - n.z) < Math.hypot(B.x - n.x, B.z - n.z) ? 0 : line.L, h = atHub ? B : A, t = atHub ? A : B, name = `gate ${q.id}`;
    more(join, Math.max(Math.hypot(h.x - n.x, h.z - n.z), Math.abs(h.y - n.y), Math.hypot(t.x - q.x, t.z - q.z), Math.abs(t.y - q.y)), name);
    if (q.arm.pass) passes++;
    for (let i = 0; i < line.py.length; i++) {
      const s = i * 2 + line.sStart;
      if (s < 0 || s > line.L) continue;
      more(g, Math.abs(line.pg[i]) / (q.arm.pass ? 0.12 : 0.08), `${name} at ${s}`);
      more(b, Math.abs(line.pk[i]) * (q.arm.pass ? 40 : 100), `${name} at ${s}`);
      if (s > 10 && s < line.L - 10) more(v, Math.abs(line.pg[i + 5] - line.pg[i - 5]) / 20, `${name} at ${s}`);
      const d = Math.abs(s - atHub), p = line.sample(s, {});
      if (d > 300 && i % 10 === 0) for (const { line: o, name: on } of links) for (let k = 0; k < o.px.length; k += 10) { const e = Math.hypot(o.px[k] - p.x, o.pz[k] - p.z); if (e < near.v) Object.assign(near, { v: e, at: `${name} at ${s} and ${on}` }); }
    }
    const out = atHub ? h.h + Math.PI : h.h;
    for (const { link, end } of armsOf(n.id)) { const l = lineOf(link), p = l.sample(end ? l.L : 0, {}), a = Math.abs(wrapAngle((end ? p.h + Math.PI : p.h) - out)) * DEG; if (a < way.v) Object.assign(way, { v: a, at: `${name} and link ${link.id}` }); }
    // the last 20 m at the gatehouse: straight and level
    for (let s = 0; s <= 20; s += 2) { const p = pose(line, atHub ? s : line.L - s); more(foot, Math.max(Math.abs(p.y - t.y), Math.abs(wrapAngle(p.h - t.h)) * 57.3 / 10), name); }
  }
  rule('gatehouses', MAP.gates.length === MAP.stops.length && join.v < 0.03 && foot.v < 0.03, `${MAP.gates.length}, one a stop; their roads end ${(join.v * 100).toFixed(1)} cm from the hub and the gatehouse at most (${join.at}), and stand straight and level there (${foot.v.toFixed(3)}, ${foot.at})`);
  rule("the gatehouses' roads", g.v <= 1 && b.v <= 1 && v.v <= 1 / 1500, `${passes} of them a pass; at most ${(g.v * 100).toFixed(0)}% of the slope (${g.at}) and ${(b.v * 100).toFixed(0)}% of the bend (${b.at}) a link may have; tops and dips at least ${(1 / v.v).toFixed(0)} m round (${v.at})`);
  rule("the gatehouses' roads, apart", way.v >= 50 && near.v >= 30, `at least ${way.v.toFixed(0)} degrees from the hub's other arms (${way.at}); past 300 m at least ${near.v.toFixed(0)} m from every road (${near.at})`);
  // the sights: clear of roads and tracks
  let clear = Infinity, at = '';
  for (const s of MAP.sights) for (const [x, z] of s.at || [[s.x, s.z]]) for (const o of [...links, ...tracks]) for (let k = 0; k < o.line.px.length; k += 8) { const d = Math.hypot(o.line.px[k] - x, o.line.pz[k] - z); if (d < clear) { clear = d; at = `${s.kind} ${s.id} and ${o.name}`; } }
  const kinds = ['sails', 'turbines', 'terraces'].map((k) => MAP.sights.filter((s) => s.kind === k).length);
  rule('sights', kinds.every((k) => k >= 4) && clear >= 60, `${kinds.join(', ')} lakes, rows of turbines and terraces, at least ${clear.toFixed(0)} m from a road or a track (${at})`);
}

// ------------------------------------------------------------------ the file and the frame
{
  const road = new Road(CONFIG.seed), J = junction(2), f = frameOf(road, J.sBridge);
  let off = 0;
  MAP.motorways[0].pts.forEach(([x, z], i) => { const p = road.sample(TUNNEL.b + i * 100, {}), w = f.world(x, z), m = f.map(w.x, w.z); off = Math.max(off, Math.hypot(p.x - w.x, p.z - w.z), Math.hypot(m.x - x, m.z - z)); });
  for (const n of MAP.hubs.filter((h) => h.type === 'ring')) { const p = road.sample(J.sBridge, {}), lat = ringOf(J, n.sg).lat, w = f.world(n.x, n.z); off = Math.max(off, Math.hypot(p.x + p.nx * lat - w.x, p.z + p.nz * lat - w.z)); }
  rule('the motorway', off < 0.11, `the map's motorway and rings lie on the game's within ${(off * 100).toFixed(0)} cm`);
  // the junction's own ramp comes down from the ring over the start of its link: there the link must lie level, at the ramp's foot
  let foot = 0, step = 0, bend = 0;
  for (const n of MAP.hubs.filter((h) => h.type === 'ring')) {
    const { link, end } = armsOf(n.id)[0], line = lineOf(link), at = (d) => pose(line, end ? line.L - d : d), h0 = at(0).h;
    foot = Math.max(foot, ARM_END - 4 - Math.abs(ringOf(J, n.sg).lat) + 80); // (as NEdge.roadY)
    for (let d = 0; d <= foot; d += 2) { step = Math.max(step, Math.abs(at(d).y - NY)); bend = Math.max(bend, Math.abs(wrapAngle(at(d).h - h0)) * DEG); }
  }
  rule("the junction's ramps", step < 0.01 && bend < 0.1, `down ${foot.toFixed(0)} m past the ring; so far its links are straight (${bend.toFixed(3)} degrees) and level at the ramp's foot (${(step * 100).toFixed(2)} cm)`);
  let flat = 0;
  for (const [x, z] of MAP.motorways[0].pts) for (let a = 0; a < 6.28; a += 0.3) flat = Math.max(flat, Math.abs(landAt(x + Math.sin(a) * (VALLEY.flat - 5), z + Math.cos(a) * (VALLEY.flat - 5)) - FLOOR));
  rule('its valley', flat < 0.001, `level to ${VALLEY.flat} m from the motorway (${(flat * 1000).toFixed(1)} mm)`);
  const kB = readFileSync('src/farMap.json').length / 1000, long = [...links].sort((a, b) => b.line.L - a.line.L)[0], ms = [];
  for (let k = 0; k < 15; k++) { const t = performance.now(); new MapLine(unpack(long.l.p), f); ms.push(performance.now() - t); }
  rule('the file', kB <= 600, `${kB.toFixed(0)} kB (600); ${links.length} links, ${km(links.reduce((s, q) => s + q.line.L, 0))} km; the longest (${km(long.line.L)} km) is made in ${ms.sort((a, b) => a - b)[7].toFixed(1)} ms`);
}
console.log(failed ? `\nFAIL: ${failed} rules broken` : '\nPASS: the map holds');
process.exitCode = failed ? 1 : 0;
