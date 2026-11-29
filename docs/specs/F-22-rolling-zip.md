# F-22: a rolling zip, and calm queues (spec)

2026-11-29. Status: ready to build. BACKLOG item F-22 (Bottlenecks and jams); queue Q-25 → build
entries Q-27 (slice 1) and Q-28 (slice 2). Follows `docs/specs/F-22-calibration.md` (Q-19), which
left the closure at ~42 veh/min.

## 1. Why

A closure is the jam a player meets most often, and today it is harsher than a real one. Past a real
3 → 2 closure the two open lanes carry about 55–60 veh/min once a queue stands; ours carry ~42. The
jam can still be as long as the traffic makes it: a bottleneck lets a fixed rate out of the front
of the queue, and the queue grows when more arrive than that and shrinks when fewer do. Ours lets
too few out. So at Traffic 9 (~45 veh/min arriving) a closure jams where a real one is a merge
where you slow down, and every closure jam is longer and clears later than it should. F-61 (the
far traffic, Q-18) takes its closure numbers from this build.

## 2. The picture

**Red cross (MSI closure, incident).** The arrow comes up, then the red cross over your lane. Most
drivers leave between the arrow and the cross. In a queue the last ones in the closed lane don't
stop dead under the cross: they roll alongside lane 1 at its 15–30 km/h, and the car in lane 1
level with them opens a gap a little early, so they slot in one by one, one per car. A patser rides
on under the cross to the arrow truck and zips in there.

**Roadworks (slice 2).** Yellow boards: the lane ends, and *Ritsen*. In light traffic most merge
early anyway. In a queue everyone uses both lanes up to the end and zips there in pairs, a rolling
one-for-one; nobody gets ahead by staying in the closing lane, because that is what the lane is for.

**In every queue.** Cars in a crawl mostly stay in their lane. Now and then someone hops for a
clearly faster lane, but nobody swaps lanes alongside or just past a bottleneck where both lanes
are equally slow.

Variation is part of the picture: *decided (user)*, "as long as it is clear and realistic". The two
kinds read apart by their signs.

## 3. Premises and where they come from

Measured 2026-11-29 on `main` at `785f665` (seed 7, `reactionTime` 1, `npm run jams closure`, and a
scratch probe with the same setup that logs every lane change; the probe is described in step 1.1
so the tool can repeat it). Closure on lane 0, block 700–1,400 m, red cross at the gantry at 500 m:

| What | d 9 | d 14 | d 20 | Real (approx.) |
|---|---|---|---|---|
| Through-flow, min 4–10 | 32.7/min | 41.7 | 41.9 | 55–60 |
| Mean speed 0–700 m, min 5–10 | 22 km/h | 13 | 11 | ≥ 50 at d 9 (no jam) |
| Headway leaving, median per open lane | 2.8–3.2 s | 2.4–2.5 | 2.3–2.6 | ~2 s |
| Lane 1 ↔ 2 swaps, −200…1,400 m, min 4–10 | 249 | 264 | – | far fewer (guess) |
| Of those, alongside the closed block (800–1,400 m) | 107 | 127 | – | ~0 |
| Cars leaving lane 0 at 600–700 m (the block end), of all counted | – | 25 of 60 | – | – |
| Collisions / emergency stops | 0/0 | 0/0 | 0/0 | 0 |

The real figure: two lanes past roadworks carry ~3,400–3,600 veh/h (Dutch capacity practice, as in
the calibration spec; known to the planner, not looked up). The target stays 50–60 veh/min:
*decided (user)* after the explanation above.

What the numbers say, and what F-22's step 5 found (calibration spec section 9):
1. **Lane swapping in the queue.** ~42 swaps a minute, as many as get through. Each one takes a
   short gap and costs the car behind. Half are alongside the closed block, where nothing is gained.
2. **Zippers join from a standstill.** Lane 1 at the zip point already pulls away at 15–20 km/h;
   the zipper waits at the end of the block, standing, for a gap the lane-1 car only opens once it
   sees it standing there (`letZipperIn` reads a zipper within `40 + v·2` m of the block).
3. **The merge is spread out.** Of the cars still in lane 0 near the closure, about 40% merge in
   the last 100 m before the block, the rest earlier, many after the cross. There is no zip point
   with an order to it.

## 4. Decisions

