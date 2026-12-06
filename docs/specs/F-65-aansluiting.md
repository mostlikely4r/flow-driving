# F-65 · De aansluiting: the junction you can drive (spec)

Status: step 1 building. Written 2026-12-06. BACKLOG item **F-65** (the full intersection
experience). Builds on F-30 slice 1 (`docs/specs/F-30-splits.md`) and changes two **decided**
rules of F-31 (`docs/specs/F-31-nroad.md`): "you only rejoin the motorway in the direction you
were going" and "the far on-ramp is closed". Talked through with the user on 2026-12-06.

*Decided* marks the user's own calls. *Proposal* marks the planner's; the builder may change a
proposal's numbers or mechanism when the code or a measurement says so, and notes why here and in
the BACKLOG line.

## 1. Why

What the user said (2026-12-06):

- *Decided:* **"I want the full intersection experience. Player ability to exit and enter at our
  normal junctions."** Every aansluiting in free play is a place you can drive into and out of,
  not scenery beside the motorway.
- *Decided:* **"Rotonde at the top to allow you to go 3 directions":** back onto the motorway, to
  the road / distribution centre, and across the highway.
- *Decided:* **"Ability to go other direction on the highway."** Over the bridge to the far
  roundabout, down the far on-ramp, and away along the other carriageway. This replaces F-31's
  *decided* "you only rejoin in the direction you were going" and its closed far on-ramp.

Why now: the junction already draws its exit road, bridge, crossing road and on-ramp (F-20 slice
2), and cars already leave and join there. What is missing is that **you** can drive them: today a
guardrail clamp keeps your car on the motorway and the world is flat at y = 0, so the exit road is
a picture. F-31 (queued as Q-23/Q-24) makes the *other* roads a route of their own; this item
makes the junction itself drivable without waiting for that route graph, so the experience lands
in the next drive.

## 2. The picture

You see the 1200 m sign, pull right, and take the exit lane. The exit road climbs the embankment,
the bridge grows on your left, and the guardrail gives way to the exit road's own rail. On the
embankment there is a roundabout, lit by its own masts in the dark: shark's teeth across your
lane, the island with its red setts, a lorry's trailer riding the apron. You go round to the third
arm, indicating right, and choose: the local road that runs off past the trees towards the
distribution centre, or the short link across the bridge, or the on-ramp down onto the motorway
you came from. Over the bridge, the second roundabout: down its on-ramp and you are on the other
carriageway, with the traffic going the other way, the bridge now under your right shoulder, and
the polder opening up in front of you. The road goes on.

## 3. Goal and non-goals

**Done when:**

- In free play you can leave the motorway at any junction, drive the exit road up, drive round
  both roundabouts, and leave by any arm: back onto the motorway in your direction, along the
  crossing road to the fields / the distribution centre, over the bridge to the far roundabout,
  or down either on-ramp onto either carriageway.
- The surface you drive on is the one that is drawn: no car at y = 0 through a 6 m embankment, no
  invisible wall where the guardrail opens at the exit, no gap at the top of the exit road.
- Going down the far on-ramp puts you on the other carriageway with your direction reversed: the
  traffic around you is that carriageway's, it reacts to you, and you can drive on in that
  direction through the next junctions, which read the right way round.
- With the feature off (every existing tool and scenario), every baseline is identical, and the
  player never leaves the motorway frame.
- A headless probe drives the whole loop on 3 seeds: out, round both rings, over the bridge, down
  each ramp, merge — 0 collisions, 0 times off a drawn surface except the grass on purpose, and
  the direction flips exactly once per loop.

**Non-goals:** traffic on the roundabout or on the crossing road (a later slice, F-31 5.4); the
A-N-roads of F-31; the crossing road going on forever (it stops at the drawn world, with a
barrier); the bot driving junctions (it never leaves the motorway); overtaking or direction
changes on the other carriageway for the AI; navigation.

## 4. Baseline (do not revert or redesign)

- F-30 slice 1 as built: the route frame, splits, the cut and the re-base, the per-road `Traffic`.
- F-20/F-21: the exit lane, the exit road, the give-way and the vanish at the top, the on-ramp
  timer, the strip, the run-out, the merge. AI behaviour at a junction is **unchanged** in this
  slice: only the player leaves the motorway.
