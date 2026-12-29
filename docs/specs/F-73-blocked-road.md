# F-73: Traffic that deals with a blocked road (spec)

Date: 2026-12-29. Status: ready to build, in two slices. Backlog: F-73. Builds on F-72 (built 2026-12-28: cars see the whole of a car
standing across the road).

## Why

From the user's own drive of 2026-12-28: turning round in the middle of an N-road, the cars stopped and then did nothing, for ever. They
should wait, flash, honk when it takes long, give you room, and steer round you when that is the way out. How soon differs per driver.

**The picture.** You stand across an N-road. A car comes from each side. The oncoming driver sees you turning, stops early and flashes: go
ahead. You take your time in reverse, and nobody minds. But if you just stand there, the first driver creeps up, flashes, and later gives a
short honk. Stand in your own lane instead, and the first driver looks, indicates, steers round you and drives on. The next one follows when
the other side is free.

## What was decided

The user agreed to all of these on 2026-12-29 (*decided*):

- Patience only runs down while you stand still. Someone who is visibly turning gets time.
- It builds up in steps: wait, creep up, flash, short honk, later a longer one. Only the first car or two do this, never a choir.
- Patience per driver: the table in step 1.2.
- When you are fully across and stay there, they wait and honk now and then. Nobody goes through the verge.
- Steering round over the middle line: almost everyone after a while, the patser almost at once, lorries only with a long clear view.
- Oncoming drivers stop early and flash you to go ahead when you are turning.
- Backing up only to give you room, a few metres, if there is space behind. Traffic never turns round.
- N-road only.
- Extras, all kept: a thank-you flash, your own flash or horn as "go ahead", night manners, a test scenario.

**Where the numbers come from.** The seconds are guesses that the user found right on paper. The distances in slice 2 were calculated (2.2).
Everything else marked *proposal* is mine.

## Baseline: what the code does now

- `src/nroad.js`, class `LiveEdge`: one road with two `Traffic` objects, `tr[1]` and `tr[-1]`, one lane each. `tr.control(veh)` returns the
  most a driver may accelerate now; `Traffic.step` takes the lowest of that and its own wish.
- `NroadNet.step(dt, p, jts)`: your own direction gets `p.proxy` as a car to follow, the other direction gets a phantom obstacle in
  `tr.phantoms` when you stick out over the middle. Cars stop about 2 m from you.
- Frames: `veh.u` grows in the driving direction; road position is `s = tr.dir * veh.u`. `veh.latLocal` is metres to the **right** of the
  road's middle as that driver sees it; the lane's middle is `edge.C.off`. For you, seen by direction `dir`: `x = dir * p.lat`. Your reach
  is `p.halfAcross` across the road and `p.alongLen` along it, at your real angle (F-72).
- `Traffic.step` clamps `v` at 0, so no car can reverse by itself.
- `NroadNet.eachCar(fn)` gives every car with its pose; the drawing (`src/roundaboutView.js`, `drawCar`), the sound, contact
  (`bodiesNear`) and the tools all use it.
- `Tee` in `src/nroad.js` is the example to copy for cars that leave a lane, follow a path of their own and come back: `release`, its own
  list, `adopt`, and phantoms so that the others see them.
- `npm run turnround` passes in 8 s on 2026-12-29.

---

## Slice 1: waiting, flashing, honking, making room

### 1.1 Files

| File | Change |
|---|---|
| `src/blocked.js` | **new**, no Three.js: when you block a road, each driver's patience, what the first drivers do |
| `src/archetypes.js` | a `patience: [from, to]` field per archetype, and `patienceOf(veh)` |
| `src/config.js` | a `blockedRoad` block with every number below that is not per archetype |
| `src/nroad.js` | `LiveEdge` owns one `BlockedRoad`; `control` and `NroadNet.step` call it |
| `src/audio.js` | `carHorn(...)` |
| `src/main.js` | plays the honks, writes the journal event |
| `src/trafficView.js`, `src/roundaboutView.js` | the flash and the reversing lamp |
| `src/scenarios.js`, `src/session.js`, `src/main.js` | the scenario `blocked` |
| `tools/blocked.js`, `package.json`, `README.md` | the check, `npm run blocked` |

