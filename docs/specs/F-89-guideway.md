# F-89: riding the guideway (spec)

Date: 2026-12-30. Status: built: A (Q-80), B (Q-81), C (Q-82), D (Q-83) and E (Q-84) (D stopped for the user, P-40; D4 left open by the user on 2026-12-31). Backlog: F-89.
Part of the far land of [F-48-tunnel.md](F-48-tunnel.md); its "Rules for all slices" hold here too. Builds on [F-48-nroad-and-hill.md](F-48-nroad-and-hill.md).
Screen states and shapes: [mockups/F-89-guideway.html](../../mockups/F-89-guideway.html).

## Why

The guideway has been over the motorway since slice 1b, and you can only look at it. In the user's books, cars drive up to it themselves, couple into chains and are carried along.

**The picture.** At a roundabout in the future, one arm leads to a blue gatehouse. A circle fills on the screen: the system takes over. You let go, the car draws up to 200, and a chain of cars slides in from
the side. You close up to a metre behind it. Fields, water and terraced hills go by. Do nothing and it goes on for ever. Press right and you leave the chain, slow down, and a counter says: manual control in 7. Then you drive again, on a quiet road with the hill you saw from above.

## What was decided

*Decided* by the user on 2026-12-30:

- Guideways are fast electric roads where you hardly steer. Cars close up into chains for the wind.
- **The gatehouse is where the system takes over.** It shows on the screen, with a bar or circle. Before you get the wheel back there is a clear "manual control in X".
- **You only choose:** left or right at a split, or off. **Staying on is the default**, for as long as you like: "like a pause screen or demo of our world".
- **200 km/h.**
- The more interesting places you see from afar, or not at all, until you get off.
- You get on at an intersection: one of its arms is the guideway.
- The track flows up and down smoothly, "as if construction cost wasn't an issue", but only as high as needed to clear what is below. Realistic, not a toy.
- No station and no map in this plan.
- The four extras, marked *extra*. Who builds: A to D `cheap`, E `strong`.

*Proposals* (mine; a builder may change them if a check or a look says so, and notes why here): every size and distance; one-way tracks; the way home (B.6); the lay-by (B.5).

| Premise | Source |
|---|---|
| The gatehouse spans two tracks, loose cars drive up to it, coupled chains run on other tracks, and the tracks lie low in the fields | the user's photo, read back to them; they confirmed the gatehouse as the takeover point |
| Riding along without driving is nice for minutes | **a guess**: C ends with a stop for the user to try |
| The chain rule in D is calm | measured in a throwaway script: from 120 m behind you are closed up in 33 s, never nearer than 0.84 m; after two cars leave a chain of six it closes in 9 s, never nearer than 0.91 m |
| An endless ride needs moving back | measured in a throwaway script: after 120 edges (2 hours) up to 291 km from the start, where 32-bit positions are 3 cm coarse |
| 200 km/h is comfortable on these curves | calculated: 0.6 m/s² up and down on 5,000 m; a bend of 2,500 m needs 7.2° of bank |

## Baseline: what the code does now

- **N-roads** (`src/nroad.js`) are made as you drive: `NEdge` (a line and a length `L`) between `NNode`s, whose `arms` appear when first asked for. `NroadNet` holds what is awake: `at` (your edge), `live`, `nodes`, `home` (the motorway you left).
  `away` is `!!this.at`. `track(p)` moves you from edge to edge; `window` decides what is simulated.
- An end of a `LiveEdge` without a node (`ends[k]` null) is open: cars drive in and out there by themselves.
- `stepAway` in `src/session.js` runs a frame off the motorway, which falls asleep once you are 1,200 m down the N-road. `Player.carried(dt, at)` lets something else (a crash) hold your car, and is the example for B.
- **The far land** has one junction, block 2, bridge at s 10,590 (Q-76). Its N-roads are `far`. **They have no way back to a motorway** except the way you came.
- `Road` (`src/road.js`): heading grows to the left; a positive `k` is a bend to the left; right is `(-cos h, sin h)`. `NLine` is a `Road` with a planned queue of `{ len, k0, k1 }`; lengths are multiples of 2 m.
- The convoys over the motorway (`convoyCars`, `Convoys` in `src/futureScenery.js`) are for the eye only and stay as they are.
- No world coordinate is ever moved: there is no floating origin.

## Rules for all builds

1. **The sim never knows the world.** `src/guideway.js` and `src/ride.js` import no Three.js and never read `CONFIG.world`.
2. **Nothing else changes.** Save the output of `simtest`, `personas`, `moments`, `bottest`, `worldtest`, `junction`, `nroads` and `tunneltest` first; after each build they are the same to the digit.
   Only `tunneltest`'s A3 and A4 may see the new arm.
3. Everything follows from seeds (`hash01`, `mulberry32`), never `Math.random`.
4. Old pieces are let go: memory and the number of edges held stay flat however long you ride.

---

## Build A: the track (Q-80, `cheap`)

A new file `src/guideway.js` and a new check. No other file in `src/` changes, so nothing can be seen yet.

### A.1 The numbers

```js
export const GW = {
  v: 200 / 3.6, vGate: 80 / 3.6, acc: 1.5, // m/s, m/s, m/s²
  low: 1.6, gateY: 0.1, deckT: 0.5, half: 2.3, laneHalf: 1.75, // m: track top, at a gatehouse, deck, half its width
  free: 4.6, vertR: 5000, bankMax: 7.5, // m under the deck over a road; m; degrees
  decide: 500, noseGap: 4.6, // m before a node your choice is fixed; the two decks part where their middles are this far apart
};
```

### A.2 The pieces

- `GwLine`: as `NLine`, straight on for 400 m before 0 and after `L`.
- `GwEdge`: `{ id, seed, kind: 'track' | 'off', line, L, k, from, end, join, crossings, turnEnd }`. One lane, one direction. `k` counts the nodes since the gatehouse.
- `GwNode`: `{ type: 'off' | 'split', edge, x, z, h, arms }`, at the end of a `track` edge. **Odd `k` is an `off`, even is a `split`**, so the first is a way off. Arms are made when first asked for:
  `off` → `{ on, off }`; `split` → `{ left, right }`, with `main` one of the two by the seed. `end` of an `off` edge is null: there stands a gatehouse.
- `Guideway`: `constructor({ x, z, h, seed })` starts at a gatehouse; `first` is its first edge. `defaultArm(node)` gives `on` or `main`.

### A.3 A track edge from 0 to `L`

