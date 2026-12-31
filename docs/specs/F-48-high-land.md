# F-48: the high land, one map for the far land (spec)

Date: 2026-12-31. Status: building; A, B and C built (Q-93 to Q-95), D to F to come (Q-96 to Q-98), all `strong` (the user's choice). Backlog: F-48.
Part of [F-48-tunnel.md](F-48-tunnel.md); its "Rules for all slices" hold here too. It replaces build D (Q-92) of
[F-48-far-skies-and-hills.md](F-48-far-skies-and-hills.md) and these decisions in it: "roads stay on level ground", "hills of 30 to 60 m" and look-outs of 5 to 8 m.
Later items on the same map: F-92 (guideway stations) and F-93 (the guideway along the motorway).

## Why

The user drove build C's hills and had imagined something else: roads going *over* the hills, for the views, and hills about three times higher. Two sketches followed; of the
second they said "it looks lovely, especially the distant vistas" and "hope to see it in game soon". They want to stick to that system.

**The picture.** You leave the motorway in the valley. The N-road swings left, right and left again up a green slope, comes over the top on its open side, and the whole country lies
there: fields, woods, a viaduct striding across a valley, a pyramid far away with the sun on it. Later the guideway carries you up round a hill twice as high as the others, the slope on
your left and nothing on your right, and you see your own track curling down ahead.

**The sketch** is the reference for how it should look and feel: `npm run dev -- --open /mockups/F-48-high-land.html` (first start about 20 s; `?ride=guideway`, `?light=dusk`; drag to look,
wheel for speed). Its planner is `mockups/F-48-high-land-plan.js`, its drawing `mockups/F-48-high-land.js`. The game does not import them; A moves the planner's parts over.

## What was decided

*Decided* by the user on 2026-12-31:

- **Hills** with tops of about 180 m, wide and soft; and rare ones twice as high.
- **N-roads** have the most freedom: over the top, with S-turns where it is too steep.
- **The guideway** goes round the peaks, at about three quarters of their height. It is **never cut into the land**: around first, otherwise over, smoothly up and down, however much support
  that takes. (The one exception, in a tunnel together with the motorway, belongs to F-93.)
- **The motorway** runs level between the hills; its own hills and tunnels come later (F-93).
- One system that later stations, merges and splits can build on.
- **Extras** that stay: views on purpose, a viewpoint lay-by, slope signs, valley life (mist and lit windows), and the user's own: **large buildings** (boxes such as factories, pyramids, half
  cones, cylinder towers), some as detailed as our terraces, others distant and basic, lit at night like today's distribution centres, in valleys, on slopes or on tops. Roads seem to head
  for them: under them, or just around them; others are only seen far off.
- Who builds: all `strong`.

*Proposals* (mine; the builder may change them if a look or a measurement says so, and notes why here): every number, name and technique below, and above all:

- **One fixed map.** The game's seed is always the same (`CONFIG.seed`), so the motorway always lies the same. The far land becomes one country of 40 by 40 km that a tool works out once
  and saves in the repo. The game only reads it: no planning while you drive, nothing that sinks or pops, the checks test the very roads you drive, and you can get to know it.
- **The guideway runs in loops** of about 45 km (13 minutes), so "do nothing and you ride on for ever" (F-89) stays true on a map with an edge.

| Premise | Source |
|---|---|
| This land and these roads look good | the user, on the second sketch |
| Roads can find such routes by themselves | the sketch: N-road 0 to 155 m, 95% of it at most 6.6% steep, 8.1% at worst; guideway at most 4.5%, never in the land |
| An N-road over a double-height hill is a mountain pass | the sketch: up to 13.6% steep, hairpins of 50 m radius |
| It feels as good with the hands on the wheel, among traffic | **a guess**: the sketch has no driving; D stops for a try |
| The guideway's height is pleasant at 200 km/h from the cockpit | **a guess**; E stops for a try |
| A frame can afford it | a guess: the sketch ran at 115 to 145 frames a second, with 84,000 trees and no cockpit, mirrors or real traffic; D and E measure |

## Baseline: what the code does now

- **Where the far land is:** `TUNNEL.b` 7,600 to `TUNNEL.c` 12,800 along the motorway (`src/tunnel.js`, `inFarLand`), one junction, `junction(2)`, bridge at s 10,590. The motorway is a `Road` (`src/road.js`:
  a point every 2 m in `px, pz, ph, pk`), the same for a seed.
- **Far N-roads** (`src/nroad.js`) are made as you go and know nothing of each other: `NEdge` (a line and a length `L`) between `NNode`s, whose `arms` appear when first asked for (`expand`). They branch
  for ever and may cross without meeting. `rootSpec` places the first one at the junction's ring. `NEdge` takes `fixed: { queue, L, bends, village }`.
