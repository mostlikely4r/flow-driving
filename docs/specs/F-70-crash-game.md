# F-70: a crash that convinces, in the game (spec)

Date: 2026-12-29. Status: slice 1 built, slices 2 and 3 to do. Backlog: F-70. Builds on the test of Q-46 ([F-70-crash.md](F-70-crash.md),
`spikes/crash/`), which the user passed on 2026-12-28 (P-20). What follows a crash (services, red crosses, cleaning up) is F-74.

## Why

- An unconvincing crash, or a missing one, takes the user out of the game (*the user*, 2026-12-23).
- From the user's drive of 2026-12-28: crashes between other cars, ahead of you, belong in the game, so you can practise reacting to one.

**The picture.** Far ahead a car stands on its brakes. The one behind it looked away: a bang, two cars turn, bits fly. Around you hazards come on. You
brake, crawl past the wreck with everyone looking, and drive on. Or it is you who looked away: a bang, silence, the tick of
your hazards, and the traffic creeping by, until the game quietly offers a new drive.

## What was decided

By the user (*decided*, 2026-12-24 and 2026-12-29):

- After your own heavy crash the drive ends there, also when it was not your fault. No score, no blame, no slow motion.
- A wreck is a plain obstacle for now. No red crosses.
- Motorway only. Your own crash is built before the crash ahead.
- A crash ahead happens about once per two hours of driving, and a key calls one up.
- A menu toggle prevents crashes caused by the traffic, so you can have a good drive. It never protects you from your own bad driving.
- Extras, all kept, marked *extra* below: hazards near a crash, slowing down to look, the journal record, a scenario.

Everything else is a *proposal*: numbers may change when a check or a look says so, with a note here. In slice 3 they may not: stop and ask.

## Baseline

- `Player.collide` in `src/player.js` shares speed by mass; both cars drive on. `hitWall` does the rail and barrier.
- `Traffic` never tests its cars against each other. A car has a lane and a speed, no heading of its own.
- The sliding model, dents, debris, sound and view exist in `spikes/crash/` and are judged good.

**Measured 2026-12-29: a standing wreck in today's traffic** (throwaway probe; 3 lanes, 3 seeds, 4 minutes, a 12 m block from the start, density 10 and 18):

| Lanes blocked | Plain obstacle: cars a minute | Plain: overlaps | As a closure: cars a minute | Closure: overlaps |
|---|---|---|---|---|
| right | 32 / 46 | 0 | 36 / 46 | 0 |
| middle | 35 / 45 | 0 | 37 / 43 | 0 |
| left | 35 / 44 | 0 | 38 / 44 | 5 |
| right + middle | 21 / 25 | 0 | 21 / 22 | 0 |
| middle + left | 16 / 22 | 0 | 18 / 20 | 4 |

So a plain obstacle is safe. The weak spot: with two lanes blocked a car stood still for 228 of the 240 s, and up to 190 s
behind one blocked lane at density 18. The cause is not known. Hard brakes: at most 1 per case as a plain obstacle.

**The user's drives:** three hits in the saved journals look heavy (170, 105 and 49 km/h to nothing). After two of them the drive stopped within seconds.

---

## Slice 1: your own crash (`strong`)

### 1.1 Files · *built*

| File | Change |
|---|---|
| `src/crashBody.js` | **moved** from `spikes/crash/body.js`; the spike imports it from here, so its `check.js` keeps guarding it |
| `src/crash.js` | **new**, no Three.js: the `Crash` class of 1.2, the degrees, whose mistake it was |
| `src/crashView.js` | **new**: dents, debris, marks, steam, cracked glass, from the spike's `deform.js`, `debris.js` and `seat.js` |
| `src/audio.js` | the crash sound, from the spike's `sound.js`; today's `crash()` stays for a touch |
| `src/player.js`, `src/session.js`, `src/traffic.js` | hand over to the crash, step it, see its bodies as obstacles |
| `src/main.js`, `index.html`, `src/hud.js` | view, ending, *New drive* |
| `tools/crash.js`, `package.json`, `README.md` | the check, `npm run crash` |

