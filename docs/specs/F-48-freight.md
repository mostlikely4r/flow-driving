# F-48 slice 2B: lorries, caravans and campers of the future (spec)

Date: 2026-12-30. Status: build A (Q-72) built 2026-12-30, waits for a try; B (Q-73) ready to build; C (Q-74) built 2026-12-30. Backlog: F-48.
Part of [F-48-tunnel.md](F-48-tunnel.md), slice 2; its "Rules for all slices" hold here too. Drawings to scale, with every size:
[mockups/F-48-future-freight.html](../../mockups/F-48-future-freight.html). In it `x` is metres from the nose and `y` metres up; end views show half the
width, from the middle.

## Why

Since slice 2A the cars change in the tunnel, but the lorries, caravans and their tow cars come out as they went in. They are the largest things in view, and you
follow them for minutes.

**The picture.** You come out of the hill behind a lorry. It went in as a white box; now five square containers ride in a trough, each with a pressed cross, and
big lamps burn in the beam below. You pass one whose driver sits low under the front of his load. In front of it a small house drives along, geraniums in the
back window, pulled by a glassy estate with a crate in its open bed. And the white camper with two bicycles from before the tunnel is still there, all
glass, with the same two bicycles.

## What was decided

*Decided* by the user on 2026-12-30:

- The shapes, as drawn. They follow pictures the user shared from the books; ours are our own designs, without lettering or badges.
- The low-cab lorry ("a lowered cabin and large boxes on top") and the estate "with jeep back and a home on a trailer behind it" are the user's own picks.
- Lorries keep their own colour through the tunnel, with ochre as one of the colours. The roof fin is orange on all of them.
- Campers exist in both worlds, so you can follow the same one through.
- The extras, marked *extra*: plants and curtains, bicycles that come along, an empty place, something in the bed.
- Who builds: A and B `strong`, C `cheap`.

*Proposals* (mine, shown with the drawings; the builder may change them if a look says so, and notes why here): how often each one comes, the
home at 3.00 m high, and a bit more ochre among the cabs.

| Today | In the far land | Chosen by |
|---|---|---|
| articulated, `box` trailer (4 in 10) | ochre-type cab, five square containers | `pick.trailerKind` |
| articulated, `curtain` trailer (4 in 10) | the low cab with two large boxes | `pick.trailerKind` |
| articulated, `reefer` trailer (2 in 10) | the same cab as the five containers, a milk tank | `pick.trailerKind` |
| rigid lorry | the same cab, three square containers | the variant |
| caravan | plate even: the six-wheeled pair; odd: the open-backed estate with the home | `vis.plate % 2` |
| ordinary van, 1 in 8 | today's camper, and the glass one-box | `veh.id % 8 === 3`, build C |

| Premise | Source |
|---|---|
| Following one vehicle through the tunnel is worth the work | the user's own picture of the tunnel, and slice 2A, tried and passed (P-29) |
| Lorry front and trailer can change body in one frame unseen | slice 2A does it 20 m before the end of the tube, for cars |
| A bellows looks right in a bend and on a roundabout | **a guess**; A and B look at it in stills |

## Baseline: what the code does now

- `src/vehicleInstances.js` `add` gives a vehicle `vis.bodies = { now, far }` for its **front** only. `wear(vis, far)` swaps `vis.parts[0]`, `emFront`, the
  wheelbase and `paint2`. The trailer is `vis.parts[1]` with `vis.emTrailer`, and never changes.
- `frontKind(variant, sig, far)` in `src/workBody.js` names the front; `trailer:` + `pick.trailerKind` the trailer. `farBody(variant)` in `src/farCars.js`
  names a far car; for `caravan` it is null.
- `createVehicleVisual` in `src/vehicles.js` makes the solo copy, for crashes (`src/crashView.js` `make`, `warm`), with `opts.far`.
- **Colours a work body has:** its own paint (`P_BODY`, `P_PAINT`), one second paint per vehicle (`P_BODY2`, `P_PAINT2`, or a painted area with `p2`), dark, trim, chrome,
  and whatever is painted on its canvases, which is the same for every vehicle of that kind. For a trailer the own paint is the colour of its cab or tow car.
