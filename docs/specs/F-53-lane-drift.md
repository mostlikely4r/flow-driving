# F-53: Drift, distraction and looking past (spec)

Date: 2026-12-29. Backlog item F-53 (rules R27 and R28), queue entry Q-52. Agreed with the user in the thread of Q-52.
Two slices: **1** drift, the lean before a move, looking past, curves and wind; **2** distraction, over the line, the vluchtstrook,
the car beside them. Drawing to scale: [mockups/F-53-drift-paths.html](../../mockups/F-53-drift-paths.html).

## Why

From the user's drive of 2026-12-28: other cars look stuck on a line, where the line should be what they steer toward. The audit
measured it: 90% of the time a car is within 17 cm of the middle of its lane, on a regular sine. The user has seen real drivers go a full
car's width over, onto the vluchtstrook, on a quiet road.

## The picture

A car ahead slowly runs off to one side, and its driver steers it back. The next one does it later and further. Behind a lorry a driver moves
left for a second to look past it, then drops back or pulls out. Now and then somebody's speed sags, the car slides over the line, and it is
corrected a little too fast. On an empty evening road a car drifts right across the vluchtstrook, wakes up and drives very straight after that.

## What was decided

By the user:

- **All cars drift between the lines, all the time.**
- **Over the line:** touching it, or 20–30 cm over. **Up to a full car over** only onto the vluchtstrook and only when the road around is quiet.
- **How often:** about one car you can see going over the line per 5 minutes, about 3% of drivers distracted at a time.
- **When:** more when it is quiet and in a jam, when drivers don't expect anything to change quickly.
- **The car beside them** moves 20–30 cm away and finishes the pass or hangs back. No horn.
- **They can come over the line toward you**, while there is room, and correct before touching you.
- **A driver who wants to change lane stops wandering** and leans clearly and steadily, so the move stays readable.
- **Extras, all kept:** curves, lorries in wind, the wake-up, the scenario.

Every other number here is a proposal and a guess: that is why slice 1 stops for the user to try. The vluchtstrook at about once in a long
quiet drive is a proposal the user saw and did not change.

## Baseline: what the code does now

- `src/traffic.js` `step()`, the block under `// lateral`: `latLocal` = middle of the lane + `veh.drift` (the lean before a lane change, a smooth
  follow) + `this.sway(veh)`. `sway` is a sine from `wanderA`, `wanderW`, `wanderPh`, plus `latShift` (N-road lanes), and on a 60 road
  (`this.narrow`) lorries sit 17 cm to the right with a fifth of the sine. `insertAt` and `adopt` also call `sway`.
- The sine runs on time, so a **standing car slides sideways** too.
- `latLocal` is metres to the **right** in the driving direction, for both directions. Lane 0 is the rightmost. So a lean left is negative:
  `veh.drift < 0`, `veh.driftSide === -1`. The comment on `driftSide` in `makeVehicle` says the opposite and is wrong.
- Lanes are 3.5 m (`CONFIG.laneWidth`), the vluchtstrook 3.2 m (`CONFIG.hardShoulder`), the N-80 lane 3.1 m, the 60 road's 2.75 m
  (`src/nroad.js`, table of classes). Cars are 1.78–1.9 m wide, vans 2.0, lorries 2.5–2.55 (`src/variants.js`).
  **Room** below means `(lane width - veh.width) / 2`: from the car's side to the line. On the motorway 0.8–0.86 m for a car, 0.47 for a lorry.
- No traffic decision reads `latLocal`, `drift` or `sway`. So slice 1 can leave the traffic itself the same to the last digit.
- The bot and the detectors do read the position: `CONFIG.perception.driftEps` (0.12 m counts as a drift) and
  `CONFIG.moments.unannouncedDrift` (0.25 m counts as a warning). Ordinary wander will now pass both.
- `src/botDriver.js`, "yield: a car alongside": it tests `c.drift > 0` for a car on the right and `c.drift < 0` for one on the left. By the frame
  above that is a car moving **away**. `entering()` in the same file has it right.
