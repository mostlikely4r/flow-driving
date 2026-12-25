# F-68: the land beside the road

Status: built 2026-12-25, both slices. Waiting for the user's tries: slice 1 is P-16, slice 2 is P-17.

## Why

- *Decided (user, 2026-12-24):* the future vision is adopted, with Present as the fourth pillar. Its rule is that
  the weakest thing in view sets the quality.
- *Decided:* the land goes straight into the game, not into a separate test.
- *Decided:* the land **alternates between open polder and enclosed stretches**.
- *Decided (2026-12-23):* our own work, no bought or downloaded models. Nothing may jar; it need not be 4K up close.

Where the premises come from:

| Premise | Source |
|---|---|
| The trees and flat land are now the weakest thing in view | my reading of screenshots at four lights, after F-67 |
| The user wants land that is a little more than flat | the user, 2026-12-23 |
| 100 km/h feels like 50 because nothing passes close by | the vision's reading, not measured |
| Our own trees can hold up beside the road | **a guess**, and the main risk; slice 1 stops for a try |
| It fits the frame time | **a guess**; there is room in the budgets below |

Everything below not marked *decided* is a proposal: the builder may change numbers and names if a look or a
measurement says so, and notes why here.

## The picture

The base is the A12 through the polder near Woerden. For a few kilometres the land is wide: straight ditches, sky,
a distant line of trees going pale in the haze. Then a grass bank rises behind the ditch, with a belt of trees on
it, and the road runs through a green corridor where the trunks show how fast you go. It opens again, and the
polder feels wider than before.

`docs/media/future/look-dry.jpg` shows the enclosed kind. Its trees are the starting point, not the bar: up close
they look like clouds on sticks.

## Baseline

`npm run perf -- cockpit`, one run, 1600x900, day, 2026-12-24, at `84c2505`. Fps moves about ±10 between runs on
this machine, so compare old and new in the same sitting.

| | fps | median / p95 frame | draw calls (main + mirrors) | triangles a frame |
|---|---|---|---|---|
| base d10 | 60.8 | 16.0 / 20.1 ms | 669 (379 + 290) | 0.63 M |
| dense d25 | 50.6 | 19.4 / 25.0 ms | 689 (383 + 306) | 0.74 M |

What the code does today:

1. **Ground** (`buildChunk` in `src/scenery.js`): one verge profile to 16 m past the asphalt, then a flat field strip
   to 280 m at y −0.3. Beyond that lies the flat far plane in `src/main.js`. Split zones repeat the profile with
   edges that move.
2. **The same verge** is in `src/layout.js` (`VERGE`, `vergeY`). `src/player.js` and `src/junctionDrive.js` drive on it.
   With the junctions drivable, the player can leave the road where the rail stops and drive on into the field.
3. **Trees:** two shapes, `oak` and `poplar` (`makeTreeGeos`), built from lumpy solids. They stand in rows by 600 m
   block, in random clumps, round farms, along the crossing road at junctions (it hides a traffic cut there) and on
   the belt between split roads (`treeBelt` in `src/splitScenery.js`).
4. **Haze:** linear `THREE.Fog`, by day 250–3,600 m. `src/main.js` also changes near and far when your eye is in
   lorry spray.
5. **Night:** the horizon glow in `makeNightSky` is so faint that it does not show in a screenshot.
6. **Mirrors:** the sky in all three is black by day and at dusk. Their cameras draw to 650 m (`makeMirror`), and the
   F-67 sky dome has a radius of 4,200 m, so it is most likely cut off. Grey is fine: it uses a background colour.

## Rules

- **The sim does not change.** Traffic, bot, journal and signs give the same results. The ground to 16 m past the
  asphalt stays exactly as it is.
- **What you see is what you drive on.** One height function serves the drawing and the player's car.
- **Deterministic:** everything follows from the seed, `s` and the road's salt, with `hash01` or a seeded generator.
  A chunk looks the same when you come back to it.
