# F-48: every hour and all weather in the far land, and hills (spec)

Date: 2026-12-31. Status: A (Q-89), B (Q-90) and C (Q-91) built 2026-12-31; D (Q-92) is replaced by [F-48-high-land.md](F-48-high-land.md). Backlog: F-48.
Part of [F-48-tunnel.md](F-48-tunnel.md); its "Rules for all slices" hold here too. It replaces that plan's "always a sunny day in the future" (1.5).

## Why

The far land is always a dry sunny day, on flat fields. The user wants the same hours and weather as at home, "only more fantastical/rare/pretty", and rolling
hills, "to give more landscape porn on the guideways and other roads".

**The picture.** You leave in the rain at dusk. The end of the tube glows pink instead of white, and you come out under dark cloud with a hole torn in it: beams
fan down, gold lies along the horizon, and in your mirror stands a rainbow. Another day big clouds pull their shadows over green slopes and through your car. At
night a glowing crescent hangs over moonlit cloud, stars twinkle, and a few windows are lit on a hillside far away. On the guideway the track lifts, and you look out
over all of it.

## What was decided

*Decided* by the user on 2026-12-31, partly by four photos they shared (described here, the photos are not in the repo):

- **Dusk:** no clouds. Salmon overhead sinks into mauve-grey haze; a big soft red sun you can look straight at, dimmer towards its lower edge, one thin streak of cloud over it. The land fades into the same mauve.
- **Rain:** dark cloud with a hole in it, sunbeams fanning down from the hole, gold low along the horizon, veils of rain. And a rainbow, opposite the sun, that comes and goes.
- **Night:** deep blue, not black. A large glowing crescent, a few bright twinkling stars among many faint ones, towering moonlit clouds along the horizon.
- **Day:** big clouds whose shadows slide over the land, bright green between them; your car and cockpit go through the shade too.
- **Grey:** mist low in the valleys, with hilltops and guideway pillars rising out of it.
- **Hills** like South Limburg: soft, 30 to 60 m, with hedgerows and small woods. Not mountains.
- Roads stay on level ground and the land rolls around them; only the guideway rises and dips, by 5 to 10 m.
- **Your own hour and weather come with you** through the tunnel, and N and the rain key work there as at home.
- The motorway's part of the far land gets the hills with few extra trees (its triangle budget is nearly full); the woods are for the guideway and N-roads.
- The extras: the tunnel's light matches the hour, lit windows in the hills, a shooting star now and then, "Start in the far land" in the menu.
- Who builds: A `cheap`, B, C and D `strong`.

*Proposals* (mine; the builder may change them if a look or a measurement says so, and notes why here): every number, colour, file name and technique below.

| Premise | Source |
|---|---|
| Hills seen past 200 m of level meadow feel like rolling land | **a guess**, and the main risk; C stops for a try |
| Roads can be known early enough that no hill has to move in sight | **a guess** from reading the code; C1 measures it before anything is drawn |
| The hills' mesh is cheap | a guess from its size (about 25,000 triangles, one draw call); no benchmark found; C measures |
| Room in the budget | measured in F-48 and F-89: riding the guideway at most 0.31 M triangles and 521 draw calls; the motorway's far land at its junction at most 1.47 M and 776 |

## Baseline: what the code does now

