# Queue done

<!-- vibeview queue-done v1. Finished entries moved out of QUEUE.md, newest first. Format: see vibeview/FORMAT.md -->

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

## Q-14 · Rain slice 1: wet driving, spray and wipers · build
- state: done
- done: 2026-11-28
- who: strong
- backlog: F-24
- plan: docs/specs/F-24-rain.md
- added: 2026-11-26

All of the plan's steps 1–4 (sim, view, bot, `npm run rain`). Rain off must keep the sim identical
to `main`.

Tier strong: touches the core traffic step and the per-driver setup, where a stray rng draw changes every seed.

Done: all four steps. Rain is a menu toggle (`?rain=1` in dev); most drivers leave longer gaps,
drive a few km/h slower and pull away more gently, spread by persona; a lorry's spray blinds the
car behind, which lifts off to ~75 m or overtakes; overcast sky, spray, wipers, a darker road; the
bot sees the spray too. `npm run rain`: closure throughput 86% of dry, gaps +19%, cars 5 km/h
slower in the right and middle lanes. Changes from the plan (tuned wet numbers, spray check at
grace + 8 s) are in the plan's section 8. Rain off is identical to before. Play: P-4.

## Q-13 · Driver rules: write down what a sane driver does · spec
- state: done
- done: 2026-11-27
- plan: docs/specs/F-53-driver-rules.md
- who: pair
- backlog: F-53
- added: 2026-11-26

For later. Write the rules first (your driving, what you see, driving research, human limits), then
personas as deviations from them, then audit the current AI against them. No code in the first pass.

Tier pair: a spec that needs your own driving habits as input.

Done: talked through 2026-11-27 and written as rules R1–R30 (with sources, tags and a check each),
three regimes and an attention state, personas as deviations, and two new personas: the Cruiser
(your style; `jij` starts from it) and the middle-lane cruiser (a habit, more often a foreign
plate). The audit is queued as Q-20.

## Q-17 · Jams: calibrate the near traffic to real numbers · spec
- state: done
- done: 2026-11-27
- plan: docs/specs/F-22-calibration.md
- who: pair
- backlog: F-22
- added: 2026-11-26

Measure what the AI does now (discharge from a queue in veh/min, wave speed back, capacity per lane,
the density where flow breaks down) with `wave.js`, `closure.js` and `onrampsuite`, then tune towards
real numbers: a closure lets ~40 veh/min through instead of ~30, the on-ramp jam at density 16+ forms
and clears again instead of sitting, waves run back at 15–20 km/h. The measured numbers are the
settings the far layer (F-61, Q-18) runs on.

Tier pair: what a "real" jam looks like is your call before it is a number.

Done: measured 2026-11-27 (queue discharge ~1,060 veh/h/lane against ~1,750 real, closure 29 veh/min,
queue front 10 km/h, spawner capped at ~20 veh/km/lane). Decided: realistic targets, lorry pull-away
0.4–0.9, persona-dependent start anticipation, spawner fix in. Queued as Q-19.

## Q-15 · Draw calls: one mesh per vehicle · build
- state: done
- done: 2026-11-26
- who: strong
- backlog: F-54
- plan: docs/specs/F-54-draw-calls.md
- added: 2026-11-26

Instanced vehicles, mirrors skip far cars, a draw-call budget in `npm run perf`. Before the
guideway build; the sim output must not change.

Tier strong: rewrites how every vehicle is drawn and lit, with many look details to keep.

Done: every vehicle is a pose plus a slot in two or three `InstancedMesh` batches (one per body
shape, one per lamp signature), with the paint as `instanceColor` and the brake and indicator lamps
as a per-instance `aGlow` attribute; each batch has a mirror set with only the cars within 260 m
behind, so the mirrors no longer draw the whole motorway. `npm run perf` splits main and mirror
draw calls and fails at density 25 over 1,500 a frame. Density 25: 38–43 fps and 3,710 calls before,
88.6 fps and 1,139 calls after (density 10: 62 → 83–87). The sim output is unchanged, and the
cast viewer and the player's car keep the per-mesh path. The density-10 target of 90 fps was not
met; recorded in the plan.

## Q-12 · Toekomstflitsen cross-section: the 2 m guideway · spec
- state: done
- done: 2026-11-26
- who: pair
- after: Q-11
- backlog: F-48
- plan: docs/specs/F-48-toekomstflitsen.md
- added: 2026-11-25