- **Readable first:** no tree, bank or haze hides a sign, matrix face, brake light or indicator that shows today.
- **Budgets** at density 25: at most 1,000 draw calls and 1.5 M triangles a frame, and a median frame at most 10%
  above the old land in the same sitting. This leaves room for the train and the first piece of future.
- No model files and no downloaded textures.

## Slice 1: ground, trees and haze

### Step 1. The sky in the mirrors (built 2026-12-25)

Keep the dome from being cut off by the mirror camera's far distance: put its depth at the far plane in the vertex
shader in `src/skyDome.js` (`gl_Position.z = gl_Position.w`), and do the same for the night dome in
`src/environment.js`. The mirrors' own 650 m stays, because it saves draw calls. Check that the reflections, which
use the same shader, look as before. Commit this step on its own.

### Step 2. Open and enclosed stretches (built 2026-12-25)

New file `src/land.js`, with no rendering code in it:

- `stretchAt(s, salt)`: `open` or `enclosed`, and how far into the change it is (0–1). Stretches are 1–3 km long and
  about 40% of the road is enclosed. The change takes about 200 m, so the bank grows out of the field.
- Mostly both sides are enclosed together; in about a third of the enclosed stretches only one side is.
- **Always open:** junctions with their ramps and signs, split zones, distribution centres and their service road.
  The land has to be back to flat before the first of their pieces.
- In free play, both kinds appear within the first 4 km, so a short drive shows them.
- `landY(s, lat)`: ground height. To 16 m past the asphalt it returns `vergeY`; beyond that, the shape of step 3.

### Step 3. The ground (built 2026-12-25)

- **Enclosed:** from 16 m the ground rises to a bank of 2.5–3.5 m at about 30 m, then sinks slowly to the field by
  about 90 m. The top rolls gently along the road and never repeats visibly.
- **Open:** the field stays flat, as a polder is. It gets its life from narrow field ditches square to the road every
  60–120 m, strips of grass in slightly different greens, reeds along the road ditch, and now and then a low dyke
  150–250 m out.
- Grass gets variation in colour so the 7 m tiling no longer shows: drier along the rail, darker by the water.
- `src/player.js` uses `landY` where it uses `vergeY` for the motorway's own ground. At junctions `junctionDrive.js`
  keeps `vergeY`, which is the same there.
- Trees, farms, turbines and dykes stand on `landY`, not at −0.3.
- No noise wall on an enclosed stretch.

### Step 4. The trees (built 2026-12-25)

New file `src/trees.js`, replacing `makeTreeGeos`, written so the N-road (F-31) can use it too.

- **Five kinds:** a broad oak, a slim ash or alder, a poplar, a pollard willow for the open ditches, and a bush.
  Three different shapes of each, plus size, turn and a small colour shift per tree.
- **Near (under about 80 m):** a trunk with real branches, and a crown of many small leaf clusters, painted on our own
  canvas and cut out by alpha. The light on the leaves follows the crown's round shape, so it reads as one volume with
  a light and a dark side. Sky shows through the edge. At most 1,500 triangles.
- **Far:** crossed flat pictures made from the same tree, at most 8 triangles. The switch must not be visible: use
  a band of distance with a dithered change. Mirrors always use the far version.
- **Belts:** bushes at the edge in front, trees behind, uneven gaps, and dark between the trunks, so you do not look
  through to the bare field.
- **Open polder:** rows of poplars along a farm road, pollard willows by a ditch, a clump round each farm. No more
  lone trees scattered at random.
- First row at least 18 m past the asphalt. Branches never reach over the rail.
- Existing users get the new trees too: farms, estates, the crossing road and the split's belt. The two that hide a
  traffic cut (the crossing road's corridor and the split's belt) must still hide it.
- Trees are drawn instanced per kind and distance, not per chunk where that costs draw calls.

If a budget is missed, cut in this order: the distance of the near version, clusters per crown, kinds. If the near
trees still look wrong, move the belts further from the road before adding detail.

### Step 5. The haze (built 2026-12-25)

