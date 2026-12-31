# Flow Driving

A calm traffic driving simulator set on Dutch roads: you're part of the flow, not racing through it.

![From the seat, dusk on the A12](docs/media/cockpit.png)

## Play in your browser

<https://mostlikely4r.github.io/flow-driving/> — desktop Chrome, Edge or Firefox, with a keyboard.
No install.

## The vision

**An authentic Dutch driving simulator where the game is being part of traffic.**

Four pillars decide every argument, in this order ([docs/vision.md](docs/vision.md) has the vision
and the milestones, [BACKLOG.md](BACKLOG.md) every feature):

1. **Authentic.** Dutch rules, roads, signs and driver habits. When in doubt, do what really
   happens on the A12 at 17:30, not what is convenient or "gamey".
2. **Readable traffic.** You can see situations build up and predict how they will play out.
   Drivers show what they intend through their position, speed and signals, just as good real
   drivers do.
3. **Calm.** Nothing rewards speed, reflexes or risk. Pressure comes from the flow, never from a
   timer or a score.
4. **Present.** It feels like being there. Light, sound and weight serve the moment you forget the
   screen.

## Run it locally

```
npm install
npm run dev        # opens http://localhost:5173
```

or double-click `start.bat` on Windows. `npm run build` writes the production build to `dist/`, and
`npm run preview` serves it.

`npm run dev` turns on the playtest tools: the drive journal (F8 marks, *End drive…*), the dev
overlay and `?scenario=` URLs. Add `?dev` to the hosted URL for the same; without it the game is the
plain player's game.

## Built with AI

The game is developed with Claude Code, in a plan → build → review loop: a spec per feature, a fresh
session to build it, and a review against the plan and the pillars. Those rules live in
[AGENTS.md](AGENTS.md) and the two commands in `.claude/commands/`; `CLAUDE.md`, `.pi/` and
`docs/specs/` are part of that workflow, not of the game.

## Contributing

An open project under MIT: better versions and forks are welcome. A pull request is judged by the
pillars above, in order, and by the headless checks. See [CONTRIBUTING.md](CONTRIBUTING.md) before
you start.

## License

MIT, see [LICENSE](LICENSE).

## For developers

Everything below is how the simulation works, what to tune, and the tools that check it.

### What's simulated

- **Traffic AI** (`src/traffic.js`): IDM car-following + MOBIL lane changes with Dutch rules:
  keep right, no overtaking on the right above ~55 km/h (some drivers break it when frustrated),
  trucks limited to the two right lanes at ~84 km/h with slow "elephant races", middle-lane hoggers,
  speeders, slow drivers. Drivers signal, wait for a gap, and cooperative drivers ease off to let
  a signalling car in, including **you** when you indicate. Flash your lights (F) at a left-lane
  dawdler and they'll move over sooner.
- **Your car** (`src/player.js`): power/drag physics, auto gearbox, cruise control in 1 km/h steps,
  optional ACC, curve-following steering assist for keyboard play. The front wheels steer and pull and
  the rear ones follow (F-88): no faster than hands can turn a wheel, wide when you brake or accelerate hard in a
  bend, with a body that leans. Near walking pace full lock is a real estate's circle of 11.8 m between kerbs, and
  from 50 km/h up the same key gives the same bend as before (`CONFIG.slowSteer`, F-72). Contact
  goes by the real angle of your car, and traffic sees all of it when it stands across the road.
- **Road** (`src/road.js`, `src/scenery.js`): endless procedural A-road with gentle clothoid curves,
  3 lanes plus a hard shoulder, concrete median barrier, guardrails, ditches, polder fields,
  hectometre posts, matrix-sign gantries, blue guide signs, 100 (6-19 h) / 130 (19-6 h) signs,
  viaducts, noise walls, lit stretches, farms, poplars, wind turbines, distribution centres
  (estates of 1-3 boxes with docks, trailers, an office and a lit logo) and **junctions** every
  3-6 km: exit signs, *afritbakens*, an exit lane, a bridge, and an on-ramp road that AI cars drive
  down onto the acceleration strip. The junction is a place **you can drive** (F-65): up the exit
  road, round either of its two roundabouts on the embankment, out along the crossing road, back
  onto the motorway, or over the bridge and down the far on-ramp onto the other carriageway, to
  drive on in the other direction. `npm run junction` drives that loop headless.