1. **The turn away from the node.** `on` and the first edge: none, straight. `left` and `right`: 0.2 rad to its own side, radius 5,000 m. `turnEnd` is where it ends (0 without one).
2. Straight to `sJoin = 1,900 + 300 * r`. This part is the same with or without a join, and is at least 700 m straight before `sJoin`.
3. **Bends** until `L - 500`: each 0.2 to 0.55 rad, radius 2,500 to 5,000 m, 200 to 500 m straight between them. The first one turns away from the sibling edge: `left` to the left, `right` to the right, `on` to the left.
4. The last 500 m straight. `L` is between 3,800 and 5,200 m.

All bends ease in and out over 200 m. The first edge has the same shape.

**An `off` edge:** right 0.35 rad, radius 2,500 m, then straight; `L` = 1,400.

### A.4 Joins

Half of the track edges (`hash01(seed, 621) < 0.5`; always the first one) have `join = { s: sJoin, side, line, L: 1600 }`: another track that comes in at `sJoin`. Its line is made **backwards** from the join: start there with the heading turned
round, bend 0.35 rad to its own side at 2,500 m, then straight. `joinPose(edge, d)`: the pose `d` metres before the join, facing the way you go. `side`: for `left` -1, for `right` 1, else by the seed.

### A.5 What passes below, and the height

- `crossings`: one or two per track edge, at least 600 m apart, between `sJoin + 300` and `L - 800`: `{ s, kind: 'road' | 'canal', skew }`, 6 in 10 a road, skew at most 0.25 rad.
- The top needed: road `0.1 + free + deckT` = 5.2 m; canal 3.4 m. Held for 15 m on either side of it.
- `topAt(edge, s)`: `low`, risen to that height. Copy `lowSpans` and `underFrom` of `src/futureScenery.js`, turned upside down: the rise over `h` metres takes `2 * sqrt(vertR * h)`, half sag, half crest. Two that are closer than both their rises are one span at the higher of
  the two heights.
- At a gatehouse the top is `gateY`: on the first edge it rises to `low` over the first 173 m with the same curves, on an `off` edge it falls over the last 173 m.

### A.6 Speed, bank, the parting

- `speedAt(edge, s)`: first edge `min(v, sqrt(vGate² + 2 * acc * max(0, s - 20)))`; `off` edge: `v` up to 260, then `sqrt(max(vGate², v² - 2 * acc * (s - 260)))`; else `v`.
- `noseS(node)`: the first s on the arms, in steps of 2 m, where the two lines are `noseGap` apart. Expected: 240 to 260 m at an `off`; assert it is under 300.
- `bankAt(edge, s)`: `atan(speedAt² * k / 9.81)`, at most `bankMax`, times `smooth01((s - noseS) / 150)` past a node.

### A.7 Riding along it without a car

`walk(gw, choose, metres)` for the checks: follows edges, calls `choose(node)`. `trim(edge)`: called when you enter an edge; it forgets `from` of the previous one, so nothing behind it is reachable.
`shift(dx, dz)` on `Guideway` moves every line still held (`px`, `pz`, `cx`, `cz`) and node, joins included.

### A.8 Checks: `npm run guidetest` (`tools/guidetest.js`), under a minute, seeds 1 to 5 side by side as in `tools/tunneltest.js`

| # | Requirement | Check |
|---|---|---|
| A1 | It never ends | 1,000 edges per seed, choices at random: always a next one, `k` odd is `off`, `L` within its limits |
| A2 | It is smooth | position and heading continuous over every node and join (1 cm, 0.001 rad); radius never under 2,490 m; slope at most 2.8%, and it never changes faster than 1 per 5,000 m (5% slack) |
| A3 | It clears what is below | under the deck at least 4.6 m over each road, within 12 m of its middle; at `low` in the last 500 m of an edge |
| A4 | Tracks do not run into each other | in the first 3,000 m past a node, and beside a join, two lines are never nearer than `noseGap` again after the nose |
| A5 | Speed and slowing | `speedAt` is `vGate` in the last 200 m of an `off` edge, and changes at most 1.51 m/s² |
| A6 | Nothing piles up | after 1,000 edges at most 12 `GwEdge`s are reachable from where you are |
| A7 | `shift` moves all | every pose before and after differs by exactly the shift |

**Do not touch** any other file in `src/`. **Stop and ask** if A4 cannot be met with these radii.

*Built 2026-12-30 (Q-80).* `src/guideway.js` and `tools/guidetest.js` (`npm run guidetest`: 5 seeds side by side, about
5 s, 18.7 M checks a seed) and the `guidetest` script in `package.json`; no other file in `src/` changed. What differs
from this plan:

- **A join at a way off.** The `on` arm's join is always on its left (`side` -1), not by its seed: on its right it
  crossed the `off` arm from the same node, 0.2 m apart at 1,020 m back. `left` and `right` keep -1 and 1; the first
  edge has no sibling and keeps the seed. `guidetest` holds a join against the sibling arm too (A4).
- **Spans merge sooner.** Two crossings become one at the higher height when the gap is under the *larger* of their
  two rises, not under both: rises of different heights that overlap meet in a kink in the top. Crossings are at
  least 600 m apart and the longest rise is 268 m, so it never happens on one edge today.