- `veh.seed` is a number per car, drawn already. A private random stream made from it leaves `traffic.rng` alone.

---

## Slice 1: drift, lean, looking past (steps 1.1–1.8)

### 1.1 A module `src/wander.js` · *built*

Pure logic, no three.js. State per car in `veh.sw`: the offset, its lateral speed, the phase, and a private stream
`mulberry32((veh.seed ^ 0x5bd1e995) >>> 0)`. **Never draw from `traffic.rng`.** `sway(veh)` returns the offset plus `latShift` and the
60 road's 17 cm; `step()` advances it once per car per frame, just before `lat` is worked out. Numbers go in `CONFIG.wander`.

All parts add up to one **target**; the offset follows it as `veh.drift` does now, with a limited lateral speed and acceleration. So nothing ever
jumps. The total is held to `room - 0.10 m` in slice 1: nobody touches a line yet.

### 1.2 Drift and correct · *built*

Three phases, in turn, with random lengths:

| Phase | What | Numbers |
|---|---|---|
| run off | slides slowly to one side, until its own tolerance | 0.04–0.10 m/s; to 60–100% of the tolerance |
| correct | steers back, past the middle or short of it | 0.10–0.20 m/s; to within ±25% of the tolerance |
| hold | drives straight there | 1–6 s |

- **Tolerance** per driver: 0.15–0.30 m; one in ten is sloppy, 0.35–0.50 m. Lorries and caravans 0.12–0.25 m, never sloppy.
- The next side is random, 60% the other side.
- The lateral speed is multiplied by `clamp(v / 30 km/h, 0, 1)`: **a standing car does not move sideways.**
- N-road: tolerance × 0.5. On a 60 road cars × 0.4, lorries × 0.2 (two that meet have 20 cm between them).

### 1.3 The lean before a move · *built*

- With `veh.intent` on another lane, or `state` `signal` or `move`, the wander target goes to 0 and is there within about 2 s.
- The lean must stand out from the wander: scale what `driftMax` gives by 1.3 as a start, held to `room - 0.10 m`. Personas keep their
  differences: the patser still gives no warning, the leasebak leans most. `driftSpeed`, `driftRampS`, `driftHoldS` stay.
- Correct the `driftSide` comment.

### 1.4 Looking past · *built*

A car or van (no lorries, no caravans) looks past when all of this holds:

- the vehicle ahead in its lane is a lorry, van or caravan, less than 1.8 s ahead, and has been for 4 s;
- it drives over 40 km/h and wants at least 5 km/h more than the vehicle ahead does;
- it is not signalling or moving, and nobody (you included) overlaps it within 15 m in the lane on its left.

Then: 0.6 m to the left of the middle of the lane (never past `room - 0.10 m`), at up to 0.45 m/s, 1–2 s there, and back. The next look comes
8–25 s later. On an N-road the same: with these limits it stays in its own lane, and there it looks only with nothing oncoming within 60 m
if the edge can tell you that cheaply; otherwise go to 0.3 m. Whether it then pulls out is up to the lane-change logic, unchanged.

### 1.5 Curves (*extra*) · *built*

A hook `traffic.bendAt = (s) => k`, the road's curvature (`road.sample(s).k`, positive turns left as the road drives, so flip it for `dir < 0`). Null in
the headless tools: then no effect. Set it in `src/session.js`, `src/main.js` (oncoming) and `src/nroad.js`. Do not use `traffic.road` for it: that
means something else. Most drivers cut the inside, some run wide: a trait from -0.4 to 1, times `min(0.25 m, 400 × |k|)` toward the inside; lorries at most
0.10 m.

### 1.6 Wind (*extra*) · *built*

Lorries and vans, above 60 km/h: a small quick correction, up to 0.06 m with a period of 1.8 s, times a smooth noise along the road `gustAt(s)` that
is 0 for about half of it, in stretches of 300–600 m. Both directions feel the same gust in the same place. It is a sine on top of the follower.

