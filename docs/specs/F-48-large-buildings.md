# F-48: large buildings in the high land (spec)

Date: 2027-01-01. Status: ready to build, A (Q-100), B (Q-101), C (Q-102), D (Q-103), all `strong`. Backlog: F-48.
It replaces build F of [F-48-high-land.md](F-48-high-land.md) (Q-98); that plan's "Rules for this plan" 1, 2, 3 and 5 hold here too.
Drawings to scale, by day and by night: [mockups/F-48-large-buildings.html](../../mockups/F-48-large-buildings.html). Map: [F-48-buildings-map.jpg](../media/F-48-buildings-map.jpg).

## Why

The far land has hills, woods, farms and roads, but little that says "future" and little to drive towards. Build A of the high land chose 17 places for large buildings. Measured on 2027-01-01: of the ten that an N-road goes past or through, eight lie 21 to 48 km by road from
the junction, and the guideway has stretches of up to 10 km with none within 4 km. The user asked for a spec of what stands where, and then showed seven pictures from the books and said what they meant.

**The picture.** You come out of the tunnel and beside the motorway lies a lake with glass domes, a windmill turning on each. You leave at the junction, and ahead over the first hill stands a tower like a tree, its trays of homes dripping with green. From the
guideway you see a city far off in a valley without a road. Then the track runs straight at a green pyramid, goes in near its top, and comes out with the whole country below. At night a factory glows red in the dark, its racks open to the road.

## What was decided

*Decided* by the user on 2027-01-01:

- **Pyramids** may stand alone, or a few close together. **Large towers** may stand alone. **Factories** stand more alone. **Middle-sized homes** stand in groups.
- **The half cone is a factory**, not homes. The car works and the long glass hall drawn first are dropped.
- **Cities** only at a distance for now, in valleys where no road goes yet. Later they may be refined so that you can drive closer or through them (F-94).
- The kinds, the 31 places and the order of the four builds below: "Yes, write the plan like this".
- From the plan this replaces: all builds `strong`; mist and lit windows stay as *extras*.

*Proposals* (mine; the builder may change them if a look or a measurement says so, and notes why here): every size, number, colour and technique below.

**What the user's pictures showed**, as read back to them. The photos are not in the repo, and our shapes are our own in that spirit, never copies:

- a tower that is a bundle of thin slabs of different heights, homes hung between them, sky through the gaps, on legs on a stepped round square, with low round halls near it;
- towers in water with a slim stem, trays of homes to different sides, plants over every edge, and a wide garden bowl on top;
- a factory with a tall half cone, open in front (tanks in a dairy, red racks in a parcel centre), in a ring of low halls with lorries at the doors, blue frames, numbered gates, covered bridges and a mast;
- cities: a few tall ones in the middle, low ones round them, green between, on a deck with the roads inside, old and new side by side;
- round layered glasshouses that float on a lake and turn with the sun, joined by small bridges, each with its own windmill, with bulb fields on the shore.

| Premise | Source |
|---|---|
| These kinds and places are what the user wants | the user, on the drawings and the map |
| No road has to move for them | measured on the map: clear distances in the table below |
| The guideway can go through pyramid 0 | measured: at s 16,861 of track `left` it runs straight and level at y 122.0 for at least 120 m either way, 125 m over the valley floor |
| A factory's yard fits round the N-road at 1 and 4 | measured: straight for 68 m or more either way at 1, 110 m at 4; the yard's ground must be levelled by up to 6 m at 1 and filled by about 4 m at 4 |
| K is in sight from the motorway all through the far land | worked out on the bare land, without trees or the motorway's own scenery; **A checks it in the game** |
| They give the drive somewhere to go, and look right from the road | **a guess**: A is the smallest version that shows it, and stops for a try |
| A frame can afford it | a guess: the worst views now are 596 calls and 0.90 M triangles, of 750 and 1.3 M; A, B and C measure |

## Baseline: what the code does now

- **The map:** `src/farMap.json`, read through `src/farMap.js`: `MAP.links`, `MAP.guideway.tracks`, `MAP.gates`, `MAP.sights`, `lineOf`, `landAt`. Places are the map's: (0, 0) is the junction's bridge, x to the left of the motorway's heading, z along it; `map.frame.world(x, z)` and
  `frame.h` turn them into the world's. The planner (`tools/landmap.js`) laid the roads round its own 17 `MAP.sites`.