- **Day:** the distance fades to pale blue. Start near 120 m and end near 2,200 m, keeping linear fog so the spray
  code works.
- **Dusk:** the same idea, warmer, ending near 2,000 m.
- **Grey, night and rain** keep the distances they have today. The rain values are multiples of the dry ones, so set
  them so that the result does not move.
- **Far tree lines:** thin, low silhouettes 400–1,500 m to the side, mostly swallowed by the haze, so the horizon is
  no longer a ruled line.
- In the promised world the haze stays lighter and bluer than in `now`, as today.

**Stop here for the user to try.** The answer does not change slice 2, so its play item does not block. If the trees
feel wrong, fix those first.

### What changed while building slice 1

- **Junctions:** only the works themselves stay open, 880 m to each side of the bridge, not the signs before them.
  The first sign stands 1,820 m before the bridge, so keeping all of those open left no room for 40% enclosed. The
  signs stand about 3 m past the asphalt; the bank starts at 16 m and the first trees at 18.6 m.
- **Distribution centres** keep only their own side open. The bank also dips at a viaduct.
- **Share:** 44–46% of the road is enclosed over 40 km, and 30–36% with split zones on, because a stretch that
  touches a split zone is dropped. One side only: 12–41% of the enclosed length, by seed. Stretches are 1.1–3.0 km.
- **Bank:** foot at 17 m, crest at about 33 m and 2.4–3.15 m high, back at the field by 90 m.
- **Far trees** are one flat picture (2 triangles) that turns to the camera, taken from the near tree at the start
  from 8 sides, instead of crossed pictures. The change is dithered between 66 and 88 m.
  Near trees have at most 1,282 triangles.
- **Inside bends** the first row stands further back, so it hides no car or sign.
- **Files:** `src/land.js` (shape, no rendering), `src/planting.js` (what grows where), `src/trees.js` (shapes and
  drawing). `Scenery` now takes the renderer, for the tree pictures.
- **Measured** against the old land, both builds taking turns in one browser at density 25: render time 11.8 ms
  against 12.1, 661 draw calls, 0.66 M triangles, longest frame 41 ms. This replaces `perf`, whose runs drifted
  by a factor of two on this machine that day. Building one chunk takes 7–9 ms, at worst 21.
- **Checks:** simtest 11 s, personas 3, moments 2, bottest 14, worldtest 2, junction 31; side by side about half a
  minute. Same results as before; `worldtest` walks one more sim module (`land.js`).
- **Not checked by a tool:** whether leaves crawl at speed. A 3 cm camera move changes 0.67% of the pixels clearly;
  only a drive tells whether that shows.

## Slice 2: the night horizon and far landmarks

### Step 6. The night horizon (built 2026-12-25)

- A dull orange glow low over one or two far towns, in fixed compass directions, so it moves round as the road
  bends. Now and then a violet or yellow glow over greenhouses.
- Tree lines, banks and turbines stand out as black shapes against it. The night fog colour has to match the bottom of
  the sky, or far trees turn into cut-outs.
- Overhead stays dark, with stars. In rain there are no stars and the glow is wider, dimmer and lower.
- Unlit stretches must stay really dark: your beams are the world there. Trees near the road catch the edge of the
  headlights and nothing more.

### Step 7. Far landmarks (built 2026-12-25)

One thing now and then, about every 4–6 km and only on open stretches: a village with a church tower, a row of
greenhouses that is lit at night, or a pumping station by a dyke. They stand 400–1,200 m out, as simple shapes with
a few lights. Never two in view on the same side.

### What changed while building slice 2

- **Glow:** always two towns, one within about 26° of the way the road sets off and one about behind it. The
  greenhouses' glow in the sky has its own direction and is there in about half of the 6 km blocks (`src/horizon.js`).
- **Fog:** the night sky at the horizon is now exactly the fog colour, a little lighter than before
  (0x07080c, was 0x030408), and the old even town haze all round is gone. Away from the towns the horizon is darker
  than it was; only the glows light it.
