# F-69: the sound of the road, and lamps mirrored in the wet (with F-24 slice 2)

Status: specced 2026-12-24. First the recordings are chosen with the user, then two build slices; stop after slice 1
for the user to try.

## Why

- The vision (`docs/future-vision.md`, adopted 2026-12-24) calls sound half of presence and the cheapest half.
- *Decided (user, 2026-12-24):* the game may use **recorded sound** for tyres, rain and passing cars.
- *Decided (user, 2026-12-24):* the recordings are **free CC0 recordings**.
- *Decided (user, 2026-12-23):* the wet-dusk jam is a picture they love. Lamps doubled in the road are the heart of it.

Where the premises come from:

| Premise | Source |
|---|---|
| Tyres and rain are where made-up sound is weakest | the vision; the user agreed to recordings for them |
| Fitting CC0 recordings exist | looked up 2026-12-24, from titles and descriptions; **nobody has listened to them yet** |
| Loops from different cars and microphones will sound like one place | **a guess**, and the main risk; slice 1 stops for a try |
| Streaks give the wet look without a true mirror | **a guess**; slice 2 is small, so it is cheap to find out |

Everything not marked *decided* is a proposal: the builder may change numbers and names if a look, a listen or a measurement
says so, and notes why here.

## The picture

At 100 you mostly hear your own tyres, not the engine. The asphalt changes from quiet to coarse, and you notice before you see
it. A car goes by as a short swell. A lorry is a wall that you slide along. Then it rains: a steady patter on the roof,
the hiss of water under the tyres, the wipers. You pass under a bridge and for one second the rain stops. It is dusk, the queue
stands still, and every tail lamp has a long red streak below it in the road.

## Baseline

- `src/audio.js`: everything is made by code. Tyres and wind are filtered noise that follows speed. The six nearest vehicles have
  a voice each, the same noise with a different filter for a lorry, with direction and a Doppler effect. Engine from
  three oscillators; horn, relay, beeps, scrape and crash too.
- It knows nothing of rain, wipers or the road surface.
- `src/main.js` picks the nearest vehicles and passes `interior` for the cockpit view.
- The radio is a separate `<audio>` element (`src/radio.js`).
- `src/wipers.js`: one sweep up and back takes 1.2 s.
- `Scenery.setWet`: darker, slightly glossier asphalt. No lamp shows in the road. Lamp glows are one additive draw call
  (`GlowSystem` in `src/fx.js`, filled by `TrafficView.glowPart`).
- The whole build is about 1 MB.

## Rules

- **Looks and sound only.** Nothing in the sim, bot or journal changes.
- **CC0 only**, checked on the file's own page on the day it is fetched. Not "royalty free", not CC BY, not "free for games".
- **Calm:** no sound startles. Nothing is louder than the tyres at 100, except a crash and the horn.
- **Never a hole:** if a file fails to load, today's made-up sound plays in its place.
- **Swapping a sound means replacing one file.** The user may put in their own recordings later.
- **Readable:** a streak never looks like a lamp, and never hides a line, a brake lamp or an indicator.

## Step 0. Choosing the recordings (with the user)

An agent cannot hear them, so the user listens and picks. Then fetch the picks: the user's yes to the exact list, with file
names and sizes, comes before any download. Freesound needs an account for the originals, so the user downloads those
themselves; BigSoundBank showed plain download buttons.

Candidates, all listed as CC0 on 2026-12-24 (Freesound through its CC0 filter, so check each page):

