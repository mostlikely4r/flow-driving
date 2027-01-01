# Flow Driving backlog

<!-- vibeview backlog v1. Format: see vibeview/FORMAT.md. Vision and pillars: docs/vision.md -->

Every feature by ID. Read [docs/vision.md](docs/vision.md) first: the vision, the four pillars
(Authentic, Readable traffic, Calm, Present), how items are scored and the milestones. Findings from the
headless harnesses are in [docs/harness-findings.md](docs/harness-findings.md). How real roads look, per kind of road, is in
[docs/look-reference.md](docs/look-reference.md).

## F-01 · Headlight toggle works at night
- status: built
- priority: P0
- value: 3
- effort: S
- risk: Low
- pillar: Authentic
- milestone: M1

Lights are currently forced on. Done.

## F-02 · Fix bloom on nearby headlights
- status: built
- priority: P0
- value: 4
- effort: S
- risk: Low
- pillar: Authentic
- milestone: M1

Cap the glow from close cars and use proper dipped-beam aim. Done, needs playtest.

## F-03 · Horn
- status: built
- priority: P1
- value: 2
- effort: S
- risk: Low
- pillar: Authentic
- milestone: M1

Horn (H). AI reacts mildly: a startled tap of the brakes, or abandoning a lane change into you.

Done, on Space (H is help): two-tone horn; a car changing lanes into you abandons it, the car ahead
taps its brakes and (in a left lane) moves over, a car alongside flinches and holds its lane.

## F-04 · Scenario harness
- status: built
- priority: P0
- value: 5
- effort: M
- risk: Low
- pillar: Readable
- milestone: M1

**Scenario harness**: set up a seeded, repeatable situation such as "2 lanes, truck ahead, speeder
behind" from a menu or URL. Done: `?scenario=` + `npm run scenario`.

## F-05 · AI intent debug overlay
- status: built
- priority: P0
- value: 4
- effort: S
- risk: Low
- pillar: Readable
- milestone: M1

Shows each car's desired lane, its target gap and why it won't merge. Done (O key, dev mode).

## F-06 · AI anticipation
- status: built
- priority: P0
- value: 5
- effort: M
- risk: Med
- pillar: Readable
- milestone: M1

Plans an overtake *before* closing in on a slower vehicle, instead of braking first and then
swerving. Done: per-driver `antic` skill (archetypes will set it), menu knob.

## F-07 · AI telegraphing
- status: built
- priority: P1
- value: 5
- effort: M
- risk: Med
- pillar: Readable
- milestone: M1

Drifts toward the lane line, signals for 2–3 s and makes small speed adjustments before changing
lanes. Done: intent phase (drift, closing up, mirror-check delay), gap seeking while signalling;
style per archetype; `telegraph` knob.

## F-08 · Speeders read the road ahead
- status: built
- priority: P1
- value: 4
- effort: M
- risk: Med
- pillar: Readable
- milestone: M1

Speeders lift off early when a car in front signals left, rather than braking late. Mostly covered
by F-06 + F-07: anticipating drivers now also react to a car edging toward their lane. Revisit
after playtest.

## F-09 · Overtake follow-through
- status: built
- priority: P1
- value: 4
- effort: S
- risk: Low
- pillar: Authentic
- milestone: M1

Cars return right promptly after passing, and drivers queued behind react to it. Done: remembers
who it overtakes, heads back right once clear. F-35 found and fixed a bug that wiped that memory on
the first step of the move.

## F-10 · Car models spike
- status: parked
- priority: P3
- value: 3
- effort: M
- risk: Med
- pillar: Quality
- milestone: M1

Compare improved procedural cars with imported CC0 glTF models on one test car. Deferred: generic
but convincing is fine.

Overtaken by F-67 (2026-12-23): our own models, made better.

## F-11 · Car models rollout
- status: parked
- priority: P3
- value: 3
- effort: L
- risk: Med
- pillar: Quality
- milestone: M1

About 8 distinct vehicles, each with its own light layout (based on the F-10 outcome). Deferred.

Overtaken by F-67 (2026-12-23): our own models, made better.

## F-12 · Radio
- status: built
- priority: P1
- value: 3
- effort: S
- risk: Low
- pillar: Authentic
- milestone: M1

A play-your-own-music folder, plus optional live Dutch radio streams. Done: Y tunes off / my music /
NPO Radio 1, 2, 3FM, Klassiek, 5. Folder picked in the menu each session (files stay local); streams
can be turned off in the menu. Later: remember the folder, car-speaker EQ.

(F-39 replaced the NPO stations with a stream URL you paste.)

## F-13 · Shoulder check / look-around
- status: built
- priority: P1
- value: 3
- effort: S
- risk: Low
- pillar: Authentic
- milestone: M1

Hold a key to glance over the shoulder at the blind spot. Done: Z / X tap = quick glance (~135° /
125°, head moves toward the window), hold = keep looking.

## F-14 · Driver archetypes
- status: built
- priority: P1
- value: 5
- effort: M
- risk: Med
- pillar: Readable
- milestone: M1

**Driver archetypes**: a persona decides both the look and the behaviour (speed, headway,
politeness, lane habits). Tendencies, not guarantees, roughly 70/30.

Done: Leasebak, Patser, Pensioner, Grijze sok, Family, White van, EV smoothie. Vans can be
archetypes too. `?scenario=cast` shows them all.

### Draft archetypes

| Archetype | Looks like | Drives like |
|---|---|---|
| Leasebak (lease car) | Dark grey or black German-style estate or sedan, LED light strips | 120–135 in the left lane, slightly short headway, flashes you |
| Patser | Cheap black hatch, lowered, tinted windows, big wheels | Erratic: short gaps, late cut-ins, overtakes on the right when frustrated |
| Pensioner | Small silver hatch or a caravan, yellowish halogen lights | Under the limit, stays right, signals early and long, very polite |
| Grijze sok | Grey or silver hatch or sedan, L-shaped tails | Eco driver: 90–96 until it finds a truck, then tucks in behind it (~1.1 s) and stays; gentle, coasts early |
| Family | Mid-blue or red SUV or estate | Steady at the limit, normal gaps, cooperative |
| White van (bestelbus) | White van, roof rack | Faster than you'd expect, pushes in the middle lane |
| EV smoothie | White or blue clean sedan, thin light bar | Exactly at the limit, perfectly smooth, often hogs the middle lane |
| Truck | Truck, rigid truck | Unchanged: 80–85 km/h, elephant races |

## F-15 · Archetype visual tells
- status: built
- priority: P1
- value: 4
- effort: M
- risk: Med
- pillar: Readable
- milestone: M1

Archetype visual tells within the box style: colour palette, stance, tinted windows, wheels, light
signature (LED strip or yellow halogen), readable in the mirror and at night.

Slice 1 done: palette, lowered + big rims, tint, and a lamp shape per archetype: leasebak LED strip
+ full-width rear bar, patser angel-eye rings + smoked tails, pensioner round warm lamps, grijze sok
twin projectors + L-shaped tails, family tall upright tails, EV one thin light line front and back,
white van roof rack + ladder + company stripe.

## F-16 · Fix the side stripes that read as glitching wheels
- status: built
- priority: P1
- value: 2
- effort: S
- risk: Low
- pillar: Quality
- milestone: M1

Done: real wheel arches cut into the body.

## F-17 · AR speed overlay
- status: built
- priority: P0
- value: 5
- effort: S
- risk: Low
- pillar: Readable
- milestone: M1

Speed of other cars (relative or absolute) over the windscreen and in the mirrors, warm colours
when closing in, decluttered. A small quality-of-life option, off by default. Done, playtested;
labels made smaller.

## F-18 · Cut-in overreaction
- status: built
- priority: P0
- value: 5
- effort: S
- risk: Low
- pillar: Authentic
- milestone: M1

IDM brakes up to −9 m/s² when a slightly slower car merges in ~20 m ahead. Real drivers drop back
gently. Fix: blend IDM with Treiber's constant-acceleration heuristic (the ACC model). Done:
`coolness` 0.99 in config.js.

## F-19 · Dev overlay v2
- status: parked
- priority: P2
- value: 3
- effort: M
- risk: Low
- pillar: Readable
- milestone: M1

Everything the expanded overlay shows now, plus predicted paths, target gaps and lane-change intent
drawn in the world. Later; separate from the AR overlay.

## F-20 · On-ramps (AI only)
- status: built
- priority: P1
- value: 5
- effort: L
- risk: High
- pillar: Readable
- milestone: M2
- plan: docs/specs/F-20-slice-4-runout.md

Merge lane, acceleration strip, AI zipper-merge and making room.

Slice 1 done (sim-only spike): [docs/specs/F-20-slice-1-onramps.md](docs/specs/F-20-slice-1-onramps.md).
The acceleration strip is lane −1 on the hard shoulder (`addRamp`/`stripLogic`); cars appear at ~80
km/h, indicate left, merge when the gap is safe and the speed matches, zip in near the end, and stop
at the end if nothing comes free. A merger gives way (invoegen) and lane 0 makes no room yet.
`?scenario=onramp` / `onramp-busy`, `npm run onramp`. 12 runs at 6/min, 10 min: 0 collisions, merge
position p50 142–287 m of 350, merge speed p50 7–70 km/h, follower braking under −2 in 6–31% of
merges, lane 0 200 m before the strip end 17–44 km/h below a kilometre upstream (39–46 against
71–88), throughput 32–63 veh/min. Finding: the inherited merge code stalls 8–85 stop episodes per
run (up to four minutes) because a car needs ~200 m to reach lane-0 speed and a stalled merger needs
a 100–180 m gap; a longer strip or a wider last-gap window fixes most of it (`rampStripM` 700: 1
stop, merge p50 83 km/h). The per-persona `mergeKmh` does not produce the intended order — persona
gap parameters dominate.

Slice 2 (junctions with exit signs, ramp roads, ramps in free play) specced:
[docs/specs/F-20-slice-2-visible-onramps.md](docs/specs/F-20-slice-2-visible-onramps.md); slice 3
(making room, jams) after.

Slice 2 built: junctions ([docs/specs/F-20-slice-2-visible-onramps.md](docs/specs/F-20-slice-2-visible-onramps.md)),
placed seedless every 3-6 km (`junctionEveryKm`, block 0 at 2500) and nudged clear of gantries. Each
has exit signs at 1200/600 m, 3-2-1 afritbakens, an exit lane and gore, a bridge with a crossing
road, and an on-ramp road (400 m) down to the strip; mirrored on the other carriageway, lit, with
the estate of the nearest 5 km block beside it (30% trucks on that ramp). Ramp road and strip are
both lane -1, cars appear at the ramp top at ~50 km/h and may not merge before the strip;
`rampsFreePlay` adds one ramp per junction in free play, a spawn hold keeps cars from popping in
next to you. `?scenario=onramp` / `onramp-busy` now start at junction 0. 12 runs at road 400: 0
collisions, 1 emergency stop, **stops per merge 0.17-18.9 (median 0.56) against slice 1's
0.19-2.36 (median 0.69)** - the target (1 in 10 at density <= 12) is still missed, and the ramp
road makes the stalls worse rather than better: it adds distance *before* the merge point, where a
free car already arrives at lane-0 speed, while the jam at the strip end now queues on the ramp
road too, so more cars stop and fewer merge. Speed at the end of the ramp road p50 60-86 km/h, lane
0 near the ramp still 21-47 km/h below a kilometre upstream. `rampRoadM` 300 gave 3.4 stops per
merge against 3.2 at 400 (both against 0.7 at 0). The merge is a gap-acceptance problem (F-22):
slice 3 starts there.

Slice 3 built: [docs/specs/F-20-slice-3-making-room.md](docs/specs/F-20-slice-3-making-room.md).
The on-ramp tool now tells the truth (throughput line inside the sim for any strip length, ramp flow
through `rampPerMin`, a gate reading and a courtesy reading), and `npm run onrampsuite` runs the
12-run matrix against `tools/onramp-baseline.json` (`--save` writes it); with `--save` on the
unchanged sim it reproduces the slice-2 table number for number. The **speed-match gate widens from
the middle of the strip** to `mergeLastM` (`mergeRelaxKmh` 30) and a merger faster than lane 0 eases
toward its speed with a virtual leader (`mergeLiftMinKmh` 50) instead of overtaking it on the strip.
12 runs: stops per merge at density 8 **median 0.28 against the 0.1 target — not met**, density 12
**0.74 against 4.53** and better on 3 of 4 runs, lane-0 near 66 km/h at 8 (was 65) and 46 at 12 (41),
0 collisions, 3 emergency stops against 2 (both at density 16). Over 8 seeds per density the medians
are 0.22 at 8 and 1.45 at 12 (slice 2: 0.29 and 3.19), so the 0.1 target needs more than a 350 m
strip can give. Lane 0 making room was built both ways round and dropped on the numbers: lane 0
lifting off for a signaller collapses to 7-31 km/h (the slice-1 deadlock class), and the mirror image
(the merger easing back to drop in behind) is a wash at density 8 and worse at 12 (3.40 against 1.45)
because it takes the run-up away from the cars behind on the strip. The 2-seed matrix is too noisy to
judge a rule by (2L D12 S9 is 15 stops per merge in every variant, 2L D12 S7 swings 0.73 to 11.85 on
a 6 s change); widening it to 4 seeds comes first next time. Exits are F-21, jams F-22.

Slice 4 specced: [docs/specs/F-20-slice-4-runout.md](docs/specs/F-20-slice-4-runout.md). From two
drives on 2026-11-24: mergers stood at the strip end and an invisible wall on the hard shoulder
trapped the player. A merger with no gap rolls on along a 150 m run-out on the hard shoulder, takes
a ~2-car-length gap from the middle of the strip on and lets the follower brake; the player's wall
goes; the matrix goes to 4 seeds first.