- **Their height** is `roadY(s)`: `NY` (0.1) but for the ramp at the junction; `groundY(s, l)` is the profile beside it, down to `N_FIELD_Y`. **Nodes are flat:** `NY` stands in `nodeSurface`, `Path.at`, `LiveNode`
  and `buildNode` in `src/nroadScenery.js`.
- **The terrace hill** (`src/futureRoad.js`, `hillOf`): on a far N-80, a stretch that must be nearly straight for 200 m either side of its middle, wider to 330 m.
- **The guideway** (`src/guideway.js`): one lane, one way, made ahead of you from a gatehouse's seed. `topAt(edge, s)` is its height, `GW.low` 1.6 m. A `Ride` (`src/ride.js`) **moves the world** (`shift`, the park, and
  the way home of B.6), because the track has no place of its own.
- **The hills** (`src/hills.js`): noise up to 62 m on a 40 m grid of 256 cells, pressed flat round every road; roads found too late make land sink slowly (`LATE`, `sink`). `src/hillsView.js` draws it.
- **Slopes:** `player.grade` pushes and holds the car only off the asphalt (`src/player.js`, about lines 457–481). Traffic and the bot know no slope. The body's pitch follows `grade`, or `track` on the guideway.
- **Budgets measured:** riding the guideway at most 0.31 M triangles and 521 calls; `guideshots` allows 700 calls and 1.1 M.

## Rules for this plan

1. **Today's world does not change:** not the road, the traffic or the pictures at home. `skyshots -- --same`, `simtest` and `personas` give what they gave.
2. **The land and the roads are one thing for the sim and the picture.** The map is numbers: roads, heights, places. The sim may read road lines and heights from it, as it reads `NEdge` today.
   How it looks (woods, buildings, mist) stays out of the sim; `npm run worldtest` guards that.
3. **Nothing moves or pops.** The land is a function of the place. The far land has no world shift any more once E is in.
4. **Behind a switch until E:** `CONFIG.highLand`, off, with `?high=1` and a menu row "High land (try-out)". Off, the far land is as it is now. E turns it on for good and removes the switch and the old code.
5. No `Math.random`. Same map file, same country.

---

## Build A: the map (Q-93) · *built 2026-12-31*

New: `tools/landmap.js` (`npm run landmap`), `tools/lib/roadPlanner.js`, `src/farLand.js`, `src/farMap.js`, `src/farMap.json`, `tools/maptest.js` (`npm run maptest`). Nothing in the game changes.

1. **The frame.** The far junction's bridge is (0, 0); z runs along the motorway's heading there. The map is ±20 km. `src/farMap.js` turns map places into world places from `road.sample(sBridge)`.
2. **The land,** `landAt(x, z)` in `src/farLand.js`, from `makeLand` in the sketch: tops round off above 140 m, 180 m is about the highest, valley floors near 0. Two changes:
   - **The motorway's valley:** level within 340 m of the motorway's line in the far land, then easing up over about 900 m. Its far hills with the tunnel mouths stay as they are.
   - **Rare hills:** four to six on the map, twice as high, at least 8 km apart, one of them in sight from the first N-road (4 to 8 km from the junction). The tool picks tops the noise already has.
3. **Joining points.** The planner's `route` gets ends with a **place, heading, height and slope**, not only a place; and points on the way with the same (`via`). Each has a straight and level piece of its own length
   that the route may not change. Everything that meets is made of these, now and in F-92 and F-93.
4. **Hubs.** One in each cell of about 5 km, moved to the best place near it: gentle (under 4% over 80 m), not on a top, mostly in a valley or on a shoulder. Each is a roundabout, 60 m level. Neighbours are joined by
   links, so each hub has two to four arms, at least 60° apart, and every hub can be reached from the junction. Nothing leads off the map: the outermost hubs just have fewer arms.
5. **Links** are N-80s, one in four an N-minor. Planned as in the sketch (steepness, then turning, then length), smoothed, and never crossing each other without a hub. An ordinary one keeps to 8%; a link that would need more
   becomes a **pass**: at most 12%, hairpins allowed, at most three on the map, one of them over a double-height hill. The two roots leave the junction's rings with today's first 340 m.
   Curves sharper than an 80 km/h road allows get an entry in `bends`, `kmh` from 2.2 m/s² of sideways push.
6. **The terrace hill** gets its own joining piece of 700 m, straight and level, on the first link on each side of the junction, and on two others.
7. **The guideway:** two loops of about 45 km that share a stretch, so there is a split and a join; one passes within 3 km of the junction. Two lines side by side, one for each direction, 12 m apart (only one is ridden until F-92).
   Its way and height as in the sketch: at three quarters of the land's height round it, land above that costs double; then the lowest line that is **at least 3 m over the land everywhere**, climbs at most 4.5%,
   with `GW.vertR` 5,000 m at the tops and dips. Radius at least 1,500 m. It passes over N-roads with `GW.free`.
   **Stops:** six to ten places where it comes within 600 m of a hub, at most 12 m over the land there, level and straight for 400 m. They are joining points, kept free for F-92.
