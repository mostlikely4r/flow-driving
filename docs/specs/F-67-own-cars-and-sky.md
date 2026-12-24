# F-67: our own better cars and sky, in the game

Status: slice 1 built 2026-12-23, passed 2026-12-24 (P-14); slice 2 built 2026-12-24, waiting for the user's try (P-15). Cars and sky first; trees and land come later as their own plan.

## Why

- *Decided (user, 2026-12-23):* the cars stay our own work, made better. No bought or downloaded models.
- *Decided:* the bar is above Need for Speed III. What the user remembers from it is the shine on the cars,
  the front and rear lights, and land with a little more shape than flat.
- *Decided:* driving stays realistic and calm, and nothing on screen should jar. The aim is not 4K detail.
- *Decided:* after seeing the look test, the user asked for a plan to move its cars and sky into the game.

Where the premises come from:

| Premise | Source |
|---|---|
| Today's cars look rough | the user's play (F-66) and their screenshot comparison, 2026-12-23 |
| The look test is a step up | the user's go-ahead after the test and its two pictures |
| Shine is mostly a matter of what the paint can mirror | my reading of the look test, not measured |
| It still looks right with real traffic, mirrors and cockpit | **a guess**; that is why slice 1 stops for a try |
| It fits the frame time | **a guess**; step 4 measures it |

## The picture

`docs/media/future/look-dry.jpg` and `look-wet.jpg`. To see it move: `node spikes/look/build.js`, then open
`spikes/look/look.html`. Each car is one smooth body, the sky slides over its paint in one line, the lamps wrap
round the corners, and there are clouds above.

`spikes/look/car.js` and `main.js` are the reference for the shapes and shaders. Port them; the game never
imports from `spikes/`.

## Baseline

`npm run perf -- cockpit`, 1600x900, GTX 1080 Ti, day, 2026-12-23. Fps moves about ±10 between runs on this
machine (F-54), so compare old and new in the same sitting.

| | fps | median / p95 frame | draw calls (main + mirrors) | triangles a frame |
|---|---|---|---|---|
| base d10 | 59.6 | 16.7 / 20.0 ms | 1,021 (515 + 506) | 1.02 M |
| dense d25 | 53.0 | 18.8 / 22.4 ms | 1,151 (525 + 626) | 1.37 M |

What the code says today:

1. **Cars** (`src/vehicles.js`): boxes and extruded side profiles, about 3,000 triangles per car in 9 material
   slots. `getVariantGeo(variant, low, sig)` caches the geometry and the lamp `emitters`.
2. **Traffic** (`src/vehicleInstances.js`, F-54): one InstancedMesh per batch and slot, in a main set and a mirror
   set. Paint is `instanceColor`; brake and indicators are the `aGlow` attribute. The budget is 1,500 draw calls.
3. **The player's car and the cast viewer** use ordinary meshes from `createVehicleVisual` + `applyLook`. The
   player's shell is on `LAYER_SELF`: hidden from the driver's seat, visible in the side mirrors.
4. **Light signatures:** `std`, `modern`, `bar`, `angel`, `round`, `eco`, `tall`, `ev` on cars, `rack` on the van.
   They tell the player who is driving (pillar 2), so every one must survive.
5. **Sky** (`src/environment.js`): three.js `Sky` without clouds for day and dusk, a flat fog-coloured background
   for grey and rain, its own dome for night. Reflections come from `envFor()`, cached per time, world and rain.
6. **The look test cannot be copied as it is:**
   - A body is 19,200 triangles and every car draws about 14 separate meshes.
   - The test ran at about 25 ms a frame with only 43 vehicles, and froze for seconds while loading.
   - Its cars point towards -z; the game's point towards +z.
   - They are up to 0.25 m longer than the lengths the traffic uses.
   - It has one lamp shape and no indicators.

## Rules

- **Looks only.** Nothing in the sim, player physics, bot or journal changes. `src/variants.js` lengths and
  widths stay, and the bodies are fitted to them, front and rear bulge included (±2 cm; mirrors may stick out).
- **Same random draws.** `pickVehicleLook` and `lookFor` keep their order, so a seed keeps its colours.
- **Budgets** at density 25: at most 1,500 draw calls and 2.0 M triangles a frame; median frame time at most
  10% above the old look in the same sitting.
- No model files or downloaded textures. three.js stays at the installed version, with the same renderer.

## Slice 1: the sky and the passenger cars

### Step 1. A switch, so old and new can be compared *(built)*

`CONFIG.look`: `'new'` (default) or `'old'`, plus `?look=old` in dev, read like `?rain=1` and not saved. It is
applied at load; there is no live switching. `tools/perf.js` takes it as a setting. Slice 2 removes it.

### Step 2. The sky *(built)*

New file `src/skyDome.js`: the look test's sky shader, driven by `Environment`.

- **Day and dusk, dry:** clouds and the sun or its glow, using the game's own sun direction. The horizon colour
  equals the mode's fog colour, so the land still fades into the sky without a line.