Slice 4 built: [docs/specs/F-20-slice-4-runout.md](docs/specs/F-20-slice-4-runout.md). The matrix is
24 runs now (4 seeds), with stops split by place (strip, run-out, hard end), merges in the run-out
and follower braking under −4, and it checks the plan's section 3 lines against a fresh baseline
(the one in the tree was stale: saved in slice 3 P1, before P2's relax gate, so 2L D8 S7 read 14
stops against its 12). **The strip now ends in a run-out:** past `s1` a merger with no gap keeps
rolling for `rampRunoutM` 150 m along the vluchtstrook, indicating left, at `runoutUnderKmh` 5 under
the lane-0 car alongside (floored at 15 km/h, a virtual leader), and it never undertakes lane 0
there. From the middle of the strip on it merges like a Dutchman: `mergeFollowM` 9 m (two car
lengths) in front of a follower that need brake no harder than `mergeFollowB` 3 m/s² by IDM; the
first half of the strip and ordinary lane changes are untouched. The AI's stop marker moved out to
`r.sEnd` (invisible, AI only) and **the player's strip-end wall is gone** — past a strip the hard
shoulder is just the hard shoulder, and a run-out car follows you there. 24 runs: **stops per merge
median 0.00 at density 8 (0.24) and 0.00 at 12 (1.98)**; hard-end stops 7 in 757 merges (0.009,
target 1 in 20); merges braking the new follower under −4 m/s² 3 of 749 (0.4%, target 3%), under −2
4.5% (16.4% — it fell rather than rose, because mergers now take gaps at speed instead of stopping
and diving); 0 collisions, 5 emergency stops against 6; lane 0 200 m before the strip end 80 km/h at
density 8 and 72 at 12 (67 and 45). Both slice-3 targets met with room; density 16 is still a jam
(F-22).

Driven 2026-11-25 (Q-3): free play with `rampsFreePlay` on, "not much to add — it just looks fine",
no F8 marks. Nothing queued from it; slice 5 is jams (F-22).

Closed 2026-11-26 (grooming): the on-ramps do what they set out to; the jam at density 16 is F-22's.

## F-21 · Exits (AI only)
- status: built
- priority: P1
- value: 4
- effort: M
- risk: Med
- pillar: Authentic
- milestone: M2
- plan: docs/specs/F-21-exits.md

Cars move right early and leave the motorway.

Slice 1 specced: [docs/specs/F-21-exits.md](docs/specs/F-21-exits.md). About 12% of cars passing a
junction leave there (proposal); they drift right from 700–1800 m out by `mergeEarly`, stop
overtaking, indicate at the bakens, cross onto the exit lane at speed, brake on it, climb the exit
road and wait at the give-way at the top. A car in the wrong lane misses the exit, never dives.
`?scenario=exit` first, then `npm run exitsuite` with a no-exit control.

Slice 1 built: [docs/specs/F-21-exits.md](docs/specs/F-21-exits.md). Cars leave at `exitShare` 12%
(lorries 8%, 30% where the junction has an estate), rolled once 2500–1000 m before the exit lane;
from `exitGoM + exitGoSpreadM × mergeEarly` out (700 m for a patser, 1.8 km for a careful driver)
they work right lane by lane and stop overtaking, and — measured — that has to be a wish of their
own, not a MOBIL bribe: in a fast left lane the margin for moving right is −5 to −10, and a
leaving driver's indicator must not be withdrawn either (that pair of fixes is what took missed
exits from 17% to 2.2%). In lane 0 they indicate at the first baken (`exitSignalM` 300) and cross
40 m into the exit lane at motorway speed; on it they slow to `exitGoreKmh` 70 by the gore and
40 km/h near the top, never harder than −2.5 m/s², then stop at the give-way, wait `exitWaitS` and
are gone. A car still in the wrong lane 30 m before the gore gives up and drives on. Free play adds
one exit per junction; `?scenario=exit`; `npm run exits` / `npm run exitsuite` (16 runs + a control
each, 266 s). Suite: **missed 2.2% at density 8 and 3.8% at 12**, in lane 0 for good median 1180 m
and p10 429 m, shortest indicator 1.0 s, speed across level with lane 0 there, lane 0 through the
exit within 0.4 km/h of the control, follower braking under −4 on 0.0% of exits, 0 collisions, 0
emergency stops, nobody standing on the exit lane. All twelve section 3 lines pass. The on-ramp
matrix is unchanged line for line (it is compared against a clean worktree of `b62eefe`: the saved
baseline is stale, from slice 4 P1).

## F-22 · Bottlenecks and jams
- status: building
- priority: P1
- value: 5
- effort: M
- risk: Med
- pillar: Readable
- milestone: M2
- plan: docs/specs/F-22-rolling-zip.md

Density waves and lane drops that create a jam which forms and dissolves.

Groundwork: `?scenario=wave` + `node tools/wave.js`. Finding: a hard brake does travel back as a
wave, but it DAMPS (4.5 m/s² right behind, <1 m/s² 600 m back) because drivers react instantly and
smoothly.

Step 1 done: per-driver reaction delay (0.3-1.4 s by archetype, `reactionTime` knob + menu) with a
crash reflex, and brake-light reading two cars ahead as the stabiliser. A mild brake (to 65) now
grows further back (cars 400 m+ drop to ~48); at reactionTime 1.4 it becomes stop-and-go (braking
~4 m/s², max 5), 0 collisions. 1.6 is unsafe (emergency stops).

Step 2 done via F-23: a lane closure is a bottleneck and a jam now forms by itself behind it (3->2
lanes at 9/km/lane: ~30 veh/min get through against ~50 on a plain 2-lane road, so it is harsher
than reality, where a merge costs 10-30%). 0 collisions over 8 closure setups. Causes of the low
throughput: stragglers zip in from standstill, trucks pull away at 0.45 m/s², queue discharge gaps.

Still open (groomed 2026-11-26, on-ramps are built in F-20): a jam at on-ramps from density 16 up
that should form and clear again rather than sit, and the closure jam being harsher than real
(~30 veh/min through against the ~40 a 10-30% merge loss would give). Queued as a spec (Q-17),
narrowed 2026-11-27 to calibrating the near traffic; jams born beyond the window are F-61. Specced 2026-11-27: queues empty at ~60% of the real rate
(lorries at 0.45 m/s², full reaction delay on pulling away, a spawner capped at ~20 veh/km/lane);
the plan brings them to real numbers with a `npm run jams` tool (Q-19).

Calibration built 2026-11-28 (Q-19): `npm run jams` measures the near traffic against real numbers.
Lorries pull away at 0.4–0.9 m/s² (most loaded); a driver in a queue starts on seeing the leader
move off and judges the gap it will leave 1 s on (`startRead`, `startLookS`, by `antic`); the edge
spawner fills each lane's biggest gap at the local speed and counts only cars inside its zone; a
zipper at the end of a closed lane keeps signalling and the car right behind it lets one in. Plain
road capacity 1,626 → 2,166 veh/h/lane, queue start wave 10.7 → 17 km/h back, discharge 1,080 →
1,660 veh/h/lane, an on-ramp jam at density 16 clears in 3 of 4 runs (was 1), closure 3 → 2 31 →
42 veh/min with its collision gone. A single brake tap at `reactionTime` 1.4 no longer becomes stop-and-go (queues
pull away on what they see). Still open: the closure at ~50 veh/min, a rolling zip (Q-25).

Rolling zip specced 2026-11-29 (`docs/specs/F-22-rolling-zip.md`, calibration plan: `docs/specs/F-22-calibration.md`): swap calming in every queue (lanes 1 and 2 swap ~42 cars a minute at the closure today), zippers rolling alongside lane 1 into a gap opened early, the red-cross closure zipping at the cross; slice 2 a roadworks closure with yellow Ritsen boards where everyone zips at the end. Q-27, Q-28.

Rolling zip slice 1 built 2026-11-29 (Q-27): drivers in a crawl need a clearly faster lane to change
(`queueSwapKmh`, `queueSwapGain`), and nobody swaps alongside or just past a closed block; at a red
cross most zippers aim for the cross (patsers for the block) and, in a queue, pace the lane-1 car
ahead through the last `zipZoneM` while lane 1 lets them in one by one. Queue speed before the
closure 22 → 35 km/h at d 9, swaps alongside the block 124 → 0, 0 emergency stops. Flow stays at
~42 veh/min with lorries (every lorry ends up in lane 1, ~41 m of lane each to a car's 25 m); cars
only ~47–49. Target revised with the user to 40–50 mixed. Open: a third of zips still start under
5 km/h. Slice 2 (roadworks) is Q-28.

## F-23 · Dynamic matrix signs
- status: built
- priority: P2
- value: 4
- effort: M
- risk: Low
- pillar: Authentic
- milestone: M2

70/50 limits ahead of jams, flashing lights, red X lane closures.

Done (`src/msi.js`): gantries every 500 m; queue warning (traffic past a gantry < 35 km/h ->
flashing 50 there and one back, 70 before that, clears after 25 s); lane closures (arrow, red
crosses, 70 over open lanes, 90 one gantry earlier, end sign); drivers obey with per-archetype
margin; arrow-board truck + cones; HUD limit follows; red cross counted in trip stats; shown on the
lane map; random closures in free play (`closuresPer10km`, menu); `?scenario=closure`;
`node tools/closure.js`.

## F-24 · Rain
- status: building
- priority: P1
- value: 4
- effort: L
- risk: Med
- pillar: Authentic
- milestone: M2
- plan: docs/specs/F-24-wet-road.md

Wet road reflections, spray behind trucks, wipers, and AI that keeps bigger gaps.

Slice 1 specced 2026-11-26 ([docs/specs/F-24-rain.md](docs/specs/F-24-rain.md)): a Rain toggle;
the AI leaves longer gaps, drives a few km/h slower and brakes softer, spread by persona and some
not at all; spray behind lorries blinds the AI (it backs off or overtakes within 1–2 s) and your
view through the camera; wipers and a wet sky. Matrix signs stay traffic-driven. Reflections are
slice 2.

Slice 1 built 2026-11-28 ([docs/specs/F-24-rain.md](docs/specs/F-24-rain.md), Q-14): the Rain row
in the menu, wet habits from each driver's seed (headway +45%, cruise −6 km/h and a gentler
pull-away at full adaptation; patsers hardly, pensioners and families fully), lorry spray that
blinds the car behind for its 1–2 s grace before it lifts off to 75 m or overtakes, `src/spray.js`
and the fog closing in when your eye is in it, wipers, an overcast sky and a darker road, the bot
blinded too, and `npm run rain` (closure 86% of dry). Slice 2: reflections, sound.

Slice 2 specced 2026-12-24 in [docs/specs/F-69-sound-and-wet-road.md](docs/specs/F-69-sound-and-wet-road.md): soft streaks under every
lamp in the rain, no true mirror (step 5, Q-45); the rain's sound is in the same plan (Q-44).

Slice 2 built 2026-12-28 (Q-45): `src/streaks.js`, a long broken streak in the wet asphalt under every lamp, street lamp and lit
matrix face, cut off by lines, cars and grass, in one draw call; the wheel tracks shine. Left: the rain's sound (Q-44).

Later: "bij nat wegdek" signs (a 90 with that sub-sign, seen on Dutch roads) belong on sharper
bends, which the road doesn't have yet (curves, M3); some drivers would slow for them, some not.

From the user's drive photos of 2026-12-30 ([docs/look-reference.md](docs/look-reference.md)), two more slices, in this order. Slice 3 specced
2026-12-30 in [docs/specs/F-24-wet-road.md](docs/specs/F-24-wet-road.md) (Q-67, Q-68, Q-69); slice 4 not yet:

- **Slice 3, the wet road:** a low, thin puff behind every car's wheels, not only lorries (it stays see-through: lorries remain the ones
  that blind you); tyre tracks that cars leave in the water film and that fade; the dark shape of each car blurred in the road under it, as a cheap
  copy and not a true mirror; more shine on N-roads and in town than on the motorway.
- **Slice 4, the weather from inside:** the wiped arc with its ridge of water at the pillar, drops that bend the view and break up
  headlights, the vents reflected in the windscreen, wet side windows and mirrors. It must never hide the traffic you need to read.

## F-25 · Spitsstrook (rush-hour lane)
- status: idea
- priority: P2
- value: 3
- effort: M
- risk: Low
- pillar: Authentic
- milestone: M2

A hard shoulder that opens at rush hour under the matrix signs.

Seen on the user's drive of 2026-12-30: traffic to the right of the solid line, which stays, under the gantry, and no shoulder left beyond it
([docs/look-reference.md](docs/look-reference.md)). Comes after F-24 slices 3 and 4.

## F-26 · Roadworks
- status: idea
- priority: P3
- value: 3
- effort: S
- risk: Low
- pillar: Authentic
- milestone: M2

Yellow lines, narrowed lanes and a 90 km/h limit.

Works at an on-ramp (from I-1, 2026-11-29): today free-play closures are placed at random
(`updateClosures` in `src/session.js`) and ignore junctions, so a closed right lane can start on or
just past a merge strip and the ramp traffic merges straight into it and sticks. When works cover
the merge, the on-ramp is closed: barriers and an "afgesloten" board at the top, no ramp spawns
while the closure stands.

## F-28 · Night mood
- status: built
- priority: P1
- value: 4
- effort: S
- risk: Low
- pillar: Authentic
- milestone: M1

Dark sky, cars read as their lights, unlit motorway with occasional sodium-lit stretches whose light
sweeps over the car lamp by lamp, white lines that light up in your own beam (retroreflective).
Done, needs playtest.

## F-30 · Road network graph
- status: built
- priority: P2
- value: 5
- effort: XL
- risk: High
- pillar: —
- milestone: M3
- plan: docs/specs/F-30-splits.md

Replace the single endless road with connected segments (architecture work). Split needed. Street
lighting then follows the map (junctions, specific sections) instead of random 1.6 km stretches.