- **The far land's hour:** `src/main.js`, about line 700: `inFar()`, `lookWorld()`, `lookRain()`, `applyTime(home)`, `applyWeather(v)`, `applyLook()`. In the far land `applyTime` forces `day` and `lookRain` is false; `homeMode` holds yours.
- **The sky:** `src/environment.js`. `MODES` (day, dusk, grey, night), `PROMISED` laid over it in the far world, `WET` over that. `modeTable(mode, world, rain)` gives the numbers, `setMode` applies them, `envFor` makes and keeps the reflections per hour, world and weather.
- **The clouds:** `src/skyDome.js`, one shader; `skyTable` returns null for night and dry grey, which have their own sky (`nightMaterial`, stars and a disc for a moon in `makeNightSky`; the flat fog colour).
- **The tunnel's light:** `src/tunnelView.js`; `WARM` is the colour of the swell into the far land, `COOL` of the one home. The white is a cover of its own, so its colour can be dark and still hide the change.
- **The ground:** `ground` in `src/main.js`, one flat plane of 9,600 m at -1.7 that follows you. Over it lie the strips beside the roads: the motorway's `landH` (`src/land.js`, to 330 m), and 200 m of meadow plus an 18 m slope beside N-roads and guideway (`N_FIELD_OUT` in `src/nroad.js`; `landAndTrees` in `src/guidewayView.js`).
- **The haze** ends at 2,600 m in the far land by day.
- **Roads are made as you go:** a node's `arms` appear when first asked for, from a seed. The view draws 1,700 m ahead and 620 m of each arm.
- **The world can move under you** (F-89 C.9): `shiftViews` in `src/main.js` adds to `worldShift`; every pattern laid on the world must follow it.
- **The guideway's height** is one function, `topAt(edge, s)` in `src/guideway.js`; view, ride and chains all use it. Its rules are A2 and A3 in [F-89-guideway.md](F-89-guideway.md).

## Rules for this plan

1. **Today's world does not change:** with `lookWorld()` at `now`, pictures and headless tools give the same as before. F9 at home shows the promised world with its new skies, but no hills.
2. **Readable first:** a car's outline, brake lights and indicators at 60 m are clear in every sky, also against the low sun and in the mist.
3. **Nothing jarring:** no sky, rainbow, shade or hill pops. Everything fades over seconds or follows from place.
4. **The sim knows none of it.** Not the hills, nor the sky. `npm run worldtest` guards it.
5. **No `Math.random`:** clouds, bow, star and hills follow from the seed and the game's time.

---

## Build A: your hour and weather come along (Q-89, `cheap`)

Files: `src/main.js`, `src/tunnelView.js`, `index.html`, `tools/tunnelshots.js`, `README.md`. Read those parts and this section; nothing else is needed.
No new colours: `PROMISED` and `WET` already give the far land a plain version of every hour. B makes them beautiful.

1. **The hour.** In `applyTime`: `const m = (mode = home);` and `sim.hour = null;`. `lookRain` becomes `() => CONFIG.rain`. Rewrite the comment above `inFar`.
2. **Ready before you come out.** The line in `applyTime` that calls `env.envFor` for the other land becomes: with `CONFIG.tunnels` on, `env.envFor(m, otherWorld(lookWorld()), !!CONFIG.rain)`.
3. **The shadows' shaders.** `wants(now)` in `src/tunnelView.js` returns `now`: both lands have the same hour. Fix its comment.
4. **The toasts.** N (`case 'KeyN'`), and `timeOfDay` and `rain` in `hud.buildMenu`'s callback, no longer say "Back home: …"; they behave there as at home.
5. **"Start in the far land"** (*extra*). A button `btnfar` in `index.html` after `btntunnel`, shown and wired as `btntunnel` is, leaving `'far'` in `flow.tunnel`. In `TUNNEL_START` use the note's own value
   (`asked = sessionStorage.getItem(...)` when there is one) and add `asked === 'far' ? TUNNEL.b + 100`. So `?tunnel=far` works too. The menu's own hour and rain rows are saved settings, so they choose the sky you start in: nothing to build for that.
   It is one more button of the same kind, so there is no mockup.
6. **The check.** Add `env` to `window.__game`. `tools/tunnelshots.js` gets `--carry`: for each of `day, grey, dusk, night, dusk-rain, day-rain`, teleport and drive as `drive()` does from 150 m before the end of tunnel 1 to 250 m past it, and assert the table below. A failure prints and exits 1.
7. **Words.** README: "always on a dry sunny day" becomes "at your own hour and in your own weather", with the new button and `?tunnel=far`. Mark 1.5 in `F-48-tunnel.md` as replaced by this build.