- `noseS` is the first 2 m step where a point on one arm is `noseGap` from the whole sibling line (projected), not
  only from the point at the same s. It is 242 m at every node of the five seeds (the plan expected 240 to 260 at an
  off), and A4 keeps 4.6 m by the same measure from there to 3,000 m (to the off edge's end at an off).
- `GwNode` also carries `k`, `seed` and `main`; `GwEdge` carries `arm`, `sJoin` and its merged `spans`; `joinPose`
  returns `k` beside the pose; `walk` yields each edge entered and stops at a gatehouse (the check starts a new
  `Guideway` there with the off edge's seed `^ rides`, as B.3 will); `trim(edge)` and `shift(dx, dz)` are methods on
  `Guideway`, and reachability walks only arms already made. `trim` clears the previous edge's `from` **and** its
  `end`: without the second, `first` held the whole ride forward through the nodes' arms (review finding), and
  `guidetest` now counts what is reachable from `first` too (1 edge at 100 and at 1,000).
- `guidetest` also checks the gatehouse tops (`gateY`), the canal top (3.4 m), speed continuous over a node, and
  `bankAt` (zero at a node, never beyond `bankMax`).

Full check, first time: `npm run build` 5 s, `npm run guidetest` 6 s, `npm run junction` 42 s; `simtest`, `personas`,
`moments`, `bottest`, `worldtest`, `nroads` and `tunneltest` all clean (the eight tools ran in 13 minutes in all,
mostly waiting behind other heavy runs on this PC).

---

## Build B: the ride (Q-81, `cheap`)

After this the sim can do the whole thing; the screen comes in C.

### B.1 The arm at the roundabout: `src/nroad.js`

1. In `NNode.expand`, for a `far` roundabout: if it is the `b` of a `far` root edge, or `hash01(seed, 613) < 1/3`, one arm becomes the way to a gatehouse. Which: the first `minor` arm; if there is none, the first `cross`. The other arms keep their seeds and shapes.
2. That arm is an `NEdge` with `cls: 'N-80'`, `role: 'gate'`, straight, `L` = 600, no bends, no village, no parallel road, no hill. Give the constructor an option `fixed: { queue, L }` used instead of `edgePlan`. Its `b` is an `NNode` of type `'gate'` with `_arms` set to
   the one arm `from`, so it never expands.
3. `gateAt(end)` on `NEdge`: is that end a gatehouse? Wherever the code asks `rootAt(end)` to skip a node, skip a gate too: twice in `window`, in `nodeAt`, in `wanted` of `src/nroadScenery.js`, in `seeWay` of `src/perceptionWay.js`. `ends` stays null there, so cars drive in and out by themselves.
4. `ditchK` is 0 from a gate to 320 m from it.
5. In `LiveNode`, the weight for a `gate` arm is 0.15.
6. The sign for that arm says "Guideway".

### B.2 Taking over, before the gatehouse

With `d` the metres to the gatehouse and you driving toward it: from `d` = 150 on, `k = clamp((150 - d) / 90, 0, 1)`. A new `src/ride.js` exports `assist(net, p, ctl, k)`, which `stepAway` calls before `p.update`:

- Steering: `(1 - k) * yours + k * the system's`. Pedals: yours while `k < 0.5`, the system's after.
- The system steers at a point `max(12, 0.6 * v)` metres ahead in the middle of your lane: the curvature is `2 sin(a) / distance`. Find the steer value by halving on `steerCurvature` (`src/player.js`), 12 steps, and undo the power 1.7 that `Player.steering` applies to `analog` input. Return `analog: true`.
- Its pedals hold 80 km/h, and follow `p.leader` with `idmAcc` (`src/roundabout.js`).
- Cruise control goes off at `k` 0.5.
- In the last 40 m `surface(p)` gives `latLo` and `latHi`: 1.2 to 2.7 m right of the middle, seen the way you drive.
- Turning round or stopping before 150 m is always possible. After `k` 0.5 there is no way back.

### B.3 On the track: `Ride` in `src/ride.js`

1. `net.track(p)`: past a gatehouse (within 1 m of that end, driving toward it, from either side), `net.ride = new Ride(net, p, edge)`, `net.at = null`. The track starts in the middle of your lane at the gatehouse, with the road's heading.
   A gatehouse you came out of can be driven into again: it starts a new `Guideway` with seed `edge.seed ^ rides`.
2. `away` becomes `!!this.at || !!this.ride`. While riding: `near(p)` gives `EMPTY`; `limit()` gives 200; `sim.traffic` is `net.quiet`, one `Traffic` made once with density 0 and never stepped; `bodiesNear` gives nothing; `rootNear` gives null. Go through every reader of `net.at`
   and `sim.net.at` (`grep`) and give each an answer for a ride; list them in the commit message.
3. `Ride.step(dt)` per frame, instead of `p.update`: `v` goes toward `speedAt` at most `acc`; `s += v * dt`; over the end of an edge into the chosen arm, then `trim`.
4. **Your car:** `Player.riding(dt, at)`, copied from `carried`, with `at = { x, z, yaw, y, s, v, acc, pitch, roll }`. It sets `road` to the edge's line, `lat` 0, `surface` 'asphalt', `leader` null, and skips `barriersAt` and `landH`.
   The body gets the track's slope and bank **on top of** its own springs: `pitch = body.pitch - atan(slope)`, `roll = body.roll - bank` (positive roll lifts the left side; in a bend to the left the left side goes down). Put them in `p.track = { pitch, roll }`, zero anywhere else, and add them where `src/main.js` poses `playerVis`.
5. What was left of your offset and angle at the gatehouse fades over 2 s (`smooth01`): no jump.
6. **Choosing.** `ride.pick(dir)`: at an `off`, 1 is off; at a `split`, -1 is left and 1 is right. The same again takes it back; -1 at an `off` means stay on. The next node can be chosen from the moment you enter its edge until `decide` metres before it. Then it is fixed, and the indicator
   blinks from there to the nose if you leave the default. Q and E, and pad buttons 4 and 5 (`src/main.js`), go to `pick` instead of `p.indicator` while riding. Cruise keys do nothing.
7. The bot rides along and holds no keys: `seeWay` returns `{ on: 'ride' }`. `NroadPilot` gets an option `rides`: `'stay'`, or `'off'` (takes the first way off).

### B.4 Moving everything back

`ride.shift(dx, dz)` moves the `Guideway`, your car (`x`, `z`, `was`), and in D the other cars. It sets `sim.shifted = { dx, dz }` for one frame, for the view.

- Once you are 5 km down the track, and after that whenever you are more than 10 km from it, you are put at the **park**: the point 15 km out from the far junction's bridge, square to the motorway, on the side you left it. The N-roads you came from are gone by then (`window` keeps the arm to the gatehouse until you are 1,200 m past it).
- Never within 1,600 m past a gatehouse, nor on an `off` edge except as B.6 says.

### B.5 Getting off

1. An `off` edge ends at a gatehouse, from which a new `far` N-80 leads on (`fixed` plans, made together with the `off` edge so its signs are known). Which, by how many offs came before (`(k - 1) / 2 % 3`):

| Rest | Kind | The N-road |
|---|---|---|
| 0 | hill | 1,260 m straight, then as `planEdge` makes it, `L` 2,000 to 3,000. So `hillOf` (Q-78) puts its hill at 1,030; it **always** has one |
| 1 | home | the way back to the motorway, B.6 |
| 2 | plain | 400 m straight, then as `planEdge` makes it, no hill |

2. `Ride.toGate()`: the seconds until the gatehouse, from `speedAt`. The last 285 m are at 80, so the last 10 s are calm.
3. At the gatehouse `net.moveTo` that N-road at s 1, right lane, 80 km/h, `p.straighten()`, `p.track` to zero, `net.ride = null`. From here `window` and the traffic work as on any N-road.
4. **Who has the wheel.** Any steering over 0.06 or pedal over 0.02 in the last 4 s, or after it: yours at once. Until then `assist` holds the lane at 80 with `k` 1.
5. **The lay-by.** On every N-road from a gatehouse, asphalt from 3.6 to 7.0 m right of the middle, s 130 to 270, with 40 m tapers. If nobody has taken the wheel at s 90, the car indicates, moves over (`smooth01` over s 130 to 180), and stands still at s 235 in the middle of the bay, 5.3 m out. It waits there, out of the traffic
   (`lanesOcc` empty), until a pedal or the wheel moves. `surface` knows the bay.

### B.6 The way home

The N-roads of the far land lead nowhere, so one way off in three ends at the junction you once left the motorway by. The world is moved to fit it.

1. The target is the near roundabout of junction `net.home.sBridge`: `rootSpec(net.road, …, j, 1)` gives its place and its outward heading; you must arrive with that heading turned round.
2. The N-road: 300 m straight, one bend, 900 m straight. The bend turns exactly what is missing, `wrapAngle(wanted - heading at the gatehouse)`: 60 m easing in and out, arc `a = step2(600 * |turn| - 60)` (at least 20), curvature `turn / (a + 60)`. Under 0.02 rad: straight on.
3. When you are fixed for this way off (`decide`), `ride.shift` moves everything so that the end of that N-road lies exactly on the target. It is the same as any other shift, so nothing is seen.
4. The edge gets `root = { j, sg: 1, lat, G, way: net.way, end: 1 }` and a node `aansluiting`, as the `gate` code in `NEdge` does it. At the gatehouse, `net.way.roots` gets it as the N-road of that roundabout; the old one is forgotten. The motorway then wakes by itself (`rootNear`, `wakeMotorway`): it is the same `way`, so `changeMotorway` is not called.
5. Its sign says the motorway's number (`j.route`) and its place.

### B.7 Checks

`guidetest` gets a second part that runs the sim without a screen, seeds side by side; `?guide=1` and `placeAtGate(sim)` in `src/session.js` start you on the arm, 350 m before the gatehouse of the first far roundabout, at 80 (use `placeOnNroad`; `home.sBridge` is the far junction).

| # | Requirement | Check |
|---|---|---|
| B1 | The way on exists | 5 seeds, both sides of the far junction: the first roundabout has exactly one `gate` arm; no road that is not `far` ever has one |
| B2 | Nothing jumps | from 200 m before the gatehouse to 300 m past the next one: per 1/60 s your place moves `v * dt` within 3 cm, heading at most 0.5°, height at most 3 cm (shifts taken out) |
| B3 | Taking over works from bad starts | at 150 m: 40, 80 and 120 km/h, 1 m to either side, 5° off, no hands: within 0.3 m and 2° of the lane and 75 to 85 km/h at the gatehouse |
| B4 | Staying on is for ever | 2 hours at 60 frames without input: never off, 200 km/h from 900 m on, never more than 26 km from the park, memory after 2 hours within 10% of after 10 minutes |
| B5 | Choices | left, right, off, taken back, too late (450 m): each does what B.3 says |
| B6 | You get it back | with input at the count: yours at the gatehouse. Without: parked in the bay, 0 touches in 5 minutes, and one tap makes it yours |
| B7 | Home | 5 seeds, both sides you can leave from: `home` taken, the end of the N-road within 5 cm and 0.1° of the roundabout, then the bot drives onto the motorway: 0 collisions, `inFarLand` true |
| B8 | On and off again | the bot with `rides: 'off'`, 20 minutes, 3 seeds: at least 2 rides, 0 collisions |

**Do not touch** `src/traffic.js`, `src/crash.js`, `src/route.js`. **Stop and ask** if rule 2 breaks, or if B7 needs a change in `changeMotorway`.

*Built 2026-12-31 (Q-81).* `src/ride.js` (new: `assist`, `Ride`, `gateD`, `assistK`, `BAY`, `bayOuter`), `src/nroad.js` (the
gate arm, `gateAt`, `fixed` plans, the way offs, the bay, the system's wheel after a gatehouse, `startRide`), `src/player.js`
(`riding`, `pedalsFor`, `track`), `src/session.js` (the ride step, the ride keys, `placeAtGate`), `src/perceptionWay.js`,
`src/nroadScenery.js`, `src/botNroad.js`, `src/botDriver.js` (`rides`), `src/main.js` (`?guide=1`, `p.track`, pad 4/5) and
`tools/guidetest.js` (part B, ~34 s with A for 5 seeds). What differs from this plan:

- **The system's pedals** are a small speed controller (`2.5 m/s²` per m/s of error, −4 to +2.2 m/s²) that follows `p.leader`
  with `idmAcc`, and a distance law to be at 80 km/h at the gatehouse (and 0 at the bay stop). Pure IDM with `a` 1.2 could not
  reach 80 from 40 km/h in the 105 m left after k 0.5, and braked too late from 120.
- **B3's 5° is toward the lane.** At 120 km/h, 1 m right of the lane centre and pointed 5° away, the car is off the asphalt in
  8 m, and the plan's own ramp (k 0 at 150 m: 50/50 only at 105 m) cannot steer in that distance.
- **The gate arm's number** is the roundabout's N-road number (`P.num`), so the far hectometre boards and the journal have
  one; its sign still says "Guideway". `NEdge` takes `fixed: { queue, L, bends, village }`; the gate arm has no hill, the hill
  way off has `hill = { c: 1030 }` (what `hillOf` would find) and the home and plain ones have none.
- **A way off is made when the ride enters the edge that ends at its off node** (`Ride.prepare`), not with the off edge:
  `src/guideway.js` knows no N-road. The way home remembers its target and the shift is taken from where the end of it is
  at `decide` (the world may have moved to the park since it was made, `this.homed` stops a park shift after it).
  `Ride.shift` moves those made way offs too (they are tied to the track); `net.shiftEdge` moves an N-road edge and its nodes.
- **The park shift**: at 5 km ridden in this ride, then whenever more than 10 km from the park; not within 1,600 m past a
  gatehouse, not on an off edge, not after the home shift.
- **Nothing jumps at the gatehouse**: the ride starts at s = −(distance still to cover on the arm), and `getOff` carries the
  sub-step's overshoot past the gate (up to 0.46 m) so B2 holds there too.
- **The bay** (asphalt 3.6 to 7.0 m right of the middle, s 90 to 310 with 40 m tapers, full from 130 to 270) is known to
  `surface` and `groundY`; `net.autoStep` runs the indicator (from s 90), the move over (smooth01, 130 to 180) and the stop
  at 235 (it stands within 0.5 m of it); any steering over 0.06 or pedal over 0.02 in the 4 s before the gatehouse or after
  it clears `net.auto` in that step.
- **`net.quiet`**: a `Traffic` of one lane, density 0, made once, never stepped. Readers of `net.at` / `sim.net.at` and their
  answer for a ride: `net.away` (true), `net.near` (`EMPTY`), `net.limit` (200), `net.bodiesNear` (nothing),
  `net.rootNear` (null, `this.at` is null), `stepAway`'s `sim.traffic` (`net.quiet`), `nroadScenery.wanted` (no edge;
  it already guards `net.at`), `parallelRoad` (null, `p.net.at !== path.edge`), `perceptionWay.seeWay` (`{ on: 'ride' }`),
  `crash.js` (no crash away: an N-road crash stays where it was), `main.js` (away: the far land's look stays, the motorway
  sleeps).
- The journal gets `guideway-on`, `guideway-pick` and `guideway-off` on `net.events`.
- `?guide=1` starts ready at once: the scenery was prebuilt at `player.s`, which on an N-road is no longer the motorway's
  place, so the first frames dropped those chunks (their materials) while the cars' shaders were still compiling
  (`checkMaterialsReady` then hung until its 30 s fallback); the prebuild, `tunnelView.place` and the look now use
  `motorwayS(sim)` while you are away.
- `guidetest` B6 checks the bay's asphalt, the indicator, the stop, 5 minutes with no touches, and a tap; B4's memory is the
  most held over 4 minutes at 10 min and at 2 h (it varies with the node ahead); B8 counts rides over seeds 1 to 3 in the
  parent (2 each, 6 in all).

Full check, first time: `npm run build` 3 s, `npm run guidetest` 34 s (5 seeds with A and B), `npm run junction` 37 s,
`npm run nroads` 18 s, `npm run tunneltest` 22 s; `simtest`, `personas`, `moments`, `bottest`, `worldtest` same to the digit
(`moments`' per-fixture seconds vary with the load; `worldtest` walks 2 more sim modules: `ride.js` and one it pulls in;
`tunneltest`'s check count falls by 300 to 600: its A3/A4 no longer walk the gate arm as a minor or cross arm).

---

## Build C: seeing it (Q-82, `cheap`)

The plainest version that can be judged as a ride. The gatehouse, pillars and land get their real look in E.

1. **`src/guidewayView.js`** (new): draws from `net.ride` or, near a gatehouse, from the track that starts there (made when its arm comes within 1,200 m, kept for the ride). Chunks of 200 m, 1,700 m ahead and 500 m behind, at most one per frame, built and dropped as in `NroadScenery` (`begin`, `finish`, `drop`). The other arm of a node stays until its nose is 500 m behind you.
2. **The deck**, mockup section 3: slab, kerbs, red lane (`RED`), rail (`CHARGE`; export both from `src/futureScenery.js`), banked round its middle. Up to `noseS` two tracks are **one** deck from the outer kerb of one to the outer kerb of the other; from there they are two. The same at a join. Square pillars of 0.9 m every 35 m, none within 9 m of what passes below.
3. **What passes below:** 300 m of far N-road without traffic, or a canal 12 m wide, square to its skew.
4. **The land:** the far N-road's meadow (`buildChunk`, its field and tones) to `N_FIELD_OUT` on both sides, and its tree rows every 300 to 500 m, never within 12 m of a track.
5. **The gatehouse**, mockup section 2: plain blue boxes, 12 m deep, from 12 m before the end of the N-road to the end. Dark inside, so cars that come and go there are not seen to appear.
   A second track, for the other direction, leaves the gatehouse beside yours, as at a split: 0.35 rad to the left, 1,000 m long, ending behind trees. Only drawn.
6. **The lay-by** (B.5) with a white edge line and a P sign.
7. **Signs:** 2,000 and 1,000 m before a node, on a post beside the track: the arms with their names, by `directionTex` (`src/nroadScenery.js`). `off` names the village of its N-road and its number.
8. **On the screen:** `#ride`, mockup section 1, states a to h, CSS and markup copied from it; `Hud.ride(state)`, fed from a pure `rideHud(net, p)` in `src/ride.js`. The circle in b, c and d fills over the edge up to the point where the choice is fixed. A soft `audio.beep(880)` when the count starts and at 3, 2, 1; `beep(1250)` when it is yours.
9. **`sim.shifted`:** move the groups of `guidewayView` and of `nroadScenery` that still stand, by the same amount, in the same frame. `rollWheels`, spray and wet streaks must not see a leap: clear or move what they keep.
10. **The far land's weather and light stay on** while riding (`inFar()`), also after a ride. The matrix signs, closures and motorway scenery stay asleep.
11. *Extra:* **Start on the guideway.** A button in the menu under "Start before the tunnel", made the same way (`btntunnel`, a note in `sessionStorage`): the same start as `?guide=1`.
12. `tools/guideshots.js` (`npm run guideshots`), after `tools/tunnelshots.js`: stills of each mockup state from the cockpit; from 20 m up: gatehouse, nose, join, over a road, lay-by.

| # | Requirement | Check |
|---|---|---|
| C1 | The screen is as drawn | stills of a to h beside the mockup, at 1280 and at 390 px wide: nothing cut off |
| C2 | The track is whole | stills from 20 m up: no gap, no flicker (two surfaces in one plane) at a nose, a join, a gatehouse |
| C3 | You sit on it | wheels on the deck within 3 cm, also in a bank and over a rise |
| C4 | A shift cannot be seen | the still of the frame before and after: at most 1% of pixels differ by more than 8 levels |
| C5 | Budget | riding: at most 500 draw calls and 0.8 M triangles; after 30 minutes the same as after 3, and `renderer.info.memory` too; no frame over 100 ms |
| C6 | F9 | the ride goes on, nothing falls away |

*Built 2026-12-31 (Q-82).* `src/guidewayView.js` (new), `src/ride.js` (`rideHud`), `src/guideway.js` (`PLACES`, `placeOf`, `splitPlaces`),
`src/scenery.js` (a shift for the grass patchwork), `src/nroadScenery.js` (`directionTex` exported, the lay-by, `shift`), `src/hud.js`
(`ride`), `src/main.js` (the view, `Hud.ride` and the beeps, `shiftViews`, "Start on the guideway", debug hooks), `index.html` (the
bar's CSS and markup, the button), `tools/guideshots.js` (`npm run guideshots`). What differs from this plan:

- **Merged decks** (a node, a join, the gatehouse's second track): one slab from the outer kerb of one track to the outer kerb of the
  other up to the nose; the second track's red lane and charge rail are drawn only where the two lanes are 3.5 m apart or more, so no
  surface lies twice in one plane. The join's own deck starts at the join coordinate of the merged deck's last row (`ji.dB`), so the
  seam has no slit.
- **The gatehouse at the start of a way-off N-road** stands over the 12 m *before* the road's s 0, on the track side (negative s), so
  the car comes out onto the road ahead at once. Both gatehouses are plain blue boxes (`building` vertex colours) with blue gabled
  roof prisms, dark inner walls, ceiling, floor and back; a second track leaves the left opening 0.35 rad away, 1,000 m long, ending
  behind trees.
- **Signs** are 2.4 × 1.8 m boards on a post beside the track at 2,000 and 1,000 m before a node (far style, by `directionTex`).
  Split branch names come from `splitPlaces(node.seed)` (always two different places) in signs and bar; the `on` arm uses
  `placeOf(edge.seed)`.
- **The bar** (`rideHud(net, p)`): `frac` = s / (L − decide) on the edge before a node; state e also names staying on or left/right;
  state g lasts 3 s after the gatehouse (`net.gateAt`); the beeps (880 at the count's start and at 3, 2, 1; 1250 when it is yours)
  are played in `main.js` from the bar's state. `Hud.ride` keeps two `.way` spans and hides the unused one (one CSS line
  `#ride .ways{display:contents}` for the wrapper).
- **Lay-by** (drawn in `nroadScenery.buildChunk`, `layby`): pale concrete from the road's edge to `bayOuter` at road level, an outer
  white line, a bank down to the field, a P sign at s 245; reflector posts move outside the bay. No planters or water stand there
  because `ditchK` is 0 near a gate.
- **A shift** moves the `guidewayView` and `nroadScenery` parts, their trees in `TreeField`, and every vehicle's `vis.wheels` (and
  trailer axle) by the same `(dx, dz)` in the same frame. The grass patchwork (a world-position shader) takes a `uGrassShift`
  uniform and the far ground plane's texture offset follows `worldShift`, so no world-laid pattern jumps; spray and streaks are
  rebuilt each frame.
- **`tools/guideshots.js`** (`npm run guideshots`): stills of states a–h at 1280 and 390 px; gatehouse, nose, join, over a road and
  lay-by from 20 m up; the C1–C6 checks. C5 soaks 3 and 30 minutes through `__game.fastRide` (no rendering between); C4 shifts the
  frozen car by (12345.67, −9876.54) and compares the two stills with its own PNG reader. New debug hooks in `__game`: `free`,
  `fastRide`, `holdRide`/`releaseRide`, `topAt`, `bankAt`, `playerVis`, `hud`, `guidewayView`.
- **C3** measures the car's four wheel contact points from `playerVis` against the deck (top + 0.02 red lane, banked): worst 2.95 cm
  (its springs on the track), over 39 banked and 19 rising frames.
- **Old gateways are let go** (review): `guidewayView` keeps only the gatehouses the current frame needs; `gateInfoCache`,
  `pending` and `last` are pruned each update, so nothing grows over a long ride (`guideshots` checks both stay at most 4).

Full check, first time: `npm run build` 4 s, `npm run guideshots` 47 s, `simtest` 10 s, `personas` 2 s, `moments` 2 s,
`bottest` 15 s, `worldtest` 10 s, `junction` 38 s, `nroads` 17 s, `tunneltest` 81 s, `guidetest` 32 s; all eight headless tools
same to the digit (parallel seed lines in `tunneltest` are only reordered).

**Try it:** menu, "Start on the guideway". Let go. Stay on for at least five minutes, then press E and get off; once let the count run out without touching anything. Is it calm or dull? Is the take-over clear? Is 200 right?
***Stop here for the user to try: the answer changes what comes next.***

---

## Build D: the chains (Q-83, `cheap`)

1. **`src/chains.js`** (new, no Three.js). A car: `{ edge or join, s, v, a, variant, color, to }`; `variant` is hatch, sedan, estate or suv, `len` from `VARIANTS`. `to` is its choice at the next node, drawn when it enters the edge: at an `off` 1 in 4 goes off, at a `split` half and half.
2. **The rule**, for every car and for you, at 1/30 s, from the state before the step (both ends of a chain know what the other does):

   ```
   gap = distance to the car ahead, bumper to bumper, minus the wanted gap (1 m)
   want = 200 km/h with nobody within 400 m
        = min(215 km/h, v_ahead + (gap > 0 ? min(4.2, 0.3 * gap) : gap)) otherwise
   a = clamp((gap < 3 ? a_ahead : 0) + 0.8 * (want - v), -1.5, 1.5)
   ```

   On a stretch where `speedAt` is lower than `want`, `speedAt` wins.
3. **A chain is at most six cars.** The seventh keeps 60 m instead of 1.
4. **Joining.** Near a join, cars on both tracks are put in one row by their distance to it, from 1,500 m before. Each follows the one ahead in that row at 15 m, and at 1 m once both are past the join.
5. **Who comes.** At a join ahead of you, 1 to 4 cars start at the far end of the other track when you are 1,500 m from the join, timed to reach it 40 to 120 m ahead of you (7 in 10) or 40 to 120 m behind you. A car that drove into the gatehouse less than 400 m ahead of you is on the track ahead of you, with
   the same body and colour. Nobody is added within 1,400 m on your own track, and none if there are 14 already. Gone: over 1,700 m away, or at a gatehouse.
6. **Leaving.** From `decide` before a node a car that goes another way than the one ahead of it falls back to 8 m. Past the nose, the ones that stay close up again. This holds for you too. On an `off` edge everybody keeps at least 15 m; it reaches 80 before the gatehouse.
7. **Drawn** as `Convoys.draw` does it: into the traffic's own instanced batches (`visFor`, `write`, glow), in the far body, with bank and slope as your car. Brake lights below -0.8 m/s². They indicate from `decide` to the nose.
8. The oncoming track at a gatehouse stays empty.
9. The screen's second line gets "· 4 cars" with a chain, in states b, c and d.

| # | Requirement | Check (`guidetest`, 60 minutes, 5 seeds) |
|---|---|---|
| D1 | Nobody touches | the smallest bumper distance is 0.6 m or more, also at joins, and 5 m or more at the nose between cars that part |
| D2 | It is calm | nobody over 1.51 m/s²; your own over 1.0 for less than 5% of the time at speed |
| D3 | You really ride in chains | 40 to 85% of the ride within 1.5 m of another car |
| D4 | They come and go | per 10 minutes at least 3 cars join and 3 leave your chain |
| D5 | Endless | B4 again with the chains |
| D6 | Budget | at most 20 draw calls more than C |

**Stop and ask** if D1 fails after trying 0.2 instead of 0.3, and 25 m instead of 15.

**Try it:** stay on through three joins. Closing up should feel gentle, and a metre should feel close. *Stop here for the user to try;* the answer does not change E.

*Built 2026-12-31 (Q-83).* `src/chains.js` (new: `Chains`, `CH`, `CHAIN_BODIES`, `carPose`, `carIndicator`,
`joinNose`), `src/ride.js` (`Chains` made with the ride, stepped at 1/30 s in `Ride.step`, `chainSub` in
`rideHud`), `src/guidewayView.js` (`drawChains`), `src/main.js` (the draw call in the view's extra pass),
`tools/guidetest.js` (part D, D1–D6: 60 minutes of riding per seed, 38 s for 5 seeds with A and B). What
differs from this plan (decisions of 2026-12-31 after the first measurements; each is measured, see the
checks below):

- **The wanted gap moves gently up and falls at once** (`CH.wRate` 1 m/s). Without it every spacing step up
  (1 → 8 at `decide`, 1 → 15 at a join or off edge, 1 → 60 for the seventh) put a leader on the −1.5 m/s²
  clamp while a car behind was still closing, and it touched (D1 0.00 m, before review: 0.27 m). The plan's
  decision asked for 1.5 m/s up; measured, 1.5 gave D2 4.5 to 5.5% (seed 1 over 5%), 1.0 gives 3.3 to 4.5%.
- **`a_ahead` in the rule is not limited to `gap < 3`** (the "both ends of a chain know what the other
  does" of point 2): the leader's acceleration is always in `a`. With the 3 m limit a car closing 10 to
  18 m behind a chain that began to brake at −1.5 could not match it and touched (0.20 m on seed 1).
- **The closing gain is 0.2, not 0.3** (`CH.kGap`; the plan's own first fallback). With 0.3 a car closing
  at 215 km/h arrived at its gap with too much speed left (D1 0.59 and 0.20 m); with 0.2 D1 is 0.88 to
  0.98 m on five seeds. The join and off gaps are the plan's 15 m.
- **The joining track's 15 m is for a car on the join line only**: two cars already docked on the main
  track stay at 1 m, and after the merge (the joiner on the edge) the pair closes to 1 m. A 1 → 15 m jump on
  a docked chain made the follower brake at −1.5 like its leader and touch (0.27 m).
- **The arms of a node are one row (8 m) until the nose** (`armPair`; the lookahead takes any arm of the
  node). The decks are one slab until the nose; without it a car on one arm caught a braking car on the
  other (D1 0.44 m, nose 2.66 m).
- **Who comes, timed differently (point 5):** the 1 to 4 cars start on the join line at the instant you are
  1,500 m before the join, at 200 km/h: ahead cars `gap` ahead of the **front of your row** (1,380 to 1,460 m
  before the join, not the far end), behind cars 40 to 100 m behind you (at most the far end, 1,600 m). At
  1,500 m your chain can reach 30 m ahead of you; a fixed 40 m ahead of your car appeared inside it. The row
  order is the distance to the join, so ahead means 40 to 120 m ahead of you in it; the 15 m row closes them
  to the merge.
- **A car leaving at an `off` node parts (8 m) from whatever is ahead**, even a car that also goes off, and
  **on an `off` edge the track's 200 km/h profile wins** (no closing above 200 there). Without these, cars
  taking the off arm together entered the brake zone 1 m apart and touched (0.27 m).
- **A chain is at most six, and the link that gives way is the newest** (`capRuns`): when a run of docked
  links is longer than six, the link formed last takes the 60 m (a joiner merging ahead of a six-car chain,
  or a car arriving from behind), not the docked tail; a tie keeps the joiners' own link. Without it a join
  that merged in front of a six-car chain pushed you and the cars behind you out to 60 m at −1.5 (D1
  0.00 m, and D4's joins vanished).
- **Poses and drawing:** `carPose` gives a car its place, height (`topAt`), slope and bank (`bankAt`) as
  yours has them; on a join line it sits at `GW.low` with the bank its deck is drawn with. `drawChains`
  writes each car into the shared far-body batches (4 bodies × main + mirror: at most 8 batch sets),
  brake lights under −0.8 m/s², indicators blinking from `decide` to the nose. `offsetOf` gives a car's
  place along the ride's corridor for the draw range (1,700 m ahead, 600 m behind) and the mirrors.
- **D6 is measured in `npm run guideshots`** (review): a D6 step counts `renderer.info` draw calls while
  riding with the chain cars and with `chains.cars` emptied (measured: 14 more at most; the stills and
  checks C1–C6 run with the chains: 201 draw calls and 0.129 M triangles riding, longest frame 36 ms).
  `guidetest`'s D6 is the bound the drawing code can touch (4 bodies × main + mirror = 8 batch sets).
- **C5 after D:** 3 minutes and 30 minutes are compared with the chain cars out of the list (the cars in
  view vary 0 to 14 from moment to moment): 215 calls and 123k triangles against 194 and 109k (with the
  chains on: 234/202k and 208/136k); memory and parts unchanged.
- **`sim.shifted`**: the cars live in `s` on the track's lines, which `Ride.shift` moves, so they move with
  the world and `drawChains` poses them afresh each frame; nothing is kept in world coordinates.
- **On the screen (`rideHud`)**: states b, c and d add `· N cars` when you are in a chain (N counts your
  car, a chain of at least 2). N is the cars linked at a docked gap (bumper to bumper under 2 m), the same
  measure D4 uses.
- **Checks:** D5's memory is B4's count (the ride's held edges and the track's: 7 after 10 minutes and
  7 after 60 on all five seeds); the cars are capped at 14 (most seen: 13) and hold at most 3 edges.
  B4's and D5's "200 km/h from 900 m on" allow the chain's own dips: the ride reaches 200 km/h by 900 m
  and never falls under 94% of 200 (188 km/h); the lowest seen is 191.3 km/h (parting near the first node,
  seeds 2 and 4). D3 is 73.8 to 83.4% in a chain. D1 is 0.88 to 0.98 m and 8.68 to 8.70 m at the nose; D2
  is 3.30 to 4.54% for you over 1.0 m/s² at speed; D6 is 8 draw calls.
- **D4 as written does not pass in every window** (the user, asked on 2026-12-31, left it open: reported, to fix later). Joins and leaves
  per 10 minutes, seeds 1 to 5: 3/7/3/0/3/4 and 3/7/2/1/3/2; 7/6/2/3/0/4 and 7/6/2/3/0/0; 6/2/0/4/2/2 and
  4/3/1/4/2/1; 6/2/6/7/0/2 and 6/1/5/9/0/1; 2/6/3/4/4/10 and 1/4/6/4/4/10. The chains hold for minutes
  without a car joining or leaving; `guidetest` reports the failures as they are.
- **The oncoming track at a gatehouse stays empty**: no car is put on the drawn second track; the join
  cars come down the joining line only.

Full check, first time: `npm run build` 4 s, `npm run guidetest` 38 s, `simtest` 10 s, `personas` 2 s,
`moments` 1 s, `bottest` 16 s, `worldtest` 8 s, `junction` 38 s, `nroads` 18 s, `tunneltest` 94 s,
`npm run guideshots` (with D6) 62 s; the eight headless tools the same as before build D to the digit,
except `worldtest` walks 1 more sim module (`chains.js`): 34 instead of 33, and `moments`' per-fixture
seconds vary with the load (0.18 s against 0.22 s).

---

## Build E: how it looks and sounds, and what you see (Q-84, `strong`)

1. **The gatehouse** after the user's photo: two portals with pointed roofs of blue glass, a control room between them with a lit window and somebody in it, stairs down to the grass, a barrier that stands open. Our own design.
2. **The track:** weathered concrete, rounded pillars that widen into the deck, planted verges, lamps in the kerb. At every node a low portal with the signs of C.7 in the far style (diamond ends, segment figures). It must look like something a 1990 engineer would defend: no neon.
3. **What you see from it.** At the `hill` way off, the hill of that N-road (`src/futureHill.js`, Q-79) stands where it really is, in its far version, from when you are within 2,400 m; so you pass it, and after getting off you drive through that same hill.
   Between nodes, one thing per edge, 400 to 1,200 m to the side, clear of every track: a group of terraces, water with sails, a row of turbines, the airliner's shadow. Only from what the game already has.
4. *Extra:* **signs for what you see.** The sign and the bar of a `hill` way off name the hill ("Terrassenheuvel Moerwijk") instead of the N-road.
5. *Extra:* **the sound of letting go.** A value `ride` in `audio.update`, 0 to 1 over the take-over and back in the last 3 s of the count: tyre noise to a quarter, a soft hum of 90 Hz with its fifth, wind as it is.
6. *Extra:* **wandering gaze.** After 30 s without any input, in the cockpit only, `lookYaw` and `lookPitch` drift to the nearest thing of point 3 if it lies within 60° of ahead, over 4 s, for 6 to 10 s, then back ahead for at least 10 s. Any key, pad or mouse: ahead again within 0.5 s, and that press still does its work.
   Never from `decide` to the nose, never on an `off` edge. A tick box in the menu, on by default.

| # | Requirement | Check |
|---|---|---|
| E1 | It fits the photo and the far land | stills of the gatehouse from 150, 40 and 10 m, and of track, node, join and hill, by day and at dusk |
| E2 | The hill is the same hill | its place in the world seen from the track and from the N-road: the same, the shift taken out |
| E3 | Nothing in the way | no vertex within 2.6 m of a track's middle between 0 and 3 m above it |
| E4 | The gaze is calm | `lookYaw` printed at 10 Hz: at most 20° a second, and the rules above |
| E5 | Budget | at most 700 draw calls and 1.1 M triangles; no frame over 100 ms |
| E6 | The sim is unchanged | `guidetest`, the same to the digit |

**Try it:** ten minutes as a pause screen, hands off, then the way off to the hill, and through it.

### E as built (2026-12-31, *built*: 1 to 6)

New: `src/rideSights.js` (what stands where) and `src/rideGaze.js` (the gaze), both without Three.js, and `src/guidewaySights.js` (the shapes).
Checks: `npm run guideshots -- --only=E1` (E1 to E3), `--only=E5` (every sight, E3 and E5), `--only=E4` (`--gaze` prints it at 10 Hz).

- **The hill and its N-road** are drawn by `NroadScenery` during the ride, under the same keys as when you drive there: it is
  literally one object, so there is no handover (E2: 0.000 m apart).
- **The airliner** comes over the track itself and its real shadow crosses it. A shadow 400 m to the side would be thinner than a pixel from the deck.
- **The lake** lies behind a low bank a little above the fields: from the deck you see the sails, hardly any water. Its boats are the
  big flat-bottomed kind, 21 to 28 m high. No tree row stands between the track and its sight.
- **E3 leaves out** the track's own kerb and the lamps in it, and in the gatehouse counts from 1.6 m: its walls stand 1.7 m from the middle.
  It looks at the middle of long sides too, not only at vertices, and at the trees by joins and second tracks.
- **The gaze** also skips what lies within 9° of ahead (you see that already), and rests 12 to 22 s. It stops 280 m before `decide`, so the head is back in time.
- **Dusk** exists in the stills only (`__game.light`): the far land is always by day until Q-88.
- **The boards** are larger than in C.7 (3.2 m wide beside the track, 3.6 m on the portal), with a name on each side of the arrows.
- **Found and fixed on the way**, from builds B and C: the ride bar threw in the last 500 m before every split; a concrete beam lay across
  the track where two decks begin to part; trees stood on joins and second tracks; both names on a board were written over each other;
  the meadow never got its field tones.
- **C5 now compares averages** of eight moments 90 s apart, from minute 3 and from minute 30: since every stretch has its own sight, two
  single moments differ (155k and 209k triangles) without anything being kept.
- Measured: E4 at most 19.0° a second, one look 8.3 s, ahead again within 0.5 s of a key; E5 521 draw calls (on the N-road to the gatehouse), 0.31 M
  triangles, longest frame 55 ms; C5 175k triangles from minute 3 and 197k from minute 30, 485 and 499 geometries; E6 `guidetest` and the
  nine other headless tools the same to the digit as before (D4 fails as it did).

---

## Edge cases

- **Pause, replay, journal:** the ride is part of the sim, so pause holds it. The journal gets route events `guideway-on`, `guideway-pick` and `guideway-off`.
- **Rain, night, F9:** the track is there whatever the world looks like; the look follows the place, as on the far N-roads. With F9 turned round the far land looks like today, and the track still stands: it is concrete with a red lane in both.
- **A crash or a wreck** stays behind on the N-road. There are none on the track.
- **You stand still in front of the gatehouse:** after `k` 0.5 the system drives you in; before that you are what the cars behind brake for.
- **Fewer than 3 lanes** on the motorway: no difference.

## Needs first

- A: nothing.
- B: Q-76 (the far junction and `far`), Q-77 and Q-78 (they change the same places in `src/nroad.js`; `hillOf`). None of them is built as this is written: **check names and line numbers against the code first**.
- E: Q-79 (the hill and its far version).
- Q-64 (the far motorway's 150 km/h) is not needed.

## Not in this build

- Stations, destinations, a map, joining the raised guideway over the motorway or leaving it, a way on from the motorway itself.
- Lorries, vans and caravans on the track; traffic the other way.
- Steering or a choice of speed on the track.
- Roads you know passing below: what passes below is only there to pass over.
- The red lanes through the hill (Q-78) stay roads you drive yourself, with overtaking. The gatehouse is the difference: before it you drive, after it the system does.
