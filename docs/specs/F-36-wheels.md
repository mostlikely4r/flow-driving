# F-36 Wheels that turn (plan)

Date: 2026-12-29. Backlog item F-36, queue entry Q-53. Agreed with the user in the thread that built it.

## 1. Goal and non-goals

**Goal.** Wheels roll with the distance a vehicle covers, on your own car and on all traffic, and the front
wheels point where it steers.

*Decided by the user:* the spokes blur into a disc at speed, and steering angles are true to life (plain at a
roundabout or a junction, hardly visible in a motorway lane change).

**Non-goals.** No wheel meshes or batches of their own, no new rim designs, no suspension. A bicycle's front
wheel rolls but does not steer (its fork and handlebar are part of the frame). The sim's outcome does not change.

## 2. Baseline

- Since F-67 a vehicle is one geometry with one material; the shader paints the rim on the wheel's cap
  (`carBody.js`, `workBody.js`). F-36's old way in (wheel groups, extra batches) predates that.
- Traffic is instanced (`vehicleInstances.js`); your car and the cast viewer use the same material with uniforms.
- `npm run perf`: at most 1,500 draw calls per frame on a busy road.

## 3. Steps (all built)

1. **Geometry.** An attribute `aWheel` per vertex: the axle's x and z, the radius (0: not a wheel) and whether
   it steers. The wheelbase is kept on the geometry.
2. **Shader.** The rim's pattern turns by distance / radius; the front wheels swivel about their own middle,
   normals too. The spokes fade to their average as they pass by too fast for the frame rate, so they never
   seem to stand still or run backwards. A bicycle's tyre and spokes are real geometry, so those vertices turn.
3. **State.** `TrafficView.pose` works out distance and steering from one pose to the next, so every caller
   gets it: motorway, ramps, N-road, roundabouts. A jump (a respawn, a teleport) is not rolled. Your own car's
   angle comes from the player's steering. Exceptions: the guideway convoys share one visual between cars, so
   they set their own; in the cast viewer the road runs under a car that stands still.
4. **Checks.** The full check, `npm run perf` before and after, stills, a clip and a play item.

**Try it:** `?scenario=nroad`: look at the wheels beside you in slow traffic and at the roundabouts, by day.
Do they roll believably, does the blur come in at the right moment, and do the front wheels follow the ring? (Your own
front wheels steer too, but the chase view hides them behind the car.)

## 4. As built (2026-12-29)

Steps 1 to 4 *built*. `TrafficView.rollWheels` keeps the state on `vis.wheels`; the shader parts both bodies share are in
`carBody.js` (`WHEEL_VERT` and on). The blur goes by metres rolled per drawn frame, so it starts at about 15 km/h and is full at about
40 km/h for a car at 60 fps, and later on a faster screen.

- **Measured in the game:** motorway traffic steers at most 0.6° in normal driving, cars on the roundabouts up to 7°, and an angle never
  jumps more than 0.3° in a frame.
- **`perf`, density 25:** 654 draw calls a frame before and after; 133 fps before, 126 after, with other cases moving both ways by as
  much, so within the noise of a run.
- **Full check:** simtest 14 s, personas 4 s, moments 3 s, bottest 20 s, worldtest 14 s, junction 38 s, all side by side in 38 s.
- **Review:** one fix, a reused car in the cast viewer no longer rolls its wheels for the move to its new place.

**Not in this build:** a bicycle's front wheel does not steer. A tyre has no tread to see turning.
