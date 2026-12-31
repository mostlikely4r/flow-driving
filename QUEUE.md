# Queue

<!-- vibeview queue v1. Order = the order tasks go to agents; top is next. Format: see vibeview/FORMAT.md -->

## Q-84 · Riding the guideway, build E: look, sound and what you see · build
- state: in progress
- who: strong
- after: Q-83, Q-79
- backlog: F-89
- plan: docs/specs/F-89-guideway.md
- added: 2026-12-30

Strong: judged by eye and ear.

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

## Q-88 · The tunnel to the future: every hour and all weather there · spec
- state: queued
- who: pair
- backlog: F-48
- plan: docs/specs/F-48-tunnel.md
- added: 2026-12-31

The user's words: the far land needs the full range of weather and time, "just more dreamy idealistic than current day". This replaces "always a sunny day in the future" in the plan. Then the hill's lit windows (Q-79) get their dusk too. Still to settle together: what dreamy means for each of day, grey, dusk, night and rain (pictures or drawings first), and whether the far land keeps your own hour and weather or has its own.

Tier pair: the look is the user's to choose.

## Q-71 · The tunnel to the future, slice 2C: exotics and work vehicles · spec
- state: queued
- who: pair
- after: Q-63
- backlog: F-48
- plan: docs/specs/F-48-tunnel.md
- added: 2026-12-30

Split off Q-63 by the user. Taxi, six-wheelers, racer, service car, crane truck, covered motorbikes: the plan, 2.0b. How rare each one is, is still open.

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

## Q-54 · Crash, the story after: the phases you come across · spec
- state: queued
- who: pair
- backlog: F-74
- added: 2026-12-28

Step 1 of F-74 only: the fixed phases, by a low chance or a scenario, on top of the closures. Look up how Rijkswaterstaat and the
emergency services do it first.

Tier pair: which moments to show, and how much, is the user's choice.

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

## Q-83 · Riding the guideway, build D: the chains · build
- state: done
- done: 2026-12-31
- who: cheap
- after: Q-82
- backlog: F-89
- plan: docs/specs/F-89-guideway.md
- added: 2026-12-30

Built: the cars on the guideway and their chains of at most six (`src/chains.js`): the following rule at 1/30 s, joins,
who comes and who leaves, the sixth-car limit, drawn in the traffic's far bodies, and `· N cars` on the ride bar;
`npm run guidetest` part D measures D1–D6 over 60 minutes a seed (D1, D2, D3, D5, D6 pass on five seeds; D4's count per
10 minutes is below 3 in some windows: left open by the user on 2026-12-31) ([plan](docs/specs/F-89-guideway.md), build D).
To try: P-40.

## Q-82 · Riding the guideway, build C: seeing it · build
- state: done
- done: 2026-12-31
- who: cheap
- after: Q-81
- backlog: F-89
- plan: docs/specs/F-89-guideway.md
- added: 2026-12-30

Built: the guideway drawn around you (deck, kerbs, red lane and charge rail, pillars, joins, what passes below, the far land's
meadow and tree rows, the gatehouse boxes and their second track, the lay-by with a P sign, signs 2,000 and 1,000 m before a
node); the `#ride` bar with its states a–h and beeps; a shift moving the view in one frame; "Start on the guideway" in the menu;
`npm run guideshots` checks C1–C6 ([plan](docs/specs/F-89-guideway.md), build C). To try: P-39.

## Q-81 · Riding the guideway, build B: the ride · build
- state: done
- done: 2026-12-31
- who: cheap
- after: Q-80, Q-78
- backlog: F-89
- plan: docs/specs/F-89-guideway.md
- added: 2026-12-30

Built: the arm to a gatehouse at the far roundabouts, the take-over before it, `Ride` on the track (200 km/h, left/right/off, the park shift), the way offs (hill, home, plain) and the lay-by, the bot's `rides` option; `guidetest` part B measures B1 to B8 over five seeds.

## Q-79 · The future off the motorway, build D: the hill you drive through · build
- state: done
- done: 2026-12-31
- who: strong
- after: Q-78
- backlog: F-48
- plan: docs/specs/F-48-nroad-and-hill.md
- added: 2026-12-30

Built: the terrace hill the N-road runs through, with its café on the water, glass walkway, people and boats; the light and sound close in inside ([plan](docs/specs/F-48-nroad-and-hill.md), build D). To try: P-38.