### 1.2 The handover · *built*

1. `sim.crash` is null until something happens. `Crash` offers `takePlayer()`, `takeCar(veh)`, `step(dt)`, `clear()`, and the
   fields `cars` (each with `veh` or `me`, its bodies, `state`: `slide`, `knock`, `wreck`) and `ended`. Slice 3 uses the same functions.
2. **When:** a hit of yours that would change either car's speed by 8 km/h or more (knock) starts it, from the moment before contact, with the
   place, heading and speeds they had. Under 8 km/h today's contact stays as it is. A rail, the barrier, the split's cushion and a closure's
   arrow-board truck count as well.
3. **Where:** on the main carriageway in your own direction. On ramps, exits, bridges, N-roads, roundabouts and the other carriageway today's
   contact stays.
4. **Frame:** the crash runs in the road's own frame, straightened: along = `s`, across = `lat`. The barrier and rail are then straight walls. Turn it back into
   the world with `road.sample`, height included.
5. The cars leave `traffic.vehicles` while they slide. Any other car that touches a crash body at 8 km/h difference or more is taken too.
6. **Degrees** as in the test: knock 8 km/h, heavy 24 km/h. A knocked traffic car puts on its hazards and goes to the hard shoulder; when it stands there it stays.
   After a knock you get your own car back as soon as it no longer slides, with its dents and no change in how it drives.
7. **For the traffic** each body is an obstacle in every lane it touches, with its own speed, for as long as it is there. Build it like `obs` in `addClosure`, pushed in
   `buildLanes`. Do not add a closure: that removes cars in sight.
8. A wreck disappears only when it is out of sight: `rangeBehind + 400` m behind you, as closures do.

### 1.3 Whose mistake · *built*

`yours(hit)` is worked out for every hit you are in, and written to the journal. It is **yours** when one of these is true:

- you hit a wall, a cushion, an arrow-board truck or a standing car or wreck;
- you ran into the back of something: the contact is at your front and you were the faster one;
- in the 3 s before, you came into that car's lane (`lanesOcc` gained it);
- in the 3 s before, you braked harder than 4 m/s² with nothing in your lane within 2 s of driving ahead and no lower speed on the signs;
- you drove under 40 km/h, or stood, in a driving lane, with nothing within 50 m ahead of you; or you stood across the road or were in a lane with a red cross.

Otherwise it is the traffic's. It changes nothing in this slice. Slice 3 uses it.

### 1.4 What you see and hear · *built*

As in the test, which was judged good: the same dents, dust, marks, dead lamps, steam, cracked windscreen, the head thrown once, the sound and the silence after it.
In the cockpit, bonnet and chase view, and in the mirrors. Compile its materials behind the menu, in `warmCars`: the test froze 0.65 s on the first hit.
No *Collision!* toast from a knock upwards.

### 1.5 The end · *built*

- After a heavy one your keys do nothing except look, camera, pause and mute. Engine off, hazards on, the radio stops.
- About 20 s after you stand still, or at a key press from 3 s on, a quiet *New drive* appears. No text about blame and no numbers.
- *New drive* saves the journal with `reason: 'crash'` and starts afresh, as `btnrestart` does. In a scenario it restarts the scenario, and so does Backspace.

### 1.6 The journal (*extra*) · *built*

`journal.event('crashed', { degree, dv, yours, with, s, lane })`: `with` is the car's id, `rail`, `barrier`, `cushion` or `board`. One per crash you are in. Contacts within one crash are not
logged apart. `src/moments.js` and `src/stats.js` keep counting it as one collision.

### 1.7 How we'll know · *built*

`npm run crash` (`tools/crash.js`), headless. It takes part names (`node tools/crash.js hits`), so parts run side by side; each under 60 s.

1. **hits:** the test's cases 1–8 staged on the real road, straight and in a bend: the degree and the end speeds match `spikes/crash/check.js`
   within 5 km/h; nothing goes through the barrier, the rail or another car.
