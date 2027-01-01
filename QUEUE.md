# Queue

<!-- vibeview queue v1. Order = the order tasks go to agents; top is next. Format: see vibeview/FORMAT.md -->

## Q-99 · A gateway's two ramps must not cross · build
- state: queued
- who: strong
- backlog: F-48
- plan: docs/specs/F-48-high-land.md
- added: 2026-12-31

Strong: the map planner. At gates 1 and 6 the `on` and `off` ramps of the gateway cross each other at grade (about 830 m and 130 m from the gatehouse): `tools/lib/guideWays.js` lets the two ramps run beside each other near the gatehouse (`meet`, exempt for `flat + 300` m) but does not forbid one crossing to the other's side. `guideshots` E3 ("nothing in the way") flags it at gate 6. Reject a crossing over the whole pair, make the map again with `landmap`, and run `maptest`, `guidetest`, `guideshots`, `hillstest`, `tunneltest` again.

## Q-100 · Large buildings, build A: everything in its place, simply · build
- state: queued
- who: strong
- backlog: F-48
- plan: docs/specs/F-48-large-buildings.md
- added: 2027-01-01

Strong: judged by eye, and whether the places work is still to find out. 31 places with simple shapes and lights at night, four of them with a road through. Its play item gets `blocks: yes`: the user's answer changes the next builds.

## Q-101 · Large buildings, build B: towers, pyramids and homes up close · build
- state: queued
- who: strong
- after: Q-100
- backlog: F-48
- plan: docs/specs/F-48-large-buildings.md
- added: 2027-01-01

Strong: judged by eye. Detail where a road or the guideway comes near, and the ride through two pyramids.

## Q-102 · Large buildings, build C: factories and dome lakes up close · build
- state: queued
- who: strong
- after: Q-101
- backlog: F-48
- plan: docs/specs/F-48-large-buildings.md
- added: 2027-01-01

Strong: judged by eye. The drive through a factory yard, the open fronts that glow, the domes on their lakes.

## Q-103 · Large buildings, build D: valley mist and lit windows · build
- state: queued
- who: strong
- after: Q-100
- backlog: F-48
- plan: docs/specs/F-48-large-buildings.md
- added: 2027-01-01

Strong: judged by eye, and the mist goes into every shader of the far land.

## Q-73 · The tunnel to the future, slice 2B, build B: the two caravan pairs · build
- state: queued
- who: strong
- after: Q-72
- backlog: F-48
- plan: docs/specs/F-48-freight.md
- added: 2026-12-30

Strong: two new car bodies, a bellows and a home on a trailer, judged by eye.

## Q-67 · The wet road, build A: spray behind every car · build
- state: queued
- who: cheap
- backlog: F-24
- plan: docs/specs/F-24-wet-road.md
- added: 2026-12-30

Cheap: the formula, files and limits are written out, with a mockup, and `npm run spraytest` measures them.

## Q-68 · The wet road, build B: car shapes, shine, posts · build
- state: queued
- who: strong
- after: Q-67
- backlog: F-24
- plan: docs/specs/F-24-wet-road.md
- added: 2026-12-30

Strong: new shader work, judged by eye.

## Q-69 · The wet road, build C: tyre tracks · build
- state: queued
- who: strong
- after: Q-68
- backlog: F-24
- plan: docs/specs/F-24-wet-road.md
- added: 2026-12-30

Strong: judged by eye, and what it costs per frame is still unknown.

## Q-71 · The tunnel to the future, slice 2C: exotics and work vehicles · spec
- state: queued
- who: pair
- after: Q-63
- backlog: F-48
- plan: docs/specs/F-48-tunnel.md
- added: 2026-12-30

Split off Q-63 by the user. Taxi, six-wheelers, racer, service car, crane truck, covered motorbikes: the plan, 2.0b. How rare each one is, is still open.

## Q-54 · Crash, the story after: the phases you come across · spec
- state: queued
- who: pair
- backlog: F-74
- added: 2026-12-28

Step 1 of F-74 only: the fixed phases, by a low chance or a scenario, on top of the closures. Look up how Rijkswaterstaat and the
emergency services do it first.