- **`MAP.sites` in the game** is only used by `housesOn` in `src/farPlaces.js`, to keep farms and villages away. Nothing draws a large building yet.
- **The ground:** `FarGround` (`src/farGround.js`), a 10 m grid that the picture and the wheels share. `pads: [{ x, z, r, y }]` (given in `src/farRoads.js`) make level ground with banks of 1 in 3; the nearest road has the last word.
- **Woods:** `FarWoods.grow` (`src/farWoods.js`) plants; `woodHere` (`src/farFields.js`) also makes the land dark where a wood is. `beforeView` keeps viewpoints open.
- **Houses and far roads:** `FarPlaces` (`src/farPlaces.js`), meshes of 3 km with a `lamp` mesh for the windows at night.
- **Detail near you:** `FutureHill` (`src/futureHill.js`) is the pattern: `Pieces` from `src/tunnelScenery.js`, a far version, and a near one made in small steps by a generator (`make`), each mesh sent to the graphics card in a frame of its own.
  `insideHill` (`src/futureRoad.js`) closes in light and sound; `RAIL` and `railAt` (`src/nroad.js`) hold the car.
- **Haze:** `HIGH_HAZE` in `src/environment.js`, by height. **Lights that stay as points:** `GlowSystem` in `src/fx.js`.
- **Checks:** `npm run hightest` (numbers), `npm run highshots` (stills, `--pops`, `--budget`, `--at=<link>:<m>`), `npm run guideshots`. `worldtest` lets the sim import only `farLand.js`, `farMap.js` and the other files it names.

## The places

`h` is where the front looks, a heading on the map in radians (0 is +z). "Clear" is from the middle to the nearest road, track or ramp. Sizes are width × height in metres.

| Id | Kind | x, z | Size | h | Clear | How you meet it |
|---|---|---|---|---|---|---|
| 0 | pyramid | 7700, -100 | 200 × 190 | 3.142 | through | **the guideway goes through it**, track `left` at s 16,861 |
| 2 | pyramid | 10440, -7800 | 170 × 120 | 1.107 | through | **link 32 goes through it** at s 3,064, 10 m over the land |
| 6 | pyramid | 2191, 701 | 130 × 95 | 0.262 | 132 | beside the guideway's shared stretch |
| 11 | pyramid | 5254, -3674 | 150 × 140 | -2.563 | 1,146 | far off, on a top |
| 16 | pyramid | -2781, -2750 | 120 × 90 | -1.648 | 1,084 | far off, on a top |
| B | pyramid | 427, -3189 | 130 × 90 | -1.583 | 208 | link 1 heads for it, 4 km south of the junction |
| F | pyramid | -4617, -600 | 120 × 80 | 1.334 | 121 | link 40 heads for it |
| I | pyramid | 2200, -11000 | 150 × 110 | 0.461 | 1,413 | between the south ends of the two loops |
| A | tree tower | -1203, 2828 | 60 × 120 | any | 159 | **link 0 heads for it, 3 km north of the junction** |
| 8 | tree tower | -16280, 522 | 60 × 155 | any | 90 | link 38 bends round it; stands in a pond, 40 m across |
| J | tree tower | 3000, 9900 | 60 × 140 | any | 302 | a top by the north ends of the loops |
| 5 | bundle tower | -14195, 14955 | 50 × 130 | 1.013 | 141 | link 74 bends round it |
| 12 | bundle tower | 5210, 7049 | 50 × 110 | 2.565 | 856 | on a slope over city X |
| 14 | bundle tower | -8403, 9858 | 50 × 100 | 2.857 | 559 | beside the pass of link 63, at 313 m |
| 1 | factory, parcels | 17255, 14480 | 96 × 65, ring 200 | to the road | through | **link 82 runs through its yard** at s 2,222, 65 m from the cone's middle |
| 4 | factory, dairy | -17785, 6401 | 96 × 65, ring 200 | to the road | through | **link 48 runs through its yard** at s 6,016, 65 m from the cone's middle |
| 9 | factory, dairy | -7973, -6707 | 120 × 75, ring 236 | to the road | 185 | link 27 bends round it |
| C | factory, parcels | 2332, -6511 | 120 × 75, ring 236 | to the road | 150 | the end of link 1, by the roundabout of hub 22 |
| H | factory, dairy | -3271, 11311 | 120 × 75, ring 236 | to the road | 148 | link 65 heads for it |
| 3 | homes | -4480, -12440 | 6 buildings | -2.683 | through | **link 18 runs between them** at s 2,216, a footbridge over it |
| 7 | homes | 15390, 17320 | 7 | -1.543 | 156 | link 88 bends round them |
| 10 | homes | -8502, 43 | 6 | 2.687 | 183 | link 41 bends round them |
| 13 | homes | -379, 5317 | 7 | 0.529 | 1,045 | seen from link 0 |
| 15 | homes | -6034, 3358 | 6 | -1.741 | 500 | seen from the guideway |
| D | homes | 2541, -4056 | 5 | -1.705 | 201 | link 31, and the guideway |
| G | homes | -1633, 8232 | 6 | -2.259 | 126 | link 64 heads for them |
| K | dome lake | -800, -200 | 7 domes, lake 300 | - | 340 | **seen from the motorway**, beside the junction |
| E | dome lake | 8200, 2200 | 7 domes, lake 300 | - | 237 | below the guideway, by hub 39 |
| L | dome lake | -2600, 9600 | 7 domes, lake 300 | - | 319 | below the guideway, by hub 45 |
| X | city | 5000, 6000 | 600 × 180, to 150 high | long side along 1.83 | 923 | inside the west loop |
| Y | city | -600, 12800 | 600 × 180, to 150 high | long side along x | 856 | north of the east loop |