2. **handover:** place and speed do not jump by more than one step's travel, going in and coming out.
3. **fault:** one staged hit per line of 1.3, and three that are the traffic's: hit in a queue, hit while driving evenly, cut into.
4. **after:** 3 minutes of traffic behind a crash, 3 seeds: 0 overlaps between cars that drive, and the number of cars adds up.
5. **quiet:** without a crash, `simtest`, `personas` and `bottest` print exactly what they did before.
6. **no false ends:** 30 minutes at density 10 and 18 with you driving evenly in lane 0: the traffic never hits you at knock level or above. If it does, that is a traffic bug to fix or report.

Also `node spikes/crash/check.js`, and stills of cases 1, 2, 3 and 6 at the hit, one second later and at rest. Frame time during a crash: no frame over 50 ms.

### As built (2026-12-29)

**Checks:** build; `simtest` 9 s, `personas` 1 s, `bottest` 15 s (all three print what they printed before, to the byte), `momenttest`, `momentstage`, `worldtest` 8 s,
`junction` 43 s; `spikes/crash/check.js` 130 of 130 in 10 s; `npm run crash` about a minute, the long parts one run per thread. A throwaway run of 90 random
drives (splits, junctions, closures, rain) put nobody through a wall. **Frame time** in the real page, 5 cases: the hit frame takes 22 to 59 ms and usually stays under 50; ordinary
driving there peaks at 36 to 45. It was 460 to 750 ms: `warmCars` made its shaders for the screen instead of the target the game draws into. Fixed for all cars.

**What differs from the plan:**

- **When:** a hit is first played out for a third of a second with copies of the two bodies. Only when one of them would change speed by 8 km/h does the crash take over.
- **Files:** the dents, debris and sound moved to `src/crashDents.js`, `crashDebris.js` and `crashSound.js` instead of being copied. The spike imports them.
- **Your wheel in a slide:** the front wheels turn into the slide by themselves, as castor does. With only the game's own steering, which is slow at speed, a knock from behind always
  ended in the barrier.
- **Side swipe (case 4)** gives 9 km/h here and 7.8 in the test, so it is a knock and not a touch. The check lets a case within 2 km/h of a limit fall on either side.
- **A knocked traffic car** never goes back to driving, also when it was barely hit: hazards and the shoulder.
- **Thrown round** (more than 1 rad off) counts as heavy, whatever the speed change, as in the test.
- **The rail** bends in the picture too. When the light changes (N), the crash's shaders are made again at once.
- *no false ends* runs as two quarters of an hour per density, side by side. No hits.
- **Your hazards** come on 0.7 s after you stand, not at the hit: as in the test, so the silence comes first.
- **In the tunnel** (F-48, landed the same day): the walls are the tube's, and hard. A knocked car limps on to the hard shoulder past the portal.
- **Lane map:** wrecks are not drawn on it.

**Clip:** a scenario `crash-own` (100 km/h in lane 0, a car ahead that brakes to 20): `node tools/clip.js crash-own 25 cockpit off --reel=crash-own`.

**Try it:** `npm run dev -- --open "/?scenario=crash-own"`, sound on. Don't brake. Is it as good as the test? Sit still afterwards: does the silence work, and
does *New drive* come at the right moment? Backspace, and now only clip the car: can you drive on with a dent?

**Stop here for the user to try.** The answer changes what comes next.

---

## Slice 2: the traffic past a wreck (`strong`)

1. **Nobody stuck.** Find out why cars stand still for minutes in the table above, and fix the cause. First make the probe part of `tools/crash.js`
   (`pass`): a 12 m block in each lane set of the table, density 10 and 18, seeds 7–9.
2. **Every width.** A wreck may lie across a lane line, or block all lanes. If the hard shoulder or a gap of a car's width plus 0.8 m is free, they
   go past there at walking pace, one at a time, as `zip` in `spikes/crash/drivers.js` does. If nothing is free, they wait.