Tier pair: which moments to show, and how much, is the user's choice.

## Q-66 · A car train through the tunnel · spec
- state: queued
- who: pair
- after: Q-62
- backlog: F-80
- added: 2026-12-29

Park on it, look out, and the iron around you turns to glass. Never a black screen or an outside camera; boarding and leaving only while it stands still. The user's picture of a tube under water: F-48's plan, 2.0b.

## Q-60 · Crash, slice 2: the traffic past a wreck · build
- state: queued
- who: strong
- after: Q-59
- backlog: F-70
- plan: docs/specs/F-70-crash-game.md
- added: 2026-12-29

Strong: why cars get stuck behind a wreck is still unknown.

## Q-61 · Crash, slice 3: the crash ahead, the key and the toggle · build
- state: queued
- who: cheap
- after: Q-60
- backlog: F-70
- plan: docs/specs/F-70-crash-game.md
- added: 2026-12-29

Cheap: fully specified, with a mockup, and headless checks prove it.

## Q-58 · Lane drift, slice 2: distraction, over the line, the vluchtstrook · build
- state: queued
- who: cheap
- after: Q-57
- backlog: F-53
- plan: docs/specs/F-53-lane-drift.md
- added: 2026-12-29

Steps 2.1–2.7. Read the user's verdict on slice 1 first: the numbers may have changed.

Tier cheap: the numbers, files and limits are written out, and `npm run lateral` measures each rule.

## Q-55 · Blocked road, slice 1: waiting, flashing, honking and making room · build
- state: queued
- who: cheap
- backlog: F-73
- plan: docs/specs/F-73-blocked-road.md
- added: 2026-12-29

Slice 1 of the plan, up to "Stop here for the user to try". Its play item gets `blocks: yes`: the answer changes slice 2.

Tier cheap: rules and timers with every number given, and a new headless check that counts them.

## Q-56 · Blocked road, slice 2: steering round you · build
- state: queued
- who: cheap
- after: Q-55
- backlog: F-73
- plan: docs/specs/F-73-blocked-road.md
- added: 2026-12-29

Slice 2 of the plan. Read the user's verdict on slice 1 first: the seconds may have changed.

Tier cheap: the path and the gaps are calculated in the plan, and the check measures the room, the oncoming cars and the order.

## Q-28 · Rolling zip, slice 2: the roadworks closure with Ritsen boards · build
- state: queued
- who: cheap
- after: Q-27
- backlog: F-22
- plan: docs/specs/F-22-rolling-zip.md
- added: 2026-11-29

Slice 2 (steps 2.1–2.5): a `works` closure kind with yellow lane-ends and Ritsen boards, everyone
using both lanes to the end in a queue, the bot reading the boards, free play placing either kind,
`?scenario=works`, the works lines in `jams`.

Tier cheap: big, but specified step by step.

## Q-41 · Far traffic, steps 1–4: rush hour and a jam that comes to you · build
- state: queued
- who: cheap
- backlog: F-61
- plan: docs/specs/F-61-far-traffic.md
- added: 2026-12-24

Slice 1, then stop for the user to try. Normal must keep every baseline identical. Not at the same time as
Q-23 or Q-28: they touch the same files.

Tier cheap: the baselines show it if Normal changes.

## Q-42 · Far traffic, steps 5–6: text boards and the navigation · build
- state: queued
- who: strong
- after: Q-41
- backlog: F-61
- plan: docs/specs/F-61-far-traffic.md
- added: 2026-12-24

Slice 2: a board over the road and a strip map in the dash that show the jams ahead.

Tier strong: a new screen in the cockpit and signs that must stay readable at speed.

## Q-43 · Sound, step 0: listen and choose the recordings · other
- state: queued
- who: pair
- backlog: F-69
- plan: docs/specs/F-69-sound-and-wet-road.md
- added: 2026-12-24

The user listens to the CC0 candidates in the plan and picks; the agent checks each licence and fetches only what the
user has said yes to. A clean dry lorry is still to be found.

Tier pair: an agent cannot hear them.

## Q-44 · Sound, steps 1–4: tyres, passing cars, rain · build
- state: queued
- who: strong
- after: Q-43
- backlog: F-69
- plan: docs/specs/F-69-sound-and-wet-road.md
- added: 2026-12-24