- **N-roads** (`src/nroad.js`, `src/nroadScenery.js`, F-31): the crossing road at every junction goes on
  as an 80 km/h road with one lane each way, a green strip between solid white lines, ditches, tree
  rows and oncoming traffic. Every 2-5 km it meets a roundabout where you take any arm: the same road,
  another N-road, or a 60 km/h side road that ends at a T-junction. The road is made as you drive, so it
  never stops, and the traffic gives way, goes round and turns off as you do. About one roundabout in
  three is the junction of another motorway: up its on-ramp, or over the bridge and on. Turn round and
  drive back and you are on the motorway you left. Beside most N-roads runs a narrow parallel road
  (`src/parallelRoad.js`) with cyclists and tractors. On in free play; `?scenario=nroad` starts before an exit.
  In the future's look (`src/futureNroad.js`, F-48) the same road is pale concrete with planters and water; `?tunnel=exit`
  starts before its exit, and F9 turns the two looks round.
- **The railway** (`src/rail.js`, `src/railScenery.js`, F-49): now and then, every 12 km or so, a double track comes out of
  a wood on your left, runs 50 m beside the motorway for about 2 km and bends away into another wood. Every one has
  an intercity that comes past while you are there, at a steady 140, lit from inside after dark. It is planned to
  meet you only while it is hidden in the wood; after that it never adjusts to you. At night one in five is a
  freight train at 95: a locomotive and a long dark row of containers and tank wagons. On the far track trains come
  the other way by a plain timetable, four an hour. You hear them (`src/audio.js`): a hum, the wheels over the
  joints and the air, under your own tyres when you drive and clear in a standing queue. It is there to look at and
  listen to: no traffic, sign or tool knows about it. `?rail=1` in dev starts you 1.5 km before one, at dusk
  (`?rail=night`, `?rail=day`; `?rail=freight`: at night, before one with a freight train).
- **The tunnel to the future** (F-48): 7 km down the road you start on it goes in under a river and comes out of a hill people live on,
  in the other world, at your own hour and in your own weather; 5 km on a second tunnel brings you back. A swell of
  light covers the change, laid behind the cars so you never lose the one ahead. **Start before the tunnel** and **Start in the far land** in the menu take you there
  (in dev also `?tunnel=1`, `?tunnel=far`, and `?tunnel=back` for the way home). Where it is: `src/tunnel.js`; its light and what you can see:
  `src/tunnelView.js`; the tubes, dyke, ship and hill: `src/tunnelScenery.js`. `CONFIG.tunnels` is on in free play only.
  Every hour and weather there has a sky of its own (`src/farSky.js`): a red sun in the haze, beams and now and then a rainbow in the rain, a crescent over moonlit cloud.
  When you come out an airliner takes off over you, its shadow first (`src/farAirliner.js`, `src/farAirlinerView.js`): always from the menu's button and
  the first time, after that on about one trip in six. A church and a canal's gables stayed old (`relicsNear` in `src/landmarks.js`).
  Cars and vans have a second body there, yours and its cockpit too, with the same driver, colour and lamps: `src/farCars.js`, `src/farCockpit.js`.
  The far land's exit (in dev `?tunnel=exit`) leads to an N-road that runs through a hill of terraced homes: `src/futureHill.js`, the light inside
  `src/hillLight.js`, the road's shape there `src/futureRoad.js`; `npm run hilltest` checks its traffic and that nothing stands in the way through.
- **Vehicles** (`src/carBody.js`, `src/workBody.js`, F-67): our own models, no bought or downloaded
  ones. Each car is one smooth lofted body; vans, lorry cabs, trailers and the caravan are rounded
  or flat-sided boxes in the same style. Windows, doors, grilles, hinges, plates and every lamp are
  painted on canvases and projected onto the body, so a vehicle is one draw, and its light signature
  (round, ring, light bar, one line across...) tells you who is driving. A clouded sky
  (`src/skyDome.js`) slides over the paint.
- Day (limit 100), grey, dusk and night (limit 130). Live interior and side mirrors.
- **Rain** (a menu toggle, or `?rain=1` in dev): most drivers leave longer gaps, drive a few km/h
  slower and pull away more gently, a pensioner a lot and a patser hardly at all. Lorries throw
  spray that blinds the car behind them: it drops back to where it sees past, or overtakes, and
  through your windscreen the view ahead goes too. Wipers, an overcast sky and a darker road, with
  every lamp drawn out in it as a long broken streak (`src/streaks.js`).

### Checks

No unit tests: the checks are headless tools in `tools/`, each an npm script. The full check before
a pull request:

```
npm run build
npm run simtest
npm run lateral
npm run personas
npm run moments
npm run bottest
npm run worldtest
npm run tunneltest
npm run guidetest
npm run junction
npm run crash
npm run landtest
npm run railtest
npm run roundabout
npm run nroads
npm run nroadprobe
npm run turnround
```

`npm run playtest` is the long one (minutes of traffic per seed, written to `playtests/bot/`).
`npm run rain` (about 3.5 minutes) runs the same seeds dry and wet on a plain road and at a lane
closure, and fails when the wet traffic leaves the ranges in `docs/specs/F-24-rain.md` (gaps,
speeds, closure throughput, time in a lorry's spray). `wet.<key>=<n>` tries another wet number.

`npm run junction` (about a minute) drives the aansluiting the way a player does — out, round both
roundabouts, over the bridge, down the far on-ramp and away — and fails on a hole or a step in the
surface, a wrong height, a missed direction flip or a collision (options: `seeds=1,2,3`). Every seed
is driven twice, with a stick and with yes/no keys (`keys=0` or `keys=1` for one of them). It drives the rings alone, with their traffic switched off.
`npm run roundabout` (about 2.5 minutes) lets those roundabouts run on 3 seeds and fails when two
cars touch on a ring, a ring car stands still for 2 s, the give-way median wait with a clear ring
is over 0.5 s, a car leaves after less than 1 s of indicator, the on-ramp stops carrying about
`rampPerMin`, the traffic's window drifts, or a ring or arm car is not drawn on the surface it
drives on (options: `seeds=1,2,3 min=5`).
`npm run nroads` (about 40 seconds) has the bot drive ten minutes of N-road (F-31), a different arm each time, and
measures the traffic at the roundabouts: collisions, cars that stand on a ring, the wait at the give-way line, queues,
indicators, where everyone goes against the weights, the on-ramps' flow and how full the road stays (options:
`--seed=1 --density=6 --min=10 --v`). `npm run nroads -- pocket` is the same for an hour, through at least 15 roundabouts
and back onto a motorway (about 2.5 minutes). `npm run nroadsuite` runs it at densities 3 and 6 on four seeds, and
`npm run nroadsuite -- pocket` four of the hours, with one verdict on how full the road stays.
`npm run nroadprobe` (about 2.5 minutes) drives off the motorway and along the N-roads (F-31) on 3 seeds, five
junctions each with a different arm every time, and once back onto the motorway. It fails on a jump of the car or
the road, a collision, two cars inside each other, a car standing on a roundabout for 2 s, a car that appears within
300 m, or a stretch that does not fill again within 60 s (options: `seeds=1,2,3 nodes=5`, `v=1` for details). It
does so with a stick and with yes/no keys (`keys=0` or `keys=1` for one; two processes take half the time).
`npm run turnround` (about 15 seconds) checks slow steering (F-72): the circle at each speed, the old steering
unchanged from 50 km/h, rear wheels that never slide sideways and front ones that go where they point (F-88), contact exactly where two cars touch, a turn in the N-road with keys and cars from both
sides, and both directions stopping for a car across the road (options: `seeds=1,2,3`, `v=1`).
`npm run crash` (about a minute) checks your own crash (F-70, `src/crash.js`): the test's cases on the game's road, no jump going in or
coming out, whose mistake each hit was, traffic behind a wreck, and that a drive without a crash is unchanged (`npm run crash -- hits fault`
runs only those parts; also `handover`, `after`, `quiet`, `ends`). `?scenario=crash-own` shows one: don't brake.
`npm run simtest` runs the traffic model headless and prints lane usage, speeds and collisions
(options: `density=20 lanes=4 player=120 plane=2 limit=130 min=6`).
`npm run lateral` (about half a minute) checks where cars sit in their lane (F-53, `src/wander.js`): how far they drift, nobody
over a line, no jumps, nothing sliding while it stands still, steady before a lane change, looking past a lorry only with
nobody beside it, and the bends. Drift must never change the traffic itself: `npm run lateral -- hash` before a change and
`-- expect=<hash>` after it. `?scenario=drift` shows it.
`npm run landtest` checks the land beside the road (F-68) over 40 km and three seeds: the ground to 16 m past the
asphalt is unchanged, no steps, flat at junctions, split zones and distribution centres, and every tree stands on
the ground and clear of the road. It also checks the far landmarks: 4 km or more apart, over open land and off every road.
`npm run railtest` checks the railways (F-49) over 100 km and three seeds, with and without splits: no bend under 1,000 m, clear
of every road, viaduct, building and tree, and the train beside you when planned at 80 to 170 km/h, never moved
while it can be seen and never changing speed; the freight trains at night, the timetable the other way, and never two trains
close together on one track. `npm run railsound` renders your car and a passing train through the game's own sound and
measures both in dB(A): the train below your tyres at 80 and 100, clear of the engine in a queue. Name a folder
(`node tools/railsound.js shots/railsound`) to get each case as a .wav.