8. **Order:** land, large buildings' sites (F.1), motorway, hubs, guideway, links. A link goes over or under the guideway by the heights; the guideway never gives way below its rules.
9. **Kept for later in the file:** `motorways` is a list (one now), and each guideway stretch may name a motorway it follows. Nothing reads that yet.
10. **The file** holds places every 20 m with heights in centimetres, hubs, bends, stops, sites, viewpoints (D.5) and a version. At most 600 kB. `farMap.js` turns a link into a line with a point every 2 m when first asked for.
    `landmap` also draws the map with its heights as a picture into `runs/landmap/`, as the sketch's map; look at it before you accept the map, and try other salts until you like the country.
11. The tool may take a few minutes; run it in the background. The game never plans.

| # | Requirement | Check (`maptest`, under a minute) |
|---|---|---|
| A1 | It joins | every link starts and ends on its hubs within 1 cm, 0.1° and 1 cm of height; every hub reachable from the junction |
| A2 | Steepness | ordinary links at most 8%, passes 12%, guideway 4.5%; tops and dips at least 1,500 m round on N-roads, 5,000 m on the guideway |
| A3 | Bends | N-80 at least 100 m, passes 40 m, guideway 1,500 m; every bend under 230 m has its advisory speed |
| A4 | The guideway stays out of the land | at least 3 m over `landAt` on every metre |
| A5 | Nothing meets by accident | links at least 60 m apart but at hubs; at least 5 m of height where a link and the guideway cross |
| A6 | It is high land | tops of 150 to 190 m, 4 to 6 rare ones of 300 to 380 m; at least half the links climb over 80 m |
| A7 | Loops close | round each loop and home, both ways |
| A8 | It is the same each time | running the tool twice gives the same file |

**Show the user the map picture** when it is accepted; do not wait for an answer.

**As built** (steps 1 to 11 *built*; salt 7): 64 hubs, 89 links, 621 km of N-road, 22 of them N-minor, 3 passes, all over a rare hill, one of those 5 km from the junction. Loops of 50.0 and 56.7 km, 7 stops at most 7.6 m
over the land, the line at most 177 m high and 130 m over the land. 17 buildings. `landmap` takes about a minute, `maptest` 1.5 s. What differs from the steps above:

