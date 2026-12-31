# F-48: the future off the motorway: a junction, its N-road, and a hill you drive through (spec)

Date: 2026-12-30. Status: ready to build, A (Q-76), B (Q-77), C (Q-78), D (Q-79), in that order. Backlog: F-48.
Part of [F-48-tunnel.md](F-48-tunnel.md); its "Rules for all slices" hold here too. Drawings to scale:
[mockups/F-48-future-buildings.html](../../mockups/F-48-future-buildings.html), sections 2, 3 and 4. Its other sections are later work.

## Why

The far land is 5 km of motorway with nowhere to turn off. The future should have ordinary roads too, and buildings you drive past and through.

**The picture.** Out of the tunnel, a few kilometres on, there is an exit. Down the ramp and round the roundabout the road is pale concrete, with planters along it and
water behind them. Ahead a green hill of terraces stands across the road. Your lane swings away from the oncoming one and becomes two red lanes with a rail in the middle
of each. You pass someone, drive in under the homes, and for a moment it sounds like a tunnel. Outside are a café terrace on the water and a glass walkway overhead with
people in it. Then the two lanes zip back into one, and the road goes on.

## What was decided

*Decided* by the user on 2026-12-30:

- The order: the junction, the future N-road and this hill first; then gate blocks and the pyramid; the split with the tunnel choice; the big station; driving on the guideways last.
- The red roads with a rail are guideways. For now they are 2-wide roads that split the N-road's two directions into four lanes: two going in, two coming out.
- The drawings match. **Overtaking is allowed** on the two lanes.
- Who builds: A and C `cheap`, B and D `strong`.
- The extras, marked *extra*: sound and light in the hill, future road signs, boats by the café, lit windows.

*Proposals* (mine; the builder may change them if a look says so, and notes why here): every size not in the drawing, one hill on the first N-road each side of the
junction, one in three further on, 80 km/h everywhere, no parallel road in the future.

**A change from what was said in the chat:** the far land does not have to get longer. A junction already falls in the middle of it.

| Premise | Source |
|---|---|
| A junction fits in the far land | measured: junction block 2 has its bridge at s 10,590 and is drawn from 8,770 to 11,605, for every seed; the far land is 7,600–12,800 |
| Its N-roads stay clear of the motorway and of the old places | measured, seeds 1–5: after their first 700 m at least 729 m from the motorway, 1,166 m from the gables, 1,782 m from the church |
| The hill fits on the first N-road | measured, seeds 1–12, both sides: there is a centre where the road turns at most 3.2° within 200 m either way (0° in 22 of 24) |
| Cars use the second lane and zip back without touching | measured in a throwaway script with these lengths: no contacts in any run, both directions |
| The zip is calm enough | **a guess in busy traffic.** At 7 cars a minute (normal is 6.7) braking stays around -3 to -4 m/s²; at 14 a minute cars brake at up to -7.6 and some stop at the end. C tunes it, with limits |
| It feels good to drive through | **a guess**; the clip and the user's drive after D tell |

## Baseline: what the code does now

- `src/tunnel.js`: `nearTunnel(a, b)` keeps all of 5,900–14,500 clear. `src/route.js` passes it to `setSplitZones`, and `junctionsNear` (`src/junctions.js:151`) drops a junction whose span touches it.
  The same test keeps away signs, gantries, viaducts, closures, railways, landmarks and estates. **Those stay away.**
- `src/nroad.js`: a junction's two rings are the roots of two trees of `NEdge` and `NNode`, made as you drive. `edge.C` (from `NCLASS`) holds the cross-section: `off` 1.95 (the lane's middle),
  `half` 3.62, `strip`, `ditch`. About every third roundabout is a *gate* to another motorway (`CONFIG.nroadBack`), and such a motorway has no tunnels.
- `LiveEdge` runs two `Traffic`s per edge, one lane each, `single` (no lane changes) and `managed`. `latShift` moves the lane to where the N-road has it.
- `src/traffic.js`: `closures` with `crossAhead`, `closedAhead`, `zipLeft`, `zipPoint` make cars leave a closing lane one by one. Two things there do not work on an N-road:
  they measure in `s`, which runs backwards for `dir` -1; and `evaluate` (line 1088) lets nobody into a lane that closes within 700 m, so on a short stretch nobody ever overtakes (measured: 0 of 254 cars).
- `src/nroadScenery.js` draws the road from `edge.C` and knows nothing of worlds. `src/roundaboutView.js:21` and `src/trafficView.js:232` dress N-road cars by the world at home.
- `tunnelView.far` in `src/main.js` (`inFar()`) stays true on an N-road reached from the far land, so sky, weather and your own car are already right.

---

## Build A: the junction in the far land (Q-76, `cheap`) (*built* 2026-12-30)

After this you can leave the motorway in the future and drive on, on a road that still looks like today's.