| Needed | Candidates |
|---|---|
| Tyres inside, dry | Freesound: *Highway drive interior* (gecop, 0:50, steady, Belgian motorway); *191115_SkodaRoomster_Autobahn_ST* (blaukreuz, 4:42); *Car Interior 1–3* (callmethefoo, same car on different surfaces). BigSoundBank: *Car interior, 90 km/h* (3:14); [*Car, Interior, 80km/h*](https://bigsoundbank.com/car-interior-80km-h-s0505.html) (1:01) |
| Tyres inside, wet | Freesound: *Drive Car in Rain Interior with Windshield wiper* (Borgory, 4:33); *carinteriorrain_long* (j1987, 13:18, mp3) |
| Car passing, dry | Freesound: *Traffic passing by on freeway* (nickeverest69, 2:10) |
| Car passing, wet | Freesound: *Passing Car (Wet road)* (Breviceps, 0:06, about 100 km/h); *single car drives by on a wet country road* (Garuda1982, 0:39) |
| Lorry passing | Freesound: *Cars and trucks passing by on a wet road* (klau78, 1:33). A clean dry one is **still to be found** |
| Rain on the roof | BigSoundBank: [*Rain on car roof*](https://bigsoundbank.com/rain-on-car-roof-s1293.html) (1:50); *Big rain on car roof* (1:23) |
| Wipers | BigSoundBank: *Windshield wipers, slow #1–#3*; Freesound: *Car wipers* (domenicodr, 0:45) |

- Listen for: no voices, music, blinker or gear change in the piece you use, a steady speed, and little engine.
- Two dry pieces are needed that differ clearly: a quiet and a coarse surface, from the same car if possible.
- Originals go outside the repository. `docs/sound-credits.md` lists every file: title, maker, page, licence, date and which seconds
  are used. CC0 does not ask for credit; we give it anyway.
- Cut and compress with ffmpeg, which is on this machine (checked 2026-12-24).

### The listening list (2026-12-29)

Each page below said CC0 on 2026-12-29; check again on the day of the download. No audio was fetched and nobody has listened yet: the
order is a guess from titles and descriptions. The user picks at the PC, one per row or "none", with the good seconds if possible.

| Needed | Try first | Then |
|---|---|---|
| Tyres, quiet and coarse (two pieces) | Car Interior [1](https://freesound.org/people/callmethefoo/sounds/744442/), [2](https://freesound.org/people/callmethefoo/sounds/744443/), [3](https://freesound.org/people/callmethefoo/sounds/744444/) | [Belgian motorway](https://freesound.org/people/gecop/sounds/521766/), [Skoda, Autobahn](https://freesound.org/people/blaukreuz/sounds/520999/), [Skoda, concrete grid](https://freesound.org/people/blaukreuz/sounds/592017/), [Citroën C3 at 90](https://bigsoundbank.com/car-interior-90-km-h-s3097.html) |
| Tyres, wet | [carinteriorrain_long](https://freesound.org/people/j1987/sounds/123021/) | [Opel in rain](https://freesound.org/people/Borgory/sounds/650763/), with wipers in it that would clash with ours |
| Car passing, dry | [Freeway traffic](https://freesound.org/people/nickeverest69/sounds/795499/) | |
| Car passing, wet | [Single car, country road](https://freesound.org/people/Garuda1982/sounds/613963/) | [Passing car, 6 s](https://freesound.org/people/Breviceps/sounds/462862/) |
| Lorry passing, dry | [Truck and trailer, Berlin](https://freesound.org/people/Profispiesser/sounds/583300/) | [Full trailer, 4 s, phone recording](https://freesound.org/people/JuhaniSankari/sounds/663373/) |
| Lorry passing, wet | [Cars and trucks, wet road](https://freesound.org/people/klau78/sounds/648786/) | [Trucks in heavy rain](https://freesound.org/people/kyles/sounds/454256/) |
| Rain on the roof | [Rain on car roof](https://bigsoundbank.com/rain-on-car-roof-s1293.html) | [Big rain](https://bigsoundbank.com/big-rain-on-car-roof-s1294.html) |
| Wipers | Slow [1](https://bigsoundbank.com/windshield-wipers-slow-s1509.html), [2](https://bigsoundbank.com/windshield-wipers-slow-2-s3111.html), [3](https://bigsoundbank.com/windshield-wipers-slow-3-s3112.html) | [Car wipers](https://freesound.org/people/domenicodr/sounds/607129/) |

## Slice 1: the sound

### Step 1. The sound files

- Short mono pieces in `src/sounds/`, compressed, **at most 2 MB in all**: loops of 6–15 s, passes of 3–6 s.
- `src/sounds.js` loads them after the start screen shows, so the first picture is not later than today. It holds one table:
  name, file, volume, and the speed it was recorded at.
- Loops are joined in code with a crossfade, so the compression leaves no click. Two copies of a loop run a different
  length apart, so you do not hear it repeat.

### Step 2. Your own tyres

- Three loops, blended: quiet asphalt, coarse asphalt, wet. Volume and pitch follow speed, pitch by no more than about 20%
  either way. Below 30 km/h they fade to a soft roll and are silent at a stop.
- **Surface:** a function of `s` and the seed: mostly quiet asphalt, with stretches of 1–4 km that are coarse. The change is a
  seam you hear once. The coarse stretches also look a little lighter.
- Wet: the wet loop comes up and the coarse difference shrinks. After rain is switched off it fades over a few seconds.
- Grass, water, wind and scraping stay made by code.
- The engine stays made by code, but quieter at steady speed: at 100 the tyres are clearly louder. It comes forward when you accelerate.

### Step 3. The others

- **Along with you:** cars that pass slowly have a steady loop placed where the car is, as now, with a car and a lorry version, dry and wet.
- **Oncoming:** they flash by, so they get a recorded pass, started so that its peak falls when the car is beside you.
- **A lorry** is a wall: low and wide, all along its length instead of one point. In the rain it adds the hiss of its spray.
- Eight voices instead of six, chosen by how loud they would be instead of only by distance.
- Inside, everything outside is duller and softer. In the bonnet and chase views it is open.
- In a standing queue it becomes quiet: idling engines close by, the rain, and nothing else.

### Step 4. The rain and the wipers

- Rain on the roof in the cockpit view; a softer, open rain in the others. Not louder with speed.
- **Under a bridge the roof goes quiet** for as long as you are under it.
- Each wiper sweep sounds in time with the blade you see.
- The radio stays easy to follow with rain at 100; lower the road, not the radio.

**Stop here for the user to try.** The answer does not change slice 2, so its play item does not block.

## Slice 2: lamps in the wet road

### Step 5. The streaks *(built 2026-12-28)*

- For each lamp that shows a glow, in rain: a long soft streak on the road below it, towards you, in the lamp's colour. Tail,
  brake, indicator, head and running lights, lorry markers, street lamps and lit matrix faces.
- It lies on the road at the place where a mirror would show the lamp, given its height and your eye's height, and is
  stretched along your line of sight. As ground geometry it goes behind cars that stand in front of it.
- **Broken up:** the asphalt's grain and the wheel tracks cut through it, so it shimmers as you move and is never a clean stripe.
  Stronger further away, weaker near your bonnet.
- **By light:** strong at dusk and at night, faint by day and in grey.
- About 250 m far, one draw call, in the manner of `GlowSystem`. In the main view only: it is made for one eye point, so the
  mirrors do not get it.
- The wet asphalt gets smoother in the wheel tracks, so the sky shows there too.
- Not on grass, and not on a dry road.

**As built** (`src/streaks.js`, `StreakSystem`):

- One instanced quad per lamp on the road between your eye and the lamp. For its spot of road the shader works out how far the
  wet surface must tilt to throw the lamp into your eye, so the length, the width and the place of a streak follow from the
  lamp's height, your eye's height and the distance, for a tail lamp and a 12 m street lamp alike. A glancing angle mirrors more, which
  makes it strong far away and weak near the bonnet.
- `GlowSystem.sink` passes every glow on, now with the height of the road under it; `feedStreaks` in `main.js` adds the lit matrix faces.
- **On asphalt only, by stencil:** the paved materials write 1, the paint writes 0 (`markPaved`). So never on grass, and the lines cut
  clean through a streak, as in the drawing (`rain.jpg`). The composer's targets got a stencil buffer for it.
- **A car in between blocks it** (not in the plan): without this, streaks of lamps you cannot see came out from under the car
  ahead of you. Lamps over 2.6 m shine over the cars.
- **Never white:** all streaks on one spot together fill up to 0.42 of full brightness, in their own colour.
- The ripples are fixed to the road, sized to what a pixel still shows at that distance, and smooth out with speed.
- The rain's look (road, streaks) and the light now blend in under a second; the drivers and the sky still switch at once.
- `Scenery.setWet` takes 0..1; the wheel tracks go to roughness 0.36 in the wet. The connector's asphalt gets wet too: it stayed dry.
- Your own lamps' glow now follows the road's height: on an N-road it hung below the lamps.
- Full check 2026-12-28, side by side: 36 s (junction 31, bottest 15, simtest 12). Measured: one draw call more. Frame time at dusk in the rain at density 25, old and new build in turns in one
  browser: median 14.6 → 15.3 ms (+4.8%); by day in the dry, where nothing is drawn, 15.2 → 15.7 ms, so a good part of it is noise.

## Edge cases

- Sound off (mute), volume 0, a paused game and a tab in the background: all loops stop, and return without a bang.
- The browser gives no sound until the first click, as now.
- You switch rain, time or view while driving: everything blends in under a second.
- Crossing to the other carriageway: "oncoming" is then the side you came from.
- The promised world: same sounds. Its own come with F-48.
- Lamps on ramps, the roundabout and flyovers have a height: the streak lies on the road under the car, not at y = 0.
- A hundred lamps in a wet jam: streaks add up to a red glow, never to white.

## How we'll know

After each slice:

- The full check from `AGENTS.md`, with the sim tools printing the same as before. Run independent tools side by side, but never
  next to `perf`.
- `npm run perf -- cockpit`: at most 5% more frame time and 5 more draw calls than before, in the same sitting.
- **Slice 1:** new `tools/soundtest.js` (`npm run soundtest`), under a minute, in a headless browser: renders fixed situations to a
  file (standing, 50, 100, coarse, wet, a lorry passing, under a bridge) and checks that nothing clips, that loop seams have no jump, that 100 is
  louder than 50 and standing is quiet, and that the tyres are above the engine at a steady 100. It also checks the size of the folder,
  that every file is in `docs/sound-credits.md`, and that a missing file falls back.
- **Slice 2:** `node tools/lookshots.js` for rain at dusk, night and day, in moving traffic and in a queue. Beside them:
  `docs/media/future/rain.jpg` and `look-wet.jpg`. Brake lamps and indicators still stand out at 150 m.
- A tool cannot say whether it sounds right. That is the user's try.

**Try it (slice 1):** headphones on, `npm run dev`, cockpit, Day at 100. Drive until the road surface changes, and pass a lorry
slowly. Then switch on **Rain** and drive under a bridge. Does anything sound like a loop, or like a different car?

**Try it (slice 2):** Dusk with **Rain**, and stop at the back of a queue. The tail lamps should stand double in the road.

## Not doing

- A true mirror of the scene in the road: it draws everything again, and that room is for the land and the train.
- Recording it ourselves now; single files can be replaced later.
- Recorded engine, horn or indicator.

## Needs first

Slice 2 is built; slice 1 is not. F-24 slice 1 and F-67 are in the repo. Slice 1 needs step 0. Slice 2 needs nothing. The land (Q-39) also touches `src/scenery.js` and
`src/main.js`: do not build at the same time as the step 2 surface or slice 2.

## Not in this build

- The crash's sound: with the crash (F-70).
- Thumps of bridge joints and the rumble of the edge line. The motorway hardly crosses a bridge yet; that comes with the river bridge (F-58).
- Trains, planes, wind over a bridge, tunnels, a bicycle bell: with the things themselves.
- Radio presenter and traffic reports.
- Puddles, standing water and loss of grip.
