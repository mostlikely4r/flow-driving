# F-70: a crash that convinces

Status: test built 2026-12-28 (Q-46), passed by the user the same day (P-20). The game build: [F-70-crash-game.md](F-70-crash-game.md). Specced 2026-12-24. This plan builds **a throwaway test only**. The game build gets its own steps after the user
has judged the test.

## Why

- *Decided (user, 2026-12-23):* crashing is not the point, but an unconvincing crash, or a missing one, takes them out of the game.
- *Decided (user, 2026-12-24):* after a heavy crash **the drive ends there**. You sit in the stopped car with the hazards ticking and
  watch the traffic creep past; then the game quietly offers a new drive. No score and no blame.
- *Adopted with the vision (2026-12-24):* rare, short and heavy; the struck car becomes a real body; the cars behind brake and steer round
  it; no slow motion and no damage repair.

Where the premises come from:

| Premise | Source |
|---|---|
| Today's crash feels fake | the user (F-66, 2026-12-10, and the vision) |
| It feels fake because nothing answers: no turning, no damage, no reaction | measured below, and my reading of it |
| A flat sliding model is enough; no rolling over | **a guess**, and what the test is for |
| Bent metal can be done on our own smooth bodies | **a guess**, also tested |

Everything not marked *decided* or *adopted* is a proposal: the builder may change numbers if a look or a measurement says so,
and notes why here.

## The picture

You looked away for a second. The car ahead stands on its brakes. There is a bang you feel more than hear. The bonnet folds up, the
other car turns half round in front of you, both slide on with screaming tyres, and stop. Then nothing. Your hazards
tick. One headlamp shines at the guardrail. Behind you brake lamps come on, a gap opens, and one by one they steer past.

## Baseline

Measured headless on 2026-12-24 at `59be412`: 3 lanes, you in the right lane with 35% throttle, the hit straight from behind.

| Case | You before → after | Other before → after | 8 s later |
|---|---|---|---|
| car ahead at 50 | about 100 → 73 | 50 → 81 | both 73, same lane |
| car ahead at 20 | about 100 → 56 | 20 → 68 | both about 61, same lane |
| lorry ahead at 50 | about 100 → 45 | 50 → 53 | both about 50, same lane |

- **The speeds are fine:** `collide` in `src/player.js` shares momentum by mass (`massOf`).
- **The rest is missing.** A traffic car has a lane and a speed, but no heading of its own to be knocked out of, so it drives on.
  Only your own car can turn a little (`spin`, `vLat`).
- Nothing bends or breaks, nobody puts on hazards, and the traffic treats the car as a slow one.
- Rail and barrier: `hitWall` gives a bounce and a small turn, then you drive on.
- Your view shakes, and there is one noise burst (`crash` in `src/audio.js`).

## Three degrees

Set by how much a car's own speed changes in the hit, whoever caused it:

| Degree | Change of speed | What happens |
|---|---|---|
| Touch | under about 8 km/h | a scrape and a mark; both drive on |
| Knock | 8–25 km/h | pushed off line, a dent; the other puts on the hazards and goes to the shoulder; you can drive on |
| Heavy | over about 25 km/h | both slide and turn until the tyres stop them; the drive ends |

## The test

In `spikes/crash/`, bundled into one page like `spikes/look/build.js` does. It may import the car bodies and helpers from `src/`; the
game never imports from `spikes/`. A flat, straight 600 m of three lanes with a barrier and a rail, by day and in rain.

### Step 1. The sliding model (*built*)

`spikes/crash/body.js`, no Three.js, so it can be checked headless.

- **Each car is a flat rigid body:** place, heading, speed along and across, and turning. Mass from `massOf`, resistance to turning from its length
  and width, four wheels.
- **Tyres hold up to a limit:** about 0.75 of its weight on dry asphalt, 0.5 in rain, 0.35 on grass. Under it the car follows its wheels,
  over it it slides. Wheels brake after a heavy hit.
- **Contact between boxes:** at the corner or side that really touches, with friction along it. The bodies give way, so a hit lasts about a
  tenth of a second and not one frame. Hardly any bounce (0.1).
- An articulated lorry is two bodies with a hinge. A car against it stops nearly dead; the lorry barely turns.
- The barrier and the rail are walls that give a little: the rail more than the concrete.
- Pitch, roll and dip are for the eye only, on springs: the nose dives, the body leans away from the slide.
- Small fixed steps of 1/240 s, the same result every run.

### Step 2. What you see (*built*)

- **Bent metal:** the nearest body's points move inwards where it was hit, by how much it gave way, with folds in bonnet and flank instead of a smooth
  dent. Heavier hits go deeper, to about 40 cm. The cabin never caves in.