1. **`src/tunnel.js`:** add `openA: 8700, openB: 11700` to `TUNNEL`, and `export const inFarOpen = (a, b) => a >= TUNNEL.openA && b <= TUNNEL.openB && on(TUNNEL.a)`. Leave `nearTunnel` as it is. *built*
2. **`src/junctions.js`:** a function `shut(j)`: `!!zoneTest && zoneTest(j.spanA, j.spanB) && !inFarOpen(j.spanA, j.spanB)`, exported as `junctionShut`. Use it in `junctionsNear` and in `src/futureScenery.js:726`
   instead of their own test. Do not touch the test at line 82 (viaducts), nor `src/rail.js`. *built*
3. **Which N-roads are far:** `NEdge` and `NNode` get `far` (boolean). A root edge is far if its junction is: `inFarLand(j.sBridge)`, on a road with salt 0. Every edge and node made from a far one is far. No edge is far otherwise. *built*
4. **No gates from the future yet:** in `NEdge`, `gate` is false when `far`. Those roads go on for ever; you turn round at a roundabout. The random numbers drawn for other edges stay the same. (The split in a later build brings a way home from everywhere.) *built*
5. **No parallel road there:** `plan` in `src/parallelRoad.js` returns null for a far edge. *built*
6. **Cars wear the future there:** `roundaboutView.js:21` and `trafficView.js:232` ask for the world of the place, not of home: the other world if the car's edge or ring is far, home otherwise. For the two rings on the motorway junction, `worldAt(j.sBridge, home)`. `drawCar` in `roundaboutView.js` gets the flag from its callers; do not guess it from positions. *built*
7. **A place to start:** `?tunnel=exit` starts 700 m before the exit lane of the far junction (`main.js`, `TUNNEL_START`), in the far land. *built*
8. **`tools/tunneltest.js`:** check 1 now wants exactly one junction in 5,900–14,500, block 2, with its span inside 8,700–11,700. All its other "clear" checks stay as they are. *built*

| # | Requirement | Check |
|---|---|---|
| A1 | One junction in the far land, nothing else new | `tunneltest`, five seeds |
| A2 | Without tunnels nothing changes | `simtest`, `personas`, `moments`, `bottest`, `worldtest`, `junction`, `nroads`: same output as before, saved first |
| A3 | You can leave, drive on and come back | new in `tunneltest`: a sim with `tunnels` and `nroads` on; place the bot at the `?tunnel=exit` spot with `route: 'nroad'` for 6 minutes, 3 seeds: at least 2 nodes, 0 collisions |
| A4 | Far is inherited, and never leaks | new in `tunneltest`: walk each far tree 6 edges deep: all `far`, no gate, no parallel road; the trees of junctions 0 and 4: none far |
| A5 | Cars do not change on the way | stills on the ramp, the ring and the N-road: every car a future one; F9 the other way round |
| A6 | Budget | `perf` or `tunnelshots -- --drive` past the junction at density 25: at most 1,000 draw calls and 1.5 M triangles. **It was 619 and 1.39 M before the junction: measure this first** |

**Do not touch:** the tunnels' own numbers, `src/crash.js`, `src/player.js`. **Stop and ask** if A2 changes a digit, or if A6 goes over 1.5 M.


### What was built

- Steps 1–8 as written. `tunneltest` passes all 5 seeds (A1, A3, A4, and the unchanged checks).
- **The guideway dips under the far junction's bridge.** The crossing road goes over the motorway, so the existing
  low track at a bridge (`lowSpans`, 2.6 m under it) now applies at 10,590 as at every bridge. `tunneltest` check 4 was
  changed with it: the track is high (with the lift at the mouths) wherever no bridge's rise reaches, between
  `lowUnder` and `highUnder` + lift everywhere, and never steps more than 0.02 m in a metre. `worldtest` measured the
  bridge clearance.
