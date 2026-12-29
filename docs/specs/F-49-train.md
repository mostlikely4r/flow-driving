# F-49: the train beside the motorway

Status: *built* 2026-12-29: slice 1 (Q-48, tried in P-22) and slice 2 (Q-49, to try in P-25). Specced 2026-12-24. Two slices; stop after slice 1 for the user to try. Build it after the land (F-68, slice 1).

## Why

- *Adopted with the vision (2026-12-24):* a lit intercity keeps pace with you in the dark for a while, then leaves you behind. It is
  the first of the vision's wonders (`docs/future-vision.md`).
- *Decided (user, 2026-12-24):* **every railway stretch has a train that comes past while you are there.** It keeps its own steady
  speed and never adjusts to you.

Where the premises come from:

| Premise | Source |
|---|---|
| By timetable alone you would nearly always miss it | worked out: with 4 trains an hour at 140 and you at 100, one catches you about every 50 minutes |
| The train can be arranged without you noticing | the timing below, tried in a small model; **whether you notice is a guess** |
| The track fits between the junctions | measured below on the game's own road |
| A row of lit windows is enough to be a wonder | the vision's reading, **a guess**; slice 1 stops for a try |

Everything not marked *decided* or *adopted* is a proposal: the builder may change numbers if a look or a measurement says so,
and notes why here.

## The picture

Dusk, 100, an open stretch. On your left, past the oncoming cars, a line of masts swings in from the fields until it runs beside the
road. In your mirror there is a light. It grows, and then the windows come: a long yellow train, lit inside, gaining on you by
the length of a car every half second. For a quarter of a minute it is beside you. Then its two red lamps draw ahead, the track bends
away, and the road is just the road again.

## Baseline

There is no railway in the game. Measured 2026-12-24 at `e9d18ee`, three lanes, 59 gaps between junctions, seeds 1–3:

- **At a junction there is no room.** The crossing road runs to 296 m either side (`ARM_END`), and the player can drive it. Its
  embankment and roundabouts fill the first 136 m.
- **Between junctions there is.** They are 3.1–5.9 km apart, 4.5 km as a median. A track that passes the bridges at 320 m and
  swings in to 50 m stays within 100 m of the road for 1.4–3.6 km, 2.3 km as a median.
- **Not every gap will do.** 28 of the 59 have a viaduct in between, whose embankment is in the way. In 22% of all cases the swing and
  the road's own bend together are tighter than 1,000 m, too tight for 140. That leaves about 4 in 10 gaps: a stretch every 9 km or so,
  at most about 30 km apart. The first is at km 6.2.
- **The left is free.** Distribution centres stand almost only on the right; none stood on the left in these 59 gaps.

## Rules

- **Looks and sound only.** Traffic, bot, journal and signs give the same results.
- **The track is always there; only the timing is arranged.** Nothing appears or vanishes in view.
- **A train never changes speed for you.** Once set, it runs on whatever you do.
- **Deterministic:** the track follows from the junctions and the road's salt; the train from the sim's clock and your own drive.
- Readable: no mast, wire or train lamp can be taken for a road sign or a car's lamp.
- No operator's name or logo on the train.
- **Budgets:** at most 40 more draw calls and 0.15 M triangles with a train in view, inside F-68's limits (1,000 calls, 1.5 M), and at
  most 5% more frame time.

## Slice 1: the track and the train

### Step 1. Where it runs (*built*)

New file `src/rail.js`, with no rendering code in it.

- `railStretch(b)`: whether the gap between junctions b and b+1 has a railway. It has one when there is no viaduct, split zone or distribution
  centre on the left in it, and no bend under 1,000 m.
- `railAt(stretch, s)`: how far left of the middle the track lies. 320 m at the first bridge, a smooth swing of 1.5 km to 50 m
  (at most 40% of the gap), and the same way back.
- **It never crosses a side road**, because it passes beyond the end of the crossing road. Past the two bridges it bends away further, to about 900 m,
  and ends there behind a line of trees.
- Distances along the track are measured on the track itself, so the train's speed is right in bends too.

### Step 2. The track (*built*)

- Two tracks on a low ballast bed, about 0.6 m above the field, with a ditch on the field side. Sleepers and ballast are a texture.
- Masts with an arm over each track every 60 m, and one contact wire per track that you can just see. They make your speed readable.
- It follows the ground of `landY` (F-68). The left side is open land along the whole near part: no bank, belt or noise wall between you and the
  track. The right side may be enclosed. Farms, trees and turbines keep 25 m away from it.
- No level crossing, station or signal.

### Step 3. The train (*built*)