Slice 1, then stop for the user to try.

Tier strong: mixing by measurement only, without being able to listen.

## Q-37 · A drive with a beginning and an end · spec
- state: queued
- who: pair
- after: Q-23
- backlog: F-34
- added: 2026-12-24

Destination, navigation (F-33), arriving, and the logbook in plain words (F-71). Needs the N-road.

Tier pair: this sets the shape of a whole drive.

## Q-85 · Engine sound made by code: a test to listen to · build
- state: queued
- who: strong
- backlog: F-86
- added: 2026-12-30

A throwaway page outside the game: the calm four-cylinder and the lorry from Openworld Engine's `motor.js`, with sliders for revs and throttle, beside
today's engine, and what it costs measured. Use only the MIT version in F-86. Ends with a play item, `blocks: yes`: the user listens and chooses.

Strong: judged by ear.

## Q-86 · The real A12, measured from Rijkswaterstaat's open data · other
- state: queued
- who: cheap
- backlog: F-90
- added: 2026-12-30

A tool that asks the service in F-90 for a few stretches of the A12, and a table in `docs/` of real against game: lane and shoulder widths, matrix signs, lamps, guardrails,
exits. Also see whether it covers N-roads. Nothing in the game changes: the user picks from the table what to take over.

Cheap: the service, the layers and a first result are written out in F-90.

## Q-87 · Car colours as they are in the Netherlands · build
- state: queued
- who: cheap
- backlog: F-91
- added: 2026-12-30

New weights in `CAR_COLORS` (`src/vehicles.js`) from the RDW's open data. The colours themselves stay.

Cheap: one table, and the numbers come from a public count.

## Done

## Q-98 · The high land, build F: large buildings and valley life · build
- state: done
- done: 2027-01-01
- who: strong
- after: Q-97
- backlog: F-48
- plan: docs/specs/F-48-large-buildings.md
- added: 2026-12-31

Not built: the user wanted a spec first of what stands where. It is a plan of its own now, [large buildings](docs/specs/F-48-large-buildings.md), Q-100 to Q-103.

## Q-97 · The high land, build E: the guideway round the hills · build
- state: done
- who: strong
- after: Q-96
- backlog: F-48
- plan: docs/specs/F-48-high-land.md
- added: 2026-12-31
- done: 2026-12-31

The guideway round the hills on the far land's map, for good: loops of 50 and 57 km, gatehouses at seven stops, viaducts and the far line to 6 km, the world no longer moving under you, the high land's switch gone ([plan](docs/specs/F-48-high-land.md), build E). To try: P-45.

## Q-96 · The high land, build D: the high land to look at · build
- state: done
- who: strong
- backlog: F-48
- plan: docs/specs/F-48-high-land.md
- added: 2026-12-31
- done: 2026-12-31

The high land to look at: vistas to 12 km, woods, farms and villages, open views with six lay-bys, slope signs, guardrails, and a menu row ([plan](docs/specs/F-48-high-land.md), build D). To try: P-44.

## Q-95 · The high land, build C: the N-roads on the map · build
- state: done
- who: strong
- backlog: F-48
- plan: docs/specs/F-48-high-land.md
- added: 2026-12-31
- done: 2026-12-31

With `?high=1` you drive the far land's map: its N-roads over the hills and passes, bridges over the guideway, land you can drive on, signs home from every hub (`npm run hightest`).

## Q-94 · The high land, build B: cars that feel a slope · build
- state: done
- who: strong
- backlog: F-48
- plan: docs/specs/F-48-high-land.md
- added: 2026-12-31
- done: 2026-12-31

Strong: the user's choice (the tests cover it). You, the traffic and the bot; needs no map.

Built: you, the traffic and the bot feel a road's slope (`src/slope.js`), checked by `npm run slopetest` ([plan](docs/specs/F-48-high-land.md), build B). No road in the game has one until build C.

## Q-93 · The high land, build A: one map of the far land · build
- state: done
- who: strong
- backlog: F-48
- plan: docs/specs/F-48-high-land.md
- added: 2026-12-31
- done: 2026-12-31

