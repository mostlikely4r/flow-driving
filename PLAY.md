# Play

<!-- vibeview play v1. Things to try when you next play or use the project: one item per build
that wants a human look. Format: see vibeview/FORMAT.md -->

## P-29 · The cars of the future, yours too
- from: Q-63
- plan: docs/specs/F-48-tunnel.md
- added: 2026-12-30
- blocks: yes
- demo: future-cars

`npm run dev`, menu, "Start before the tunnel". Follow one car you can recognise through it. Is it still the same driver? Is your own car a place
you like to sit in: the grips, the strip, the glass roof? Look back (B) and from outside (V) too. Lorries and caravans are still today's.

## P-28 · Your own crash
- from: Q-59
- plan: docs/specs/F-70-crash-game.md
- added: 2026-12-29
- blocks: yes
- demo: crash-own

`npm run dev -- --open "/?scenario=crash-own"`, sound on. Don't brake. Is it as good as the test? Sit still afterwards: does the silence work, and does *New drive*
come at the right moment? Backspace, and now only clip the car: can you drive on with a dent?

## Passed

## P-27 · The tunnel to the future
- from: Q-62
- plan: docs/specs/F-48-tunnel.md
- added: 2026-12-29
- blocks: yes
- demo: tunnel
- passed: 2026-12-29

`npm run dev`, menu, rain on, "Start before the tunnel". Drive through at 100, look round, drive on to the second tunnel and out again. Does the
light carry you over, or do you see a trick? Does the hill hold up? Sound on: does it close in and open up again? The cars are still today's in
this slice, yours too: the wedges come next, and your answer decides how.

## P-26 · Cars that drift in their lane
- from: Q-57
- plan: docs/specs/F-53-lane-drift.md
- added: 2026-12-29
- blocks: yes
- demo: lane-drift
- passed: 2026-12-29

`?scenario=drift`, then 5 minutes of free play at your usual density. Do the cars look steered? Is the drift too much, too little or too
regular? Can you still tell who is about to change lane? Do you see the car behind the lorry look past it?

## P-24 · Wheels that turn
- from: Q-53
- plan: docs/specs/F-36-wheels.md
- added: 2026-12-29
- demo: wheels
- passed: 2026-12-29

`?scenario=nroad`, by day. Look at the wheels beside you in slow traffic and at the roundabouts: do they roll believably, does the blur
come in at the right moment, and do the front wheels follow the ring? (Your own
front wheels steer too, but the chase view hides them behind the car.)

## P-23 · The N-road: cyclists, and onto another motorway
- from: Q-24
- plan: docs/specs/F-31-nroad.md
- added: 2026-12-29
- demo: nroad-cyclists
- passed: 2026-12-29

`?scenario=nroad`. Up the exit, round the roundabout and along the N-road: do the cyclists and tractors beside it look at home, by day and
at night? At the roundabouts, look for a blue sign with a motorway on it (about one in three), and take its on-ramp: does it feel like
arriving somewhere else? Do lorries that pull onto a roundabout leave you enough room?

## P-25 · The train: its sound, trains the other way, and freight
- from: Q-49
- plan: docs/specs/F-49-train.md
- added: 2026-12-29
- demo: train-freight
- passed: 2026-12-29

Sound on. `npm run dev -- --open "/?rail=night"` at 100: do you hear the train come, and does it stay under your own tyres? Then again, and stop
on the hard shoulder beside the track (km 18 or so): it should be clear, swell and die away, and the next one comes after 4 to 7 minutes. Then
`/?rail=freight` at 100: a long dark goods train that you slowly overtake. (The clip has no sound.)

## P-22 · The train beside the motorway
- from: Q-48
- plan: docs/specs/F-49-train.md
- added: 2026-12-29
- blocks: yes
- demo: train
- passed: 2026-12-29

`npm run dev -- --open "/?rail=1"`: 1.5 km before a railway, at dusk. Do 100 with cruise control on, and look left and in the mirror. Then
once more at night (`/?rail=night`), at 120. Did it feel like luck, or like something set up for you? Is it beside you long enough, and near
enough? There is no sound yet: that is the next slice, and how often and how close trains run follows from your answer.

## P-21 · Slow steering, and turning round on the N-road
- from: Q-50
- added: 2026-12-28
- demo: turnround
- passed: 2026-12-29

`?scenario=nroad`, on the keyboard. Take the roundabout at about 25: can you hold the lane without fighting it? Then turn round in the N-road
with a car coming: left as far as it goes, hold the brake for reverse, right, and on. Is a tap small enough, and does holding turn in fast
enough? Do the cars stop where they should? At 80 and over it should feel as it always did. The numbers are `slowSteer` in `src/config.js`.

## P-20 · A crash that convinces: the test
- from: Q-46
- plan: docs/specs/F-70-crash.md
- added: 2026-12-28
- blocks: yes
- demo: crash
- passed: 2026-12-28

`node spikes/crash/build.js`, open `spikes/crash/crash.html`, sound on. Do 1, 2, 3 and 8 from the seat, then 9 a few times (arrow keys). Does
it make you wince? Does anything look like a toy? Is the silence afterwards right? No tool could judge the sound: is it a crash, or a noise?

## P-19 · Lamps doubled in the wet road
- from: Q-45
- plan: docs/specs/F-69-sound-and-wet-road.md
- added: 2026-12-28
- demo: wet-road
- passed: 2026-12-28

Dusk with **Rain**, and stop at the back of a queue. The tail lamps should stand double in the road. Then drive on at night: do the
streaks stay calm at speed, and does every brake lamp still stand out from its own streak?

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