## Q-78 · The future off the motorway, build C: two lanes each way and the zip · build
- state: done
- done: 2026-12-31
- who: cheap
- after: Q-77
- backlog: F-48
- plan: docs/specs/F-48-nroad-and-hill.md
- added: 2026-12-30

Built: two lanes each way over the hill's stretch, red with a charge rail, overtaking and a zip back to one lane; `npm run hilltest` measures the shape, the overtakes, contacts, braking and standing ([plan](docs/specs/F-48-nroad-and-hill.md), build C). To try: P-37.

## Q-77 · The future off the motorway, build B: how its N-road looks · build
- state: done
- done: 2026-12-30
- who: strong
- after: Q-76
- backlog: F-48
- plan: docs/specs/F-48-nroad-and-hill.md
- added: 2026-12-30

Built: the far land's N-road in pale concrete, with planters, water, round trees, planted roundabouts and its own signs; F9 turns it round ([plan](docs/specs/F-48-nroad-and-hill.md)). To try: P-36.

## Q-64 · The tunnel to the future, slice 3: the shared new speed · build
- state: done
- done: 2026-12-30
- who: cheap
- after: Q-62
- backlog: F-48
- plan: docs/specs/F-48-tunnel.md
- added: 2026-12-29

Built: the far land's own speed: 150 together (half of each driver's own km/h over the limit kept), lorries and caravans 120, down to 100 over the last 600 m before the way back; the dash and your cruise follow, and 150 and 100 signs stand on both verges. `npm run tunneltest` measures it ([plan](docs/specs/F-48-tunnel.md), slice 3). To try: P-35.

## Q-74 · The tunnel to the future, slice 2B, build C: the camper in both worlds · build
- state: done
- done: 2026-12-30
- who: cheap
- after: Q-72
- backlog: F-48
- plan: docs/specs/F-48-freight.md
- added: 2026-12-30

One ordinary van in eight is a white camper with two bicycles on the back: today a box on a van cab with a bed over it, in the far land a glass one-box whose lower half takes the stripe colour
([plan](docs/specs/F-48-freight.md)). To try: P-34.

## Q-76 · The future off the motorway, build A: a junction in the far land · build
- state: done
- done: 2026-12-30
- who: cheap
- backlog: F-48
- plan: docs/specs/F-48-nroad-and-hill.md
- added: 2026-12-30

Built: at 10.6 km you can leave the future's motorway onto an N-road of the far land, in the future's cars, and come back; `?tunnel=exit` starts 700 m before its exit lane. `npm run tunneltest` holds the junction, the far trees and the bot's drive off it ([plan](docs/specs/F-48-nroad-and-hill.md)). To try: P-33.

## Q-80 · Riding the guideway, build A: the track · build
- state: done
- done: 2026-12-30
- who: cheap
- backlog: F-89
- plan: docs/specs/F-89-guideway.md
- added: 2026-12-30

`src/guideway.js` and `npm run guidetest`: five seeds ride 1,000 edges each with random choices; the track never
ends, stays smooth, clears what passes below, keeps its tracks and joins apart and lets old edges go
([plan](docs/specs/F-89-guideway.md)).

## Q-75 · Your car turns on its wheels · build
- state: done
- done: 2026-12-30
- who: strong
- backlog: F-88
- added: 2026-12-30

Built from the user's drive, without a plan: the rear axle follows the front, tyres slip and share their grip, the body leans, and hands take time. To try: P-32.

## Q-72 · The tunnel to the future, slice 2B, build A: the lorries · build
- state: done
- done: 2026-12-30
- who: strong
- after: Q-63
- backlog: F-48
- plan: docs/specs/F-48-freight.md
- added: 2026-12-30

Five containers in a trough (sometimes four), a low cab with two boxes and a bellows, a milk tank, and the rigid with three containers; trailers change in the tunnel too
([plan](docs/specs/F-48-freight.md)).

## Q-65 · The tunnel to the future, slice 4: the airliner, and what stayed old · build
- state: done
- done: 2026-12-30
- who: strong
- after: Q-63
- backlog: F-48
- plan: docs/specs/F-48-tunnel.md
- added: 2026-12-29

The user chose the one thick wing, with lit decks and a door for cars from the pictures. Shadow, pass, sound, later passes, the church and the gables
([plan](docs/specs/F-48-tunnel.md)).

## Q-70 · The tunnel to the future, slice 2B: trucks, caravans, campers · spec
- state: done
- done: 2026-12-30
- who: pair
- after: Q-63
- backlog: F-48
- plan: docs/specs/F-48-freight.md
- added: 2026-12-30

