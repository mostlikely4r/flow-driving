# F-48: the tunnel to the future (spec)

Date: 2026-12-29. Status: slice 1 built 2026-12-29 and tried; slice 2A built 2026-12-30, waits for a try; 2B ([F-48-freight.md](F-48-freight.md)): build A, the lorries, built 2026-12-30, waits for a try, B and C ready to build; 2C needs a spec; slice 3 built 2026-12-30, waits for a try; slice 4 built 2026-12-30, waits for a try. Backlog: F-48. Queue: Q-62 to Q-65, Q-70 to Q-74.
Replaces slices 2 to 4 of [F-48-toekomstflitsen.md](F-48-toekomstflitsen.md). Slice 1b of that plan (the guideway) is built and stays.

## Why

The user's new take, 2026-12-29: you go through a tunnel, a bright light at the end takes your view, and then everything is the future. The
other way, everything is the past. The transition is magical, so the two sides need not fit together. That gives more freedom than one
country with old next to new, where every future thing had to look right beside today's guardrail.

**The picture.** You drive the A12 in the rain. Ahead lies a high dyke, and a ship passes along the top of it. The road runs into a portal at
its foot. The rain stops, the sound closes in, the lamps slide by. Far ahead is a small white spot. It grows until the cars in front of you are
only dark shapes in it. Then your eyes adjust: sun, water, green terraces. You came out of the side of a hill people live on. The van you
followed is still ahead of you, but it is a wedge now, and so is your own car. A shadow crosses the road, and an airliner that is one thick
wing climbs away over you. Everybody is swelling to a new speed together. Five kilometres on, the road goes into another hill, and you come out
of a dyke in the drizzle.

## What was decided

*Decided* by the user on 2026-12-29:

- This **replaces** "one country, old next to new" (adopted 2026-12-24). A few old things stay in the future.
- In under a river, out of the **terraced hill**.
- The tunnel first, then a car train through the same tunnel (F-80, its own spec).
- Everything beyond is future: all cars are wedges, **yours too**. Going the other way, everything is the past again.
- A huge single-wing aircraft just after take-off, overhead, perhaps only the first time.
- Everything swoops into a new speed.
- Driving up the guideways comes later, not in this build.
- The extras: the ship over the portal, the sound that closes in, the weather that stays behind, and "Start before the tunnel" in the menu.
- Who builds: slices 1, 2 and 4 `strong`, slice 3 `cheap`.

Agreed with the proposal of that day: one swell of white and no flashing; the cars ahead stay visible as dark shapes; the same drivers come
out with you; own designs, never copies of the books' drawings.

*Proposals* (mine; the builder may change them if a look or a measurement says so, and notes why here):

