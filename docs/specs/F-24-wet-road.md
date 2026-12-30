# F-24 Rain, slice 3: the wet road (spec)

Date: 2026-12-30. Backlog item F-24. Agreed with the user in the thread that wrote [docs/look-reference.md](../look-reference.md).
Three builds: **A** spray behind every car, **B** car shapes and shine, **C** tyre tracks. Mockup for A:
[mockups/F-24-car-spray.html](../../mockups/F-24-car-spray.html).

## Why

In the user's drive photos of one wet morning, the road shows the traffic: every car lifts a little mist, stands dark in the road under it, and leaves
lines in the water. In the game only lorries spray, only lamps reflect, and the shine in the wheel tracks never changes.

Pillars: *Authentic*; *Present* (a car without its dark shape seems to float); *Readable* (you see where a car has just been). It must never hide
a brake lamp or an indicator.

## The picture

Rain, by day, at 100. The car ahead pulls two low puffs along, one behind each rear wheel, and its lamps stay clear above them. Its dark, blurred shape
hangs under it in the road. Behind it run two lines through the water that close again after a few seconds. It moves left, and the lines
curve across the marking with it. You take an exit onto the N-road, and there the road shines far more.

## What was decided

By the user:

- Spray behind every car, tyre tracks cars leave, dark shapes of cars, more shine on N-roads than on the motorway.
- **Lorries stay the only ones that blind you.** The simulation does not change.
- **The car's shape is a cheap copy, not a true mirror.**
- **Extras, all kept:** your own spray in the mirrors, posts in the road, dry under bridges, tracks that curve with a lane change.
- **Who builds:** A by DeepSeek, B and C by Opus.

Every number is a proposal. Those for the look come from the photos, by eye. None of the builds waits for the user's verdict on the one before.

## Baseline: what the code does now (read 2026-12-30)

- `src/spray.js`, `SprayView`: soft sprites in one draw call, for lorries only, 30 each, within 300 m. `update()` fills them, `eyeIn()` says how deep your
  eye is in a lorry's cloud, and `main.js` pulls the fog in by that. The mirrors show the sprites.
- `update()` gets `allTraffic`: the motorway's traffic. **N-road cars are not in it**, they come from `sim.net.eachCar(fn)`. `eyeIn()` does get the
  N-road's traffic when you drive there. So behind a lorry on an N-road the fog closes in and no cloud is drawn (from reading the code, not seen yet).
- `src/streaks.js`, `StreakSystem`: lamps in the road, made for the main camera's eye, so hidden in the mirrors. Shows on paved surfaces only, by stencil
  (`markPaved`). `feedStreaks` in `main.js` passes every car's body to `streaks.block`.
- `src/scenery.js`, `setWet(k)`: darker, smoother asphalt. `wetTracks(M.asphalt)` adds a fixed shine in the wheel tracks. The N-road uses that same
  `M.asphalt` (`src/nroadScenery.js`, bucket `'asphalt'`), so it cannot shine more than the motorway yet.
- `Marks` in `src/crashDebris.js`: lines left by sliding wheels after a crash. They never fade.
- Bridges over the motorway: `overpassS(K)` and `overpassSkew(K)` per km block, and `sBridge` of each junction (skew 0), all in
  `src/junctions.js`. A deck is 12 m wide along the road.
- In a tunnel the rain effects are off already (`rainHere`, `wetSeen` in `main.js`).

---

## Build A: spray behind every car (DeepSeek)

Read: this section, the mockup's script, `src/spray.js`, `src/main.js` around `spray.update(`, `eachCar` in `src/nroad.js`.

**Do not touch:** `eyeIn()`, `CONFIG.wet`, anything in the simulation (`traffic.js`, `perception.js`, `nroad.js`, `botDriver.js`), the look of the motorway
lorries' cloud. **Stop and ask** if a requirement seems to need one of these.

**A1. The formula.** Copy `carPuffs()` and its four constants from between `/* FORMULA */` and `/* END */` in the mockup into `src/spray.js`, numbers unchanged.
`hash` is there already. Write into the sprite arrays directly, no new objects per frame.
*Check:* `spraytest` 1.

**A2. Who sprays.** `veh.type` `car`, `van` and `caravan`, within `CAR_RANGE_M = 120` of the camera, faded out over the last 30 m. `big` is true for a van.
Not: tractors, bikes, a vehicle without `vis` or with `vis.root.visible` false. *Check:* `spraytest` 2.

**A3. Where.** `d` is metres behind the vehicle's rear, `lat` metres off its middle.

- Motorway: as the lorries do it now, with `road.sample` at the rear and at `CAR_M` behind it, and a straight line between the two.
- N-road and rings: `sim.net.eachCar((car, poseAt) => ...)`. `poseAt(-car.len / 2)` is the rear and `poseAt(-car.len / 2 - CAR_M)` the far end. Both
  give `x`, `z`, `yaw`, `y`. Add `y` to the puffs' height. Test speed and distance before calling `poseAt`.