**Do not touch** `src/traffic.js`, `src/player.js` or `src/roundabout.js`. The motorway must stay the same to the last digit.
**Random numbers:** never call `tr.rng()` or `Math.random()` for any of this. Draw from the car's own seed, as `wetHabits` in
`src/archetypes.js` does: `mulberry32((veh.seed ^ 0xb10c4ed) >>> 0)`.

### 1.2 Patience

`patienceOf(veh)` returns `{ honkS, never, thanks, courteous }` and is worked out once per car (keep it on `veh.patience`). `honkS` is the
number of seconds until the first honk. Use `veh.drives`, not `veh.persona`: a car that only looks the part drives like anyone.

| Driver | `honkS` |
|---|---|
| `patser` | 3.5–4.5 |
| `whitevan`, `leasebak` | 6–8 |
| ordinary car or van (`veh.drives` null) | 12–15 |
| `family`, `ev`, and types `truck` and `caravan` | 18–22 |
| `pensioner`, `sok` | 28–34, and half of them never honk (`never: true`) |

- `thanks`: true for 40% of drivers, never for a patser.
- `courteous`: `veh.coop` is true and `veh.drives` is not `patser` or `leasebak`.

### 1.3 When you block a road

`BlockedRoad` works for one `LiveEdge`. Each traffic step it decides for each direction whether you block it. You do when all of these hold:

1. You are on this edge, not on a ring (`p.drive && p.drive.ring`), and `edge.nodeAt(p.s, 80)` is null. Waiting at a junction is not
   blocking a road.
2. With `x = dir * p.lat` and `hw = p.halfAcross`: `x + hw > 0.15 && x - hw < C.half`. You are in that direction's half.
3. `|p.v| < 15 km/h`.
4. You are not simply in a queue: no car of your own direction stands or drives within 25 m ahead of you, or your angle to the road is over 30°.

Three words used below:

- **across**: your angle to the road, 0 to 90°, is over 20°.
- **turning**: across, and you moved faster than 0.5 m/s at some moment in the last 3 s.
- **standing**: `|p.v| < 0.5 m/s` for at least 1 s.

`dir0` is the direction you drove when the blocking began (`p.dir` flips halfway through a turn). It stays until you no longer block either half.

### 1.4 The first drivers

Per direction, the **first** car is the nearest one that still has you ahead: `gap = dir * p.s - veh.u - (veh.len + p.alongLen) / 2`, with
`-1 < gap < 60`. The **second** is the next one behind it. State lives in `veh.blk`, made when a car becomes first or second and removed when
the road is free.

The clock `blk.t` runs only while the car itself is slower than 0.5 m/s **and** you are standing. It pauses while you move. It is set to 0
when the road is free. With `P = honkS`:

| `blk.t` | The first driver |
|---|---|
| 0 | stands 6 m from you (`holdM`) |
| 0.4 P | creeps up to 4 m, at no more than 4 km/h |
| 0.6 P | flashes twice |
| P | a short honk, 0.25 s |
| 2 P, and then every 2 P but at least 15 s apart | a longer honk, 0.9 s |

- **The second driver** does one thing only: a flash at 1.5 P and a short honk at 2.5 P, once each. Nobody behind that does anything.
- **`never`:** a flash wherever the table says honk.
- **Never a choir:** at least 1.5 s between any two honks on the road, both directions together. A honk that comes too soon waits its turn.
- **Turning again:** once you move, no honk or flash starts.
- **Holding the distance:** in `control`, for the first car, take the lowest of the present answer and `brakeTo(veh.v, 0, gap - holdM, 2.2)`.
  A car that is already closer than `holdM` when you begin to block does nothing extra. Never use this to brake harder than `Traffic` itself
  would: `brakeTo` gives at most 6 m/s².

### 1.5 The oncoming driver who lets you go

- For the direction `-dir0`, while you are **turning**: a `courteous` first car that is still over 25 m away stops 15 m from you instead of 6.
  When it is slower than 5 km/h it flashes twice, once per time you block the road.
- It stays at 15 m while you are turning. When its clock reaches 0.4 P it creeps up like the others.

### 1.6 Backing up to give you room

- **When:** you are turning, your nose or tail is within 3 m of the first car's box, and it stands still. Measure with your four corners in
  the car's frame, not with `gap`.
- **Space:** the car behind it stands over 1.5 m away. It backs at 1.2 m/s, for at most 4 m, and stops 1.5 m from the car behind or when you
  are 5 m away. Lorries and caravans never back up.