Picked up later, with Opus. The drawings' real cross-section: the 4.20 m is the junction
clearance we already have (our on/off ramps), the deck sits 2 m above the road and the pods ride
under it — and the pods are ordinary cars with an electric rail down the lane centre, not bespoke
cabins. So no stopping at junctions, no 7.8 m deck and no edge-track cabins. Open questions and the
interim build are listed at the end of slice 1 in the plan. Nothing is built for this yet.

Tier pair: still a spec. After Q-11: the slice-1 drive under the deck decides the cross-section.

Done: the cross-section was talked through with the user and written as slice 1b in the plan:
bridges at 4.8 m in both worlds, a track with 2.6 m van clearance that dips at bridges and rises
gently between them, convoys of 1–5 cars at 150, splits at some junctions, portal gantries and no
left-lane matrix face. Queued as Q-16, after the draw-call fix (Q-15).

## Q-11 · Toekomstflitsen slice 1: toggle, spine and palette · build
- state: done
- done: 2026-11-26
- who: cheap
- backlog: F-48
- plan: docs/specs/F-48-toekomstflitsen.md
- added: 2026-11-25

Slice 1 only (section 7): F9 live toggle with the flits, the median spine with decks over the left
lane and cabin platoons, the brochure palette. Sim output must match `main` exactly; stop for the
user to drive under the deck. Slices 2 to 4 still wait for M2/M3.

Built 2026-11-25, waiting for the drive: the toggle, the spine and the palette are in, the checks
(sim output identical) and the review are done. Left `in progress` until you have driven under the
deck: does it feel like a place, or a tunnel?

Tier cheap: the plan is precise and the sim-identical check covers it.

Driven 2026-11-26: the concept was missed (deck over the matrix signs, ANWB boards clipping
through it, end blocks at junctions, pods riding like a train), and busy traffic runs at ~30 fps.
The first became slice 1b (Q-12 → Q-16), the second F-54 (Q-15).

## Q-7 · Rain · spec
- state: done
- plan: docs/specs/F-24-rain.md
- done: 2026-11-26
- who: pair
- backlog: F-24
- added: 2026-11-23

Biggest open M2 item. Focus on AI keeping bigger gaps and spray behind trucks; wet-road
reflections can be a second slice.

Tier pair: still a spec.

Done: plan `docs/specs/F-24-rain.md`. Toggle, matrix signs traffic-only, spray blinds AI and player
(camera only) and the AI backs off, wipers and wet sky; "bij nat wegdek" signs left for bends. Queued as Q-14.

## Q-5 · Proefrit slice 3: frames and clips · spec
- state: done
- backlog: F-37
- plan: docs/specs/F-37-slice-3.md
- done: 2026-11-25
- added: 2026-11-23

Two frames plus a one-line reproduce command per worst moment, occlusion, the `dwars` profile.
Slice 4 (`compare.js`, `jij`) waits for at least 3 of your journals.

Done: the entry was a `spec` task, so the slice-3 plan was written first (`docs/specs/F-37-slice-3.md`;
the master `docs/F-37-proefrit.md` had one line for the slice) and then built. `npm run playtest --
… frames` shoots a bonnet view and the lane map at the three worst and three best moments of a run,
each with the one-line command that reproduces it, and every still is hash-checked against a fresh
headless run of that moment (`same world`). Trucks occlude in the percept, `driver=dwars` is the
awkward-player probe, and the drive loop now lives in `session.js` so the runner and the browser
replay take the same steps.

## Q-6 · Proefrit: fix the stage-test probes · build
- state: done
- backlog: F-37
- plan: docs/F-37-proefrit.md
- done: 2026-11-25
- added: 2026-11-23

The "Open: what the stage test cannot see yet" list: closure obstacles as journal rows,
`pointless-lane`'s hard-coded 120 m as `cfg.pointlessM`, brake-light on/off events. Before Q-5 so
frames aren't shot of mislabelled closure moments.

Done: closure obstacles are journal rows (negative id, `obstacle`, near end, 800 m ahead, never a
subject, never dropped by the vehicle cap); `pointless-lane`'s leader window is
`cfg.pointlessLookM`, and a closure explains a move at any distance; brake lights are
`brake-on`/`brake-off` events with the sample column latched from them (journal v2). The stage
probes show the closed lane in the journal, C quiet on both detectors, and a 0.09 s tap in the
events that the column alone missed. `npm run moments` 5/5 + 3 probes.

## Q-10 · Toekomstflitsen: the promised now · spec
- state: done
- backlog: F-48
- plan: docs/specs/F-48-toekomstflitsen.md
- done: 2026-11-25
- added: 2026-11-24