- **Lamps** at the hit corner go out. Glass turns white and cracked. A bumper or plate may hang or lie on the road.
- A short cloud of dust and bits; steam from the bonnet after a heavy hit; dark tyre marks where wheels slid.
- **Your own view:** the head is thrown once, with the car, and comes back. No shaking for show. The windscreen may crack in a heavy hit.
- **No people hurt, no blood, no fire.** Drivers sit still behind the glass.

### Step 3. What you hear (*built*)

Made by code for now, in layers: a low thud, the crunch of metal, glass, then tyres. After it everything goes quiet within a second: the engine
stops, and the relay of the hazards remains. Better recordings can come later, through F-69.

### Step 4. The cars behind (*built*)

Simple stand-ins, not the real traffic: a few cars that brake with the reaction times the game uses, stop with a gap, then steer round one at a time where a lane
is free. This only has to show whether the scene is right, not solve it.

### Step 5. The buttons (*built*)

A row of set crashes, each to be watched from the seat, from behind and from the verge, with a restart key and dry or wet:

1. straight into the back of a car 50 slower
2. the same, half a car's width off centre
3. into the back of a lorry
4. a side swipe while changing lane
5. a car clips your rear corner
6. into the barrier at a shallow angle
7. into the rail, then back across the lanes
8. a touch at 5 km/h in a queue
9. free driving, with a car ahead that brakes hard

After a heavy one the ending plays: the hazards, the cars creeping past, and after about 20 seconds, or a key press, a quiet *New drive*.

**Stop here for the user to try.** The answer changes what comes next: the play item blocks.

## How we'll know

- `node spikes/crash/check.js`, headless, under a minute: speed times mass kept within 1% in every hit; nobody gains energy; a car sliding sideways from 80 km/h stops
  in 30–40 m when dry and 45–60 m when wet; nothing passes through a barrier or another car; the same run twice gives the same end; at 1/60 and 1/240 s frames the end
  place differs by less than half a metre.
- Case 1 gives speeds just after the hit within 5 km/h of the table above: that part was right.
- Case 8 must look like nothing much. A touch that turns into a spectacle is as wrong as a fake crash.
- Stills of each case at the hit, one second later and at rest, looked at one by one.
- `npm run build` still passes and no file in `src/` changed.

**Try it:** `node spikes/crash/build.js`, open `spikes/crash/crash.html`, sound on. Do 1, 2, 3 and 8 from the seat, then 9 a few times. Does it make you wince? Does
anything look like a toy? Is the silence afterwards right?

## Built: what differs, and why

- **Heavy starts at 24 km/h, not 25.** Two equal cars with 50 km/h between them each change by about 27, so case 1 sits just above the line.
- **Case 1 comes out at about 72 and 77** where the table has 73 and 81. The table's bounce is 0.16; this plan asks for 0.1.
- **Contact is a force, not an impulse.** The outlines are cut in strips, and the softer one gives way per metre. That gives the length of the hit,
  the turning and the dents from one set of numbers.
- **The rail is soft for its first 40 cm**, then its posts hold (47 cm at 15°, nearly a metre at 45°): softer than that and a car at 45° went through.
- **Dents can go past 40 cm in the model** (a lorry, a wall at right angles). The picture holds back past 35 cm, so the cabin stays whole.
- **Case 7 ends as a knock.** Off the rail and back across the lanes, your car slides but hits nothing hard enough for *heavy*.
- **No airbag is shown.** At these changes of speed a real one would often fire. Left out until the user misses it.
- **Nobody is seen behind the glass:** the game's car windows are painted dark, so there are no drivers to sit still.
- **No sparks:** close to fire, and by day hardly seen.
- **The first hit froze for 0.65 s** while the graphics card made the materials of dust, bits and cracks. The page now plays one crash behind its
  start screen. The game will need the same.

Full check, 2026-12-28, all passed: build 4 s, simtest 13 s, personas 2 s, moments 1 s, bottest 13 s, worldtest 2 s, junction 33 s. `check.js`: 130 checks in
12 s. The review found three small things (stills of case 9, a run at 240 frames, a line missing here); all three are done.

## What it means for the game (direction, not in this build)

- Your car and the cars you hit leave the traffic model for the duration of the crash and come back as standing obstacles.
- The traffic has to stop behind a wreck, zip past it, and the matrix signs react. The closure zip (F-22) and the queue warning (F-23) are the basis.
- In rush hour a crash becomes a cause for the far traffic (F-61), so the people behind you get your jam.
- Only crashes you are part of. The traffic never crashes by itself.
- The bot and every tool keep today's results in drives without a crash.

## Not doing

- Damaged handling, limping to the shoulder yourself after a heavy crash, repairs or insurance.
- Slow motion, replays or a crash score.

## Needs first

F-67's car bodies (`src/carBody.js`, `src/workBody.js`) are in the repo.

## Not in this build

- Anything in `src/`.
- Rolling over, and Rapier or another physics library. If the flat model falls short in the try, that is the next thing to look at.
- Hitting trees, signs or bridge pillars.
- Emergency services: a road inspector's van would be a fine later touch.