---

## Build A: everything in its place, simply (Q-100) · stop for the user

New: `src/farSites.js` (numbers only), `src/farGiants.js` (the picture), `tools/gianttest.js` (`npm run gianttest`). Also `src/farRoads.js`, `src/farPlaces.js`, `src/farWoods.js`, `src/farFields.js`, `src/nroad.js`, `src/main.js`, `tools/highshots.js`, `tools/lib/mapPicture.js`.

1. **The list.** `src/farSites.js` holds the table above as `SITES`, with each one's parts, its `pad` and its `keep` (the circle or strip where no tree, field crop or house comes). It is written by hand; the map file does not change. `MAP.sites` stays what the planner
   laid its roads round; everything in the game that read it reads `SITES`. `landmap -- --picture` draws `SITES`.
2. **The ground.** Level ground through `FarGround.pads`: factories at their road's height less the field's 0.37 m (1: 22.3; 4: 2.3; the others: the land's mean), dome lakes, and nothing else. Pyramids, towers and homes stand on the land as it is: each part goes down to the lowest
   land under it and 1 m further, and each of the homes takes its own height on the slope. A city stands on its deck: top at y 20 for X and 5 for Y, its walls down to the land.
3. **Simple shapes:** each place one mesh with vertex colours, right in outline and colour from 300 m to 12 km, from the drawings. At most 1,500 triangles a place, 12,000 a city, so that the whole list stays under 75,000. The gaps in a bundle tower and the trays of a tree tower are real
   geometry: the outline is what makes them. Windows by day are darker rows in the colours, no texture of their own.
   - *Pyramid:* floors of 3.6 m that step back two at a time, uneven by up to 2 m, green on the edges, a glass spine on two opposite sides from the foot to a point 5 m over the top; water at the foot of 0 and 6.
   - *Tree tower:* a stem 10 m wide in two halves with a glass lift between; from 14 m up trays of two or three floors, 27 to 44 m long, each turned to another side than the one below (100 to 200 degrees); on top an eight-sided bowl 60 m wide with a garden and a glass roof. The three differ in height, turn and colour.
   - *Bundle tower:* four slabs, 62 to 100% of its height; blocks of two to five floors between them, with gaps of 3 to 9 m; on legs 10 m high on a stepped round square; two round halls (one yellow, one orange) within 70 m.
   - *Factory:* a half cone, its flat side open and turned to the road, pale panels in a green frame, a blue edge round the opening, a mast with red and white; racks or three tanks inside; a ring of halls 8 to 11 m high in arcs with gaps; two covered bridges from ring to cone.
   - *Homes:* of each group about half blocks of 20 to 24 by 32 to 40 m with a slanted glass top, the rest stairs of gardens of five to nine floors; terracotta; placed by hand along the slope, 8 to 30 m apart, no two alike side by side.
   - *Dome lake:* water 300 by 250 m with a reed edge; seven decks of 50 to 60 m as in the plan drawing; three shapes of glasshouse (dome, stepped dome, cone), 17 to 29 m high; bridges between them; a lane from the nearest road; bulb fields in six colours on the shore.
   - *City:* made from the same shapes: one pyramid of 148 m, two tree towers, two bundle towers, four blocks up to 78 m, stairs of homes at both ends, a dome at each side, on a deck 8 m high with dark openings. Y has water along its south side. The two are turned and mixed differently.
4. **Through and under.** Openings in the simple shapes, so that A can be driven:
   - pyramid 0: 24 m wide and 8 m high, its floor 1 m under the track's top: both decks (6 m either side of the map's line) go through, about 68 m long;
   - pyramid 2: 14 m wide and 6 m high from the road, 170 m long, lined, with a lit strip;
   - factories 1 and 4: in through a gap in the ring and out through the next; a long hall across the road from the cone; two bridges over the road, at least 6 m clear;
   - homes 3: nothing within 12 m of the road's middle; an orange footbridge at least 6 m over it.
   In all four of the N-road ones a rail holds you on the road, by `railAt`, as the lay-bys' walls do. The sim reads only `src/farSites.js` for that; add it to what `worldtest` allows.