- The top of a body gets no painting (only sides, front and rear are projected): it shows its part's paint.
- `uArch` cuts **two** wheel arches from a body. `A.wheel` steers a wheel when its z > 0. `setWheelbase` follows from the wheels.
- Hitches (`src/variants.js`, not to be changed): the lorry's is at x 4.45, the caravan's at x 5.45. A trailer's z is `-(x - hitch x)`.
- `npm run carcheck` holds each kind to the sim's length and width, 6,000 triangles near and 1,200 far.

## Rules for all three builds

1. **The sim does not change.** `src/variants.js`, `src/traffic.js`, `src/archetypes.js` and `src/crash.js` stay as they are. No random number is drawn: every choice comes from
   the pick, the plate or the id. `simtest`, `personas`, `moments`, `bottest`, `worldtest` and `junction` print what they did before, to the digit.
2. **Same length and width** as today (`carcheck`). Bicycles may stick out past the back, as the van's ladder does.
3. **Lamps:** every brake light and indicator is at least as large as on the body it replaces, and nothing hangs in front of one.
4. **One draw** per front and one per trailer, near and far, as now.
5. **Warm:** every new kind is in `WORK_KINDS` or `FAR_CARS`, so it is painted at the start and not on the way.
6. Budgets of the tunnel plan: at most 1,000 draw calls and 1.5 M triangles at density 25, no frame over 100 ms through both tunnels.

---

## Build A: the lorries (Q-72, `strong`, *built* 2026-12-30)

Strong: new shapes and a bellows judged by eye in motion, and the change of a whole combination.

1. *built* **Trailers change too.** `vis.trailerBodies = { now, far }`, each `{ part, em }`; `wear` swaps `parts[1]` and `emTrailer` in the same call as the front. A vehicle
   without a far trailer keeps its own (the farm cart). `createVehicleVisual` takes the far trailer with `opts.far`. `crashView.warm` makes a far copy of every
   variant that has one, not only of vans and cars.
2. *built* **Which front goes with which load** is one function beside `frontKind`, with the pick's trailer kind and the plate as input. Everyone asks it: `add`,
   `createVehicleVisual`, `warm`. Build B extends it.
3. *built* **More than two axles.** A second arch uniform for a third and fourth axle, off by default. Today's bodies must look the same: compare stills of a van and a rigid
   before and after.
4. *built* **The cab** of the rigid, the containers and the tank: one shape, once at x 0–2.45 and once to 2.60, as drawn. One slanted windscreen, a trapezium for a side window, the
   ridge up to the load, the orange fin. The frame has the cab's own colour, so a white lorry has a white trough.
