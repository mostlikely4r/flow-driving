# F-53 audit: the AI against the driver rules

Built 2026-11-28 from section 6 of [F-53-driver-rules.md](F-53-driver-rules.md) (QUEUE Q-20). No file
under `src/`, `tools/` or `playtests/` changed. The tree is `529e34a` (rain, Q-14, built; jams
calibration, Q-19, **not** built, so R6 and R7 are marked "re-check after Q-19").

Numbers come from the existing tools (one run each) and from six throwaway probes kept outside the
repo (`rules`, `flash`, `phantom`, `persona`, `lc`, `r8`, plus two read-only readers of the human
journals). A probe that should stay is named in the slice that needs it. Where the probe drove a
headless world it used the `speeds.js` rig: 3 lanes, limit 100, a passive player in lane 0, cars
only in the counts, 3 seeds of 4–5 min, the first 20 s skipped.

**Headline.** Speeds, margins, exits, rain and lane discipline conform. Four things are wrong in ways
you can see in play: (1) the pre-move drift starts and stops at full speed in one frame, which is the
jerk you saw; (2) every car is gap-first all the time, so traffic looks tied together (R5);
(3) cars go back right in front of a slower car they will need to pass again (R12, 74% of returns);
(4) lane changes are accepted in front of cars closing from behind (R17). Four rules are plain
missing: holding styles (R4), attention states (R28), early making room (R20) and the R30 night
minority.

## Step 1: the rules in the code

One line per rule: where it lives, or "nothing". Lines are `src/traffic.js` unless named.

| Rule | Where | Knobs |
|---|---|---|
| R1 ceiling | `idm()` free term :72–73, `v0` from `applyLimit` :328 | `limitOffset`; v0 lifted only by `passBoostKmh` :1737–1740 and `lineUpKmh` :622–626 |
| R2 margin | `makeVehicle` :419–429 | `normalOffsetKmh` 6, `speedSpreadKmh` 3, clamp −2..12 (config.js:61–62) |
| R3 night margin | same, the limit swaps to 130 | `speeders × nightSpeeders` :423 |
| R30 night 100 | nothing | (`slowpokes` is limit −3..−9 :427, so 121–127 at 130) |
| R4 holding styles | nothing; one style: `v0 × (1 + 0.012 sin)` :1730 | `jitterW` 0.02–0.07 rad/s :443 |
| R5 regimes | nothing; IDM+CAH everywhere, `idm()` :67–97 | `coolness` 0.99 |
| R6 jam gap | IDM `s0` (TYPE_PARAMS :22–27) | car 2.0, van 2.2, truck 3.5 m; no courtesy room |
| R7 accordion | `reactLate` :785–823, brake-light read :813–820 | `react`, `reactionTime`, `brakeLightRead`; pull-away is Q-19's |
| R8 planned overtake | `expSpeed` :591–600 (reach `2.2 + 1.6·antic` s, or `4 + 6·antic` s to reach) | `antic` |
| R9 pull out ~2 lengths | follows from `expSpeed` + MOBIL `evaluate` :861–989 | `antic`, `thr` |
| R10 who is first | `followerSafe` :831 and `lineUpFor` :1017 only; no "move out early before it arrives" | `tSafe`, `bSafe` |
| R11 keep right | `bias` :456, `hogger` :464–467, `behind` term :973–978 | `bias` 0.22–0.47, `middleLaneHoggers` 0.07 |
| R12 look ahead before right | nothing beyond `expSpeed` in the right lane (reach 60–100 m at 100) | — |
| R13 pressure → right sooner | `behind` term :973–978 | `moveOver` 0.25, reach `15 + 2.2·v` m |
| R14 chased while passing | nothing; `passBoostKmh` 5 for everyone :1737 | — |
| R15 cut-in changes nothing | CAH in `idm()` :85–95 | `coolness` 0.99 (F-18) |
| R16 mirror checks with need | `tPrep` :490 (before signal), `antic` | — |
| R17 closing car blocks | `followerSafe` :831–835 | gap ≥ `2 + v·tSafe + dv·2.2`, `bSafe` |
| Signalling | `beginSignal` :997, `tSignal` :472, F-38 hold/withdraw :1181–1189 | `tSignal` 1.1–2.8 s (10%: 0.3–0.7), `signalHoldS` 3 |
| R18 merge at speed | `stripLogic` :1251, `mergeBand` :1478 | `mergeKmh` per archetype, `mergeKmhDefault` 12 |
| R19 slow merger ahead | strip leader is the IDM leader on lane −1 (`laneAcc` :603–605) | — |
| R20 making room early | nothing (built and dropped, F-20 slice 3 step 3); `coop` :684–701 is for signallers only | — |
| R21 exit | `exitLogic` :1310, `exitGo` :1386, `evaluate` exit urge :938–950 | `exitGoM`, `exitGoSpreadM`, `mergeEarly` |
| R22 closure early | `evaluate` closure term :953–964, zip :878–887 | `mergeEarly` × 550 m |
| R23 no slow-down after passing | nothing | — |
| R24 no speed-up when overtaken | nothing (and nothing makes it happen either) | — |
| R25 hint pass / hogger reacts | nothing; hoggers move only for `pressureT` (flash/horn) | `hogger` p ≤ 0.04 :512 |
| R26 no flash at a camper | nothing (AI never flashes; F-46 parked) | — |
| R27 lane wander, lean | wander :1808, drift :1798–1806, move blend :1793–1796 | `wanderA` 0.05–0.19, `wanderW` 0.08–0.33, `driftMax`, drift rate 0.3 m/s |
| R28 attention | nothing (`react` fixed per driver :492) | — |
| R29 speed follows flow in rain | `applyWet` :354, `wetHabits` (archetypes.js) | `wet.adaptShare` 0.85, `wetK` per archetype |
| Spray | `sprayTarget` :1873–1893, lift :1760–1766 | `sprayGraceS` 1–2, `sprayClearM` 75 |