- **Target 50–60 veh/min at d 14 and d 20, no standing jam at d 9.** *Decided (user).* Realistic,
  not harsher (as in the calibration spec).
  *Revised in the slice 1 build, decided (user):* every lorry ends up in lane 1, where each takes
  ~41 m of lane at 50 km/h to a car's ~25 m. The mixed traffic carries 40–50 veh/min (judged on the
  mean of d 14 and d 20), and a cars-only run checks the zip itself (≥ 45). d 9 is information.
- **Swap calming in every queue, not only at closures.** *Decided (user):* "more authentic". It
  moves the queue and on-ramp numbers; they are re-saved.
- **Both kinds of closure, told apart by their signs.** *Decided (user).* Slice 1: the MSI closure
  zips at the cross. Slice 2: a roadworks closure with yellow boards that zips at the end. Free
  play places either. *Slice split: planner's proposal, agreed.*
- Order in slice 1: tool lines first, then swap calming, then the rolling zip, then the open lanes
  easing off only if still short. *Planner's proposal.*
- The roadworks closure takes only the boards from F-26 (Roadworks). Yellow lines, narrowed lanes
  and the 90 limit stay in F-26. *Planner's proposal, agreed.*

## 5. Baseline (do not revert or redesign)

- Everything the calibration build made: lorry pull-away spread, `startRead` / `startLookS`, the
  edge spawner, `letZipperIn` (one zipper per driver, the two deadlock fixes), `zipQueueKmh` and
  the zipper's queue gap `s0 + v·0.8` in `evaluate`, the zipper keeping its signal.
- Closures: `addClosure` (`src/traffic.js` ~145), the red cross at the last gantry at least 60 m
  before the block (`c.sX`, `src/msi.js` ~104), the arrow before it, the closure urge in `evaluate`
  scaled by `veh.mergeEarly` (archetypes: patser 0–0.3, white van 0–0.15, pensioner 0.8–1,
  grijze sok 0.6–1, …), `crossAhead` / `closedAhead`, the arrow-board truck and cones
  (`src/closureView.js`), the bot reading obstacle / cross / arrow (`closureThreat`,
  `src/botDriver.js` ~271).
- On-ramps (F-20 slice 4 invoegen, courtesy), exits (F-21), the split route frame (F-30 step 1).
  Their suites and targets stay.
- Reaction delays, `reactionTime`, `brakeLightRead`: not touched to buy flow.

This build changes the sim on purpose: every closure run and every queue changes. Q-22 (splits,
steps 2–3) also changes the lane-change decision; whichever lands second builds on the other and
compares against the `main` it starts from.

## 6. What to build

### Slice 1: calm queues and the rolling zip at the red cross

#### Step 1.1. Tool lines (no sim change) — *built*

In `tools/jams.js`, `closureRun` also logs every lane change (a vehicle's `lane` differs from the
previous step) from minute 4 on:
- **swaps**: lane 1 ↔ 2 changes with −200 < u < 1,400, and how many of those are at 800–1,400 m
  (alongside the block);
- **zip speed**: for every lane 0 → 1 change, the vehicle's speed at that step; print the median
  and the share under 5 km/h ("from a standstill").

Print them on the closure lines as information (no PASS / FAIL). In the `queue` case, also count
lane changes during the 100 s of the discharge count (information). Run on `main` first and paste
the output into section 9 as the before column. It must reproduce section 3's swap counts within
noise.

#### Step 1.2. Swap calming in a queue — *built*

In `evaluate` (`src/traffic.js`, the `need` / `wants` block near the end), a discretionary change
in a queue needs a bigger gain:

- **In a queue** = the driver's own speed is under `CONFIG.queueSwapKmh` (new, 40) and the target
  lane's leader within 60 m is also under `queueSwapKmh + 10` km/h (both lanes crawl).