Split off Q-63 by the user. What the book pictures show is in the plan, 2.0b. Drawings first, as for the cars.

Specced with drawings (mockups/F-48-future-freight.html): lorries (Q-72), two caravan pairs (Q-73), the camper in both worlds (Q-74).

## Q-63 · The tunnel to the future, slice 2A: everyday cars, yours too · build
- state: done
- done: 2026-12-30
- who: strong
- after: Q-62
- backlog: F-48
- plan: docs/specs/F-48-tunnel.md
- added: 2026-12-29

Strong: car bodies and a cockpit, judged by eye, from drawings the user said yes to (mockups/F-48-future-cars.html).

## Q-59 · Crash, slice 1: your own crash · build
- state: done
- done: 2026-12-29
- who: strong
- backlog: F-70
- plan: docs/specs/F-70-crash-game.md
- added: 2026-12-29

Built: a hit from 8 km/h throws the cars about; a heavy one ends the drive with silence and a quiet *New drive* ([plan](docs/specs/F-70-crash-game.md)). To try: P-28.

## Q-62 · The tunnel to the future, slice 1: in under the river, out of the hill · build
- state: done
- done: 2026-12-29
- who: strong
- backlog: F-48
- plan: docs/specs/F-48-tunnel.md
- added: 2026-12-29

Built: both tunnels, the dyke with its barge, the hill, the light, the far land's own hour and weather, the sound, and "Start before the tunnel"
(docs/specs/F-48-tunnel.md, slice 1). Waits for a try: P-27.

## Q-57 · Lane drift, slice 1: drift, the lean before a move, looking past · build
- state: done
- done: 2026-12-29
- who: strong
- backlog: F-53
- plan: docs/specs/F-53-lane-drift.md
- added: 2026-12-29

Built: cars drift and are steered back, hold steady and lean before a move, look past lorries, and feel bends and wind ([plan](docs/specs/F-53-lane-drift.md)). To try: P-26.

## Q-38 · The first piece of future · spec
- state: done
- done: 2026-12-29
- who: pair
- after: Q-33
- backlog: F-48
- plan: docs/specs/F-48-tunnel.md
- added: 2026-12-24

Specced: a tunnel to the future and back instead of old next to new, in four slices (Q-62 to Q-65); the car train is its own spec (Q-66).

## Q-47 · Crash, into the game · spec
- state: done
- done: 2026-12-29
- who: pair
- after: Q-46
- backlog: F-70
- plan: docs/specs/F-70-crash-game.md
- added: 2026-12-24

Specced: your own crash, the traffic past a wreck, then a crash ahead with a key and a menu toggle (Q-59, Q-60, Q-61).

## Q-52 · Visible drift, distraction, and looking past the car ahead · spec
- state: done
- done: 2026-12-29
- who: pair
- backlog: F-53
- plan: docs/specs/F-53-lane-drift.md
- added: 2026-12-28

Specced with the user in two slices: Q-57 and Q-58 ([plan](docs/specs/F-53-lane-drift.md)).

## Q-51 · Traffic that deals with a blocked road · spec
- state: done
- done: 2026-12-29
- who: pair
- after: Q-50
- backlog: F-73
- plan: docs/specs/F-73-blocked-road.md
- added: 2026-12-28

Specced with the user in two slices: Q-55 and Q-56 ([plan](docs/specs/F-73-blocked-road.md)).

## Q-49 · Train, steps 5–6: sound, oncoming and freight · build
- state: done
- done: 2026-12-29
- who: strong
- after: Q-48
- backlog: F-49
- plan: docs/specs/F-49-train.md
- added: 2026-12-24

Built: the train's sound, trains the other way by a timetable, and freight trains at night ([plan](docs/specs/F-49-train.md)). To try: P-25.

## Q-53 · Wheels that turn · build
- state: done
- done: 2026-12-29
- who: strong
- backlog: F-36
- plan: docs/specs/F-36-wheels.md
- added: 2026-12-28

Built: every vehicle's wheels roll with the distance it covers, the spokes blur at speed and the front wheels point where it
steers, at no extra draw calls ([plan](docs/specs/F-36-wheels.md)). To try: P-24.

## Q-24 · N-road, step 2: cyclists, the way back, the bot, the tool · build
- state: done
- done: 2026-12-29
- who: cheap
- after: Q-23
- backlog: F-31
- plan: docs/specs/F-31-nroad.md
- added: 2026-11-27

Built: a parallel road with cyclists and tractors, roundabouts that lead onto another motorway, a bot that drives all of it, and
`npm run nroads` to measure it ([plan](docs/specs/F-31-nroad.md), section 12). To try: P-23.