Strong: the user's choice; planning a whole country of roads is partly finding out. Numbers and a tool, nothing in the game yet. Show the user the map picture.

Built: the far land as one fixed map (`src/farMap.json`, `src/farMap.js`, `src/farLand.js`), made by `npm run landmap` and checked by `npm run maptest` ([plan](docs/specs/F-48-high-land.md), build A). Nothing in the game changes yet.

## Q-92 · The far land's skies and hills, build D: the guideway over the land · build
- state: done
- who: strong
- after: Q-91, Q-84
- backlog: F-48
- plan: docs/specs/F-48-far-skies-and-hills.md
- added: 2026-12-31
- done: 2026-12-31

Not built: replaced after the user tried build C. The new plan is [the high land](docs/specs/F-48-high-land.md), Q-93 to Q-98.

## Q-91 · The far land's skies and hills, build C: cloud shadows and hills · build
- state: done
- done: 2026-12-31
- who: strong
- after: Q-90
- backlog: F-48
- plan: docs/specs/F-48-far-skies-and-hills.md
- added: 2026-12-31

Strong: judged by eye, and whether roads are known early enough is still to find out. Its play item gets `blocks: yes`: the user's answer changes build D.

Built: soft hills round every road in the far land (`src/hills.js`, `src/hillsView.js`) and the clouds' shade by day over land, road and car (`src/cloudShade.js`) ([plan](docs/specs/F-48-far-skies-and-hills.md), build C). `npm run hillstest` checks them. To try: P-43.

## Q-90 · The far land's skies and hills, build B: the skies · build
- state: done
- done: 2026-12-31
- who: strong
- after: Q-89
- backlog: F-48
- plan: docs/specs/F-48-far-skies-and-hills.md
- added: 2026-12-31

Strong: judged by eye while building. Dusk, rain with beams and a rainbow, night, day, grey, and the tunnel's light by the hour.

Built: a sky of its own for every hour and weather in the far land (`src/farSky.js`), with beams, a rainbow, a crescent and twinkling stars, and a tunnel light that matches the hour ([plan](docs/specs/F-48-far-skies-and-hills.md), build B). `npm run skyshots` shoots and checks them. To try: P-42.

## Q-89 · The far land's skies and hills, build A: your hour and weather come along · build
- state: done
- done: 2026-12-31
- who: cheap
- backlog: F-48
- plan: docs/specs/F-48-far-skies-and-hills.md
- added: 2026-12-31

Cheap: exact steps in the plan, and `tunnelshots --carry` proves it. With "Start in the far land" in the menu.

Built: your hour and rain come with you through both tunnels (`lookRain`, `applyTime`), N and the menu's rain work in the far land, and the menu has "Start in the far land" (`?tunnel=far`) ([plan](docs/specs/F-48-far-skies-and-hills.md), build A). `tunnelshots --carry` checks it.

## Q-88 · The tunnel to the future: every hour and all weather there · spec
- state: done
- done: 2026-12-31
- who: pair
- backlog: F-48
- plan: docs/specs/F-48-far-skies-and-hills.md
- added: 2026-12-31

The user's words: the far land needs the full range of weather and time, "just more dreamy idealistic than current day". This replaces "always a sunny day in the future" in the plan. Then the hill's lit windows (Q-79) get their dusk too. Still to settle together: what dreamy means for each of day, grey, dusk, night and rain (pictures or drawings first), and whether the far land keeps your own hour and weather or has its own.

Tier pair: the look is the user's to choose.

Specced: your own hour and weather over there, dreamier skies, cloud shadows and hills, in four builds (Q-89 to Q-92).

## Q-84 · Riding the guideway, build E: look, sound and what you see · build
- state: done
- done: 2026-12-31
- who: strong
- after: Q-83, Q-79
- backlog: F-89
- plan: docs/specs/F-89-guideway.md
- added: 2026-12-30

Strong: judged by eye and ear.

Built: the gatehouse, the weathered track with its verges, lamps and portals, the hill and one sight per stretch, boards that
name the hill, the sound of letting go and the wandering gaze ([plan](docs/specs/F-89-guideway.md), build E). To try: P-41.