Slice 1 specced 2026-11-27 ([docs/specs/F-30-splits.md](docs/specs/F-30-splits.md)): a motorway
that splits into two motorways (3 lanes continue, 2 bear off onto a 100 km/h road), one split per
15–25 km on a road that goes on forever; edges with a road class, a route frame, one flyover for
the branch's oncoming side, the other branch cut behind a tree belt. Every edge is open at both
ends, so no pocket can fill. The N-road (F-31) is a later class; the map comes later from the same
records. Queued as Q-21 (step 1, to drive) and Q-22 (AI and oncoming).

Step 1 built 2026-11-29: `src/route.js` (edges, split nodes, the route frame), the split drawn
(five lanes under two gantries, gore and cushion, the flyover, the tree belt), the player choosing
at the nose, the cut and the re-base, a `Traffic` per road past the gore, `?scenario=split`; free
play meets a split every 15–25 km. AI cars don't choose a branch yet (Q-22).

Steps 2–3 built 2026-12-10: AI cars roll a destination (30% branch, 25% of lorries) and sort into
the two lane groups from the first gantry, a late one waits at the solid line instead of diving;
cars are handed to the branch's own traffic at the nose; the bot takes `route=continue|branch|mix`;
the branch's oncoming side comes over the flyover and joins as two lanes that drop one at a time.
`npm run splits` (with `pocket`) and `npm run splitsuite` measure it. Slice 1 is complete; joins in
your direction, the N-road (F-31) and the map are later slices.

## F-31 · Player takes an exit onto an N-road
- status: built
- priority: P2
- value: 4
- effort: L
- risk: Med
- pillar: Authentic
- milestone: M3
- plan: docs/specs/F-31-nroad.md

80 km/h, single carriageway, oncoming traffic.

Slice 1 specced 2026-11-27 ([docs/specs/F-31-nroad.md](docs/specs/F-31-nroad.md)), on F-30's
graph: a roundabout at the top of the exit ramp (traffic lights later), a 2x1 N-road at 80 with
no overtaking (overtaking personas later), going on forever with a roundabout every 2–5 km, minor
side arms that drop out of sight, about every third roundabout back onto a motorway, a parallel
road with cyclists and tractors that never cross your path yet. Queued as Q-23 (step 1, to drive)
and Q-24 (cyclists, the way back, bot, tool).

Changed 2026-12-06 by F-65: "you only rejoin the motorway in the direction you were going" and the
closed far on-ramp are dropped. The player drives the junction itself (both roundabouts, both
on-ramps, the other carriageway) in F-65; what is left here is the N-road beyond the roundabout.

Slice 5.4 built 2026-12-06, on F-65's aansluiting: the roundabout carries traffic now. `src/roundabout.js`
(ring at 5.4's 18/5.5/2, entry by critical gap, IDM on the arc, right indicator from the arm before,
destinations rolled once), `src/roundaboutView.js` in the same instanced batches, `sim.rings` in
`session.js`. Cars come off the exit road and the crossing road, leave onto the on-ramp, over the
bridge or out along the local road; the on-ramp's timer is gone and the ring feeds it (~6/min).
`npm run roundabout` checks it (0 touches, no 2 s standstill, 0.02 s give-way median, 2.6 s
indicator, poses on the drawn surface). Not yet: the far on-ramp, the other carriageway's exits at
the far ring, a real cut on the local road. The N-road itself is still Q-23.

Step 1 built 2026-12-25 (Q-23): the crossing road goes on as an N-road. 80 km/h, one lane each way, a green
strip between solid lines, ditches, tree rows and oncoming traffic; every 2-5 km a roundabout with a free
choice of arm (the same road, another N-road, or a 60 side road to a T-junction), made as you drive
(`src/nroad.js`, `src/nroadScenery.js`). The motorway sleeps when you are far away and is back, filled, when
you return. The roundabouts from 5.4 ran clockwise; they run anticlockwise now, with entry and exit arcs
instead of a 90° snap. On in free play and in `?scenario=nroad`; `npm run nroadprobe` checks it.

Step 2 built 2026-12-29 (Q-24): a parallel road with cyclists in pairs and tractors beside most N-roads; about one
roundabout in three is the junction of another motorway, which goes on both ways; the bot drives exits, roundabouts,
T-junctions and on-ramps (`route=nroad`); `npm run nroads` and `nroadsuite` measure it all. Drivers who wait long
at a roundabout take a smaller gap, and ring cars ease off behind a lorry that pulls in. Left: F-84.

## F-32 · Overhead lane map + time-space diagram
- status: built
- priority: P1
- value: 4
- effort: S
- risk: Low
- pillar: Readable
- milestone: M2

U, `, .` zoom 120-2000 m: the road straightened, cars coloured by speed, brake/indicator marks,
archetype letters; the diagram shows your lane's trajectories over 80 s so waves are visible. Done.

## F-33 · Navigation
- status: idea
- priority: P2
- value: 4
- effort: M
- risk: Low
- pillar: Authentic
- milestone: M3

Voice and HUD arrow, with the blue signs matching the route.

The screen itself comes with F-61 slice 2 (Q-42): a strip map in the dash with the jams ahead, silent. This item adds the
destination and the route.

## F-34 · Trip mode
- status: idea
- priority: P2
- value: 4
- effort: S
- risk: Low
- pillar: Calm
- milestone: M3

Choose a destination, drive there, see a summary at the end (no score).

Brought forward 2026-12-24 with the adopted vision: a drive with a beginning and an end, specced together
with navigation (F-33) and the logbook (F-71), which holds the summary.

## F-35 · Persona viewer (the cast)
- status: built
- priority: P1
- value: 4
- effort: M
- risk: Low
- pillar: Readable
- milestone: M1
- plan: docs/F-35-persona-viewer.md

A turntable rig with a road under the car — pick a persona, flip through the cars it inhabits,
click the headway line to see the gap, click a behaviour line to watch it play on the rig.

Done, 3 slices; the design is in [docs/F-35-persona-viewer.md](docs/F-35-persona-viewer.md).
Everything derived from `ARCHETYPES`, so a new persona appears by itself. Slice 3: 55 seeded demos,
`npm run personas` checks every tell and expectation headless. Studio pass: world hidden, black
background, road + cars only, rig sides mirrored to the game's `lat`, and a Back button on the
sheet.

## F-36 · Wheels that turn
- status: built
- priority: P1
- value: 3
- effort: M
- risk: Med
- pillar: Quality
- milestone: M1
- plan: docs/specs/F-36-wheels.md

A car build variant with real wheel groups so tyres and rims rotate with speed. Today `wheel()`
merges the tyre into `trim` and the rim into `chrome`, so nothing on any car can spin.

Open. Found while speccing F-35 (a turntable is where a motionless wheel actually shows). The
draw-call worry it was parked on is out of date since F-54: traffic is one instanced batch per body
shape, so spinning wheels in traffic are one or two extra batches (tyre, rim) with four instances
per car, not 8 more meshes per car; `npm run perf` keeps the 1,500 budget honest. The player's car
and the cast viewer still use the per-mesh path, so they are the cheap place to start.

Raised to P1 on 2026-12-28, after a drive: it shows on every car. Queued as Q-53.