## Q-48 · Train, steps 1–4: the track and the intercity · build
- state: done
- done: 2026-12-29
- who: strong
- after: Q-39
- backlog: F-49
- plan: docs/specs/F-49-train.md
- added: 2026-12-24

Built: a double track on the left about every 12 km, from one wood to another, and a lit intercity at 140 that comes past you on each. It
stays between the N-roads instead of passing their ends (they go on forever now). `npm run railtest`, `?rail=1`. To try: P-22.

## Q-50 · Slow steering, and turning round on the N-road · build
- state: done
- done: 2026-12-28
- who: strong
- backlog: F-72
- added: 2026-12-28

Built from F-72, without a plan: a real turning circle at low speed, contact at your real angle, traffic that sees all of your car, and
checks that steer with keys. To try: P-21.

## Q-46 · Crash, the throwaway test · build
- state: done
- done: 2026-12-28
- who: strong
- backlog: F-70
- plan: docs/specs/F-70-crash.md
- added: 2026-12-24

Built: a page with nine set crashes on our own sliding model, seen from the seat, from behind and from the verge
([plan](docs/specs/F-70-crash.md)). To try: P-20.

## Q-45 · Wet road, step 5: lamps mirrored in the road · build
- state: done
- done: 2026-12-28
- who: strong
- backlog: F-24
- plan: docs/specs/F-69-sound-and-wet-road.md
- added: 2026-12-24

Built: in the rain every lamp and lit sign stands as a long broken streak in the asphalt, and the wheel tracks shine
([plan](docs/specs/F-69-sound-and-wet-road.md), step 5). To try: P-19.

## Q-23 · N-road, step 1: off the motorway, round the roundabout, along the N-road · build
- state: done
- done: 2026-12-25
- who: strong
- after: Q-22
- backlog: F-31
- plan: docs/specs/F-31-nroad.md
- added: 2026-11-27

Built: the crossing road at every junction goes on as an 80 km/h N-road with roundabouts, side roads and T-junctions,
made as you drive, and back to the motorway ([plan](docs/specs/F-31-nroad.md), section 11). To try: P-18.

## Q-40 · Land, steps 6–7: night horizon and far landmarks · build
- state: done
- done: 2026-12-25
- who: strong
- after: Q-39
- backlog: F-68
- plan: docs/specs/F-68-land.md
- added: 2026-12-24

Built: the glow of far towns and greenhouses at night with black tree lines against it, and a far landmark every few
kilometres ([plan](docs/specs/F-68-land.md)). To try: P-17.

## Q-39 · Land, steps 1–5: mirror sky, ground, trees, haze · build
- state: done
- done: 2026-12-25
- who: strong
- backlog: F-68
- plan: docs/specs/F-68-land.md
- added: 2026-12-24

Built: sky in the mirrors, open and enclosed stretches with a bank and tree belts, new trees near and far, and haze
([plan](docs/specs/F-68-land.md)). To try: P-16.

## Q-36 · The train beside the motorway · spec
- state: done
- done: 2026-12-24
- who: pair
- after: Q-33
- backlog: F-49
- plan: docs/specs/F-49-train.md
- added: 2026-12-24

Specced: a stretch alongside, not a crossing. Every railway stretch has a train that comes past (Q-48), then sound
and other trains (Q-49).

## Q-35 · A crash that convinces: the spike · spec
- state: done
- done: 2026-12-24
- who: pair
- backlog: F-70
- plan: docs/specs/F-70-crash.md
- added: 2026-12-24

Specced: a throwaway test first (Q-46), then a spec for the game (Q-47). After a heavy crash the drive ends.

## Q-34 · Sound of the road and the wet road · spec
- state: done
- done: 2026-12-24
- who: pair
- backlog: F-69
- plan: docs/specs/F-69-sound-and-wet-road.md
- added: 2026-12-24

Specced: CC0 recordings chosen with the user (Q-43), the sound (Q-44), streaks under lamps in the rain (Q-45).

## Q-18 · Far traffic: jams born kilometres ahead · spec
- state: done
- done: 2026-12-24
- who: pair
- after: Q-19
- backlog: F-61
- plan: docs/specs/F-61-far-traffic.md
- added: 2026-11-27

Specced: a rush hour with a far layer behind it, then road signs and a navigation screen (Q-41, Q-42).

## Q-33 · Land beside the road · spec
- state: done
- done: 2026-12-24
- who: pair
- backlog: F-68
- plan: docs/specs/F-68-land.md
- added: 2026-12-24