Done: the spec from 2026-11-24 stands; decided to build slice 1 early as a cheap test of the
covered left lane, the rest after M3. Queued as Q-11.

## Q-3 · Drive a junction and bring a journal · test
- state: done
- backlog: F-20
- done: 2026-11-25
- added: 2026-11-23

Free play with `rampsFreePlay` on, F8 at merges that look right or wrong. The journal starts a new
session; it guides, it doesn't gate. Done: driven 2026-11-25, "not much to add — it just looks fine";
no marks, so no journal rows to read. Nothing queued from it.

## Q-9 · Exits slice 1: cars move right early and leave · build
- state: done
- backlog: F-21
- plan: docs/specs/F-21-exits.md
- done: 2026-11-24
- added: 2026-11-24

Step 1 is the smallest version to drive (`?scenario=exit`); step 2 adds `npm run exits` /
`exitsuite` with a no-exit control per run. On-ramp matrix must stay exact. Done: cars leave at
12% (lorries 8%), work right from 700–1800 m out by `mergeEarly`, indicate at the bakens, cross at
motorway speed, brake on the exit lane and wait at the give-way at the top; a car in the wrong lane
misses rather than dives. The exit wish had to become a wish of its own (not a MOBIL bribe) and its
indicator must not be withdrawn — that pair took missed exits from 17% to 2.2%. `npm run exits` /
`exitsuite` (16 runs + control, 266 s): all twelve section 3 lines pass, 0 collisions, 0 emergency
stops. The on-ramp matrix is identical line for line to `b62eefe` (the saved baseline is stale from
slice 4 P1).

## Q-4 · Exits: cars move right early and leave · spec
- state: done
- plan: docs/specs/F-21-exits.md
- done: 2026-11-24
- backlog: F-21
- added: 2026-11-23

Reuse slice 2's exit lane, gore and signs, which are already rendered. AI only; the player taking
an exit is F-31. Done: plan `docs/specs/F-21-exits.md` (planner's proposals; nothing was talked through).

## Q-8 · On-ramps slice 4: the run-out and merging like a Dutchman · build
- state: done
- backlog: F-20
- plan: docs/specs/F-20-slice-4-runout.md
- done: 2026-11-24
- added: 2026-11-24

A merger with no gap rolls on along the hard shoulder (150 m run-out) instead of standing at the
strip end, takes a ~2-car-length gap and lets the follower brake; the invisible wall that trapped
your car goes. Matrix widened to 4 seeds first. Done: `npm run onrampsuite` is 24 runs (~4 min) with
stops split by place, run-out merges and braking under −4, against a fresh baseline (the old one was
stale, from slice 3 P1). 24 runs: stops per merge median 0.00 at density 8 (0.24) and 0.00 at 12
(1.98); hard-end stops 7 in 757; 0.4% of merges braked the new follower under −4; 0 collisions, 5
emergency stops against 6; lane 0 near the ramp 80 km/h at 8 and 72 at 12 (67 and 45). Both slice-3
targets met; density 16 is still a jam (F-22).

## Q-2 · On-ramps slice 3 · build
- state: done
- backlog: F-20
- plan: docs/specs/F-20-slice-3-making-room.md
- done: 2026-11-24
- added: 2026-11-23

Compare 12 `npm run onramp` runs with slice 2's numbers (stops per merge, lane-0 speed loss near
the ramp); 0 collisions. Done: the matrix runs as `npm run onrampsuite` (109 s, baseline saved in
`tools/onramp-baseline.json`). Density 12 stops per merge 0.74 against 4.53, lane-0 near 46 against
41, 0 collisions. The 0.1 target at density 8 is not met (0.28) and lane 0 making room was built
and dropped on the numbers — both recorded in the plan.

## Q-1 · On-ramps slice 3: gap acceptance and making room · spec
- state: done
- plan: docs/specs/F-20-slice-3-making-room.md
- done: 2026-11-24
- backlog: F-20
- added: 2026-11-23

Start from the slice 2 finding: merges stall because the merge is a gap-acceptance problem (F-22),
and lane 0 makes no room yet. Slice 2 ended at a median of 0.56 stops per merge against a target
of 1 in 10 at density <= 12; a longer ramp road made it worse. Leave out `rampRoadM` tuning and exits.
Inputs gathered 2026-11-23 (baseline, probes, tool traps, code paths, the one rejected approach):
`docs/specs/F-20-slice-3-inputs.md`.