| # | Requirement | Check |
|---|---|---|
| A1 | You come out at your own hour and weather | `--carry`: past the portal `tunnelView.far` is true, `env.mode` and `env.rain` are the ones set, `sim.rain` is the same |
| A2 | N and rain work there | `--carry`: press N in the far land: `env.mode` is the next hour at once; the menu's rain likewise |
| A3 | It stays when you go home | `--carry`: through tunnel 2, still the hour and weather last chosen |
| A4 | No hitch | `--drive --light=day,dusk-rain,night`: no frame over 100 ms, `ups` is 1 |
| A5 | The far land's speed is the same | `npm run tunneltest`, and `worldtest` |
| A6 | The start works | `?tunnel=far` with dusk and rain saved: `tunnelView.far` is true and `env.mode` is `dusk` in the first drawn frame |

**Leave alone:** every colour, `src/environment.js`, `src/session.js`, `farLimit`. **Stop and ask** if A5 changes, or if a hitch in A4 is not there on the main branch too.
**Look at:** the terrace hill at night, whose lit windows (Q-79) show for the first time. If they are missing or glaring, write it down here for B. No play item: B's covers it.

### A as built (2026-12-31, *built*: 1 to 7)

- **Checked:** `npm run tunnelshots -- --carry` (5.7 min) over the six lights: A1, A2 and A3 ok for each, and A6 ok for both `?tunnel=far`
  and the menu's button (in the first drawn frame `tunnelView.far` is true, `env.mode` `dusk`, `env.rain` and `sim.rain` true, at s 7,700).
  `--drive --light=day,dusk-rain,night` (4.3 min): `ups` is 1 on all six passages, the worst frames 58 ms (day), 61 ms (dusk-rain)
  and 98 ms (night, at the mouth of tunnel 1); one shader was made on the way, a `MeshDepthMaterial` at 6,890 m by day, as before. A5: `tunneltest` 1.5 min and `worldtest` 9 s ok. Full check: build, `simtest` 11 s, `personas` 1 s, `moments` 1 s, `bottest` 17 s, `worldtest`, `junction` 38 s, all ok.
- **The terrace hill at night** (far N-road, stills at 300, 140 and 40 m): its lit windows show, a scattered few dozen warm windows over both terraces, the
  café's lights and the walkway lamps at 140 m, and from 300 m only dots on a dark slope. None glares; nothing to add for B.
- **As planned** otherwise: `src/main.js` (the hour and rain on both sides, `envFor` for the other land with the same hour and rain, no "Back home: …"
  toasts, `btnfar`, the `far` note in `TUNNEL_START`), `src/tunnelView.js` (`wants(now)` is `now`), `index.html`, `README.md`, `F-48-tunnel.md` 1.5.
- **Changed from the plan:** the three start buttons (`btntunnel`, `btnfar`, `btnguide`) are one loop of the same kind, so `flow.guide` is still `'1'`.
  `--carry` also clicks the menu's "Start in the far land" out of an ordinary drive (it leaves the note and reloads), and reads the light through a
  `requestAnimationFrame` hook right after the first frame is drawn, not later. `window.__game` has `env`.

---

## Build B: the skies (Q-90, `strong`)

Files: `src/environment.js`, `src/skyDome.js`, `src/tunnelView.js`; new `src/farSky.js` for what only the far land has. All of it hangs on `world === 'promised'`.
Best as one far sky shader with a table per hour and weather, in the style of `SKIES`, used for the dome, the reflections and the mirrors alike.