`npm run guidetest` (a few seconds) checks the guideway's track (F-89): five seeds ride 1,000 edges each with random
choices and every node, join, crossing, speed and shift holds: the track never ends, stays smooth, clears what passes
below, tracks keep `noseGap` apart, the speed changes at most 1.51 m/s², old edges are let go, and a shift moves
every pose by exactly the shift.
`npm run guideshots` takes stills of the guideway and checks what you see (F-89): joints, joins, the shift, the budget, the bar (C, D6), and the
gatehouse, the sights and the gaze (E). `--only=E1` (or `C2`, `E4`, ...) runs one part, `--port=` lets two run side by side, `--gaze` prints the gaze at 10 Hz.
`npm run worldtest` holds the line between the sim and F-48's promised world: no sim module may
reach a future module or read `CONFIG.world`, the guideway spine stops at every bridge and viaduct,
and nothing below 4.6 m stands outside the median barrier.
`npm run tunneltest` checks the tunnel to the future (F-48) over five seeds: the stretch from 5.9 to 14.5 km clear of junctions,
viaducts, railways, landmarks and splits; which world lies where; the verge unchanged and the land rising to the dyke without a step; no
plant in the way; the guideway in the far land; your car between the tube's walls; ten minutes of traffic each way without a contact; the old places clear of the road;
the airliner clear of the hill, its shadow on you, in view for 15 s and heard after it has passed.
`npm run skyshots -- <dir>` takes stills of the far land's skies (`src/farSky.js`): every hour, dry and wet, on the motorway, an N-road and the guideway. `--bow` checks
that the rainbow stands opposite the sun, `--same=<dist>` that today's world is as in another build, `--cost=<dist>` what a frame costs beside it, `--budget` its draw calls and triangles in dense traffic; `--view=left,right,high` looks at the hills.
`npm run hillstest` checks the far land's hills (`src/hills.js`): 15 minutes of guideway and N-road at a time over five seeds, no land that visibly moves, and every road and sight on level ground.
`npm run landmap` plans the far land's one map (F-48, the high land) and saves it as `src/farMap.json`, about a minute; it also draws it into `runs/landmap/`. The game never plans, it only reads
the file (`src/farMap.js`; the land itself is `src/farLand.js`); the menu's "High land (try-out)", or `?high=1` in dev, drives on it (`CONFIG.highLand`, off until it is finished). Never edit the file by hand. `-- --salt=<n> --out=<file>` tries another country, `-- --same` checks that the file is what the tool makes, `-- --picture` only draws, `-- --views` only finds its viewpoints again (seconds).
`npm run maptest` checks the map in seconds: everything joins, nothing is too steep or too sharp, the guideway stays 3 m out of the land, roads keep apart, the loops close, and buildings and roads keep clear.
`npm run slopetest` checks what a slope does to a car (`src/slope.js`; a road that has `gradeAt(s)` goes up and down, F-48), on made-up hills, in about a minute: your car, the cruise, traffic over a hill of 150 m and the bot. `-- --only=B2` runs one part.
`npm run hightest` checks the N-roads on that map (`src/farRoads.js`, `src/farGround.js`) in half a minute: five drives of the bot over four links and a pass each, the land beside every road, the bridges, the way home from every hub, the guardrails and lay-bys, and what it costs.
`npm run highshots -- <dir>` takes stills of the high land from its roads: `--at=climb,top,valley,pass` or `--at=<link>:<metres>`, `--view=cockpit,chase,wide,left,right,back,above`, `--only=day,rain-dusk`, `--braking` with a car that brakes 60 m ahead.
`--walk=100` looks for holes in the land at so many places, `--pops` for anything that appears at once over a top, `--budget` gives its most draw calls and triangles, `--cost=<dist>` a frame's time against another build. `--dist=<dir>` takes a build that is there.