- Then `need += CONFIG.queueSwapGain` (new, start 0.6 m/s²; comment: "how much more a driver in a
  crawl wants before changing lane (F-22)"), scaled by the driver: `× (1.4 − 0.8 × veh.antic)`,
  so a patser hops more and a grijze sok almost never (*planner's proposal*).
- **No discretionary change at all** while the driver is alongside a closed block or within 150 m
  past its end (`c.s0 − 50 < s < c.s1 + 150` for any closure in a lane next to either lane), at any
  speed.
- **Exempt**: every change that has a destination reason: the closure urge (`closure > 0`), the
  zip (`zip`), an exit (`exitWant`), the strip (lane −1), a split / route lane choice, a flashed
  driver's pressure (`pressureT`). Those keep today's rules.

Both knobs go in `src/config.js` and the HUD menu next to `zipQueueKmh` (`src/hud.js`), and in
`src/demoSession.js`'s knob list where `zipQueueKmh` is. Tune `queueSwapGain` on the closure case
(d 14) and the queue case together: swaps down, discharge must stay 1,650–1,850. Rerun
`npm run jams`; write the swap counts and through-flow into section 9 before step 1.3.

#### Step 1.3. The rolling zip — *built; zip-speed median met, standstill share not (section 9)*

A zip point `E` per closure and per driver:
- MSI closure: `E = c.sX` (the cross) for drivers with `mergeEarly ≥ 0.3`; `E = c.s0` (the block)
  for the rest, who ride on under the cross as today.
- (Slice 2 adds `E = c.s0` for everyone at a roadworks closure.)

Put it in one helper, `zipPoint(veh, c)`, and use it wherever the code now asks "is this car at the
end of its lane" for a closure (`evaluate`'s `zip` test, `letZipperIn`, the `cornered` /
`veh.zipping` tests in `laneLogic`). The strip (lane −1) keeps `closedAhead(-1, s)` and its own
rules.

**The zip zone** is the last `CONFIG.zipZoneM` (new, 150 m) before `E`. When lane 1 next to the
driver is in a queue (its nearest car under `queueSwapKmh`):
1. *The zipper rolls.* A driver in the closing lane inside the zone, signalling for lane 1, takes
   the lane-1 car just ahead of it as its pace car: its acceleration is the lower of the IDM on its
   own leader and the IDM on the pace car (so it matches lane 1's speed instead of running up to
   the block and stopping), with the block at `c.s0` always kept as a hard leader so it still
   stops if no gap comes.
2. *The lane-1 driver opens early.* `letZipperIn` takes a zipper anywhere in the zone (today:
   within `40 + v·2` m of the block), as long as the zipper is moving or standing within 30 m of
   `E`. The rest stays: the car directly behind the zipper in lane 1 lets it in, about two car
   lengths, one per driver, a driver whose leader is the zipper it let in waits for the next
   one, and the deadlock rules (alongside or right up to it: drive on).
3. *The zipper goes when the gap is there.* In the zone the zip gap test in `evaluate` applies
   (leader `1.5 + v·0.2 + Δv·0.8`, follower `s0 + v·0.8` below `zipQueueKmh`). Not before half the
   zone (`E − zipZoneM / 2`) for a driver with `mergeEarly ≥ 0.3`, so the pairs form at the zip
   point, not all along the zone.

Out of a queue (lane 1 over `queueSwapKmh`) nothing changes: the closure urge and today's zip at
the end apply.

Tune `zipZoneM` (100–200) on d 14 and d 20. Done when the zip speed median at d 14 is over 10 km/h
and under 20% of zips start under 5 km/h (planner's guess at what "rolling" measures as), and the
through-flow targets of section 7 pass. If through-flow is still under 50 after tuning, step 1.4.

#### Step 1.4. Open lanes ease off at the zip point, only if still short — *tried, dropped (section 9)*

The lane-1 driver inside the zone with a zipper signalling alongside within 20 m ahead or behind
lifts off: acceleration capped at `min(a, 0.3)` until the zipper is in or 20 m behind. Skip it and
say so in section 9 if 1.3 reaches the targets.

#### Step 1.5. Check and write down — *built*

Run the checks of section 7, re-save `npm run onrampsuite -- --save` once its targets pass, and fill
section 9 with before / after for every `npm run jams` line. Write the new closure number into the
F-61 entry's "near-layer numbers (F-22)" in `BACKLOG.md`.

**Stop here for the user to try** (play item: section 7's Try it, slice 1).

### Slice 2: the roadworks closure

#### Step 2.1. A second kind of closure

`addClosure(lane, s0, s1, kind = 'msi')`; `kind` `'works'` is the roadworks closure. Stored on the
closure (`c.kind`). For `'works'`:
- The MSI shows no red cross and no arrow for it (`src/msi.js` skips it where it builds a
  closure's faces; speed faces from the queue stay as they are).
- `crossAhead` ignores it, so the "never into a lane with a red cross" rule in `evaluate` reads
  `closedAhead` with 300 m instead of `crossAhead` with 700 m for a works closure.
- The closure urge in `evaluate` starts from the first board (`s0 − 1,000`) instead of the cross,
  scaled by `mergeEarly` as now. In a queue (lane 1 next to the driver under `queueSwapKmh`) the
  urge is off for drivers with `mergeEarly < 0.85` until the zip zone: they keep their lane to the
  end, which is the Dutch rule for ritsen. Drivers above 0.85 (most pensioners, some sokken) still
  move over early.
- `zipPoint` returns `c.s0` for everyone.

#### Step 2.2. The boards

In `src/closureView.js`, for a works closure, yellow boards on the verge of the closing lane's side
(the right verge for lane 0; the left for the leftmost lane; both for a middle lane), using the
scenery sign style already used for the roadside boards:
- at `s0 − 1,000` and `s0 − 500`: the lane-ends pictogram (lanes drawn as arrows, the closing one
  merging), distances "1000 m" / "500 m";
- at `s0 − 250`: the *Ritsen* board (yellow, black text "RITSEN" and the two merging arrows).
The arrow-board truck and the cones stay. Place them so they don't sit in a sound wall or a ramp
gore (the faults Q-26 fixes); a board that would land in a junction's ramp zone is left out.
Night: the boards take the same reflective look as the other roadside signs.

The lane map (`src/lanemap.js`) draws a works closure in yellow hatching instead of the red one.

#### Step 2.3. The bot and perception

`closureThreat` in `src/botDriver.js` reads a works closure's boards as it reads the diagonal arrow:
from the first board in sight, the lane is marked closed. In a queue the bot keeps its lane to the
zip zone like the AI (it is a careful driver, not a pensioner: `mergeEarly` 0.5). `perception.js`
exposes the boards next to the closures. `npm run bottest` gets a works closure case if it has a
closure case; otherwise the closure check in `jams` covers the sim and bottest stays as is.

#### Step 2.4. In the game and the tool

- `src/session.js` `updateClosures`: free play picks the kind with one more `sim.rng()` draw,
  taken after the existing draws and only when a closure is placed: `'works'` with probability
  `CONFIG.worksShare` (new, 0.4; *planner's guess*), else `'msi'`.
- `src/scenarios.js`: a `works` scenario next to `closure` (title "Ritsen"): same road, density and
  seed, the closure `kind: 'works'`, about text saying what to watch for (the boards, both lanes
  full to the end in the queue, the zip in pairs).
- `tools/jams.js`: a `works` closure run beside the MSI one at d 9, 14, 20, with the same targets
  and information lines.

#### Step 2.5. Check and write down

Section 7 for both kinds; section 9 filled; F-22 `status: built` with a line on what was built;
F-26's text notes that the roadworks boards and the zip exist.

## 7. How we'll know

`npm run jams` (seed 7, `reactionTime` 1); slice 2 adds the same closure lines for `works`:

| Case | Target |
|---|---|
| Closure 3 → 2, d 14 and d 20, through-flow min 4–10 | ~~50–60 veh/min~~ → mean of d 14 and d 20 40–50 veh/min (slice 1, *decided (user)*, section 9) |
| Closure 3 → 2, cars only, d 14 | ≥ 45 veh/min (the zip without lorries; added in slice 1) |
| Closure 3 → 2, d 9 | ~~no standing jam: mean speed 0–700 m ≥ 50 km/h~~ → information (was 22 km/h) |
| Closure, all densities | 0 collisions, emergency stops ≤ 1 per run |
| Closure, swaps / zip speed | information; zip speed median > 10 km/h at d 14 (step 1.3) |
| Queue release, discharge (mixed) | 1,650–1,850 veh/h/lane (unchanged target) |
| Queue release, start wave | 15–20 km/h back |
| Plain road, highest flow | 1,900–2,200 veh/h/lane at 22–30 veh/km (within 3% of before) |
| Brake tap, `reactionTime` 1 | 400 m+ lowest ≥ 40 km/h, 0 collisions |
| On-ramp d 16, 4 seeds | ≥ 3 of 4 clear, 0 collisions |

Plus:
- `npm run onrampsuite`: the F-20 slice 4 targets pass (0 collisions, emergency stops ≤ 5, stops per
  merge at d 8 ≤ 0.1). Lane-0 speeds may move: report, then `--save`.
- `npm run exitsuite`: every line of `docs/specs/F-21-exits.md` section 3 passes.
- `npm run speeds`: per-archetype driven speed at day density 10 within 2 km/h of before (swap
  calming only acts below 40 km/h, so this should not move).
- `node tools/closure.js` still runs; its numbers move (expected).
- Full check from `AGENTS.md`: `npm run build`, `simtest`, `personas`, `moments`, `bottest`,
  `worldtest`, and `sync-prompts.ts --check`. Changed numbers are expected; failures aren't.
- Review with `codex exec review` as in `AGENTS.md`.

**Try it, slice 1:** `npm run dev`, `?scenario=closure` (Red cross), stay in lane 1 into the queue
with the lane map open (U). Lane 1 rolls at walking-to-cycling pace near the cross; the cars still
in the right lane roll alongside and slot in one ahead of each lane-1 car, without stopping first.
Watch lanes 1 and 2: hardly anyone hops between them in the crawl, and nobody does alongside the
cones. Then free play at Traffic 9 with a closure: you slow down through the merge but don't stop.

**Try it, slice 2:** `?scenario=works` (Ritsen): the yellow boards at 1,000 / 500 m and the *Ritsen*
board, no red cross. In the queue the right lane stays full up to the arrow truck and the two lanes
zip there one by one. A pensioner or two still moves over early.

## 8. Not doing

- Harsher-than-real jams for the game (decided in the calibration spec).
- Changing reaction delays, `reactionTime` or `brakeLightRead` to buy flow.
- Lane swapping rules outside queues: free-flow lane changes keep today's rules.
- The roadworks' yellow lines, narrowed lanes and 90 limit: F-26.

## Needs first

Nothing unbuilt. It uses `tools/jams.js`, `letZipperIn`, `evaluate`, `laneLogic`, `addClosure`,
`crossAhead` / `closedAhead`, `src/msi.js`, `src/closureView.js`, `closureThreat`, `updateClosures`,
the `closure` scenario; all on `main` at `785f665`. Slice 2's board placement benefits from Q-26
(roadside furniture fixes) if that lands first, but does not wait on it.

## Not in this build

- Slice 1: the zip-from-standstill share (step 1.3: under 20% below 5 km/h) is 33% at d 14. The
  closure flow with lorries stays at 40–50 veh/min by decision (section 9).
- Slice 2 (Q-28): the roadworks closure.
- F-61 (far traffic): takes the new closure number from step 1.5.
- Roadworks lines, narrowed lanes and the 90 limit: F-26.
- Closures over an on-ramp (the ramp closed): F-26's I-1 note.

## 9. Results

Slice 1 build, 2026-11-29 (seed 7, `npm run jams closure`). Step 1.4 left the through-flow target
unmet; the build stopped twice to ask the user, then closed with the target revised (below).

**Tool fix (step 1.1).** Through-flow and the 1450 m headways now count only cars seen before
700 m. With a shorter jam the zone ahead falls short of cars and the edge spawner adds some in
its band at 1350–1500 m; the first rolling-zip run read ~100 veh/min because of them. On `main`
the fix changes nothing from minute 4 on (the old jam kept the zone full). The swap count reads
288 / 302 / 277 on `main` (section 3's probe: 249 / 264); the same order, counted per step from
minute 4.

**Premise off.** The red cross is not at 500 m: gantries stand every 500 m from 160, so the last
one at least 60 m before a block at 700 is at **160 m**, 540 m before the block. The zip point at
the cross is that far upstream.

| What (min 4–10) | before (`main`) | 1.2 swap calming | 1.2 + 1.3 rolling zip |
|---|---|---|---|
| Through-flow d 9 / 14 / 20 | 32.7 / 41.7 / 41.9 | 33.3 / 39.0 / 42.6 | 36.7 / 39.1 / 47.0 |
| Mean speed 0–700 m d 9 / 14 / 20 | 22 / 13 / 11 | 24 / 14 / 12 | 37 / 33 / 34 |
| Swaps d 9 / 14 / 20 (alongside block) | 288 (124) / 302 (150) / 277 (118) | 155 (0) / 169 (0) / 98 (0) | 152 (0) / 248 (0) / 236 (0) |
| Zip speed median d 14, share < 5 km/h | 20.1, 26% | 20.3, 26% | 15.2, 25% |
| Queue discharge, mixed | 1660 | 1700 | (not moved by 1.3) |
| Collisions / emergency | 0 / 0 | 0 / 0 | 0 / ≤ 1 |

Tuning tried, all inside the noise (±4 veh/min run to run): `queueSwapGain` 0, 0.6, 1, 1.5, 3;
`zipZoneM` 100, 150, 200; the zip point at the block for everyone; step 1.4 (lane 1 lifts off for
a zipper alongside: 38.7 / 34.3 / 44.7 and one collision at d 9, so dropped); the lane-1 driver
letting a zipper in at the bare gap instead of two car lengths. None reaches 50.

**Asked the user, went on (dig into lane 1).** Two more probes, both reverted:
- *Swaps that stay.* The queue swaps left are lane 1 → 2 with lane 1 at ~11 km/h and lane 2's
  leader at 35–39 km/h: a clearly faster lane, as the plan allows. Capping the acceleration term in
  a queue changed nothing; neither did politeness 0 or anticipation 0.
- *Lorries.* In lane 1, 30–38% of the cars are lorries. Each one passes 300 m ~6 s after the car
  ahead (a car: 2.5–3 s). With cars only, the closure carries **49.7 / 49.0 / 48.7** at d 9/14/20,
  and d 9 does not jam (52 km/h). Giving a lorry that zipped, or every moving lorry, 0.7–0.9 m/s²
  changed nothing (37–44). The cost is the lorry's length and its 1.6 s gap, not its pull-away:
  ~41 m of lane at 50 km/h to a car's ~25 m. That is the real effect; Dutch practice counts a
  lorry as ~1.5–2 cars.

**Decided (user): accept and retarget.** Section 7 now judges the mixed flow on the mean of d 14
and d 20 (40–50), adds a cars-only run at d 14 (≥ 45), and keeps d 9 as information.

**Two fixes after the full check.**
- Two emergency stops at d 14 were patsers running up at 50–57 km/h. The zone's tight zip gap let
  them cut into lane 1's crawl. The zone's zip test now applies only at queue speed (under
  `queueSwapKmh`), and pacing slows them first. After the fix: 0 emergency stops.
- Swap calming tipped the on-ramp d 16 run, seed 9, into a jam in its last minute (2 of 4 cleared;
  `queueSwapGain` 0 clears it). Lane 0 beside an acceleration strip (from 300 m before it to the
  end of the run-out) is not counted as in a queue: moving over there makes room for the joiners
  (F-20). After: 3 of 4.

**Final (full check, 2026-11-29).**

| Line | before (`main`) | after |
|---|---|---|
| Closure through-flow d 9 / 14 / 20 | 32.7 / 41.7 / 41.9 | 37.1 / 39.4 / 44.6 |
| Closure mean of d 14 + 20 (target 40–50) | 41.8 | 42.0 PASS |
| Closure cars only d 14 (target ≥ 45) | – | 46.6 PASS (49.0 before the patser fix) |
| Mean speed 0–700 m d 9 / 14 / 20 | 22 / 13 / 11 | 35 / 34 / 24 |
| Swaps d 9 / 14 / 20 (alongside block) | 288 (124) / 302 (150) / 277 (118) | 174 (0) / 234 (0) / 207 (0) |
| Zip speed median d 14, share < 5 km/h | 20.1, 26% | 11.6, 33% (step 1.3 asked > 10 and < 20%: **share not met**) |
| Collisions / emergency, all closure runs | 0 / 0 | 0 / 0 |
| Queue discharge mixed / start wave | 1660 / 16.9 | 1700 / 18.7 |
| Queue lane changes in the 100 s count | 92 | 83 |
| Plain highest flow / density | 2166 / 28.8 | 2166 / 28.8 (setting 32 −14%: FAIL on `main` too) |
| Brake tap rt 1 | 51 / 0 | 51 / 0 |
| On-ramp d 16 clear / collisions | 3 / 0 | 3 / 0 |
| `onrampsuite` | 1 FAIL (d 12 relative) | the same FAIL, F-20 slice 4 targets pass; re-saved |
| `exitsuite`, `speeds 10` | pass | all pass; speeds identical |
| simtest, personas, moments, bottest, worldtest, sync-prompts | pass | pass |

Full check times (first run): build 17 s, jams 162 s, simtest 11, personas 3, moments 2, bottest
15, worldtest 2, onrampsuite 254, exitsuite 304, speeds 47, closure.js 16.

The zip at d 14 still often starts from a standstill (a third under 5 km/h). These are mostly
zippers that reached the zip point before a gap came: pacing keeps them rolling up to it, not
through it. Left open (below).

Where it is lost (first probe, d 14): the arrivals settle to the through-flow from minute 4 and the queue
tail creeps back, so the bottleneck is active. Lane 2 leaves at a 2.2 s median, about the sim's
queue discharge; lane 1, which takes both lane 0 and lane 1, leaves at 2.7–3.0 s. The target
(50–60 veh/min, ~1,500–1,800 veh/h/lane) asks both open lanes to carry the sim's own queue
discharge (1,650–1,850) with no loss at the merge. The merged lane loses about a third.