### 1.7 The bot and the detectors · *built*

- Fix the sign in the bot's yield test (see Baseline).
- Start with `driftEps` 0.30 and `unannouncedDrift` 0.35, and settle them with `bottest` and `moments`. A driver's honest misreading is fine; a bot
  that lifts off for ordinary wander is not. Old journals carry positions from the old sine: `moments` must still pass on its fixtures.

### 1.8 The scenario and the tool · *built*

- **`?scenario=drift`** (*extra*), day, three lanes, density 0, you in lane 1 at 100. In lane 0: a lorry at +110 m at 82; a car behind it at +80 m that wants 100
  and may not change lane (`params: { cooldown: 1e9 }`), so it looks past within 15 s; a sloppy car and an ordinary one further on.
- **`npm run lateral`** (`tools/lateral.js`): 3 lanes, densities 4 and 12, 10 minutes, three seeds. It prints the numbers below and exits 1 on a failure.

**How we'll know**

1. **The traffic is the same:** a hash over `u`, `v`, `lane`, `state` of every car, every second, 5 seeds, densities 8 and 16, 4 minutes, equals that of the
   commit before.
2. Offset outside lane changes: p50 0.08–0.20 m, p90 0.25–0.40 m; nobody over a line.
3. No jump in lateral speed over 0.05 m/s in a frame outside a lane change (`simtest` has it already).
4. A standing car moves less than 1 cm sideways in a minute.
5. A car that wants a lane is steady: within 2 s its wander is under 3 cm.
6. Looks happen, all within the line, never beside another car.
7. In a left bend cars sit left of where they sit on the straight, on average; in a right bend right. Both directions.
8. The full check, and stills and a clip of `drift`.

**Try it:** `?scenario=drift`, then 5 minutes of free play at your usual density. Do the cars look steered? Is the drift too much, too little or too
regular? Can you still tell who is about to change lane? Do you see the car behind the lorry look past it?

### As built (2026-12-29)

- **Numbers changed to reach check 2** (as specced it gave p50 5.5 cm, p90 19 cm): tolerance 0.25–0.45 m, sloppy 0.50–0.65, lorries and
  caravans 0.15–0.28; run off at 0.04–0.08 m/s; hold 1–4 s. Now p50 10.5 cm, p90 27.5 cm. All in `CONFIG.wander`.
- The per-driver tolerance is `veh.wanderTol` (0: a car on rails, for staged tests); the state is `veh.sw`.
- When a wish starts on the side the car is already on, the offset passes into the lean, so it goes on from there and does not dip back first.
- A look also needs two seconds of room for whoever is closing in on the left, and is called off when somebody comes.
- Cars are back on the middle 60 m before an N-road node or an exit road takes them over (`atSeam`).
- `driftEps` 0.30: ordinary wander reads as a drift 3% of the time (27% at the old 0.12). `unannouncedDrift` 0.35.
- `npm run lateral -- hash` gives **`247a7272`**, before and after slice 1. Slice 2's "off is off" compares with it (`expect=247a7272`),
  as long as nothing else has changed the traffic since: if so, take the hash of the commit before.
- `splitsuite` (not in the full check) now fails one target by a hair: 6 of 118 cars miss the branch at density 8, limit 5%; it was 4 of 117. The bot
  drives a little differently (1.7), the traffic does not. On twelve other seeds it is 7 before and 7 after, so it is chance.
- Bends are checked with a made-up road in `lateral`; in the game the curvature comes through `traffic.bendAt`.

**Stop here for the user to try.** The answer changes what comes next: slice 2 builds on these numbers. Its play item gets `blocks: yes`.

---

## Slice 2: distraction (steps 2.1–2.7)

### 2.1 Files