- **How:** `control` returns `-9` for that car, so `Traffic` holds it at 0. After `tr.step`, `BlockedRoad` lowers `veh.u` by `1.2 * dt` and
  sets `veh.brake = false`, `veh.backing = true`. Start 0.6 s after the wish begins (the driver finds reverse).
- Once per time you block the road. After it the car holds its place until you are out of its half or its clock reaches 0.4 P.

### 1.7 Out of the way

- When you no longer block a car's half, it drives on by itself: remove `blk`, and `Traffic` does the rest.
- **Thank-you** (*extra*): the first car, if `thanks`, if it stood for 5 s or more and never honked, flashes once 1 s after you are out of the way.

### 1.8 Night manners (*extra*)

At night (`net.night`) half the drivers who would honk flash instead, by their seed. The other half honk at 1.5 times their `honkS`.

### 1.9 What you see and hear

Every signal goes into `net.signals`, a list of `{ kind: 'flash' | 'honk', car, long }`. `main.js` empties it every frame; the tools read it.

- **Flash:** `veh.beamT` counts down. Two flashes are 0.18 s on, 0.14 s off, 0.18 s on. In `drawCar` pass `flash: true` in `st` while the lamp
  is on. In `TrafficView.glowPart`, `case 'head'`: with `st.flash` skip the running-light `continue`, use size 1.3 and intensity 6 at night, 0.8
  and 3.2 by day, and skip the dipped-beam block as `st.high` does.
- **Reversing lamp:** with `st.rev` (`veh.backing`), `case 'tail'` draws the lamp with `e.pos.x < 0` in white (`1, 1, 0.95`), size 0.4,
  intensity 1.4, by day too. The other lamp stays as it is.
- **Horn:** `audio.carHorn({ x, z, long, heavy, seed })`, with `x, z` from the camera as in the `near` list in `main.js`. Two square tones
  through a band-pass, copied from `AudioEngine.horn`, through a panner set as in the `voices`. Base tone 380–480 Hz by seed and the second
  1.19 times that; for `truck` 210 and 262 Hz. Peak gain **0.09**: your own horn has 0.11, and no sound may startle. Ramp up in 15 ms, down
  in 40 ms. Stop and disconnect the nodes afterwards. Silent when muted, when paused, and beyond 150 m.
- **Journal:** `journal.event('honked', { id, who: veh.drives || veh.type, long })`.

### 1.10 The scenario `blocked` (*extra*)

`?scenario=blocked`: you stand across an N-road by day, and a car comes from each side.

- In `src/scenarios.js` copy `nroad`, with `title`, `about` and one more field: `onNroad: { s: 1100, across: true }`.
- In `src/session.js` add `startOnNroad(sim, opt)`, exported. It calls `placeOnNroad(sim, { s: opt.s, kmh: 0 })`, switches cruise control off
  and, with `across`, puts you across the middle as `stand()` in `tools/turnround.js` does. Then it removes the cars within 160 m and
  inserts two per direction at 95 and 125 m, as `setUp()` there does.
- Call it at the end of `createSim`, and in `main.js` where the start click runs `startScenario()` and in its `case 'Backspace'`, which
  restarts the scenario. On a restart while you are away on an N-road, call `sim.net.goHome(player)` first. Set `traffic = sim.traffic` after it and call
  `updateScenery(999)`, as `__game.nroad` does.

### 1.11 How we'll know

`npm run blocked` (`tools/blocked.js`), headless, copied from the structure of `tools/turnround.js`, seeds 1–3, under 60 s. It fails when one of
these is not true:

1. **Order:** standing across for 60 s, each first car does wait, creep, flash, honk in that order, at the times of 1.4 to within 0.3 s.
2. **Per driver:** with the first car forced to each archetype (`insertAt(..., { persona })`), its first honk falls in the range of 1.2.
3. **No choir:** never two honks within 1.5 s, and never one from a third car.
4. **Patience:** a turn with `turnKeys` in the time `turnround` takes gets no honk at all, on any seed, in either direction.
5. **Courtesy:** in such a turn a courteous oncoming car that was over 25 m away stops at 13–17 m and flashes once.
6. **Room:** with the first car placed 2 m from your nose and nobody behind it, it backs up 1–4 m. With a car 1 m behind it, it stays.
7. **Night:** over 40 seeds of drivers, about half as many honk as by day (40–60%).
8. **Junctions:** standing for 60 s at the give-way line of a roundabout gives no signal at all.
9. **Contact:** 0 collisions, 0 cars inside yours, and no car that you do not block ever slows down more than it does today.