- `car.len` includes a caravan, so its puffs start behind the caravan. Use its full `width`.

*Check:* `spraytest` 3 and a look on the N-road.

**A4. Lorries on the N-road** get their cloud too, with the existing lorry code and A3's `poseAt`. First look in the game whether the cloud is really
missing there. If it is not, leave this out and say so. *Check:* a screenshot behind an N-road lorry above 50 km/h, before and after.

**A5. Lorries first.** Capacity 2400. Fill all lorries first, then cars, so a full buffer never costs a lorry its cloud. *Check:* `spraytest` 4.

**A6. Light.** Colour by `setMode`, as now. At night the tail-lamp tint of the lorries, with `Math.exp(-d / 3)` instead of `d / 9` and half as strong. The tint of
your own headlights as for lorries. *Check:* a night screenshot next to the mockup set to night.

**A7. Your own spray** *(extra)*. The same puffs behind your own car, seen in the mirrors and in the chase view, denser as you go faster. Extend the `you` argument
with `y`, `v`, `len` and `width`, and use a straight line back along your yaw. None in reverse, and none once `sim.crash` has you in it.
*Check:* `spraytest` 5, and a cockpit screenshot at 100 with the mirrors in view.

**A8. Dry under bridges** *(extra)*. New in `src/junctions.js`: `bridgesNear(sa, sb)`, a list of `{ s, tan }` for every random viaduct and junction bridge in that
range, where `tan` is `Math.tan(skew)`. Call it once per frame for the stretch around you. A puff at road position `s` and road `lat` is under the deck when
`Math.abs(s - b.s - lat * b.tan) < 6`: alpha × 0.25, back to full over 3 m on either side. Only for vehicles on the main route
(`road === routeRoad`), cars and lorries alike. Builds B and C use the same function. *Check:* `spraytest` 6.

**A9. The check.** `tools/spraytest.js`, script `spraytest`, in plain node with a made-up straight road and made-up vehicles, a few seconds long. Add it
to the README's list of tools. It fails when one of these is not true:

1. At 30 km/h a car has 0 puffs, at 100 it has 16, and no puff lies more than 12 m behind the rear.
2. A bike, a tractor and a car at 130 m have none.
3. A car heading the other way has its puffs behind it too.
4. With 200 cars and 20 lorries in range, every lorry has all 30 sprites and the count stays within capacity.
5. Your own car: puffs behind it at 100, none at -10 km/h.
6. Under a bridge the summed alpha is lower than on open road.
7. **You see through it.** For 60 car ids at 110 km/h over 4 s, from an eye 1.2 m high and 8, 15 and 30 m behind, add up the opacity along the line to
   a tail lamp (0.8 m high, 0.73 m off the middle), the plate (0.55 m) and the roof (1.4 m). Mean at the lamp under 0.10, highest under 0.35; plate
   highest under 0.10; roof under 0.02. Measured for this plan with the mockup's formula: 0.08, 0.30, 0.06 and 0.002.

## Build B: car shapes, shine, posts (Opus)

**B1. The dark shape of each car.** A new `src/roadShapes.js`: one instanced draw call, on the road from the car's near side towards your eye.

- Its length follows from a flat mirror: something `h` high at distance `D`, seen from eye height `H`, runs in the road from `D` back to `D·H/(H+h)`.
- The width comes from the body's corners as you see them, so a car beside you or one at an angle has a shape that fits.
- Sharp and darkest where the car meets the road, blurring and fading towards you. Broken up by the same ripples as the streaks: move the noise functions
  out of `streaks.js` into one shared piece of shader text.
- It darkens what is there, 0.35 at most, with a hint of the body colour. It draws under the streaks (they are `renderOrder` 4), so lamps stay on top.
- Paved surfaces only, by the same stencil. Main view only, like the streaks. Up to 120 m, faded out over the last 40.
- By light: clear in day, grey and dusk; close to nothing at night, when there is no bright sky to stand dark against.
- Fed by the same loop as `streaks.block` in `feedStreaks`: lorries, trailers, N-road and ring cars included. The height per variant comes from the body
  itself, not from a new table.

**B2. Shine per road.** The N-road and its rings get their own material (`M.asphaltN`), a copy of `M.asphalt` with its own wet numbers. Start at roughness 0.35 and
`envMapIntensity` 2.2 (motorway: 0.6 and 1.6) and set the final values by eye. Dry, both look as they do today. `drawRing` is shared with the
motorway junctions: their rings may shine as well. Streaks and shapes get stronger with the road you are on, × 1.4 on the N-road, eased over a second.
The motorway's look does not change.