5. *built* **The containers.** Three on the rigid, five on the trailer. Silver frame, a pressed cross with a round boss on each side and on the last one's back. The first, third and
   fifth take the second paint (`FAR_BOX` in `src/vehicles.js` by plate, with the drawing's lilac `#a9a6cf` in it); the second and fourth are painted, one green and one blue.
   The cross is painted, with a light and a dark edge, so it costs no triangles.
6. *built* **An empty place** (*extra*): when `plate % 4 === 1`, a five-container lorry has no fifth container. The trough shows its floor and the beam stays where it is, so the
   length does not change. It is its own kind.
7. *built* **The low cab.** Cab and first box are the front body, up to x 4.25. The long box is the trailer, from x 4.75. **The bellows** belongs to the trailer, dark and ribbed, and is round seen
   from above, with its middle on the hitch at x 4.45: so it can turn without a gap. It reaches a little into the first box.
8. *built* **The milk tank:** a round tank on the same trough, with four silver bands and a blue line. Smooth, but not a mirror: your own headlights must not shine
   straight back.
9. *built* **The beam** at the back with its big lamps is the same on all of them, with the plate in it. Keep today's side markers and the reflecting strips.
10. *built* **Ochre:** in `TRUCK_CAB` in `src/vehicles.js`, `0xe0a020` goes from weight 3 to 8, so about one cab in ten is ochre, in both worlds. It changes the colour of some of
    today's lorries, and nothing else.
11. *built* `lampsOf`, `workShadow`, `KINDS`, `SIDE_W` and `carcheck`'s `WIDTH` know the new kinds. `carcheck` also compares the lamps of every far work kind with
    today's, as it does for cars.

**How we'll know:** `carcheck`; the full check, unchanged to the digit where rule 1 says so; `tunneltest`. A new check in `carcheck`: for every variant and every plate 0–15, the
front, the trailer and the solo copy have the same kinds. Stills of each lorry from behind at 15 and 60 m, from the side while passing, and from the front in the
mirror; the bellows in a lane change and on the roundabout at an exit (F-65). A crash with a lorry in the far land keeps its far body. The budgets.

**Try it:** `npm run dev`, menu, "Start before the tunnel". Pick a lorry with a colour you will know again and follow it through. Then pass a few. Do you see which is which from afar?

**As built.** The shapes, their painting, lamps and shadows are in `src/farLorries.js`; the part numbers (`P_*`) moved to `src/workParts.js`, so both files
can use them. `src/workBody.js` keeps the shared work. Kinds: `tractor:far`, `tractor:low`, `rigid:far`, and `trailer:far:` with `five`, `four`, `low`
or `tank`. `kindsOf(variant, sig, pick, plate, far)` names the front and the trailer, and is the one function of step 2.

- The bellows has a part of its own, `P_RUBBER`: as trim it caught the painting of the back. It has no gap in stills at 15, 29 and 40 degrees, in a lane change and on the
  roundabout. In the sharpest turn the inner corner of the long box goes into the first box; you see one body, not a hole. Its front and back are straight, 1.1 m
  from the hitch and inside the boxes: only the arcs at the sides can be seen (the review asked for the full circle; it would not show).
- The beam's face leans in towards the top (0.16 m per metre) and the locks in the empty place are matt. Upright and in chrome they threw your own headlights
  back as white spots beside the tail lamps. The lamps sit in dark surrounds, so they stand out on a red or ochre lorry too.
- The containers are 2.68 m apart. The bosses are silver on all of them. The low cab has no fin, as drawn. All have mirrors.
- `FAR_BOX` in `src/vehicles.js` had the same blue twice; the second is now the lilac. So one in eight of slice 2A's container vans turns lilac as well.
- `carcheck` compares the bodies of 672 vehicles in traffic and in a crash, for every variant and plate, with the kinds they should have.
- Measured at density 25 through both tunnels: at most 628 draw calls and 1.35 M triangles, slowest frame 51 ms. The largest new kind has 2,556 triangles near and 1,028 far.
- The full check, six tools side by side: about 75 s, the longest being `junction`.

---

## Build B: the two caravan pairs (Q-73, `strong`, after A)

Strong: two new car bodies and the bellows, judged by eye.

1. **The six-wheeled pair** (even plates). The car is a far car body of 4.70 m with a second rear axle; the caravan stands on twin axles round x 9.75. Below the line at
   y 1.0 both have the tow car's own colour, above it both are pale (`#d9d3df`), with one line of amber glass. The kicked-up tail and the roof window as drawn.
2. **Its bellows** runs from x 4.55 to 5.40, belongs to the caravan and is a little narrower than the car's back, which it reaches 10 cm into. The hitch is behind it, so
   it moves sideways in a bend: about 8 cm at 5 degrees. If it comes through the car's side on the roundabout, make it narrower.
3. **The open-backed estate** (odd plates), 4.70 m. The cabin ends at x 3.05–3.42; behind it a bed with a dark floor at about y 0.75 and sides up to y 1.0, and a tail
   that kicks up. `carBody.js` lofts a closed body, so the hollow is a dark inset with loose sides (`extras` in `farCars.js`); from the chase view and from
   behind it must look like a hollow, not a lid. In the tow car's own colour, with a dark lower body and lamp strips up the bonnet edges.
4. **Something in the bed** (*extra*): `plate % 4 === 1` a wooden crate, `plate % 4 === 3` a surfboard, slanting over the tail. It hides no lamp.
5. **The home** on its trailer: glass ends that lean out to a point at y 2.0, two heavy hoops in the tow car's colour, a glass terrace door and one window in the side, pale walls.
   It stands on a bare blue chassis (`#4f8fbe`) with round mudguards and an ordinary drawbar. 3.00 m high.
6. **Plants and curtains** (*extra*): net curtains, open in the middle, and a box with geraniums, painted behind the glass of the home's rear window. The curtains leave the
   lower middle free, as drawn. They must read at 15 m.
7. The tow cars are drawn by `carBody.js`, so `farBody` gets the plate for `caravan`; `carcheck` knows both at 4.70 m, wide as an estate. `VehicleInstances.add` takes the
   far body's wheelbase, as for other cars.
8. **In a crash** the sim's caravan is still the box from 1.25 to 7.15 m behind the hitch; the new ones reach further forward. Look at a jackknifed one. If the caravan's
   front goes through the car, let the solo copy leave the bellows out. Do not change `src/crash.js`.

**How we'll know:** as for A, for both pairs, with the bellows in a lane change and on the roundabout, and stills of the home's rear window at 15, 30 and 60 m.

**Try it:** the same start. There are few caravans, 3 in 100 vehicles, so the play item names a clip as well: `node tools/clip.js` with a caravan ahead, for each pair.

---

## Build C: the camper, in both worlds (Q-74, `cheap`, after A, *built* 2026-12-30)

No open choices. Read only the parts named here: `src/workBody.js` is long.

### C.1 Files *built*

| File | Change |
|---|---|
| `src/workBody.js` | two kinds, `van:camper` and `van:far:camper`: build, paint, lamps, sizes |
| `src/vehicles.js` | `isCamper`, its paint, `opts.camper` |
| `src/vehicleInstances.js` | `add` asks `isCamper` and passes it on; `vis.camper` |
| `src/crashView.js` | `make` passes `camper: !!drawn?.camper`; `warm` makes one of each |
| `tools/carcheck.js` | the two kinds in `WIDTH`, and the checks of C.6 |

**Do not touch** `src/archetypes.js`, `src/traffic.js`, `src/variants.js`, `src/crash.js`, `src/tunnel.js`, or the shader in `workMaterial`.

**Copy from** `buildVan`, `buildFarVan`, `paintVan` and `paintFarVan` in `src/workBody.js`. The van's nose is at z 2.95, so z = 2.95 - x; use the `z` and `along` helpers of
`buildFarVan`.

### C.2 Which vans *built*

- `export const isCamper = (variant, look, id) => variant === 'van' && !look && ((id % 8) + 8) % 8 === 3;` in `src/vehicles.js`. `look` is null for every ordinary van; the bestelbus and
  other van drivers with a look never become a camper.
- `pickVehicleLook(variant, rng, { camper })` draws exactly what it drew before, and then, for a camper only, returns `color: 0xecebe4`. `paint2` stays the van's own stripe colour. That
  colour is how you know it again: the stripe today, the lower half in the far land.
- `farPaint2` returns `pick.paint2` for a camper, not a container colour. Give it a last argument `camper = false`.
- `frontKind` gives `van:camper`, or `van:far:camper` with `far`, for a camper. Its other answers stay the same.

### C.3 The names *built*

Several places test `kind.startsWith('van:far')` or `kind.startsWith('van')`. Put the camper's test **before** them in `workGeometry`, `lampsOf` and `workTextures`. In `workShadow`, `workEmitters` and
`kindInfo` the van's answer is right, but add both to `KINDS`: a copy of `KINDS.van` with `arch: [z(0.9), z(4.55), 0.34, 0.41]` for today's and
`arch: [z(0.95), z(4.65), 0.35, 0.42]` for the far one. Add both to `WORK_KINDS`.

### C.4 Today's camper, `van:camper` *built*

Sizes in x and y as in the drawing "Camper of today". All `P_BODY` unless it says otherwise.

| Part | How |
|---|---|
| cab | `A.rbox` from x 2.2 to 0, half width 0.95, y0 0.32, top through (0, 0.95) (0.7, 1.18) (1.2, 1.85) (2.2, 1.85), rounded nose as `buildVan` |
| living box | `A.rbox` from x 5.9 to 2.1, half width 1.0, y 0.4 to 2.55, `rTop` 0.1 |
| bed over the cab | `A.rbox` from x 2.15 to 0.82, half width 1.0, underside through (0.82, 2.0) (1.15, 1.8) (2.15, 1.75), top through (0.82, 2.2) (1.0, 2.42) (1.4, 2.55) (2.15, 2.55), `e1` 0.15 |
| bumpers, wheel wells, mirrors | as `buildVan` |
| wheels | x 0.9 and 4.55, radius 0.34 |

Painted: the cab's side window and windscreen in dark glass; on the side a window at x 1.35–1.95, y 2.0–2.3, one at 2.45–3.5 and one at 4.65–5.35, both y 1.4–2.05; a door at 3.75–4.35 with a small window; the
broad stripe at y 1.1, 0.09 high, with `p2`, along the living box and round the back; under it a thin ochre one (`#c98a24`) at y 0.96, 0.05 high; the rear
window x ±0.6, y 1.55–2.1; the grille x ±0.42, y 0.72–0.95. Front plate at y 0.42, rear plate at 0.62.

Lamps, as `L(kind, view, x, y, w, h, em)`, each with one emitter in its middle: front `head` 0.68, 0.85, 0.36, 0.18 and `ind` 0.905, 0.85, 0.09, 0.18; rear `tail` 0.86, 0.72, 0.22, 0.24 and `ind`
0.65, 0.72, 0.18, 0.24; the side repeater as on the van.

### C.5 The far camper, `van:far:camper` *built*

Sizes as in the drawing "Camper: the glass one-box".

| Part | How |
|---|---|
| body | one `A.rbox` from x 5.9 to 0, half width 1.0 narrowing to 0.9 over the first metre, y0 0.34, top through (0, 0.68) (0.1, 0.78) (0.6, 1.12) (1.15, 1.62) (1.75, 2.1) (2.3, 2.36) (2.6, 2.42) (5.3, 2.42) (5.68, 2.05) (5.9, 1.3), `rTop` 0.2 |
| lean | above y 1.05 the sides lean in to 0.76 of the width at the roof, with `deform` as in `buildFarVan`'s cab |
| roof rails | two bars `P_TRIM` at y 2.48, x 3.0 to 5.1, 0.55 to each side |
| sills | `P_TRIM`, y 0.3–0.47, x 1.5–4.1 and 5.2–5.9 |
| wheels | x 0.95 and 4.65, radius 0.35 |

Painted: everything below y 1.05 on the side, front and rear with `p2`; the glass of the windscreen on the side from (0.62, 1.1) along the roofline to (2.12, 2.26) and down to (1.9, 1.1); behind it the ring, `p2`, as drawn; the
side windows, the door and the seams as drawn; the windscreen in front and the rear window x ±0.84, y 1.36–2.16. The glass colours are `BLUE` in `src/farCars.js`. Front plate at y 0.44, rear plate at 0.6.

Lamps: front `head` 0.56, 0.77, 0.44, 0.18 and `ind` 0.87, 0.77, 0.18, 0.18; rear `tail` 0.815, 1.11, 0.31, 0.32 and `ind` 0.58, 1.11, 0.16, 0.32; the side repeater at x 1.65, y 0.8.

**The bicycles** (*extra*), one function for both campers, `rackBikes(A, y)`: two bicycles across the back, frames 0.12 and 0.26 m behind it, axles at height `y` (1.42 today, 1.66 far) and 1.04 m
apart, wheels of radius 0.31. Copy the frame's bars and the `TorusGeometry` wheels from `buildBike`, without its rider and **without an axle**, so they do not turn. One frame is `P_PAINT2`,
the other `P_CHROME`, the wheels `P_DARK`; the drawing's red and green only tell them apart. Two bars `P_TRIM` hold them. Far away (`d.small` null) each bicycle is two flat dark boxes for wheels and one bar.
Nothing hangs below y 1.0 today or below y 1.3 on the far one, so that every lamp stays free.

### C.6 Requirements and checks *built*

| # | Requirement | Check |
|---|---|---|
| 1 | Nothing in the sim changes | `simtest`, `personas`, `moments`, `bottest`, `worldtest`, `junction` print the same as before the build: save their output first |
| 2 | Same size as a van | `carcheck`: length 5.90 without the bicycles, width at most 2.00 |
| 3 | Not too heavy | `carcheck`: under 6,000 triangles near and 1,200 far, with the bicycles |
| 4 | 1 in 8 ordinary vans | new in `carcheck`: over ids 0–799 `isCamper('van', null, id)` is true 100 times, and never with a look or for another variant |
| 5 | No other vehicle changes colour | new in `carcheck`: `pickVehicleLook('van', rng, { camper: true })` and without it leave the rng at the same next number |
| 6 | The same one comes out | new in `carcheck`: its two kinds are `van:camper` and `van:far:camper`, with the same `paint2` |
| 7 | Lamps large enough and free | new in `carcheck`: `tail` and `ind` areas at least the van's; no bicycle vertex below y 1.0 (today) or 1.3 (far) |
| 8 | It looks as drawn | stills from behind at 10 and 40 m, from the side and from the front, in both worlds, put beside the drawing |
| 9 | A crash keeps it a camper | a still after a crash with one, in either world |

**Stop and ask** if 1 fails, if 3 cannot be met without leaving a part out, or if the far body's roof and side glass do not meet as in the drawing after two tries.

**Try it:** start before the tunnel and look for a white camper with two bicycles (about 1 in 100 vehicles; the play item gets a clip). Is it the same one on the other side?

**As built.** The two kinds are `van:camper` and `van:far:camper`. `isCamper` lives in `src/vehicles.js`; `kindsOf` and
`frontKind` take a last `camper` flag, and every caller passes it (traffic wears it, a crash keeps it, `crashView.warm`
paints a camper in each world). `farPaint2` takes the same last flag. Both kinds are in `KINDS` (copies of `KINDS.van`
with the camper arches) and `WORK_KINDS`; `workShadow`, `workEmitters` and `kindInfo` use the van's answer.

- Today's camper is the cab (constant 0.95 m wide, not tapered like the van's, so the indicator sits on its corner, with
  buildVan's rounded nose), the living box and the bed over the cab; the stripe and the ochre line go along the side and
  round the back. The far one is one body with the sides leaning in above y 1.05, the blue glass (`BLUE`) on its side,
  front and rear windows, the p2 lower half and ring, roof rails and sills (sills 2 mm proud of the sides so they clear
  the body; the body itself is 2.00 m wide).
- The bicycles are two across the back on two P_TRIM rack bars: frame planes 0.12 and 0.26 m behind the back, axles 1.42 m
  (today) and 1.66 m (far), wheels of radius 0.31, no axle (they do not turn). One frame is `P_PAINT2`, the other
  `P_CHROME`; far away each is two boxes and a bar. Lowest point 1.088 m today and 1.328 m far.
- Triangles with the bicycles: `van:camper` 4,754 near and 1,168 far; `van:far:camper` 3,062 near and 828 far.
- `carcheck` adds the checks of C.6 4–7 (the 100 in 800 count, no look or other variant, the same next rng number, white
  camper colour, the two kinds and one `paint2`, lamp areas against the van's, no bicycle vertex below 1.0/1.3) and its
  traffic/crash loop asks `isCamper` per id, so ids 3 and 11 are campers there too; `TODAY` maps the far camper to
  today's and `WIDTH` knows both.
- Looked at in the browser (`shots/q74`): both campers from behind at 10 and 40 m, from the side and from the front in
  both worlds, beside the drawing; and a crash with a far camper: the crash's solo car has kind `van:far:camper`. The
  roof and side glass met at the first try; nothing was left out.
- The full check (`build`, `carcheck`, `simtest`, `personas`, `moments`, `bottest`, `worldtest`, `junction`) passed: all six
  tools print the same as before the build, to the digit (only their timings differ). Sequential about 110 s, longest
  `junction` at 55 s.

---

## Edge cases

- **On N-roads, roundabouts and the guideway** a vehicle wears the body of your own world (`roundaboutView.js`, `trafficView.js`): the trailer follows by the same `wear`.
- **F9** turns the worlds round: today's lorries are then in the far land. Nothing special is needed.
- **A combination half out of the tube** changes as a whole, by the place of its front, 20 m before the end. The last metres of a long lorry are then still deep in the tube; that is fine.
- **The cast viewer** shows vehicles by variant and keeps today's bodies.

## Not doing

- A ribbed fairing on the lorry, like the van's; a smooth one-piece rigid.
- Ochre for every lorry.
- The home as a full-size lorry of 16.80 m.

## Needs first

Slice 2A (Q-63), built and passed. B and C build on A, which changes how a vehicle picks its bodies. B and C touch the same files: one after the other.

## Not in this build

- The taxi, the blue six-wheeled holiday car, the crane truck and the 7.80 m camper with a small car inside: slice 2C (Q-71).
- The freight speed of 120: slice 3 (Q-64). Neither waits for the other.
- Freight in troughs beside the road, loading, homes that slot into a terrace.