`npm run tunnelshots -- <dir>` takes stills of the way through and back, with a braking car 25 m ahead, by day, at dusk in rain and at night
(`--only=`, `--light=`, `--view=`, `--at=<m>`, `--turn=<px>`, `--seed=`); with `--pass` it takes the airliner every 2 s; with `--drive` it drives through both tunnels at 100 instead and reports the longest
frames, the shaders made on the way, draw calls and triangles.
`node tools/shot.js <dir> [day|dusk|night]` takes screenshots in headless Chrome or Edge (run `npm run build` first).
`npm run perf` (after `npm run build`) times the frame in headless Edge per setting and prints
draw calls a frame for the main pass and the mirrors; it fails when density 25 goes over the
1,500 draw calls a frame that instanced vehicles (F-54) exist to keep it under, or over 2.0 M
triangles a frame (F-67).
The screenshot and clip tools find Chrome or Edge on their own; set `BROWSER_PATH` to the browser
executable when it sits somewhere unusual.

### Tuning

Most behaviour is in the in-game menu (Esc). Everything else is in `src/config.js`.
Useful knobs in `src/traffic.js` → `makeVehicle()`:

| What | Where |
|---|---|
| How eager cars are to keep right | `veh.bias` |
| How willing they are to let others in | `veh.p` (politeness), `veh.coop` |
| Following distance | `veh.T` (time headway, s) |
| Lane-change duration / signalling time | `veh.lcDur`, `veh.tSignal` |
| Accepted gap when changing lanes | `veh.tSafe`, `veh.tSafePlayer` |

### Persona viewer

`C` from the pause menu, or "Meet the cast" on the title card: a turntable rig on a
bare lane against black — only the road and the cars, the world is put away while it is open. `L` swaps
lamp signatures, `V` the camera, `G` the headway gap.
Every line on the spec sheet is clickable: the rig grows to the lanes a behaviour needs and plays a
seeded demo staged from `scenarios.js` (`demo:<persona>:<trait>`), with captions detected from the star
car's live state. `Space` pauses, `1`/`2` are 0.5×/0.25× slow motion, `3` normal, `R` restarts, and the
sheet's *Back to the turntable* button (or `Esc`) leaves a demo or the gap view.
`?scenario=demo:sok:draft` runs one as an ordinary free scenario (dev mode).
`npm run personas` runs all of them headless and fails if a tell never fires, a demo collides or an
expectation does not hold (`node tools/personas.js --verbose` prints the captions).

### Scenarios

`src/scenarios.js`: repeatable situations for tuning the AI, in dev mode only. Open
`http://localhost:5173/?scenario=elephant` (Backspace restarts, O cycles to the dev overlay), or run
`npm run scenario elephant` for a headless timeline of who signals, merges and brakes
(`you=ai` lets an AI drive your car; run without a name to list scenarios).

`npm run abtest -- anticipation=0 anticipation=1` compares traffic settings over many seeds
(hard braking, emergency stops, truck overtakes, lane changes, speed).

### Proefrit (the drive journal)

`src/journal.js`, `src/moments.js`, dev mode only. Every drive is recorded to one JSON journal.
`F8` drops a mark while you drive; the pause menu (Esc) takes a one-line note per mark and
an *End drive…* button asks three optional questions, then POSTs the journal to the Vite dev server
(`playtests/human/<date>-<time>.json` — git ignores these; they are design history and the calibration
set, and stay on your disk). Outside `npm run dev`, *End drive…* downloads the JSON instead.
`npm run report -- playtests/human/2026-01-31-17-42-09.json` turns a journal into `report.md`:
rates per 10 minutes for each moment kind, the M1 check, a from-the-seat timeline, your marks and
their nearby detectors, and a health block. `src/moments.js` judges only what a driver in the car
can see; thresholds live in `CONFIG.moments`. `npm run moments` runs the detector cases (hand-built
journals) and then the stage test (`tools/momentstage.js`), which drives five staged situations
through the real sim and checks that the brake-light, indicator, empty-signal and pointless-lane
detectors read what the sim actually recorded (`only=ID`, `trace`, `order=reverse`, `dump=<dir>`).

### Playtest bot