| File | What |
|---|---|
| `src/attention.js` (new) | the state, when it starts and ends, the paths. Pure logic, no three.js |
| `src/config.js` | `CONFIG.attention`: every number of this slice |
| `src/traffic.js` | calls it in `step()`: once before the speeds (2.3), once for the offset (2.4); the hang-back of 2.6 |
| `src/wander.js` | takes its target from the attention state while there is one |
| `src/player.js` | adds `latLocal` and `width` to `this.proxy`, updated where the proxy is |
| `src/scenarios.js`, `tools/lateral.js`, `README.md` | the scenario, the checks, two lines on how it works |

**Do not touch** `evaluate`, `laneLogic`, `stripLogic`, `exitLogic`, `src/nroad.js` or `src/roundabout.js`. **Motorway only:** return at once if `this.single`. On an
N-road over the line means into oncoming traffic.

A private stream again: `mulberry32((veh.seed ^ 0x9e3779b9) >>> 0)`, never `traffic.rng`. `CONFIG.attention.on = false` must give slice 1 back to the last digit.

### 2.2 When it starts and ends

Once a second per car, a chance of `0.003 × f`:

| Around the car | f |
|---|---|
| quiet: nobody within 120 m ahead in its lane and nobody within 60 m in the lanes beside it | 2 |
| steady jam: under 40 km/h for 20 s, with a car within 30 m ahead | 2 |
| otherwise | 0.6 |

Not when: `state` is not `none`; `veh.intent` is on another lane; it has a `brakeEvent`; it is in lane -1; a closure is within 1000 m ahead; its exit (`veh.exit`) is within
2500 m; the awake time of 2.5 runs. It lasts 5–20 s. It ends early, and the car corrects (2.4), when:

- the vehicle ahead brakes (`brake`) within 2 s of headway, or the time to reach it falls under 6 s;
- the car itself signals, or a closure comes within 700 m;
- you honk or flash at it (`honkFrom`, `flashFrom`).

### 2.3 What it does to the driving

- **Speed sags** by 3–6 km/h, eased in over 4 s and out over 6 s: lower `veh.v0` where `step()` sets it.
- **Reaction** + 0.6 s in `reactLate`, and `brakeLightRead` counts half. (Its history holds 160 steps, 2.67 s: enough.)
- **In a jam**, standing or under 5 km/h, when the car ahead pulls away faster than 1 m/s: hold `veh.acc` at 0 or less for 1.5–4 s, then the episode ends.

The reflex in `reactLate` stays as it is and always wins.

### 2.4 Where the car goes

One path per episode, drawn at its start. **Depth** is how far the car's side is past the line; the offset is `room + depth` toward that side.

| Kind | Share | Depth | Out | Hold | Back |
|---|---|---|---|---|---|
| stays in the lane | 65% | side at 0.10–0.30 m from the line | 0.10–0.15 m/s | rest of the episode | 0.25 m/s |
| touches the line | 15% | 0–0.10 m | 0.12–0.20 m/s | 0.5–2 s | 0.35 m/s |
| over the line | 20% | 0.10–0.30 m (lorry, caravan: at most 0.20) | 0.15–0.25 m/s | 0.5–2 s | 0.45 m/s |
| the vluchtstrook | see below | 0.5–1.0 × its own width | 0.30–0.40 m/s | 0.5–1.5 s | 0.60 m/s |

- Lateral acceleration at most 0.4 m/s² going out and 0.8 back. The way back overshoots the middle by 0.10–0.15 m and then settles: the correction is a little
  too fast.
- **Side:** right in 75%, left in 25%. In the leftmost lane left is at most touching: the barrier is there.
- Under 20 km/h it always stays in the lane.
- **The vluchtstrook:** 5% of episodes that start *quiet*, in lane 0, right side, over 70 km/h, only the traffic with `dir === 1`, and only if the next 600 m and the last 100 m
  hold no ramp (`ramps`: `s0 - 300` to `sEnd + 100`), exit (`exits`: `sStart - 200` to `sGore + 150`), split (`splitNodes`), or closure, and you are not in lane -1 or within 60 m
  beside or behind it. No vehicle or closure block may be in lane -1 there. Otherwise pick again from the first three rows. Test this again every frame; if it fails, go back.