- **Rain at dusk:** the dark layered cloud with the thin warm slit at the horizon, as in the wet picture.
- **Rain by day:** a grey sky with soft cloud layers. No sun disc and no hard shadows, as F-24 has it.
- **Grey:** the visible sky stays exactly as F-64 made it. The flat grey is the point.
- **Night:** the visible sky stays as it is.
- **Promised world (F-48):** the same shader with that world's palette, clearer and bluer.
- Clouds drift slowly with game time and are seeded; no `Math.random`.
- **Reflections:** `envFor()` renders the same sky, plus a dark ground and a tree-line band so the paint has a
  horizon to mirror. Grey, rain and night get the band too. Keep the cache; the reflections do not follow the drift.
- Check that signs, tarmac and grass do not turn milky under the new reflections; tune `envI` per mode if they do.

### Step 3. The bodies *(built)*

New file `src/carBody.js`: hatch, sedan, estate and SUV, each lofted from a few curves (`TYPES` in the test).

- Turn them to +z and fit them to `variants.js`. Keep the heights and wheel positions of `CAR_SPECS`.
- **Near body** (under 60 m): at most 6,000 triangles for the whole car, wheels included.
- **Far body** (60 m and more): at most 1,200, from the same curves with fewer sections. Switch back at 55 m so
  a car that hovers at the edge does not flicker. Mirrors always use the far body.
- Windows, seams, handles, grille and lamps are painted on canvases and projected on. Paint, window frame and
  glass keep different roughness, so glass reads as glass. Use mipmaps, so nothing crawls at distance.
- **`low`** (patser): 5 cm lower with bigger wheels. **`tint`**: near-black glass. Both exist today.
- **Caravan tow car:** the estate at 4.7 m with its tow bar. The caravan itself waits for slice 2.
- Number plates: an atlas of 16 made-up Dutch plates, picked from the vehicle id and not from the shared rng.
- A soft contact shadow under every car, one instanced draw, faded out by 150 m.

**Lamps.** Each signature gets its own painted front and rear with the shapes `carLamps` describes: rings for
`angel`, a full-width line for `ev`, upright strips for `tall`, and so on. One mask holds which lamp a pixel
belongs to: tail, indicator, head or running light. Left and right follow from the side of the car.

- Brake and indicators must be told apart at a glance, by day and by night.
- Keep the `emitters`, moved onto the new surface, so `TrafficView.glowPart`, the beams and the headlight
  cut-off work unchanged. Keep the lamp surface soft at night and let the glow sprites carry the flare: hot lamp
  surfaces turn into rectangles in the bloom (see the note in `trafficView.js`).

### Step 4. Into the traffic, the player's car and the cast viewer *(built)*

- **`vehicleInstances.js`:** a passenger car becomes a body (paint, glass and lamps in one material), wheels, and
  the shared contact shadow, instead of nine slots. Batches are keyed by variant, low, signature, tint and
  near/far. Tail, left and right go in one per-instance attribute that replaces `aGlow` for these cars. Keep the
  main and mirror sets, the growing buffers and the compacting per frame.
- Vans and lorries stay on the old path in this slice.
- **The player's car:** the new estate, in the same dark blue. The bonnet must look right from the bonnet view,
  the flank in the side mirrors, and nothing of the shell may show from the driver's seat.
- **Cast viewer:** `createVehicleVisual` and `applyLook` keep their signatures and return the new car.
- **Loading:** paint each canvas once and warm the shaders behind the menu (`renderer.compileAsync`). Loading may
  take at most 1 s longer than the old look, with no frame over 100 ms in the first 30 s of driving.
- If a budget is missed, cut in this order: far-body distance, body sections, cloud detail. Never cut signatures.

**Stop here for the user to try.**

### Slice 1 as built (2026-12-23)

- **Changed from the plan:**
  - The cockpit's own shell (`LAYER_COCKPIT`) is hidden in the outside views for the new player car; its rear
    half showed through the new body as a black box.
  - Each variant gets its own canvases, and the caravan's tow car has its own at 4.7 m. The 'tall' tail strip
    sits 0.215 m in from the flank, inside the rounded tail.
  - Plates do not glow at night yet; the per-instance plate slot is there.
  - Grey with rain uses the wet-day sky; grey without rain and night keep the old sky, as planned.
  - Mirrors always draw the far body, which keeps the mirror draws inside the budget.
- **Measured** (`npm run perf -- cockpit`, old and new twice each at density 25, `shots/perf-f67.log`):
  - Draw calls: 1,157 and 1,155 old, 862 and 864 new.
  - Triangles: 1.37 M old, 0.83 M new.
  - Frame p50: 19.6 and 15.3 ms old, 16.2 and 19.7 ms new, about +3%.
  - Bodies (`npm run carcheck`): near 5,148 triangles, far 788. Every box is within 2 cm of `variants.js`.
- **Loading** (`node tools/loadcheck.js`):
  - The car canvases paint in 4–8 ms before the load event, and the load event comes no later than the old
    look's (786 ms vs 888 ms on average).
  - The car shaders then compile in the background behind the menu, until 2.0–4.2 s after navigation. Driving
    from the load event through that compile, the worst frame was 38–41 ms; none went over 100 ms.