- **Landmarks:** places follow from the seed alone (`src/landmarks.js`), 4–6 km apart. Some are then left out: in
  split zones, behind a distribution centre, or where the road bends round to within 350 m. So 7–9 are left in
  40 km, 5–6 with splits on, and a gap can reach 17 km. Where no open land falls in the 4–6 km window, the
  next one stands further on.
- **Open land** means: no bank on that side from 1,000 m before the landmark to 200 m past it.
- **Trees** keep off a landmark's grounds, and off the view of the low ones (greenhouses, pumping station).
  A field's own poplars or willows can still stand in front. Turbines keep clear as well.
- **Files:** `src/horizon.js` and `src/landmarks.js` (no rendering), `src/landmarkScenery.js` (shapes and lights).
- **Measured** at density 25, old and new land in turns, twice each: median 8.6 and 8.8 ms against 8.7 and 8.4,
  660 draw calls against 662, 0.66 M triangles. A chunk with a landmark builds in about 6 ms.
- **Tools:** `landtest` checks the landmarks. `lookshots` has `rain-night`, `land-night` and `mark-*` and takes a list of
  names; `perf` takes `DIST`.
- **Not checked by a tool:** how the glow reads on a real screen in a dark room, and whether far lights flicker at speed.

## Edge cases

- Time of day, rain or world switched in mid-drive: trees, haze and glow follow at once.
- Trees at dusk: today light lines show between the crown's facets. None may be left.
- Leaves must not crawl or shimmer at 100 km/h, in the main view or in the mirrors.
- The player drives off at a junction and on across the field to a bank: the car climbs it and does not sink in or float.
  Trees still have no collision, as today.
- Other carriageway after F-65's flip: both sides are built by the same rules, so nothing special should be needed; check it.
- The promised world: same land under the guideway. Its branches run beside the road 6 m up near junctions, where
  the land is always open; `worldtest` must still pass.
- `shadows: false` and `bloom: false` still work.
- No frame over 100 ms while chunks load during driving.

## How we'll know

After each slice:

- The full check from `AGENTS.md`. `simtest`, `personas`, `moments`, `bottest`, `worldtest` and `junction` print the
  same results as before. Run independent tools side by side, but never next to `perf`.
- `npm run perf -- cockpit` for the old and new land in one sitting, twice each, against the budgets.
- `node tools/lookshots.js` for the six lights, extended with a shot in an open stretch, in an enclosed one and in the
  change between them. Look at every one, also from 5 m beside a tree.
- New small tool `tools/landtest.js` (`npm run landtest`), over 40 km and three seeds: `landY` equals `vergeY` to 16 m;
  no step over 0.3 m per metre; flat at every junction, split and estate; stretch lengths and share within range; no
  tree within 18 m of the asphalt or on a road, and every tree within 0.3 m of the ground.
- In `lookshots`, the upper part of each mirror is not black by day and at dusk.

**Try it (slice 1):** `npm run dev`, Day, and drive five minutes at 100. You should pass through both an open and an
enclosed stretch. Look at the trees beside you, not only ahead. Watch where one kind of land becomes the other, and
look in the mirrors: they show sky again. Then the same at Dusk with **Rain**. Does it feel faster between the trees, and does anything jar?

**Try it (slice 2):** Night, without rain. Drive until the street lamps stop. The horizon should glow faintly with black
trees against it, while the land beside you stays dark.

## Not doing

- A separate one-kilometre test beside the game.
- An open polder only, or a wooded landscape everywhere.

## Needs first

Nothing unbuilt: F-54, F-64, F-65 and F-67 are in the repo. **Do not build this at the same time as the N-road
(Q-23):** both change `src/scenery.js`. Whichever comes second builds on the first.

## Not in this build

- The train (F-49), the river bridge (F-58), the wet road's reflections (F-24 slice 2) and the guideway region (F-48).
- Autumn colours and seasons. Keep leaf colour one setting per kind, so they can come later.
- Moving leaves and wind, animals, people and cyclists.
- Hitting a tree: belongs with the crash (F-70).
- Better farms and distribution centres.