## Step 2: what was measured

**Existing tools** (one run each, all on `529e34a`):

- `node tools/speeds.js` (density 10, 6 seeds × 4 min). Day: ordinary cars want p10/50/90
  101/106/111 and drive 85/97/106; leasebak wants 125, drives 102; pensioner 92 → 87. Lanes drive
  90/96/101. Night (130): ordinary want 130/136/147, drive 101/127/138; slowest group is the
  pensioner at 120–125; nobody wants ~100.
- `npm run signals` over all 14 human journals (AI signals, 26.9 min): 420 signals, 322 moved, 77
  withdrawn, signal → move p50 3.3 s, 17 withdrawn after ≥ 6 s, `empty-signal` 3.3 per 10 min.
- `npm run onrampsuite`: all checks pass (stops per merge 0.00 at density 8 and 12, 0 collisions,
  5 emergency stops, lane 0 near the ramp 80 / 72 km/h; courtesy reading "made room 4968, merger
  used it 20%").
- `npm run exitsuite`: all twelve checks pass (missed 2.2% / 3.8%, in lane 0 for good 1180 m out,
  shortest signal 1.0 s).
- `node tools/closure.js` (density 14, seed 7): **1 collision** and 3 emergency stops, through the
  closure 61/40/69 km/h in minute 1 falling to 5/7/20 km/h from minute 7. The collision is not new:
  `npm run rain` reports the same dry collision and Q-14 accepted it.
- `node tools/wave.js`: the wave **damps**: lowest speed 28 → 49 km/h and braking 4.6 → 1.0 m/s²
  from car 1 to car 13; everything past 600 m changes lane.
- `npm run moments`: 10/10 detector cases fire, 5/5 staged fixtures, 3 probes.
- `npm run rain`: all checks pass (gaps +19%, lanes −5 to −6 km/h, settled closure throughput 86%;
  spray past grace median 3.5 s, max 8.0 s).
- `npm run playtest -- driver=forens min=10 seeds=3`: 0 contacts; per 10 min phantom-brake 11.3,
  forced-brake 9.0, let-in 6.0, pointless-lane 4.0, empty-signal 2.7, cut-off 1.3, boxed-in 0,
  left-dawdler 0, unannounced 0.

**Human journals** (read only). 14 files, but only two are real drives (14.8 and 5.5 min); the
other twelve are under 1.1 min. That is ~20 minutes of calibration, thin for any fitted number.

- Cruise on 91% of the time in drives over 2 min (88% in the 2026-11-20 drive).
- Set speed on a 100 road p10/50/90 104/107/107 (driven 102/107/108); on 130, 135.
- Lane time 38/21/41% (right/middle/left), but the long drive was the one where you were stuck
  left for minutes.
- Your signal → lane-index change p50 2.1 s (p10 1.6, p90 3.1, n 26); the plan's ~1.4 s from the
  report is a different measure (indicator to the start of the move). 7 of 32 lane changes in the
  long drive had no indicator within 4 s before.
- Your pull-out gap to the slower car ahead p10/50/90 8/41/117 m (n 17).
- A following-gap number from the journals came out at p50 0.5 s at matched speed, which disagrees
  with you and with the detectors (no `tailgated` on you); the probe's lane matching is suspect, so
  it is not used.

**Probes** (scratchpad, throwaway). Results quoted per rule below.

## Step 3: verdict per rule

| Rule | Verdict | Evidence | A fix would touch |
|---|---|---|---|
| R1 speed is a ceiling | **conforms** | Driven never above wanted outside the two sanctioned lifts: `passBoostKmh` +5 while passing, `lineUpKmh` +6 lining up. Free road v − v0 p90 +1.9 km/h, the ±1.2% sine (:1730). | — |
| R2 margin over the limit | **conforms** | Ordinary want p50 106 at 100 (+6 true ≈ +9–11 indicated), spread 101–111. Your set speed 107. | — (HUD reading high is F-62) |
| R3 same margin at night | **conforms** | Night ordinary want p50 136 at 130 (+6). | — |
| R30 night 100 minority | **missing** | Night slowest group wants 120–125 (pensioner); `slowpokes` gives 121–127. No one wants ~100. | `makeVehicle` :427: a night-only share wanting 95–105 |
| R4 holding styles | **missing** | One style for all: v0 × (1 ± 0.012) on a 90–300 s sine, i.e. ±1.2 km/h; no cruise steps, no coasting (any slowing is IDM), no ACC. Free-road v − v0 p10 −16.6 is leaders and line-ups, not wander. Your cruise share 91%. | step :1730, `idm()` free term, a `hold` field per driver |
| R5 free vs following | **missing** | Leader 60–150 m at ±3 km/h (density 8): 36% of samples changing speed (> 0.1 m/s²); leader < 40 m: 50%. Barely different: IDM reacts to every km/h at 150 m. Density 16: 48% vs 59%. | `idm()` / `computeAcc`: a free regime with action thresholds |
| R6 jam gap small, some leave room | **tune** (re-check after Q-19) | Standstill bumper gap p50 2.0 m for every persona (`s0`), lorries 3.1. Base rule conforms; the courtesy room (Cruiser) is missing. | `s0` per persona, a `roomInJam` trait |
| R7 accordion | **can't check yet** (re-check after Q-19) | `wave.js`: the wave damps (lowest 28 → 49 km/h over 13 cars); Q-17 measured the queue front at 10 km/h vs 15–20 real. Pull-away overshoot is what Q-19 changes. | Q-19 |
| R8 overtake without slowing | **tune** | 21% of overtakes of a slower car braked under −0.5 m/s² in the 5 s before pulling out, 11% with brake lights (patser 14%, leasebak 13%, family 6%). The patser should be the high one; ordinary 11% is too many. | `expSpeed` reach :598, `tPrep`, `antic` |
| R9 pull out ~2 lengths back | **conforms** (numbers differ, the shape is right) | AI pull-out gap p50 49 m (leasebak 41, patser 41, family 61); yours p50 41 m (n 17). "Two car lengths" is your feel at the moment you steer, the numbers say ~1.5 s. | — |
| R10 who is first | **tune** | Only one answer exists: wait (`followerSafe` fails) or line up behind (`lineUpFor`). Nobody moves out early to beat the faster car. `boxed-in` 0 in the forens run, so it does not show as a moment yet. | `laneLogic` :1133–1151: a "go now, before it arrives" branch |
| R11 keep right | **conforms** | `left-dawdler` 0 per 10 min; lanes 0/1/2 drive 90/96/101 km/h; hoggers 7% by design. | — |
| R12 look ahead before right | **tune** | Of 252 returns right (density 8), 74% had a car at least 8 km/h slower than the driver's wish within 300 m ahead in the new lane, 57% within 120 m. Density 16: 89% / 80%. Most AI "back right" moves need another overtake soon. | `evaluate` :906 `expSpeed` for the right lane (300 m look), `returnT` bias :979 |
| R13 pressure → right sooner | **can't check yet** | `behind` term exists (`moveOver` 0.25). The probe found too little time with the right lane free (3.3 car-minutes, 0 moves either way) to compare; needs a staged scenario. | — |
| R14 chased while passing | **missing** | No reaction to a faster car behind while passing: v − v0 while overtaking p50 −14.7 km/h chased vs −8.4 not chased (n 4133 / 9198); the +5 km/h boost is unconditional. | step :1737–1740 |
| R23 no slowing after passing | **conforms** (mostly) | Of 138 returns in front of a car < 60 m behind, 9% showed brake lights within 10 s while that car was within 80 m (density 16: 19%). `pointless-lane` 4.0 per 10 min catches some of the rest. Neither detector is this rule. | a detector: `passed-then-braked` |
| R24 no speed-up when overtaken | **conforms** | While a faster car is alongside on the left, 13% of 1-s samples gain > 0.5 km/h vs 22% on a free road (density 8); median change −0.02. Nothing in the code speeds up. The persona trait (patser) does not exist. | — (persona trait later) |
| R25 hogger reacts to a hint pass | **missing** | Hoggers start a move right 0.27/min within 20 s of being passed closely vs 0.60/min otherwise (1 in 3.7 min vs 20 in 33.6): no reaction. Only `pressureT` (flash/horn) moves them; the hint pass itself does not exist. | `evaluate` behind term :974, a `hinted` timer |
| R26 no flash at a camper | **conforms** (by absence) | The AI never flashes (F-46 parked), which is the Cruiser's way and not the leasebak's. | F-46 |
| R16 mirror checks with need | **can't check yet** | Exists as `tPrep` (0.4–1.4 s before a signal) and `antic`; no measure of "more checks near a slower car". | — |
| R17 closing car blocks | **tune** | 283 AI lane changes (density 10, 15 min) started with a faster car in the target lane within 300 m; closing p50 8 km/h, p90 16, at a gap of p10 32 m / p50 56 m. The rule blocks a closing car out to ~300 m (the distance varies per driver, so not every one of these breaks it, but the median 56 m is far inside anyone's); `followerSafe` accepts it at `2 + v·tSafe + dv·2.2` ≈ 28 m for dv 8 km/h. | `followerSafe` :831–835: a closing-time term (gap / dv) |
| Signalling | **conforms** | AI signal → move p50 3.3 s, p90 5.1 (journals); `unannounced` 0; `empty-signal` 3.3 per 10 min; F-38 holds. Yours p50 2.1 s, so a Cruiser at "one flash" would be shorter than you actually drive. | — |
| R15 a cut-in changes nothing | **tune** | A faster car cutting in 15–30 m ahead: the car behind showed brake lights in 30% (n 104), median −0.22 m/s². IDM's desired gap at 100 is ~36 m, so it still lifts and often brakes; CAH softens, not removes. | `idm()` CAH :85–95, or a "faster leader: hold" rule |
| R18 merge at speed | **conforms** (pensioner late, see step 4) | Ordinary merges at −4 km/h vs the lane-0 car ahead, p50 at 0.52 of the strip; onrampsuite passes. | — |
| R19 slow merger ahead | **can't check yet** | On the strip the merger ahead is the IDM leader (`laneAcc` on lane −1), so it does set your speed until you merge behind it; whether the faster one then passes needs a two-merger probe. | `stripLogic`, a probe in `onramp.js` |
| R20 making room early | **missing** | Built and dropped in F-20 slice 3 (reactive, fell back to lifting off). `coop` only eases for a car already signalling into your lane. onrampsuite's courtesy reading is inferred. | see slice A |
| R21 exit | **conforms** | exitsuite: 12/12 pass; in lane 0 for good median 1180 m out, missed 2.2% / 3.8%. | — |
| R22 closure early | **tune** | At density 14 the queue swamps the spread: ordinary cars leave the closing lane p50 122 m before it, pensioner 49 m, sok 67 m, family 72 m. The early mergers end up **last** because their strict gap tests (`tSafe` 1.0–1.5, `bSafe` 1.2–1.8) find no gap. | `evaluate` closure term: urge × gap acceptance |
| R27 wander, lean, no jerk | **tune** | Lateral offset from lane centre p50 0.08 m, p90 0.17 (too small to see). Lateral speed p50 0.013 m/s but the drift moves at a fixed 0.3 m/s that starts and stops in one frame. See step 5. | step :1798–1808, see slice B |
| R28 attention states | **missing** | `react` fixed per driver; no state. | see slice B |
| R29 speed follows flow in rain | **conforms** | `npm run rain`: 85% adapt, per persona (patser +3% gap, sok +43%), lanes −5 to −6 km/h. The non-adapters are held back by the rest, as the rule says. | — |
| Spray: back off within 1–2 s | **tune** | Past the grace, a car stays in spray median 3.5 s, 90% 7.4 s, max 8.0 s (`npm run rain`): the lift is gentle (−1.5 m/s² cap, :1765), so getting out of 50 m takes seconds. Rain's own check accepts grace + 8 s. | `sprayLift` :1764–1765 |

## Step 4: personas

Which base rules each one breaks **in the code today**, against section 5 of the rules plan.
✓ = as intended, **✗** = flagged.

| Persona | Breaks today | Against section 5 |
|---|---|---|
| Leasebak | R1 margin (+18–32, drives 102 at 100), short gap (T 0.8–1.1), R22 (`mergeEarly` 0–0.3), R11 (bias 0.08–0.16) | ✓ margin, gap, zip. **✗ R14** (pushes harder): not possible, R14 doesn't exist. Flashing (R26) parked. |
| Patser | R1 (+12–36), T 0.55–0.85, `strict` false (undertakes), tSignal 0.15–0.5, `driftMax` 0.03–0.1, `antic` low (R8 14% brake lights) | ✓ R17 (tSafe 0.25–0.4), signalling, R22. **✗ R24** (speeds up when overtaken) and **R14** don't exist; **✗ R15** overreaction: the patser gets the same CAH as everyone (coolness is global). |
| Pensioner | R1 (−13..−5), slow merge (`mergeKmh` 28: −13 km/h at merge) | ✓ R1, ✓ slow merge. **✗ R18 position**: merges at 0.80 of the strip, not at its start; slow needs a bigger gap, so it ends up late. **✗ R22**: leaves a closing lane latest (49 m) despite `mergeEarly` 0.8–1. R10 "waits" holds by its strict `tSafe`. |
| Grijze sok | R1 (−10..−4), R5 by `truckLove`/`Tdraft` (seeks a lorry) | ✓. Same **✗ R22** as the pensioner (67 m). Draft is off in spray (Q-14) ✓. |
| Family | the calm baseline; breaks none | ✓ (R8 6% brake lights, the lowest after ev). |
| White van | R1 (+6..+18), short gap, R11 (bias 0.04–0.14) | ✓ |
| EV smoothie | R11 (35% `hogger`), exact limit | **✗ R4 as ACC**: not an ACC, only quicker `react` (0.3–0.5). It is the only persona that is a hogger by persona, which overlaps the middle-lane cruiser. |
| Hogger flag (7% of all) | R11, ignores cars behind (`p` ≤ 0.04, no `behind` term) | ✓ R11. **✗ R25**: does not move right after being passed (0.27/min vs 0.60 otherwise). |
| Cruiser (new) | does not exist | — |
| Middle-lane cruiser (new) | does not exist; the hogger flag is the nearest | Proposal: **replace** the hogger flag with this persona. The flag already is the habit (bias toward the middle, deaf to the car behind); a persona gives it the foreign plate, the R25 reaction and a name in the cast viewer. EV's 35% hoggers stay as they are (a different habit: camping at the limit on ACC). |

Two flags across personas: **early mergers merge late** (pensioner, sok at closures and on the strip),
because "wants to go early" and "needs a big gap" pull against each other and the gap wins every time.
And **coolness is global**, so no persona can overreact to a cut-in (the patser should).

## Step 5: the jerky drift

**Cause.** The intent drift (:1798–1806) is a rate limiter: each frame it moves `drift` toward its
target by at most `0.3 × dt`. So whenever the target changes, the lateral speed jumps from ~0 to
0.3 m/s **in one frame**, holds, and drops back to ~0 **in one frame** when the target is reached.
The wander under it moves at 0.013 m/s (p50), so the drift is 20× faster than anything else a car
does sideways outside a lane change. And the car's nose follows the lateral speed directly
(`trafficView.js:234`, `slipAngle(latRate, v)`), so each jump is also a yaw snap of ~0.6° at 100 km/h
(~1.4° at 45 km/h) in one frame.

The target changes far more often than a car changes lane. Per lane change at density 8 there are
about six snaps (3,371 snaps for 523 lane changes; density 16: 5,781 for 658):

| What changes the target | snaps (density 8) |
|---|---|
| drift reaches its target and stops dead | 1,569 |
| wish on (half `driftMax`) | 831 |
| signal on (half → full `driftMax`) | 548 |
| wish off (drift returns) | 255 |
| signal withdrawn | 54 |
| wish flips side | 25 |

On top of that, **30% of wishes are dropped without a signal** (247 of 820 at density 8, lasting
p50 1.8 s; density 16: 653 of 1,406): the car edges 0.1–0.2 m toward the line at 0.3 m/s, stops,
then edges back. That is the "sideways movement before a car signals" with nothing after it.

**After a flash** (`flashFrom` :1896): `decT` 0.3 and `cooldown` 0.5 force a decision, `pressureT` 7
adds `p` +0.6 and bias +0.25. The probe flashed 192 idle cars in lanes 1–2 (density 8): only 35
signalled within 8 s, 28 moved, 24 drifted and never signalled. The example the probe printed:
nothing for 5.3 s, then 0.29 m/s for 0.4 s and a dead stop at 0.11 m (the wish), 1.5 s still, then
0.29 m/s again for 0.3 s (the signal), still, then the move. Two hops of 10 cm, each with a nose
twitch, read as a jerk; a real driver who decides to move over just starts a smooth lane change.
(The probe's phantom flasher was not in the lane lists, so the `behind` term did not add to the
pressure; with the real player the response is a little stronger, the shape is the same.)

**Fix** (slice B): drive the drift with a smooth second-order follow (lateral speed ramps up and
down over ~1 s, capped near 0.15 m/s) instead of a rate limit, so the nose never snaps; hold the
wish's drift for a minimum time before it may return (no out-and-back under ~3 s); and after a
flash, skip the half-drift: the driver either starts the signal or does nothing visible.

**Built 2026-12-14** (Q-30: this fix only; the wander and the attention states, R27 and R28, stay
for later). `src/traffic.js` (lateral block in `step`, `makeVehicle`, the drift resets in
`advanceMove` and `handOverAtNose`): the drift target now follows a second-order path — lateral
speed at most `driftSpeed` (0.15 m/s), ramping at `driftSpeed / driftRampS` (0.15 m/s², so ~1 s
to the cap) and slowing with the remaining distance, so the speed never jumps in a frame. A wish's
drift is held its side out for `driftHoldS` (3 s) before it may ease back; while `pressureT` is
set (a flash or the horn) the half-drift is skipped, so the driver signals or shows nothing.
Across a lane change the drift keeps easing to 0 while it blends out, so its speed stays
continuous at the start of the move too. `insertAt` also puts a newly spawned car at its wander
phase, so its first step no longer snaps it sideways by up to 0.19 m. `src/config.js`:
`driftSpeed`, `driftRampS`, `driftHoldS`. Nothing reads the drift for a decision, so the sim
output is unchanged (one run of `simtest` before and after: same numbers, and a hash of the
non-lateral state over 5 seeds at densities 8–16 for 4 min each matches `HEAD`; `personas`,
`moments`, `bottest`, `worldtest`, `junction` pass). `tools/simtest.js`
now also probes the lateral speed every frame and each wish drift: at density 12 the largest
one-frame speed jump outside a lane change is 0.020 m/s (limit 0.05), and no wish drift eases back
under 3 s (with `driftHoldS` near 0 the same probe finds 28.6%, the audit's 30%). A throwaway
flash probe (101 idle cars flashed, 10 min at density 8) found no half-drift during the 7 s of
pressure: 12 signalled within 8 s, 5 began an ordinary wish drift only after the pressure ended,
83 did nothing visible.

**To see it:** `npm run dev` with `?scenario=wave` (busy, many lane changes), or any free play at
density 12+: watch a car in the middle lane a few lengths ahead in the cockpit view. The twitch is
clearest at low speed, where the same 0.3 m/s is a bigger yaw.

## Step 6: candidate slices

Ranked by the audit's evidence: how often it shows, how visible it is, and how cheap it is.

| # | Slice | Rules | Value | Effort | Risk | Touches | Check that closes it |
|---|---|---|---|---|---|---|---|
| B | **Lane wander, attention states and a smooth pre-move drift** | R27, R28, step 5 | 4 | M | Low | step lateral block :1790–1810, `trafficView.js:234`, `makeVehicle` (wander amplitude, an attention timer; rng draws from the seed like `wetHabits` so seeds stay) | a lateral probe in `simtest`: no one-frame lateral-speed jump > 0.05 m/s outside moves, wish drop-outs < 10%, wander p90 ~0.3 m; sim output identical except lateral |
| C | **Look ahead before going right, and closing cars block** | R12, R17, R10 | 4 | S–M | Med | `evaluate` (right-lane `expSpeed` with a 300 m look, `returnT`), `followerSafe` (closing-time term) | the probe's R12 share (74% → under 30%) and R17 closing gaps; `pointless-lane` and `empty-signal` rates not up; simtest/personas pass |
| D | **Speed-first car-following in light traffic, with holding styles** | R5, R4, R15 | 5 | L | High | `idm()`/`computeAcc` (a free regime with action thresholds), a `hold` style per driver (cruise, manual, ACC), brake lights for coasting | the R5 probe (free regime changing speed < 15% of samples), R15 brake lights after a faster cut-in < 10%; every seed moves, so Q-19's numbers are re-run after |
| A | **Early making room at on-ramps, without lifting off** | R20 | 3 | M | Med | `evaluate` (a ramp-seen term for lane-0 cars), `laneLogic` | onrampsuite: lane-0 speed near the ramp not down, merger used the room > 20%, 0 lift-off |
| E | **The two new personas** (Cruiser; middle-lane cruiser replacing the hogger flag, foreign plates) | R2, R6, R25, R26, signalling | 3 | M | Low | `archetypes.js`, `makeVehicle` :464, `vehicles.js:275` (plate colour), `evaluate` (the hint pass and the hogger's reaction) | personas tool shows both; the R25 probe rate after a close pass > base |
| F | **No pointless overtakes, no speed-up when overtaken, chased while passing** | R23, R24, R14, R8 | 2 | S | Low | step :1737 (boost only when chased), `expSpeed` reach | a `passed-then-braked` detector; R8 brake share under 10% for ordinary drivers |
| G | **Night minority at 100, and early mergers that get out early** | R30, R22, R18 (pensioner) | 2 | S | Low | `makeVehicle` :427, `evaluate` closure term (urge lowers the gap demand), `stripLogic` | `speeds.js` night shows a ~100 group; persona probe: pensioner leaves a closing lane earlier than the leasebak |

**Order I'd take.** B first: it is the one thing you saw, it is cheap, and it changes only lateral
position, so every baseline holds. Then C, which fixes the most frequent wrong-looking move (back
right, then out again) with two local changes. D is the biggest win for "separate people" and the
riskiest; do it after Q-19 so the calibration has a stable car-following to stand on, and expect to
re-run Q-19's numbers after. A is still worth doing, and slice 3's deadlock would not repeat because
it never slows (no lift-off branch at all): a lane-0 car with no room left simply stays, and the
merger adapts, as now. E can come any time after B and C, since the Cruiser's strict R17 and its late
moves need C's closing-car check to exist. F and G are small tidy-ups.

The spray tune (median 3.5 s past grace) belongs with rain slice 2, not here.

## Not in this audit

- The slices themselves: they come back to you to pick in a pair session (not queued).
- A check of the `phantom-brake` detector: the forens run reports 11.3 per 10 min, but a plain
  headless run finds only 15 onsets of AI braking under −2 m/s² with no leader within 40 m in 12
  minutes of the whole road (9 for a leader just beyond 40 m and closing fast, 6 during the car's own
  lane change). So most of the detector's count is its 40 m look being short at 100 km/h, not
  drivers braking for nothing. Worth a look when the detectors are next fitted to your marks.
- The human following-gap number (see step 2): the lane matching needs checking before it is used.