- The junction's drawn geometry (`src/junctions.js` marks, `scenery.js` `junctionPieces`): this
  slice adds to it, it does not move it.
- Everything listens to one frame: the motorway's `s` and `lat`. No new road objects, no route
  change, no cut, no re-base.

## 5. The model

### 5.1 The junction as a drivable place, in the motorway frame (*proposal*)

The junction is a set of surfaces in the existing `(s, lat)` frame, so the drive and the drawing
come from the same marks (`exitPath`, `rampPath`, `crossRoadY`, `mirrorS`, `RAMP_TOP_LAT`,
`DECK_Y`): `src/junctionDrive.js`, Three-free.

- **The crossing road** is `s = sBridge` for `|lat| ≤ 296`, at `crossRoadY(|lat|)`: flat over the
  deck, the plateau, then the 1:2 slope to the polder at −0.24.
- **The exit road** is a ribbon of half-width 3.5 m around `exitPath(j, s).lat`, from `exitGore`
  to the bridge; the far one is its mirror (`mirrorS`, lat negated).
- **The on-ramps** are the same, from `rampTop` down to `s0`.
- **The two roundabouts** (*decided* that there are two, a haltercombinatie): centres at
  `(sBridge, ±RAMP_TOP_LAT())`, the ring road `r` 11–17 m, the red apron 9–11 m, the island
  inside 9 m. Their four entries are the exit road (in), the on-ramp (out), the crossing road
  towards the median (the bridge link) and the crossing road outward (the local road).
- **The embankment** is drivable grass: `crossRoadY(|lat|)` within `|s − sBridge| ≤ 20`, asphalt
  where the ribbons and the crossing road are. Each roundabout gets a circular plateau of radius
  21 m so its 34 m ring is not hanging off the 14 m wide embankment top.
- **Limits:** on a ribbon the rail clamps you to the ribbon once it is up in the air (`y > 1`), on
  the bridge the parapets clamp `s` to ±3.2 m, and the crossing road ends at `|lat| = 296` with a
  visible barrier. On the grass nothing clamps you but the car drags down to ~20 km/h. **With the
  junctions drivable the outer side stops being a wall:** you can run onto the verge and into the
  polder beside any junction (and beside any stretch of motorway), at the field's level, dragging;
  the median barrier still holds. The alternative — a clamp at the guardrail — would snap a car
  that has driven 100 m into the polder back onto the road, and F-20 slice 4 already chose against
  walls that trap the player.
- **Height:** the player gains a `y` (the surface), used for the car, the cockpit and the chase
  camera. The world stays flat; the junction is the only place with relief.

### 5.2 The other carriageway: direction on the player (*proposal*)

The traffic model already speaks both directions: a `Traffic` with `dir = -1` has
`u = -s`, `latLocal` outward from the median on its own side, and the view mirrors `latLocal` by
`dir` (`trafficView.js`). The player adopts the same convention:

- `player.dir` (+1/−1), `player.u = dir * s`, `player.latLocal = dir * lat`. World `(x, z)` and
  `s` stay as they are, so the scenery, the chunks, the camera and the journal keep working.
- Physics inside the travel frame: curvature `dir * rp.k`, heading error against
  `rp.h + (dir < 0 ? π : 0)`, barriers on `latLocal`, lane index and lane lists on `latLocal`.
- The player drives the far on-ramp down; at its foot (`y < 0.6`, ribbon `rampFar`) `dir` flips to
  −1. From then on `sim.oncoming` is the traffic around you: it gets your proxy each substep, your
  old traffic is stepped with no player. Collisions, leaders and merge behaviour then work as on
  the near side, unchanged.
- **Going back is not offered**: the other carriageway's exit road is drawn and can be driven up
  (nothing forces you), but there is no junction logic for it and the next junction's exit is
  drawn for that direction only; the mode is "drive the other way", not "choose a new route".

### 5.3 What the rest of the code sees

- `CONFIG.junctionDrive` (new, default off): on in free play in the browser, and in
  `?scenario=junction`. Off everywhere else, so every baseline is untouched; with it off the
  player's `dir` never leaves +1 and no surface query runs.
