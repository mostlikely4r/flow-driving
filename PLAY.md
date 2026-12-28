# Play

<!-- vibeview play v1. Things to try when you next play or use the project: one item per build
that wants a human look. Format: see vibeview/FORMAT.md -->

## P-19 · Lamps doubled in the wet road
- from: Q-45
- plan: docs/specs/F-69-sound-and-wet-road.md
- added: 2026-12-28
- demo: wet-road

Dusk with **Rain**, and stop at the back of a queue. The tail lamps should stand double in the road. Then drive on at night: do the
streaks stay calm at speed, and does every brake lamp still stand out from its own streak?

## P-20 · A crash that convinces: the test
- from: Q-46
- plan: docs/specs/F-70-crash.md
- added: 2026-12-28
- blocks: yes
- demo: crash

`node spikes/crash/build.js`, open `spikes/crash/crash.html`, sound on. Do 1, 2, 3 and 8 from the seat, then 9 a few times (arrow keys). Does
it make you wince? Does anything look like a toy? Is the silence afterwards right? No tool could judge the sound: is it a crash, or a noise?

## Passed

## P-18 · The N-road: off the motorway, round the roundabouts
- from: Q-23
- plan: docs/specs/F-31-nroad.md
- added: 2026-12-25
- blocks: yes
- demo: nroad
- passed: 2026-12-27

`npm run dev`, open `?scenario=nroad`. Take the exit and drive up to the roundabout. Give way to the car on the ring,
go round to the right (anticlockwise) and leave by the first arm, on your right: that is the N-road (straight on is
the on-ramp, the third arm the bridge). Follow the traffic through two or three roundabouts and take a different arm
each time; one side road ends at a T-junction. Does the roundabout drive like a Dutch one, and do the others give way
as you expect? Is one lane at 80 calm or tiresome? Do the side arms and the motorway drop out of sight without
popping?

## P-16 · The land beside the road: open polder and tree belts
- from: Q-39
- plan: docs/specs/F-68-land.md
- added: 2026-12-25
- passed: 2026-12-25

`npm run dev`, Day, and drive five minutes at 100. You should pass through both an open and an enclosed stretch. Look
at the trees beside you, not only ahead. Watch where one kind of land becomes the other, and look in the mirrors:
they show sky again. Then the same at Dusk with **Rain**. Does it feel faster between the trees, and does anything
jar? One thing no tool could check: do the leaves crawl or shimmer at speed?

## P-17 · The night horizon and the far landmarks
- from: Q-40
- plan: docs/specs/F-68-land.md
- added: 2026-12-25
- passed: 2026-12-25

Night, without rain. Drive until the street lamps stop. The horizon should glow faintly with black trees against it,
while the land beside you stays dark. Now and then something stands far out over the open land: a village with a church
tower, lit greenhouses or a pumping station. Is the glow too weak or too strong on your screen, and do the far
lights flicker at speed?

## P-15 · Own cars and sky: behind a lorry, next to a van
- from: Q-32
- plan: docs/specs/F-67-own-cars-and-sky.md
- added: 2026-12-24
- passed: 2026-12-24

`npm run dev`, set Time of day to Dusk and tick **Rain**, and drive five minutes in traffic behind a lorry and
next to a van; then the same by day and at night. Look at the cab, the trailer's rear doors and contour, a
curtain-sider and a caravan. Nothing should look like it came from another game. `?look=old` is gone.

## P-13 · Pre-move drift: no snap before a lane change
- from: Q-30
- plan: docs/specs/F-53-audit.md
- added: 2026-12-14
- passed: 2026-12-24

`npm run dev` with `?scenario=wave` (busy, many lane changes), or any free play at traffic 12+: watch
a car in the middle lane a few lengths ahead from the cockpit view. Its edge toward the line now eases
out and back over a second or more, never a twitch; a car that wants the lane but does not signal
stays leaning for at least 3 s before it eases back; after you flash a car that is not already
wanting the lane, it either signals and moves or shows nothing sideways until it does. The twitch was
clearest at low speed, where the old 0.3 m/s was a bigger nose turn.