- An intercity of eight coaches, about 200 m, our own model: yellow with dark blue, a rounded nose, doors, and a long row of windows.
- **The windows are the train.** Warm light at dusk, at night and in rain, with seats and a few people as dark shapes, each coach a little
  different. By day they are dark glass that mirrors the sky.
- Two white lamps and one above at the front, two red ones at the back. At night the windows throw a faint moving light on the ballast and grass.
- Coaches follow the track's bend. Drawn as one instanced coach and one head.
- **It runs on the right-hand track in its own direction**, so the one going your way is on the track nearest to you.

### Step 4. The meeting (*built*)

- The train runs at a steady **140**. It is planned to draw level with you at 45% of the gap, where the track is close.
- It is planned again and again for your speed at that moment **as long as it is out of sight**: over 700 m from you in a straight line. The mirrors
  draw to 650 m. Then it is set for good.
- Faster than 140, the same sum puts it ahead of you: you catch up with it.
- If you change speed after that, the meeting shifts and may happen further off. That is right.
- **Standing still or creeping beside the track:** when a train has gone and you are still there, the next one comes after 4 to 7 minutes.
- Turned round on the other carriageway (F-65), your direction counts.
- A reset, or starting in the middle of a stretch, plans one from out of sight as well.

Tried in a small model of these rules, with a gap of 4.5 km:

| You drive | Level with you at | Beside you |
|---|---|---|
| 80 | 50 m aside | 12 s |
| 100 | 50 m aside | 18 s |
| 120 | 50 m aside | 36 s |
| 130 | 50 m aside | 62 s |
| 150 | 50 m aside, you pass it | 56 s |
| 100, speeding up to 110 after it is set | 50 m aside, 700 m later | 24 s |
| 100, then stuck in a jam at 1 km | 112 m aside | passes you by |

Gaps of 3.1 and 5.9 km gave the same at steady speeds.

**Stop here for the user to try.** The answer changes how often and how close trains run, so do slice 2 after it: the play item blocks.

### What slice 1 changed from the plan

- **The track stays between the crossing roads; it does not pass their ends.** Since F-31 those roads go on forever as N-roads, so a track
  at 320 m by the bridges would cross every one, and leaving out those gaps would have left none. It comes out of a wood about 900 m out on the
  left, curves in (1,150 m) to 50 m, runs beside you, and curves out into another wood. It keeps 215 m or more from every N-road.
- **A stretch every 12 km or so, not 9** (8 without splits), near you for about 2 km, not 2.3. The baseline had not counted the split zones, which touch 40
  of 60 gaps. So the track takes the longest free part of a gap and may pass behind the end of a viaduct. With the default seed the first
  one is at km 17.4, about ten minutes' drive; `?rail=1` puts you there.
- **"Out of sight" means in the wood**, not just over 700 m away: the train is moved only while the trees hide all of it, and is set for good when its
  nose reaches the edge. `railtest` holds that to 650 m or more from you.
- **The meeting is at 45% of the near part**, not of the gap: the gap's own 45% can lie where the track is still far out.
- The headless tools have no railway at all: only the browser makes one, so nothing in the sim can depend on it.
- No farm road crosses the track: they are left out along it. The crossing N-roads do not touch it.
- Beside you, as measured by `railtest`: 12 s at 80, 18 at 100, 36 at 120, 74 at 130, 55 at 150 (you pass it), 24 at 170. From 100 to 110 after
  it is set: 24–27 s, still 50 m aside.
- **Measured 2026-12-29:** with the train beside you about 19 more draw calls and 0.04 M more triangles a frame than before the railway, mirrors
  included. Frame time: the train 0.2 ms, the whole railway 0.3 ms, on 7.4 ms (3% and 4%), by switching them on and off within one page;
  separate `perf` runs differ by more than that. `perf` has the cases `railway empty` and `railway train`.
- The sim tools print the same as before. `roundabout` fails on seed 1, and did so before this build: F-85.

For slice 2: `RailTraffic.on` holds one planned train per stretch and `seen()` gives the ones to draw; oncoming trains need a second list
there and the far track (`dir` −1 already runs on it). `RailView` has room for two trains at once.

## Slice 2: sound and the other trains

### Step 5. The sound (*built*)

- A low hum that rises, wheels over the joints, and air. Made by code, placed where the train is, along its whole length.
- In the cockpit it stays below your own tyres. In a standing queue you hear it well.
- No horn.

### Step 6. Trains the other way, and freight (*built*)