- **Order (8):** the guideway goes before the hubs. It can only hang low where the land falls away both ways, so it picks its stops on shoulders and the hub of that cell comes to stand beside each. The buildings that only stand far off come last.
- **Links and the guideway (8):** a link goes under where there is room, else over it on a bridge: 6 of the 27 crossings. **C must build those bridges**, not only the ones over "the guideway's foot".
- **Loops (7)** are 50 and 57 km, 15 and 17 minutes, not 45: what came out once the bends, the climbs and the stops kept their rules on this land.
- **The valley (2)** has 460 m more level room round the junction, for its rings and the first 340 m of the two roots.
- **The file (10)** holds the control points of a smooth curve (a uniform cubic B-spline) about 20 m apart, in millimetres: with places in centimetres the slope and the bends came out rough. Read it only through `lineOf` in `src/farMap.js`.
- **Viewpoints** are an empty list: D.4 fills it. `tracks[].follows` is there for F-93, always null.
- **The junction's ramps:** a root link lies level at 0.1 m from the ring on. In C the junction's own ramp (`roadY`, down from the ring's 6 m) goes over its first metres; `maptest` checks that the link is straight and level there.
- **Beyond the tunnels** the map is all high land: links cross the line that the motorway follows at home. They stay clear of the far motorway, both tunnels and their dykes, but C must see that home is never drawn there with them.
- **`worldtest`** lets no sim module import `src/far*`. C needs an exception for `farLand.js` and `farMap.js`, which hold numbers only.
- Some links run beside the stretch the loops share, for a kilometre or more: look at it in D.

---

## Build B: cars that feel a slope (Q-94) · *built 2026-12-31*

`src/player.js`, `src/traffic.js`, `src/botDriver.js`, `src/botNroad.js`, `tools/slopetest.js` (`npm run slopetest`). No map needed: the tool gives a road a made-up height.

1. **One question for everybody:** a road may have `gradeAt(s)`, metres up per metre along s; none means 0 and changes nothing.
2. **You:** on the asphalt `g * grade` works on you as it already does off it, going both ways. The body leans with it. Standing still on a slope without the brake you stay (a car with a hold), up to 15%.
   Your cruise holds its speed uphill as far as the power goes, and brakes on the way down.
3. **Traffic:** a car's most acceleration is what its power leaves: `P / (m v) - g * grade`, never more than now. Cars hardly notice 8%. Drivers ease off by up to 5 km/h just before a blind top.
   The far land's lorries have 700 kW: about 90 km/h up 6.5%, and they do not take passes. Down a slope everybody keeps their speed; their gap grows by up to 20%.
4. **The bot** holds its speed by the pedals as you would; its bends have their advisory speed.
5. Sound: the engine's load follows the pedal, so nothing to do but listen.

| # | Requirement | Check |
|---|---|---|
| B1 | No slope, no change | `simtest`, `personas`, `bottest`: the same numbers as before, to the last digit |
| B2 | You climb | full throttle up 8% from 80: no less than 80; hands off down 6%: the speed grows; standing on 12%: still |
| B3 | Traffic climbs | 20 minutes over a hill of 150 m at 7 and 12 cars a minute, 3 seeds: 0 collisions, no standstill, cars within 6 km/h of their speed on the level |
| B4 | The bot | drives it with 0 touches |

**As built** (steps 1 to 5 *built*; `src/slope.js` holds the numbers, `slopetest` takes about a minute):

- **`gradeAt(s)` (1)** is asked of the road's *line* (`player.road`, `Traffic.road`), along s; `MapLine` of build A has it already, so C only has to make it the edge's `line`. The height you are drawn at stays `roadY`.
- **A blind top (3):** up to 3.5 km/h off, not 5: at 5 a free car came up to 7.4 under its own speed on the level, where B3 allows 6.
- **Lorries (3)** have 15.9 W/kg (700 kW for 44 tonnes): 90 km/h up 6.5%, 73 up 8%. The four numbers per kind of car are engine power only, without air or rolling.
- **Passes (3):** `fixed.pass` on an `NEdge`: no lorry starts there, and at a roundabout none turns onto it while there is another way out. **For C:** hub 44 of the map has only a pass and one other road, so its lorries still go over; keep them off that other road or let them turn back there.
- **The cruise (2)** brakes on the way down only for what the engine and the air don't hold back; the brake lights show it.
- **The bot (4)** needed nothing: its pedals follow the speed it wants, and it knows the bends' advisory speeds.
- **Sound (5)** was not listened to: nothing in the game has a slope until C.

---

## Build C: the N-roads on the map (Q-95) · *built 2026-12-31*

The sim and the numbers; the look follows in D. `src/nroad.js`, `src/futureRoad.js`, `src/session.js`, `src/hills.js`, `src/perceptionWay.js`, `tools/hillstest.js`. All behind `CONFIG.highLand`.

1. **Edges from the map.** With the switch on, `rootsOf` for the far junction gives the map's two roots, and a hub is an `NNode` of type `roundabout` whose `arms` are the map's links. Each link is one `NEdge`, whoever asks for it from
   whichever end: keep them by id. `NEdge` gets `mapped`, beside `fixed`: a line, `L`, bends, village, terrace hill, height. Seeds for villages, traffic and planting come from the link's id.
2. **Height.** `roadY(s)` is the map's; `gradeAt(s)` its slope (B). A node has `y`; put it wherever `NY` stands for a node now (Baseline). The junction's own ramp stays as it is and meets the link's level start.
3. **The ground beside the road:** the profile to the ditch as now, hung from `roadY`; then a bank of about 1 in 3 easing into the land, as `cut` in the sketch does it. Where the ground falls away more than 8% there is no ditch.
   A link never needs a bridge, except over a road or the guideway's foot. `groundY` and the picture's land are the same function: `groundAt(x, z)`, `landAt` with the cuttings, in `src/farLand.js`.
4. **`Hills`** gets a second source: the grid is filled from `groundAt` and nothing is pressed, waits or sinks. Its cells beside a road are 10 m or finer, so the land meets the verge (a second, finer grid near you is fine).
5. **The way home.** Each hub knows the shortest way to the junction. The arm that leads there has the motorway's number on its sign. Beyond 15 km the sign says so without a place.
6. **No gatehouses** with the switch on, until E.
7. **Off the road** you can still drive to 200 m; the field is the land now, with its slope.

| # | Requirement | Check |
|---|---|---|
| C1 | You sit on the road | bot, 5 traffic seeds, 20 minutes each, over 4 links and a pass: your height is the road's within 1 cm, no jump over a node (2 cm), 0 collisions |
| C2 | The land meets the road | `hillstest`: at both strip edges of every link, every 10 m, the land is within 5 cm; no land above the asphalt; none under the guideway's line less than 3 m |
| C3 | You find home | following the motorway's number from every hub ends at the junction |
| C4 | Switch off, nothing changed | `hillstest`, `tunneltest`, `guidetest` as before |
| C5 | No hitch | making the longest link takes at most 4 ms; the grid at most 1 ms a frame |

**As built** (steps 1 to 7 *built*; `?high=1` in dev; `src/farRoads.js` is the map as edges and hubs, `src/farGround.js` its ground):

- **The checks** have a tool of their own, `npm run hightest` (about half a minute), so that `hillstest` stays what it was for C4.
- **The ground (3)** is a grid of its own that lies still on the world, a height every 10 m, blended as the shader does it; the car's wheels, the trees and the picture all read that. Under a road it dips 1.4 m out of the way and the road draws
  its own strip to 31 m out (`CUT.out`). It is in `farGround.js`, not `farLand.js`.
- **No ditch (3)** also where the road itself climbs more than about 3%, because water lies level; each side has its own. About a fifth of the roadside has one.
- **Bridges (3):** the six places where a link goes over the guideway, worked out from the ground: rails hold you on them, and you can drive under them. The deck, rails and piers are plain: D's to judge. No bank comes within 3.1 m under the track.
- **`Hills` (4)** keeps two grids, 40 m a cell to 5 km and 10 m a cell to 1.3 km, 200 cells a frame at most. `HillsView` has finer rings with the switch on (5 m to 240 m from you) and blends the two between 900 and 1,100 m.
- **Lorries:** besides the three passes link 52 has none, as it only leads to one (hub 44).
- **The bot** cut over the middle of the road in hairpins and hit a car there; it now aims nearer in bends of 50 km/h and tighter. With more bends in sight it slows for the one that asks it first.
- **The old church** beside the motorway is not there with the switch on: link 1 runs through its village, 55 m up. The gables stay. **For D or F:** give it a place on the map if it is missed.
- **For D:** the land falls up to 95% steep beside the pass of link 70 (136 m out), where it goes down to a valley; the road's strip is a darker green than the land behind it; signs of bends that follow each other closely crowd; there are no farms yet.
- **Found, not touched:** every junction's crossing road has a step of 6 cm at the foot of its ramp (`crossRoadY`); `guidetest`'s D4 (cars that join and leave your chain) already failed before this build, and still does with the same lines.

---

## Build D: the high land to look at (Q-96) · stop for the user

`src/hillsView.js`, `src/nroadScenery.js`, `src/trees.js`, `src/environment.js`, `src/main.js`, `tools/skyshots.js`.

1. **The land** out to the horizon: 10 m cells near you, 40 m to about 3 km, 160 m to 12 km. Rings that follow you, whose edges never show a gap; a cell never changes its height while you see it, but by blending over distance.
   Meadows, crops, hedgerows and their colours as in the sketch, over the slopes; crops only where it is nearly level.
2. **The haze goes further in the high land:** by day it ends at about 12 km from a top and about 4 km in a valley, blended by your height; in every sky in its own colour. The vistas are what the user liked best: judge this first.
3. **Woods** on the slopes and small ones in the folds, single trees along the fields, tree rows beside the N-road; far ones as pictures through `TreeField`. Farms on slopes and a village in most valleys, simple boxes as in the sketch.
4. **Views on purpose** (*extra*): from each top, and from two more places per link where most land lies open, no tree or bank stands in the 60° towards the widest view for 400 m of road. `landmap` finds them (`viewpoints`): add them to the map here.
   Over a top the road passes on the side that is open.
5. **A viewpoint lay-by** (*extra*) near the top of each pass and of three other links: the lay-by of F-89 B.5 (`BAY`, `bayOuter`), on the side of the view, with a P sign, a low wall and a bench. Standing still there with your hands off, `Gaze` wanders over the land.
6. **Slope signs** (*extra*): before 300 m or more at 6% or steeper, the Dutch signs J6 (steep climb) and J7 (steep descent), with the percentage, 150 m ahead in the far land's own style. Hairpins: the bend sign with the advisory speed, and chevrons.
7. **The road itself** follows its slope and its bends without corners (a cross-section at least every 4 m under 150 m radius). Guardrails where the land falls more than 3 m within 10 m of the verge. Water, planters and pale concrete as now on level parts;
   on slopes a verge without water.
8. Mirrors, shadows (the sun's shadow follows your height), headlights and the traffic's far cars work at height: look at each.
9. The menu row "High land (try-out)"; "Start in the far land" with it on starts there.

| # | Requirement | Check |
|---|---|---|
| D1 | It looks like the sketch | stills from the same kinds of place beside the sketch's: a climb, a top, a valley, a pass, in all seven skies |
| D2 | Nothing pops | a clip of 60 s over a top at 80 km/h, frames compared as in `skyshots`; no land edge or gap in 200 stills |
| D3 | Budget | on a top by day, the worst view: at most 1.3 M triangles, 750 calls, and at most 2 ms a frame more than build C |
| D4 | Readable | a braking car at 60 m, uphill and against the sun |

**Stop here for the user to try; the answer changes what comes next.**
**Try it** (`blocks: yes`): menu, "High land" on, "Start in the far land", leave at the junction. Drive over the first hill to the viewpoint, then follow the signs to the pass. Do the climb and the bends feel good in the hands? Are the hills high enough, and
the bends tight enough? Is the pass a treat or a chore? Demo clip: `high-road`.

**As built (2026-12-31):** steps 1 to 9 *built*. What differs from the plan, or is good to know:
- **The land (1)** is three grids of 256 by 256 heights: 10, 40 and 160 m a cell, to 12.2 km, blended by distance (900 to 1,100 m and 3.7 to 4.7 km). The colours of fields, crops and hedges are one shader function (`src/farFields.js`) for the land and for the strips
  beside the roads, so the strip no longer shows. A strip's outer part is drawn a hand nearer to the eye than it lies, or the land's larger triangles show through it.
- **The haze (2)** has a row per sky for the valley and for a top (`HIGH_HAZE` in `src/environment.js`), blended between 12 and 75 m of height.
- **Woods (3)** come from one number a place, on a 40 m grid (`woodHere`): the shader makes the land dark there and `src/farWoods.js` plants the trees, in tiles of 624 m to 2.5 km; past that the dark alone reads as wood. They are not in `TreeField`'s own mesh (some 17,000 trees), only their
  near ones are. No wood within about 35 m of a road. Farms, villages and every road of the map far off are in `src/farPlaces.js`; a road's ribbon lies 25 cm under the road that is drawn whole, so nothing has to give way.
- **Views (4):** `tools/lib/viewpoints.js`, 289 of them; `landmap -- --views` finds them again in seconds. Trees that would stand before one within 350 m are left out, over 400 m of road. A bank is not dug away, and no road was moved: "on the side that is open" is not done, the views are on
  the side that is open instead.
- **Lay-bys (5):** links 53, 63 and 70, and links 0, 33 and 54. Link 0's is at 3.5 km, on the first hill from the junction. The view of a lay-by lies ahead and to the right as you stand there, so that the gaze can reach it; the gaze follows the menu's setting for looking around. Link 1, on the other side of the junction, has no place that is straight, not steep and open at once.
- **Signs (6):** bends closer than 150 m share one sign (the winding one), a hairpin among them keeps its own; that is 831 instead of about 2,400. Slope signs before 127 stretches, up to 12%.
- **The way to a pass** (not in the plan, but "follow the signs to the pass" needs it): from every hub the direction sign has two white peaks at the arm that leads to the nearest pass; from the junction that is link 63, 31 km out.
- **Guardrails (7):** the plan's 3 m within 10 m never happens, as the banks are 1 in 3 at most. They stand where the land lies 3.5 m lower at 31 m and 10 m lower at 60 m: 279 of them, 130 km. They hold the car, as the lay-bys' walls do (`RAIL`, `railAt` in `src/nroad.js`; `hightest` D7).
- **At height (8):** headlight beams and a lorry's trailer lay level on a slope; they follow it now.
- **Lit windows** in the houses, plain ones, are here already; F's own (7) can take their place.
- **For E or F:** the bridges' decks and piers are still plain; the land beside link 70's pass is still 95% steep at 136 m out.
- **The checks:** `npm run highshots` (stills, `--walk`, `--pops`, `--budget`, `--cost`).
- **Measured:** D1 stills beside the sketch's, in all seven skies; D2 no hole in 400 looks from 100 places, and at most 0.001% of the picture changes at once over 1.2 km; D3 at most 576 calls and 0.87 M triangles over five tops at density 25, 0.5 ms a frame more than build C; D4 a braking car at 60 m reads uphill
  into the low sun, dry and in rain. `skyshots -- --same`: today's world is the same picture. `guidetest`'s D4 still fails as before. The full check took about 9 minutes, `hightest` 40 s of it (its C5 is timed, so run it alone).

---

## Build E: the guideway round the hills (Q-97) · stop for the user

`src/guideway.js`, `src/ride.js`, `src/chains.js`, `src/guidewayView.js`, `src/rideSights.js`, `tools/guidetest.js`, `tools/guideshots.js`.

1. **The track from the map.** `Guideway` hands out the map's stretches as edges, with their real places. `topAt` is the map's height, `bankAt` as now. Splits and joins where the loops part and meet; `defaultArm` keeps you on the loop you are on.
2. **Getting on and off, for now:** at each stop a 600 m arm from the hub to a gatehouse as today, and from there today's `first` and `off` edges as ramps onto and off the line, made by the planner with the stop's joining points (add them to the map here).
   One direction at each stop, taking turns round the loop. This is a stand-in: F-92 replaces it.
3. **The world stands still:** remove `Ride.shift`, the park, `homed` and the made-up ways off (`wayOff`). Coming off, you are on the map's N-road. The way back to the motorway is C.5; the stop near the junction has the motorway on its sign.
4. **Pillars:** up to about 12 m as they are. Higher: fewer and heavier ones, 60 to 90 m apart, wider at the foot, with a deck that grows deeper towards them; the sketch's thin ones looked like a comb from afar. The user's words: "even if it takes lots of support".
   Where the deck is within 6 m of the land: a low wall instead of pillars, never a cutting.
5. **Far off** the whole line in sight is drawn to 6 km, simply: seeing your own track curl round the hill ahead is the best view there is.
6. The sights beside the track (`rideSights`) get their places from the map, on the land. The airliner stays.
7. **On for good:** `CONFIG.highLand`, the menu row and `?high` go; so do the old far N-road making (`expand` for `far`, the gate arm in it), `hillsH`, `press`, `LATE`, `KNOW`, sinking and waiting. Search for what only they used. `guidetest`, `hillstest` and `tunneltest` move to the map: same game seed, other traffic seeds.

| # | Requirement | Check |
|---|---|---|
| E1 | It rides as before | `guidetest` parts B and D on the map, two hours: nothing jumps (3 cm, 0.5°), the chains keep their rules (D4 failed before this plan: no worse) |
| E2 | Comfort | at 200 km/h at most 0.7 m/s² up or down and 1.0 m/s² sideways after the bank |
| E3 | Round and round | hands off for 60 minutes: never a gatehouse, over 3 laps |
| E4 | Never in the land | as A4, with the ramps |
| E5 | On and off | at every stop: on by the bot, off at the next, onto the right N-road, 0 touches |
| E6 | Budget | `guideshots`: at most 1.3 M triangles and 750 calls, worst frame 70 ms |

**Stop here for the user to try; the answer changes what comes next.**
**Try it** (`blocks: yes`): "Start on the guideway", hands off, one lap (13 minutes), once by day and a part at dusk. Does it climb as you hoped, are the high viaducts beautiful or frightening, and is one lap long enough before it repeats? Demo clip: `high-guideway`.

**As built (2026-12-31):** steps 1 to 7 *built*. What differs from the plan, or is good to know:
- **The line (1)** is the map's own lines (`src/guideMap.js`: a `main` loop each way with the shared stretch, a `side` loop, and a ramp `on` and `off` at each of the seven gates), cut into edges wherever a ride can turn. A lap is 50 or 57 km: 15 to 17 minutes, not 13. Its banks are the bends' own, at the planned speeds.
- **On and off (2):** each stop has a gatehouse on its hub's N-road arm, with an `on` ramp (1.7 to 3.1 km) and an `off` ramp (1.6 to 2.9 km) to the line; six stops are on one direction and one on the other (taking turns). The map grew by the gates and their ramps: 523 kB of 600 (was 519).
- **Decks that lie against each other** (`GuideMap.matchBank`): where a ramp or the side loop runs beside another line (within `GW.noseGap`) it takes that line's bank there, easing into it over 150 m before the nose, scaled to its own speed. Without it the two decks twisted up to 7° against each other at a join. The car sits on the red lane, 2 cm over the deck's top (`GW.lane`), eased in over 30 m at a gatehouse; chain cars sit there too.
- **The world stands still (3):** `Ride.shift`, the park, `homed` and `wayOff` are gone; the far line's world shift with them.
- **Pillars (4)** as described: pillars 35 m or so apart to 12 m over the land, heavy piers 75 m apart with a deeper girder above; a low wall where the deck is within 6 m of the land.
- **Far off (5):** `src/guidewayFar.js` draws the whole line in sight to 6 km, in areas of 3 km. The near decks stream in chunks of 200 m to 1.4 km.
- **Sights (6)** come from the map (`tools/lib/guideSights.js`, 6 sails, 6 rows of turbines, 6 terraces, all at least 213 m from a road or track); the airliner stays.
- **On for good (7):** `CONFIG.highLand`, the menu row and `?high` are gone, with the old far N-road making, `hillsH`, `press`, `LATE`, `KNOW`, sinking and waiting. `guidetest`, `hillstest`, `tunneltest` and `maptest` read the map; the game's seed is the map's, the traffic seeds stay as they were.
- **F9 in the far land:** the high land and its track stay drawn in either look, and the ride goes on; before this the hills and track vanished in the far land's *now* look (`guideshots` C6).
- **Found, not touched:** at gates 1 and 6 the `on` and `off` ramps of a gateway cross each other at grade (about 830 m and 130 m from the gatehouse): `tools/lib/guideWays.js` lets the two ramps run beside each other near the gatehouse (`meet`, exempt for `flat + 300` m) but does not forbid one crossing to the other's side. `guideshots` E3 flags it at gate 6 (2 of its 21 places); the other 19 pass. To fix in the planner and the map made again.
- **The checks:** `npm run guidetest` (39 runs, 26 s), `npm run guideshots` (`--only=C1,C3,C6,D6,E3,E4,E6`, about 6 minutes), `hillstest` (76 s), `tunneltest`, `maptest` (2 s). The project's full check passed: `build`, `simtest`, `personas`, `moments`, `bottest`, `worldtest`, `junction`. `E3` (nothing in the way) ignores the deck's own materials on its own line's deck, since where two decks lie against each other they are drawn as one deck; its own kerb, lamps and lane are the track, and gatehouse walls, signs and posts still count.
- **Measured:** E1 39 runs ok, 0.1 cm up at the worst jump, 0.07–0.09° in heading, lanes never lean over 0.5° a step; E2 up and down 0.67, sideways 0.98, along 1.46 m/s², bank 7.5°, decks at least 4.61 m apart; E3 (guidetest) two hours hands off over three seeds: 7 to 8 laps, 3 to 4 in the first hour, never a gatehouse; E4 3.40 m over the land at the least; E5 on and off at every stop by the bot, 0 touches, 0 collisions in 20-minute rides; E6 at most 596 draw calls, 0.90 M triangles, the longest frame 45 ms, flat after 14 places. C3 worst 1.17 cm. `tunneltest`: 5 seeds, A3 passes with the map's own seed. `worldtest` passes.

---

## Build F: large buildings and valley life (Q-98)

New: `src/farGiants.js` (view), shapes shared with `src/futureHill.js` and `src/landmarkScenery.js`. The sites are in the map since A.

1. **Sites** (made in A, before the roads): 14 to 18 on the map, each with a place, a turn, a kind, a size and how a road meets it.
   - **Kinds:** a *box* (factory, 120 to 240 m long, 25 to 45 m high), a *pyramid* (rough overgrown terraces with a glass spine, 90 to 150 m), a *half cone* leaning on a slope (terraces on its round side), a *cylinder tower* (30 to 45 m wide, 90 to 160 m high).
     Our own shapes, in the spirit of the pictures the user shared earlier, never copies.
   - **Where:** a third in valleys, a third on slopes, a third on tops or shoulders. At least one in sight from every viewpoint.
   - **Roads:** at five of them a road goes **under**: an N-road or guideway through an opening kept free by a joining piece (N-road 14 m wide and 6 m high, guideway 9 by 6). At six a road bends **round** at 60 to 150 m; for the kilometre before, it heads for the building. The rest only stand far off.
2. **Near ones in detail** (those a road meets): terraces with plants, awnings and people's things as in the terrace hill; factories with loading doors, a name and lit bays, after `distributionCentre` in `src/scenery.js`. Within 900 m; beyond that their simple shape.
3. **Far ones simply:** at most 400 triangles, right in outline and colour to 12 km through the haze.
4. **At night:** lamps along walls and doors as at the distribution centres, windows in warm rows that differ per floor, a red light on what stands over 100 m. From afar the lights stay as points in the glow system. At dusk they come on one after another over a few minutes.
5. **Going through one** closes in light and sound as in the terrace hill (`insideHill`).
6. **Valley mist** (*extra*) on grey mornings, thin at night: a layer below about 25 m over the valley floor, thick in the valleys, by height and distance in the haze of land, trees, pillars and buildings. Never within 80 m of you, never over a car. From a top the hills stand out of it like islands.
7. **Lit windows** (*extra*) in farms and villages from dusk on: one to three warm lights a house, at most 150 points in sight; a third go out late.

| # | Requirement | Check |
|---|---|---|
| F1 | Roads and buildings keep clear | `maptest`: openings free, nothing else within 20 m of a road |
| F2 | They stand on the land | no corner in the air or more than 6 m in the slope but where the kind asks for it |
| F3 | They look right | stills of each kind at 200 m, 1 km and 5 km, by day, at dusk, at night and in the grey |
| F4 | No jump from simple to detailed | a clip approaching each kind |
| F5 | Budget | D3 and E6 still hold, with the nearest building in view |
| F6 | Readable | a braking car at 60 and 120 m in the mist |

**Try it** (play item, does not block): one lap at night, then an N-road under a building at dusk, then the viewpoint on a grey morning. Do the buildings give the roads somewhere to go? Demo clip: `high-giants`.

---

## How we'll know, for every build

The build's own table, then the project's full check (`AGENTS.md`). Runs over a minute go through `heavy.ts` in the background. A map that changes after A is made again by `landmap`, never edited by hand, and `maptest` runs again.

## Needs first

- C needs A and B; D needs C; E waits for the user's answer on D, F for the answer on E.
- P-43 (the hills of build C) asks what the user has already answered; nothing here waits for it. P-41 (the guideway as a pause screen) stays useful: read its answer before E.

## Not doing

- A guideway in a cutting or through a hill of its own.
- Hills or slopes in today's world.
- Planning roads while you drive, or a different far land in each game.

## Not in this build

- **F-92, guideway stations:** a guideway that runs on both ways and an N-road that meets it at a building, with ramps on and off. The stops of A.7 keep the room.
- **F-93, the guideway along the motorway:** the motorway between the hills with taller tunnels, the guideway over its middle and into the tunnel with it, and splits that curl round a hill towards another motorway. `motorways` in the map and the joining points are made for it.
- Driving up from the motorway; valleys with rivers and lakes; snow.
- Rain sounds and wind for the heights.