3. **Hazards** (*extra*): a driver who brakes harder than 3 m/s² for a crash or its queue, and is slower than half the limit, puts the hazards on until the next car behind stands
   or crawls too. So you can read it from further back.
4. **Looking** (*extra*): in every lane, also the free ones, drivers pass the wreck at 30–50 km/h, by their own seed, from 100 m before it to its end. Then they pull away.
   No random draws from `tr.rng()`.
5. The motorway without a crash stays the same to the last digit.

**How we'll know:** `node tools/crash.js pass`, split per lane set so the parts run side by side, each under 60 s:

- one lane blocked: no car stands still longer than 60 s at density 10 or 90 s at 18; two lanes: nobody who is first in line waits over 30 s;
- throughput not below the *plain obstacle* column, except by the looking: at most 15% lower;
- 0 overlaps, at most 2 hard brakes (over 6 m/s²) per case after the first minute;
- a wreck across a line and a full block with a free shoulder: cars keep getting past; a full block without one: they stop, with 0 overlaps.

**Clip:** `crash-own` filmed 40 s from the crash. **Try it:** the same scenario, and stay put after the crash for a minute. Do the cars behind stop, light their
hazards, look, and get past in a believable way? **Stop here for the user to try.** The answer changes what comes next.

---

## Slice 3: the crash ahead, the key and the toggle (`cheap`)

Read first: this plan, `src/crash.js`, `updateClosures` in `src/session.js`, and `step` in `src/traffic.js` (the `brakeEvent` block). Mockup: `mockups/F-70-menu.html`.
**Do not touch** `src/crashBody.js`, `src/crashView.js` or `src/player.js`.

**Measured** (2026-12-29, 40 seeds each, the mechanism below): a look away of 2.5 s gave 31 hits (1 touch, 11 knocks, 19 heavy) and 9 near misses; 3.5 s gave 37 hits, all heavy.
A suitable pair turned up within 25 s in 90% of the runs at density 10; at density 6 there was none within a minute in 7 of 40.

1. **The setting.** `trafficCrashes: true` in `DEFAULTS` (`src/config.js`). In `buildMenu` (`src/hud.js`), after `closuresPer10km`:
   `['trafficCrashes', 'Traffic can crash', 'check']`. It works at once, without a restart. *Check:* the row looks like the mockup.
2. **Only in the browser.** `sim.crashPlan` is null; `main.js` sets it with `makeCrashPlan(seed)` when there is no `REPLAY` and no scenario, and for the scenario
   of 8. Headless tools never get one. *Check:* `simtest`, `personas` and `bottest` print what they did before.
3. **New file `src/crashPlan.js`**, no Three.js. `makeCrashPlan(seed)` returns `{ rng: mulberry32((seed ^ 0xc4a54) >>> 0), wanted: false, since: 0, pair: null }`.
   `updateCrashPlan(sim, dt)` is called in `stepSim` straight after `updateClosures`. Never use `Math.random()`, `sim.rng` or `tr.rng()`.
4. **When.** While you drive on the main carriageway in your own direction, faster than 60 km/h, the chance per step is `dt / 7200`. A roll that hits sets `wanted`. No roll within 10 minutes
   of the last crash (`since`), with a crash or wreck still there, or with `CONFIG.trafficCrashes` off. **F7** sets `wanted` at once, also within the 10 minutes.
   With the toggle off F7 only shows the toast `Traffic crashes are off (menu)`.
5. **Who.** While `wanted`, look every step for a pair in one lane: `f` behind and `ld` ahead of it (`leaderIn(tr.laneList(f.lane), f)`). All must hold: `f` 250–400 m ahead of you; `f.type` is `car`; `ld.type` is
   `car` or `van`; both `state === 'none'`; `f.v` over 70 km/h; the gap under 1.8 s of `f.v`; `ld.v` at most 1 m/s above `f.v`; no closure, split zone (`inSplitZone`) or junction
   (`junctionsNear`) within 500 m of it. Take the first. After 60 s without a pair, `wanted` becomes false; after F7 also toast `No crash this time: too quiet ahead`.