**B3. Posts in the road** *(extra)*. Lampposts in the median and gantry legs stand as thin dark streaks, in the same draw call as B1, with the same length
rule (12 m high; gantry legs 7.8 m, or 9.2 m under direction signs). Lampposts wherever `scenery.lampAt(s)` says so, by day too. Gantry legs where `gantryFrame` puts them. Up to 200 m. Not in the
promised world's median, which has no such posts.

**B4. Duller under bridges** *(extra)*. Under a deck (`bridgesNear` from A8) the asphalt goes back 70% towards dry, and streaks, shapes and posts drop by the same
amount, over a soft edge of about 2 m. One shared piece of shader text with at most two decks as input, in coordinates relative to the eye: far along the
road, world coordinates are too coarse.

**B5. Measure and look.** The checks below, plus stills from `tools/lookshots.js`: `rain-day`, `rain-dusk`, `rain-night`, `rain-queue`, and a new `rain-nroad`.

## Build C: tyre tracks (Opus)

**C1. Cost first.** Before tuning the look: the lines of all cars within 140 m in one draw call, measured with `npm run perf -- cockpit`. If the budget below does not
hold, halve the range first, then draw only your own side of the road. Write down what it became.

**C2. The lines.** A new `src/tyreTracks.js`. Two lines per car, where its rear wheels went, as short pieces of road-flat ribbon.

- A ring buffer of pieces that each carry the time they were made. The shader fades them by age, so each frame only uploads the new ones. `Marks` shows how pieces
  join up without gaps.
- A new piece every 2 m at speed, shorter in a bend. 0.2 m wide for a car, 0.5 m for a lorry.
- **Look:** a duller, slightly darker line where the water is pressed away, with a thin brighter edge on both sides. Clearest right behind the wheel. Closed
  again after about 4 s, on a random time per car between 3 and 5.
- They lie over the fixed shine of `wetTracks`. Turn that down if the two together look like four lines.
- They run on the game's time: paused means nothing fades.
- Only pieces on paved surfaces show. They draw under the shapes and streaks.

**C3. Curves on a lane change** *(extra)*. The pieces follow the wheels' real path, so a lane change draws a curve across the marking that stays its 3 to 5 s.
Check: in a screenshot from the chase view, two lines cross the marking behind a car that has just moved over.

**C4. Who leaves them.** Every vehicle with four or more wheels, above 5 km/h, your own car included, on the motorway, the N-road and the rings. A crashed, sliding car
keeps the crash's own marks and leaves none of these.

**C5. No jumps.** A car that appears, or moves more than 6 m in a frame, starts a new line and draws no line across the gap. Lines fade in over the last 40 m of
range. A teleport, a new drive and a world change clear everything.

**C6. Dry under bridges** *(extra)*. Under a deck no pieces are made, and the lines fade out over 2 m at its edge.

---

## Edge cases

- Rain switched on or off while driving: all of it blends in or out with `wetK`, in under a second. Spray may stop at once, as the lorries' does now.
- A jam: no spray, shapes under every car, short lines. The shapes together never go darker than one shape.
- The other carriageway, a split, a flyover: height and direction come from the vehicle, never from `y = 0` or from your own road.
- The tunnel: nothing inside. The promised world: the same as today's world.

## How we'll know

After each build:

- The full check from `AGENTS.md`. The simulation tools print the same as before.
- `npm run perf -- cockpit`, old and new build in the same sitting: at most 5% more frame time per build in `dense wet dusk cockpit`, and at most 2 more draw calls
  per view. In the dry: no difference.
- Stills in rain by day, at dusk and at night: brake lamps and indicators stand out as before at 150 m.
- Build A also: `npm run spraytest` and `npm run rain`.

**Try it (A):** `npm run dev`, Day with **Rain**, 100 on the motorway. Follow a car, then a lorry: does the car soften at the bottom while its lamps stay clear? Look in
your mirrors at 50 and at 120.

**Try it (B):** the same, by day. Do the cars stand *on* the road now? Then take an exit onto the N-road: does it shine more, without becoming a mirror?

**Try it (C):** follow a car at 100 until it changes lanes. Do you see the lines curve and close? Then a jam: does it stay calm to look at?

## Not doing

- A true mirror of the scene in the road: it draws everything a second time.
- Cars blinding you or other drivers with their spray.

## Needs first

- A: nothing. `src/spray.js` and the N-road are in the repo.
- B: A, for `bridgesNear`.
- C: B, for the shared shader text and the draw order.
- No other queued build changes the spray or the streaks. The tunnel (Q-63, Q-65) and the crash (Q-60, Q-61) also touch `src/main.js`: merge with care.

## Not in this build

- Wet glass, drops, the wiped arc, wet mirrors: slice 4 of F-24.
- Standing water at the road's edge, and loss of grip.
- Reflections of trees, signs and houses, and town roads (F-87, F-76).
- Spray thrown sideways onto the car beside it, and its sound.