Specced: alternating open polder and enclosed stretches, in two slices (Q-39, Q-40).

## Q-32 · Own cars and sky, steps 5–6: vans, lorries, old look out · build
- state: done
- done: 2026-12-24
- who: strong
- after: Q-31
- backlog: F-67
- plan: docs/specs/F-67-own-cars-and-sky.md
- added: 2026-12-23

Slice 2: van, lorry, trailers and caravan in the same style, what the user said after slice 1, then the
old builders and the switch go.

Tier strong: the same shaders and budget, and it deletes the old path.

Built: work bodies in `src/workBody.js`, old look gone; 688 draw calls and 0.75 M triangles at density 25,
frames faster than the old look.

## Q-31 · Own cars and sky, steps 1–4: the sky and the passenger cars · build
- state: done
- done: 2026-12-23
- who: strong
- backlog: F-67
- plan: docs/specs/F-67-own-cars-and-sky.md
- added: 2026-12-23

Slice 1: the old/new switch, the clouded sky and its reflections, four smooth car bodies with all light
signatures, and their place in the instanced traffic, the player's car and the cast viewer. Stop for the
user to try it.

Tier strong: new shaders and batches inside the draw-call budget, judged by eye.

Done: `?look=old` keeps the old look. A clouded sky shows by day, at dusk and in the rain, and car reflections
see ground and trees. Five smooth bodies (hatch, sedan, estate, SUV, caravan tow car) carry every light
signature, in near and far batches with one shared contact shadow. 864 draw calls at density 25 (old 1,155),
frames about +3%, no load stall. Waits for the user's try (P-14).

## Q-30 · Smooth pre-move drift: no snap before a lane change · build
- state: done
- done: 2026-12-14
- who: cheap
- backlog: F-53
- plan: docs/specs/F-53-audit.md
- added: 2026-12-11

The drift part of the audit's slice B (step 5's fix): drive the pre-move drift with a smooth
second-order follow (lateral speed ramping over ~1 s, capped near 0.15 m/s) instead of the 0.3 m/s
rate limit, so the nose never snaps; hold a wish's drift for a minimum time (no out-and-back under
~3 s); after a flash, skip the half-drift. Add the lateral probe to `simtest`: no one-frame
lateral-speed jump > 0.05 m/s outside moves, wish drop-outs < 10%. Only lateral position may
change; every other baseline must hold. Wander and attention states (R27, R28) stay for later.

Tier cheap: the cause and the fix are written in the audit, and the probe closes it.

Done: the drift follows its target at ≤ 0.15 m/s with a 1 s ramp (`driftSpeed`, `driftRampS`), a
wish's drift is held out `driftHoldS` 3 s, and a flash skips the half-drift; a new car starts at
its wander phase. `simtest` probes both (density 12: 0.020 m/s max jump, 0 quick drop-outs) and
every other baseline is unchanged.

## Q-26 · Roadside furniture fixes · build
- state: done
- done: 2026-12-10
- who: strong
- after: Q-21
- backlog: F-63
- added: 2026-11-29

The six placement bugs in F-63 (signs in the sound walls, gaps in the ramp decks, gantry pillars in
the median, bridge pillars in the guardrail, floating reflectors and the missing guardrail, the
double hectometre post). Find each in the scenery code, fix it, and check it in the browser at a
junction, day and night. The sim output must not change. Opposite-side signs are not in this
entry. After the splits builds, so the fixes land on the new route-frame roadside.

Tier strong: six separate faults across the scenery builders, each needing its cause found first.

Done: built under F-63 on 2026-12-10 (see its backlog text); this entry was left queued by mistake.

## Q-22 · Splits, steps 2–3: AI chooses a branch, oncoming on both · build
- state: done
- who: strong
- after: Q-21
- backlog: F-30
- plan: docs/specs/F-30-splits.md
- added: 2026-11-27
- done: 2026-12-10

Steps 2 and 3: the destination roll and early lane choice, the bot's route choice, `npm run splits`
with the pocket run, then oncoming traffic over the flyover with its lane drops.

Tier strong: changes the lane-change decision and the spawner in the core traffic step.

## Q-29 · The aansluiting you can drive: exit, roundabout, the other way · build
- state: done
- done: 2026-12-06
- who: strong
- backlog: F-65
- plan: docs/specs/F-65-aansluiting.md
- added: 2026-12-06

