# Play evidence, 2026-12-04

Run for the eight open `PLAY.md` items: what the headless tools say, the stills I looked at, and the
one line each item still needs from you. Scratch sheet — delete it once the items are ticked.
Images live under `shots/` and `playtests/bot/` (both git-ignored).

---

## P-8 · The split — the probe passes, and the branch reads in the cockpit

`node tools/splitprobe.js seeds=1,2,3` → `ok: both groups on every seed · 184.2 s`

- chose continue at 117 s / branch at 116 s on all three seeds; re-base 211–213 s on the branch;
  lanes/limit follow the branch after it (2 lanes, 100); 0 crashes.
- Window count after the cut: 84–89 continuing (target ~62) and 52–55 on the branch (target ~41) —
  reported as info, not a failure.

Stills (`shots/p8b/`): `f165.png` the fourth/fifth lane area opening on the right under the gantries;
`f185.png` under the viaduct, the branch heading off right with its own guardrail, main road clear.
Reads as a wegsplitsing; the choice is not ambiguous. The branch lanes' guide dashes are faint from
the cockpit at 95 km/h — a look, not a bug.

**Left for you:** do the 2-lane road feel like somewhere else (P-8's last question). One glance.

## P-9 · The rolling zip — every jams case passes

`node tools/jams.js closure` → `all PASS` (closure d14+d20 through-flow 42.0, target 40–50;
cars-only 46.6 ≥ 45; 0 collisions, 0 emergency stops at d 9/14/20).

- lane 1 ↔ 2 swaps: 174–234, **0 alongside the block**.
- zips: 141 at d 9 with median 52.4 km/h (9% under 5 km/h); at d 14 median 11.6 km/h with **33% from
  a standstill** — the caveat P-9 already names.
- `shots/p9/`: `f45.png` the 90/70 signing and the red cross ahead; `f75.png` at the cross at 54 km/h
  with the queue band and the time-space fan in the lane map.

**Left for you:** nothing but the feel of the crawl. One glance at `f75.png`.

## P-6 · Jams — the let-go band measures, the closure-frames show it

`node tools/jams.js queue` → `all PASS`: discharge 1700 veh/h/lane (1650–1850), start wave 18.7 km/h
travelling back (15–20), 0 collisions after the opening. That is the band running back towards you.

**Left for you:** the same two closure stills as P-9 (they are the queue you described). Note the
closure still jams more than real at Traffic 9 — that is Q-25, already known.

## P-7 · The guideway — the rules are covered headless; the visuals are half-covered

`node tools/worldtest.js` → 0 failures: 23 km of track walked high on 18.9 km, 10 bridges at 1.8 m
headroom, branches on 6 junction sides, 25 split nodes in 500 km, "the promise stays out of the way".

`shots/p7/`: `f80.png` the guideway deck overhead with a Y-pillar and lorries on the deck;
`f115.png` the deck sinking low beside the bridge. Nothing clipping in either.

**Gap:** the drive got caught in a queue (18 → 0 km/h) short of the junction, so the *branch over your
lanes* and the night pass were not reached. If you want that covered, say so and I will re-shoot at
Traffic 4 (about 10 minutes); otherwise these two stills are the evidence.

## P-1 · Proefrit frames — works as built

`npm run playtest -- driver=dwars min=10 seeds=2 frames`: both seeds pass, 6 moments in 391.7 s, each
with a bonnet still, a lane-map still and a repro command. Two frames did not reproduce the run's
body hash (see the report's frame notes) — worth knowing before trusting a still.
Report: `playtests/bot/2026-12-04-22-31-22-dwars-day/report.md` (§4 ends with the six moments).

**Left for you:** skim the six `frames/*-bonnet.png`. They are legible (bonnet view, mirrors, HUD).

## P-3 · F8 marks — you can rule on stills instead of driving 20 minutes

The same run's §4 timeline is a list of *detected* wrong-feeling moments, which is what slice 4 needs
labelled: `forced-brake` (the bot braking 3.0–4.1 m/s²), `empty-signal` (indicated 8–11 s, no move),
`phantom-brake` (braked with nothing visible ahead), `pointless-lane`, `pop-in`. The six stills are the
worst and the best of them: `d1-t194.9-empty-signal`, `d1-t256.4-let-in`, `d1-t348.9-empty-signal`,
`d1-t357.7-let-in`, `d2-t164.4-phantom-brake`, and one more in the report.

**Left for you:** for each of the six, "wrong" or "right". That gives the calibration labels without a
20-minute seat session. The seat still tells you the *feel* — keep one 10-minute drive if you want it.

## P-5 · Driver rules — the audit needs reading, not driving; the decision is Step 6

Step 5's jerk is already measured, not something to spot by eye: 3,371 lateral snaps per drive at
density 8 (1,569 of them the drift reaching its target and stopping dead), 30% of wishes dropped
without a signal. Nothing to look at; the fix is written.

Verdicts that are not a plain "conforms" (the rest of the 30 rules are):

| rule | verdict |
|---|---|
| R30 night 100 minority | missing |
| R4 holding styles | missing |
| R5 free vs following | missing |
| R14 chased while passing | missing |
| R20 making room early | missing |
| R25 hogger reacts to a hint | missing |
| R28 attention states | missing |
| R6 jam gap | tune (re-check after Q-19) |
| R7 accordion | can't check yet (after Q-19) |
| R8 overtake without slowing | tune |
| R10 who is first | tune |
| R12 look ahead before right | tune |
| R15 cut-in changes nothing | tune |
| R17 closing car blocks | tune |
| R22 closure early | tune |
| R27 wander, lean, no jerk | tune (the jerk you saw) |
| R13, R16, R19 | can't check yet (probe limits, not the sim) |

**The decision:** step 6 proposes seven slices in the order B → C → D → A → E → F → G (B is the jerk,
C is the look-ahead before going right, D waits for Q-19). Say "the audit's order" or name a different
first slice, and I write the spec.

## P-4 · Rain — the check is red, and it is thresholds, not the rain

`node tools/rain.js` fails 5 checks today: gap growth +5% (target 15–35%), a car 10.4 s in spray
(grace + 8 s), closure throughput 79% of dry (target 85–90%).

The same tool at `fd122c2^` (the tree just before F-22's jams calibration) passes all of them —
closure 86%, gaps +19%, no long spray. `tools/rain.js` was never re-baselined after F-22 and the
rolling zip changed traffic.js, so its thresholds are fit to the old car-following. It is not a rain
regression, and it also makes the F-53 audit's R29 line ("`npm run rain`: 85% adapt") stale.

**Left for you:** say go and I refit the F-24 numbers in `rain.js` against the current model (then the
play item is a look again). The look itself, from `shots/p4/`: overcast sky, wet dark road, a spray
plume at the lorry, the wiper arm up in the cockpit, interior goes very dark. The 30 m / 75 m spray
claim is covered by the headless spray share, not by these frames.