1. **The sun's place.** Each far sky has its own height and direction. Take the direction from the motorway's mean heading at `TUNNEL.b + 2500`: dusk 20° beside it, so the sun is ahead as you come out; rain 35° beside it; one side for both. It never turns while you look.
2. **Dusk.** Start values: overhead `0xf08a72`, at 15° `0xc8686e`, horizon and fog `0x84697a`; sun disc `0xff5a4e`, about 3° across, 4° up, its lower third sunk in the haze. The disc is drawn at its own colour, without `uSunC`'s ×22, so bloom does not blow it out. Light on the land soft and pink, long weak shadows.
3. **Rain** by day, grey and dusk: dark cloud (`uLayer`'s way), a torn hole round the sun, gold along the horizon below it, and beams fanning from the hole: in the sky shader, by the angle round the sun and slow noise, fading before they reach the horizon. No screen-space pass. At dusk the same in pink and copper.
4. **The rainbow:** also in the sky shader, as in reality: 42° round the point opposite the sun, red outside, 2° wide, the sky inside it a little lighter, a faint second bow at 51° in reversed order. The sun stands at 12 to 20° in the rain so that the bow stands high. It fades in over 8 s, stays 40 to 80 s, and comes every 2 to 4 minutes, by seed and game time.
5. **Night:** horizon and fog `0x101d3a`, overhead `0x050b20`. The crescent about 4° across, some 25° up, with a halo; faint stars as now, and about 40 bright ones with a soft cross whose light flickers slowly, each at its own pace. Towering clouds up to 12° along the horizon, brightest at the moon's side. Moonlight blue and just enough to see the land by; your headlights stay clearly the strongest light. In rain: no stars, the moon behind a tear in the cloud with a silver edge, no bow.
6. **Shooting star** (*extra*): one in 3 to 6 minutes, 0.7 s, high in the sky, dry nights only.
7. **Day:** fewer and larger clouds with real tops, in deep blue. (Their shadows are C's.)
8. **Grey:** a pearl sky, bright round where the sun would be, soft horizon, haze that begins far away. (The valley mist is D's.)
9. **The tunnel's light** (*extra*): `WARM` per hour: day as now, grey paler, dusk pink, night a soft silver-blue at about a third of the brightness; rain takes the hour's, a little dimmer. `COOL`, the way home, stays. The cover must hide the change as well as the white does: look at the frame of the change at night.
10. **Reflections:** `envMesh` gets the same sky without beams, bow or star, so the paint matches what is overhead.

| # | Requirement | Check |
|---|---|---|
| B1 | They look like the decisions above | stills of the seven skies (five hours, rain by day and at dusk) from the cockpit and chase view, on the motorway, an N-road and the guideway. Look at each beside its text |
| B2 | Rule 2 | stills with a braking car at 25 and 60 m, driving into the dusk sun, in rain, and at night |
| B3 | The bow stands right | its middle is opposite the sun within 1°, also in the mirrors; a dev override shows it at once for stills |
| B4 | No hitch | `tunnelshots --drive` for all lights: no frame over 100 ms, no shader made on the way |
| B5 | Cost | the median frame at most 1 ms slower than before in the same place, at 1280 x 720 |
| B6 | Rule 1 | `lookshots` in today's world: pixel for pixel as before, at a frozen time |

**Try it** (play item, does not block): menu, "Start in the far land", and press N and the rain key through all skies, then once through the tunnel at night. Is each one a place you would stop for? Demo clip: `far-skies`.

---

### B as built (2026-12-31, *built*: 1 to 10)

- **Where:** `src/farSky.js` has the shader, its table (`SKIES`), where the sun and moon stand (`FAR_SUN`), the stars, and when the bow and the shooting star come (`bowAt`, `starAt`).
  The light and haze that go with each sky are `PROMISED` and `PROMISED_WET` in `src/environment.js`. `skyDome.js` now draws today's world only.
- **Tools:** `npm run skyshots` (stills; `--bow` B3, `--same=<dist>` B6, `--cost=<dist>` B5), `window.__game.sky(mode, rain)`, `env.farSky.bow` and `.star` to hold them, and `clip.js drive --skies`.
- **Checked:** B1 and B2 by eye, on stills of all eight combinations from the motorway (braking cars at 25 and 60 m), the N-road and the guideway. B3: the bow's middle is
  0.01 to 0.03 degrees off, and what the mirrors show of it lies at 42 degrees. B4: `--drive` in seven lights (8 min): the worst frame 82 ms, `ups` 1 on all fourteen passages; one shader made
  on the way, the `MeshDepthMaterial` at the mouth of tunnel 1 by day and at dusk that build A had too. B5: 0.7 ms faster to 0.3 ms slower. B6: at most one step in 255 on under 200 pixels, less
  than the old build differs from itself. Build, `simtest`, `personas`, `moments`, `bottest`, `worldtest`, `junction` and `tunneltest` ok. `guidetest` fails its D4 (cars joining and leaving
  your chain), with the same lines as on the commit before this build.
- **Changed from the plan:**
  - The heading is the mean over the first 2.5 km past the tunnel, not that at `b + 2500`: over seven seeds the road at the opening is within 19 degrees of it, and bends up to 40 further on.
  - The dusk sun stands 10 degrees beside the road, not 20, where the interior mirror hid it; the rain's 35, the moon's 24. All on the right: the guideway is on the left.
    On a road that bends (seed 7 at the opening: 19 degrees) the mirror can still cover it for a while.
  - Grey has a sun's place too (28 degrees beside, 24 up), or its bright patch was behind you. Grey in the rain is the rainy day, as at home.
  - The dome is drawn after all that is solid, so only the sky you can see is worked out; that pays for the clouds.
  - At night the opening is dimmer than a third (0.36, 0.48, 0.8): at a third the tone mapping made it white.
  - The guideway's glowing underside (`futDeckUnder`) is dimmer at grey, dusk and night: it stood out beige against these skies. In `src/futureScenery.js`, not in the plan's list.
  - A side mirror by day shows only the paler sky inside the bow; the interior one shows its foot.
- **For C:** the day's heaped clouds stand round the horizon (`towers`, by direction) and turn slowly; they have no place on the land. The high thin ones drift by `uT * (.004, .0015)`.

---

## Build C: cloud shadows and hills in the distance (Q-91, `strong`)

### C.1 The height: `src/hills.js` (new, no Three.js) · *built*

- `hillsH(x, z)`: two or three layers of smooth noise with long waves (about 1,400, 600 and 250 m), tops 30 to 60 m, wide valleys, slopes at most about 20%. In coordinates minus the world shift.
- `flatK(x, z)`: 0 where the land must stay level, 1 where it is free, rising smoothly over at least 350 m. Level: within 230 m of every road and guideway line (340 m of the motorway's), and round everything that stands in the fields: sights (`SIZE.r` + 60 m), terrace hills, landmarks, the airliner's field, farms, far trees that are placed at `FAR_Y`.
- The ground is `FAR_Y + hillsH * flatK`.
- It is kept in a grid that lies still on the world: 256 x 256 cells of 40 m round you. Only new rows are worked out as you move, and only the touched cells when a road appears. That grid is the one truth, for the picture and for what is planted.
- **Know roads early.** Ask for the arms of every node within 3,200 m, one or two a frame, breadth first, also through short edges. Check first that asking early changes no road (their seeds are fixed) and does not break A6 of F-89 (what is kept stays bounded).
- **First thing to build:** `npm run hillstest` (`tools/hillstest.js`, headless): ride the guideway and drive N-roads and the motorway's far land for 30 minutes on 5 seeds, and list every cell within 2,600 m of you that changed height once it was there. If C1 can't be met, a late change may only happen beyond 1,500 m, eased over 4 s or more. If that fails too, stop and tell the user.

### C.2 The mesh: `src/hillsView.js` (new) · *built*

- One mesh round you instead of `ground`, in the far land only (`inFar()` and `lookWorld() === 'promised'`): rings that get coarser outward, 20 m cells near to 160 m at the haze, about 25,000 triangles, one draw call. That is all the LoD it needs; no quadtree.
- The vertex shader reads the grid as a float texture and blends it smoothly. The mesh moves in steps of its own cells, so nothing swims; between two rings the finer edge follows the coarser. Light per pixel, from the grid's slope.
- **Colour:** the fields pattern as now in the valleys, fading to meadow on the slopes; hedgerows as darker lines along the parcels, drawn in the shader; a little lighter on the tops. The haze does the rest.
- It must not show through the strips beside the roads, which lie over it: it stays at `FAR_Y` or lower there.
- **Mirrors** see 650 m. Vertices past that are held at the far plane, as the sky does (`gl_Position.z = w`), so hills do not appear in a mirror out of nothing.
- **Trees:** on the motorway at most 60 far ones extra. Woods are D's.
- What stood at `FAR_Y` still stands on level ground, by `flatK`.

### C.3 Cloud shadows · *built*

- One small tiling noise texture, made once from a seed. `cloudLight(x, z, t)`: 0.35 to 1, patches of 300 to 900 m with soft edges, moving at 12 m/s the way the sky's clouds drift, about 40% shade.
- It dims **the sun's direct light only**, in the shaders of the lit materials: road, land, hills, cars, trees, cockpit. A helper that adds to a material's `onBeforeCompile` and keeps what was there (`src/crashDents.js:136` shows how), all sharing one uniform. Mind `customProgramCacheKey`.
- Dry day in the far land only; elsewhere its strength is 0. It fades with the hour, not with a switch of shaders.
- In the shade the sun's disc dims too: the same function at your own place.

| # | Requirement | Check |
|---|---|---|
| C1 | No hill visibly moves (*decided* by the user 2026-12-31, was: none within 2,600 m by more than 1 cm) | `hillstest`: land in sight sinks at most 0.1 degrees a second as you see it, over 12 s or more; on the guideway and the motorway none within 1,400 m |
| C2 | Nothing sinks or floats | `hillstest`: every road, track and thing that stands in the fields is on level ground; slopes at most 22% |
| C3 | A shift cannot be seen | C4 of F-89 (`guideshots`), now with hills |
| C4 | Budget | at density 25: motorway at most 1,000 draw calls and 1.5 M triangles, also at its junction; riding at most 700 and 1.1 M; no frame over 100 ms; the median frame at most 1.5 ms slower |
| C5 | It looks like hills | stills from motorway, N-road and guideway, all seven skies; from 100 m up for seams between rings |
| C6 | Rule 1 and 4 | `lookshots` as in B6, `worldtest`, `tunneltest`, `guidetest` |

**Try it** (play item, `blocks: yes`: the answer changes what comes next): "Start in the far land" by day, drive to the N-road, then "Start on the guideway". Do the hills feel like land you drive through, or like a backdrop? Are they high enough, near enough? Do the cloud shadows feel calm? Demo clip: `far-hills`.

**Stop here for the user to try.**

### C as built (2026-12-31, *built*: 1 to 3)

- **Where:** `src/hills.js` (the grid, numbers only), `src/hillsView.js` (the mesh), `src/clouds.js` (the shade as numbers) and `src/cloudShade.js` (in every lit material, through
  a setter on `MeshStandardMaterial.prototype.onBeforeCompile`, so a material's own change stays and nothing has to be registered). `updateHills` in `src/main.js` runs them; the grid is
  worked out a few rows a frame while you are in the tunnel. `TreeField.lift` stands the far trees on the land.
- **Tools:** `npm run hillstest` (C1, C2, the skyline; 25 drives, 1 min), `skyshots --view=left,right,high` (the land, with how high it stands) and `skyshots --budget` (C4).
- **Checked:** C1 and C2: 25 drives of 5 seeds ok, land in sight moves at most 0.05 degrees a second, all roads and sights level within 1 cm, steepest 20%. C3: 0.02% of pixels.
  C4 at density 25: far junction 784 draw calls, 1.29 M triangles; N-road 638 and 0.96 M; riding 313 and 0.34 M; both tunnels at most 683 and 1.47 M; worst frame 70 ms;
  0.1 ms faster to 0.3 ms slower. C5 by eye, from the seat, to the side and from 100 m up. C6: `skyshots --same` as in B6; `worldtest` and `tunneltest` ok; `guidetest` fails its D4 with the
  same 20 lines as the commit before.
- **C1 as first written, and its fallback (only beyond 1,500 m), could not be met on N-roads;** the user accepted the slow sinking on 2026-12-31 and judges it in P-43. The roads branch without end and fold back to where you are, so some N-roads are known late. Their land waits until it is out of
  sight, behind you, or the road is near; then it sinks over 12 to 100 s. On N-roads that can be nearer than 1,500 m (from 315 m, by up to 58 m), always under 0.1 degrees a second.
  On the guideway and the motorway nothing within 1,400 m moves.
- **Changed from the plan:**
  - N-roads are known to 8 km of road, the guideway's to 12 km of track (within 7 km as the crow flies), not all nodes within 3,200 m.
  - Heights join by a sum of powers instead of `hillsH * flatK`: the same whatever order the roads come in, and never steeper than 20%.
  - The noise stands 32 m up with round tops at 62: at first the hills hardly showed. The skyline is now 1.4 degrees on average, over 2 degrees in a quarter of the directions.
    Higher than that needs taller tops, steeper slopes or a narrower level strip.
  - No extra far trees on the motorway: those that were there stand on the slopes.

---

## Build D: the guideway over the land, woods, mist and windows (Q-92, `strong`)

**Replaced on 2026-12-31, do not build:** see [F-48-high-land.md](F-48-high-land.md).

1. **The track rises and dips.** In `src/guideway.js`, `topAt` gets one or two look-outs per track edge, by seed: up 5 to 8 m above `low`, held 200 to 500 m, then down. Their curve is gentler than `vertR`: at 10,000 m, 8 m takes 566 m and tops out at 2.8%, the most A2 allows. Never in the last 500 m of an edge, the first 800 m after a node, or at a join; merged with crossings as `spansOf` does, highest wins. The height over a road below stays at least what it was.
2. A look-out goes where the view is widest: of the places allowed, the one with the lowest land around it on `hillsH`.
3. Pillars grow with it by themselves (`pillarGeo`); look at them at 8 m. Verge, lamps, boards and chains follow `topAt`: check each.
4. **Woods** on the slopes along the guideway and N-roads: small, in the folds of the land and along hedgerows, through the tree field that exists (`src/trees.js`, far pictures only), standing on the grid's height, at most 150,000 triangles. Not on the motorway.
5. **Valley mist** at grey: a layer that lies below about 8 m above the lowest land, thick in the valleys and thin near the road. In the haze part of the land's, trees' and pillars' shaders, by height and distance; never within 80 m of you, and never over a car (rule 2). Hilltops and pillars rise out of it. A thin one at night in the moonlight, if it looks right.
6. **Lit windows** (*extra*): a few farmhouses on the slopes, 600 to 1,800 m away, one to three warm lights each, at dusk and at night. At most 40 in view, through the glow system, no light of their own on the land.

| # | Requirement | Check |
|---|---|---|
| D1 | The track keeps its rules | `guidetest` A2 and A3 with the look-outs in; every track edge from 3,800 m has at least one, on 5 seeds |
| D2 | You sit on it | C3 of F-89 (`guideshots`) over a look-out |
| D3 | It is comfortable | `guidetest`: at 200 km/h at most 0.7 m/s² up or down |
| D4 | Budget | as C4 |
| D5 | Rule 2 in the mist | stills with a braking car at 60 and 120 m |
| D6 | It looks right | stills on top of three look-outs in all seven skies |

**Try it** (play item, does not block): "Start on the guideway", grey, then dusk, then night, ten minutes hands off. Do the look-outs come as a gift, and does the mist feel like morning? Demo clip: `far-lookout`.

---

## How we'll know, for every build

The build's own table, then the project's full check (`AGENTS.md`). Runs over a minute go through `heavy.ts` in the background.

## Needs first

- Nothing for A, B and C: the tunnel, the far junction, its N-road and the guideway are built.
- D changes the guideway's height, so it also has `after: Q-84`: if P-41 (the guideway as a pause screen) is marked `off`, D waits for the fix.

## Not doing

- Roads with height, other than the guideway. The motorway and N-roads stay level.
- Mountains, or hills at home.
- Screen-space beams, volumetric clouds, a quadtree or clipmaps for the ground.

## Not in this build

- Valleys with water, hills nearer than 230 m to a road, driving through a cutting.
- Snow, thunder, dawn as an hour of its own.
- Sound for the weather there: rain sounds as at home.