- Oncoming trains follow a plain timetable, four an hour, so you see one on about one stretch in three. They flash past in seconds.
- At night, now and then, a freight train instead: one locomotive and a long dark row of containers and tank wagons at 95. Going your way at
  100, you slowly overtake it.
- The arranged train is always the intercity by day; at night one in five is freight, planned with its own speed.

### How slice 2 works, and what changed from the plan

- **Timetable:** `RailTraffic.timetable`, four an hour each way by the sim's clock, each stretch with its own minute. Only the trains against
  your direction are put on; the ones your way make room for the arranged train. When you turn round, no train goes onto a track within
  800 m of another: the arranged one waits in its wood, one of the timetable is cancelled. `railtest` holds 600 m.
- Trains run from 3.5 km before a stretch (was 2.5), further than the track is drawn, so one that is already halfway does not appear in view.
- **Measured:** a train the other way on 29% of the stretches; it passes you on the near part on 8%.
- **Freight** is 404 m: a locomotive and 24 wagons. It is longer than its wood; what is still in there is simply not drawn, as with the intercity.
  Among the trains the other way it is one in five at night too. At 100 it stays beside you for most of the near part (82–126 s), at 120 57 s,
  at 130 41 s.
- **Sound:** `heard` in `rail.js` works out how loud and which way, over the whole length, for its front, middle and rear; `audio.js` makes the
  hum, the rolling, the joints and the air, and shifts the pitch as it passes. Two trains at once at most.
- **Measured in dB(A)** (`npm run railsound`, new): in the cockpit at 100 your car −42, the train −47 at its loudest; at 80 −44 and −47; standing
  still −58 and −47. These hold for today's tyre sound: when the recordings of F-69 (Q-44) come in, run it again and set `TRAIN_IN`.
- **Budgets,** `npm run perf -- railway`, one sitting: 12 more draw calls with the intercity beside you and 16 with the freight train, at most 0.03 M
  more triangles. Median frame 6.8 ms without a train, 7.2 and 7.1 with one: about the 5% allowed, and separate runs differ by that much.
- **The freight train shines faintly at night** in its loads' own colours (`uSheen`): on a first drive it was black on black, not to be seen at all
  from your seat.
- `?rail=freight` starts you at night before the first stretch with a freight train.

## Edge cases

- Time of day, rain or world switched in mid-drive: lamps and windows follow at once.
- Rain at night: haze hides the far part of the track. The train comes out of it as a glow.
- Mirrors: the train is in them from 650 m, and must not pop up there as a bright dot. Fade its lamps in over the last 50 m.
- The player leaves at a junction and drives over the field: the track has no collision in this build, as trees have none.
- Pause and a tab in the background: the train stands still with the sim.
- The promised world: the same track and train.
- The land's far tree lines and landmarks (F-68) must not stand on the track.

## How we'll know

After each slice:

- The full check from `AGENTS.md`, with the sim tools printing the same as before. Run independent tools side by side, but never
  next to `perf`.
- New `tools/railtest.js` (`npm run railtest`), headless and under a minute, over 59 gaps and three seeds: no bend under 1,000 m; the track is at least 300 m out
  at every bridge; it clears every viaduct, split, estate, farm and turbine; the meetings in the table come out within 100 m and 3 s; the train is over 650 m away
  whenever it is moved; its speed never changes after that; same drive, same train.
- `npm run perf -- cockpit` with and without a train in view, same sitting.
- `node tools/lookshots.js`, extended with the train beside you at dusk, at night, by day and in rain, plus the mirror shot. Beside them:
  `docs/media/future/train.jpg`.

**Try it (slice 1):** `npm run dev -- --open "/?rail=1"`, a new switch that starts you 1.5 km before a stretch. Dusk, 100, cruise control on. Look left and in the
mirror. Then once more at night, at 120. Did it feel like luck, or like something set up for you?

**Try it (slice 2):** the same at night with the sound on, and once standing still beside the track. For the freight train: `/?rail=freight`.

## Not doing

- By timetable only: you would almost never see it.
- A train that matches your speed to stay beside you.

## Needs first

- **F-68 slice 1 (Q-39):** the open land, `landY`, the haze and the trees.
- Not at the same time as the N-road (Q-23) or the wet road (Q-45): all of them change `src/scenery.js` or its neighbours. If the N-road has made the side
  roads longer than 296 m, move the track's 320 m with it, or leave out those gaps.

## Not in this build

- Level crossings with bells and barriers, and railway bridges over or under the motorway: they need the side roads' traffic to stop.
- Stations, signals, a train standing still, graffiti.
- The future's rail (F-48), for which this is the present-day twin.
- Hitting a train: with the crash (F-70).