- `src/player.js`: `dir`, `u`, `latLocal`, `y`, the surface clamp and drag, the flip.
- `src/junctionDrive.js` (new): the surfaces, the ring constants, the arm ends.
- `src/session.js`: the player's traffic follows its `dir`; the oncoming carriageway is stepped
  here (it was stepped in `main.js`), so the browser and a headless run take the same steps.
- `src/main.js`: the car's and the camera's height, the free-play flag, the scenario.
- `src/scenery.js`: the two roundabouts and their plateaus, the crossing road clipped at the
  rings, the arm-end barriers, the roundabout signs and masts.
- `src/junctions.js`: no new placement; the ring constants live in `junctionDrive.js` and the
  scenery imports them.

## 6. Steps

1. **`src/junctionDrive.js`**: surfaces, limits, ring constants, the arm ends. A small table test in
   the new tool checks that the exit road, the rings, the crossing road and both ramps join with
   no step > 0.15 m at their edges.
2. **The player**: `dir`/`u`/`latLocal`, the surface query, height, the grass drag, the rail,
   parapet and arm-end clamps, the flip on the far ramp. With the flag off, the same arithmetic as
   today (checked by `npm run simtest`/`bottest` baselines).
3. **The scene**: y for the car and the camera; the crossing road's y is the drawn one.
4. **`src/scenery.js`**: the plateaus, the two rings (asphalt, edge lines, apron, island, kerbs),
   the crossing road clipped at the rings, the arm-end barriers with an *afgesloten* board, the
   give-way teeth and signs, the masts (lit at night).
5. **`?scenario=junction`**: 800 m before the first junction's exit, lane 0, 100 km/h, the feature
   on. Free play turns it on beside splits.
6. **`npm run junction`** (`tools/junction.js`): a scripted drive of the loop on 3 seeds — exit,
   ring 1 (all three arms), the bridge, ring 2, the far ramp, merge, drive on — reporting the
   surface under every step, the height profile, the direction flip, and collisions.

Checks: `npm run build`; `simtest`, `personas`, `moments`, `bottest`, `worldtest` unchanged
(feature off); `npm run junction` green; `npm run perf` unchanged (the rings add draw calls only
at junctions).

**Try it:** `npm run dev`, take an exit, drive up and round. Then: does the roundabout read as a
Dutch one from the seat, does the exit road feel like a road and not a ramp in a game, is the
crossing road worth driving 200 m for, and does the flip onto the other carriageway feel like a
turn-around and not a teleport?

## 7. Not doing

- AI on the roundabout or the crossing road, priority rules, indicators (F-31 5.4).
- Traffic lights at the ramp top (F-31, later).
- The crossing road going on forever, its own scenery, the N-road, cyclists (F-31).
- Going back onto the motorway in the *old* direction from the far side (the map, F-30).
- A map, navigation (F-33), the bot driving junctions.

## 7a. Checks run 2026-12-06 (step 1)

`npm run build` 4 s; `simtest` 33 s; `personas` 4 s (55 demos); `moments` 4 s (5/5 + 3 probes);
`bottest` 40 s; `worldtest` 5 s; `npm run junction` 44–66 s for 3 seeds. With the feature off,
`simtest`, `personas`, `bottest` and `worldtest` print byte-identical output to `b6387cc`
(`worldtest`'s module count is 19, one more: `src/junctionDrive.js`); `moments` differs only in
its wall-clock timings. Not run: `npm run perf` and a screenshot, because no headless Edge/Chrome
would start in the build session — the ring's draw calls are 8 buckets a chunk and the junction
already draws more than that, but it is unmeasured.

## 8. How we'll know

- Feature off: `simtest`, `personas`, `moments`, `bottest`, `worldtest` reproduce their numbers.
- `npm run junction`: 3 seeds, the whole loop, the surface table continuous, one flip per loop,
  0 collisions, the merge completed.
- `npm run perf`: the busiest junction's draw calls stay inside the 1,500 budget.
- A human drive: the feel of the ring, the exit road, the crossing road, the flip.