5. **At night:** windows in warm rows, lit differently per floor; the racks and tanks glow; the domes glow softly; lamps over the factories' doors; a red light on whatever stands over 90 m. All as one second mesh a place. Past about 2.5 km the lights go on as points: one cloud of points for the whole
   list, one draw call, so that a city is a cluster of sparks at 8 km. At dusk they come on over two minutes, each at its own moment.
6. **What moves:** the windmills on the domes turn, those within 1.5 km only. The domes themselves turn a full circle a day: too slow to see, so leave it out.
7. **Trees and houses give way:** `keep` in `FarWoods.grow`, in `woodHere` (so that no dark wood lies under a building) and in `housesOn`.
8. **Views:** a building may stand in a viewpoint's view, it is what you look at. But no part within 300 m of a lay-by, in front of it.
9. **Looking at it:** `highshots -- --giant=<id>:<m>[:day,night]` puts the camera that far from a place, at eye height on the nearest road if it can be seen from there and else on the land.

| # | Requirement | Check |
|---|---|---|
| A1 | Roads and buildings keep clear | `gianttest`: no part within 20 m of the edge of any link, track, hop, gate arm or ramp, but for the four places of step 4, where the openings have their size along their whole length; no part within 60 m of a `MAP.sights` place |
| A2 | They stand on the land | `gianttest`: no corner in the air; no part more than 8 m in the slope |
| A3 | The roads still lie right | `hightest` and `maptest` as before, with the new pads |
| A4 | You can drive it | `gianttest` with the bot, 3 traffic seeds, both ways through 1, 2, 3 and 4: 0 collisions, 0 touches of a rail; a ride through 0 as `guidetest` rides it |
| A5 | They look like the drawings | stills of each kind beside its drawing at 300 m, 1 km and 5 km, by day, at dusk, at night and in the grey |
| A6 | K and the cities are seen | stills from the motorway every 500 m through the far land: K in sight in most; each city from at least six places on the guideway |
| A7 | Budget | `highshots -- --budget` and `guideshots`: at most 750 calls and 1.3 M triangles; making the whole list at most 300 ms, in the tunnel |
| A8 | Home does not change | `skyshots -- --same`, `worldtest` |

**Stop here for the user to try; the answer changes what comes next.**
**Try it** (`blocks: yes`): menu, "Start in the far land": look at the lake on your right-hand side before the junction. Leave there and drive north: the tree tower ahead of you, then on over the hill. Then "Start on the guideway" at night, one lap, looking for the cities and for the
pyramid you ride through. Do the buildings give the roads somewhere to go? Is any of them too many, too large or in the wrong place? Demo clip: `high-giants`.

## Build B: towers, pyramids and homes up close (Q-101)

`src/farGiants.js`, and one file per kind (`src/giantTower.js`, `src/giantPyramid.js`, `src/giantHomes.js`). Only for places a road or track comes within 350 m of: 0, 2, 6, B, F, A, 8, J, 5, 3, 7, 10, D, G.

1. **A near version**, made in steps from 1,000 m on, after `FutureHill`, and shown within 600 m: at most 120,000 triangles and 12 meshes each, and never more than two at once. It has the outline of the simple one to within 0.5 m, so the change does not show.
2. **Homes you believe:** window frames, balcony edges, planters with plants that hang over, awnings, chairs, washing, people who stand and sit. The terrace hill's own parts (`person`, `bike`, `treesOf`, its colours) are the measure.
3. **Tree tower:** ribs under the trays and the bowl, a lift that goes up and down in the stem, trees in the bowl. Tower 8 stands in its pond with a footbridge.
4. **Bundle tower 5:** the square with steps and benches, its two round halls with a lit ring of glass.
5. **Pyramid 2, going through:** light and sound close in as in the terrace hill (`insideHill`), lamps along the walls, one glimpse of an inner court through a glass wall halfway.
6. **Pyramid 0, riding through:** two seconds at 200 km/h: a hall of glass and green round both tracks, people on a balcony, and then the drop of the valley. No sudden dark.
7. **Homes:** paths and steps between the buildings, a small square, parked cars, the footbridge at 3 with people on it.