Step 1: the drivable junction (both roundabouts, both on-ramps, the crossing road, the other
carriageway), drawn and driven from the same marks; `?scenario=junction`; `npm run junction`.
Changes F-31's decided "you only rejoin in the direction you were going". AI on the ring is the
next slice.

## Q-27 · Rolling zip, slice 1: calm queues and the zip at the red cross · build
- state: done
- done: 2026-11-29
- who: strong
- backlog: F-22
- plan: docs/specs/F-22-rolling-zip.md
- added: 2026-11-29

Slice 1 only (steps 1.1–1.5): swap and zip lines in `npm run jams`, swap calming in every queue,
the rolling zip at the cross, the open lanes easing off only if still short. Target 50–60 veh/min
at d 14 and d 20, no standing jam at d 9; re-save the on-ramp suite. Stop for the user to drive it.

Tier strong: changes the lane-change decision and the zip in the core traffic step, tuned against several suites.

## Q-25 · Closure: a rolling zip that lets ~50 veh/min through · spec
- state: done
- who: pair
- after: Q-19
- backlog: F-22
- plan: docs/specs/F-22-rolling-zip.md
- added: 2026-11-28
- done: 2026-11-29

F-22's build left the 3 → 2 closure at ~42 veh/min (target 50–60; was 31) and jammed at density 9.
Zippers stop at the end of the closed lane and join lane 1 from a standstill while lane 1 is already
pulling away there, and lanes 1 and 2 swap ~260 cars in the queue. Talk through a rolling zip
(zippers matching lane-1 speed before the end, the open lanes slowing at the zip point, less lane
swapping in a queue), then spec it against `npm run jams closure`. F-61 (Q-18) takes the closure
numbers from this.

Tier pair: a design talk on how Dutch ritsen should look before any tuning.

## Q-21 · Splits, step 1: the wegsplitsing you can drive · build
- state: done
- who: strong
- after: Q-19
- backlog: F-30
- plan: docs/specs/F-30-splits.md
- added: 2026-11-27
- done: 2026-11-29

Step 1 only (1.1–1.8): the route frame (`src/route.js`), lane layout by s, the split drawn with its
flyover and tree belt, the player choosing a branch, the cut and the re-base, `?scenario=split`.
AI stays on the continuing lanes before the gore. Splits off must keep every baseline identical.
Stop for the user to drive it.

Tier strong: replaces the single road and the global lane count that 14 files read; every tool baseline must hold.

## Q-16 · Toekomstflitsen slice 1b: the guideway as drawn · build
- state: done
- who: strong
- after: Q-15
- backlog: F-48
- plan: docs/specs/F-48-toekomstflitsen.md
- added: 2026-11-26
- done: 2026-11-28

Slice 1b only (steps 1b.1–1b.8): bridges at 4.8 m, the profiled track, furniture, instanced
convoys, splits and joins. The sim output must not change.

Tier strong: new curved geometry with hard clearance rules, and it must stay within the draw-call budget.

## Q-19 · Jams calibrated: measuring tool, lorries, pull-away, spawner · build
- state: done
- done: 2026-11-28
- who: strong
- backlog: F-22
- plan: docs/specs/F-22-calibration.md
- added: 2026-11-27

All of the plan's steps 1–6: `npm run jams` first and its before numbers, then the fixes, then
re-saved baselines and the numbers written into F-61 for Q-18.

Tier strong: changes the core traffic step, the per-driver setup (rng draws) and the spawner; every seed moves.

## Q-20 · Driver rules: the audit · build
- state: done
- done: 2026-11-28
- who: strong
- backlog: F-53
- plan: docs/specs/F-53-driver-rules.md
- added: 2026-11-27

Section 6 steps 1–7: map R1–R30 to the code, measure with the existing tools and the human journals,
a verdict per rule, the persona table, the cause of the jerky pre-move drift, ranked candidate
slices, all into `docs/specs/F-53-audit.md`. No change to `src/`, `tools/` or the config.

Tier strong: reads the whole traffic step and judges it against rules; no code, but the judgement is the work.

Done: `docs/specs/F-53-audit.md`. A verdict for every rule with numbers from the tools, the human
journals and six throwaway probes. The jerk is the pre-move drift: it moves at a fixed 0.3 m/s that
starts and stops in one frame (and turns the nose with it), and 30% of wishes drift out and back with
no signal. Biggest visible gaps: gap-first following everywhere (R5), going back right in front of a
slower car (R12, 74%), closing cars not blocking a move (R17). Seven slices ranked, not queued: they
are yours to pick. Play: P-5.