Also: `turnround`, `nroads` and `junction` still pass, and `simtest` and `personas` print exactly what they did before.

**Look at it:** stills of the flash by day and at night and of the reversing lamp, from the driver's seat, before handing over.
**Clip:** `node tools/clip.js blocked 25 cockpit off --reel=blocked`.

**Try it:** `npm run dev -- --open "/?scenario=blocked"`, sound on. You stand across the road. First do nothing for a minute: do the flash and
the honk come when you'd expect them, and are they too many or too few? Press Backspace, and turn round at your own pace: does anyone
honk while you are clearly busy, and does the oncoming driver let you go?

**Stop here for the user to try.** The answer changes what comes next: the seconds of 1.2 also decide when they steer round you.

---

## Slice 2: steering round you

### 2.1 When there is a way round

Work it out per direction for the first car, only while you are **standing**, with `x`, `hw` and `C` as in 1.3 and `w = veh.width`:

- **On the right,** within its own half: the car's middle may be from `x + hw + 0.5 + w/2` to `C.half - 0.2 - w/2`.
- **On the left,** over the middle: from `-C.half + 0.2 + w/2` to `x - hw - 0.5 - w/2`.

A range that is empty is no way round. Prefer the right. The target `T` is the value in the range nearest to `C.off` (right) or `-C.off`
(left). If you are fully across, both are empty and slice 1 goes on as it is: nobody uses the verge.

### 2.2 The path

A path in `u`, as metres to the right of the road's middle:

- `out`: from `C.off` to `T` over `L = sqrt(6 * |C.off - T| * R)` metres, with the smooth step `x²(3 - 2x)`;
- `along`: at `T` until the car's tail is 2 m past you;
- `back`: to `C.off` over the same `L`.

`R` is the turning radius: 6 m for a car, 7 for a van or caravan, 11 for a rigid lorry, 9 for an articulated one. The heading follows from the
slope: `yaw - Math.atan(dlat/du)`, with the sign that `exitIn` in `src/roundabout.js` uses.

Calculated with 30 cm of air around a car parked in its lane, the smallest gap from nose to tail from which this works:

| | N-80 | N-minor |
|---|---|---|
| car | 4.75 m | 5.25 m |
| van | 4.75 m | 6 m |
| rigid lorry | 5.75 m | 9.25 m |
| articulated lorry, caravan | 2 m | 5.5 m |

So **when there is a way round, the first car holds 7 m** (`passHoldM`) instead of 6, **and a lorry or caravan 10 m**, and they do not creep up.
A car that already stands closer than the table backs up to 7 m by the rules of 1.6, if there is space behind it (*proposal*). If there is
not, it waits and goes through the steps of 1.4.

### 2.3 When a driver goes

`goS`, on the clock of 1.4, before the flash and the honk of that driver would come:

- patser: 1.5–3 s; everyone else: `0.55 * honkS`.
- **You wave them on** (*extra*): a flash or the horn from you while you stand sets `goS` of the first car in both directions to its present
  clock + 1 s. Add `net.goAhead(p)` and call it in `holdFlash` (`src/session.js`) and at the horn press in `main.js`, only when `net.away`.
  What the horn and flash already do stays.

**The other side must be free.** Only for a path with `T - w/2 < 0.1`. Let `tPass = (path length + veh.len) / 5 + 1` seconds. No car of the other
direction may be inside the path's stretch, and none may reach it within `tPass + margin`, at its present speed or 80% of the limit, whichever
is higher. `margin` is 2 s for a patser, 3 s for others, 6 s for a lorry or caravan. Look at `edge` only up to where it is simulated (`lo`, `hi`): if
that is nearer than the time needed, a lorry does not go. Nobody goes within 100 m of a node (`edge.nodeAt(s, 100)`), counted over the whole path.

A driver who cannot go yet waits on, with the steps of 1.4. At `goS` with a free road it indicates for 1.2 s, checks again, and goes.

### 2.4 Driving round