| # | Requirement | Check |
|---|---|---|
| B1 | No jump from simple to detailed | a clip towards A, B and G at 80 km/h and past 6 at 200; `highshots -- --pops` over the same stretches |
| B2 | They look right | stills of each at 60, 150 and 400 m, by day, at dusk and at night |
| B3 | No hitch | making one: at most 2 ms a frame |
| B4 | Budget | A7 still holds beside each, at density 25 |
| B5 | Readable | a braking car at 60 m inside pyramid 2 and before it, by day and at night |

**Try it** (does not block): the first road north to the tree tower at dusk; then the guideway through the pyramid. Demo clip: `high-homes`.

## Build C: factories and dome lakes up close (Q-102)

`src/giantFactory.js`, `src/giantDomes.js`. For 1, 4, 9, C, H and K, E, L; the same near version, steps and limits as B.1.

1. **The yard** (1 and 4, the best of it): blue frames and numbered gates, painted lines, our future lorries (`src/farLorries.js`) docked along the ring as still models, containers, people in overalls. The two bridges overhead are glass, with people or crates going through.
2. **The open front:** racks with crates in many colours and two lifts that move along them, or three tanks with walkways and pipes. Lit from within, at dusk and at night bright enough to fall on the yard.
3. **The cone:** panels in their green frame, the ridge, the mast.
4. **Sound:** a soft hum and a reversing beep now and then in the yard, made by code as the other sounds are, under the traffic.
5. **Dome lakes:** glass with its frame, layers of green inside, deck edges with a rail and a few bicycles, boats, ripples; the windmills turn by the wind of the day. At night the glass glows warm and lies in the water.
6. Lorries do not turn into the yards: there is no junction there. That waits for a later item.

| # | Requirement | Check |
|---|---|---|
| C1 | No jump, no hitch, budget | B1, B3 and B4 for these places |
| C2 | The yard is clear to drive | A4 again with the detail in; stills from the driver's seat every 20 m through 1 and 4 |
| C3 | They look right | stills of a factory at 60, 150 and 400 m and of K from the motorway and from link 0, by day, at dusk and at night |
| C4 | Readable | a braking car at 60 m in the yard at night, against the glow |

**Try it** (does not block): "Start in the far land", south from the junction to the factory at the roundabout (9 km), at dusk. Demo clip: `high-factory`.

## Build D: valley mist and lit windows (Q-103)

Steps 6 and 7 of the old build F, both *extra*.

1. **Valley mist** on grey mornings, thin at night: a layer below about 25 m over the valley floor, by height and distance, in the haze of land, trees, pillars, houses and large buildings alike. Never within 80 m of you, never over a car. From a top the hills, the pyramids and the tree towers stand out of it
   like islands.
2. **Lit windows** in farms and villages from dusk on: one to three warm lights a house in place of today's plain ones, at most 150 points in sight; a third go out late.

| # | Requirement | Check |
|---|---|---|
| D1 | It lies in the valleys only | stills from a top, a slope and a valley, in the grey and at night |
| D2 | Everything fades alike | a still with land, wood, pillars, village and a large building in one view: none stands out of the mist's colour |
| D3 | Readable | a braking car at 60 and 120 m in the mist |
| D4 | Budget, and home the same | A7; `skyshots -- --same` |

**Try it** (does not block): "Start in the far land" on a grey day, to the lay-by on the first hill (3.5 km on the road north), and look back. Demo clip: `high-mist`.

---

## How we'll know, for every build

The build's own table, then the project's full check (`AGENTS.md`) plus `gianttest`, `hightest` and `maptest`. Runs over a minute go through `heavy.ts` in the background.

## Needs first

- Q-97 (the guideway on the map): built and played.
- Q-99 (ramps that cross) makes the map again and may be built before or after this. Whoever comes second runs `gianttest`: a ramp at gate 1 or 6 must not come nearer to a place than A1 allows. If one does, move the place, not the ramp.

## Not doing

- The stepped half cone with homes, the round block of flats, the car works and the long glass hall of the first drawings.
- Moving a road for a building.
- Anything that copies a picture from the books, or a photo of them in the repo.

## Not in this build

- **F-94, driving into a city:** a road to X or Y, in under the deck and through.
- Stations at the guideway's stops (F-92); the orange one in the user's first picture belongs there.
- Lorries that turn in at a factory; aircraft that land on one; boats that sail.
- Collisions with buildings off the road (F-79).