### 2.5 The wake-up (*extra*)

After the vluchtstrook: for 60 s its tolerance (1.2) is × 0.3, its reaction is 0.2 s faster (never under 0.3), and it cannot be distracted.

### 2.6 The car beside them

"Beside": in the lane on the side it goes to, bodies overlapping lengthwise, or that will overlap within 3 s at the present speeds.

- **Never touch.** Every frame, the gap between the two bodies must stay at least 0.5 m: hold the depth to what allows that, with the other's real `latLocal` and `width`. This goes for
  you too (`player.latLocal`; a tool's player without one is in the middle of its lane). With less room than that, correct at once at the speed of the way back.
- **Give way:** while a car's side is past the line, a traffic car beside it moves its own wander target 0.20–0.30 m away, never past its own `room - 0.10 m`.
- **Finish or hang back:** if its front is ahead of the drifting car's rear, it adds 3 km/h to `v0` until past. If not, it holds `veh.acc` at -0.3 or less until the
  other is back, for at most 6 s.
- No horn, no flash.

### 2.7 The scenario

The scenario already has the two cars: `sloppy` at +150 m at 94 and `ordinary` at +190 m at 95. Give `sloppy` a scripted episode at 40 s, 0.25 m over the
line to the left, and `ordinary` the vluchtstrook at 80 s, 0.9 of its width. (Slower than first specced, so you are near enough to see it: at 100
you are about 80 m behind each at its moment, and the 60 m of 2.4 still holds.) A script is `params: { attentionEvent: { at, kind: 'over' | 'shoulder', side, depth } }`: it skips the chance of 2.2 and the *quiet* test, and keeps the safety tests of 2.4
and 2.6. Backspace restarts it, so keep the state on the car and never write to the spec (as `brakeEvent` does).

### How we'll know

`npm run lateral` gets these, over three seeds of 30 minutes with a player at 100 in lane 1; run it in the background:

1. **Off is off:** with `CONFIG.attention.on = false` the hash of slice 1's check 1 is unchanged.
2. **Share distracted** at density 12: 2–4%.
3. **Over the line** (depth over 0), within 200 m of the player at density 12: once per 3 to 8 minutes. If not, change only the 0.003 and the shares in 2.4, and note it.
4. **More when quiet and in a jam:** the start rate per car per minute in both is at least twice that in ordinary traffic.
5. **The vluchtstrook** at density 4: once or twice an hour within 200 m of the player; never at a ramp, exit, split or closure; never deeper than its own width.
6. **Never touching:** the smallest gap between bodies side by side, outside lane changes, is at least 0.3 m; the same for a player who sits 0.5 m off the middle toward the car.
7. **Safe:** no overlaps in `simtest`; hard brakes per minute at most 10% above slice 1.
8. **No jumps:** the lateral probe of `simtest` still passes (0.05 m/s in a frame).
9. The vluchtstrook gives no false `unannounced` or `cut-off` moment; if it does, stop and ask.
10. The full check. `simtest`, `personas` and `bottest` may give other numbers than before (speeds change now), not failures.

**Try it:** `?scenario=drift`: after 40 s a car ahead comes over the line, after 80 s one goes across the vluchtstrook and comes back. Then drive beside a car in free play at a low
density for a while. Does it look like somebody not paying attention, is it too often, and is it uneasy rather than unfair when they come toward you?

---

## Build notes

- One commit per slice at least. Slice 1's agent sees to the feel: look at it, in stills and clips, before handing it over.
- **Stop and ask** if a check of slice 2 can only pass by changing a file it may not touch, or a number the user decided (see What was decided).

## Needs first

Slice 1: nothing. Slice 2: slice 1, built and played.

## Not in this build

- Drivers who really steer (F-82): the place across the road stays an offset from the lane.
- Distraction on N-roads and roundabouts, and on the vluchtstrook on the oncoming side.
- Tired as a state of its own, with the Cruiser (R28; the persona is audit slice E).
- Rumble-strip sound.