- **Full check time:** about 35 s with the tools side by side. Junction takes 30 s, bottest 13 s, simtest 10 s.
  Every sim tool printed the same as before this slice.

## Slice 2: vans, lorries and clean-up

### Step 5. Van, lorry, rigid, caravan *(built)*

Otherwise the old blocks jar next to the new cars.

- Van and lorry cab: lofted like the cars. Rounded edges, a real windscreen, the same painted lamps.
- Trailers and boxes stay flat-sided, because the real ones are: doors, hinges, underrun bar, markers and
  reflective strips painted on. Box, curtain and reefer stay recognisable, and so do the van's stripe and `rack`.
- Commercial paint stays flatter than car paint: a big glossy rear mirrors your own headlights back (see
  `instancedPaint`).
- Same budgets, near and far bodies, and sim lengths. The articulation and `hitchZ` do not change.

### Step 6. Take the old look out *(built)*

Apply what the user said after slice 1. Remove `CONFIG.look`, the old car builders and the old `Sky` use. Add the
triangle limit to `npm run perf` beside the draw-call limit. Update the README where it describes the cars.

### Slice 2 as built (2026-12-24)

- **Changed from the plan:**
  - Nothing to apply from slice 1: P-14 passed without notes.
  - The work bodies live in their own file, `src/workBody.js`, beside `carBody.js`: one lofted rounded box with
    deforms for cabs, vans and boxes, small parts (mirrors, tanks, legs) dropped in the far body, and one canvas
    set per kind painted at load. Commercial paint is a plain standard material, no clearcoat.
  - Trailers and the caravan are fitted to the sim lengths (12.6 m behind the king pin, caravan 5.9 m); the
    hitch and axle distances did not change.
  - The reflective contour and the trailer markers glow in their own painted colour at night (red at the back,
    white on the flanks); a single amber made the red rear strips read as indicators.
  - The light bar and underrun bar take the projected plate and rear lamps, so a trailer's plate sits on its
    light bar.
  - Grey and night keep the dome sky; three.js `Sky` is gone for every light.
- **Measured** (`npm run perf -- cockpit`, old look from the slice 1 tree and new, twice each at density 25):
  - Draw calls: 1,155 and 1,158 old, 688 and 688 new.
  - Triangles: 1.37 M old, 0.75 M new.
  - Frame p50: 15.5 and 16.7 ms old, 11.4 and 10.0 ms new.
  - Work bodies (`npm run carcheck`): near 1.6–4.1 k triangles, far 0.4–1.0 k; every width and length within the
    variant's.
- **Full check time:** about 40 s with the tools side by side; junction 39 s, bottest 16 s, simtest 13 s. Every sim
  tool printed the same as before this slice. `lookshots` at six lights: no page errors.

## Edge cases

- Time of day, rain or world changed in the menu mid-drive: sky, reflections and lamps follow, as today.
- Dusk with the sun low behind a car: the glass may flash, but a brake light must stay readable.
- `shadows: false` and `bloom: false` still work. Contact shadows stay on without shadows.
- Cars on ramps, flyovers and the roundabout have a height and a pitch. The contact shadow follows the car and
  not y = 0.

## How we'll know

After each slice:

- The full check from `AGENTS.md`. `simtest`, `personas`, `bottest`, `moments`, `worldtest` and `junction` must
  print the same results as before, because nothing in the sim changed. Run independent tools side by side, but
  never next to `perf`.
- `npm run perf -- cockpit` with the old and the new look in one sitting, twice each, against the budgets above.
- A small check in `tools/`: every variant's bounding box against `variants.js`, and the triangle limits.
- `node tools/lineup.js` for all signatures by day and night, plus shots at day, grey, dusk, night, rain at dusk
  and rain by day, from the cockpit and the chase view. Look at each one beside the old look and beside the two
  pictures above. No page errors, no rectangles in the glow, no visible jump between near and far bodies.

**Try it (slice 1):** `npm run dev`, set Time of day to Dusk and tick **Rain**, and drive five minutes in traffic.
Then switch to Day without rain. Watch the sky slide over the car you follow, its brake lights on the wet road,
and your mirrors. Add `?look=old` to the address and reload to compare. Vans and lorries are still the old ones.

**Try it (slice 2):** the same drive behind a lorry and next to a van. Nothing should look like it came from
another game.

## Needs first

Nothing unbuilt. F-54 (instancing), F-24 (rain), F-64 (grey), F-66 (cockpit and light) and the look test in
`spikes/look/` are all in the repo.

## Not in this build

- The plates' night glow.
- Trees, banks, ditches and land: the next plan. The look test's trees are not good enough up close.
- The look test's blurred road mirror. The game keeps F-24's wet road; the mirror draws the scene again and needs
  its own budget.
- Crash physics, a new cockpit, people and cyclists, sound.
- A newer three.js renderer or another engine.
- The fourth pillar "Present" and the uneven-future world: still open with the user.