- The car leaves `tr.vehicles` and goes to `BlockedRoad.passing`, as `Tee.begin` does with `release`. It drives at 18 km/h, a lorry at 12,
  pulling away and braking with the formula in `Tee.step`, behind any car in front of it: another one passing, or the last of its own lane beyond you.
- **Indicator:** left (−1) until it is alongside you, right (+1) from when `back` begins. For a path on the right the other way round.
- **Others see it.** As long as it is passing, push one phantom into the other direction's `tr.phantoms`, standing still, that covers the path from
  the car's tail to the end of `back`, so an oncoming car stops before the whole stretch and never nose to nose. Its own lane behind it gets a
  phantom at its place until it is over the middle. Copy the object that `Link.push` builds. `NroadNet.step` empties `phantoms` first, so push after that.
- **You move while it passes:** before its nose is level with your tail, it brakes and waits as soon as you move faster than 0.5 m/s. It goes on when you
  stand again or its path is free. At every step it tests its boxes 1.5 m further than its braking distance against your box with 0.3 m added all
  round, and brakes if they touch. Move `touch` from `tools/lib/boxes.js` to `src/blocked.js` and let the tools import it from there.
- **Back in the lane:** at the end of the path `tr.adopt(car, s)`. `adopt` needs `lane` 0 and leaves `v` alone.
- **One by one:** the next car becomes first and drives up to its 7 m. It has its own `goS`, but counts from half of it: it saw how it is done. It
  does not start before the one ahead has its tail past your nose.
- `eachCar` must give the passing cars too, with their path pose and `tr` = null, so drawing, sound and contact work. `LiveEdge.drop()` and
  `count()` must include them, and `setRange` must not lose them.

### 2.5 How we'll know

More parts in `npm run blocked`, seeds 1–3, N-80 and N-minor (`path: ['minor']`), under 90 s in total:

1. **Parked in your lane** for 120 s at the normal density: at least 3 cars get past, and everyone who had room and a free road went.
2. **Room:** no box ever comes within 0.25 m of yours, and no body is more than 0.2 m outside the asphalt.
3. **Oncoming:** no oncoming car brakes harder than 3 m/s² for a passing car, and none ever stands nose to nose with one for over 10 s.
4. **Types:** every type in `src/variants.js` from `hatch` to `caravan` gets round on both road classes, from its hold distance.
5. **Smooth:** a passing car's sideways speed never jumps by more than 0.4 m/s in a step, and its place never by more than its speed allows, also when it
   leaves and joins the lane.
6. **Fully across:** nobody goes round, and slice 1's checks still hold.
7. **You drive off** at five moments of the pass: 0 collisions, and every car is back in its lane within 30 s.
8. **Wave:** a flash from you brings the first car's start to 1–4 s later when the other side is free.
9. **Nothing lost:** the number of cars is the same before and after each pass.

The other checks as in 1.11, plus the full check in `AGENTS.md`.

**Clip:** a second scenario `blocked-lane`, the same with `across: false`: `node tools/clip.js blocked-lane 30 chase off --reel=blocked-round`.

**Try it:** `npm run dev -- --open "/?scenario=blocked-lane"`. You stand in your own lane. Look in the mirror: does the first car wait a believable time,
indicate, and pass you with enough room? Flash once: does it take that as "go ahead"? Then drive off while one is beside you.

---

## Build notes

- **Slice 1** is one commit per part: patience and the steps (1.2–1.5, 1.8), backing up and thanks (1.6, 1.7), what you see and hear (1.9), the
  scenario (1.10). The check grows with each part.
- **Stop and ask** if a check can only pass by changing `src/traffic.js`, `src/player.js` or `src/roundabout.js`, or by widening a number in 1.11 or 2.5.
- No mockup: nothing new is drawn. The flash and the reversing lamp are lamps the cars have, with their sizes in 1.9.

## Needs first

Nothing. F-72, `placeOnNroad`, `brakeTo`, `bodyBoxes`, `turnKeys` and `Tee` all exist (checked 2026-12-29). Slice 2 needs slice 1 built and played.

## Not in this build

- The motorway: cars can change lane round you there, and a standstill belongs with the crash's story (F-74).
- Passing through the verge, or traffic that turns round.
- Drivers who get out, shout or gesture.
- Cyclists and the parallel road's users: they keep doing what they do.
- Whole queues that back up to make room.
- A recorded horn (F-69 keeps that open).