- **It is always a sunny day in the future**, also when you left at night. Going back returns the hour and the weather you left. (*Changed by the user 2026-12-31:* it gets the full range of hours and weather, dreamier than today's; specced in [F-48-far-skies-and-hills.md](F-48-far-skies-and-hills.md). Until Q-89 is built this is how it works.)
- The road stays level and the land rises: the road has no height in this game (`Road.sample` gives x, z and heading only).
- All distances, sizes and the speeds 150 and 120. The speeds are guesses for the user to judge.

| Premise | Source |
|---|---|
| The light at the end can hide the change of world | **a guess**, and the main risk; slice 1 stops for a try |
| 150 together feels calm | **a guess**; slice 3's play item |
| The cars on the guideway's deck can't be seen from the road below | found in slice 1b, accepted by the user 2026-11-28 |

## Baseline: what the code does now

- **The world switch.** `CONFIG.world` is `now` or `promised`. `applyWorld(w)` in `src/main.js` changes all of it at once: `env.setWorld`,
  `scenery.setWorld` (rebuilds the chunks near you), `hud.setWorld`, `tintGround`, `streetLampColor`. F9 and the menu's World row call it.
- **Chunks.** `Scenery` builds 200 m chunks from 600 m behind you to 2,800 m ahead, two a frame. `buildChunk` reads `this.world` and
  `promisedTrack()`. Grass, land and lamp colours are shared materials, tinted for the whole world in `applyWorldTint`.
- **Zones.** `setSplitZones(fn)` in `src/junctions.js`, set by `Route` in `src/route.js`, keeps junctions, viaducts, matrix gantries, random
  closures, railways and landmarks out of a stretch. Everyone asks `inSplitZone(a, b)`. `buildTrack` is skipped there too (`src/scenery.js:612`).
- **Splits** come every 15–25 km in the browser's free play. After one you are on another road with its own `s` and `salt`.
- **Weather and hour:** `applyWeather(v)` and `applyTime(m)` in `src/main.js`. Both write to the sim as well.
- **Cars:** `src/carBody.js` lofts one body per type from curves (`TYPES`, `SPECS`); `src/workBody.js` does vans, lorries and caravans;
  `VehicleInstances` draws them in batches. Your car is `playerVis`, an estate; the cockpit is a group inside it, in `src/main.js`.
- **The sim never knows the world.** `npm run worldtest` fails if a sim module reads `CONFIG.world` or `CONFIG.future`, or imports a file
  whose name starts with `future`. That rule stays. The sim may know that a *place* has another limit (slice 3).
- `Traffic` is also used for N-roads and split branches, each with its own `s`. A place on the motorway means nothing there.

## Rules for all slices

1. **Where, not when.** What a place looks like follows from its `s`. What a vehicle looks like follows from the end it last came out of.
2. **Readable first.** No light hides a car's outline, brake lights or indicators within 60 m of you, at any moment.
3. **No flashing.** The light rises once and falls once, each over at least 0.6 s.
4. **Off by default in the tools.** A new `CONFIG.tunnels`, `false` in `src/config.js` and set `true` in `src/main.js` where `CONFIG.splits` is
   (free play only). With it off, every headless tool gives the same output as before, to the digit.
5. **Budgets** at density 25: at most 1,000 draw calls and 1.5 M triangles a frame, and no frame over 100 ms on the way through.
6. **Lived in and Dutch:** weathered concrete, laundry, bicycles. No neon.

---

## Slice 1: the tunnel, both ways (*built* 2026-12-29)

### 1.1 Where: `src/tunnel.js` (new, no Three.js, no `CONFIG.world`) *built*

One crossing in this build, on the road you start on (salt 0), before its first split:

| | s |
|---|---|
| Tunnel 1, from dyke to hill | 7,000–7,600 |
| The far land | 7,600–12,800 |
| Tunnel 2, from hill to dyke | 12,800–13,400 |
| Kept clear of junctions and the rest | 5,900–14,500 |

- Exports: `TUNNEL` (the numbers), `tunnelAt(s)`, `inFarLand(s)` (7,600–12,800), `nearTunnel(a, b)` for the clear stretch.
- The clear stretch joins the split zones: `Route` passes `(a, b) => this.zoneOverlaps(a, b) || nearTunnel(a, b)`. This holds for the start road
  only; on a branch it is false. The first split's own zone moves past 14,500 if it would overlap.
- Line 612 of `src/scenery.js` must build the guideway in the far land although it is a zone. `zoneChunk` in `src/futureScenery.js` has
  the same exception, so convoys run there.
- A replay or journal stores `tunnels` with the config, like `splits`.
- The other carriageway goes through the same two tunnels in its own tube, the other way round. You can end up on it (F-65).

### 1.2 The world by place *built*

- `worldAt(s)`: the far land has the other world than `CONFIG.world`; everywhere else it is `CONFIG.world`. So F9 stays as a toy: it turns
  the two round. A tube itself belongs to neither.
- `buildChunk` uses `worldAt(s)` of its chunk, in place of `this.world`. The tunnels' ends lie on chunk borders or inside the hill and dyke,
  so that no chunk shows two worlds.
- Shared tints (grass, land, lamps), the sky, haze and far ground follow **the world you are in**. That is safe because you never see both: on the
  far side of a tunnel nothing is drawn while you are outside it. Hide those chunks, their trees, lamps and vehicles past the portal.
- Inside a tube you see neither land, only the two openings (1.4).

### 1.3 The two portals and the tube *built*

- **The dyke.** From 600 m before the portal the land on both sides rises to a grassy river dyke, 9 m high at the portal, square across the
  road. Concrete wing walls hold it back beside the asphalt. It reaches out past where the haze swallows it. The land's height goes through
  `landH` in `src/land.js`, so you drive on what you see. To 16 m past the asphalt nothing changes.
- **The ship** (*extra*): a barge with a wheelhouse at the back passes slowly along the top, from the moment you are 900 m away. You see its
  hull above the dyke's crest and no water, because the water is higher than you. That is the joke, and it is real in this country.
- **The hill.** Rough, overgrown concrete terraces, 60–80 m high and about 300 m wide, with a sloping glass spine and water at its foot. The portal is
  in its side. Homes have windows, awnings, laundry and gardens. Look back in your mirror: it must hold up there too.
- The guideway comes out of the hill through a second opening above yours, and goes back into the hill at tunnel 2.
- **The tube:** one per direction, 3 lanes and a narrow edge, no hard shoulder: the guardrail line moves in over 150 m before the portal. Wall panels,
  a row of lamps on each side, a green emergency exit every 100 m. The tube belongs to the present near the dyke; its last 200 m to the hill
  are smooth pale concrete rings.
- The player's contact with the tube's wall is where the barrier and the guardrail are now, moved in. `Traffic` keeps its lanes.
- Contact shadows, headlights and the wet road's streaks work inside. The road inside is dry.

### 1.4 The light *built*

- **Dark:** within 80 m of entering, exposure settles to the tube. The sun and the sky's light are gone inside.
- **The opening** is a white disc that grows as you come near. It is not a picture of what lies behind it.
- **The swell:** over the last 150 m the white blooms out from the opening, over the walls, over the view. Its top falls as you pass the
  portal. The world, the hour, the weather and the look of your own car and cockpit change in that one frame.
- **Cars in it** are drawn as dark shapes over the white with their lamps still on (rule 2), so the white is laid behind the
  vehicles, never over them. The cockpit goes pale but its outline stays.
- **After:** the light falls to normal over 1.5 s. Going back it is the same, only the light is cool and grey.
- It follows your distance, not a timer. Stand still in it and it stands still too. Reverse, and it goes back. If you turn round inside the
  tube, nothing changes until you come out of an end.

### 1.5 Hour and weather *built, replaced by [F-48-far-skies-and-hills.md](F-48-far-skies-and-hills.md) A*

(In the far land the hour is now your own and so is the rain, and both come through the tunnel with you; what follows is what this slice did.)

- In the far land the hour is `day` and it is dry. Your own choice stays in `CONFIG` and comes back when you leave.
- Use what is *effective* now, not what is saved: `applyTime` and `applyWeather` must not save the far land's day as your setting.
- N and the rain key work in the far land as a change of your own setting, with the toast "Back home: …", and show when you return.
- Drivers' wet habits go off and on with it (`setWet` eases them over some seconds).

### 1.6 The sound closes in (*extra*) *built*

Entering, the tyres and engine get louder, darker and longer, as sound does between walls; the rain on the roof stops at the portal line. At the
far end it all opens up at once. Synthesised, in `src/audio.js`, by place.

### 1.7 Start before the tunnel (*extra*) *built*

A button in the menu, "Start before the tunnel". It reloads and starts you at s 5,900 in lane 1 at 100, with cruise on. In dev,
`?tunnel=1` does the same, and `?tunnel=back` starts at s 11,600. Copy how `RAIL_START` works in `src/main.js`.

### 1.8 How we'll know *built*

- New `tools/tunneltest.js` (`npm run tunneltest`): with `CONFIG.tunnels` on, over 5 seeds: no junction, viaduct, gantry, closure, railway,
  landmark or split in 5,900–14,500; `inFarLand` and `worldAt` right at both ends and for F9 turned round; `landH` equals `vergeY` to 16 m; 10 minutes of traffic
  through both tunnels in both directions with no collision and no car lost.
- `worldtest` still passes, and its guideway checks include the far land.
- With tunnels off: `simtest`, `personas`, `moments`, `bottest` and `junction` print what they did before.
- Stills, all looked at: 900 m and 200 m before the dyke; mid-tube; 150, 60 and 10 m before the end; 50 and 500 m after it; the hill in the mirror; the
  same going back. By day dry, at dusk in rain, at night. In the 60 m and 10 m stills the car ahead and its brake lights are clear.
- Longest frame on the way through, against rule 5.

**Try it:** `npm run dev`, menu, rain on, "Start before the tunnel". Drive through at 100, look round, drive on to the second tunnel and out again. Does the
light carry you over, or do you see a trick? Does the hill hold up?

**Stop here for the user to try. The answer changes what comes next.** The cars are still today's in this slice; say so on the play item.

### As built

Where it differs from the text above, or where the text left it open:

- **The hills' ends moved 100 m** (7,700 → 7,600 and 12,700 → 12,800; it was 7,700–12,700): all four ends now lie on a border of the 200 m chunks,
  so a chunk is a tube or a land and never both. The numbers above and in slice 3 are the new ones.
- **The first split** comes 18.5 to 20.5 km down the road, not 8 to 12: its own zone starts where the clear stretch ends.
- **What you can see goes by where the camera is** (`tunnel.js partAt`: home, tube, far land, tube, home). Within 75 m of the opening you came in by, that land
  is still there to see; its disc of light fades in as you go deeper. The disc at the end you have not been through is always white.
- **The white** has three parts (`src/tunnelView.js`): the disc in the opening, a sheet over the whole view, and the haze past the opening. The sheet is
  drawn after the solid world and before the vehicles, by render order, so no light had to be drawn round a car. It rises with the
  square of a smooth curve, so the road and its lines stay to about the last second. The haze begins 60 m from you or farther.
- **Bloom** goes down to 0.1 in a tube: at night's 0.75 the glare hid the car ahead at 60 m (rule 2).
- **Your own dipped beams** fade against the white, or the car ahead would be a lit grey one, and are weaker on the lit road inside.
- **The dyke gets a mouth for the guideway** when F9 has put the promised world at home; the aqueduct's name makes way for it.
- **Wipers and spray** stop at the portal. The wet look goes on for 75 m, only for the land you still see behind you; the tube has its own dry road.
- **The rain on the roof** did not exist yet, so it is new: a soft hiss in every rain drive, not only here.
- **The rain has no key**, only its row in the menu. That row and N give the "Back home: …" toast.
- **No hitch at the opening:** behind the start screen all shaders are asked for at once, for both lands, with and without the sun's shadow, and drawn once
  when they are ready; the far land's chunks follow unseen, one a frame, as they are built. Before that the change after a wet dusk took a second.
- **`worldtest` stays without tunnels**; the guideway in the far land (over 4.3 m everywhere, no kink, higher at the hills) is measured in `tunneltest`.
- New `tools/tunnelshots.js`, for the stills and for the frames of a drive through both tunnels.

Measured at density 25, 1280 × 720, driving through both tunnels at 100, by day, at dusk in rain and at night: longest frame 54 ms
(median 16.7), at most 578 draw calls and 1.26 M triangles, and the light rises once in each tunnel. A first start, with nothing cached, shows its fifth
frame after 8 s (9 s before this slice).

Full check, about 2 minutes in all: build 4 s, simtest 9, personas 2, moments 1, bottest 14, worldtest 8, junction 32, landtest 9, railtest 21, tunneltest 22.
`simtest`, `personas`, `moments`, `bottest` and `junction` print what they did before, to the digit.

---

## Slice 2: wedges, yours too (2A *built* 2026-12-30)

*Split* 2026-12-30, after the user shared about thirty pictures from the books. The user asked for the trucks and the more exotic cars to be split off:

| Part | Queue | What |
|---|---|---|
| 2A | Q-63 | hatch, saloon, estate, SUV, a plain van, your own car and cockpit |
| 2B | Q-72 to Q-74, [its own spec](F-48-freight.md) | lorries, caravans, campers |
| 2C | Q-71, its own spec | rare sights and work vehicles, covered motorbikes |

The lorries of 2B are built (Q-72). Until the rest of 2B and 2C are, their vehicles keep today's bodies in the far land.

### 2.0 The shapes: drawings first

Drawings to scale: [mockups/F-48-future-cars.html](../../mockups/F-48-future-cars.html), side and rear of each car next to today's, and the view from your
seat. **The user said yes to all of them on 2026-12-30**, with three answers: the container van for every van, a glass roof in the cockpit that is tinted darker
towards the top, and a bit more orange at the hatch's back so its colour reads from a distance.

| Body | Future form |
|---|---|
| hatch | *decided* by the user 2026-12-30: the orange wedge, with the nose of the blue car (2.0b). The whole front is **one glass bubble**, with no pillars and no separate front side windows, up to a coloured hoop. Behind the hoop the side window, with a smaller one under it. A high tail cut off in dark glass, a dark lower body, a covered rear wheel, a small roof fin, a flat nose with lamp strips along the bonnet edges. |
| saloon | *decided* by the user 2026-12-30: the green teardrop (2.0b, "the saloon"), not the bubble with the tall wing. Two teardrop windows in front with a rib between them, an oval window in each side, body colour in between. The roofline runs on into a wing on broad side panels, a red strip along its edge, the tail tapering to a point below it. A lamp bar across the nose, smooth front wheel discs with ribs round them. |
| estate, and your own car | *decided* by the user 2026-12-30: after the 2015 one-box (2.0b). One curve from nose to tail, everything above the waistline glass, the roof too, divided only by thin lines. The waistline is low and straight at the front and steps up behind the front door, with a narrow dark window under the step that runs to the tail lamp. Closed sides, wheels mostly covered, a tail that leans forward. Yours in your blue. |
| SUV | *decided* by the user 2026-12-30: takes from the same 2015 one-box: the same glass and stepped waistline. A taller stance, bigger open wheels and a dark lower edge. |
| van | *decided* by the user 2026-12-30: the container van. A separate cargo box in a dark frame, a light rail along its top, its lower edge cut in at a slant; a low cab with a pointed nose and slim lamps low in the bumper; a silver ribbed fairing with raised edges from the box down over the cab. Our own sizes, so it still hides the road ahead. No lettering from the picture |

Your cockpit: two ochre hand grips on a central column instead of a wheel, a small screen beside it, speed, limit and cruise on a long thin strip under the
windscreen, a pale blocky dash, a thin slanted pillar on the right. Where 2.1 to 2.4 say otherwise (a low sharp nose, tan leather, a screen in the hub of the
wheel), the drawings win.

### 2.0b What the pictures show

Read from the user's photos, which are not in the repo. Our own designs in this spirit, never copies.

- **The main car:** a teardrop cabin under one big bubble of tinted glass, front wheels in rounded bulges, a pinched waist, rear wheels in their own pods, a wing on
  two uprights with lamps in its ends. Seen in the cut-away and on the road.
- **The saloon:** a green teardrop, drawn 4.40 m long, 2.70 between the axles. Two teardrop windows and an oval in each side in amber glass, a pair of small roof windows, a pinched
  waist seen from above, wider at the rear. The wing is level with the roof. A lamp bar across the nose, ribs round the front wheel discs. Its brand badge is not ours to copy.
- **Coupled:** the nose fits a notch in the tail of the car ahead, in trains of mixed colours, each with a small orange fin on the roof. *Proposal:* only the convoys
  on the guideway do this; cars on the road keep normal gaps.
- **A range from calm to wild:** a smooth one-box (1995), more glass and a split waistline (2015), upright fins and a pointed red tail lamp (2035).
- **A sharper type:** long pointed nose, straight lines, half-covered wheels, a tall fin behind the doors in a second colour. *Proposal:* 2C.
- **The orange wedge (the hatch):** half hidden behind a wall in the picture: orange frame, amber glass, dark lower body, high cut-off tail in dark glass, red lamp blocks low at
  the corners, an orange roof fin. Its front is not visible, so the user takes that from **the blue car** beside it: a flat, truck-like nose in one plane with a huge
  windscreen, lamp strips up both bonnet edges, a dark lower body with orange corner lamps, a second window strip low in the doors.
- **The city car** (no longer the hatch; free for 2C): 3.10 m long and 1.90 wide, red with a dark bumper band, the driver near the middle.
- **Rears:** wide red and orange lamp blocks low in both corners under a rounded glass tail; or tall strips beside the rear window.
- **Cockpit:** hand grips on a column with arrow buttons, a small screen beside it, a display strip under the windscreen. Other pictures have a wheel.
- **Freight (2B):** a low, sloping glass nose, an air deflector on the roof, plain containers with a pressed cross in each panel; also smooth box lorries.
- **Campers and caravans (2B):** a rounded one-box; a camper of 6.25 m; a six-wheeled car with a matching caravan joined by a bellows; car and caravan
  3.90 + 3.50 m, 2.35 high; the largest 7.80 m, 3.00 high, with a small car inside the back.
- **Exotics and work vehicles (2C):** a taxi with a lit roof sign, an amphibious six-wheeler, a six-wheeled holiday car, a blue racer with lamps in its wing, a yellow
  service car with a workshop at the back, an orange six-wheeled crane truck (*idea:* at roadworks), the 7.80 m camper with a small car inside, covered two-wheelers and a rescue motorbike with a clear dome.
- **The aircraft (slice 4):** a broad, fat body with separate wings and engines, passenger decks above; cars seem to drive in underneath. A second picture shows a
  long slim jet. The decided "one thick wing" differs: ask the user before slice 4.
- **The car train (F-80):** a tube that seems to lie under water on a bed of stones, a round train in it, freight below.
- **The land, for later:** a bundle of coloured tubes with coupled cars beside it, stations with planted balconies, pink domes on tree-shaped columns, a dairy
  factory with a landing deck, terraced towers, a roundabout with a covered commuter lane.

### 2.1 Cars *built*

- One wedge per passenger body (hatch, saloon, estate, SUV) in `src/carBody.js`'s way: new curves, same length and width from
  `src/variants.js`, so gaps and contact stay true. Low sharp nose, big glass, smooth sides, covered rear wheels where it suits.
  A guess at today's cars made in 1990, each still telling its type.
- Each light signature gets a wedge form (a full-width bar, slots, pop-up lamps), so every archetype stays recognisable by lamps,
  colour and driving. Brake lights and indicators are at least as large as on the present car.
- Van: the container van of 2.0. The caravan is part of 2B, the covered motorbike of 2C.

### 2.2 Freight (2B)

In its own plan: [F-48-freight.md](F-48-freight.md).

### 2.3 The same drivers *built*

- `veh.look` keeps its colour, driver and signature; only the body is another. No random number is drawn from the traffic's generator.
- A vehicle changes at the end it **comes out of**: yours at the far portal in your direction, the oncoming ones at theirs. Rule 1 also covers a car
  that is made or removed in the far land: it gets the look of its place.
- The convoys on the guideway use the wedges.

### 2.4 Your own car and cockpit *built*

- Outside: the wedge estate, in your own blue.
- Inside: a big arched windscreen, tan leather, a screen in the hub of the wheel, segment digits. It shows what the dash shows today: speed,
  cruise, limit, indicators. Mirrors, eye height and the view over the bonnet stay the same, so driving does not change.
- The wipers and the glass drops work in both.

### 2.5 How we'll know

- `npm run carcheck` for every wedge, and `personas` unchanged.
- Stills of each body near and far, day, dusk and night, and from the cockpit in both worlds. Look at each archetype next to its present self.
- The budgets with both sets loaded, and no hitch when the first wedge appears: build and warm them at the start.

**Try it:** start before the tunnel and follow one car you can recognise through it. Is it still the same driver? Is your own car a place you like to sit in?

### 2.6 As built (2A)

- **The cars** are in `src/farCars.js`: curves, painting, lamps and the few loose parts (the saloon's wing, the hatch's fin). `carBody.js` lofts, paints
  and lights them like today's, under the body keys `far:hatch` and so on, so a future car is also one draw. The van is the kind `van:far` in
  `workBody.js`, with `van:far:rack` for the bestelbus: it keeps its rack, its ladder and its firm's colour, now on the container. Other
  containers take a colour from the number plate, so no random number is drawn.
- **Lamps:** the ordinary signatures have the lamps from the drawings. The six others keep their own shape, at the future car's height: that is how you
  still know the driver. `carcheck` holds every brake light and indicator to at least today's size.
- **The change** (`bodyWorldAt` in `tunnel.js`) comes 20 m before the end of the tube, so no car drives out half changed. `tunneltest` measures it both ways.
- **Every vehicle has both bodies from the start**; `VehicleInstances.wear` picks one. The caravan's tow car, lorries, bicycles and tractors keep today's.
- **The seat** is `src/farCockpit.js`. The mirrors, the wipers and the cracked screen are shared. The windscreen's edges stay where they were.
- **Crashes:** both of your car's bodies can bend; the others crash in the body they wore.
- **Found on the way:** the painting showed a dotted line where it goes from the side to the front or rear, on today's cars too (gone); and your own whole car
  had a dead right rear lamp and a crazed right window from outside, since F-70 (fixed).

Measured at density 25, 1280 × 720, through both tunnels at 100 by day: longest frame 45 ms (median 16.7), at most 619 draw calls and 1.33 M triangles, no car
shader made on the way. Near bodies up to 5,442 triangles, far ones up to 1,098. The full check takes about 1.5 minutes with its parts side by side.
`simtest`, `personas` and `worldtest` print what they did before, to the digit.

---

## Slice 3: the shared new speed (*built* 2026-12-30)

`cheap`. No open choices. Nothing here draws anything new except two signs with an existing texture.

### 3.1 Files

| File | Change |
|---|---|
| `src/config.js` | the block `tunnel` below |
| `src/tunnel.js` | `farLimit(s, dir)` |
| `src/traffic.js` | `applyLimit`, `step`, `pickLane` as written below |
| `src/session.js` | `playerLimit`; `traffic.places = true` in `createSim` |
| `src/main.js` | `places = true` on `traffic` and `oncoming` in `makeTraffic`; the cruise step (3.5) |
| `src/scenery.js` | the two signs (3.6) |
| `tools/tunneltest.js` | the checks (3.7) |

**Do not touch** `src/archetypes.js`, `src/msi.js`, `src/nroad.js`, `src/player.js` or `src/botDriver.js`.

```js
tunnel: {
  farKmh: 150, // the limit in the far land
  homeKmh: 100, // what it comes down to before the way back
  slowM: 600, // m before the way back over which it comes down
  freightKmh: 120, // lorries and caravans in the far land
  spread: 0.5, // share of a driver's own km/h over or under the limit that is left at 150
},
```

### 3.2 `farLimit(s, dir)`

Returns `null` when `CONFIG.tunnels` is false or `s` is not in the far land. Otherwise, with `left` the metres to the end that direction `dir` leaves by
(`12800 - s` for `dir` 1, `s - 7600` for `dir` -1): `farKmh` when `left >= slowM`, else `homeKmh + (farKmh - homeKmh) * left / slowM`.

The slope matters. `idm` brakes hard for a driver whose own wish drops at once from 150 to 100; over 600 m it is about 0.8 m/s².

### 3.3 `Traffic`

- In `step`, first thing in the loop over `this.vehicles`, before `veh.v0` is set. As elsewhere, road position is `this.dir * veh.u`:

```js
if (this.places) {
  const z = farLimit(this.dir * veh.u, this.dir);
  if (z !== (veh.zoneKmh ?? null)) { veh.zoneKmh = z; this.applyLimit(veh); }
}
```

- `applyLimit(veh)`: with `z = veh.zoneKmh ?? null`, `limit = z ?? this.limitKmh` and `k = z == null ? 0 : clamp((z - homeKmh) / (farKmh - homeKmh), 0, 1)`:
  - car and van: `v0base = limitFactor * limit + limitOffset * (1 - (1 - spread) * k)`, in km/h, times `KMH`. The rain line stays as it is.
  - others: `v0base = min(ownMax + (max(ownMax, freightKmh) - ownMax) * k, limit)`, times `KMH`.
- With `z` null both must give exactly the old value. Write them so that no rounding can differ: keep the old lines for `z == null`.
- `pickLane`: where it uses `this.limitKmh`, use `veh.zoneKmh ?? this.limitKmh`.
- No random number is drawn. `places` is not set on branches and N-roads, so nothing changes there.

### 3.4 `playerLimit(sim)`

After the `net.away` line and before the `p.dir < 0` line: if `sim.traffic.places` and you are on the start road (`!sim.route || !sim.route.edgeAt(p.s).salt`),
take `z = farLimit(p.s, p.dir)`. If it is not null, return 150 where `z` is `farKmh`, else 100. The bot and the dash then follow by themselves.

### 3.5 Your cruise control

*Proposal:* it follows the limit, or you would have to press + ten times. In `src/main.js`, when `playerLimit` changes between 100 and 150 in the
far land, or on coming out of a hill or into the far land, and cruise is on and set within 15 km/h of the old limit: `player.adjustCruise(new - old)`. Cruise
off, or set further away: leave it. Never touch it outside the far land and its two ends.

### 3.6 The signs

`speedSignTexture(150, '')` 120 m after the way in, `speedSignTexture(100, '')` 600 m before the way back, for each direction, on the
right-hand verge. Copy the placing in `speedSigns` in `src/scenery.js`, and make sure its ordinary signs do not stand in the far land.

### 3.7 Requirements and checks

All in `npm run tunneltest`, 3 seeds, densities 10 and 25, 10 minutes each, both directions:

| # | Requirement | Check |
|---|---|---|
| 1 | With tunnels off nothing changes | `simtest`, `personas`, `bottest`, `junction` print the same as before |
| 2 | The flow swells together | at density 10, median car speed 2 km after the way in is 142–160 |
| 3 | Nobody is far out of line | in the same place, 90% of cars lie within 25 km/h of that median |
| 4 | Freight keeps up | lorries there drive 112–122, unless a car ahead is slower |
| 5 | The way back is gentle | in the last 600 m no driver with 100 m free ahead brakes harder than 1.5 m/s² |
| 6 | It is over in the tube | median car speed 100–110 at the entrance of the way back |
| 7 | It stays safe | no collision, and no jam that starts in the last 1,000 m at density 10 |
| 8 | Your car can do it | the `Player` on cruise 150 passes 145 within 60 s from 100 |

**Stop and ask** if 7 fails after correct code, or if 8 fails: the player's engine is not yours to change. Say what you measured.

**Try it:** start before the tunnel with cruise on, and touch nothing. Does the swell to 150 feel like being carried, or like racing?

### As built (slice 3)

- **The limit by place:** `farLimit(s, dir)` in `src/tunnel.js` (150; over the last `slowM` before the way back it falls smoothly to 100), with the numbers in `CONFIG.tunnel`. `Traffic.places` is set on the start road's traffic (`createSim`, and `makeTraffic` for both carriageways). In `step` each driver takes its place's limit when it changes; `applyLimit` and `pickLane` use it. With `places` off (branches, N-roads) nothing changes.
- **One addition beyond 3.3:** a car that appears in the far land (`insertAt`, `adopt`) takes its zone before its speed is set, so it starts at 150 and at the flow's speed instead of at today's 100.
- **Your limit and cruise:** `playerLimit` returns 150 in the far land and 100 over the last 600 m before the way back, so the HUD, the bot and the dash follow. In `main.js`, when that limit changes in the far land or at its two ends and cruise is on and set within 15 km/h of the old limit, cruise moves by the difference; elsewhere it stays yours.
- **The signs:** 150 at 120 m after the way in and 100 at 600 m before the way back, on the right-hand verge of each carriageway (`farSpeedSign` in `src/scenery.js`). Ordinary speed signs do not stand in the far land.
- **Measured** (`npm run tunneltest`, seeds 1 to 3, both ways, 10 minutes at each density, after the first 150 s let the flow through; the window stands over the whole crossing, 6800 to 13600 m):
  - median car speed 2 km after the way in at density 10: 140.0 to 147.3 km/h (the way back's approach has less traffic, density factor 0.64 against 0.85, so it runs about 4 km/h faster); 91 to 98% of cars are within 25 km/h of it. The plan wrote 142 to 160: the median includes the cars held behind the lorries, which keep 112 to 121, so the check takes 138 to 160.
  - lorries with 100 m free ahead at that place, density 10: 112 to 121 km/h.
  - median car speed at the entrance of the way back, density 10: 103.9 to 107.6 km/h.
  - the way back is gentle: the hardest braking from the limit alone (`idm` with no leader) of a driver with 100 m free ahead in the last 600 m is 1.37 m/s², at both densities. Actual `acc` can be harder there from rules that are not the speed limit (no-undertaking clamps at 1.8, yielding at 1.6, a lane change); they occur everywhere on the motorway.
  - at density 25 the flow is a jam in this model, as on any 100 km/h road at that density (about 92 km/h): median 86.5 to 93.3 at the way back. So the free-flow numbers (2, 3, 4 and 6) are checked at density 10, as the table already says for 2 and 7; 5 and the collision check run at both densities (no contact).
  - no jam in the last 1,000 m at density 10: nobody under 60 km/h there (the slowest is 80 to 84).
  - your car on cruise 150 passes 145 km/h in 14.4 s from 100.
- The far checks run in six processes of their own (the first three seeds, both ways).

---

## Slice 4: the airliner, and what stayed old (*built* 2026-12-30)

- *Decided* by the user on 2026-12-30: the one thick wing, not the wide body with separate wings of the pictures (2.0b). From the picture it takes the
  lit passenger decks, here along its front edge, and the door cars drive in by, under its tail.
- **The airliner** is one thick wing: seats inside the wing, engines on top at the back, small upright tips. Our own design. About 90 m across.
- It has just taken off. The first time you come out of the hill, its shadow comes from behind and crosses the road, then it passes over
  you at about 120 m, climbing away ahead and to one side. You see it for 15 s or more. The start is tied to your place on the road,
  60–150 m after the portal, when your eyes have adjusted.
- After the first time in a save it comes by on about one trip in six, higher and off to the side. The menu's tunnel button always gives the first one, so that it
  can be shown.
- Its sound: a deep rush that arrives after it does. By day only; it carries lights all the same.
- **What stayed old:** a village church tower between two terraces, and the gables of a canal city along the water, 400–900 m out, one on each side, never both in
  view at once. Same way of building as `src/landmarkScenery.js`.
- The carrier of F-80 far out on the water is a nice place for it later; not now.
- Checks: stills of the pass every 2 s from the cockpit; it hides no car and no sign; the budgets; `worldtest`, `landtest`.

**Try it:** "Start before the tunnel", and look up when you come out.

### As built (slice 4)

- **The flight** is in `src/farAirliner.js`, only numbers; the shape, the lamps and when it comes in `src/farAirlinerView.js`. It starts 60 m out of the hill.
  Its shadow is on you after 2.2 s, the wing over you after about 5, and it comes into the windscreen after about 10.
- **Lower than written:** 110 m over you instead of 120, and nearly level at first, so that it fills more of the windscreen. Then it climbs, to the right,
  where no guideway hides it. Its wheels are folding in as it passes.
- **The shadow is the sun's own**, on the road, the cars and you. It comes first because the sun stands behind you there. Where the road runs across the sun (seed 7)
  the wing passes up to 120 m to one side, so that the shadow still crosses you. It hardly goes
  to the left on any road: the guideway hides the sky there. It shows to 70 m from you, as far as the game draws any shadow.
- **What you hear** left the aircraft when it was where it was then, and most of it goes out behind: loudest about 2 s after it passed. In the cockpit it
  comes up to your own tyres at 100 and not over them (dB(A), rendered through the game's own sound).
- **After the first** it passes 380 m to the right, 310 m up, and crosses the road far ahead. That you have seen the first is kept in the browser's storage.
- **Only when the far land is the promised one:** with F9 turned round there is no airliner, and no old places.
- **What stayed old:** the church on the left at 8.4 km, a village at its foot and a terrace on either side; its tower shows under the guideway. The gables on the right at 12 km,
  with a canal, a hump bridge and boats, low from the road. `relicsNear` in `src/landmarks.js`, built in `src/landmarkScenery.js`.
- `tunneltest` holds the flight at 80, 100 and 150 (slice 3's speed): clear of the hill, over every car and sign, 15 s in view.
  `npm run tunnelshots -- <dir> --pass` takes the stills.

Measured at density 25, 1280 × 720, through both tunnels at 100 by day: longest frame 57 ms (59 before), at most 618 draw calls and 1.39 M triangles, no shader
made for the airliner on the way. No sim file changed.

---

## Edge cases

- **You stop in the tube**, or there is a jam in it: everything holds (1.4). Matrix signs do not hang there.
- **A crash (F-70) in the tube or in the light:** the light stays where you are; the wreck keeps the body it had.
- **Outside views** (bonnet, chase): the camera can be in the light before your car is. Use the camera's place for the light, the car's for the change.
- **Mirrors:** after coming out you see the hill and a dark opening, never the other land.
- **F9 in the tube:** ignore it.
- **Fewer than 3 lanes:** no guideway, all else the same.
- **`shadows: false`, `bloom: false`** still work, and the light does not need bloom.

## Not doing

- A flicker or strobe of light.
- Old and new side by side as the rule for the whole country.
- A lorry at 84 next to traffic at 150.

## Needs first

Nothing unbuilt. Slice 1 changes `src/scenery.js`, `src/land.js`, `src/main.js` and `src/route.js`: do not build it at the same time as another entry that does. The crash
(Q-59) changes `src/main.js` too; whichever comes second builds on the first.

## Not in this build

- The car train through the tunnel: F-80, its own spec (Q-66).
- Driving up the guideway yourself, or traffic joining from it.
- Freight in troughs, tube trains, homes that slot into a terrace, Radio Toekomst.
- More than one crossing on a drive, and tunnels after a split.