## P-11 · The roundabout with traffic on it
- from: Q-29
- plan: docs/specs/F-31-nroad.md
- added: 2026-12-06
- passed: 2026-12-24

`npm run dev` and take the first exit (or `?scenario=junction`), or just stand on the motorway and
watch the on-ramp. The roundabouts carry cars now: they come up the exit road behind you, out of the
local road, and over the bridge, wait at the shark's teeth for a gap, go round at about 28, put the
right indicator on from the arm before theirs, and leave onto the on-ramp, the bridge or the local
road. On the on-ramp the cars now come round the roundabout first instead of appearing at the top.
Is the gap they take the one you would take? Does anyone pull out in front of a car already on the
ring? Does a car that misses the on-ramp going round again read right? And does the local road's
traffic fade out of sight behind the poplars, or can you see it appear and vanish at the barrier?

## P-7 · The guideway as drawn: the squeeze at a bridge, a branch over your lanes
- from: Q-16
- plan: docs/specs/F-48-toekomstflitsen.md
- added: 2026-11-28
- passed: 2026-12-24

`npm run dev`, free play, day, 3 lanes. Press **F9**: a flash, then the grey guideway over the
middle of the road on Y-pillars, lamp posts on its parapets. Stay in the left lane to the first
junction (2.5 km): the track sinks gently until you pass under a low, lit ceiling beside the
bridge, then rises. Nothing clips: no sign or lamp post through the deck, the gantries span the
whole road, the left lane has no matrix face. Then the right lane: a branch leaves in an S over
your lanes, runs beside the road and turns, banked, onto the bridge; the join comes back after it.
F9 again: the bridges are as low in the present world, the traffic unchanged. Repeat at night.
(The convoys on the deck stay out of sight from your seat: accepted.)

## P-6 · Jams: a queue letting go from the front
- from: Q-19
- plan: docs/specs/F-22-calibration.md
- added: 2026-11-28
- passed: 2026-12-24

`npm run dev`, scenario menu → a closure (or free play at Traffic 14 with a closure ahead), drive
into the queue with the lane map open (U, twice for the time-space diagram). The queue should let
go from the front in a visible band running back towards you, the cars ahead rolling off a beat
after the ones in front of them; once past the closure you're back near 100 within a few hundred
metres. Watch the zip at the end of the closed lane: one car each way. The closure itself still
jams more than a real one (also at Traffic 9): that is Q-25. Free play at Traffic 20+ is busier
than before, as the spawner now reaches the setting.

## P-5 · Driver rules: read the audit, then watch a car edge over
- from: Q-20
- plan: docs/specs/F-53-driver-rules.md
- added: 2026-11-28
- passed: 2026-12-24

Open `docs/specs/F-53-audit.md` and read the verdict table top to bottom (a few minutes): every rule
you described in the talk should be there, with "conforms" only where you'd agree from driving. Then
read step 5 and, to see the jerk it explains, `npm run dev` with `?scenario=wave` (or free play at
traffic 12+) and watch a car in the middle lane a few lengths ahead from the cockpit: it slides 10 cm
toward the line at one speed, stops dead, sometimes slides back. Then pick the slices to spec.

## P-4 · Rain: spray behind a lorry, the traffic spreading out
- from: Q-14
- plan: docs/specs/F-24-rain.md
- added: 2026-11-28
- passed: 2026-12-24

`npm run dev`, open the menu, tick **Rain**, and drive behind a lorry in the right lane at 80:
within 30 m the spray takes your view of everything in front of it; drop back to ~75 m and the cars
ahead appear again. Watch the cars around you in the mirror: most hang further back than in the
dry, one or two don't. Flip Rain off and on a few times: the traffic spreads out and closes up over
several seconds, not in a jump. (Dev: `?rain=1&scenario=elephant` puts you behind lorries straight
away.) Also look at the wipers and the drops, the overcast sky, and a wet drive at night.