6. **How.** `ld.brakeEvent = { at: tr.time, kmh: 20, decel: 7, hold: 4 }`, and `f.lookUntil = tr.time + 2.2 + 1.3 * plan.rng()`. In `Traffic.step`, straight after the `brakeEvent` block:
   `if (veh.lookUntil > this.time) veh.acc = 0;`. Set `cooldown = 1e9` and `intent = lane` on both.
7. **The hit.** Each step, when `gapBetween(ld, f) <= 0` in the same lane: call `sim.crash` with `takeCar(f)` and `takeCar(ld)`, as slice 1 does for a hit of yours. A touch (under 8 km/h) is not a
   crash. If nothing has touched after 15 s it was a near miss: give both `cooldown = 5`, clear the pair, done. A roll or F7 gives one try only.
   Journal: `journal.event('crash-ahead', { result: 'miss' | 'touch' | 'knock' | 'heavy', ds, key })`, with `ds` your distance and `key` true after F7.
8. **The scenario** (*extra*) `crash-ahead` in `src/scenarios.js`: copy the player, lanes and time of day of `closure`, no closure, density 10 with `fill: true` and `fillClear: true`, `crashAhead: 8`: 8 s after the start
   `wanted` is set as F7 does. It works with the toggle off too: you asked for it. Backspace restarts it, with the plan made afresh.
9. **The toggle and you.** With `CONFIG.trafficCrashes` off, a hit that is not `yours` (1.3) never starts the crash model: today's contact in `Player.collide` handles it, so at most a push. Do it where `src/session.js` or `src/crash.js` decides to
   start; if that turns out to be inside `src/player.js`, stop and ask. The journal gets `crashed` with `held: true`. A hit that is `yours` always counts in full.
10. **Help.** `index.html`: `<kbd>F7</kbd><span>a crash ahead, to practise</span>`, after the line of **T**. The same in `README.md`, with the scenario and the setting.

### How we'll know

`node tools/crash.js ahead`, `node tools/crash.js toggle`, side by side, each under 60 s:

| Requirement | Check |
|---|---|
| 4 | 200 simulated hours of rolls only (no traffic): 80–120 crashes wanted; with the toggle off 0 |
| 5, 6, 7 | 40 seeds at density 10 with F7: at least 24 hits, at least 5 knocks and 10 heavy, all 200–450 m ahead of you at the hit; every try ends in a journal event |
| 7 | after each: 60 s of traffic, 0 overlaps between driving cars |
| 8 | the scenario gives the same crash twice |
| 9 | the staged hits of slice 1's `fault`, toggle off: the traffic's never set `ended`; yours do, exactly as with it on |
| 2 | the three tools print the same as before |

If 5–7 miss their numbers, stop and ask: do not widen them.

**Clip:** `node tools/clip.js crash-ahead 30 cockpit off --reel=crash-ahead`.

**Try it:** `npm run dev -- --open "/?scenario=crash-ahead"`. Do you see it coming, and in time? Backspace and try again. Then free play, and F7 in busy traffic. Switch *Traffic can crash* off and
press F7: only the message. Then drive into the back of someone: that still ends the drive.

---

## Not doing

- Damaged handling, repairs, slow motion, replays, a score.
- Red crosses at a wreck, a closure in place of the obstacle.

## Needs first

Nothing. `spikes/crash/`, `massOf`, `brakeEvent`, `leaderIn`, `inSplitZone`, `junctionsNear`, `carBody.js` and `workBody.js` exist (checked 2026-12-29). Each slice needs the one before it built and played.

## Not in this build

- Cars that flip: wanted (*the user*), a later slice of F-70.
- Emergency services, signs, cleaning up, and the story of your own crash: F-74 (Q-54).
- N-roads, roundabouts, ramps and the other carriageway.
- A crash as a cause for the far traffic (F-61).
- Drivers who look away in ordinary traffic: F-53 (Q-58). `lookUntil` here belongs to the crash only.