Built 2026-12-29: not the wheel groups or extra batches above (since F-67 the wheels are part of the body's one geometry), but in
the shader. The painted rim turns with the metres rolled, its spokes fade into a disc once they pass too fast for the frame rate, and
the front wheels swivel: your own by your steering, traffic's by how it turns. True to life, so plain at a roundabout and hardly
visible in a lane change. Cars, vans, lorries, trailers, tractors and bicycles (whose front wheel does not steer).

## F-37 · Proefrit (playtest loop)
- status: building
- priority: P0
- value: 5
- effort: L
- risk: Med
- pillar: Readable
- milestone: M1
- plan: docs/F-37-proefrit.md

One drive journal that records your drives and a bot's drives the same way, moment detectors that
name what happened from the driver's seat, a bot that drives the real player car with only what a
player can see, and a report Claude can read. Your marks calibrate the bot. The whole design, the
slices and the open probes are in [docs/F-37-proefrit.md](docs/F-37-proefrit.md).

Slice 1 done: journal (`journal.js`, 2 Hz columns), moment detectors from the seat (`moments.js`,
thresholds in `CONFIG.moments`), F8 marks + notes + end-of-drive questions, `POST /__journal` to
`playtests/human/`, `tools/report.js`, detector cases + real-sim stage test (`npm run moments`,
`tools/momentstage.js`). Needs your 20-minute drive to calibrate.

Slice 2 built (bot driver + runner, [docs/F-37-slice-2.md](docs/F-37-slice-2.md)): see "Built" under
slice 2 in the design doc.

Slice 3 built (frames, reproduction, occlusion, `dwars`, [docs/specs/F-37-slice-3.md](docs/specs/F-37-slice-3.md)):
see "Built" under slice 3. A run with `frames` gets two stills (bonnet + lane map) at its three
worst and three best moments, each with a one-line command that reproduces it, and every still is
hash-checked against a fresh headless run of that moment. Trucks now occlude in the percept, and
`driver=dwars` is the bad-player probe. Slice 4 (`compare.js`, `jij`) next: it waits for at least
3 of your journals.

Q-6 (2026-11-25): the stage test's open probes are fixed. A lane closure is a journal row of its own
(type `obstacle`), so a car braking for the cones or leaving the closed lane has a visible reason;
`pointless-lane`'s leader window is `CONFIG.moments.pointlessLookM`; brake lights of nearby cars are
on/off events and the 2 Hz column is latched from them (journal v2). `tools/momentstage.js` keeps
three probes: closure, far leader, short tap. Left open: whether a slow leader 130-200 m ahead
should count as pointless -- your marks decide.

## F-38 · A signal means the car will move
- status: built
- priority: P0
- value: 5
- effort: M
- risk: Med
- pillar: Readable
- milestone: M1
- plan: docs/specs/F-38-signal-commitment.md

AI drivers line up first and signal only into a gap that is there or opening, hold briefly, and
don't re-signal in a loop.

Done, `slot` and normal driving looked right to the user. A driver signals only into a gap that is
safe now or will be within the signal time, lines up first (eases off or speeds up a little, never a
brake light), holds `signalHoldS` instead of a fixed 8 s, and pauses before signalling again.
Signal-and-wait kept only for closures. `npm run signals`, bot day / night per 10 min: withdrawn
after ≥ 6 s 13.3 / 7.9 → 1.3 / 1.6, `empty-signal` 4.7 / 3.4 → 0.1 / 0.4, signal → move p90 5.2 →
4.7 / 5.2 s, 0 `unannounced`. Re-signal loops down to ~20% with random closures off, ~35–50% with
them (the closure path). Step 3 (coop drivers open a bigger gap) skipped: no trigger fired.
`?scenario=slot`.

## F-39 · Public release as Flow Driving
- status: built
- priority: P0
- value: 3
- effort: M
- risk: Low
- pillar: —
- milestone: M1
- plan: docs/specs/F-39-public-release.md

MIT, a dev flag that hides the playtest tools from players, radio from your own stream URL,
journals kept local, a front-door README and CONTRIBUTING, CI checks and a GitHub Pages build.

Done. `src/dev.js` (dev server or `?dev`) gates F8 marks, notes, *End drive…*, the dev overlay and
`?scenario=`; the hosted build is the plain game. Radio plays a stream URL you paste (`radioUrl`, Y;
NPO stations gone, superseding F-12's stations) and refuses `http://` on the https page. Human
journals gitignored and local. README front door with a cockpit shot, CONTRIBUTING. `base: './'`,
`checks` + `pages` workflows; browser tools find Chrome or Edge or take `BROWSER_PATH`.

## F-40 · Verdozing
- status: built
- priority: P2
- value: 3
- effort: M
- risk: Low
- pillar: Authentic
- milestone: M2

Effort was scored S–M. Distribution centres along the motorway. Estates of 1–3 grey or blue boxes every 4–8 km, with dock
doors, trailers waiting, a gatehouse, a car park, young trees along the service road and a logo band
with made-up names; docks, logo and office corner lit at night.

Done: `estate()` / `distributionCentre()` in `scenery.js`. One estate in 80% of 5 km blocks, 65% on
your side of the road; boxes 150–350 m long, 70–140 m deep, 12–15 m high, docks facing the road on a
building line 100–160 m out (clear of overpass embankments, on the fields). Sandwich-panel cladding
(`claddingTexture`), coping band in the company colour, ten invented companies (`logoTexture`), logo
on the long side and the gable you drive towards. Night: white dock lamps and light pools, office
windows partly lit, letters lit. Trees and farms keep off the grounds (`inEstate`). Each box is
built whole by the chunk holding its centre, so it rises out of the haze ~2.8 km ahead. Slice 2 of
F-20 done: when a 5 km block has a junction, the estate sits on the on-ramp side (car park 150-400 m
past the ramp top, building line out beyond the ramp road) with a straight service road from the
crossing road, and that ramp brings 30% trucks.

## F-41 · Klaverblad (cloverleaf) junction
- status: idea
- priority: P3
- value: 4
- effort: XL
- risk: High
- pillar: Authentic
- milestone: M3

A cloverleaf junction between two motorways, including weaving traffic. Split needed.

Was numbered F-32 in the old backlog, which clashed with the lane map; renumbered when the backlog
moved to the vibeview format.

Asked for again on 2026-12-28. Needs a motorway that passes over something, so F-77 comes first.

## F-42 · Suburbs and city
- status: parked
- milestone: Horizon

Cyclists, right-turn blind-spot checks, roundabouts, voorrang (priority) rules. This was the
original spark for the game and stays on the horizon. (From the old parking lot.)

## F-43 · Trajectcontrole and fines
- status: parked

Average-speed cameras and fines. Authentic, but they push the focus toward speed. Revisit later.
(From the old parking lot.)

## F-44 · Replay / rewind
- status: parked

Replay / rewind a situation to watch it again from above. (From the old parking lot.)

## F-45 · Archetypes based on nationality
- status: dropped

E.g. foreign trucks. Too close to stereotyping real groups; we stick to cars and driving habits.
(From the old parking lot.)

Reopened narrowly 2026-11-27 (F-53) for one habit only: the middle-lane cruiser has a foreign plate
more often than other cars, because drivers carry their home country's lane habits across the
border. It is never named for a country, not every one is foreign, and character traits stay out.

## F-46 · AI flashes its lights at you
- status: parked

AI flashes its lights at you when you drive at night without lights (follows F-01). The leasebak
flashing you when you block the left lane belongs here too. (From the old parking lot.)

## F-47 · Driving-style feedback through other drivers
- status: parked

Gentle "driving style" feedback through other drivers' reactions, such as being flashed at for
hogging a lane, instead of a score. (From the old parking lot.)

## F-48 · Toekomstflitsen: the promised now
- status: building
- priority: P3
- effort: XL
- plan: docs/specs/F-48-large-buildings.md

A separate mode on the same engine: the same A12 and the same drivers, but the world and car shapes
as people in 1990 imagined "now" would look, in the spirit of Robbert and Rudolf Das
(*Toekomstflitsen*, *Wegen naar de toekomst*): terraced glass buildings instead of grey boxes,
wedge-shaped guesses at today's cars. A switch between the now we got and the now we were promised;
the over-optimism is the charm. Inside this mode pillar 1 means true to that vision, while the
traffic stays real Dutch drivers. Possible because the sim is kept apart from rendering and cars and
scenery are procedural. Our own designs in that spirit, never copies of the books' illustrations.
Large (new car bodies and a scenery set); waits until the real world is done. (From the old parking
lot.)

Specced 2026-11-24 in four slices, still waiting for M2/M3: live toggle (F9) with a median guideway
spine over the left lane and automated cabin platoons, a brochure palette; wedge bodies that keep
every archetype tell; glass terraced buildings, freight-tube portals at overpasses and 1990-style
gantries with unchanged sign content; electric sounds and a "Radio Toekomst". Every future piece
stands in for a present-day one; sky, sea and rail wait for F-49, F-50 and F-51.

Decided 2026-11-25: slice 1 (toggle, spine, palette) is built early as a test of the covered left
lane; slices 2 to 4 still wait for M2/M3.

Built 2026-11-25, slice 1: `F9` (and a World row in the menu) swaps the A12 for the promised one
under a short white flash, without touching the sim. The spine rises out of the median barrier on
Y-pillars every 40 m, with an ochre deck and a red running surface over the left lane on both
sides, a pale blue rail, cool-white lamps under the deck edge and a 1.6 m cabin platoon stream on
a track along the deck's outer edge — on the deck top nothing is visible from the road, so they
ride the edge; the deck hangs at 7.8 m to clear the matrix faces and gantry beams untouched. The
spine stops 150 m either side of every bridge and viaduct with an end block. Palette: brochure
blue, greener grass, cooler street lamps at night. New `npm run worldtest` guards the sim's import
graph and the 4.6 m clearance rule. Waiting for the drive under the deck before slices 2 to 4.

2026-11-25, from the drawings: the cross-section is being re-specced (queued as Q-12, the user
specs it). The 4.20 m is the junction clearance we already have, the deck is 2 m above the road and
the pods are ordinary cars on a centre rail — so the built 7.8 m deck, its junction gaps and its
edge-track cabins are interim until that spec lands.

Driven and re-specced 2026-11-26: slice 1 missed the drawing (deck over the matrix signs, ANWB
boards clipping through it, end blocks at junctions, cabins riding like a train). Slice 1b in the
plan rebuilds it as drawn: bridges at a real 4.8 m in both worlds, a grey concrete track on
Y-pillars over the median and left lanes with red lanes and a charging strip, 2.6 m van clearance
at bridges and above lorry height between them with gentle 5000 m curves, convoys of 1–5 cars at
150 km/h, banked splits over the carriageway at some junctions, portal gantries and no matrix face
over the left lane. No track on 2-lane roads; the sim stays untouched. Builds after F-54.

Built 2026-11-28, slice 1b: bridges now leave a real 4.8 m in both worlds. The promised world's
track is a grey slab over the median and both left lanes on Y-pillars in the barrier, red lanes
with a charging strip, a low kerb with a guardrail, lamps flush under the edges; it dips to 2.6 m
under every bridge and viaduct and rises to 4.3 m between them on 5000 m curves. Gantries become
portals with no left-lane matrix face, ANWB boards span the open lanes, street lamps stand on the
parapets, bridges lose their median pillars. Convoys of 1–4 cars ride at 150 km/h through the
traffic's own instanced batches; at about one junction in three a convoy's rear car leaves on a
banked S over your lanes, runs beside the road at 6 m and turns onto the crossing road, and a car
comes down the join after the bridge into a convoy's rear slot. `worldtest` walks 23 km of track,
12 branches and 163 moments of convoys against the clearance and curve rules. Finding: from a car
below, the convoys on the deck are out of sight (the deck edge hides anything under about 7 m);
accepted 2026-11-28: the guideway's life shows at the splits and joins, and later by ear.

2026-12-23, from eleven book photos, read back and confirmed by the user: ordinary cars ride the red
guideway above ordinary traffic; freight runs in half-open troughs along the verge into round tunnels;
the pyramids are rough, overgrown concrete terraces with a glass spine, by the water; new towers stand
against the old city; homes travel as trailers and slot into a terrace; the cockpit is warm (tan, arched
windscreen, a screen in the wheel hub); the airliner is one thick wing; it is sunny and lived in. The
full list and the proposed direction (one country, old next to new, instead of a separate mode) are in
[docs/future-vision.md](docs/future-vision.md). Slices 2 to 4 wait for that decision.

Decided 2026-12-24: one country with an uneven future; the future stops being a separate mode, and the F9
switch can stay as a toy. Slices 2 to 4 as specced are on hold. A new spec (Q-38) covers the first piece:
two kilometres where the old A12 meets the guideway, with ordinary cars on it, one terraced hill by the
water and freight sliding into its tunnel (M5).

2026-12-28: wedge and other future cars asked for; they go into the Q-38 talk, with the carrier (F-80).

Decided 2026-12-29, replacing the decision of 2026-12-24: the future lies on the other side of a tunnel. You go in under a river and
come out of a terraced hill; a swell of white light covers the change, and then everything is future: all cars wedges, yours too, an
airliner that is one thick wing overhead, a new speed for everybody. The other way, everything is the past again. A few old things stay
in the future. Specced in four slices (Q-62 to Q-65). After it a car train through the same tunnel (F-80); driving up the guideway
comes later still. The guideway's own plan is [F-48-toekomstflitsen.md](docs/specs/F-48-toekomstflitsen.md).

Built 2026-12-29, slice 1 (Q-62): the tunnel, both ways. At 7 km the land rises to a river dyke with a barge on it, and the road goes in
under it: a tiled tube with lamps and green exits, then pale concrete rings, and out of a hill of overgrown terraces with laundry and
bicycles, in the other world on a sunny day. At 12.8 km a second hill takes you back to your own hour and weather. The opening grows into a
swell of white that follows your distance and lies behind the cars; the world changes in the one frame at its top. Sound closes in inside the tube.
"Start before the tunnel" in the menu. New `npm run tunneltest` and `npm run tunnelshots`. The cars are still today's (slice 2).

2026-12-30: the user shared about thirty pictures from the books. Slice 2 is split: everyday cars and your own car (Q-63), trucks, caravans and campers
(Q-70), exotics and work vehicles (Q-71). What the pictures show, also of the aircraft, the car train and the land, is in the plan, 2.0b. Drawings to scale
come before any 3D: mockups/F-48-future-cars.html.

Built 2026-12-30, slice 2A (Q-63): the everyday cars of the future, after the pictures the user chose. The orange wedge (hatch), the green teardrop with its
wing (saloon), a one-box in glass (estate and SUV) and the container van. The same drivers in the same colours with the same lamps: only the
body changes, just before the end of the tube. Yours is the estate, with two ochre grips instead of a wheel, a long strip of figures and a glass roof.
Caravans and the rare ones still look like today (Q-73, Q-71).

Specced 2026-12-30, slice 2B ([docs/specs/F-48-freight.md](docs/specs/F-48-freight.md)), from drawings the user said yes to: lorries with square
containers, a low cab or a milk tank (Q-72), a six-wheeled car with its caravan and an open-backed estate with a home on a trailer (Q-73), and a camper you can
follow from one world to the other (Q-74).

Built 2026-12-30, slice 2B build A (Q-72): the lorries. A lorry keeps its driver and its colour and comes out with five square containers in a trough, sometimes
with one place empty, with two large boxes behind a low cab and a bellows between them, or with a milk tank; the rigid carries three containers. The big lamps
sit in the beam at the back. In both worlds one cab in ten is now ochre.

Built 2026-12-30, slice 2B build C (Q-74): the camper in both worlds. One ordinary van in eight is a white camper with two bicycles on the back: today a box
on a van cab with a bed over it, the stripe along its side; in the far land a glass one-box with the same bicycles and the stripe colour as its lower half.
`carcheck` holds the count, the colours, the lamps, the sizes and the triangles.

Built 2026-12-30, slice 4 (Q-65): the airliner, one thick wing of 90 m with lit decks along its front and a door for cars under its tail. Out of the hill its
shadow crosses you first, then it comes over at 110 m and climbs away ahead; the sound arrives after it. Later trips have it one time in six, higher and to the side.
And what stayed old: a church between two terraces on the left, a canal's gables on the right.

Built 2026-12-30, slice 3 (Q-64): the far land's own speed. Everybody there swells to 150 together, each keeping half of its own km/h over
or under the limit; lorries and caravans go to 120. Over the last 600 m before the way back the limit falls smoothly to 100, the dash and
your cruise follow it, and 150 and 100 signs stand on the right-hand verge of each carriageway. `tunneltest` measures it: median car
140 to 147 km/h 2 km in at density 10, 104 to 108 at the way back, lorries 112 to 121, the gentle way back (at most 1.37 m/s² from the
limit), no collision, and your car on cruise 150 reaches 145 in 14 s.

Specced 2026-12-30 ([docs/specs/F-48-nroad-and-hill.md](docs/specs/F-48-nroad-and-hill.md)), from drawings the user said yes to: a junction in the far land
(Q-76), a future N-road in pale concrete with planters and water (Q-77), two red guideway lanes each way where you may overtake, with a zip after them (Q-78), and the
terrace hill they run through, with a café and a glass walkway (Q-79). Drawn for later: gate blocks, a pyramid on legs, a split where you choose the tunnel, and the big
station; driving on the raised guideways after those.

Built 2026-12-30, the future off the motorway, build A (Q-76): a junction in the far land. At 10.6 km you can leave the motorway onto an N-road of the future and come back; its
cars, roundabouts and exit wear the future's bodies, there is no parallel road, and its roundabouts lead on rather than to another motorway. The guideway dips under its bridge.
`?tunnel=exit` starts 700 m before its exit lane. The road still looks like today's (build B).

Built 2026-12-30, the future off the motorway, build B (Q-77): its N-road looks like the future. Pale concrete with a joint every 5 m, planters with flowers and
water behind them, round trees, planted roundabouts, and signs on pointed boards with segment digits. Traffic is the same. F9 turns it round: then today's N-roads look like this.

Built 2026-12-31, the future off the motorway, build C (Q-78): the hill's stretch of that N-road is two lanes each way. Each direction's road stands apart in pale
concrete, with red lanes and a charge rail from 200 m before the hill's middle inward, a planted middle, guardrails, "2 → 1" boards and merge arrows; traffic may
overtake there and zips back into one lane by 247 m after the middle, without a stopped block (lane 0 makes room for a signalling zipper). `npm run hilltest` measures
the shape, overtakes (13 at 7 cars a minute over 3 seeds), contacts (none), braking and standing. To try: P-37.

Built 2026-12-31, the future off the motorway, build D (Q-79): the hill itself. Terraced homes 45 m high with plants, laundry and awnings, a glass spine between the two
openings, 60 m of road underneath, a glass walkway over the road going out and a café on the water with two boats. The light and the sound close in as you drive in; there is
no white-out. From 500 m on it is a simple version of the same homes. In today's look (F9) there is no hill. To try: P-38.

Asked by the user 2026-12-31 (Q-88, to be specced together): the far land gets every hour and all weather, dreamier and more ideal than today's, instead of always a sunny day.

Specced 2026-12-31 ([docs/specs/F-48-far-skies-and-hills.md](docs/specs/F-48-far-skies-and-hills.md)), from four photos by the user: your own hour and weather come along through
the tunnel (Q-89); dreamier skies, with a red sun in haze, beams and a rainbow in the rain, a glowing crescent and twinkling stars (Q-90); cloud shadows and soft hills of 30 to
60 m in the distance, then the user tries it (Q-91); the guideway rising to look-outs, with woods, valley mist and lit windows (Q-92). Roads stay level.

Built 2026-12-31, every hour and all weather there, build A (Q-89): your own hour and rain come with you through both tunnels, N and the menu's rain work in the
far land, and the menu has "Start in the far land" (`?tunnel=far`). `npm run tunnelshots -- --carry` checks it.

Built 2026-12-31, every hour and all weather there, build B (Q-90): the skies. A red sun you can look at in salmon and mauve, dark cloud with a hole torn in it, beams
and now and then a rainbow in the rain, a glowing crescent over moonlit cloud with twinkling stars and a rare shooting star, heaped clouds in deep blue by day, pearl
when it is grey. The end of the tunnel glows in the colour of the hour. `npm run skyshots` shoots them. To try: P-42.

Built 2026-12-31, soft hills and cloud shadows there, build C (Q-91): the land rolls up to 60 m around every road, with hedgerows on the slopes, and by day the clouds' shade
slides over the land, the road and your own car. `npm run hillstest` checks that no hill visibly moves and every road lies level. To try before build D: P-43.

2026-12-31, after build C the user asked for more: hills about three times higher, N-roads over them with S-turns, the guideway round the peaks and never cut into the land, and rare hills
twice as high. Two sketches (mockups/F-48-high-land.html); "it looks lovely, especially the distant vistas".

Specced 2026-12-31 ([docs/specs/F-48-high-land.md](docs/specs/F-48-high-land.md)): the far land becomes one fixed map of 40 by 40 km. The map (Q-93), cars that feel a slope (Q-94), the N-roads on it (Q-95), the look
of it, then the user tries it (Q-96), the guideway in loops round the hills, then the user tries it (Q-97), and large buildings that roads head for, with valley mist and lit windows (Q-98). It replaces
Q-92. On the same map later: stations (F-92) and the guideway along the motorway (F-93).

Built 2026-12-31, the high land, build A (Q-93): the map itself, only numbers yet. 40 by 40 km with 64 roundabouts, 621 km of N-road over and round the hills, three mountain passes, two guideway loops of 50 and 57 km with seven
stops, and places for 17 large buildings. `npm run landmap` makes and draws it, `npm run maptest` checks it.

Built 2026-12-31, the high land, build B (Q-94): cars feel a slope. Yours climbs, runs on downhill, holds itself standing still, and the cruise keeps its speed both ways; drivers ease off before a top they can't see
over and leave more room going down; lorries lose speed above 6.5% and stay off the passes. No road has a slope until the next build. `npm run slopetest` checks it.

Built 2026-12-31, the high land, build C (Q-95): the N-roads lie on the map. With `?high=1` you leave the far junction onto roads that climb the hills and the passes, over bridges where they meet the guideway, with banks,
ditches where it is level, and land you can drive on; from every roundabout the motorway's number shows the way home. Still behind a switch, and plain to look at until the next build. `npm run hightest` checks it.

Built 2026-12-31, the high land, build D (Q-96): the high land to look at. You see 12 km from a top, over meadows, crops and hedges, woods on the slopes, farms and villages, and the other roads far off; the haze lifts as you climb. Trees stay
clear of the best views, and six lay-bys with a low wall and a bench look out over them. Signs for steep stretches and hairpins, and guardrails that hold you. A menu row, "High land (try-out)", turns it on. To try: P-44.

Built 2026-12-31, the high land, build E (Q-97): the guideway round the hills, on the map for good. The two loops of 50 and 57 km are ridden as they were planned: over the viaducts at 200 km/h with the hills round you, a gatehouse at seven stops, the chain of cars with you and the whole line in sight to 6 km. The world no longer moves under you, and the high land is on for good: the try-out switch and the old far land's code are gone. `npm run guidetest` and `npm run guideshots` check it. To try: P-45.

Specced 2027-01-01 ([docs/specs/F-48-large-buildings.md](docs/specs/F-48-large-buildings.md)), from drawings and a map the user said yes to, after seven pictures of theirs: 31 places with large buildings. Pyramids, tree towers, bundle towers and factories stand alone, homes in groups, glass domes
together on a lake, and two cities far off in valleys without a road. First all of them simply, then the user tries it (Q-100), then towers, pyramids and homes up close (Q-101), factories and dome lakes (Q-102), and valley mist with lit windows (Q-103). Drawings: mockups/F-48-large-buildings.html.
It replaces Q-98. Driving into a city comes later (F-94).

## F-49 · Rail line beside the motorway
- status: built
- priority: P1
- value: 4
- effort: M
- pillar: Present
- milestone: M4
- plan: docs/specs/F-49-train.md

Unparked 2026-12-24 with the adopted vision: a lit intercity that keeps pace with you in the dark for a
while, then leaves you behind. Touches no traffic code.

A double-track railway running beside the motorway on some stretches (like the A12 near Utrecht
and the A2), with an occasional intercity or freight train passing. Present-day first; it is also
the twin that F-48's future rail needs.

Also where rail and motorway cross (added 2026-11-26): a rail bridge over the motorway, or the
motorway over the tracks on one of the junction-style bridges, with a train passing overhead or
under you now and then. A crossing is a cheaper first slice than a stretch alongside: one bridge
and a train on a short straight, no long track beside the road.

Specced 2026-12-24 ([docs/specs/F-49-train.md](docs/specs/F-49-train.md)): the stretch alongside, on the left, in about 4 in 10 gaps
between junctions. Every stretch has a train that comes past while you are there (the user's choice), at its own steady 140.
Q-48: track and intercity, after the land (Q-39). Q-49: sound, oncoming and freight trains. Crossings stay an idea.

Built 2026-12-29, slice 1 (Q-48): a double track with masts and wires comes out of a wood on the left, runs 50 m beside you for about 2 km
and bends away into the next wood, about every 12 km (8 without splits). On each an eight-coach double-decker intercity, yellow and dark
blue, keeps 140 and passes you there: 18 s beside you at 100, 36 s at 120. It is only ever moved while hidden in the wood.
Crossing roads go on forever since F-31, so the track stays between them. Looks only. `npm run railtest`, `?rail=1`. To try: P-22.

Built 2026-12-29, slice 2 (Q-49): you hear the train (a hum, the wheels over the joints, air), under your own tyres when you drive and clear
in a standing queue. Trains come the other way by a plain timetable, four an hour, on about three stretches in ten. At night one train in
five is freight at 95: a locomotive and 24 dark container and tank wagons. `npm run railsound`, `?rail=freight`. To try: P-25.

## F-50 · Planes on approach
- status: parked
- pillar: Authentic

Aircraft low overhead on a stretch near an airport (like the A4 along Schiphol), on approach or
climbing out, with the sound. Present-day first; it is also the twin that F-48's future aircraft
need.

2026-12-28: a plane you drive onto and park in, in the future world, is the far end of F-80.

## F-51 · Harbour stretch with ships
- status: parked
- pillar: Authentic

A stretch along water or a port (like the A15 through the Rotterdam port, or a dyke road with the
IJsselmeer beside it) with ships passing and cranes on the skyline. Present-day first; it is also
the twin that F-48's future ships and ports need.

## F-52 · Lane changes look like a slide
- status: built
- priority: P2
- value: 3
- effort: S
- risk: Low
- pillar: Authentic
- milestone: M2

A car crossing a lane line was drawn with its nose up to ~50° into the new lane: the view turned
it by `atan2(latRate, max(v, 2))`, and the zipper move crosses 3.5 m in 2.2 s while the forward
speed was floored at 2 m/s. So a merger pulling away from a standstill — or any slow lane change —
slid sideways instead of steering. Seen in a drive report on the on-ramp scenario (2026-11-24);
ordinary lane changes sit at 2° median, 6–16° at p99, so the cap only touches the pathological
frames. Done: `slipAngle` in `util.js` caps the drawn slip at 8.6° and both views (`trafficView`,
`castStage`) use it. Render only; the traffic numbers do not move.

## F-53 · Driver rules: what a sane driver does
- status: building
- priority: P1
- value: 5
- effort: M
- risk: Med
- pillar: Readable
- plan: docs/specs/F-53-driver-rules.md

Write down, in plain language first, the general rules every driver here follows, before any code.
Four sources: how you drive yourself, what you see in traffic, what is known about driving
behaviour, and general human limits (reaction time, what you can see, attention, no driving blind
behind spray for more than a moment). The personas sit on top as deviations from those rules, not
as separate models. Then check the current AI against the rules: what conforms, what needs tuning,
and which rules the headless tools can check. Raised 2026-11-26 while speccing rain.

Specced 2026-11-27 ([docs/specs/F-53-driver-rules.md](docs/specs/F-53-driver-rules.md)): rules
R1–R30 from the Q-13 talk, each with its source, how common it is and a check; free, following and
jam regimes and an attention state; personas as deviations, with two new ones, the Cruiser (your own
style, which `jij` starts from) and the middle-lane cruiser. The audit of the AI against the rules
is Q-20; its slices come back to you to pick.

Audited 2026-11-28 ([docs/specs/F-53-audit.md](docs/specs/F-53-audit.md)): speeds, margins, exits, rain
and keep-right conform; the jerk you saw is the pre-move drift starting and stopping at 0.3 m/s in one
frame (with a nose snap), and 30% of wishes drift out and back without a signal; every car is
gap-first all the time (R5); 74% of returns right go in front of a slower car within 300 m (R12);
closing cars don't block lane changes (R17); holding styles, attention, early making room and the
night 100 group are missing. Seven candidate slices, ranked, wait for you to pick.

Slice B's drift built 2026-12-14 (Q-30): the pre-move drift is a smooth second-order follow
(`driftSpeed` 0.15 m/s, ~1 s ramp, no one-frame lateral-speed jump), a wish's drift stays out at
least 3 s (`driftHoldS`), and after a flash the half-drift is skipped; a new car starts at its
wander phase. `simtest` probes the lateral speed and wish drifts; the rest of the sim is unchanged.
Wander and attention states (R27, R28) stay for later.

Drive of 2026-12-28: cars on the motorway and N-roads look stuck on a line, where the line should be
what they steer toward, not match. Wanted: visible drift in the lane, distracted drivers who go over the line now and
then (R27, R28), and, new, a driver who leans out to look past the vehicle ahead. Q-52. Cars that really steer are F-82.

Drift, distraction and looking past specced 2026-12-29 ([docs/specs/F-53-lane-drift.md](docs/specs/F-53-lane-drift.md)) in two slices: Q-57
(everyone drifts and corrects, a steady lean before a move, looking past a lorry) and Q-58 (distraction, over the line, and up to a
full car onto the vluchtstrook when it is quiet).

Slice 1 built 2026-12-29 (Q-57): every car slides off, is steered back and held a while (`src/wander.js`), one in ten more than the
rest; it stops doing that and leans clearly before a lane change; cars and vans look past a lorry; bends pull cars in or push them out, and
gusts nudge lorries and vans. The traffic itself is unchanged (`npm run lateral`). `?scenario=drift`.

## F-54 · Draw calls: one mesh per vehicle
- status: built
- priority: P0
- value: 4
- effort: M
- risk: Med
- plan: docs/specs/F-54-draw-calls.md

Busy traffic runs at ~30 fps (your drive, 2026-11-26). Measured with `npm run perf`: the sim
costs 1 ms, shadows, bloom, pixels and the promised world hardly matter; each vehicle is ~10
meshes drawn in the main view and three mirrors, ~13 draw calls each, so 240 vehicles make 3,710
calls and a 25 ms frame. Instance the vehicles (one draw call per variant and material slot),
let mirrors skip far cars, and keep a draw-call budget in `npm run perf`. Comes before the F-48
guideway and helps rain (F-24).

Built 2026-11-26: a vehicle is now a pose plus a slot in two or three `InstancedMesh` batches (one
per body shape and one per lamp signature, since the lamps are the only geometry that differs
between two cars of the same shape), with the paint colour as `instanceColor` and the brake and
indicator lamps as a per-instance `aGlow` attribute. Each batch also has a mirror set that holds
only the cars within 260 m behind, so a mirror no longer draws the whole motorway, and `npm run
perf` now splits main and mirror draw calls and fails at density 25 over 1,500 a frame. The sim
output is untouched (`simtest`, `personas`, `bottest` unchanged). `npm run perf`, headless Edge at
1600×900 in the cockpit view — by 2026-11 the machine gave ±10 fps between runs:

| Setting | before | after |
|---|---|---|
| empty d2 | 128 fps, 1,050 calls | 126 fps, 806 calls |
| base d10 | 62 fps, 2,510 calls | 83–87 fps, 1,027 calls |
| dense d25 | 38–43 fps, 3,710 calls | 88.6 fps, 1,139 calls (main 514, mirrors 625) |
| dense d25 promised | 38 fps | 86 fps, 1,337 calls |
| dense d25 no shadows | 34–36 fps | 99.8 fps |
| dense d25 no bloom / mirrorRes 0.5 / px 1.0 | – / – / 41 fps | 94.2 / 91.8 / 89.8 fps |

The d25 goal (≤1,500 calls, ≥60 fps) is met; the density-10 target of 90 fps is not (83–87), and
the frame is no longer vehicle-draw-call bound, so it was left there. Same look: day stills of the
same replay differ in 0.09–0.11% of pixels (edge noise on moving cars), night in ~2% (a different
trailer kind on one truck, which the view's rng never kept stable between runs). The cast viewer
keeps the old per-mesh path; the player's car is still an ordinary visual.

## F-55 · Electric lane at ground level on 2-lane roads
- status: idea
- priority: P3
- value: 2
- effort: L
- risk: Med
- pillar: Authentic

From the Toekomstflitsen pictures: a ground-level electric lane on the normal road, with a
yellow line between it and the remaining lanes. Where the guideway can't go (2-lane roads), this
could be the promised world's transition. Takes a lane from today's traffic, so it changes the
sim. No reference picture at hand yet (2026-11-26).

## F-56 · Passenger: ride along, and walk around in the back
- status: idea
- priority: P2
- value: 4
- effort: L
- risk: Med
- pillar: Calm

Ride in a car you don't drive: watch the road go by from the passenger seat, or, in a camper or
van, get up and walk around in the back while the motorway passes. From the user's own life: years
as a passenger, and holidays walking around in the back of a pre-camper van (2026-11-26). It is the
calmest way to be part of traffic, and the most honest test of Readable: sitting next to a driver
is where you feel whether they drive like a person.

Slices, cheapest first:
1. **Ride along in your own car (S).** The Proefrit bot (`src/botDriver.js`) already drives the
   player car with only what a player can see. Passenger mode hands the wheel to it (a persona of
   your choice) and moves the camera to the passenger seat of the cockpit that already exists; you
   can look around. No new geometry, and the sim still centres on the player car.
2. **Hop into an AI car (M).** Pick a car in traffic and ride in it. The sim's window
   (`rangeAhead` 1500 / `rangeBehind` 900 m) has to follow the car you're in; AI cars are instanced
   bodies with no interior (F-54), so the car you're in swaps to a per-mesh build with a simple
   interior, like the player's.
3. **Walk in the back of a camper or van (L).** A camper body with a walkable interior (floor,
   bench, side windows, rear window), first-person walking inside the moving car's frame, sway with
   the car's acceleration and lane changes. Needs a camper/van vehicle type in traffic first.

Fits with F-53 (driver rules): riding next to a persona is where its rules show.

## F-57 · Onlooker view: see traffic from outside
- status: idea
- priority: P2
- value: 4
- effort: M
- risk: Low
- pillar: Readable

Leave the car and look at traffic from outside: from a helicopter, from a viaduct, from the verge.
Seeing a situation build from above is the Readable pillar made literal, and a calm way to just
watch the road breathe.

Slices:
1. **Free camera (S).** Detach the camera, fly it with mouse and keys, the game keeps running (the
   player car on cruise control or driven by the bot, as in F-56 slice 1). The sim only runs
   1500 m ahead and 900 m behind the player car, so the camera stays on a leash inside that window,
   or slice 2 moves the window with it.
2. **Structure (M).** Named places the camera can go and move between, instead of only free flight:
   *helicopter* (follows a car or a stretch at 150–300 m, slow orbit), *viaduct* (stand on a junction
   bridge, which exist every 3–6 km, and watch both carriageways pass under you), *verge* (beside
   the road at eye height, traffic passing), *follow* (behind any car you click). A smooth move
   between them, never a cut that makes you lose the picture.
3. **Later:** pairs with the overhead lane map (F-32) and replay (F-44), and with F-56 slice 2
   (from following a car, step into it).

## F-58 · River bridge with boats
- status: idea
- priority: P3
- value: 3
- effort: M
- risk: Low
- pillar: Authentic

A motorway bridge over a wide river or canal, with barges and the odd pleasure boat passing under
it: the long climb onto the bridge, the view opening up left and right, the drop back to polder
level. Like the A12 over the IJssel or the A16 over the Hollands Diep. Smaller than F-51 (a
stretch along a harbour): one crossing, water to the horizon and a few boats on simple paths.
The sim doesn't change, though a bridge is a natural place for wind warnings later. Also a twin
for F-48: what a promised-now river crossing and its ships would look like. Added 2026-11-26.

2026-12-28: asked for again (roads over something). F-77 comes first: it is the first motorway that passes over something.

## F-59 · Buses and exceptional transport
- status: idea
- priority: P2
- value: 4
- effort: M
- risk: Med
- pillar: Authentic

More kinds of vehicle in traffic, from today's set (cars, vans, caravans, rigid trucks and
articulated trucks):

- **Coaches and buses (S–M).** Touring coaches and the odd regional bus, kept to the bus limit,
  mostly in the right lane, with their own long, tall silhouette and a readable "won't overtake
  much" behaviour. A new body variant plus a persona-style speed and lane habit.
- **Exceptional transport (M–L).** A slow, wide or long load (a wind-turbine blade, a prefab
  section, a dredge part) taking more than its own lane, with escort vehicles in front and behind
  carrying the signs, and traffic having to deal with it: slowing, waiting, overtaking with care.
  Changes the sim (a vehicle that blocks part of a second lane), so it is a Readable test too:
  can you see it coming and read what the escort wants? Rare: once in a long drive.

Both are F-48 tie-ins: the promised now had its own buses and its own giant transports. Added
2026-11-26.

## F-60 · Other futures: more worlds behind the F9 switch
- status: parked
- priority: P3
- effort: XL
- risk: High
- pillar: —

Maybe later, a wild direction (2026-11-26). The same A12, the same drivers and the same sim, but more
"futures" to switch to beside F-48's promised now: only what you see from the road changes (the
roadside, buildings, sky, gantries, car shapes, sounds). Each is one theme with an equivalent for
each piece of today's road, the way F-48 maps every future piece to a present-day one.

Directions, all as genres in our own designs (no names, logos, characters, ships or machines from
existing films or series):

- **Machine war:** a grim future where the machines won; ruined overpasses, searchlights, hunter
  craft over the horizon, the traffic carrying on regardless.
- **Eldritch cyber horror:** neon and screens over something vast and wrong; gantries that watch
  you, a sky that doesn't behave, signs that almost read.
- **Space-age frontier:** the optimistic exploration future; clean white arcs, a spaceport on the
  skyline, launches in the distance.
- More: **solarpunk** (green, solar, cycling lanes on the deck), **drowned Netherlands** (the
  dykes raised as high as the road, the sea above the polder beside you), **atomic fifties**
  (chrome, fins, a reactor dome where the power station was), **overgrown** (nature taking the
  road back, the traffic still there).

Built on F-48's toggle: once that has its slices in, a world is a theme set (palette, scenery
pieces, car bodies that keep every archetype tell, sounds) behind the same switch. Pillar 1 doesn't
apply inside these worlds, Readable and Calm still do: the traffic stays real Dutch drivers. Not
before M3 and F-48 are done; pick one to spike first.

## F-61 · Far traffic: jams born kilometres ahead
- status: specced
- priority: P1
- value: 5
- effort: L
- risk: High
- pillar: Readable
- milestone: M2
- plan: docs/specs/F-61-far-traffic.md

A jam you drive into was usually started 5–15 minutes earlier, kilometres further on, by something
that has long cleared: the wave travels back at 15–20 km/h and you see nothing at its cause. Our
detailed traffic only exists 1,500 m ahead and 900 m behind you, so that cannot happen yet.

A cheap far layer: traffic as a fluid over 30–100 km per carriageway (cell transmission model,
200–500 m cells holding density and speed), with on-ramps, closures and the capacity drop as causes,
and bottlenecks near capacity giving off wide moving jams. The near window spawns at its edges from
the far layer's cells, so a wave crosses into view and the existing AI carries it to you. No jam
frequency knob: jams come only from density, junctions and closures; being in a jam all the time in
busy traffic is correct. Closures are the cause you sometimes pass; ghost jams from a merge near
capacity are fine too. The far layer is made for networks (merges and diverges are nodes), so it
carries over to F-30.

Slices: (1) corridor model, headless, with a position-over-time plot; (2) coupling at the window
edges; (3) matrix signs (F-23) and the radio driven by it; (4) the jam explainer, a dev view of the
plot with each wave tagged by where and when it started ("on-ramp km 14, 17:32" or "closure km 22").
Runs on the numbers F-22's calibration (Q-17) measures, so the two layers agree and waves don't
stall at the seam.

Near-layer numbers (F-22, 2026-11-28, `npm run jams`, limit 100, mixed traffic): capacity
~2,150 veh/h/lane at ~28 veh/km/lane (2 lanes); queue discharge ~1,650 veh/h/lane (cars only
~2,200); start wave ~17 km/h back (17–18.5 between runs); closure 3 → 2 passes ~42 veh/min
(rolling zip, 2026-11-29: ~42 with lorries, the mean of d 14 and 20; ~47–49 cars only). Queued as a spec (Q-18), after Q-17. Spec it against F-30's graph and route frame
(`docs/specs/F-30-splits.md`, 5.1): edges open at both ends, merges and diverges as nodes.

Specced 2026-12-24 ([docs/specs/F-61-far-traffic.md](docs/specs/F-61-far-traffic.md)): the user chose a rush hour (Quiet /
Normal / Rush hour, Normal unchanged) and road signs plus a navigation screen that show jams ahead; no radio. A rough
model showed that jams outlive their closure from about density 18, and that on-ramps alone make none. Q-41: far layer,
seam, menu, `?scenario=farjam`. Q-42: text boards and navigation.

## F-62 · Speedometer reads like a real one
- status: idea
- priority: P3
- value: 2
- effort: S
- risk: Low
- pillar: Authentic

Real speedometers read 3–5% high (never under), so drivers set the cruise on what the dial shows:
109 on the dial is ~104 true. Our HUD shows true speed. From the F-53 talk (rule R2), 2026-11-27.
The cruise set speed and the journals would need to agree on which one they record.

## F-63 · Roadside furniture fixes
- status: built
- priority: P2
- value: 3
- effort: M
- risk: Low
- pillar: Quality
- milestone: M2

From I-2, 2026-11-28 (a drive). Placement bugs in the scenery; the sim output must not change.
- Speed signs and on-ramp boards stand half inside the sound walls.
- On- and off-ramps have a gap cut out of the middle of the deck (like a tunnel with no roof).
- Matrix-gantry pillars stand in the concrete median barrier.
- Bridge (junction) pillars stand on the road in the left lane, right of the barrier, in the guardrail.
- Guardrail reflectors float in mid-air between the on-ramp and the off-ramp, and the guardrail there
  only shows at the pillars.
- On the off-ramp, a small hectometre post stands behind the real one.

Later slice: signs of any kind on the opposite carriageway (there are none now).

Built 2026-12-10: `railGaps(j)` in `src/junctions.js` is the one place that says where the right
guardrail opens at a junction (the exit gore to where the exit road clears, and the ramp's merge);
the scenery cuts the rail, the reflectors and the hectometre boards there, and the player's physics
uses the same gaps. The speed sign stands clear of the sound wall, and sound walls stay away from
junctions. Bridge pillars stand square to the crossing road, on the verge and in the median with a
foot, not in the lanes. Gantry legs get a foot in the median barrier. The ramp asphalt and the
crossing road no longer streak (texture coordinates on the lane area, the ring uses the repeating
copy). The deck gap was no longer to be seen after F-65. Sim output unchanged: all baselines hold.

## F-66 · Look and feel pass: cars, cockpit, physics, night light
- status: built
- priority: P2
- value: 4
- effort: M
- risk: Med
- pillar: Authentic
- milestone: M2

From the user, 2026-12-10: car models looked rough, the cockpit had no back half, collisions felt
fake, no reverse, the verge was a flat plane and the headlight pools were lopsided.

Built 2026-12-10:
- Cars (`src/vehicles.js`): two-part tyres with alloy rims (dish, five spokes, hub), a rounder
  body bevel, lower intake and grille strip, bumper corners, sill cladding, belt seal, door
  handles, roof rails on estates and SUVs, an exhaust. Same slots, so the instancing holds.
- Cockpit (`src/main.js`): seats, console, rear bench with headrests, boot, rear doors, C and D
  pillars and the tailgate, so looking back shows a car, and a full roof liner.
- Physics (`src/player.js`): reverse (hold brake at a stop for half a second for R, hold throttle
  for D; capped at 6 m/s), grip and drag by surface (asphalt, grass, ditch water), grade and cross
  slope from the verge profile (`vergeY` in `src/layout.js`: shoulder, slope, ditch, field), body
  pitch, roll and heave on springs (visual only), rail hits as an impulse with restitution and
  friction (a glancing hit keeps most of the speed, a square one stops and spins), car contacts by
  mass share (a lorry barely notices you). The right rail is solid except at `railGaps`; the
  junction corridors keep the old scrape. Camera shake on a crash. The bot never reverses.
- Night (`src/fx.js`, `src/environment.js`): the beam footprint is a 12-row fan, symmetric
  instead of an affine-warped trapezoid; a longer, softer player beam; a cooler, darker moonlit
  ambient so the beams carry the scene.

## F-67 · Our own better cars and sky
- status: built
- priority: P1
- value: 4
- effort: L
- risk: Med
- pillar: Authentic
- milestone: M2
- plan: docs/specs/F-67-own-cars-and-sky.md

From the user, 2026-12-23: no external models, "we just need 'better' our own", with the shine and the
front and rear lights they remember from Need for Speed. The look test (`spikes/look/`) showed it can be
done with our own code. This moves its cars and sky into the game: passenger cars and sky first, then vans
and lorries. Trees and land are a later plan. Takes the place of F-10 and F-11.

Slice 1 built (2026-12-23): the clouded sky by day, at dusk and in the rain, and the passenger cars in our own
smooth bodies with every light signature. They are in the traffic, the mirrors, the player's car and the cast
viewer, with fewer draw calls than before. `?look=old` shows the old look. Vans and lorries are slice 2.

Slice 2 built (2026-12-24): the van, the tractor and rigid cabs, the box, curtain and reefer trailers and the
caravan in the same style (`src/workBody.js`): lofted cabs with a real windscreen, flat-sided boxes with painted
doors, hinges, underrun bars, markers and reflective contour, in flatter commercial paint. The old look, its
builders, `CONFIG.look` and three.js `Sky` are gone; `npm run perf` checks a 2 M triangle limit beside the
draw-call one.

## F-64 · Grey day
- status: built
- priority: P2
- value: 3
- effort: S
- risk: Low
- pillar: Authentic
- milestone: M2

A fourth time of day: the dry overcast one. Most Dutch motorway driving happens in flat grey light,
and on such a day the sky is exactly the colour of the haze, so the horizon dissolves instead of
cutting a line across it. From the drive photo of 2026-12-06 (A12, late autumn).

Built 2026-12-06: `grey` in `MODES` (`src/environment.js`) — a dim sun with no shadows, a flat grey
dome and the background set to the fog colour, fog in to 2.8 km, exposure 0.58 — on the N cycle
between day and dusk, and in the menu's Time of day row. It is daylight, so the limit stays 100 and
the lights stay off: `isDaylight()` in `src/config.js`, used by the sim, the journal and `scenario`.
None of the other three modes changed, so the drive hashes hold. Rain on top of it just closes the
fog in further.

Still open from that photo, as its own item: the autumn wood (rust foliage and a taller, denser
verge belt), and the dried washer arc on the glass, which belongs with the wipers in F-24 slice 2.

## F-65 · The aansluiting you can drive: exit, roundabout, the other way
- status: building
- priority: P1
- value: 5
- effort: L
- risk: Med
- pillar: Authentic
- milestone: M3
- plan: docs/specs/F-65-aansluiting.md

The full intersection experience at every normal junction: you take the exit, climb the exit road,
drive round the roundabout on the embankment and leave by any arm — back onto the motorway, along
the crossing road to the fields and the distribution centre, or over the bridge to the second
roundabout and down its on-ramp onto the *other* carriageway, where you drive on in the other
direction. The junction stops being scenery: what you see is what you drive on.

Built 2026-12-06 (step 1): `src/junctionDrive.js` (the four ribbons, the two rings, the crossing
road and the embankment in the motorway's own frame, from the same marks the scenery draws),
`CONFIG.junctionDrive` (on in free play and `?scenario=junction`, off in every tool so all
baselines hold), the player's `dir`/`u`/`latLocal` frame with `y` from the surface (grass drags,
the ribbon rails and the bridge parapets clamp, the crossing road ends at a drawn barrier), the
flip onto the other carriageway at the far ramp's foot with that carriageway's traffic around you,
the two roundabouts drawn (plateau, ring, red setts, kerb, island, haaietanden, masts) with the
crossing road and the ribbons clipped where the rings begin, and `npm run junction` (3 seeds: the
whole loop, 0 collisions, one flip). The outer side is no longer a wall: off the road the car drags
in the polder instead of being snapped back. Not yet: AI on the ring or the crossing road, priority
rules, the bot driving it.

## F-68 · Land beside the road
- status: built
- priority: P1
- value: 5
- effort: L
- risk: Med
- pillar: Present
- milestone: M4
- plan: docs/specs/F-68-land.md

Banks, ditches, tree belts that hold up close, haze that fades the distance to pale blue, and a night
horizon with a glow instead of black. The cars and sky are new since F-67; the land beside them is not,
and today the world ends at the guardrail, so 100 km/h feels like 50. The look test's trees look like
clouds on sticks up close, so they are not good enough as they are. The train (F-49) and the first piece
of future (F-48) both stand in this land. From the adopted vision
([docs/future-vision.md](docs/future-vision.md)).

Specced 2026-12-24 ([docs/specs/F-68-land.md](docs/specs/F-68-land.md)): open polder and enclosed stretches with a
bank and a tree belt alternate every 1–3 km. Slice 1: the black sky in the mirrors, ground, trees, haze (Q-39).
Slice 2: the night horizon and far landmarks (Q-40).

Slice 1 built 2026-12-25 (Q-39): open polder and enclosed stretches with a bank and a tree belt, five kinds of our
own trees with real leaves and branches, ditches, reeds, far tree lines, a pale blue haze, and sky in the mirrors.
The car drives on the same ground that is drawn.

Slice 2 built 2026-12-25 (Q-40): at night two far towns glow low on the horizon, with tree lines, banks and turbines
black against them, now and then the violet or yellow light of greenhouses, and a far landmark every few kilometres:
a village with a church tower, a row of greenhouses or a pumping station by a dyke.

## F-69 · Sound of the road
- status: specced
- priority: P1
- value: 4
- effort: M
- risk: Med
- pillar: Present
- milestone: M4
- plan: docs/specs/F-69-sound-and-wet-road.md

Tyres that change with surface, speed and wet; each passing car a short swell and a lorry a wall; rain
on the roof, the indicator relay, the seat. All sound is synthesised today, and tyres and rain are where
that shows most. Decided 2026-12-24: the game may use recorded sound for tyres, rain and passing cars. Specced
together with the wet road (F-24 slice 2).

Specced 2026-12-24 ([docs/specs/F-69-sound-and-wet-road.md](docs/specs/F-69-sound-and-wet-road.md)): free CC0 recordings (the user's
choice) for tyres, passing cars, rain and wipers; engine and small sounds stay made by code. Q-43: choose the recordings
together. Q-44: build the sound. The wet road (F-24 slice 2) is Q-45.

## F-70 · A crash that convinces
- status: building
- priority: P1
- value: 4
- effort: L
- risk: High
- pillar: Present
- milestone: M4
- plan: docs/specs/F-70-crash-game.md

Rare, short and heavy: the sound, the car thrown off line, bent metal, then silence and hazard lights.
The struck car becomes a real body too, and the cars behind brake and steer round it. No score, no slow
motion. F-66 improved the impacts, but the vision still calls contact fake. A cheap spike first: a physics
library such as Rapier is an idea, not tried yet.

Specced 2026-12-24 ([docs/specs/F-70-crash.md](docs/specs/F-70-crash.md)): three degrees (touch, knock, heavy), and after a heavy crash
the drive ends there (the user's choice). Measured: today both cars drive on in their lane after a hit with 50 km/h difference.
Q-46: a throwaway test with our own flat sliding model. Q-47: the spec for the game, after the user's verdict.
Built 2026-12-28 (Q-46): the test, `spikes/crash/`: nine set crashes with bent metal, sound and cars that go round you. The game itself is
unchanged. To try: P-20.

P-20 passed 2026-12-28. From the drive of the same day: crashes between other cars, seen ahead of you, belong in the
game too, by a button or a low chance, so you can practise reacting to one. Q-47 has to cover those, not only your car and
the cars you hit. Cars that flip are wanted too, as a later slice: the test's model is flat. What follows a crash is F-74.

Specced for the game 2026-12-29 ([docs/specs/F-70-crash-game.md](docs/specs/F-70-crash-game.md)), in three slices: your own crash (Q-59), the traffic past a wreck (Q-60), a crash
ahead about once per two hours or by F7 (Q-61). A menu toggle stops crashes caused by the traffic, never those from your own driving.
Built 2026-12-29 (Q-59), slice 1: your own crash. From 8 km/h a hit throws the cars off line with the test's dents, dust, sound and silence. After a knock you
drive on with a dent; after a heavy one the drive ends and a quiet *New drive* appears. Traffic sees the wrecks as obstacles. `npm run crash`. To try: P-28.

## F-71 · Logbook
- status: idea
- priority: P2
- value: 4
- effort: M
- risk: Low
- pillar: Calm
- milestone: M3

The car keeps a line or two per drive in plain words: "A12, rain. 14 minutes behind a caravan. Let a
lorry in at Bunnik and it thanked you." No points, levels or unlocks. The moment detectors behind
Proefrit (F-37) already recognise much of it. Belongs with trip mode (F-34) and navigation (F-33).

## F-72 · Slow steering, and turning round on the N-road
- status: built
- priority: P0
- value: 5
- effort: M
- risk: Low
- pillar: Present
- milestone: M3

From the drive of 2026-12-28: roundabouts can't be taken properly, and turning round on the N-road
failed on a phantom collision, with traffic driving through the car. Both measured the same day:

- **Steering.** `player.update` floors the speed at 8 m/s in `kappa = steer * latMax / max(|v|, 8)²`. On the keyboard
  (`keyboardLatAccel` 3.2) full lock is a 20 m radius at any speed up to 29 km/h; a gamepad gets 10.7 m. The roundabout's
  lane runs at about 15 m, the N-road's asphalt is 7.2 m wide. `npm run junction` and `npm run nroads` steer with
  `analog: true`, so they never saw it.
- **Collision.** `collide()` treats the player as lying along the road whatever its heading. Sideways, a car of your own
  direction hits up to 1.5 m early along the road and drives through your nose and tail across it. A side touch also turns
  you back toward the road by 20% per step (18° at 90°). `collideBodies()` already does it right with real angles, for
  oncoming cars and rings.

Wanted: full lock near a real car's 5.5 m radius at walking pace, passing smoothly into today's limit at speed; a build-up
on the keyboard where a tap stays small and holding turns further, tuned for yes/no keys; real angles for contact with
every car; traffic that sees the whole of a car standing across the road. Steering at motorway speed must not change.

Built 2026-12-28 (Q-50), straight from this item:

- **Steering** (`CONFIG.slowSteer`, `steerCurvature` in `src/player.js`): full lock is a 5.5 m radius up to about 18 km/h on the keyboard
  and 20 on a gamepad, then the tyres' limit. The keyboard's limit is 5 m/s² below 22 km/h and blends back to 3.2 at 50: 10 m at 25,
  15 m at 30. A short tap turns the car as little as before, holding turns in ever faster, and the wheel comes back more slowly. From
  50 km/h (keyboard) and 29 km/h (gamepad) it is the old formula to the last digit.
- **Contact:** your own direction's cars and the arrow-board truck go by your real angle. Within 17° of the road a touch is still the
  old side swipe or rear-end hit; the turn back along the road fades out over the same angles.
- **Being seen:** standing across the road you fill the lanes and the length you really cover, for both directions and in the step where
  your own direction flips. Nothing changes at the angles of a lane change.
- **Checks:** `npm run turnround` is new; `junction` and `nroads` drive every seed with a stick and with keys. Traffic baselines identical.

A turn on the N-road takes one time in reverse: the road is 7.2 m wide and the circle 11. Cars stop for you and wait; what they do
after that is F-73.

## F-73 · Traffic that deals with a blocked road
- status: specced
- priority: P1
- value: 4
- effort: M
- risk: Med
- pillar: Authentic
- milestone: M3
- plan: docs/specs/F-73-blocked-road.md

From the drive of 2026-12-28. When something blocks the road, such as your own car turning in the middle of an N-road,
drivers stop in time, wait, honk when it takes long, and back up or steer round when that is the way out. Today they react to your horn but
never use their own or reverse. Patience differs per archetype. Builds on F-72, which makes them see the whole car.

Specced 2026-12-29 in two slices, N-road only: waiting, flashing, honking and making room (Q-55), then steering round you (Q-56).

## F-74 · Crash: the story after
- status: idea
- priority: P1
- value: 5
- effort: L
- risk: Med
- pillar: Authentic
- milestone: M4

From the drive of 2026-12-28. The game is partly about practising and having the experience in a safe situation, so a crash
shows what follows: the crash, emergency services, the proper closure, the cleanup, the lane open again.

1. **Come across one.** One fixed phase at a time, by a low chance or a scenario: just happened (hazard lights, people behind
   the guardrail), emergency services with red crosses, closed off with a tow truck, cleaning up. Builds on the closures
   (F-22) and doesn't need the crash model.
2. **See it happen** ahead of you, by a button or a low chance, and react or not. The crash itself is F-70.
3. **Watch it unfold:** the phases run into each other while you stand in the queue.
4. **Your own crash** as the end of a drive: the same phases from your side, up to the ride in the tow truck, police car or
   ambulance, with short texts on what happened, the risks and the rules that help avoid it.

The drive still ends after your own heavy crash (decided in F-70). The recap is calm and specific, from what the drive
recorded: no score and no telling-off. Rare by default. Check Dutch procedure and advice against official sources in the spec.

## F-75 · Cars that differ in width
- status: idea
- priority: P2
- value: 2
- effort: S
- risk: Low
- pillar: Authentic
- milestone: M4

From the drive of 2026-12-28. Passenger cars run from 1.78 m (hatch) to 1.90 m (SUV) in `src/variants.js`, too close to see.
Add a narrow city car and a wide SUV, and spread the rest.

## F-76 · Traffic lights and bigger roundabouts
- status: idea
- priority: P2
- value: 4
- effort: L
- risk: Med
- pillar: Authentic
- milestone: M3

From the drive of 2026-12-28. Junctions at the top of an exit or on an N-road with traffic lights and lanes to choose from,
and larger roundabouts with two lanes. Traffic lights were left for later in F-31.

From the drive photos of 2026-12-30 ([docs/look-reference.md](docs/look-reference.md)): a warning sign ahead, the road widening into lanes with
arrows, lights over each lane, and a queue whose brake lights stand in the wet road. Comes after the first slice of F-87.

## F-77 · Junction under the motorway
- status: idea
- priority: P2
- value: 4
- effort: L
- risk: Med
- pillar: Authentic
- milestone: M3

From the drive of 2026-12-28. The reverse of today's junction: the motorway lies on an embankment, the exit goes down to the
roundabouts, and the other road passes under the motorway in a short tunnel. The first motorway that passes over something, so
it comes before the klaverblad (F-41) and the river bridge (F-58).

To check in the spec: the motorway is flat today; lowering the land and the other road around it may look the same from the
seat as raising the motorway, for much less work.

## F-78 · A motorway split with land instead of a huge bridge
- status: idea
- priority: P2
- value: 3
- effort: M
- risk: Med
- pillar: Authentic
- milestone: M4

From the drive of 2026-12-28. The split (F-30) takes the branch's oncoming side over a huge flyover, where a real one is mostly
shaped with land: banks, roads that rise and sink slowly, a short crossing.

## F-79 · Buildings up close, and trees and walls you can hit
- status: idea
- priority: P2
- value: 3
- effort: L
- risk: Med
- pillar: Present
- milestone: M4

From the drive of 2026-12-28. Since you can leave the motorway, houses and distribution centres are seen from close by and
don't hold up. Better models near the road, and collisions with buildings and trees, which have none today.

## F-80 · Carried along: park on something that takes you
- status: idea
- priority: P2
- value: 4
- effort: XL
- risk: High
- pillar: Present
- milestone: M5

From the drive of 2026-12-28, read back to the user the same day. In the future part of the country a huge vehicle, several
lanes wide, takes you along. You drive up a ramp, find a spot between the other cars and park properly; it leaves, and you are
carried for a while. A small driving experience, not a stunt; the reward is the ride.

- **The view is the point.** You stay parked in your own car and look out while it moves: never a black screen, never a wall in
  front of you, never an outside camera. So an open deck or big windows, and spots that face something.
- **You board and leave while it stands still.** Moving your car a bit on the deck while it drives is fine; there is no
  getting on or off in motion.
- The plane (F-50) is the grand version. A ferry and a car train are the present-day versions, real but tamer.

Goes into the Q-38 talk. Needs F-72: parking is impossible with today's turning circle.

Decided 2026-12-29: the first form is a **car train** through the tunnel of F-48, after the tunnel itself is built. You park on it, look
out, and near the end the iron around you turns to glass. F-72, the steering it needed, is built. Spec: Q-66.

## F-81 · People: a world that is lived in
- status: idea
- priority: P2
- value: 3
- effort: M
- risk: Med
- pillar: Present
- milestone: M4

From the drive of 2026-12-28, to make the world feel lived in. People in the background: on bridges, walking a
dog beside the N-road, at a bus stop.

**Nobody is ever hit** (the user: "this isn't Carmageddon"). People stand where a car can't come, behind a railing, a ditch
or a guardrail, and the spec has to settle what happens when you drive off the road toward them. People as part of traffic
are far off, with the Town horizon.

## F-82 · Cars that steer
- status: idea
- priority: P3
- value: 4
- effort: XL
- risk: High
- pillar: Authentic
- milestone: Horizon

From the drive of 2026-12-28. Another car's place across the road is worked out as the middle of its lane plus an offset, so
nobody steers. Real drivers steer toward a line without matching it, and take the smooth curves that Dutch towns use to
slow traffic and sort it by direction. Needed before roads like that (F-42) and useful for F-76. The visible part on today's
roads comes first, in F-53 (Q-52).

## F-83 · A hole in the grass beside the junction's roundabout
- status: idea
- priority: P2
- value: 2
- effort: S
- risk: Low
- pillar: Quality
- milestone: M3

Found while building F-72 (2026-12-28), older than it. Driving on the grass beside the near roundabout, the car drops 6.4 m for one frame
and comes back: junction 0, `s` 2495.0, `lat` 80.0. Probably `surfaceAt` in `src/junctionDrive.js`: the side of a ramp's embankment is
answered before the roundabout's plateau, so it can give field level inside the plateau (not proven). Wanted: the cause fixed, and
`npm run junction` scanning the grass round both roundabouts for steps.

## F-84 · Lorries that touch at a T-junction
- status: idea
- priority: P2
- value: 2
- effort: S
- risk: Low
- pillar: Quality
- milestone: M3

Found while building F-72 (2026-12-28); your car had already driven off. A lorry turning from the main road into a side road clips
a lorry waiting in its mouth (`Tee` in `src/nroad.js`). To see it: `node tools/nroadprobe.js seeds=2 keys=1 v=1`, at t 745. Either the turn cuts the
corner or the waiting lorry stands too far forward. Once fixed, touching cars can fail the keys pass of `nroadprobe` too; it only reports them now, and `nroads` counts them apart.
In step 2 of F-31 (2026-12-29) the turning lorry got 3 s more room and lorries keep to the edge of a small road; about one an hour still touches.

## F-85 · The roundabout check fails on seed 1
- status: idea
- priority: P2
- value: 2
- effort: S
- risk: Low
- pillar: Quality
- milestone: M3

Found while building F-49 (2026-12-29), older than it: `node tools/roundabout.js seeds=1` says the window drifted 16% over 5 min, with a limit of
10%; seeds 2 and 3 pass. The count each minute is 108, 102, 87, 91, and the check compares only the first and the last of them, so it
may be a chance low rather than a real loss of cars (not proven). Wanted: know which; then fix the inflow, or compare averages.

## F-86 · Engines that sound like engines, made by code
- status: idea
- priority: P2
- value: 3
- effort: M
- risk: Med
- pillar: Present
- milestone: M4

From the user (2026-12-29): [firing-order](https://github.com/Meenic/firing-order) as a synthetic source for engine sound. It works the sound
out from cylinder pressure, firing order and exhaust pipes, with no recordings. One C++ file under MIT: keep the copyright notice with anything we use.
Today the engine is three oscillators (`src/audio.js`). This fits F-69, which records tyres, rain and passing cars and leaves the engine to code;
it is separate from Q-44, and the tyres stay louder than the engine at a steady 100.

Not known yet: it simulates 96,000 steps a second, so in the browser it would probably have to be compiled to WebAssembly and run in an audio worklet, and
nobody has measured what that costs. Only its README and the first part of the source were read. First a small test: one calm four-cylinder driven by the
game's revs and throttle, its cost measured, and the user listens. Then choose: use it live, make loops with it beforehand (it can write WAV), or
only borrow the idea for our own synth. Also open: only your own car, or a lorry's diesel and other cars close by too.

A second source, found 2026-12-30 and first to try (Q-85): `game/engine/geluid/motor.js` in [Openworld Engine](https://github.com/jwhengeveld/openworld-engine).
It also works from firing order and exhaust length, but is plain JavaScript already running in an audio worklet, so no WebAssembly. It has a four-cylinder, a
diesel, a lorry and an electric motor. Read, not heard, and its cost is not measured. **Licence:** the current version forbids commercial use; take the file from commit
`c877804555` (2026-12-28), which is plain MIT, and keep the copyright notice.

## F-87 · Other roads that look like the real ones
- status: idea
- priority: P2
- value: 4
- effort: L
- risk: Med
- pillar: Authentic
- milestone: M3

From the user's drive photos of 2026-12-30: how roads other than the motorway are laid out, and what stands beside them.
[docs/look-reference.md](docs/look-reference.md) describes each kind and compares it with the game. Comes after F-24 slices 3 and 4 and F-25.

- **First, the N-road (F-31):** stretches without a ditch, with verge, tree row and cycle path close to the road; trees nearer and closer together;
  a middle line that changes along the way; islands with a blue arrow.
- **Side roads and farm entrances** between the roundabouts, with cars that slow down, signal and turn in or out: traffic to read, not only scenery.
- **A country lane** without lines, with soft edges.
- **Into town**, later and the largest part: the town sign with its lower limit, kerbs, hedges, then a village street. Needs the
  buildings of F-79.

Traffic lights are F-76.

To look at for the town part: [Openworld Engine](https://github.com/jwhengeveld/openworld-engine) draws Dutch road signs in code (`game/landen/nl/borden.js`) and
builds houses from map data (`game/engine/wereld/gevel*.js`). As an example only: its licence forbids commercial use, so no code from it. The real sizes of N-roads may come from F-90.

## F-88 · Your car turns on its wheels
- status: built
- priority: P0
- value: 5
- effort: M
- risk: Med
- pillar: Present
- milestone: M3

From the drive of 2026-12-30: slow turns felt as if the car drifted round its own middle, and its wheels did not seem to turn. The first was
true: the car's middle always went where the nose pointed, so the rear axle slid sideways in every turn, and since F-72 allowed tight circles you
could see it. The second was true as well, for your own car only: the copy of the body that can dent (F-70, `refine` in `src/crashDents.js`) had lost
`aWheel`, which says what is a wheel. A graphics card reads a missing one as 0,0,0,1, so the whole car swivelled about its middle by the steering
angle and no wheel rolled. The first build missed that; the user saw it in the clip, and it was fixed the same day.

Built 2026-12-30, without a plan (`src/player.js`):

- **The rear axle follows.** The front wheels steer, the car turns about a point in line with the rear axle, and the nose swings in. At speed the tyres slip
  a little, so the car takes up a turn a moment after the wheel (0.14 s at 120). In the road's own bends the steering assist still holds your line.
- **Hands.** The front wheels turn at most 34° a second, about 500° at the steering wheel: a good second to full lock. It works at a standstill too.
- **Front-wheel drive.** The front tyres share their grip between steering and pulling or braking: brake hard in a bend and it runs wide, and so it does
  on grass with your foot down. In normal driving on asphalt you never reach it.
- **The circle** is 4.2 m at the rear axle: 11.8 m between kerbs, as a real estate. It was 5.5 m at the car's middle.
- **To see:** the body leans outward (1.4° at the keyboard's limit) while the wheels stay on the road, the steering wheel is geared as a real one and turns
  with the road's bends, the blurred rims of all traffic keep a faint sheen going round, and the chase camera hangs on the rear axle.
- **Checked:** at 50 km/h and up the same key presses end within 3 cm of where they did, with a peak in the turning about a quarter lower. `npm run turnround` measures both axles, and that the body that can dent
  still has four wheels, two of them steered. Lamp glows now also tilt with the body on a slope.

Traffic still turns the old way: that is F-82.

## F-89 · Riding the guideway
- status: built
- priority: P2
- value: 4
- effort: XL
- risk: Med
- pillar: Present
- milestone: M5
- plan: docs/specs/F-89-guideway.md

Split off F-48 by the user on 2026-12-30, from a photo of tracks, a gatehouse and a station. One arm of a roundabout in the far land leads to a gatehouse; there the
system takes over, at 200 km/h, in chains of cars a metre apart. You only choose left, right or off. Do nothing and you ride on for ever, "like a pause screen or
demo of our world"; the places worth a visit you see from afar until you get off. Before you get the wheel back a counter says so.

Specced 2026-12-30 ([docs/specs/F-89-guideway.md](docs/specs/F-89-guideway.md)) in five builds: the track (Q-80), the ride (Q-81), seeing it (Q-82, then the user tries it), the
chains (Q-83), look and sound (Q-84). One way off in three leads back to the motorway. Later: stations, destinations, a way on from the motorway.

Built 2026-12-30, build A (Q-80): the track as numbers and lines, `src/guideway.js` (no world, no Three.js), with
`npm run guidetest` measuring its seven rules over five seeds.
Built 2026-12-31, build B (Q-81): the arm to a gatehouse, the take-over, the ride (`src/ride.js`), the way offs back to an
N-road (one in three to the motorway), the lay-by and the bot riding along; `guidetest` part B drives it for two hours.
Built 2026-12-31, build C (Q-82): the view of the guideway and the far land around it (`src/guidewayView.js`), the `#ride` bar
with states a–h and beeps, a shift moving the view in one frame, the lay-by's asphalt and P sign, the "Start on the guideway"
button, and `npm run guideshots` checking C1–C6. Stopped for the user to try (P-39).
Built 2026-12-31, build D (Q-83): the cars on the guideway in chains of at most six (`src/chains.js`), the following
rule, joins and who comes and leaves, drawn in the traffic's far bodies, `· N cars` on the ride bar and `guidetest`
part D over 60 minutes a seed; D4's count per 10 minutes is short in some windows (left open by the user on 2026-12-31).
Stopped for the user to try (P-40).
Built 2026-12-31, build E (Q-84): the gatehouse with its blue glass roofs and somebody in the control room, weathered concrete
with lamps in the kerb, planted verges and a portal at every node; the hill where it really is, and one sight per stretch
(sails, turbines, terraces, the airliner overhead); boards that name the hill; the tyres falling away to a soft hum; and a gaze
that wanders when you keep your hands off (P-41).

## F-90 · The real A12 as a yardstick
- status: idea
- priority: P3
- value: 3
- effort: S
- risk: Low
- pillar: Authentic

Rijkswaterstaat publishes its motorways as measured: lines, guardrails, matrix signs, lamp posts, noise barriers and hectometre signs. Found on 2026-12-30 through
[Openworld Engine](https://github.com/jwhengeveld/openworld-engine). A yardstick for our made-up road, not a real route to drive: it shows where ours is too regular,
and helps with exits, junctions (F-41) and maybe N-roads (F-87).

The service is a WFS, `https://geo.rijkswaterstaat.nl/services/ogc/gdr/kerngis_droog/ows`, layers `kerngis_droog:wegmarkering_lijnen`, `geleiderail`, `wegmeubilair_punten`,
`openbare_verlichting_punten`, `hectometerborden` and others; coordinates in EPSG:28992, answers as JSON. It states no fees and no access constraints; check the data licence before
any of it goes into the repo. Write our own importer: theirs came after their licence changed to non-commercial.

A first look, A12 km 66 to 71: lanes 3.47 m wide (median of 66 samples; ours 3.5), matrix signs mostly 300–700 m apart (ours every 500), lamp posts mostly
12 m with one lamp and 18 m with two.

## F-91 · Car colours as they are in the Netherlands
- status: idea
- priority: P3
- value: 2
- effort: S
- risk: Low
- pillar: Authentic

The shares in `CAR_COLORS` (`src/vehicles.js`) name no source. The RDW's open data (CC0) counts every insured passenger car by first colour:
`https://opendata.rdw.nl/resource/m9d7-ebf2.json`, grouped by `eerste_kleur`. It lists silver as grey, so how to split those two stays our own guess.

## F-92 · Guideway stations
- status: idea
- priority: P2
- value: 4
- effort: L
- risk: Med
- pillar: Present
- milestone: M5

From the user on 2026-12-31: going from an N-road to the guideway through one gatehouse is a bit jarring. Instead the guideway runs on continuously and passes a building where it meets an N-road. A ramp takes you
up and on, another takes you off and down to the N-road, and you can go either way along the guideway. The N-road either ends at the building or passes under the guideway, more like an intersection.
Replaces the gatehouse. Builds on the map of [the high land](docs/specs/F-48-high-land.md), whose "stops" keep the room for it; needs Q-97. Wants a sketch first.

## F-93 · The guideway along the motorway
- status: idea
- priority: P2
- value: 4
- effort: XL
- risk: High
- pillar: Present
- milestone: M5

From the user on 2026-12-31. In the high land the motorway curves between the hills, may rise a little, and goes through steep ones in tunnels. The guideway comes down and follows it over the middle. The tunnels are
a bit taller, so the guideway ducks in along with the motorway. At some hills it splits: keep with the motorway, or go your own way, up the side and curling round a lower hill, to meet a different motorway later.
And a way from the motorway onto the guideway, still to be designed. Builds on the map of [the high land](docs/specs/F-48-high-land.md) (its joining points and list of motorways); needs Q-97, and goes well with F-92.

## F-94 · Driving into a city of the far land
- status: idea
- priority: P3
- value: 4
- effort: XL
- risk: High
- pillar: Present
- milestone: M5

From the user on 2027-01-01: the two cities of [the large buildings](docs/specs/F-48-large-buildings.md) stand far off in valleys without a road; later they can be refined so that you drive closer, or through them. From their pictures: a road in under the city's deck, with other roads and parked cars on levels beside you, out between blocks
with slanted glass tops and orange bridges, tall ones in the middle, green between. Needs Q-102, a road on the map to city X or Y, and a sketch first.