`src/perception.js`, `src/botDriver.js`, `tools/playtest.js`: a deterministic driver that has
nothing but the keyboard. It sees only what a driver in the car can see (a whitelist of cues, no
intent or hidden sim state), and its output is held keys plus key presses, so it goes through the
same pedal ramp, cruise-control clicks and indicators as you.
`npm run playtest -- driver=forens min=20 seeds=5 tod=day` runs one child process per seed (traffic
ids are a module global) and writes `playtests/bot/<run>/` with a journal per seed, a bot trace
(`seed-N.trace.json`), `run.json` (arguments, commit, timings, checks, pass/fail) and `report.md`
from the same `buildReport()` a human drive uses. Options: `driver=slak` (the slowcoach) or
`driver=dwars` (short signals, late tight merges, a brake tap with nothing in front — the AI's
defences against a bad player; in the rain it is also the one that sits in a lorry's spray),
`scenario=closure`, `rain=1` (a wet drive; the journal and the repro line carry it), `seed=N`, `until=T` (one seed; prints the
player state, the nearest car per lane from the percept, the bot state and the last trace lines, no
report), `jobs=N`, `dt=1/60`, `cfg.<key>=<value>` (or `cfg=<json>` for a whole diff),
`<profile>.<param>=<value>` and `frames` (below). `npm run bottest` runs the headless tests:
perception geometry and range cut-offs, truck occlusion, a throwing proxy over every vehicle, the
import/DOM whitelist, the drift cue, synthetic following/cut-in/indicator cases, `dwars` (twitch
braking in the real sim) and determinism.

### Frames: looking at a moment

`npm run playtest -- … frames` shoots two stills — the bonnet view and the lane map with its
time-space diagram — at the three worst and the three best moments of a run, and puts them in
`playtests/bot/<run>/frames/` with the report. Each one carries the one-line command that
reproduces it, e.g. `npm run playtest -- driver=forens seed=3 until=412` (add `frames` to that line
to shoot the pair for that single moment). The stills need `npm run build`: they come from the
built game re-driving that seed in a headless browser (`main.js`'s dev-only `?dev&replay=` mode)
with the same bot and config as the runner. To prove it is the same drive, the replay's journal is
hashed without its header and compared with a fresh headless run stopped at the same moment; the
report says `same world` or, loudly, that the frames are of another drive.
`npm run frame -- seed=3 until=412 [driver=forens] [tod=day] [out=frames]` shoots one moment
without a report.
`npm run signals -- <journal.json | run dir> …` counts AI signal episodes (signal to move, signals
withdrawn after 6 s or more, re-signals within 20 s and who blocked them) for a human drive or a bot run (F-38).

### Look-dev tools

`node tools/glare.js <dir>` sets up a night scene with cars close behind and oncoming, for checking headlight glare.
`node tools/speeds.js [dayDensity] [nightDensity]` reports wanted vs driven speeds per archetype and lane.
`npm run jams [plain|queue|closure|wave|onramp] [--json]` (about 2 minutes) measures the near traffic against real motorway numbers (F-22): the plain road's flow and density, a queue letting go (discharge and start-wave speed), a 3 → 2 closure, the brake tap at two reaction times and whether an on-ramp jam clears, each with its target and PASS / FAIL.

`node tools/lineup.js <dir>` (after `npm run build`) parks one car of each archetype next to you (sides, fronts, mirror; day and night), every light signature, then the vans, lorries and the caravan from the side, behind and in front, for look-dev.
`node tools/lookshots.js <dir>` (after `npm run build`) shoots day, grey, dusk, night, rain at dusk and rain by day from the cockpit and the chase view (F-67), rain by night, a stopped queue in the rain at dusk (`rain-queue`, F-24), plus the open and enclosed land by day, at dusk and by night, the far landmarks (F-68) and the railway with its train by day, at dusk, at night and in rain (`rail-dusk`, F-49). A second argument picks some: `day,mark-night`.
`npm run carcheck` holds the F-67 bodies to the sim: each car's, van's and rigid's length and width, a lorry's and a caravan combination's length standing straight, against `src/variants.js` (±2 cm), and each body's triangles (near under 6,000, far under 1,200). It also holds the lamps of the far land's bodies to at least today's size, and checks that every vehicle wears the same bodies in traffic and in a crash (F-48).
`node tools/clip.js <scenario> [seconds] [chase|bonnet|cockpit] [off|ar-rel|ar-abs|dev] [out.mp4]` records a video of a scenario, or of free play with `drive` (needs ffmpeg). It loads the game with `?dev`. `--tod=night`, `--rain`, `--density=14` `--at=<metres>` (with `drive`) and `--nroad=<metres>` (with `nroad`: start on the N-road) set the moment, `--turn` with `--nroad` turns the car round there, `--far` with `--nroad` takes the far land's N-road, `--guide` with `drive` starts on the guideway's gate arm, and `--high=<link>:<metres>` with `drive` on a road of the high land.
With `--reel=<name>` the video goes to `runs/reel/` in the main checkout (not in git), where vibeview shows it on the play item that has `- demo: <name>`.
`node tools/nightroad.js <dir>` shows an empty unlit road lit only by your own lamps, then traffic.
`node tools/night.js <dir>` shoots the night mood on an unlit stretch and inside a sodium-lit one
(uses the `window.__game.teleport(s)` debug hook).

### Matrix signs and lane closures

`src/msi.js`, `src/closureView.js`: gantries every 500 m show a queue warning (flashing 50 / 70) behind slow traffic by themselves, and arrow / red cross / 70 around a lane closure. Closures appear at random in free play (`closuresPer10km`), or try `?scenario=closure` in dev mode. `node tools/closure.js [lanes] [density] [closedLane] [minutes]` checks safety and throughput headless.

### On-ramps and junctions

`src/junctions.js` places a junction every 3–6 km from s alone (block 0 fixed at 2500, so free play
meets one within a minute), nudged clear of the matrix and ANWB gantries. A junction is a place on
the road: a blue exit direction sign at 1200 m and at 600 m, the 3-2-1 *afritbakens* at 300/200/100
m, the exit lane opening (`exitStart`), its gore (`exitGore`), the bridge over the motorway, and
then the on-ramp road coming down from the crossing road to the acceleration strip. Both
carriageways get the same junction mirrored, and it is lit from the exit lane to the end of the
strip. Scenery draws it; nothing else has to know where a junction is.

`src/traffic.js` (`addRamp`, `stripLogic`, `mergeReady`): the ramp road and the acceleration strip
(`invoegstrook`) are both lane −1 — the ramp road upstream, the strip from `s0` to `s1`. Cars appear
at the top of the ramp road at ~50 km/h (trucks 35), drive down it, indicate left from 100 m before
the strip, speed up to lane-0 speed and merge into the first safe gap; near the end they take a
tight zipper gap. Over the second half of the strip the speed-match gate widens by `mergeRelaxKmh`,
and a merger that is too fast for lane 0 eases toward its speed (a virtual leader, above
`mergeLiftMinKmh`) instead of overtaking it on the strip. A merger gives way, and lane 0 makes no
room on purpose — measured, see F-20. No car appears out of thin air on the motorway, and none
appears while you are within `rampSpawnHoldM` of a ramp top.

**The run-out** (F-20 slice 4): the paint ends at `s1`, but a car that found no gap there does not
stand still. It keeps rolling for `rampRunoutM` (150 m) along the hard shoulder, indicating left, at
`runoutUnderKmh` (5 km/h) under the lane-0 car alongside or within 30 m — floored at 15 km/h so it
never crawls beside a queue — and never undertakes lane 0 on the shoulder. From the middle of the
strip on, and along the run-out, it takes the Dutch gap instead of a big one: `mergeFollowM` (9 m,
two car lengths) in front of a follower that need brake no harder than `mergeFollowB` (3 m/s²) by
`idm` — firm, but short of the −4 the tool counts as hard, and the IDM term carries the closing
speed, so this makes merging at speed easy, not pulling out from a standstill. With you as the
follower the limit is the zipper's 1.8. The first half of the strip and every ordinary lane change
keep the old gap tests. Only with lane 0 jammed the whole way does a merger stop, at the end of the
run-out (`r.sEnd`): an invisible, AI-only stop marker. There is no wall there for you — past a
strip the hard shoulder is just the hard shoulder, and a run-out car follows you on it. The lane map
draws the run-out in a lighter tone than the strip, and the dev overlay says "run-out · 60 m left".

**Exits** (F-21): the same junction works the other way round. About `exitShare` (12%) of the cars,
vans and caravans passing it leave there, and `exitTruckShare` (8%; 30% where the junction has a
distribution centre, matching its ramp's lorries) of the lorries. Each is rolled once, as it crosses
2500–1000 m before the exit lane, so a car that appears closer than that never leaves there. From
`exitGoM + exitGoSpreadM × mergeEarly` metres out (700 m for a patser, just before the 600 m sign;
1.8 km for a careful driver, before the first blue sign) a leaving driver works right one lane at a
time and stops overtaking; because it has to get right, not because it is worth it, it wants that
move and its indicator stays on (ordinary drivers withdraw a signal that leads nowhere). In lane 0,
from `exitSignalM` (300 m, the first
*afritbaken*) it indicates right and keeps it on, and from 40 m past the exit lane opening, once the
signal has been up for `tSignal` and a second and the lane is clear, it crosses at motorway speed.
On the exit lane it slows for the exit road — `exitGoreKmh` (70) by the gore, then 40 km/h before
the top, never harder than −2.5 m/s² — and stops at the give-way there, where it waits `exitWaitS`
and is gone (while you are within `rampSpawnHoldM` of the top it waits on). No extra slowing in
lane 0: the exit lane is where you brake. A car that is still in the wrong lane 30 m before the gore
gives up and drives on, so nobody dives across two lanes or the gore.

Exits exist in free play when `exitsFreePlay` is on (one per junction, added while its roll window is
in range and taken off once the top is behind you) and at every `sc.junctions` entry of a scenario
(`exit: false` opts out). `?scenario=exit` puts you 2 km before junction 0 with a quarter of the cars
leaving there. `npm run exits [--lanes=3] [--density=8] [--seed=7] [--min=10] [--share=0.12]`
measures how many leave and how many miss (and the lane they gave up in), how early they were in
lane 0 for good, the shortest indicator, the speed they cross at against lane 0 there, lane-0 speed
through the exit, what the cars behind them brake, collisions, emergency stops, stops on the exit
lane, the queue at the top and the vehicles in range; `--share=0` is the control (it draws no random
numbers, so it is the same run with nobody leaving). `npm run exitsuite` runs 2 and 3 lanes × density
8/12 × seeds 7/8/9/10 with a control per run (about 5 minutes) and checks the section 3 lines of the
F-21 plan.

Free play adds one ramp per junction while it is in the simulated range (`rampsFreePlay`, off =
scenery only), at `rampPerMin × densityScale`. `?scenario=onramp` places you at junction 0, before
the exit lane and the bridge; `onramp-busy` is the same junction with twice the traffic and twice
the ramp flow. `npm run onramp [lanes=3] [density=12] [perMin=6] [minutes=10] [seed=7] [road=400]`
measures merges (and how many of them are in the run-out), gaps, stops and where they stood (on the
strip, in the run-out, at the hard end), stops per merge, ramp-road time, speed at the end of the
ramp road, follower braking under −2 and under −4, lane-0 speed near the ramp, throughput, the merge
gate (seconds spent faster or slower than the speed a merger compares itself with) and courtesy (how
often lane 0 could make room and the merger used it), and prints one `JSON` line with `--json`
(`road=0` is the slice-1 strip without a ramp road; `CFG_<key>=<value>` overrides, as in
`closure.js`). `npm run onrampsuite` runs the 24-run matrix (2 and 3 lanes × density 8/12/16 ×
seeds 7/8/9/10, about 4 minutes), prints it with those columns and checks the section 3 lines of the
current F-20 plan as pass/fail against `tools/onramp-baseline.json`; `--save` writes that baseline,
`--runs=4` runs only the first four density-8 runs. Knobs: `rampRoadM`, `rampTopKmh`,
`rampStripM`, `rampRunoutM`, `runoutUnderKmh`, `rampPerMin`, `rampSpawnHoldM`, `rampEntryKmh`,
`mergeKmhDefault`, `mergeRelaxKmh`, `mergeLiftMinKmh`, `mergeLastM`, `mergeFollowM`, `mergeFollowB`,
`junctionEveryKm`, `rampsFreePlay` in `config.js`, plus `mergeKmh` per archetype.

### Lane map

`src/lanemap.js`, U: overhead view of your carriageway, cars coloured by speed; press U again for a time-space diagram of your lane (waves show as bands creeping down). `,` `.` zoom. `?scenario=wave` provokes one (dev mode); `node tools/wave.js` measures how it grows or damps.

### Radio

`src/radio.js`, Y: your own music folder (menu, Esc), or a stream URL of your own pasted into
the menu. No built-in stations: a game on GitHub should not hard-link a broadcaster's streams.
Streams use a plain `<audio>` element on purpose: routing cross-origin streams through Web Audio
plays silence. On the hosted (https) build an `http://` stream is refused with a toast, because the
browser would block it as mixed content.

### Driver archetypes

`src/archetypes.js`: a persona sets both a car's look (paint, stance, tint,
light signature) and, about 70% of the time, its driving style. Leasebak, Patser, Pensioner,
Grijze sok (slipstreams trucks, `?scenario=sok`), Family, White van and EV smoothie; `?scenario=cast` shows them all (dev mode); `archetypes` in config.js scales how common they are. Try `?scenario=archetypes`.
