// F-48, the high land, build D: what the signs beside the far land's roads warn of: its steep stretches and its
// sharp bends, worked out from a road's own line once. Numbers only; the picture is nroadScenery.js's.
export const STEEP = { grade: 0.06, least: 300, gap: 40 };
const BEND = { sharp: 60, hairpin: 40, gap: 150, most: 700 }; // km/h: a sign, a sign of its own; m between bends of one sign, and how long that is at most
const steep = new WeakMap(), groups = new WeakMap();

/** [{ s0, s1, sign: 1 up along s, pct }]: 300 m or more at 6% or steeper. */
export function steepOf(edge) {
  if (steep.has(edge)) return steep.get(edge);
  const out = [], { line, L } = edge;
  let run = null;
  for (let s = 0; s <= L; s += 10) {
    const g = line.gradeAt(s);
    if (Math.abs(g) < STEEP.grade) continue;
    if (run && Math.sign(g) === run.sign && s - run.s1 <= STEEP.gap) run.s1 = s;
    else out.push((run = { s0: s, s1: s, sign: Math.sign(g) }));
  }
  const l = out.filter((r) => r.s1 - r.s0 >= STEEP.least);
  // (the steepest 100 m of it, as the Dutch signs give it)
  for (const r of l) {
    let most = 0;
    for (let s = r.s0; s + 100 <= r.s1; s += 10) most = Math.max(most, Math.abs(line.yAt(s + 100) - line.yAt(s)) / 100);
    r.pct = Math.round(most * 100);
  }
  steep.set(edge, l);
  return l;
}

/**
 * The bends one sign warns of, for drivers going `dir`: [{ from: where the first begins, sign: which way it goes,
 * n, kmh: the slowest, own: a hairpin that has a sign of its own among others }].
 */
export function bendGroups(edge, dir) {
  let m = groups.get(edge);
  if (!m) groups.set(edge, (m = {}));
  if (m[dir]) return m[dir];
  const list = edge.bends.filter((b) => b.kmh <= BEND.sharp).map((b) => ({ a: dir > 0 ? b.s0 : -b.s1, b: dir > 0 ? b.s1 : -b.s0, kmh: b.kmh, sign: b.sign })).sort((p, q) => p.a - q.a);
  const out = [];
  let g = null;
  for (const b of list) {
    if (g && b.a - g.b <= BEND.gap && b.b - g.a <= BEND.most) {
      if (b.kmh <= BEND.hairpin && b.kmh < g.kmh && b.a - g.a > 120) out.push({ a: b.a, from: dir * b.a, sign: b.sign, n: 1, kmh: b.kmh, own: true });
      else g.kmh = Math.min(g.kmh, b.kmh);
      g.b = b.b;
      g.n++;
    } else out.push((g = { a: b.a, b: b.b, from: dir * b.a, sign: b.sign, n: 1, kmh: b.kmh }));
  }
  return (m[dir] = out);
}