- **`trafficView.js:232` was not changed.** It draws the motorway's and the splits' traffic and already used
  `bodyWorldAt(s, dir, home)`, the world of the place. Every N-road and roundabout car is drawn by `roundaboutView.js`:
  `drawCar` now gets the promised-world flag from its callers (the motorway junction's rings from `worldAt(j.sBridge,
  home)`; N-road edges and nodes from their `far` flag, which `NroadNet.eachCar` hands over as a fourth argument).
  It also passes the flag on for the parallel road's users.
- **A5:** `runs/a5.js` (one-off, in the ignored `runs/`) drove to the ramp (exit lane), the ring and the far N-road in
  both worlds, at density 14: every visible car that has a far body wore the world of its place (stills in `shots/a5/`).
  Caravans (their future body is Q-73, slice 2B), bicycles and tractors keep today's body, as F-48 decided. With F9
  turned round (home `promised`) the cars at the far junction wear today's bodies.
- **A new hitch on the way out of tunnel 1, and its fix.** The far junction's grass embankment and the N-road's
  alpha-tested plates first entered the scene far down the road, so their shaders were made while driving: 346 ms at
  7,001 and 356 ms at 8,490 at density 25. `Scenery.makeWarmKit` (`src/scenery.js`) adds two hidden quads (on layer 5,
  which no camera draws, so no draw call) with `M.grass` and a sign material with `alphaTest`; the start screen's warm-up
  compiles them. After it no frame on the drive from 6,850 to 11,450 is over 100 ms (the only program made on the way is
  the depth shader at 6,890 that the tunnel drive made before too; longest frame 93 ms in `tunnelshots --drive`).
- **No estate at the far junction:** opening it made `junctionAtEstateBlock(2)` find it, so `junctionHasEstate(2)`
  said yes (a 30% lorry share on its ramp and exit) although `land.js` draws no estate in the tunnel's clear stretch.
  `junctionHasEstate` now lives in `src/land.js` and asks `estateOf(b)`, the same decision the scenery uses: false
  there, and the same as before everywhere else. Its importers moved with it (`session.js`, `nroad.js`,
  `futureScenery.js`, `scenarios.js`).
- **Measured A6** (density 25, 1280 × 720, day, 9,400–12,150 past the junction, `runs/measure-far.js`): at most **776
  draw calls** and **1.47 M triangles** a frame (two runs: 776 / 1.468 M and 772 / 1.25 M). The same stretch before
  the junction: 648 calls, 1.07 M triangles. `tunnelshots --drive` through both tunnels: at most 664 calls and 1.41 M
  triangles (was 635 and 1.34 M), longest frame 93 ms on the way through tunnel 1. Median 16.7 ms.
- **A3:** on seeds 1, 2 and 3 the bot leaves at the far exit, drives the N-road for 6 minutes, passes 2 nodes and has
  0 collisions. The full check (build, `simtest`, `personas`, `moments`, `bottest`, `worldtest`, `junction`, `nroads`,
  `tunneltest`) took about 2 minutes.
- **A2:** the seven outputs match the saved ones to the digit. The only lines that differ are the wall-clock timings
  printed by `moments` (fixture run time) and `junction` (`PASS (36.1 s)` → `36.8 s`).

**Try it:** `?tunnel=exit`, take the exit, drive to the first roundabout and back. *Stop here for the user to try;* the answer does not change B.

---

## Build B: how the future N-road looks (Q-77, `strong`) (*built* 2026-12-30)

Drawing: section 2, "ordinary stretch". One lane each way, a green middle, **no rail**, no overtaking.

1. **Cross-section:** `NCLASS_FAR` in `src/nroad.js`; a far edge takes its `C` from it. `N-80`: as today but `strip` 3.8 and `ditch` [5.0, 5.4, 7.9, 8.3]. `N-minor`: today's numbers. Lanes, `off` and `half` stay, so traffic does not change. *built*
2. **The road:** pale concrete with a joint every 5 m, the lines as today. The materials `M.concrete` and the tube's rings are the family; a new material only if neither works. It must go through `markPaved`. *built*
3. **Beside it:** planters from 3.8 to 5.0 m, 0.45 m high, 12 m long with 3 m gaps, low green and some flowers in them; behind them water from 5.0 to 8.3 m; then the meadow. No reed, no reflector posts in the planters' gaps closer than today's posts.
   A planter is soft: it slows you like grass. Near a node both fade out with `ditchK`, as the ditch does. *built*
4. **Trees:** the rows further out stay; round crowns, no pollard willows. *built*
5. **Nodes:** the same roundabouts in pale concrete, a planted island, cool-white lamps. *built*
6. *Extra:* **signs.** Direction boards, limit signs, warnings and hectometre signs keep their place, size and content. The boards become diamond-ended, the figures segment digits. A limit stays a white disc with a red rim, readable from as far as today's. *built*
7. **World switch (F9):** `NroadScenery` rebuilds what stands when the world changes, as `Scenery` does. The look follows `edge.far` and the world at home: `far` = the other one. *built*

| # | Requirement | Check |
|---|---|---|
| B1 | Traffic is the same as after A | `nroads` on three seeds, same output; A3 again |
| B2 | Today's N-road does not change | `lookshots` or stills of `?scenario=nroad` before and after, compared |
| B3 | It looks as drawn | stills from the cockpit and from 20 m up: a straight, a bend, a roundabout, at day; beside the drawing |
| B4 | You can read the road | the oncoming lane, brake lights and the give-way line are as clear on pale concrete as on asphalt, in stills at 60 m |
| B5 | Budget | on the N-road at density 25: at most 700 draw calls and 1.0 M triangles |

### What was built

- **Where it lives:** `src/futureNroad.js` (new) says how it looks: concrete, planters, island, boards with segment digits.
  `src/nroadScenery.js` says where things stand, for both looks; `future(at)` decides which. `src/ringScenery.js` takes the
  road's material as an argument.
- **Two new concretes** (`nConcrete` with worn wheel tracks, `nConcreteX` plain). `M.concrete` is also the barriers' and
  bridges', which must not show lamp streaks, and the tube's rings are unlit. Both go through `markPaved`. Their picture is
  made of metres, so a joint falls every 5 m, and round a ring the joints point at its middle.
- **Easier to read than drawn:** the white lines lie in a slightly darker border, and the give-way teeth on a dark strip.
- **On the small side roads** the planters stand at 3.4 to 4.6 m: right at the edge of the concrete, as on the main road, where
  that is 3.8 m (step 1 leaves their cross-section as it is).
- **Reflector posts every 60 m** (today's: 50), so that each stands in a gap between two planters: every fourth gap.
- **Signs stand nearer the road:** at most 0.25 m short of the water, never in it. Planter bushes in front of a sign are cut low.
- **The limit's digits** have slim bars. With thick ones the 8 fell apart into diamonds; at the size they have from 40 to 110 m
  they now read at least as well as today's.
- **Also in concrete,** as they belong to the same road: the two rings and the outer arm at the motorway junction, and the
  parallel road where today's N-road has one and F9 is turned round.
- **Closed rows of trees** are oaks, three in four, with bushes between them.
- **Kept small for the budget:** planters are drawn to 340 m and flowers to 120 m, flowers not in the mirrors; a plant
  under 0.38 of full size turns into its picture at half the usual distance (`SMALL` in `src/trees.js`).
- **F9** rebuilds everything within 900 m at once (0.2 to 0.4 s, with both ways tried), the rest at the usual pace.
- **No more trees on an N-road** (after the build, both worlds). The motorway's land is built before its junctions' N-roads are,
  so its trees could not know about them. `NroadScenery.keepClear` now works such a road out from its seed (`rootLine`), follows
  it for 2,900 m instead of 1,300, and holds for farms and near trees too. On six seed runs: none left, where up to 11 stood.
- **B1:** `nroads` on seeds 1 to 3 gives the same output as before; `tunneltest` passes its 5 seeds with the same numbers.
- **B2:** 16 stills of today's N-road before and after are the same but for the vehicles and turbines that moved.
- **B5** (density 25, 1280 x 720, day, whole frame with mirrors): at most 647 draw calls and 0.95 M triangles. At the
  busiest spot (s 342) it draws as much as today's look does there. Draw time is the same within the noise.

**Try it:** `?tunnel=exit` again. Does it feel like the same country, later?

---

## Build C: two lanes each way, and the zip (Q-78, `cheap`) (*built* 2026-12-31)

Drawing: section 3. The road alone; the hill comes in D, so this build ends with a gap in the middle.

### C.1 Where, and the shape: `src/futureRoad.js` (new, no Three.js, no world)

- `hillOf(edge)`: `{ c }` or null, kept on the edge. Only far `N-80` edges. `c` is tried every 10 m from 1,030 to `L` - 680; it takes the first `c` where the heading changes least from `c` - 200 to `c` + 200, and null if that is over 4°.
  A root edge always has one if it fits; other edges if `hash01(edge.seed, 611) < 1/3`.
- With `x = |s - c|` and `k = smooth01((330 - x) / 130)`, the same for both directions:

| | formula | k = 0 | k = 1 (x ≤ 200) |
|---|---|---|---|
| middle of one direction's road, `off` | 1.95 + 8.5 k | 1.95 | 10.45 |
| half its width, `w` | 1.67 + 1.78 k | 1.67 | 3.45 |
| lane 0 (right) | off + 1.55 k | 1.95 | 12.0 |
| lane 1 (left) | off - 1.55 k | 1.95 | 8.9 |

- `roadAt(edge, s)` returns `{ k, off, w, lane0, lane1 }`; on an edge without a hill always the k = 0 column with the edge's own numbers. *built*

### C.2 Traffic

1. **`src/traffic.js`, places across the road:** a field `latOf = null` and a method `laneLatAt(lane, s)`: `latOf ? latOf(lane, s) : laneLat(lane, this.N)`. Use it in `insertAt`, `adopt` and the lateral step (now lines 1874, 1895, 2458, 2491, 2493). *built*
2. **Closures in the travel direction:** `crossAhead`, `closedAhead`, `zipLeft` and the `calmed` test in `evaluate` compare in `u` (`this.dir * s`). The `s0`, `s1` and `sX` of a closure are then places in `u`. For `dir` 1 nothing changes. *built*
3. **Short stretches:** a field `enterM = 700`, used for the two 700s of line 1088. A field `zipAll = false`; when true, `zipPoint` is `sX` for everybody, also for those who normally ride on to the end. *built*
4. **`LiveEdge`:** on an edge with a hill both `Traffic`s get `lanes: 2`, `single = false`, `latOf` from `roadAt`, `latShift = 0`, `enterM = 100`, `zipAll = true`. With `m = dir * c`, one lasting closure of lane 1, put in `closures` directly and not with `addClosure`
   (that one removes cars and looks for a gantry): `sX = m + 20`, `s0 = m + 247`, `s1 = s0 + 6000`, and an `obs` as `addClosure` makes, over `s0`–`s1`.
   `laneRange` gives `[0, 0]` for a car with `u < m - 226`. Every other edge keeps one lane and `single`, to the digit.
   **Changed (the user's choice after C5 failed; see below):** the closure has **no `obs`** (no stopped block in
   lane 1), and lane 0 makes room for a signalling zipper (`letZipperIn`). See *What was built*. *built*
5. **Poses:** `eachCar` turns a car by the slope of its lane: `atan(d lat / d s)` from `roadAt`, at most 5.6°. *built*
6. **Lorries** stay in lane 0 there. *built*

### C.3 You

1. `surface(p)`: on an edge with a hill, asphalt is where `| |lat| - off | <= w`, and where k < 0.1 the middle is asphalt too, as today; from k 0.1 on the strip between the two roads is planter (`grass`). `occ` and `lane` come from the nearest lane middle, both lanes when you are across the line.
2. Rails, as `latLo` and `latHi` on your side of the middle (sign of `lat`): at x ≤ 200 from 6.25 to 14.65. Outside, for x 200 to 330, the outer one runs out in a straight line to `N_FIELD_OUT`; the inner one goes to 0 at x 250. No jump: your place changes at most as fast as the rail's slope.
3. Your lane-half test (`x - hw < -0.15`) holds only where k < 0.1. Past that, being on the wrong side means standing on the other direction's road: the phantom goes in the lane you are in, or in both.
4. The bot's line (`src/perceptionWay.js:94`) and `placeOnNroad` use `lane0` from `roadAt`. *built*

### C.4 Drawn: `src/nroadScenery.js`

Each road by itself where k > 0, red (`RED` in `src/futureScenery.js`, to be exported) with a 0.3 m rail (`CHARGE`, the same) in the middle of each 2.7 m lane, from x 200 inward; between 200 and 330 pale concrete widening. The rail is flush: you drive over it. A broken line between the lanes. Guardrails where C.3 has them.
A sign 400 m and 150 m before the zip ("2 → 1"), and arrows on lane 1 from x 20 on after the middle.

### C.5 Requirements and checks

New: `npm run hilltest` (`tools/hilltest.js`), under a minute, seeds run side by side. It runs one far edge with a hill, both directions, for 30 minutes, at 7 and at 14 cars a minute.

| # | Requirement | Check |
|---|---|---|
| C1 | Nothing else changes | the seven outputs of A2, the same to the digit |
| C2 | The shape is right | `hilltest`: `roadAt` at x 0, 200, 265, 330 and 400; the road's middle and half-width change at most 0.1 m a metre, a lane centre at most 0.12 (the table's own formula gives 0.116, 6.6°, at the steepest) |
| C3 | People overtake | at 7 a minute at least 5 in 30 minutes over 3 seeds together; none outside `m - 226` to `m + 247` |
| C4 | Nobody touches | 0 contacts, 0 cars in lane 1 outside it |
| C5 | The zip is calm | at 7 a minute: no braking over -4.5 m/s², at most 20 s of standing in 30 minutes per direction. At 14: no braking over -6, at most 60 s |
| C6 | You can drive it | the bot, 5 minutes on 3 seeds: 0 collisions, no jump over 5 cm |
| C7 | `nroads` still holds | its overtakes count skips cars between `m - 226` and `m + 247` |

**If C5 fails**, in this order, and note the numbers here: (a) `sX` at `m - 30`, `m - 80`; (b) a driver only starts to overtake if the car in front has 60 m free ahead of it, so there is a place to go back to; (c) `enterM` 150. The first trials had the same lengths with 100 and did not
meet the limits at 14 a minute, so (b) will probably be needed; it is untried.

**C5 trials** (`hilltest` seed 1, 30 min, both ways; numbers are dir 1 / dir −1; a trial passes a
direction when contacts 0, worst braking within the limit and standing within the limit):

| trial | 7 a minute | 14 a minute |
|---|---|---|
| as written (`sX` m+20, block m+247, `enterM` 100) | ok / ok (standing 0 / 8 s) | contacts 153 / 192, brake −9 / −5.3, standing 527 / 727 s |
| (a) `sX` m−30 | contacts 7 / 15, standing 14 / 46 s | contacts 91 / 74, standing 340 / 366 s |
| (a) `sX` m−80 | ok, 0 overtakes | contacts 23 / 27, standing 181 / 217 s |
| (b) 60 m free (at m+20) | contacts 12 / 1, standing 80 / 4 s | contacts 50 / 49, standing 254 / 240 s |
| (c) `enterM` 150 (at m+20) | contacts 7 / 3, standing 14 / 25 s | contacts 89 / 82, standing 429 / 351 s |
| (a) m−30 + (b) + (c) | ok / ok, 0 overtakes | contacts 1 / 26, standing 31 / 110 s |
| (a) m−80 + (b) + (c) | ok, 0 overtakes | ok, 0 overtakes (lane 1 never entered) |

The cause: the closure block (a stopped obstacle in lane 1 at `m + 247`) is inside IDM's ~170–190 m
look-ahead of the zip point, so a car in lane 1 brakes for it from about `m + 50` (or `m + 10` at
`m + 200`). A car that pulls out to pass a car only a few km/h slower needs about 300–450 m to
pass and get the 23 m ahead of it that the zip gap asks for; the window gives it about 250 m
before it is braking, and once it is slowed, the car it passed goes by again. It then stands at
the block, where at `m + 242` the two lanes are only 2.2 m apart (k 0.75) and a passing car in
lane 0 overlaps it (the contacts). Moving the block back to `m + 200` removes the contacts but
not the standing; a looser zip gap (0.30·v behind and IDM ≥ −3.2, `zipAll` only) leaves
`hilltest` seed 1 passing 3 of 4 runs (one at 14 a minute still stands 148 s) and seeds 2–3
still failing at 14 a minute. Those were trials only; the code is as written.

**Stop and ask** if C5 still fails after (a) to (c), or if C1 changes a digit. Do not loosen a limit.

**C5 outcome (asked the user, 2026-12-30):** (a) to (c) and their combinations all failed (table above).
The user chose **let lane 0 yield**: drop the stopped block in lane 1, keep the closure's cross and
pressure, and let lane 0 drivers ease off for a signalling zipper at its lane's end. Built that way;
the C5 limits are unchanged.

**Try it:** drive to the split, pass a lorry, zip back. *Stop here for the user to try:* if two lanes feel too short, `c` ± 200 becomes longer before D is built on it.

### What was built

- **Files:** `src/futureRoad.js` (new: `hillOf`, `roadAt`, `hillRails`, `laneTurn`), `tools/hilltest.js` (new,
  `npm run hilltest`), `src/traffic.js`, `src/nroad.js`, `src/nroadScenery.js`, `src/futureScenery.js` (RED and
  CHARGE exported), `src/perceptionWay.js`, `src/session.js` (placeOnNroad), `src/player.js`, `src/crash.js`,
  `src/journal.js` (a closure without `obs`), `tools/nroads.js` (C7), `tools/clip.js` (its far-drive line).
- **The shape as planned** (C.1): `hillOf` caches `{ c }` on the edge; a root edge or one in three of the others,
  only when the heading change over ±200 m is 4° or less. Seed 1's root edge at sg 1 has none (its best is 5.4°).
- **C.2 as planned** for places (`latOf`/`laneLatAt`), closures in `u`, `enterM`, `zipAll`, poses and lorries.
- **The hill's zip (changed from the plan, the user's choice):**
  - The hill's lane-1 closure has **no obstacle** (`obs: null`): nothing stopped in lane 1 to brake for. Its
    cross is `sX = m + 20`, `s0 = m + 247`, `s1 = s0 + 6000`, `enterM = 100`, `laneRange` `[0, 0]` for
    `u < m - 226`, lorry and caravan lane 0 (`keepRight`).
  - **Lane 0 yields (`letZipperIn`, hill only):** from 140 m back (was 30), at any point of the zip (the
    queue's zip-zone test is off there), the closest lane-0 driver behind a signalling zipper follows it as
    if in front, at 1.3 times the headway, at most −2.2 m/s², one zipper per driver until the zipper is
    120 m ahead.
  - **The zip gap at the hill is judged by IDM alone:** follower IDM ≥ −2.2 and a 1 m bumper gap (not the
    23 m `gNeed`), so a zipper that is faster than the car behind can come over in a smaller gap; and the
    car coming over keeps IDM ≥ −3.5 to its new leader (`HILL_LEAD_A`).
  - **A zip move there takes 1.4 s** (was 2.2, ~50 m at 80 km/h), and a car that has just changed lane
    can want to come back at once (cooldown 0.3 s, was 2.5–7.5 s). The line-up-to-a-slower-leader easing
    (`idm(veh, nl, 0.5)`, −1.2) is off on the hill: it held a zipper 4–5 m behind a slower car, too close
    to merge.
  - **Overtaking rules at the hill** (in `evaluate`, `zipAll` only): pull out only when the car in front
    has 60 m free ahead of it, when its cruise (`max(v, v0)`) is at least 14 km/h below ours, and when the
    pass plus the zip back fit before `m + 247` (estimated from the gap, the leader's length and 0.7 of
    our cruise over the leader's speed).
  - **One fix in `NroadNet.window`:** live edges are made before `proxy` is set, so a road you were just put
    on (`placeOnNroad`) knows where you are when it first fills; before, a car could be filled on top of
    the car at the spot (the bot's C6 crash on seed 2).
- **C3/C4 as planned** on the road: the hill's asphalt, rails (outer to `N_FIELD_OUT - 5`, the same as the
  ordinary road's limit, so no step at x 330), planter middle, `occ`/`lane` from the lane middles, the
  phantom in the lane(s) you stand in on the other direction's road, the bot line and `placeOnNroad`.
- **C4 drawn:** the split road (pale concrete; red lanes of 2.7 m with a 0.3 m CHARGE rail from x 200 inward
  in the future's look, pale concrete widening 200–330), the planted middle, the broken line between the
  lanes, guardrails (inner to x 250, outer to x 330) with posts every 8 m, the "2 → 1" diamond boards 400 and
  150 m before the zip for each way, and the merge arrows on lane 1 from x 20 on after the middle (every
  25 m). In today's look (F9) the same two roads are asphalt with the planted middle and no red; planters
  stand only in the middle strip (x ≤ 244); no reflector posts in the hill, and the edge dashes skip it.
- **C2 check:** `roadAt` at x 0, 200, 265, 330, 400 as in the table; over ±420 m the road's middle steps at
  most 0.098 m a metre and its half-width 0.021; **a lane centre steps up to 0.116 m a metre (6.6°)** — the
  table's own formula, over the 0.1 first written for C2. Found in review: the requirement was wrong for
  the formula the drawing gives, so C2 now names both limits (0.1 for the road, 0.12 for a lane centre);
  `laneTurn` caps a car's pose at 5.6° as planned.
- **Numbers (hilltest, seeds 1–3):** all pass. 7 a minute: overtakes 13 over the 3 seeds both ways (at least
  5 asked); worst braking −3.2 to −4.3 m/s² (limit −4.5); standing 0 s. 14 a minute: overtakes 9–17 a run,
  worst braking −3.4 to −5.3 (limit −6), standing 0 s. Contacts 0 and no car in lane 1 outside the stretch
  in any run (a car already moving out of lane 1 is crossing over, not in it). The bot: 0 collisions, jump
  0.1–1.0 cm, 21–47 s on a hill in 5 minutes.
- **Seeds outside the defaults:** on seeds 4–9 the same holds, except that on a few seeds (7 at 14 a
  minute, 8 at 7) one car that has just finished passing is still signalling for up to 1.1 s past `m + 247`
  before its move starts (no contact, no hard brake).
- **C1 and C7:** see the check log below.

**Checked (2026-12-31):** `npm run build`; the full check `simtest`, `personas`, `moments`, `bottest`,
`worldtest`, `junction`, `nroads`, `tunneltest`: every output the same as before C to the digit, except
`worldtest`'s first line, `sim modules walked: 30 (30 in src/)` → `31 (31 in src/)` (the new
`src/futureRoad.js` is in the sim's import graph), and wall-clock timings. `hilltest` 15 s. Two check
allowlists name the new module: `worldtest`'s sim import graph and `bottest`'s list for `perceptionWay.js`.

---

## Build D: the hill, the walkway and the café (Q-79, `strong`) (*built* 2026-12-31)

Drawing: section 4. A new file `src/futureHill.js` (view), called from `nroadScenery.js` at `hillOf(edge).c`. Start from `buildHill`, `Pieces` and `frontWall` in `src/tunnelScenery.js`.

1. **The hill:** about 120 m wide, 60 m deep, 45 m to the top floor. Terraces step back on all sides, overgrown, with laundry, awnings and bicycles. A glass spine comes down to the ground between the two openings. Both long sides are fronts: you see one coming and one going. *built*
2. **The openings:** one per direction, lateral 6.25 to 14.65, 5.2 m high. A barrier stands open at the right of each way in; it never moves and stops nobody. *built*
3. **Inside:** 60 m of concrete ceiling with lamps, side doors, a few parked bicycles behind the rail. The rails of C.3 are the walls here. *built*
4. **The walkway:** glass, from the spine over the road going out, on trestles, 5.5 m clear. People in it, standing still or strolling. *built*
5. **The café:** on the right before the hill, 19.5 to 36 m from the middle, on the water, with tables, parasols and people. *built*
6. *Extra:* **sound and light inside.** `tube` in `audio.update` goes from 0 to 1 over the first 10 m and back over the last 10; lamps slide over the dashboard. No white-out: that belongs to the tunnel. *built*
7. *Extra:* **boats** by the café: a sailing boat with its sail down and a moored rowing boat, moving a little. *built*
8. *Extra:* **lit windows:** one in five homes has warm light and a curtain behind the glass; calm by day, clear at dusk with F9 turned round. *built, but the dusk is never seen: see below*
9. **Far away:** beyond 500 m a simple version of the terraces' outline and colours. The change is not to be seen. *built*

| # | Requirement | Check |
|---|---|---|
| D1 | It looks as drawn | stills at 400, 150 and 40 m, inside, from the walkway's side and looking back; beside the drawing |
| D2 | Room to drive | `hilltest`: no vertex of the hill, walkway or barrier within the openings' lateral 6.25–14.65 below 4.6 m |
| D3 | Cars stay readable | brake lights of a car 25 m ahead are clear going in, inside and coming out |
| D4 | Budget | the hill with all its pieces at most 120,000 triangles and 12 draw calls near, 5,000 and 3 far; the whole frame at most 1,000 and 1.5 M at density 25; no frame over 100 ms when it appears |
| D5 | The sim is unchanged | the outputs of C1 and `hilltest` |
| D6 | The sound closes in and opens | `tube` against `s`, printed at 5 m steps |

**Try it:** the whole way: tunnel, exit, N-road, hill, roundabout and back. The play item gets a clip.

### What was built

- **Files:** `src/futureHill.js` (new: the hill and all round it), `src/hillLight.js` (new: the light on you inside),
  `src/nroadScenery.js` (makes and drops it, keeps its road, planters, trees and farms clear of it), `src/futureRoad.js`
  (`HILL_BODY`, `insideHill`), `src/scenery.js` (two materials), `src/main.js` (light and sound), `src/tunnelScenery.js`
  (exports only), `tools/hilltest.js` (D2, D4's triangles, D6).
- **One plan, two versions.** `planOf(seed)` decides every home, awning and light once; the near and the far version are both
  made from it, so nothing moves or changes colour at the switch (500 m, with 25 m of play). The near one is made from 900 m
  on, one small step a frame, and goes to the graphics card one mesh a frame.
- **The hill's frame:** x to the right of the driver who arrives at the front, z towards them; the back is the same front turned
  round. The café, the water and the walkway are at the front only. Vertices are laid along the road's own line (`bend`).
- **Inside** has its own unlit material with the lamps' light painted in; the sun does not reach it. The road's surface, rails and
  lines within 30 m of the middle are the hill's own. Your sky light halves, exposure goes up 1.3 times, and the lamps brighten
  the dash as they pass over. No clock in it: all of it follows from `insideHill`.
- **Lit windows never get their dusk.** One in five homes is lit, and `futureHillNight` turns them up at dusk, but the far land is always
  a sunny day and a hill stands only there, F9 or not. So today you only see the calm version. The user wants every hour and all weather there: Q-88.
- **Found on the way, from build C:** the rows of trees and the reeds beside the N-road kept their old distance from the middle, so
  at the split they stood on the new road, in both looks. They now stand outside it.

| # | Outcome |
|---|---|
| D1 | stills at 400, 150 and 40 m, inside, from the side, of the café, looking back, on seeds 3, 7 and 12: as drawn, by eye |
| D2 | no triangle, near or far, in the way through over 9 hills. The rail's posts stuck in by 2 cm at first; moved behind the rail |
| D3 | clear on all three stills, a van braking 25 m ahead |
| D4 | near about 106,900 triangles in 11 draws (boats and people included, the trees on it not: they are in the shared tree field), far about 3,900 in 3. Whole frame at density 25, seed 7: at most 649 draws and 1.31 M; slowest frame 35 ms |
| D5 | see the check log below |
| D6 | 0 up to the front, 0.50 at 5 m in, 1 from 10 m in, and back the same way |

**Checked (2026-12-31):** `npm run build`; the full check `simtest`, `personas`, `moments`, `bottest`, `worldtest`, `junction`,
`nroads`, `tunneltest`, `hilltest`: every output the same as before D, apart from wall-clock timings, the order of lines from
parallel runs, and `hilltest`'s new D6 lines. Side by side they take about 2 minutes. `sync-prompts --check` clean.

---

## Edge cases

- **F9** turns the worlds round: the far junction then has today's N-road, and today's motorway at home has none of this. In today's look there is no hill: the split is drawn as two ordinary 2-lane roads with a planted middle, so the sim never changes with the world.
- **A crash or a jam at the zip:** the queue stands on lane 0 and 1; the rules for a closed lane already handle that.
- **You stand still in lane 1 at its end:** it closes; you are what the car behind brakes for, as anywhere.
- **You turn round between the rails:** the rail holds you; at x > 250 there is room.
- **Coming back onto the motorway** you may go on to either tunnel. Both already work in both directions.
- **Fewer than 3 lanes:** no guideway on the motorway; everything here is the same.

## Needs first

Nothing unbuilt. A before B before C before D: B, C and D all change `src/nroadScenery.js`. Q-64 (the shared new speed) also works with the tunnel's numbers: do not build it at the same time as A.

## Not in this build

- Gate blocks, the pyramid on legs, the ring mast and the pavilion; the split with the tunnel choice; the station. Drawn, each its own plan.
- Driving up on a raised guideway, or cars that chain together on the red lanes.
- A longer far land, other motorways in the future, a map.
